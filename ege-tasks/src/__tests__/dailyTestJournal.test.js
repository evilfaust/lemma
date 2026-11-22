import { describe, expect, it } from 'vitest';
import { collectDailyJournal, dailyJournalStatus } from '../utils/dailyTestJournal';
import { collectOnline, mergeColumns, resolveCell } from '../utils/classJournal';

const now = new Date('2026-11-20T12:00:00Z');
const tests = [
  { id: 'd1', title: 'Понедельник', state: 'published', source_work: 'same-work', opens_at: '2026-11-16T05:00:00Z', deadline: '2026-11-17T19:00:00Z' },
  { id: 'd2', title: 'Среда', state: 'published', source_work: 'same-work', opens_at: '2026-11-18T05:00:00Z', deadline: '2026-11-19T19:00:00Z' },
  { id: 'future', title: 'Будущий', state: 'published', opens_at: '2026-11-23T05:00:00Z', deadline: '2026-11-24T19:00:00Z' },
];
const cell = (data, testId, student = 's', mark = null) => {
  const online = collectDailyJournal(collectOnline([]), data);
  const column = mergeColumns([], online.columns).find(col => col.dailyTestId === testId);
  return resolveCell(column, mark, online.cells.get(`${student}|d:${testId}`), { now });
};

describe('ЕДТ в общем журнале', () => {
  it('каждая дата — отдельная колонка, исходная работа не объединяет результаты', () => {
    const online = collectDailyJournal(collectOnline([]), { tests, assignments: [] });
    expect(mergeColumns([], online.columns).map(col => col.key)).toEqual(['d:d1', 'd:d2', 'd:future']);
  });
  it('показывает ноль сданной работой, а отсутствие сдачи — долгом', () => {
    const assignments = [
      { test: 'd1', student: 's', state: 'submitted', grading_state: 'graded', score: 0, max_score: 21, submitted_at: '2026-11-17T18:00:00Z' },
      { test: 'd2', student: 's', state: 'assigned' },
    ];
    expect(cell({ tests, assignments }, 'd1')).toMatchObject({ text: '0%', value: 0, status: { kind: 'passed', score: 0 } });
    expect(cell({ tests, assignments }, 'd2')).toMatchObject({ text: 'долг', value: null });
  });
  it('не назначает долг новым ученикам, будущим тестам и освобождённым', () => {
    const assignments = [{ test: 'future', student: 's', state: 'assigned' }, { test: 'd1', student: 's', state: 'assigned', exempt: true, reason: 'Болезнь' }];
    expect(cell({ tests, assignments }, 'd2', 'new')).toMatchObject({ text: '', value: null, tip: 'Этому ученику тест не назначался' });
    expect(cell({ tests, assignments }, 'future')).toMatchObject({ text: '', value: null });
    expect(cell({ tests, assignments }, 'd1')).toMatchObject({ text: '—', value: null, tip: 'Освобождён: Болезнь' });
  });
  it('учитывает индивидуальный срок и отдельное ожидание проверки', () => {
    const assignments = [{ test: 'd1', student: 's', state: 'started', deadline: '2026-11-25T19:00:00Z' },
      { test: 'd2', student: 's', state: 'submitted', grading_state: 'awaiting_review', max_score: 21 }];
    expect(cell({ tests, assignments }, 'd1')).toMatchObject({ text: 'пишет' });
    expect(cell({ tests, assignments }, 'd2')).toMatchObject({ text: 'сдал', value: null });
  });
  it('ручная правка имеет приоритет, материализация не создаёт дубль колонки', () => {
    const assignments = [{ test: 'd1', student: 's', state: 'submitted', grading_state: 'graded', score: 10, max_score: 20, submitted_at: '2026-11-17T18:00:00Z' }];
    expect(cell({ tests, assignments }, 'd1', 's', { value: '75', comment: 'Проверено учителем' })).toMatchObject({ kind: 'override', value: 75, text: '75%' });
    const online = collectDailyJournal(collectOnline([]), { tests, assignments });
    const columns = mergeColumns([{ id: 'column', source: 'manual', ref: { type: 'daily_test', id: 'd1' }, title: 'Своя подпись' }], online.columns);
    expect(columns).toHaveLength(3);
    expect(columns.find(col => col.key === 'd:d1')).toMatchObject({ id: 'column', online: true, virtual: false, title: 'Своя подпись' });
  });
  it('отменённый тест сохраняется в истории, но не даёт долг и исключён из среднего', () => {
    const cancelled = [{ ...tests[0], state: 'cancelled' }];
    const online = collectDailyJournal(collectOnline([]), { tests: cancelled, assignments: [{ test: 'd1', student: 's', state: 'assigned' }] });
    expect(mergeColumns([], online.columns)[0].no_avg).toBe(true);
    expect(cell({ tests: cancelled, assignments: [{ test: 'd1', student: 's' }] }, 'd1')).toMatchObject({ text: '', value: null, tip: 'Тест отменён' });
  });
});

it('не объявляет изменённый зачёт долгом или проверенным баллом', () => {
  const state = dailyJournalStatus({ test: { state: 'published', deadline: '2026-01-01' }, assignment: { state: 'submitted', grading_state: 'awaiting_review', needs_review: true, score: 10, max_score: 21 } });
  expect(state).toMatchObject({ kind: 'passed', pct: null }); expect(state.tip).toContain('Источник зачёта изменился');
});
it('общий бумажный балл с неизвестной датой не превращает момент внесения в дату сдачи', () => {
  const state = dailyJournalStatus({ test: { state: 'published', deadline: '2026-01-01' }, assignment: { state: 'submitted', grading_state: 'graded', score: 0, max_score: 21, result_source: 'teacher', entry_mode: 'score', timeliness: 'unknown', submitted_at: '2026-11-22' } });
  expect(state).toMatchObject({ kind: 'passed', pct: 0 }); expect(state.tip).toContain('время выполнения неизвестно'); expect(state.tip).not.toContain('22.11');
});
