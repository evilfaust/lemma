/**
 * Экран «Результаты» домашних тестов: лента тестов, таблицы «ученик × номер» и
 * «ученик × тест», ошибки одного теста. Чистые функции без сети и React;
 * данные — GET /api/lemma/daily-tests/results (api.getDailyTestResults).
 *
 * Строка ученика в тесте (row): status —
 *   done · late · unknown (сдан, время не известно) — работа есть;
 *   debt (срок прошёл) · new · started · blocked (ждёт допуска) · exempt · none (не назначен).
 * counted — входит ли в средний и в статистику номеров: работа, зачтённая за
 * другую, не считается дважды, непроверенная — только проверенными заданиями.
 */
import { cleanAnswer } from './answerChecker';
import { dailyMoscow, dailyStatus } from './dailyTests';
import { dailyRemediationAnswer } from './dailyRemediation';
import { WEEKDAYS, dayText, isAutoTitle } from './dailyDesk';
import { rightAnswer, sameAnswerKey } from './workResults';

const WEAK_SHARE = 0.55, WEAK_LIMIT = 4;
const DISCUSS_SHARE = 0.5, DISCUSS_LIMIT = 5, DISCUSS_MIN = 3;
const RECENT = 3;

export const percent = (part, whole) => (whole ? Math.round(part / whole * 100) : null);
/** «ЕГЭ-База. №7 Анализ графиков» → «Анализ графиков»: номер стоит рядом. */
export const topicName = title => String(title || '').replace(/^ЕГЭ[^№]*№\s*\d+\.?\s*/i, '').trim();
const byName = (a, b) => a.name.localeCompare(b.name, 'ru');
const SUBMITTED = new Set(['done', 'late', 'unknown']);
const WAITING = new Set(['new', 'started']);
const same = raw => sameAnswerKey(raw);

function timing(test, assignment) {
  if (assignment.timeliness === 'late') return 'late';
  if (assignment.timeliness === 'unknown') return 'unknown';
  if (assignment.timeliness === 'on_time') return 'done';
  const due = assignment.deadline || test.deadline;
  return due && Date.parse(assignment.submitted_at) > Date.parse(due) ? 'late' : 'done';
}

function rowStatus(test, assignment, now) {
  if (!assignment) return 'none';
  if (assignment.exempt) return 'exempt';
  if (assignment.state === 'submitted') return timing(test, assignment);
  if (test.state === 'cancelled') return 'none';
  const status = dailyStatus(test, assignment, now);
  if (status === 'attempt_blocked') return 'blocked';
  if (status === 'overdue' || status === 'closed') return 'debt';
  return status === 'started' ? 'started' : 'new';
}

function makeCell(task, result, assignment) {
  const raw = String(assignment.responses?.[task.key] ?? '');
  const onlyMarks = assignment.entry_mode === 'marks';
  const pending = result.score === null || result.score === undefined;
  const max = Number(result.max_score) || 1, score = pending ? null : Number(result.score) || 0;
  const mark = assignment.overrides?.[task.key]?.score;
  const before = dailyRemediationAnswer(assignment.remediation, task.key, raw);
  return {
    key: task.key, number: task.number, task, raw, text: cleanAnswer(raw), same: same(raw),
    score, max, pending, correct: !pending && score >= max, partial: !pending && score > 0 && score < max,
    blank: !onlyMarks && !raw.trim(), onlyMarks, written: !!task.manual,
    accepted: !onlyMarks && !task.manual && mark !== null && mark !== undefined && mark >= max,
    before: before && before.first !== 'пусто' ? before.first : before ? '' : null,
  };
}

function makeRow(test, student, assignment, now) {
  const status = rowStatus(test, assignment, now), submitted = SUBMITTED.has(status);
  const row = { test, student, assignment: assignment || null, status, submitted, cells: null, score: null, max: null, pct: null, counted: false, review: false, filled: assignment?.filled || 0 };
  if (!submitted) return row;
  row.variant = assignment.variant;
  row.review = assignment.grading_state === 'awaiting_review';
  row.score = Number(assignment.score) || 0;
  row.max = Number(assignment.max_score) || 0;
  row.pct = row.review ? null : percent(row.score, row.max);
  const results = new Map((assignment.results || []).map(item => [item.key, item]));
  if (assignment.entry_mode !== 'score' && results.size) {
    row.cells = new Map();
    for (const task of test.variants.find(variant => variant.number === assignment.variant)?.tasks || []) {
      const result = results.get(task.key);
      if (result) row.cells.set(task.number, makeCell(task, result, assignment));
    }
  }
  return row;
}

/** Работа → номер строки «один источник»: зачёт и сама зачтённая работа — одно и то же. */
const sourceKey = assignment => (assignment.credit_kind ? `${assignment.credit_kind}:${assignment.credit_id}` : `daily:${assignment.id}`);

