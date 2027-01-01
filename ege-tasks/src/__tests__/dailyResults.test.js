import { describe, expect, it } from 'vitest';
import {
  acceptBody, answerGroups, averageOf, awaitingRows, badTone, buildDailyResults, canAccept, cellText, cellTone, hasRecent, numberStat, orderStudents, overviewOf,
  periodTests, studentAverage, studentNumber, testSummary, toDiscuss, topicName, weakNumbers,
} from '../utils/dailyResults';

const NOW = Date.parse('2027-01-20T12:00:00Z'), N = 4;
const task = number => ({ key: `k${number}`, number, topic: `tp${number}`, subtopics: [], answer: String(number), max_score: 1, manual: false });
const jan = day => `2027-01-${String(day).padStart(2, '0')}`;
const test = (id, day, more = {}) => ({ id, title: '', state: 'published', purpose: 'regular', sequence: day, opens_at: `${jan(day)}T05:00:00Z`, deadline: `${jan(day + 1)}T19:00:00Z`,
  variants: [{ number: 1, tasks: Array.from({ length: N }, (_, i) => task(i + 1)) }], ...more });
const base = (id, testId, student, more) => ({ id, test: testId, student, student_name: student, variant: 1, state: 'assigned', max_score: N, revision: 1, entry_mode: 'answers', ...more });
/** answers — по номерам; верный ответ равен номеру. */
const sent = (id, testId, student, answers, more = {}) => {
  const results = answers.map((answer, i) => ({ key: `k${i + 1}`, number: i + 1, score: answer === String(i + 1) ? 1 : 0, max_score: 1 }));
  return base(id, testId, student, { state: 'submitted', grading_state: 'graded', timeliness: 'on_time', overrides: {}, responses: Object.fromEntries(answers.map((answer, i) => [`k${i + 1}`, answer])),
    results, score: results.reduce((sum, item) => sum + item.score, 0), ...more });
};
const names = { a: 'Белова', b: 'Антонов', c: 'Громова', d: 'Дьяков' };
const build = (tests, assignments, more = {}) => buildDailyResults({ tests, assignments, students: Object.entries(names).map(([id, name]) => ({ id, name })), topics: { tp1: 'ЕГЭ-База. №1 Вычисления' }, subtopics: {}, ...more }, NOW);
const only = (model, id) => model.tests.find(item => item.id === id);

describe('результаты домашних тестов: состояния', () => {
  it('сдан, поздно, долг, решает, освобождение, ждёт допуска, не назначен', () => {
    const model = build([test('t1', 10), test('t2', 20, { deadline: '2027-01-21T19:00:00Z' })], [
      sent('1', 't1', 'a', ['1', '2', '3', '4']), sent('2', 't1', 'b', ['1', '', '', ''], { timeliness: 'late' }), base('3', 't1', 'c'), base('4', 't1', 'd', { exempt: true }),
      base('5', 't2', 'a', { state: 'started', filled: 2 }), base('6', 't2', 'b'), base('7', 't2', 'c', { attempt_blocked: true }),
    ]);
    const state = (id, student) => only(model, id).rows.get(student).status;
    expect(['a', 'b', 'c', 'd'].map(id => state('t1', id))).toEqual(['done', 'late', 'debt', 'exempt']);
    expect(['a', 'b', 'c', 'd'].map(id => state('t2', id))).toEqual(['started', 'new', 'blocked', 'none']);
    expect(model.tests.map(item => item.id)).toEqual(['t2', 't1']);
    expect(only(model, 't1').need).toBe(3);
    const total = overviewOf(model.tests, model.students);
    expect(total).toMatchObject({ submitted: 2, need: 3, onTime: 33, average: 63 });
    expect(total.debts.map(item => item.student.id)).toEqual(['c']);
    expect(total.open.map(item => item.id)).toEqual(['t2']);
  });

  it('личный срок решает, долг ли это', () => {
    const model = build([test('t1', 10)], [base('1', 't1', 'a', { deadline: '2027-01-25T19:00:00Z' }), base('2', 't1', 'b')]);
    expect(only(model, 't1').rows.get('a').status).toBe('new');
    expect(only(model, 't1').rows.get('b').status).toBe('debt');
  });

  it('черновик, будущий тест и отменённый без сдач не показываются; отменённый со сдачами — вне сводки', () => {
    const model = build([test('draft', 9, { state: 'draft', variants: undefined }), test('soon', 25), test('off', 8, { state: 'cancelled' }), test('offdone', 7, { state: 'cancelled' }), test('t1', 10)],
      [sent('1', 'offdone', 'a', ['1', '', '', '']), sent('2', 't1', 'a', ['1', '2', '3', '4']), base('3', 'off', 'a')]);
    expect(model.tests.map(item => item.id)).toEqual(['t1', 'offdone']);
    expect(model.next.id).toBe('soon');
    expect(periodTests(model.tests, 'all').map(item => item.id)).toEqual(['t1']);
    expect(averageOf(periodTests(model.tests, 'all'))).toBe(100);
  });

  it('выбывший остаётся строкой, только если сдавал', () => {
    const model = build([test('t1', 10)], [sent('1', 't1', 'gone', ['1', '', '', '']), base('2', 't1', 'gone2')]);
    expect(model.students.map(item => item.id)).toContain('gone');
    expect(model.students.map(item => item.id)).not.toContain('gone2');
  });

  it('пустой класс и пустые данные не дают NaN', () => {
    const model = build([], []);
    expect(model.tests).toEqual([]); expect(averageOf([])).toBeNull();
    expect(overviewOf([], model.students)).toMatchObject({ submitted: 0, need: 0, onTime: null, average: null });
  });
});

