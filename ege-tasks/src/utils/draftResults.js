// Несданная попытка глазами учителя: что введено и сколько из этого верно.
// Считается той же проверкой и тем же расчётом, что и сданная работа, но в
// таблицу, средний балл и журнал не попадает — это отдельный результат из одной строки.
import { draftAnswers, readDraft } from './attemptDraft';
import { gradeAttempt } from './attemptSubmission';
import { buildResults } from './workResults';

const LIVE_MS = 10 * 60 * 1000;
const timeOf = (value) => new Date(String(value || '').replace(' ', 'T')).getTime() || 0;

/** Сохраняли недавно — похоже, ученик ещё решает. */
export const stillSolving = (attempt, now = Date.now()) => now - timeOf(attempt?.updated) < LIVE_MS;

/** content — из loadAttemptContent. → { results, row, items, filled, score, total, conditions } */
export function draftResults(attempt, { variant, tasks, mcTest = null }) {
  const { score, records, drillAnswers } = gradeAttempt({
    attemptId: attempt.id, variant, tasks, answers: draftAnswers(readDraft(attempt.draft)),
  });
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const sent = {
    ...attempt, status: 'submitted', score, total: tasks.length, drill_answers: drillAnswers || null,
    // Задания могли перечитаться позже попытки: номера берём у того же варианта.
    expand: variant.isMC ? attempt.expand : { ...attempt.expand, variant },
  };
  const answers = (records || []).map((r) => ({ ...r, id: r.task, expand: { task: byId.get(r.task) } }));
  const results = buildResults({ attempts: [sent], answers: new Map([[attempt.id, answers]]), mcTest });
  const row = results.rows[0];
  const items = Object.values(row.cells || {}).sort((a, b) => a.position - b.position);
  return {
    results, row, items, score, total: tasks.length,
    filled: items.filter((i) => !i.blank).length,
    conditions: new Map(tasks.map((t) => [t.id, { text: t.statement_md || '' }])),
  };
}
