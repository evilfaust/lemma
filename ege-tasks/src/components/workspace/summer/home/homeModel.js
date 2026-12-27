// Главная «Каникулярных заданий» (v3.9.633) — чистые правила, без сети и React.
//
// Учителю здесь нужно три ответа: что идёт сейчас и кто отстаёт, что ещё не
// готово к каникулам и что уже позади. Раньше список делился по году из формы:
// два задания одной зимы стояли в разных карточках — «2027» и «2026».

import dayjs from 'dayjs';
import { academicYearOf, compareAcademicYears } from '../../../../utils/academicYear';
import { plural } from '../../../../utils/plural';
import { campaignRange, parseDate } from '../../../../shared/utils/vacationProgram';
import { campaignStages, periodLabel, periodPhase } from '../../../../shared/utils/vacationStages';
import { PACE } from '../campaignProgress';

const iso = (d) => dayjs(d).format('YYYY-MM-DD');
const dayMonth = (d) => dayjs(d).locale('ru').format('D MMMM');

/** Даты задания: каникулы и последний день, когда его ещё сдают. */
export function campaignDates(campaign, now = new Date()) {
  const { startDate, endDate } = campaignRange(campaign);
  const start = dayjs(startDate).startOf('day');
  const end = dayjs(endDate).startOf('day');
  const dl = parseDate(campaign?.deadline);
  const deadline = dl ? dayjs(dl).startOf('day') : null;
  const last = deadline?.isAfter(end) ? deadline : end;
  const today = dayjs(now).startOf('day');
  let phase = 'now';
  if (today.isBefore(start)) phase = 'before';
  else if (today.isAfter(last)) phase = 'after';
  return {
    start: start.toDate(), end: end.toDate(), deadline: deadline?.toDate() || null, phase,
    label: periodLabel(start, end), daysToStart: start.diff(today, 'day'), daysLeft: last.diff(today, 'day'),
  };
}

/**
 * Что с заданием:
 *   running — выдано, каникулы идут · scheduled — выдано, каникулы впереди ·
 *   draft — черновик · archived — убрано в архив раньше конца каникул ·
 *   over — каникулы и срок сдачи прошли.
 */
export function describeCampaign(campaign, now = new Date()) {
  const dates = campaignDates(campaign, now);
  let kind = 'draft';
  if (dates.phase === 'after') kind = 'over';
  else if (campaign.status === 'archived') kind = 'archived';
  else if (campaign.status === 'issued') kind = dates.phase === 'before' ? 'scheduled' : 'running';
  return { id: campaign.id, campaign, kind, ...dates };
}

/**
 * Разделы страницы → { now, next, past: [{ year, rows }], pastCount, openPast }.
 * openPast — раскрыть прошедшее сразу: наверху пусто или в архиве лежит задание,
 * каникулы которого ещё не кончились (его легко убрать туда и забыть).
 */
export function homeSections(campaigns = [], now = new Date()) {
  const rows = campaigns.map((c) => describeCampaign(c, now));
  const byStart = (a, b) => a.start - b.start || String(a.campaign.title).localeCompare(String(b.campaign.title), 'ru');
  const past = rows.filter((r) => ['over', 'archived'].includes(r.kind)).sort((a, b) => byStart(b, a));
  const years = new Map();
  for (const r of past) {
    const year = academicYearOf(r.start);
    if (!years.has(year)) years.set(year, []);
    years.get(year).push(r);
  }
  const active = rows.filter((r) => r.kind === 'running').sort(byStart);
  const next = rows.filter((r) => ['draft', 'scheduled'].includes(r.kind)).sort(byStart);
  return {
    now: active,
    next,
    past: [...years].sort(([a], [b]) => compareAcademicYears(b, a)).map(([year, list]) => ({ year, rows: list })),
    pastCount: past.length,
    openPast: past.length > 0 && ((!active.length && !next.length) || past.some((r) => r.kind === 'archived')),
  };
}

/** Статус словами → { tone, text }. Черновик и архив всегда говорят, видят ли ученики. */
export function statusOf(row, now = new Date()) {
  const { kind, campaign } = row;
  if (kind === 'over') {
    if (campaign.status === 'archived') return { tone: 'neutral', text: 'В архиве' };
    if (campaign.status === 'draft') return { tone: 'neutral', text: 'Черновик, не выдавалось' };
    return { tone: 'neutral', text: 'Закончилось' };
  }
  if (kind === 'archived') return { tone: 'neutral', text: 'В архиве, ученики не видят' };
  if (kind === 'draft') return { tone: 'amber', text: 'Черновик, ученики не видят' };
  if (kind === 'scheduled') return { tone: 'blue', text: `Выдано, начнётся ${inDays(row.daysToStart)}` };
  const stage = campaignStages(campaign).find((s) => periodPhase(s, now) === 'now');
  return { tone: 'teal', text: stage ? `Идёт «${stage.name}»` : 'Идёт' };
}

export function inDays(n) {
  if (n <= 0) return 'сегодня';
  if (n === 1) return 'завтра';
  return `через ${n} ${plural(n, 'день', 'дня', 'дней')}`;
}

/** Есть ли задание у учеников: до начала каникул проценты ни о чём не говорят. */
export function showsProgress(row, summary) {
  if (!summary?.totals.works) return false;
  return row.kind === 'running' || row.kind === 'over' || summary.totals.done > 0;
}

/**
 * На что обратить внимание → [{ key, tone: 'rose'|'amber', text, students? }].
 * summary — null, пока сводка не прочитана: тогда только то, что видно по датам.
 */
