/**
 * Экран «Домашние тесты» (3.9.627): строки списка, даты и состав нового теста.
 * Чистые функции без сети. Время везде московское, даты — ISO со смещением.
 *
 * Один тест для нескольких классов — это по записи на класс с общим `pack`.
 * На экране они стоят одной строкой, пока у них одинаковые состав и даты.
 */
import { dailyMoscow, dailyRecordId } from './dailyTests';
import { planPayload } from './dailyWeekPlan';
import { plural } from './todayDesk';

export { plural };
export const MAX_TESTS = 6;
export const BASE_SIZE = 21;
export const USUAL = { weekdays: [1, 3, 5], opens_time: '08:00', deadline_time: '22:00', deadline_days: 1, strict: false };
export const WEEKDAYS = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];

export const students = n => `${n} ${plural(n, 'ученик', 'ученика', 'учеников')}`;
export const studentsOf = n => `${n} ${plural(n, 'ученика', 'учеников', 'учеников')}`;
export const testsCount = n => `${n} ${plural(n, 'тест', 'теста', 'тестов')}`;

export const dayKey = value => dailyMoscow(value).format('YYYY-MM-DD');
export const dayText = value => dailyMoscow(value).format('D MMMM');
export const timeText = value => dailyMoscow(value).format('HH:mm');
/** «26 января, 22:00» */
export const momentText = value => dailyMoscow(value).format('D MMMM, HH:mm');
export const at = (day, time) => `${day}T${time}:00+03:00`;
export const addDays = (day, n) => dailyMoscow(at(day, '12:00')).add(n, 'day').format('YYYY-MM-DD');

/* ── Название ── */
export const testTitle = opensAt => `Тест ${dayText(opensAt)}`;
/** Название подставлено программой (и прежнее «ЕДТ · 18.01») — меняется вместе с датой. */
export function isAutoTitle(title, opensAt) {
  const text = String(title || '').trim();
  return !text || text === testTitle(opensAt) || /^ЕДТ\s*·\s*\d\d\.\d\d$/.test(text);
}
export const shownTitle = test => (isAutoTitle(test.title, test.opens_at) ? testTitle(test.opens_at) : test.title);

/* ── Строки списка ── */
export const PHASES = [
  ['late', 'Не опубликованы, дата прошла'],
  ['live', 'Идут сейчас'],
  ['draft', 'Черновики'],
  ['plan', 'Откроются сами'],
  ['past', 'Прошли'],
  ['cancelled', 'Отменены'],
];

export function phaseOf(test, now) {
  const opens = Date.parse(test.opens_at), due = Date.parse(test.deadline);
  if (test.state === 'cancelled') return 'cancelled';
  // Сегодняшний черновик ещё можно выдать: он откроется сразу.
  if (test.state === 'draft') return due <= now || dayKey(test.opens_at) < dayKey(now) ? 'late' : 'draft';
  if (opens > now) return 'plan';
  return due > now ? 'live' : 'past';
}

const sameRow = test => [test.pack || test.id, test.state, Date.parse(test.opens_at), Date.parse(test.deadline),
  test.strict_deadline, test.intake_closed, test.title, test.revision, test.purpose].join('|');

/** Сводка строки: сданное складывается по классам, проценты — по баллам. */
function totals(tests) {
  const sum = field => tests.reduce((all, test) => all + (test[field] || 0), 0);
  const losses = new Map();
  for (const [number, points, total] of tests.flatMap(test => test.losses || [])) {
    const known = losses.get(number) || { number, points: 0, total: 0 };
    losses.set(number, { number, points: known.points + points, total: known.total + total });
  }
  const assigned = sum('assigned') - sum('exempt'), submitted = sum('submitted'), max = sum('max');
  const graded = submitted - sum('review');
  return {
    assigned, submitted, review: sum('review'), started: sum('started'),
    average: graded > 0 && max > 0 ? sum('score') / graded : null,
    out_of: graded > 0 ? max / graded : null,
    hardest: [...losses.values()].filter(row => row.total > 0 && row.points / row.total >= 0.4)
      .sort((a, b) => b.points / b.total - a.points / a.total || a.number - b.number).slice(0, 3).map(row => row.number),
  };
}