describe('результаты домашних тестов: что считается', () => {
  it('зачёт и сама зачтённая работа — один раз; непересмотренный зачёт не считается', () => {
    const model = build([test('t1', 10), test('t2', 12), test('t3', 14)], [sent('src', 't1', 'a', ['1', '2', '', '']),
      sent('cr', 't2', 'a', ['1', '2', '', ''], { credit_kind: 'daily', credit_id: 'src' }), sent('bad', 't3', 'a', ['1', '', '', ''], { credit_kind: 'work', credit_id: 'w', needs_review: true })]);
    expect(studentNumber(model.tests, 'a', 1)).toMatchObject({ of: 1, bad: 0 });
    expect(studentAverage(model.tests, 'a')).toBe(50);
    expect(only(model, 't1').rows.get('a').counted).toBe(true);
  });

  it('общий балл входит в средний, но не в номера', () => {
    const model = build([test('t1', 10)], [sent('1', 't1', 'a', ['', '', '', ''], { entry_mode: 'score', score: 3, results: [], responses: {} })]);
    expect(averageOf(model.tests)).toBe(75); expect(numberStat(model.tests, 1)).toEqual({ ok: 0, of: 0 });
  });

  it('непроверенная письменная работа — в очереди и без процента', () => {
    const row = sent('1', 't1', 'a', ['1', '', '', ''], { grading_state: 'awaiting_review' }); row.results[1].score = null;
    const model = build([test('t1', 10), test('r', 11, { purpose: 'retake', variants: undefined, title: 'Пересдача' })], [row, base('2', 'r', 'b', { state: 'submitted', grading_state: 'awaiting_review' })]);
    expect(averageOf(model.tests)).toBeNull();
    expect(numberStat(model.tests, 2)).toEqual({ ok: 0, of: 0 }); expect(numberStat(model.tests, 1)).toEqual({ ok: 1, of: 1 });
    expect(awaitingRows(model).map(item => item.where)).toEqual(['тест 10 января', 'Пересдача']);
  });

  it('слабые номера: решили меньше 55 %, видно, кто не решил ни разу', () => {
    const model = build([test('t1', 10), test('t2', 12)], [sent('1', 't1', 'a', ['1', '', '3', '4']), sent('2', 't2', 'a', ['1', '', '3', '4']), sent('3', 't1', 'b', ['1', '2', '3', '4']), sent('4', 't2', 'b', ['1', '', '3', '4'])]);
    const weak = weakNumbers(model.tests, model.numbers, model.students);
    expect(weak.map(item => item.number)).toEqual([2]);
    expect(weak[0]).toMatchObject({ ok: 1, of: 4, everyone: false }); expect(weak[0].never.map(item => item.id)).toEqual(['a']);
    expect([[0, 4], [1, 4], [2, 4], [3, 4], [4, 4]].map(([bad, of]) => badTone(bad, of))).toEqual(['is-ok', 'is-e1', 'is-e2', 'is-e3', 'is-e4']);
  });

  it('порядок и период', () => {
    const model = build([10, 12, 14, 16].map(day => test(`t${day}`, day)), [sent('1', 't16', 'c', ['1', '2', '3', '4']), sent('2', 't16', 'a', ['1', '', '', ''])]);
    expect(hasRecent(model.tests)).toBe(true); expect(periodTests(model.tests, 'recent')).toHaveLength(3);
    expect(orderStudents(model.students, 'name', () => 0).map(item => item.id)).toEqual(['b', 'a', 'c', 'd']);
    expect(orderStudents(model.students, 'score', item => studentAverage(model.tests, item.id)).map(item => item.id)).toEqual(['c', 'a', 'b', 'd']);
  });
});

