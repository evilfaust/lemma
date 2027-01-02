// Каникулы в журнале класса (v3.9.663) — блок рядом с зачётом и экзаменом.
//
// Блок собирается из каникулярного задания сам: колонка на каждую общую работу
// и на личные работы каждого этапа (недели), в конце — «Итог», который ставит
// учитель. Части только для чтения: правда о них — попытки учеников. Запись
// `journal_blocks` (kind vacation, campaign) появляется с первым итогом, своей
// колонкой или настройкой; до этого блок виртуальный, с id `v:<задание>`.
//
// 🚨 Процент части и всего задания — от ВСЕХ заданных задач: несданная работа
// считается нулём. Иначе сдавший одну задачу из восьми получал бы «всё сдано».
// 🚨 Задание — один долг, и только после общего срока (`listDebts`): конец
// этапа — ещё не долг, досдавать можно до срока задания.

import {
  campaignRange, deadlinePassed, parseDate, programPeriods,
} from '../shared/utils/vacationProgram';
import { periodLabel, periodNumber, periodPhase } from '../shared/utils/vacationStages';
import { withoutOwnName } from '../shared/utils/personalTitle';
import { currentScore } from './workRemediation';

const DAY = 24 * 60 * 60 * 1000;
const SUBMITTED = new Set(['submitted', 'corrected']);
const pad = (n) => String(n).padStart(2, '0');
const ddmm = (d) => `${pad(d.getDate())}.${pad(d.getMonth() + 1)}`;
const isoDay = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const time = (v) => parseDate(v)?.getTime() || 0;

const sharedOf = (campaign) => (campaign.template_config?.blocks || []).filter((b) => b?.session_id);

/** Ключ колонки «Итог» — один и до, и после записи в базу. */
export const vacationTotalKey = (campaignId) => `v:${campaignId}`;

/**
 * Блоки журнала с каникулами: записи `journal_blocks` как есть, блок задания —
 * с названием и датами самого задания, а без записи — виртуальный.
 * Черновик в журнал не попадает, пока по нему никто не решал и ничего не
 * записано. Задание удалили — запись остаётся обычным блоком со своими датами.
 */
export function vacationBlocks(stored = [], { vacation, attempts = [] } = {}) {
  const { campaigns = [], programs = [], items = [] } = vacation || {};
  if (!campaigns.length) return stored;
  const solved = new Set(attempts.map((a) => a.session));
  const byCampaign = new Map(stored.filter((b) => b.kind === 'vacation' && b.campaign).map((b) => [b.campaign, b]));
  const made = new Map();
  for (const campaign of campaigns) {
    const rec = byCampaign.get(campaign.id);
    const own = new Set(programs.filter((p) => p.campaign === campaign.id).map((p) => p.id));
    const sessions = [
      ...sharedOf(campaign).map((b) => b.session_id),
      ...items.filter((i) => own.has(i.program) && i.session).map((i) => i.session),
    ];
    if (!rec && (!sessions.length || !(campaign.status === 'issued' || sessions.some((id) => solved.has(id))))) continue;
    const { startDate, endDate } = campaignRange(campaign);
    made.set(campaign.id, {
      ...rec,
      id: rec?.id || `v:${campaign.id}`,
      kind: 'vacation',
      campaign: campaign.id,
      campaignId: campaign.id,
      title: campaign.title || rec?.title || 'Задание',
      date_from: startDate || '',
      date_to: endDate || '',
      deadline: campaign.deadline || '',
      virtual: !rec,
    });
  }
  return [
    ...stored.map((b) => (b.kind === 'vacation' && made.get(b.campaign)) || b),
    ...[...made.values()].filter((b) => b.virtual),
  ];
}

// Одна работа ученика: лучшая попытка, но «вовремя» — по первой сдаче:
// досданное в срок и улучшенное потом не опоздание.
function workFact(list, { title, size = 0, period = null, deadline = '' }) {
  const handed = list.filter((a) => SUBMITTED.has(a.status));
  const share = (a) => (Number(a.total) ? currentScore(a) / a.total : 0);
  const best = handed.reduce((m, a) => (!m || share(a) > share(m) ? a : m), null);
  const first = handed.map((a) => time(a.submitted_at || a.created)).filter(Boolean).sort((a, b) => a - b)[0] || null;
  const late = !!first && ((!!period?.stage && first >= period.to.getTime() + DAY) || deadlinePassed(deadline, new Date(first)));
  return {
    title,
    done: !!best,
    started: !best && list.length > 0,
    score: best ? currentScore(best) : 0,
    size: Number(best?.total) || Number(size) || 0,
    late,
    at: first ? new Date(first) : null,
  };
}