export function deskRows(overview, now) {
  const classes = new Map((overview?.classes || []).map(group => [group.id, group]));
  const rows = new Map();
  for (const test of overview?.tests || []) {
    const key = sameRow(test);
    rows.set(key, [...(rows.get(key) || []), test]);
  }
  const order = [...classes.keys()];
  return [...rows.values()].map(list => {
    const tests = [...list].sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group));
    const [first] = tests;
    return {
      key: tests.map(test => test.id).join('-'), ids: tests.map(test => test.id), tests, pack: first.pack || first.id,
      title: shownTitle(first), raw_title: first.title, state: first.state, phase: phaseOf(first, now),
      opens_at: first.opens_at, deadline: first.deadline, strict_deadline: !!first.strict_deadline, intake_closed: !!first.intake_closed,
      purpose: first.purpose, student: first.purpose === 'regular' ? '' : first.student, variants: first.variants, empty: !first.tasks,
      classes: tests.map(test => ({ ...(classes.get(test.group) || { id: test.group, name: 'Класс', students: [] }), test })),
      ...totals(tests),
    };
  });
}

/** Разделы списка: будущее — по порядку дат, прошедшее — от последнего. */
export function deskSections(rows, group = '') {
  const shown = rows.filter(row => !group || row.classes.some(item => item.id === group));
  return PHASES.map(([phase, title]) => ({
    phase, title,
    rows: shown.filter(row => row.phase === phase).sort((a, b) => {
      const order = Date.parse(a.opens_at) - Date.parse(b.opens_at);
      return ['past', 'cancelled'].includes(phase) ? -order : order;
    }),
  })).filter(section => section.rows.length);
}

const decimal = value => String(Math.round(value * 10) / 10).replace('.', ',');

/** Подпись под классами: что с тестом и что из этого следует. */
export function rowNote(row, now) {
  const due = `сдать до ${momentText(row.deadline)}`;
  if (row.phase === 'late') return `Ученики его не увидели: тест должен был открыться ${dayText(row.opens_at)}`;
  if (row.phase === 'draft' || row.phase === 'plan') {
    if (row.empty) return `Задач ещё нет. ${dayText(row.opens_at)}, ${due}`;
    return Date.parse(row.opens_at) <= now ? `Откроется сразу после публикации, ${due}` : `Откроется в ${timeText(row.opens_at)}, ${due}`;
  }
  if (row.phase === 'cancelled') return row.submitted ? `Отменён. Результаты ${studentsOf(row.submitted)} сохранены` : 'Отменён, долга ни у кого нет';
  if (row.intake_closed && row.phase === 'live') return 'Приём закрыт';
  if (row.phase === 'live') return `${due[0].toUpperCase()}${due.slice(1)}`;
  if (row.average === null) return row.submitted ? 'Сданное ждёт проверки' : 'Никто не сдал';
  const mean = `Средний результат ${decimal(row.average)} из ${decimal(row.out_of)}`;
  return row.hardest.length ? `${mean}. Труднее всего: ${row.hardest.map(number => `№${number}`).join(', ')}` : mean;
}

/* ── Кому ── */
/** Классы последнего теста — с них начинается новый. */
export function lastGroups(overview) {
  const open = new Set((overview?.classes || []).filter(group => group.open && group.students.length).map(group => group.id));
  const [last] = (overview?.tests || []).filter(test => test.purpose === 'regular' && test.state !== 'cancelled' && open.has(test.group))
    .sort((a, b) => Date.parse(b.opens_at) - Date.parse(a.opens_at));
  if (!last) return open.size === 1 ? [...open] : [];
  return [...new Set(overview.tests.filter(test => (test.pack || test.id) === (last.pack || last.id) && open.has(test.group)).map(test => test.group))];
}
export function groupsProblem(classes, groups) {
  if (!groups.length) return 'Выберите хотя бы один класс';
  const bare = groups.find(item => item.recipients && !item.recipients.length);
  return bare ? `${classes.find(group => group.id === bare.id)?.name || 'Класс'}: не выбран ни один ученик` : '';
}
/** Число получателей класса: null — весь класс. */
export const chosenCount = (group, recipients) => (recipients ? recipients.length : group.students.length);
export const groupsPayload = groups => groups.map(item => ({ id: item.id, recipients: item.recipients ?? null }));

/* ── Когда ── */
export function usualOf(classes) {
  const saved = classes.flatMap(group => (group.series || []).filter(series => series.exam_type === 'base' && series.state === 'active')
    .map(series => series.schedule)).find(schedule => schedule?.weekdays?.length);
  return { ...USUAL, ...Object.fromEntries(Object.entries(saved || {}).filter(([key]) => key in USUAL)) };
}

