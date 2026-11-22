import { describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { analyze, dateRange } = require('../../../pocketbase/pb_hooks/daily_tests_analytics_lib.js');
const now = Date.parse('2026-11-20T12:00:00Z');
const test = (id, extra = {}) => ({ id, title: id, sequence: 1, state: 'published', opens_at: '2026-11-10T05:00:00Z', deadline: '2026-11-11T19:00:00Z', ...extra });
const answer = (score, extra = {}) => ({ key: '1', number: 1, topic: 'topic', subtopics: ['algebra'], score, max_score: 1, ...extra });
const row = (id, score, extra = {}) => ({ test: id, student: 'alice', student_name: 'Анна', state: 'submitted', grading_state: 'graded',
  score, max_score: 1, submitted_at: '2026-11-11T18:00:00Z', results: [answer(score)], ...extra });
const run = (tests, rows, options = {}) => analyze(tests, rows, { now, ...options });

describe('ЕДТ: аналитика сдач и результатов', () => {
  it('отличает ноль, отсутствие сдачи и ожидание проверки; исключает отмены/освобождения/будущие', () => {
    const data = run([test('a'), test('future', { opens_at: '2026-11-25T05:00:00Z' }), test('cancelled', { state: 'cancelled' })], [
      row('a', 0), row('a', 1, { student: 'b', student_name: 'Борис' }),
      row('a', 0, { student: 'c', state: 'assigned' }), row('a', 0, { student: 'd', grading_state: 'awaiting_review' }),
      row('a', 1, { student: 'e', exempt: true }), row('future', 0, { state: 'assigned' }), row('cancelled', 0),
    ]);
    expect(data.summary).toMatchObject({ required: 4, submitted: 3, graded: 2, awaiting_review: 1, overdue: 1,
      scheduled: 1, exempt: 1, cancelled: 1, average_percent: 50, average_score: .5 });
    expect(data.questions[0]).toMatchObject({ checked: 2, correct: 1, wrong: 1, percent: 50 });
    expect(data.timeline.find(point => point.test === 'future').average_percent).toBeNull();
  });
  it('считает своевременность по персональному сроку и только среди истёкших обязательств', () => {
    const data = run([test('a')], [
      row('a', 1), row('a', 1, { student: 'b', submitted_at: '2026-11-12T18:00:00Z' }),
      row('a', 1, { student: 'c', submitted_at: '2026-11-12T18:00:00Z', deadline: '2026-11-13T19:00:00Z' }),
      row('a', 0, { student: 'd', state: 'started', deadline: '2026-11-25T19:00:00Z' }),
    ]);
    expect(data.summary).toMatchObject({ due: 3, on_time_due: 2, overdue: 0, started: 1 });
  });
  it('не создаёт ошибки по заданиям из отсутствующей или повреждённой разбивки', () => {
    const data = run([test('a')], [row('a', 1, { results: [] }), row('a', 0, { student: 'b', results: [answer('0')] })]);
    expect(data.summary).toMatchObject({ graded: 2, average_percent: 50, incomplete_results: 2, invalid_result_rows: 1 });
    expect(data.questions).toEqual([]);
    expect(data.repeated).toEqual([]);
  });
  it('поддерживает частичные баллы и несколько подтем без задвоения одного тега', () => {
    const data = run([test('a')], [row('a', 1, { max_score: 2, results: [answer(1, { max_score: 2, subtopics: ['algebra', 'algebra', 'transforms'] })] })],
      { labels: { questions: { 1: 'Уравнения' }, subtopics: { algebra: 'Линейные уравнения', transforms: 'Преобразования' } } });
    expect(data.questions[0]).toMatchObject({ title: 'Уравнения', checked: 1, partial: 1, wrong: 0, percent: 50 });
    expect(data.subtopics).toHaveLength(2);
    expect(data.subtopics.every(topic => topic.checked === 1)).toBe(true);
    expect(data.subtopics.map(topic => topic.title)).toContain('Линейные уравнения');
  });
  it('для отсутствующей разметки показывает отдельную строку, без выдуманной подтемы', () => {
    const data = run([test('a')], [row('a', 1, { results: [answer(1, { subtopics: [] })] })]);
    expect(data.subtopics[0]).toMatchObject({ subtopic: '', title: 'Подтема не указана', checked: 1 });
  });
  it('пустой период сохраняет список получателей, но не приписывает им оценки и долги', () => {
    const data = run([test('a')], [row('a', 1)], { from: '2026-12-01', to: '2026-12-31' });
    expect(data.summary).toMatchObject({ required: 0, graded: 0, average_percent: null });
    expect(data.students[0]).toMatchObject({ id: 'alice', required: 0, average_percent: null });
    expect(data.timeline).toEqual([]);
  });
});

describe('ЕДТ: динамика и повторяющиеся затруднения', () => {
  const tests = Array.from({ length: 6 }, (_, i) => test('t' + i, { sequence: i + 1, opens_at: `2026-11-${10 + i}T05:00:00Z` }));
  it('сравнивает последние три с предыдущими тремя; старые ошибки уходят из недавних', () => {
    const data = run(tests, tests.map((t, i) => row(t.id, i < 3 ? 0 : 1)));
    expect(data.comparison).toMatchObject({ recent: 100, previous: 0, delta_pp: 100 });
    expect(data.students[0].comparison.delta_pp).toBe(100);
    expect(data.repeated).toEqual([]);
  });
  it('не делает вывод о динамике по одному-двум тестам', () => {
    const data = run(tests, [row('t0', 0), row('t1', 1)]);
    expect(data.comparison).toMatchObject({ delta_pp: null, available_tests: 2, required_tests: 6 });
    expect(data.repeated).toEqual([]);
  });
  it('график и строка ученика одинаково считают изменение без промежуточного округления', () => {
    const data = run(tests, tests.map((t, index) => row(t.id, index, { max_score: 21, results: [] })), { student: 'alice' });
    expect(data.comparison).toEqual(data.students[0].comparison);
  });
  it('выделяет потери баллов в двух из трёх проверенных тестов, сохраняя доказательства', () => {
    const data = run(tests, [row('t0', 0), row('t1', 1), row('t2', 0)]);
    const difficulty = data.repeated.find(item => item.kind === 'number');
    expect(difficulty).toMatchObject({ student: 'alice', number: 1, recent_errors: 2, recent_checked: 3, checked_tests: 3, recent_percent: 33.3, latest_correct: false });
    expect(difficulty.evidence.map(item => item.test)).toEqual(['t0', 't1', 't2']);
    expect(data.repeated.find(item => item.kind === 'subtopic').subtopic).toBe('algebra');
  });
  it('личный фильтр не смешивает результаты учеников, при этом сводка класса доступна', () => {
    const rows = tests.flatMap(t => [row(t.id, 0), row(t.id, 1, { student: 'bob', student_name: 'Борис' })]);
    const data = run(tests, rows, { student: 'bob' });
    expect(data.summary.average_percent).toBe(100);
    expect(data.questions[0].checked).toBe(6);
    expect(data.students).toHaveLength(2);
    expect(data.students.find(item => item.id === 'alice').average_percent).toBe(0);
    expect(data.repeated).toEqual([]);
  });
});

describe('ЕДТ: период в московском времени', () => {
  it('включает весь последний день, а не только полночь', () => {
    const tests = [test('a', { opens_at: '2026-11-19T22:30:00Z' }), test('b', { opens_at: '2026-11-20T20:59:59Z' }), test('c', { opens_at: '2026-11-20T21:00:00Z' })];
    const data = run(tests, tests.map(t => row(t.id, 1)), { from: '2026-11-20', to: '2026-11-20', now: Date.parse('2026-11-25T00:00:00Z') });
    expect(data.timeline.map(point => point.test)).toEqual(['a', 'b']);
  });
  it.each([['2026-02-30', ''], ['20.11.2026', ''], ['2026-11-20', '2026-11-19']])('отклоняет неверный диапазон %s — %s', (from, to) => {
    expect(() => dateRange(from, to)).toThrow(RangeError);
  });
});

it('разделяет число назначений и выполнений, не выдумывает разбивку общего балла', () => {
  const source = row('a', 1, { id: 'source' });
  const credit = row('b', 0, { id: 'credit', credit_kind: 'daily', credit_id: 'source', entry_mode: 'score', results: [] });
  const scalar = row('c', 0, { id: 'paper', entry_mode: 'score', results: [], timeliness: 'unknown' });
  const data = run([test('a'), test('b'), test('c')], [credit, source, scalar]);
  expect(data.summary).toMatchObject({ submitted: 3, graded: 3, unique_executions: 2, average_percent: 50, incomplete_results: 0, score_only_results: 2, on_time_due: 2 });
  expect(data.questions[0].checked).toBe(1); expect(data.comparison.available_tests).toBe(2);
});
