// Проверка задания перед выдачей (v3.9.660): что ученик не увидит или поймёт не
// так. Расчёт — checkReadiness, без сети; данные собирает loadReadiness.

import dayjs from 'dayjs';
import { parseDate, programPeriods } from '../../../../shared/utils/vacationProgram';
import { campaignStages, periodNumber } from '../../../../shared/utils/vacationStages';
import { plural } from '../../../../utils/plural';

const dayMonth = (d) => dayjs(d).locale('ru').format('D MMMM');
const dayOf = (d) => dayjs(d).startOf('day').valueOf();
// Названия этапов бывают одинаковыми — с датами не спутать.
const stageName = (s) => `«${s.name}»${s.label ? ` (${s.label})` : ''}`;
const byId = (list) => new Map(list.map((x) => [x.id, x]));

/** Всё, чего нет на странице: выдачи, состав работ, сами задачи. Сбой — исключение. */
export async function loadReadiness(api, { items = [], blocks = [] }) {
  const sessionIds = [...items, ...blocks.map((b) => ({ session: b.session_id }))].map((x) => x.session).filter(Boolean);
  const sessions = byId(sessionIds.length ? await api.getSessionsByIds(sessionIds, { strict: true }) : []);
  const workIds = [...new Set([...sessions.values()].map((s) => s.work).filter(Boolean))];
  const variants = workIds.length ? await api.getVariantsByWorks(workIds, { strict: true }) : [];
  const taskIds = [...new Set(variants.flatMap((v) => v.tasks || []))];
  const tasks = byId(taskIds.length ? await api.getTasksByIds(taskIds, { strict: true }) : []);
  return { sessions, variants, tasks };
}

/** Сколько задач решает ученик по этой выдаче: первый вариант работы или теста. */
function taskCount(session, tasksOfWork) {
  if (!session) return 0;
  if (session.work) return tasksOfWork.get(session.work)?.[0]?.length || 0;
  return session.expand?.mc_test?.variants?.[0]?.tasks?.length || 0;
}

/**
 * → { problems: [{ key, tone: 'rose'|'amber', text, names? }], volume: [{ student, tasks, works }] }
 * rose — ученик задания или работы не увидит либо не сможет сдать; amber — стоит взглянуть.
 * volume — по убыванию числа задач.
 */
