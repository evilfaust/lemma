import dayjs from 'dayjs';
import 'dayjs/locale/ru';
import { summerWeeks } from './summerWeeks';

// Какая каникулярная программа ученика «текущая» — одно правило для кабинета
// ученика (кнопка на главной и сам экран) и для редактора учителя.
//
// До v3.9.549 программа искалась по `season = 'summer'` и календарному году,
// а кнопка у ученика показывалась только с июня по сентябрь. Зимнее задание
// не доходило вовсе, а программа, собранная в декабре, в январе терялась
// (другой год). Теперь решают даты самой программы и срок кампании.

const DAY = 24 * 60 * 60 * 1000;

/** Сколько дней после конца каникул (или срока) программа ещё видна. */
export const SHOW_AFTER_DAYS = 21;
/** Программа без дат и без срока кампании видна столько дней с создания. */
export const UNDATED_DAYS = 120;

/**
 * Дата из PocketBase или из config: «2026-07-01» (день, местное время),
 * «2026-12-29 21:00:00.000Z» (PB пишет пробел вместо T — Safari такое не
 * разбирает), ISO или Date. Пусто/мусор → null.
 */
export function parseDate(value) {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  const s = String(value).trim();
  if (!s) return null;
  const d = /^\d{4}-\d{2}-\d{2}$/.test(s) ? dayjs(s).toDate() : new Date(s.replace(' ', 'T'));
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Конец программы: позднее из «каникулы до» и срока кампании. null — не задан. */
export function programEnd(program, campaign) {
  const ends = [parseDate(program?.config?.endDate), parseDate(campaign?.deadline)].filter(Boolean);
  if (!ends.length) return null;
  return new Date(Math.max(...ends.map((d) => d.getTime())));
}

/**
 * Видна ли программа ученику сейчас. Видна с момента создания (учитель выдаёт
 * летнее задание ещё в мае) и до конца + SHOW_AFTER_DAYS — доделать хвосты.
 * Программа или кампания в архиве не видна.
 *
 * Черновик ученику не виден (v3.9.631). У программы кампании решает статус
 * КАМПАНИИ: «Выдать классу» открывает задание всем сразу, а черновик самой
 * программы внутри выданной кампании ничего не скрывает — такие программы
 * создают сборки через API. drafts: true — экран учителя, черновик показать.
 */
export function programVisible(program, campaign, now = new Date(), { drafts = false } = {}) {
  if (!program || program.status === 'archived') return false;
  if (campaign?.status === 'archived') return false;
  if (!drafts && (campaign || program).status === 'draft') return false;
  const t = (now instanceof Date ? now : new Date(now)).getTime();
  const end = programEnd(program, campaign);
  // +1 день: конец — это весь последний день, а не его полночь.
  if (end) return t <= end.getTime() + (SHOW_AFTER_DAYS + 1) * DAY;
  const created = parseDate(program.created);
  if (!created) return true;
  return t - created.getTime() <= UNDATED_DAYS * DAY;
}

/**
 * Текущая программа из всех программ ученика: самая свежая из видимых.
 * campaignsById — Map id → кампания (для срока, черновика и архива).
 * → { program, campaign } | null
 */
export function pickCurrentProgram(programs = [], campaignsById = new Map(), now = new Date(), opts = {}) {
  const time = (p) => parseDate(p?.created)?.getTime() || 0;
  const sorted = [...programs].filter(Boolean).sort((a, b) => time(b) - time(a));
  for (const program of sorted) {
    const campaign = program.campaign ? campaignsById.get(program.campaign) || null : null;
    if (programVisible(program, campaign, now, opts)) return { program, campaign };
  }
  return null;
}

/**
 * Даты каникул по умолчанию для новой программы. Есть срок кампании в
 * будущем — от сегодня до срока; май–август — лето (1 июля – 31 августа,
 * но не раньше сегодняшнего дня); иначе две недели от сегодня.
 * Раньше всегда подставлялось лето: зимняя программа получала июльские недели
 * и сразу пропадала у ученика как «прошедшая».
 */
export function defaultVacationRange({ now = new Date(), deadline } = {}) {
  const today = dayjs(now).startOf('day');
  const dl = parseDate(deadline);
  if (dl && dayjs(dl).startOf('day').isAfter(today)) {
    return { startDate: today.format('YYYY-MM-DD'), endDate: dayjs(dl).format('YYYY-MM-DD') };
  }
  const month = today.month();
  if (month >= 4 && month <= 7) {
    const julyFirst = dayjs(`${today.year()}-07-01`);
    const start = today.isAfter(julyFirst) ? today : julyFirst;
    return { startDate: start.format('YYYY-MM-DD'), endDate: `${today.year()}-08-31` };
  }
  return { startDate: today.format('YYYY-MM-DD'), endDate: today.add(13, 'day').format('YYYY-MM-DD') };
}

/** «до 11 января» для ученика; null — срока нет. */
export function deadlineLabel(deadline) {
  const d = parseDate(deadline);
  return d ? dayjs(d).locale('ru').format('D MMMM') : null;
}

// ─── Кампания: даты каникул и общее задание по неделям (v3.9.550) ──────────

/**
 * Даты каникул кампании: `template_config.startDate/endDate`, иначе — по
 * сроку кампании от дня её создания (как у новой программы ученика).
 * Этими же датами собираются программы класса, поэтому номер недели блока
 * общего задания совпадает с неделей в программе ученика.
 */
export function campaignRange(campaign) {
  const tc = campaign?.template_config || {};
  if (tc.startDate && tc.endDate) return { startDate: tc.startDate, endDate: tc.endDate };
  return defaultVacationRange({ now: parseDate(campaign?.created) || new Date(), deadline: campaign?.deadline });
}

/**
 * Выдачи общих блоков, созданные для класса самой кампанией (`class_session`),
 * назначены классу, только пока кампания выдана: иначе тест из черновика уже
 * стоял бы у учеников в «Тестах группы». Какие выдачи поправить при смене
 * статуса → [{ id, groups }]. Архив не трогаем — результаты остаются на месте.
 */
export function classSessionPatches(blocks = [], { from, to, groupId } = {}) {
  if (!groupId || from === to || !['draft', 'issued'].includes(to)) return [];
  const groups = to === 'issued' ? [groupId] : [];
  return [...new Set((blocks || [])
    .filter((b) => b?.class_session && b.session_id)
    .map((b) => b.session_id))].map((id) => ({ id, groups }));
}

/**
 * Блоки общего задания: без недели — «на всё время» (сверху), с неделей —
 * внутри этой недели. Неделя вне диапазона (даты сдвинули) — тоже сверху,
 * чтобы блок не пропал.
 * → { top: block[], byWeek: Map<week, block[]> }
 */
export function blocksByWeek(blocks = [], weeksCount = Infinity) {
  const top = [];
  const byWeek = new Map();
  for (const b of blocks || []) {
    const w = Number(b?.week);
    if (!Number.isInteger(w) || w < 1 || w > weeksCount) { top.push(b); continue; }
    if (!byWeek.has(w)) byWeek.set(w, []);
    byWeek.get(w).push(b);
  }
  return { top, byWeek };
}

// ─── Этап 2 (v3.9.551): каникулы в ленте ученика и у учителя ────────────────

const SUBMITTED_STATUSES = new Set(['submitted', 'corrected']);

/**
 * Недели программы и номер текущей. Даты — программы, иначе каникулы кампании.
 * current: 0 — каникулы ещё не начались, weeks.length — уже кончились.
 * Без дат недель нет — current = Infinity (всё «уже пора»).
 */
export function programWeeks(program, campaign, now = new Date()) {
  const cfg = program?.config || {};
  const dates = cfg.startDate && cfg.endDate ? cfg : (campaign ? campaignRange(campaign) : {});
  const weeks = summerWeeks(dates.startDate, dates.endDate);
  if (!weeks.length) return { weeks, current: Infinity };
  const t = now.getTime();
  if (t < weeks[0].from.getTime()) return { weeks, current: 0 };
  const idx = weeks.findIndex((w) => t < w.to.getTime() + DAY);
  return { weeks, current: idx < 0 ? weeks.length : weeks[idx].week };
}

/**
 * Работы каникул, которые ученику пора сделать (лента «Сделать» на главной):
 * личные работы текущей и прошлых недель, «каждую неделю» и общие блоки класса
 * с выдачей — пока не сдано. Общий блок — одна выдача на класс, поэтому
 * засчитываются только попытки этого ученика.
 * → { rows: [{ key, kind, item, title, link, dueLabel, done, weekNo }], due, done }
 *   due/done — сколько работ уже пора сделать и сколько из них сдано.
 */
export function vacationTodos({
  program, campaign, items = [], attempts = [], studentId, now = new Date(),
} = {}) {
  if (!program) return { rows: [], due: 0, done: 0 };
  const { weeks, current } = programWeeks(program, campaign, now);
  const submitted = new Set(attempts.filter((a) => SUBMITTED_STATUSES.has(a.status)).map((a) => a.session));
  const submittedOwn = new Set(attempts
    .filter((a) => SUBMITTED_STATUSES.has(a.status) && a.student === studentId)
    .map((a) => a.session));
  const end = (w) => weeks.find((x) => x.week === w)?.to || null;
  const fmt = (d) => dayjs(d).locale('ru').format('D MMMM');
  const deadline = parseDate(campaign?.deadline);

  const label = (w) => {
    if (w == null) return deadline ? `каникулы · до ${fmt(deadline)}` : 'каникулы · каждую неделю';
    if (Number.isFinite(current) && w < current) return `каникулы · неделя ${w} — догнать`;
    const to = end(w);
    return to ? `каникулы · до ${fmt(to)}` : 'каникулы';
  };

  const all = [];
  for (const it of items) {
    if (!it.session) continue;
    const w = it.params?.week == null ? null : Number(it.params.week);
    if (w != null && !(w <= current)) continue;
    // «Каждую неделю» — пока каникулы идут.
    if (w == null && current === 0) continue;
    all.push({
      key: `vac:${it.id}`, weekNo: w, session: it.session,
      title: it.title || it.expand?.session?.student_title || 'Работа на каникулы',
      done: submitted.has(it.session),
    });
  }
  const blocks = campaign?.template_config?.blocks || [];
  for (const b of blocks) {
    if (!b?.session_id) continue;
    const w = Number.isInteger(Number(b.week)) && Number(b.week) >= 1 && Number.isFinite(current) ? Number(b.week) : null;
    if (w != null && !(w <= current)) continue;
    if (w == null && current === 0) continue;
    all.push({
      key: `vacb:${b.id}`, weekNo: w, session: b.session_id,
      title: b.title || b.work_title || 'Общее задание класса',
      done: submittedOwn.has(b.session_id),
    });
  }

  // Сначала долги прошлых недель, потом текущая, потом «на всё время».
  const order = (r) => (r.weekNo == null ? Infinity : r.weekNo);
  const rows = all
    .filter((r) => !r.done)
    .sort((a, b) => order(a) - order(b))
    .map((r) => ({
      key: r.key,
      kind: 'work',
      item: { kind: 'work', session_id: r.session },
      title: r.title,
      link: { href: `/student/${r.session}`, action: 'Решать' },
      dueLabel: label(r.weekNo),
      done: false,
      weekNo: r.weekNo,
      vacation: true,
    }));
  return { rows, due: all.length, done: all.filter((r) => r.done).length };
}

/**
 * Кампании, о которых учителю стоит помнить на «Сегодня»: выдано, каникулы
 * начнутся в ближайшую неделю, идут или кончились не больше SHOW_AFTER_DAYS
 * назад (досдают). Черновики и архив — нет.
 */
export function activeCampaigns(campaigns = [], now = new Date()) {
  const t = now.getTime();
  return campaigns.filter((c) => {
    if (c?.status !== 'issued') return false;
    const { startDate, endDate } = campaignRange(c);
    const start = parseDate(startDate);
    const ends = [parseDate(endDate), parseDate(c.deadline)].filter(Boolean);
    const end = ends.length ? Math.max(...ends.map((d) => d.getTime())) : null;
    if (start && t < start.getTime() - 7 * DAY) return false;
    if (end != null && t > end + (SHOW_AFTER_DAYS + 1) * DAY) return false;
    return true;
  });
}
