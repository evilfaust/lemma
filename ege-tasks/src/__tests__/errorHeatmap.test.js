import { describe, expect, it } from 'vitest';
import { buildHeatmap, selectHeatmapAttempts, summarizeHeatmap } from '../utils/errorHeatmap';

function attempt(id, options = {}) {
  return {
    id, session: 's1', student: 'student1', student_name: 'Иванов Иван',
    score: 2, total: 3, status: 'submitted', submitted_at: '2026-11-10T09:00:00Z', ...options,
  };
}

function answer(attemptId, task, options = {}) {
  return {
    id: `${attemptId}-${task}`, attempt: attemptId, task, answer_raw: '5', is_correct: true,
    expand: { task: { topic: 'topic1' } }, ...options,
  };
}

describe('тепловая карта ошибок', () => {
  it('учитывает по одной попытке на ученика в каждой работе, а не в каждой выдаче', () => {
    const attempts = [
      attempt('best'),
      attempt('retry', { session: 's2', score: 1, submitted_at: '2026-11-11T09:00:00Z' }),
      attempt('other-work', { session: 's3' }),
      attempt('namesake', { student: 'student2', status: 'corrected' }),
      attempt('started', { status: 'started', score: 3 }),
    ];
    const workBySession = new Map([['s1', 'work1'], ['s2', 'work1'], ['s3', 'work2']]);
    const ids = mode => selectHeatmapAttempts(attempts, mode, workBySession).map(a => a.id);
    expect(ids('best')).toEqual(['best', 'namesake', 'other-work']);
    expect(ids('latest')).toEqual(['retry', 'namesake', 'other-work']);
    expect(ids('all')).toEqual(['best', 'retry', 'other-work', 'namesake']);
  });

  it('различает тёзок и считает долю по количеству ответов с учётом ручной проверки', () => {
    const attempts = [attempt('a'), attempt('b', { student: 'student2' })];
    const answers = [
      answer('a', 't1', { updated: '2026-11-10 08:00:00.000Z' }),
      answer('a', 't1', { id: 'correction', is_correct: false, updated: '2026-11-11 08:00:00.000Z' }),
      answer('b', 't2'),
      answer('b', 't3'),
    ];
    const model = buildHeatmap({ attempts, answers, byTopic: true, topics: [{ id: 'topic1', title: 'Дроби' }] });
    expect(model.columns.map(column => column.title)).toEqual(['Дроби']);
    expect(model.rows.map(row => row.key)).toEqual(['s:student1', 's:student2']);
    const cells = model.rows.map(row => row.cells.get('topic1'));
    expect(summarizeHeatmap(cells)).toMatchObject({ correct: 2, total: 3, percent: 67 });
    expect(cells[0].entries[0].given).toBe('5');
  });

  it('сводит разные варианты по номеру и отличает пропуск от отсутствия записи', () => {
    const attempts = [
      attempt('paper', { source: 'scan', expand: { variant: {
        number: 1, order: [{ taskId: 't3', position: 10 }, { taskId: 't2', position: 1 }, { taskId: 't1', position: 0 }],
      } } }),
      attempt('online', { student: 'student2', expand: { variant: { number: 2, tasks: ['t4', 't5'] } } }),
    ];
    const answers = [
      answer('paper', 't3'),
      answer('paper', 't1', { answer_raw: '', is_correct: false }),
      answer('online', 't4'),
    ];
    const model = buildHeatmap({ attempts, answers });
    expect(model.columns.map(column => column.key)).toEqual([1, 2, 11]);
    expect(model.rows[0].cells.has(2)).toBe(false);
    expect(model.rows[0].cells.get(1)).toMatchObject({ skipped: 1, total: 1 });
    expect(summarizeHeatmap(model.rows.map(row => row.cells.get(1)))).toMatchObject({ correct: 1, skipped: 1, percent: 50 });
  });

  it('читает ответы из снимка тренировки и использует его порядок', () => {
    const mcTest = { variants: [{ number: 1, tasks: [{ key: 'one' }, { key: 'two', question: '3+4', answer: '7' }] }] };
    const model = buildHeatmap({
      attempts: [attempt('drill', { mc_variant: 1, drill_answers: [{ key: 'two', given: '7', correct: true }] })],
      answers: [],
      mcTest,
    });
    expect(model.columns.map(column => column.key)).toEqual([1, 2]);
    expect(model.rows[0].cells.get(2).entries[0]).toMatchObject({ statement: '3+4', given: '7', expected: '7' });
  });
});