/**
 * online — { columns, cells } от `collectOnline` (+ домашние тесты), собранные
 * уже без выдач заданий (`vacationSessions`). blocks — от `vacationBlocks`,
 * vacation — { campaigns, programs, items, sizes: Map выдача → число задач }.
 * → новый { columns, cells } с колонками блоков: части `v:<задание>:…` и «Итог».
 */
export function collectVacationJournal(online, {
  blocks = [], vacation, attempts = [], students = [], now = new Date(),
} = {}) {
  const own = blocks.filter((b) => b.campaignId);
  if (!own.length) return online;
  const { campaigns = [], programs = [], items = [], sizes } = vacation || {};
  const sizeOf = (session) => (sizes instanceof Map ? sizes.get(session) : 0) || 0;
  const columns = new Map(online.columns);
  const cells = new Map(online.cells);

  const bySession = new Map();
  for (const a of attempts) {
    if (!a.session) continue;
    if (!bySession.has(a.session)) bySession.set(a.session, []);
    bySession.get(a.session).push(a);
  }
  const attemptsOf = (session, student) => (bySession.get(session) || []).filter((a) => !student || a.student === student);

  for (const block of own) {
    const campaign = campaigns.find((c) => c.id === block.campaignId);
    const periods = programPeriods(null, campaign);
    const periodOf = new Map(periods.map((p) => [p.week, p]));
    const shared = sharedOf(campaign);
    const programOf = new Map();
    for (const p of programs) {
      if (p.campaign === campaign.id && (p.status !== 'archived' || !programOf.has(p.student))) programOf.set(p.student, p);
    }
    const itemsOf = new Map();
    for (const it of items) {
      if (!it.session) continue;
      if (!itemsOf.has(it.program)) itemsOf.set(it.program, []);
      itemsOf.get(it.program).push(it);
    }
    // Номер периода, которого больше нет (этап убрали), — «на всё время».
    const weekOf = (value) => { const n = periodNumber(value); return periodOf.has(n) ? n : 0; };

    const parts = shared.map((b) => ({
      key: `v:${campaign.id}:b:${b.session_id}`, shared: true, week: weekOf(b.week), session: b.session_id,
      title: b.title || b.work_title || 'Общая работа', resultsWorkId: b.work_id || '',
    }));
    const weeks = new Set([...programOf.values()].flatMap((p) => (itemsOf.get(p.id) || []).map((it) => weekOf(it.params?.week))));
    const sharedWeeks = new Set(parts.map((p) => p.week));
    for (const week of weeks) {
      const period = periodOf.get(week);
      parts.push({
        key: `v:${campaign.id}:p:${week}`, shared: false, week,
        title: !period || sharedWeeks.has(week) ? 'Личные работы' : period.stage ? period.name : `Личные: ${period.name.toLowerCase()}`,
      });
    }
    const at = (p) => periodOf.get(p.week)?.from.getTime() ?? 0;
    parts.sort((a, b) => at(a) - at(b) || Number(b.shared) - Number(a.shared));

    const hidden = !!block.settings?.hidden;
    const common = {
      vacationId: campaign.id, blockId: block.id, category: 'Каникулы', hidden,
      deadline: '', classDeadline: '', workId: '', sessionId: '', sessions: new Map(),
    };
    parts.forEach((part, i) => {
      const period = periodOf.get(part.week);
      columns.set(part.key, {
        ...common,
        key: part.key,
        source: 'vacation',
        title: part.title,
        day: period ? isoDay(period.from) : block.date_from || null,
        vacationShared: part.shared,
        partOrder: i + 1,
        resultsWorkId: part.resultsWorkId || '',
        thresholds: block.settings?.thresholds || null,
        note: period ? `${period.name}, ${period.label || periodLabel(period.from, period.to)}` : '',
      });
    });
    const end = [parseDate(block.date_to), parseDate(campaign.deadline)].filter(Boolean);
    columns.set(vacationTotalKey(campaign.id), {
      ...common,
      key: vacationTotalKey(campaign.id),
      source: 'vacation_total',
      block,
      title: 'Итог',
      day: end.length ? isoDay(new Date(Math.max(...end))) : null,
    });

    for (const student of students) {
      if (student.external) continue;
      const program = programOf.get(student.id);
      const list = program ? itemsOf.get(program.id) || [] : [];
      const facts = parts.map((part) => {
        const period = periodOf.get(part.week);
        const fact = (session, who, title) => workFact(attemptsOf(session, who), {
          title, size: sizeOf(session), period, deadline: campaign.deadline,
        });
        // Личная выдача привязана к ученику самим пунктом, общая — попыткой.
        return part.shared ? [fact(part.session, student.id, part.title)]
          : list.filter((it) => weekOf(it.params?.week) === part.week)
            .map((it) => fact(it.session, null, withoutOwnName(it.title || 'Личная работа', student.name || '')));
      });
      const active = facts.flat().some((w) => w.done || w.started);
      // Программы нет (или она в архиве), а у класса есть — задания он не видит.
      const given = active || (program ? program.status !== 'archived' : !programOf.size);
      const all = given ? facts.flat() : [];
      parts.forEach((part, i) => cells.set(`${student.id}|${part.key}`, {
        vacation: {
          works: given ? facts[i] : [], all, period: periodOf.get(part.week) || null,
          deadline: campaign.deadline || '', former: !!student.former,
        },
      }));
    }
  }
  return { columns, cells };
}

