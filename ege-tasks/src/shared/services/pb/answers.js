import { pb, _logAudit, studentDeviceId } from './client.js';
import { shuffleArray } from '../../utils/shuffle';
import { escapeFilter } from '../../utils/escapeFilter';
import { getFullListByOr } from './chunked.js';
import { mapLimit } from '../../utils/mapLimit.js';

// Ответы ученика пишутся по одному запросу на задачу; подряд это сумма
// задержек сети (20 задач — 20 круговых поездок), все сразу — лишняя нагрузка
// на одноядерный VPS при сдаче всем классом. Несколько параллельно — середина.
const ANSWER_WRITE_CONCURRENCY = 4;

export const answersApi = {
  async submitWorkRemediation(attemptId, answers) {
    return pb.send(`/api/lemma/attempts/${encodeURIComponent(attemptId)}/remediation`, {
      method: 'POST', query: { device: studentDeviceId() }, body: { answers },
    });
  },

  // ============ ОТВЕТЫ НА ЗАДАЧИ (ATTEMPT ANSWERS) ============

  async createAttemptAnswer(data) {
    try {
      return await pb.collection('attempt_answers').create(data);
    } catch (error) {
      console.error('Error creating attempt answer:', error);
      throw error;
    }
  },

  async getAttemptAnswers(attemptId, { strict = false } = {}) {
    try {
      return await pb.collection('attempt_answers').getFullList({
        filter: `attempt = "${escapeFilter(attemptId)}"`,
        expand: 'task',
      });
    } catch (error) {
      console.error('Error fetching attempt answers:', error);
      if (strict) throw error;
      return [];
    }
  },

  // Batch-загрузка ответов для нескольких попыток (для статистики по темам)
  async getAttemptAnswersByAttempts(attemptIds, { strict = false } = {}) {
    try {
      if (!attemptIds || !attemptIds.length) return [];
      const CHUNK = 30;
      const results = [];
      for (let i = 0; i < attemptIds.length; i += CHUNK) {
        const chunk = attemptIds.slice(i, i + CHUNK);
        const filter = chunk.map(id => `attempt = "${escapeFilter(id)}"`).join(' || ');
        const records = await pb.collection('attempt_answers').getFullList({
          filter,
          expand: 'task.topic',
          fields: 'id,attempt,task,is_correct,expand',
        });
        results.push(...records);
      }
      return results;
    } catch (error) {
      console.error('Error batch fetching attempt answers:', error);
      if (strict) throw error;
      return [];
    }
  },

  // Ответы для выгрузки результатов в Excel (v3.9.321): только то, что идёт
  // в таблицу, без expand задач — на класс это сотни строк.
  async getAttemptAnswersForExport(attemptIds) {
    try {
      return await getFullListByOr('attempt_answers', 'attempt', attemptIds || [], {
        fields: 'id,attempt,task,answer_raw,is_correct',
      });
    } catch (error) {
      console.error('Error fetching attempt answers for export:', error);
      throw error;
    }
  },

  // statements — с условием задачи: по нему видно, как проверять ответ.
  async getAnswersForHeatmap(attemptIds, { byTopic = false, statements = false } = {}) {
    const fields = `id,attempt,task,is_correct,answer_raw,created,updated,expand.task.code,expand.task.answer${statements ? ',expand.task.statement_md' : ''}`;
    return getFullListByOr('attempt_answers', 'attempt', attemptIds, {
      expand: byTopic ? 'task.topic' : 'task',
      fields: byTopic ? `${fields},expand.task.topic,expand.task.expand.topic.title` : fields,
    });
  },

  // Детальная загрузка ответов с полными данными задачи (для анализа проблемных задач учителем)
  async getAttemptAnswersByAttemptsDetailed(attemptIds) {
    try {
      if (!attemptIds || !attemptIds.length) return [];
      const CHUNK = 30;
      const results = [];
      for (let i = 0; i < attemptIds.length; i += CHUNK) {
        const chunk = attemptIds.slice(i, i + CHUNK);
        const filter = chunk.map(id => `attempt = "${escapeFilter(id)}"`).join(' || ');
        const records = await pb.collection('attempt_answers').getFullList({
          filter,
          expand: 'task,task.topic',
        });
        results.push(...records);
      }
      return results;
    } catch (error) {
      console.error('Error batch fetching detailed attempt answers:', error);
      return [];
    }
  },

  // Внутренняя статистика решаемости по каждой задаче (для колонки «Успеваемость»).
  /**
   * Кто и когда уже решал эти задачи: ответы с учеником, датой попытки и
   * работой (разбор — utils/workEditor.solvedByClass). Ошибка — исключение:
   * «не узнали» ≠ «никто не решал».
   */
  async getTaskAnswerHistory(taskIds) {
    return getFullListByOr('attempt_answers', 'task', taskIds, {
      expand: 'attempt.session',
      fields: ['id', 'task', 'is_correct',
        ...['student', 'session', 'status', 'created', 'expand.session.id', 'expand.session.work', 'expand.session.student_title']
          .map(field => `expand.attempt.${field}`)].join(','),
      requestKey: null,
    });
  },

  // Один лёгкий проход по всем attempt_answers (fields task,is_correct) →
  // { [taskId]: { c: верных, n: всего } }. Задачи без ответов в карту не попадают
  // (на фронте это трактуется как «нет данных», в отличие от фейкового success_rate=0).
  async getInternalTaskStats() {
    try {
      const records = await pb.collection('attempt_answers').getFullList({
        fields: 'task,is_correct',
        batch: 500,
      });
      const byTask = {};
      for (const r of records) {
        if (!r.task) continue;
        const s = byTask[r.task] || (byTask[r.task] = { c: 0, n: 0 });
        s.n += 1;
        if (r.is_correct) s.c += 1;
      }
      return byTask;
    } catch (error) {
      console.error('Error fetching internal task stats:', error);
      return {};
    }
  },

  async updateAttemptAnswer(id, data) {
    try {
      return await pb.collection('attempt_answers').update(id, data);
    } catch (error) {
      console.error('Error updating attempt answer:', error);
      throw error;
    }
  },

  async batchCreateAttemptAnswers(answers) {
    const { results: all, errors } = await mapLimit(answers, ANSWER_WRITE_CONCURRENCY, (answer) =>
      pb.collection('attempt_answers').create(answer, { requestKey: null })
    );
    const failed = errors.map(({ item, error }) => {
      console.error('Error creating attempt answer:', error);
      if (error?.data) {
        console.error('PocketBase validation errors:', JSON.stringify(error.data));
      }
      return { answer: item, error };
    });
    const results = all.filter((r) => r !== undefined);
    if (failed.length > 0) {
      const err = new Error(`Failed to create ${failed.length} of ${answers.length} attempt answers`);
      err.failed = failed;
      throw err;
    }
    return results;
  },

  async batchUpdateAttemptAnswers(answers) {
    const { results: all, errors } = await mapLimit(answers, ANSWER_WRITE_CONCURRENCY, ({ id, ...data }) =>
      pb.collection('attempt_answers').update(id, data, { requestKey: null })
    );
    const failed = errors.map(({ item, error }) => {
      console.error('Error updating attempt answer:', error);
      const { id, ...data } = item;
      return { id, data, error };
    });
    const results = all.filter((r) => r !== undefined);
    if (failed.length > 0) {
      const err = new Error(`Failed to update ${failed.length} of ${answers.length} attempt answers`);
      err.failed = failed;
      throw err;
    }
    return results;
  },

};
