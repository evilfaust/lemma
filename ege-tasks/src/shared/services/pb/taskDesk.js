import { pb } from './client.js';
import { appendToVariant, readIndex, searchBody } from '../../../utils/taskDesk';

// Новая страница задач (v3.9.659), хук pb_hooks/task_desk.pb.js. Любой сбой —
// исключение: «не прочитали» ≠ «ничего нет».
const post = (path, body) => pb.send(`/api/lemma/task-desk/${path}`, { method: 'POST', body, requestKey: null });

export const taskDeskApi = {
  /** Лёгкий список всего банка — для отбора и счётчиков. */
  async getTaskDesk() {
    return readIndex(await pb.send('/api/lemma/task-desk', { method: 'GET', requestKey: null }));
  },

  /** Поиск по словам, коду и номеру «Решу»: Map id → 1 (условие) | 0 (слова только с решением). */
  async searchTaskDesk(query) {
    const body = searchBody(query);
    return new Map(body ? (await post('search', body)).rows : []);
  },

  /** Как ученики решали задачи: Map id → { n — сколько решало, c — у скольких верно, at }. */
  async getStudentsTaskScores(students) {
    if (!students.length) return new Map();
    const { rows } = await post('answers', { students });
    return new Map(rows.map(([id, n, c, at]) => [id, { n, c, at }]));
  },

  /**
   * Задачи — в конец вариантов готовой работы; какие там уже есть, не повторяем.
   * Работу успели начать — ошибка с code 'has_attempts': её состав менять нельзя.
   * @returns {Promise<number>} сколько задач добавлено (по всем вариантам)
   */
  async addTasksToWork(workId, variantIds, taskIds) {
    if (await this.getAttemptsCountByWork(workId)) {
      throw Object.assign(new Error('Работу уже сдавали'), { code: 'has_attempts' });
    }
    const variants = await this.getVariantsByWorks([workId], { fields: 'id,number,tasks,order', strict: true });
    let added = 0;
    for (const variant of variants.filter(({ id }) => variantIds.includes(id))) {
      const next = appendToVariant(variant, taskIds);
      if (next) {
        await this.updateVariant(variant.id, { tasks: next.tasks, order: next.order });
        added += next.added.length;
      }
    }
    return added;
  },
};