/** Выдачи каникулярных заданий: их попытки живут в блоке, а не отдельными колонками. */
export function vacationSessions(blocks = [], vacation) {
  const { campaigns = [], programs = [], items = [] } = vacation || {};
  const shown = new Set(blocks.map((b) => b.campaignId).filter(Boolean));
  const own = new Set(programs.filter((p) => shown.has(p.campaign)).map((p) => p.id));
  return new Set([
    ...campaigns.filter((c) => shown.has(c.id)).flatMap((c) => sharedOf(c).map((b) => b.session_id)),
    ...items.filter((i) => own.has(i.program) && i.session).map((i) => i.session),
  ]);
}

/**
 * Сводка по работам → { works, done, score, total, pct, complete }.
 * pct — доля верных от всех заданных задач, несданное — ноль. Число задач
 * несданной работы неизвестно — средняя доля по работам, total тогда null.
 */
export function vacationSummary(works = []) {
  const done = works.filter((w) => w.done).length;
  const score = works.reduce((n, w) => n + w.score, 0);
  const known = works.every((w) => w.size > 0);
  const total = known ? works.reduce((n, w) => n + w.size, 0) : null;
  const share = known ? score / (total || 1)
    : works.reduce((n, w) => n + (w.size ? w.score / w.size : 0), 0) / (works.length || 1);
  return { works: works.length, done, score, total, pct: works.length ? Math.round(share * 100) : null, complete: works.length > 0 && done === works.length };
}

/** Состояние работы словами — подсказка клетки и лист Excel. */
export function vacationWorkState(work) {
  if (work.done) return work.late ? 'сдана после срока' : 'сдана';
  return work.started ? 'начата, не сдана' : 'не сдана';
}

const workLine = (w) => `${w.title}: ${w.done
  ? [`${w.score}${w.size ? ` из ${w.size}` : ''}`, w.at ? `${w.late ? 'после срока, ' : ''}${ddmm(w.at)}` : null].filter(Boolean).join(', ')
  : `${vacationWorkState(w)}${w.size ? ` (задач: ${w.size})` : ''}`}`;

/**
 * Статус клетки части → { kind, pct, score, total, label, textTone, tip, works, debt }.
 * Сдано всё — процент верных; часть — «1/3»; срок задания прошёл — долг.
 */
export function vacationPartStatus(part, now = new Date()) {
  if (!part) return { kind: 'none', pct: null, tip: '', works: [] };
  const { works, all, period, deadline, former } = part;
  if (!works.length) {
    return { kind: 'exempt', pct: null, tip: all.length ? 'На этом этапе работ нет' : 'Задание ученику не выдано', works };
  }
  const sum = vacationSummary(works);
  const base = { pct: sum.pct, score: sum.score, total: sum.total || 0, works };
  const lines = [
    works.length > 1 ? `Сдано ${sum.done} из ${works.length}` : null,
    ...works.map(workLine),
  ];
  const tip = (extra) => [...lines, extra].filter(Boolean).join('\n');
  if (sum.complete) return { ...base, kind: works.some((w) => w.late) ? 'late' : 'passed', tip: tip() };

  const due = parseDate(deadline);
  const label = sum.done ? `${sum.done}/${works.length}` : undefined;
  if (!former && deadlinePassed(deadline, now)) {
    const whole = vacationSummary(all);
    return {
      ...base, kind: 'overdue', label, textTone: 'rose', tip: tip(`Срок прошёл ${ddmm(due)}`),
      debt: `сдано работ: ${whole.done} из ${whole.works}, срок был ${ddmm(due)}`,
    };
  }
  const over = !!period && periodPhase(period, now) === 'after';
  const note = over ? `Этап кончился ${ddmm(period.to)}${due ? `, досдать можно до ${ddmm(due)}` : ''}` : null;
  if (!sum.done && !works.some((w) => w.started)) {
    return over
      ? { ...base, kind: 'in_progress', label: `0/${works.length}`, textTone: 'rose', tip: tip(note) }
      : { ...base, kind: 'none', pct: null, tip: tip() };
  }
  return { ...base, kind: 'in_progress', label, textTone: over ? 'rose' : 'blue', tip: tip(note) };
}