function makeTest(raw, people, byStudent, now) {
  const auto = isAutoTitle(raw.title, raw.opens_at), day = dayText(raw.opens_at);
  const test = { id: raw.id, raw, state: raw.state, deadline: raw.deadline, variants: raw.variants || [], cancelled: raw.state === 'cancelled',
    label: auto ? day : raw.title, when: auto ? `${day}, ${WEEKDAYS[dailyMoscow(raw.opens_at).day()]}` : raw.title, name: auto ? `тест ${day}` : `«${raw.title}»`, title: auto ? `Тест ${day}` : raw.title };
  test.rows = new Map(people.map(student => [student.id, makeRow({ ...raw, variants: test.variants }, student, byStudent.get(student.id), now)]));
  // Кто уже не в классе, нужен, только если успел сдать.
  for (const [id, row] of test.rows) if (row.student.left && !row.submitted) test.rows.delete(id);
  for (const row of test.rows.values()) row.test = test;
  test.list = [...test.rows.values()];
  test.submitted = test.list.filter(row => row.submitted);
  test.need = test.list.filter(row => row.status !== 'none' && row.status !== 'exempt').length;
  test.waiting = test.list.filter(row => WAITING.has(row.status));
  test.open = test.waiting.length > 0;
  test.accepting = test.state === 'published' && !raw.intake_closed && Date.parse(raw.deadline) > now;
  test.repeats = new Map();
  for (const row of test.submitted) for (const cell of row.cells?.values() || []) {
    if (cell.correct || cell.blank || cell.pending || cell.written || cell.onlyMarks) continue;
    const key = `${row.variant}|${cell.number}|${cell.same}`;
    test.repeats.set(key, (test.repeats.get(key) || 0) + 1);
  }
  return test;
}

/**
 * Всё для экрана. Тесты — от новых к старым; ещё не открытые, черновики и
 * отменённые без сдач не показываются, отменённые со сдачами — вне сводки.
 */
export function buildDailyResults(data, now = Date.now()) {
  const shown = (data.tests || []).filter(test => (test.purpose || 'regular') === 'regular' && Array.isArray(test.variants)
    && Date.parse(test.opens_at) <= now
    && (test.state === 'published' || (test.state === 'cancelled' && data.assignments.some(item => item.test === test.id && item.state === 'submitted'))));
  const ids = new Set(shown.map(test => test.id)), byTest = new Map(shown.map(test => [test.id, new Map()]));
  const people = new Map((data.students || []).map(student => [student.id, { id: student.id, name: String(student.name || '').trim() || 'Без имени' }]));
  for (const assignment of data.assignments || []) {
    if (!ids.has(assignment.test)) continue;
    byTest.get(assignment.test).set(assignment.student, assignment);
    if (!people.has(assignment.student) && assignment.state === 'submitted') people.set(assignment.student, { id: assignment.student, name: assignment.student_name || 'Без имени', left: true });
  }
  const students = [...people.values()].sort(byName);
  const tests = shown.sort((a, b) => Date.parse(b.opens_at) - Date.parse(a.opens_at) || b.sequence - a.sequence).map(test => makeTest(test, students, byTest.get(test.id), now));

  const seen = new Set();
  const rows = tests.filter(test => !test.cancelled).flatMap(test => test.submitted);
  // Сначала собственные сдачи: зачтённая по ним строка — повтор, а не наоборот.
  for (const row of [...rows].sort((a, b) => Number(!!a.assignment.credit_kind) - Number(!!b.assignment.credit_kind))) {
    const key = sourceKey(row.assignment);
    row.counted = !seen.has(key) && !row.assignment.needs_review;
    seen.add(key);
  }
  for (const test of tests) if (test.cancelled) for (const row of test.submitted) row.counted = true;

  const topics = new Map();
  for (const test of tests) for (const variant of test.variants) for (const task of variant.tasks) {
    if (!topics.has(task.number)) topics.set(task.number, topicName(data.topics?.[task.topic]));
  }
  // Пересдачи и повторения — личные работы ученика.
  const extras = (data.tests || []).filter(test => ['retake', 'practice'].includes(test.purpose) && test.state === 'published').flatMap(test => (data.assignments || [])
    .filter(item => item.test === test.id).map(assignment => ({ test, assignment, status: rowStatus(test, assignment, now), purpose: test.purpose, opened: Date.parse(test.opens_at) <= now })));
  const next = (data.tests || []).filter(test => test.state === 'published' && Date.parse(test.opens_at) > now).sort((a, b) => Date.parse(a.opens_at) - Date.parse(b.opens_at))[0] || null;
  return { tests, students, extras, next, topics, subtopics: data.subtopics || {}, numbers: [...topics.keys()].sort((a, b) => a - b) };
}