describe('результаты домашних тестов: ответы одного теста', () => {
  const model = build([test('t1', 10)], [sent('1', 't1', 'a', ['1', '9', '7', '']), sent('2', 't1', 'b', ['1', ' 9 ', '', '']), sent('3', 't1', 'c', ['5', '2', '', ''])]), shown = only(model, 't1');
  const cell = (student, number) => shown.rows.get(student).cells.get(number), tone = (student, number) => cellTone(shown, shown.rows.get(student), cell(student, number));

  it('одинаковые ошибки узнаются по значению, пустой ответ — отдельно', () => {
    expect([tone('a', 2), tone('b', 2), tone('c', 2), tone('a', 3), tone('a', 4)]).toEqual(['twin', 'twin', 'ok', 'bad', 'none']);
    expect([cellText(cell('a', 1)), cellText(cell('a', 2)), cellText(cell('a', 4))]).toEqual(['', '9', '–']);
  });

  it('что разобрать: без ответа, одинаковый ответ, разные ошибки', () => {
    const list = toDiscuss(shown, model.numbers);
    expect(list.map(item => item.number)).toEqual([3, 4, 2]);
    expect(list.map(item => [item.blank, item.common?.count || 0])).toEqual([[0, 0], [3, 0], [0, 2]]);
    expect(answerGroups(shown, 2, 1).map(group => [group.cell.correct, group.rows.length])).toEqual([[false, 2], [true, 1]]);
    expect(testSummary(shown)).toMatchObject({ average: 25, min: 25, max: 25 });
  });

  it('«Засчитать»: полные ответы, ревизия и только один номер', () => {
    const row = shown.rows.get('a'), on = { tools_enabled: true, tool_flags: { manual: true } };
    expect(acceptBody(row, 4, 'req')).toEqual({ id: '1', revision: 1, request_id: 'req', reason: 'Засчитано учителем', mode: 'answers', responses: { k1: '1', k2: '9', k3: '7', k4: '' }, marks: [{ key: 'k4', score: 1, comment: '' }] });
    expect(canAccept(row, on)).toBe(true);
    expect(canAccept(row, { ...on, tool_flags: { manual: false } })).toBe(false); expect(canAccept(row, { tools_enabled: false })).toBe(false);
    expect(canAccept({ ...row, assignment: { ...row.assignment, credit_kind: 'work' } }, on)).toBe(false);
  });

  it('засчитанный ответ виден в клетке', () => {
    const marked = sent('1', 't1', 'a', ['1', '9', '', ''], { overrides: { k2: { score: 1 }, k3: { score: 1 } } }); marked.results[1].score = 1; marked.results[2].score = 1;
    const row = only(build([test('t1', 10)], [marked]), 't1').rows.get('a');
    expect([cellText(row.cells.get(1)), cellText(row.cells.get(2)), cellText(row.cells.get(3))]).toEqual(['', '9', '–']);
  });

  it('название темы — без экзамена и номера', () => {
    expect(topicName('ЕГЭ-База. №7 Анализ графиков')).toBe('Анализ графиков'); expect(model.topics.get(1)).toBe('Вычисления');
  });
});