export function campaignNotes(row, summary) {
  const { campaign, kind } = row;
  if (kind === 'over') return [];
  const out = [];
  if (kind === 'draft' && row.phase === 'now') {
    out.push({ key: 'late', tone: 'rose', text: 'Каникулы уже идут, а задание не выдано' });
  }
  if (kind === 'archived') {
    out.push({
      key: 'forgotten', tone: 'amber',
      text: row.phase === 'before' ? `Каникулы начнутся ${inDays(row.daysToStart)}` : 'Каникулы ещё идут',
    });
  }
  if (!campaign.group) out.push({ key: 'group', tone: 'amber', text: 'Класс не выбран' });
  if (row.deadline && row.deadline < row.end) {
    out.push({ key: 'deadline', tone: 'amber', text: `Сдать до ${dayMonth(row.deadline)}, а каникулы до ${dayMonth(row.end)}` });
  }
  // Архивное показано строкой: сколько учеников без программы, скажет вопрос перед выдачей.
  if (!summary || kind === 'archived') return out;

  const { students, programs, itemsCount, blocksCount, byStudent } = summary;
  const without = students.filter((s) => !programs[s.id]);
  if (!itemsCount && !blocksCount) out.push({ key: 'empty', tone: 'amber', text: 'Работ пока нет' });
  if (without.length) {
    out.push({
      key: 'without', tone: 'amber', students: without,
      text: without.length === students.length ? 'Программ ещё нет, ученики задания не увидят' : 'Не увидят задание, нет программы',
    });
  }
  if (kind === 'running') {
    // У кого программы нет, тот не «не приступил» — ему задание не открыто.
    const withPace = (pace) => students.filter((s) => programs[s.id] && byStudent[s.id]?.pace === pace);
    const behind = withPace(PACE.BEHIND);
    const idle = withPace(PACE.NOT_STARTED);
    if (behind.length) out.push({ key: 'behind', tone: 'rose', text: 'Отстают', students: behind });
    if (idle.length) out.push({ key: 'idle', tone: 'amber', text: 'Не приступили', students: idle });
  }
  return out;
}

/** Главная кнопка карточки: status — куда перевести; null — ничего не требуется. */
export function mainAction(row) {
  if (row.kind === 'draft' || row.kind === 'archived') return { status: 'issued', label: 'Выдать классу' };
  if (row.kind === 'over' && row.campaign.status !== 'archived') return { status: 'archived', label: 'В архив' };
  return null;
}

/** Остальные переводы статуса — в меню карточки. */
export function menuStatuses(row) {
  const main = mainAction(row)?.status;
  const labels = { issued: 'Выдать классу', draft: 'Вернуть в черновик', archived: 'Убрать в архив' };
  return Object.entries(labels)
    .filter(([status]) => status !== row.campaign.status && status !== main)
    .filter(([status]) => !(row.kind === 'over' && status === 'draft'))
    .map(([status, label]) => ({ status, label }));
}

// ─── Новое задание ───────────────────────────────────────────────────────────

/** Время года по датам; лето — если каникулы заходят в июнь–август. */
export function seasonOf(startDate, endDate) {
  const from = dayjs(startDate).month();
  const to = dayjs(endDate).month();
  if ((from >= 5 && from <= 7) || (to >= 5 && to <= 7)) return 'Лето';
  if (from === 11 || from <= 1) return 'Зима';
  return from <= 4 ? 'Весна' : 'Осень';
}

/** «10 БАЗА (зима 26/27)» / «9 класс (осень 2026)». */
export function suggestTitle({ groupName, startDate, endDate }) {
  if (!startDate || !endDate) return groupName || '';
  const season = seasonOf(startDate, endDate);
  let when = dayjs(startDate).year();
  if (season === 'Зима') {
    const from = dayjs(startDate).month() === 11 ? when : when - 1;
    when = `${String(from).slice(-2)}/${String(from + 1).slice(-2)}`;
  }
  const label = `${season.toLowerCase()} ${when}`;
  return groupName ? `${groupName} (${label})` : `Каникулы (${label})`;
}

/**
 * Задания того же класса на те же дни. Ученик видит одно задание — самое новое,
 * поэтому второе закрыло бы собой первое.
 */
export function overlapping(campaigns = [], { groupId, startDate, endDate }) {
  if (!groupId || !startDate || !endDate) return [];
  return campaigns.filter((c) => {
    if (c.group !== groupId || c.status === 'archived') return false;
    const r = campaignRange(c);
    return iso(r.startDate) <= iso(endDate) && iso(r.endDate) >= iso(startDate);
  });
}

/**
 * Перенести этапы на другие каникулы: сдвиг — на разницу начал, последний этап
 * тянется до нового конца. Номера `n` прежние: на них ссылаются общие работы.
 * → этапы или null, если они в новые даты не помещаются.
 */
export function moveStages(campaign, { startDate, endDate }) {
  const stages = campaignStages(campaign);
  if (!stages.length) return [];
  const shift = dayjs(startDate).startOf('day').diff(dayjs(stages[0].from), 'day');
  const end = dayjs(endDate).startOf('day');
  const moved = stages.map((s) => ({
    n: s.week, title: s.name, from: dayjs(s.from).add(shift, 'day'), to: dayjs(s.to).add(shift, 'day'),
  }));
  if (moved.some((s) => s.from.isAfter(end))) return null;
  const lastEnd = Math.max(...moved.map((s) => s.to.valueOf()));
  return moved.map((s) => ({
    n: s.n,
    title: s.title,
    startDate: iso(s.from),
    endDate: iso(s.to.valueOf() === lastEnd || s.to.isAfter(end) ? end : s.to),
  }));
}