/** Тесты сводки: «Последние 3» или все с начала года; отменённые — никогда. */
export const periodTests = (tests, period) => { const list = tests.filter(test => !test.cancelled); return period === 'recent' ? list.slice(0, RECENT) : list; };
export const hasRecent = tests => tests.filter(test => !test.cancelled).length > RECENT;

const counted = tests => tests.flatMap(test => test.submitted.filter(row => row.counted));

/** Средний результат тестов, %; null — считать не по чему. */
export function averageOf(tests) {
  const rows = counted(tests).filter(row => row.pct !== null);
  return percent(rows.reduce((sum, row) => sum + row.score, 0), rows.reduce((sum, row) => sum + row.max, 0));
}

/** Сколько решили номер: { ok, of }. */
export function numberStat(tests, number) {
  const cells = counted(tests).map(row => row.cells?.get(number)).filter(cell => cell && !cell.pending);
  return { ok: cells.filter(cell => cell.correct).length, of: cells.length };
}

const rowsOf = (tests, studentId) => tests.map(test => test.rows.get(studentId)).filter(Boolean);

export function studentAverage(tests, studentId) {
  const rows = rowsOf(tests, studentId).filter(row => row.counted && row.pct !== null);
  return percent(rows.reduce((sum, row) => sum + row.score, 0), rows.reduce((sum, row) => sum + row.max, 0));
}

/** Номер у ученика: of и bad — сколько раз был и сколько раз ошибся, list — по всем тестам. */
export function studentNumber(tests, studentId, number) {
  const list = tests.map(test => { const row = test.rows.get(studentId); return { test, row, cell: row?.cells?.get(number) || null }; });
  const known = list.filter(item => item.cell && !item.cell.pending && item.row.counted);
  return { list, of: known.length, bad: known.filter(item => !item.cell.correct).length };
}

/** Насколько часто ошибается — оттенок клетки таблицы «По номерам». */
export function badTone(bad, of) {
  if (!bad) return 'is-ok';
  const share = bad / of;
  return share <= 0.25 ? 'is-e1' : share <= 0.5 ? 'is-e2' : share <= 0.75 ? 'is-e3' : 'is-e4';
}

/** Сводка «Все вместе». Тест, который ещё решают, ждёт только тех, кто его сдал. */
export function overviewOf(tests, students) {
  const due = tests.flatMap(test => test.list.filter(row => row.submitted || row.status === 'debt'));
  const submitted = due.filter(row => row.submitted), timed = due.filter(row => row.status !== 'unknown');
  const per = pick => students.map(student => ({ student, tests: tests.filter(test => pick(test.rows.get(student.id))) }));
  return {
    submitted: submitted.length, need: due.length,
    onTime: percent(timed.filter(row => row.status === 'done').length, timed.length), average: averageOf(tests),
    debts: per(row => row?.status === 'debt').filter(item => item.tests.length),
    late: per(row => row?.status === 'late').filter(item => item.tests.length > 1),
    blocked: tests.flatMap(test => test.list.filter(row => row.status === 'blocked')),
    open: tests.filter(test => test.open),
  };
}

/** Слабые номера: решили меньше 55 %, самые трудные первыми. */
export function weakNumbers(tests, numbers, students) {
  return numbers.map(number => ({ number, ...numberStat(tests, number) })).filter(item => item.of >= DISCUSS_MIN && item.ok / item.of < WEAK_SHARE)
    .sort((a, b) => a.ok / a.of - b.ok / b.of || a.number - b.number).slice(0, WEAK_LIMIT)
    .map(item => {
      const per = students.map(student => ({ student, ...studentNumber(tests, student.id, item.number) })).filter(one => one.of);
      return { ...item, never: per.filter(one => one.of > 1 && one.bad === one.of).map(one => one.student), everyone: per.every(one => one.bad < one.of) };
    });
}

/** Вид клетки теста: ok · wait (проверяет учитель) · none · twin (так же ошибся кто-то ещё) · bad. */
export function cellTone(test, row, cell) {
  if (cell.pending) return 'wait';
  if (cell.correct) return 'ok';
  if (cell.blank) return 'none';
  return test.repeats.get(`${row.variant}|${cell.number}|${cell.same}`) > 1 && !cell.onlyMarks && !cell.written ? 'twin' : 'bad';
}

/** Что написать в клетке: верный ответ не повторяем, засчитанный учителем — показываем. */
export function cellText(cell) {
  if (cell.pending) return '?';
  if (cell.partial) return String(cell.score);
  if (cell.correct) return cell.accepted ? cell.text || '–' : '';
  if (cell.onlyMarks || cell.written) return '✗';
  return cell.text || '–';
}

