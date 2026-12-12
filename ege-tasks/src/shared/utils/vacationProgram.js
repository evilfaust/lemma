import dayjs from 'dayjs';
import 'dayjs/locale/ru';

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
 */
export function programVisible(program, campaign, now = new Date()) {
  if (!program || program.status === 'archived') return false;
  if (campaign?.status === 'archived') return false;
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
 * campaignsById — Map id → кампания (для срока и архива).
 * → { program, campaign } | null
 */
export function pickCurrentProgram(programs = [], campaignsById = new Map(), now = new Date()) {
  const time = (p) => parseDate(p?.created)?.getTime() || 0;
  const sorted = [...programs].filter(Boolean).sort((a, b) => time(b) - time(a));
  for (const program of sorted) {
    const campaign = program.campaign ? campaignsById.get(program.campaign) || null : null;
    if (programVisible(program, campaign, now)) return { program, campaign };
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
