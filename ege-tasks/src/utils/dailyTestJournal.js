import { dailyDate, dailyPerformedDate, dailyMoscow, dailyStatus } from './dailyTests';

export function collectDailyJournal(online, { tests = [], assignments = [] } = {}) {
  const columns = new Map(online.columns), cells = new Map(online.cells);
  const byId = new Map(tests.map(test => [test.id, test]));
  for (const test of tests) {
    if (test.state === 'draft') continue;
    const key = `d:${test.id}`;
    columns.set(key, { key, source: 'daily_test', dailyTestId: test.id, dailySeriesId: test.series, title: test.title,
      day: dailyMoscow(test.opens_at).format('YYYY-MM-DD'), deadline: test.deadline, classDeadline: '',
      workId: '', sessionId: '', sessions: new Map(), cancelled: test.state === 'cancelled' });
  }
  for (const assignment of assignments) {
    const test = byId.get(assignment.test);
    if (!test) continue;
    cells.set(`${assignment.student}|d:${test.id}`, { daily: { test, assignment } });
    const info = columns.get(`d:${test.id}`);
    if (info) info.total = Math.max(info.total || 0, Number(assignment.max_score) || 0);
  }
  return { columns, cells };
}

export function dailyJournalStatus(data, now = new Date()) {
  if (!data) return { kind: 'none', pct: null, tip: 'Этому ученику тест не назначался' };
  const { test, assignment } = data;
  const status = dailyStatus(test, assignment, now.getTime());
  if (status === 'cancelled') return { kind: 'none', pct: null, tip: 'Тест отменён' };
  if (status === 'exempt') return { kind: 'exempt', pct: null, tip: `Освобождён${assignment.reason ? ': ' + assignment.reason : ''}` };
  if (status === 'attempt_blocked') return { kind: 'none', pct: null, tip: 'Попытка закрыта учителем · ожидает нового допуска' };
  if (assignment.needs_review) return { kind: 'passed', pct: null, total: 0, tip: 'Источник зачёта изменился · требуется подтверждение учителя' };
  if (status === 'awaiting_review') return { kind: 'passed', pct: null, total: 0, tip: 'Работа сдана, ожидает проверки' };
  if (assignment.state === 'submitted') {
    const pct = assignment.max_score > 0 ? Math.round(assignment.score / assignment.max_score * 100) : null;
    return { kind: status === 'submitted_late' ? 'late' : 'passed', pct, score: assignment.score, total: assignment.max_score,
      tip: `${assignment.score} из ${assignment.max_score}${assignment.result_source === 'teacher' ? ' · внесено учителем' : assignment.result_source === 'credit' ? ' · зачтено по другой работе' : ''}${assignment.entry_mode === 'score' ? ' · только общий балл' : ''}${status === 'submitted_unknown_time' ? ' · время выполнения неизвестно' : ` · сдано ${dailyPerformedDate(assignment)}`}${status === 'submitted_late' ? ' · после срока' : ''}` };
  }
  if (status === 'scheduled') return { kind: 'none', pct: null, tip: `Откроется ${dailyDate(test.opens_at)}` };
  if (status === 'overdue' || status === 'closed') return { kind: 'overdue', pct: null, tip: `Не сдано · срок ${dailyDate(assignment.deadline || test.deadline)}${status === 'closed' ? ' · приём закрыт' : ''}` };
  if (assignment.state === 'started') return { kind: 'in_progress', pct: null, tip: 'Начал, но не сдал' };
  return { kind: 'none', pct: null, tip: 'Назначен, ещё не приступал' };
}
