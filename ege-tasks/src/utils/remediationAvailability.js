import { deadlinePassed } from './sessionDeadline';

// Общие условия для учительской подсказки, ленты и страницы результата.
export function remediationBlockReason(session, now = Date.now()) {
  if (!session?.work || session.mc_test || session.trig_mc_test) return 'РНО доступна только для обычных работ.';
  if (session.results_hidden) return 'Результаты скрыты от учеников.';
  if (session.is_open === false) return 'Приём ответов закрыт.';
  if (deadlinePassed(session, now)) return 'Истёк строгий срок сдачи.';
  return '';
}

export function canRemediateAttempt(attempt, session = attempt?.expand?.session, now = Date.now()) {
  return !!(session?.allow_remediation && !remediationBlockReason(session, now)
    && ['submitted', 'corrected'].includes(attempt?.status) && !attempt?.remediation?.submitted_at);
}

export function remediationLink(attempt) {
  return `/student/${encodeURIComponent(attempt.session)}?remediation=${encodeURIComponent(attempt.id)}#work-remediation`;
}