/** Ответ словами — для чтения с экрана и панелей. */
export function answerWords(cell) {
  if (cell.pending) return 'ждёт проверки';
  if (cell.partial) return `${cell.score} из ${cell.max}`;
  if (cell.written) return cell.correct ? 'решено' : 'не решено';
  if (cell.onlyMarks) return cell.correct ? 'верно' : 'неверно';
  return cell.text || (cell.correct ? 'засчитано без ответа' : 'нет ответа');
}

/** Один тест: кто в каком состоянии и разброс результатов. */
export function testSummary(test) {
  const rows = test.submitted.filter(row => row.pct !== null), group = status => test.list.filter(row => row.status === status);
  return { average: averageOf([test]), min: rows.length ? Math.min(...rows.map(row => row.pct)) : null, max: rows.length ? Math.max(...rows.map(row => row.pct)) : null,
    debt: group('debt'), started: group('started'), fresh: group('new'), late: group('late'), exempt: group('exempt'), blocked: group('blocked'), none: group('none'),
    review: test.submitted.filter(row => row.review) };
}

/** Ответы на номер в одном варианте: ошибки (частые первыми), потом верные. */
export function answerGroups(test, number, variant) {
  const groups = new Map();
  for (const row of test.submitted) {
    const cell = row.cells?.get(number);
    if (!cell || row.variant !== variant) continue;
    const key = `${cell.pending ? '?' : cell.correct}|${cell.written || cell.onlyMarks || cell.partial ? answerWords(cell) : cell.same}`;
    if (!groups.has(key)) groups.set(key, { key, cell, rows: [] });
    groups.get(key).rows.push(row);
  }
  const rank = ({ cell }) => (cell.pending ? 0 : cell.correct ? 2 : 1);
  return [...groups.values()].sort((a, b) => rank(a) - rank(b) || b.rows.length - a.rows.length);
}

/** «Что разобрать»: номера, которые решили меньше половины. */
export function toDiscuss(test, numbers) {
  if (test.submitted.length < DISCUSS_MIN) return [];
  return numbers.map(number => ({ number, ...numberStat([test], number) })).filter(item => item.of && item.ok / item.of < DISCUSS_SHARE)
    .sort((a, b) => a.ok / a.of - b.ok / b.of || a.number - b.number).slice(0, DISCUSS_LIMIT)
    .map(item => {
      const wrong = test.variants.flatMap(variant => answerGroups(test, item.number, variant.number)).filter(group => !group.cell.correct && !group.cell.pending);
      const blank = wrong.filter(group => group.cell.blank).reduce((sum, group) => sum + group.rows.length, 0);
      const common = wrong.filter(group => !group.cell.blank && !group.cell.written && !group.cell.onlyMarks && group.rows.length > 1).sort((a, b) => b.rows.length - a.rows.length)[0];
      return { ...item, blank: blank > 2 && blank >= (item.of - item.ok) / 2 ? blank : 0, common: common ? { count: common.rows.length, text: common.cell.text } : null };
    });
}

/** Порядок строк: по алфавиту или по результату (без результата — в конце). */
export function orderStudents(students, sort, valueOf) {
  if (sort !== 'score') return [...students].sort(byName);
  return [...students].sort((a, b) => (valueOf(b) ?? -1) - (valueOf(a) ?? -1) || byName(a, b));
}

/** Все письменные решения и зачёты, ждущие учителя, — и в пересдачах тоже. */
export function awaitingRows(model) {
  return [...model.tests.flatMap(test => test.submitted.filter(row => row.review).map(row => ({ assignment: row.assignment, name: row.student.name, where: test.name }))),
    ...model.extras.filter(item => item.assignment.state === 'submitted' && item.assignment.grading_state === 'awaiting_review')
      .map(item => ({ assignment: item.assignment, name: item.assignment.student_name, where: item.test.title }))];
}

/** Можно ли засчитать ответы этой работы: правило сервера (edit_answers). */
export function canAccept(row, series) {
  const a = row?.assignment;
  return !!(row?.submitted && !row.test.cancelled && !a.credit_kind && !a.exempt && a.entry_mode !== 'score' && series?.tools_enabled && series.tool_flags?.manual !== false);
}

/** Тело действия «Засчитать»: прочие ручные баллы сервер сохраняет сам. */
export function acceptBody(row, number, requestId) {
  const a = row.assignment, cell = row.cells.get(number);
  return { id: a.id, revision: a.revision, request_id: requestId, reason: 'Засчитано учителем', mode: a.entry_mode || 'answers', responses: a.responses || {},
    marks: [{ key: cell.key, score: cell.max, comment: a.feedback?.[cell.key] || '' }] };
}

export const rightOf = task => rightAnswer(task?.answer);
