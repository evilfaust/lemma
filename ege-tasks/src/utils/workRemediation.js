export function remediationOf(attempt) {
  const value = attempt?.remediation;
  return value?.submitted_at && value.answers ? value : null;
}
export function remediationScore(attempt) {
  const r = remediationOf(attempt);
  return r ? `${r.original_score} / ${r.score}` : attempt?.score;
}
export function remediationAnswer(attempt, answer) {
  const r = remediationOf(attempt), retry = r?.answers?.[answer.task];
  if (!retry) return null;
  const original = r.original_answers?.[answer.task] || answer;
  return `${original.answer_raw || '(пусто)'} / ${retry.answer_raw || '(пусто)'}`;
}
