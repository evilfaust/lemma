// Работа над ошибками глазами учителя: что поменять у выдач, чтобы режим дошёл
// до учеников, и кто её уже сделал. Условия доступности — remediationAvailability.js.
import { remediationBlockReason } from './remediationAvailability';
import { deadlinePassed } from './sessionDeadline';

/**
 * → { eligible, on, available, opens, reveals, unlimits, patches }
 * on — включена во всех выдачах; available — включена и ничто не мешает;
 * opens / reveals / unlimits — вместе с ней откроется приём, результаты, снимется строгий срок;
 * patches — [{ id, patch }] только для выдач, где есть что менять.
 */
export function remediationPlan(sessions, now = Date.now()) {
  const eligible = (sessions || []).filter((s) => s.work && !s.mc_test && !s.trig_mc_test);
  const patches = eligible.map((s) => ({
    id: s.id,
    patch: {
      ...(s.allow_remediation ? {} : { allow_remediation: true }),
      ...(s.is_open === false ? { is_open: true } : {}),
      ...(s.results_hidden ? { results_hidden: false } : {}),
      ...(deadlinePassed(s, now) ? { strict_deadline: false } : {}),
    },
  })).filter(({ patch }) => Object.keys(patch).length);
  const some = (key) => patches.some(({ patch }) => key in patch);
  const on = eligible.length > 0 && eligible.every((s) => s.allow_remediation);
  return {
    eligible, on, patches,
    available: on && eligible.every((s) => !remediationBlockReason(s, now)),
    opens: some('is_open'), reveals: some('results_hidden'), unlimits: some('strict_deadline'),
  };
}

/** Кто сделал, кто ещё нет и кто не сможет: бланк внесён без аккаунта ученика. */
export function remediationProgress(rows) {
  const done = rows.filter((r) => r.retried);
  const left = rows.filter((r) => !r.retried && r.total > 0 && r.score < r.total);
  const offline = left.filter((r) => !r.attempt.student && r.attempt.device_id === 'paper-scan');
  const waiting = left.filter((r) => !offline.includes(r));
  return { done, waiting, offline, total: done.length + waiting.length };
}