/** Ближайший понедельник, с которого вся неделя ещё впереди. */
export function nextWeek(now) {
  const today = dailyMoscow(now);
  return today.add((8 - today.day()) % 7 || 7, 'day').format('YYYY-MM-DD');
}
export function mondayOf(day) {
  const value = dailyMoscow(at(day, '12:00'));
  return value.subtract((value.day() + 6) % 7, 'day').format('YYYY-MM-DD');
}

/** Каникулы и выходные школьного календаря, попавшие на дату ('' — учебный день). */
export function holidayOn(events, day) {
  const found = (events || []).find(event => event.kind === 'holiday' && String(event.date_start).slice(0, 10) <= day
    && String(event.date_end || event.date_start).slice(0, 10) >= day);
  return found ? found.title || 'каникулы' : '';
}

/** Дни недели формы; каникулы пропускаются сами. */
export const weekDays = (when, events) => [...when.weekdays].sort((a, b) => a - b).map(number => {
  const day = addDays(when.monday, number - 1);
  return { day, holiday: holidayOn(events, day) };
});

/** Дни, на которые у выбранных классов уже назначен тест (skip — id самого теста). */
export function takenDays(tests, groups, skip = []) {
  const days = new Set((tests || []).filter(test => groups.includes(test.group) && test.state !== 'cancelled' && test.purpose === 'regular'
    && !skip.includes(test.id)).map(test => dayKey(test.opens_at)));
  return day => days.has(day);
}
/** Ближайший привычный день, начиная с завтра: не каникулы и без другого теста. */
export function freeDay(now, usual, events, taken = () => false) {
  const today = dayKey(now);
  for (let i = 1; i < 120; i += 1) {
    const day = addDays(today, i), number = dailyMoscow(at(day, '12:00')).day() || 7;
    if (usual.weekdays.includes(number) && !holidayOn(events, day) && !taken(day)) return day;
  }
  return addDays(today, 1);
}

/** Начальные даты формы: привычное время класса, первая неделя, где есть куда ставить тест. */
export function defaultWhen(now, usual, events, { mode = 'week', taken } = {}) {
  let monday = nextWeek(now);
  for (let i = 0; i < 20 && weekDays({ ...usual, monday }, events).every(item => item.holiday || taken?.(item.day)); i += 1) monday = addDays(monday, 7);
  const day = freeDay(now, usual, events, taken);
  const { weekdays, opens_time, deadline_time, deadline_days, strict } = usual;
  return { mode, monday, weekdays, day, due: addDays(day, deadline_days), opens_time, deadline_time, deadline_days, strict };
}

/** Даты формы → тесты: { opens_at, deadline, title }. */
export function slotsOf(when, events = []) {
  const days = when.mode === 'one' ? [when.day] : weekDays(when, events).filter(item => !item.holiday).map(item => item.day);
  return days.map(day => {
    const opens_at = at(day, when.opens_time);
    return { opens_at, deadline: at(when.mode === 'one' ? when.due : addDays(day, when.deadline_days), when.deadline_time), title: testTitle(opens_at) };
  });
}
/** Готовый тест → поля формы одного теста. */
export const whenOf = test => ({ mode: 'one', day: dayKey(test.opens_at), due: dayKey(test.deadline),
  opens_time: timeText(test.opens_at), deadline_time: timeText(test.deadline), strict: !!test.strict_deadline });

/** Ошибка дат ('' — всё верно): с ней тест не создать и не выдать. */
export function whenProblem(slots, now) {
  if (!slots.length) return 'Выберите хотя бы один день';
  if (slots.length > MAX_TESTS) return `За один раз можно собрать до ${MAX_TESTS} тестов`;
  if (slots.some(slot => !Number.isFinite(Date.parse(slot.opens_at)) || !Number.isFinite(Date.parse(slot.deadline)))) return 'Укажите дату и время';
  if (slots.some(slot => Date.parse(slot.deadline) <= Date.parse(slot.opens_at))) return 'Срок сдачи должен быть позже открытия';
  if (slots.some(slot => dayKey(slot.opens_at) < dayKey(now))) return 'Дата уже прошла. С такой датой тест опубликовать нельзя';
  if (slots.some(slot => Date.parse(slot.deadline) <= now)) return 'Срок сдачи уже прошёл';
  return '';
}

