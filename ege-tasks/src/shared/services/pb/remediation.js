import { pb, studentDeviceId } from './client.js';
import { escapeFilter } from '../../utils/escapeFilter';
import { getFullListByOr } from './chunked.js';
import { canRemediateAttempt } from '../../../utils/remediationAvailability';

export const remediationApi = {
  async getMyRemediationAttempts() {
    const student = pb.authStore.model;
    const device = studentDeviceId();
    const scope = student?.collectionName === 'students'
      ? `student = "${escapeFilter(student.id)}"`
      : !student && device ? `device_id = "${escapeFilter(device)}"` : '';
    if (!scope) return [];
    // В отличие от последних результатов, без ограничения по числу и давности.
    const attempts = await pb.collection('attempts').getFullList({
      filter: `(${scope}) && (status = "submitted" || status = "corrected") && session.allow_remediation = true`,
      expand: 'session.work', sort: '-submitted_at,-created', requestKey: null,
      fields: 'id,session,status,total,score,created,submitted_at,remediation,expand.session.id,expand.session.work,expand.session.mc_test,expand.session.trig_mc_test,expand.session.student_title,expand.session.allow_remediation,expand.session.results_hidden,expand.session.is_open,expand.session.strict_deadline,expand.session.deadline,expand.session.expand.work.title',
    });
    const candidates = attempts.filter(a => canRemediateAttempt(a));
    const answers = await getFullListByOr('attempt_answers', 'attempt', candidates.map(a => a.id), {
      fields: 'id,attempt,task,is_correct', requestKey: null,
    });
    const byAttempt = new Map();
    for (const answer of answers) {
      const rows = byAttempt.get(answer.attempt) || [];
      rows.push(answer); byAttempt.set(answer.attempt, rows);
    }
    return candidates.flatMap(attempt => {
      const rows = byAttempt.get(attempt.id) || [];
      const wrong = rows.filter(a => !a.is_correct).length;
      // Балл мог быть исправлен учителем: наличие ошибок определяем по ответам.
      // Неполный состав сервер всё равно не примет — не обещаем доступную РНО.
      return wrong && rows.length === Number(attempt.total) && new Set(rows.map(a => a.task)).size === rows.length
        ? [{ ...attempt, wrongCount: wrong }] : [];
    });
  },
};
