export function remediationOf(attempt) {
  const value = attempt?.remediation;
  return value?.submitted_at && value.answers ? value : null;
}
export function remediationScore(attempt) {
  const r = remediationOf(attempt);
  return r ? `${r.original_score} / ${currentScore(attempt)}` : attempt?.score;
}
// applied отмечает перенос РНО в обычные поля. После него правка учителя
// главнее снимка сдачи РНО. Старые записи читаются до применения миграции.
export function currentScore(attempt) {
  const r = remediationOf(attempt);
  return (r && !r.applied ? r.score : attempt?.score) ?? 0;
}
export function currentAnswer(attempt, answer) {
  const r = remediationOf(attempt), retry = r?.answers?.[answer.task];
  return retry && !r.applied ? { ...answer, ...retry } : answer;
}
export function originalAnswer(attempt, answer) {
  return remediationOf(attempt)?.original_answers?.[answer.task] || answer;
}
export function remediationAnswer(attempt, answer) {
  const r = remediationOf(attempt), retry = r?.answers?.[answer.task];
  if (!retry) return null;
  const original = originalAnswer(attempt, answer), current = currentAnswer(attempt, answer);
  return `${original.answer_raw || '(пусто)'} / ${current.answer_raw || '(пусто)'}`;
}