/** Предупреждения, которые не мешают собрать тест. */
export function whenWarnings(slots, { now, events, tests = [], classes = [], skip = [] }) {
  const result = [];
  if (whenProblem(slots, now)) return result;
  if (slots.some(slot => Date.parse(slot.opens_at) <= now && dayKey(slot.opens_at) === dayKey(now))) result.push('Время открытия уже прошло: тест откроется сразу после публикации');
  for (const slot of slots) {
    const day = dayKey(slot.opens_at), holiday = holidayOn(events, day);
    if (holiday) result.push(`${dayText(slot.opens_at)} — ${holiday}`);
    const busy = classes.filter(group => tests.some(test => test.group === group.id && test.state !== 'cancelled' && test.purpose === 'regular'
      && !skip.includes(test.id) && dayKey(test.opens_at) === day)).map(group => group.name);
    if (busy.length) result.push(`${dayText(slot.opens_at)} у ${busy.join(' и ')} уже есть тест`);
  }
  return result;
}

/* ── Что внутри ── */
export const ANY = 'any';
/** Номера из генераторов, где они есть: какой именно тип — выбирается при подборе. */
export const generatorPlan = numbers => Object.fromEntries(numbers.map(number => [number, { subtopics: [], generator: ANY }]));

/** Последний состав выбранных классов: первого, у кого он есть. */
export const lastPlanOf = classes => classes.find(group => group.last)?.last || null;

/** Прошлый состав: тем и генераторов, которых больше нет, в нём не остаётся.
 * numbers — [{ number, topic, subtopics }], generatorsOf(row, selected) — доступные типы. */
export function cleanPlan(plan, numbers, generatorsOf) {
  const result = {};
  for (const row of numbers) {
    const entry = plan?.[row.number];
    if (!entry || !row.topic) continue;
    const subtopics = (entry.subtopics || []).filter(id => row.subtopics.some(item => item.id === id));
    const known = entry.generator ? generatorsOf(row, subtopics) : [];
    const generator = !known.length ? '' : known.some(item => item.id === entry.generator) ? entry.generator : ANY;
    if (subtopics.length || generator) result[row.number] = { subtopics, generator };
  }
  return result;
}

const planKey = plan => JSON.stringify(Object.entries(planPayload(plan)).sort(([a], [b]) => a - b));
export const samePlan = (a, b) => planKey(a) === planKey(b);

export function planCounts(plan, size = BASE_SIZE) {
  const generated = Object.values(planPayload(plan)).filter(entry => entry.generator).length;
  return { generated, bank: size - generated };
}
export function planText(plan) {
  const { generated, bank } = planCounts(plan);
  if (!generated) return 'Все номера из банка';
  const word = `${generated} ${plural(generated, 'номер', 'номера', 'номеров')} из генератора`;
  return bank ? `${word}, ${bank} из банка` : 'Все номера из генератора';
}

/** Тесты формы для сервера. id — набора: повтор запроса не создаст второй. */
export const packItems = (slots, strict) => slots.map(slot => ({ id: dailyRecordId(), title: slot.title, opens_at: slot.opens_at, deadline: slot.deadline, strict_deadline: !!strict }));

/* ── Проверка ── */
/** Что мешает опубликовать: '' | 'date' | 'empty'. */
export function publishBlock(rows, now) {
  if (rows.some(row => row.empty)) return 'empty';
  return rows.some(row => phaseOf(row, now) === 'late') ? 'date' : '';
}

/** Кто увидит тест: «11 БАЗА и 10 БАЗА», при выборе — «2 из 11 БАЗА». */
export function audience(row) {
  const parts = row.classes.map(group => ({ group, count: chosenCount(group, group.test.recipients), all: !group.test.recipients }));
  const total = row.state === 'draft' ? parts.reduce((sum, part) => sum + part.count, 0) : row.assigned;
  return { total, text: parts.map(part => (part.all ? part.group.name : `${part.group.name} — ${part.count} из ${part.group.students.length}`)).join(' и ') };
}

export function publishLabel(count) {
  return count === 1 ? 'Опубликовать' : count === 2 ? 'Опубликовать оба' : `Опубликовать все ${count}`;
}
export function removeLabel(count) {
  return count === 2 ? 'Удалить оба' : 'Удалить все';
}