export function checkReadiness({ campaign, students = [], programs = {}, items = [], blocks = [], sessions = new Map(), variants = [], tasks = new Map() }) {
  const problems = [];
  const add = (tone, key, text, names) => problems.push({ key, tone, text, ...(names ? { names } : {}) });
  const stages = campaignStages(campaign);
  const deadline = parseDate(campaign?.deadline);
  const sharedBlocks = blocks.filter((b) => b.work_id || b.mc_test_id || b.session_id);

  // ── Кто что увидит ──
  if (!campaign?.group) add('rose', 'group', 'Класс не выбран — задание никто не увидит');
  const visible = (s) => programs[s.id] && programs[s.id].status !== 'archived';
  const without = students.filter((s) => !visible(s));
  if (without.length) add('rose', 'without', 'Не увидят задание, у них нет программы', without.map((s) => s.name));

  const itemsOf = new Map(students.map((s) => [s.id, visible(s) ? items.filter((it) => it.program === programs[s.id].id) : []]));
  const ready = students.filter(visible);
  if (ready.length) {
    if (!items.some((it) => it.session)) add('amber', 'personal', 'Личных работ пока нет ни у кого');
    for (const stage of stages) {
      const has = (s) => itemsOf.get(s.id).some((it) => it.session && periodNumber(it.params?.week) === stage.week);
      const withWork = ready.filter(has);
      const shared = sharedBlocks.some((b) => periodNumber(b.week) === stage.week);
      if (!withWork.length && !shared) add('amber', `empty:${stage.week}`, `В этапе ${stageName(stage)} нет ни одной работы`);
      // Кому-то личная работа дана, а кому-то забыли.
      const missed = withWork.length ? ready.filter((s) => !has(s)) : [];
      if (missed.length) add('amber', `missed:${stage.week}`, `Нет личной работы в этапе ${stageName(stage)}`, missed.map((s) => s.name));
    }
  }

  // ── Можно ли войти и сдать ──
  const owner = new Map(students.map((s) => [programs[s.id]?.id, s]));
  const entries = [
    ...sharedBlocks.map((b) => ({ title: b.title || b.work_title || 'Общая работа', who: 'общая', session: b.session_id, week: b.week, work: b.work_id, periods: stages })),
    ...items.filter((it) => it.session || it.params?.workId).map((it) => ({
      title: it.title || 'Работа', who: owner.get(it.program)?.name || '', session: it.session, week: it.params?.week, work: it.params?.workId,
      periods: programPeriods(programs[owner.get(it.program)?.id] || null, campaign),
    })),
  ];
  const label = (e) => (e.who ? `${e.title} (${e.who})` : e.title);
  const pick = (test) => entries.filter(test).map(label);
  const list = (tone, key, text, names) => { if (names.length) add(tone, key, text, names); };
  const sess = (e) => sessions.get(e.session);
  list('rose', 'nosession', 'Работа не открыта для решения', pick((e) => !sess(e)));
  list('rose', 'closed', 'Приём ответов закрыт', pick((e) => sess(e)?.is_open === false));

  // ── Сроки ──
  const periodEnd = (e) => e.periods.find((p) => p.stage && p.week === periodNumber(e.week))?.to || null;
  const due = (e) => parseDate(sess(e)?.deadline);
  list('amber', 'early', 'Срок работы раньше конца её этапа', pick((e) => due(e) && periodEnd(e) && dayOf(due(e)) < dayOf(periodEnd(e))));
  list('amber', 'strict', `Приём закроется раньше общего срока${deadline ? ` (${dayMonth(deadline)})` : ''}, досдать не выйдет`,
    pick((e) => due(e) && deadline && sess(e).strict_deadline === true && dayOf(due(e)) < dayOf(deadline)));
  const lastStage = stages.length ? new Date(Math.max(...stages.map((s) => s.to.getTime()))) : null;
  if (deadline && lastStage && dayOf(deadline) < dayOf(lastStage)) {
    add('amber', 'deadline', `Общий срок ${dayMonth(deadline)} раньше конца последнего этапа (${dayMonth(lastStage)})`);
  }
  stages.forEach((s, i) => {
    const next = stages[i + 1];
    if (next && next.from <= s.to) add('amber', `overlap:${s.week}`, `Этапы ${stageName(s)} и ${stageName(next)} пересекаются: ${dayMonth(next.from)} входит в оба`);
  });

  // ── Сами задачи ──
  const tasksOfWork = new Map();
  for (const v of variants) {
    if (!tasksOfWork.has(v.work)) tasksOfWork.set(v.work, []);
    tasksOfWork.get(v.work).push(v.tasks || []);
  }
  const workOf = (e) => sess(e)?.work || null;
  const tasksOf = (e) => (tasksOfWork.get(workOf(e)) || []).flat();
  list('rose', 'notasks', 'В работе нет задач', pick((e) => workOf(e) && !tasksOf(e).length));
  const codes = (test) => [...new Set(entries.flatMap(tasksOf))].map((id) => tasks.get(id)).filter((t) => t && test(t)).map((t) => t.code || t.id);
  list('amber', 'noanswer', 'Задачи без ответа — проверить их сервис не сможет', codes((t) => !String(t.answer || '').trim() && Number(t.exam_part) !== 2));
  list('amber', 'latex', 'Задачи с отметкой «Проверить LaTeX»', codes((t) => t.latex_needs_review));
  list('rose', 'lost', 'Часть задач удалена из банка', pick((e) => tasksOf(e).some((id) => !tasks.has(id))));

  // ── Объём ──
  const sharedCount = sharedBlocks.reduce((n, b) => n + taskCount(sessions.get(b.session_id), tasksOfWork), 0);
  const volume = ready.map((student) => {
    const own = itemsOf.get(student.id).filter((it) => it.session);
    return {
      student, works: own.length + sharedBlocks.length,
      tasks: sharedCount + own.reduce((n, it) => n + taskCount(sessions.get(it.session), tasksOfWork), 0),
    };
  }).sort((a, b) => b.tasks - a.tasks);

  problems.sort((a, b) => (a.tone === b.tone ? 0 : a.tone === 'rose' ? -1 : 1));
  return { problems, volume };
}

/** «Задач у ученика: от 28 до 138. Больше всех: Иванов Иван — 138, Петрова Анна — 120». */
export function volumeText(volume = []) {
  if (!volume.length) return '';
  const max = volume[0].tasks;
  const min = volume.at(-1).tasks;
  if (min === max) return `У каждого ученика по ${max} ${plural(max, 'задаче', 'задачи', 'задач')}.`;
  const top = volume.slice(0, 3).map((v) => `${v.student.name} — ${v.tasks}`).join(', ');
  return `Задач у ученика: от ${min} до ${max}. Больше всех: ${top}.`;
}
