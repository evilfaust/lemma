// Данные для подбора задач на отработку: задачи темы, занятые и похожие на
// ошибки. Историю ответов отдаёт useStudentWeaknessProfile. Правила подбора — чистый practicePick.js.

import { api } from '../../../shared/services/pocketbase';
import { postSimilar } from '../../../utils/similarService';
import { pickForTopic } from './practicePick';

/** Свежих ошибок темы хватает: остальные ищутся по подтеме. */
const MISTAKES_PER_TOPIC = 8;

/** Задачи общих работ класса и остальных работ программы → Set id. */
export async function loadTakenTaskIds({ blocks = [], items = [] } = {}) {
  const works = [...new Set([...blocks.map((b) => b.work_id), ...items.map((it) => it.params?.workId)].filter(Boolean))];
  if (!works.length) return new Set();
  const variants = await api.getVariantsByWorks(works, { strict: true });
  return new Set(variants.flatMap((v) => v.tasks || []));
}

/**
 * Подборщик на одного ученика. pools — общий кэш задач по темам: при сборке
 * классу темы повторяются. similarFailed — похожие не ответили, задачи взяты
 * по подтемам ошибок.
 */
export function createPicker({ history, exclude = new Set(), pools = new Map() }) {
  const similar = new Map();
  const picker = { similarFailed: false };

  const poolOf = (topicId) => {
    if (!pools.has(topicId)) {
      const loading = api.getTasks({ topic: topicId }, { strict: true });
      pools.set(topicId, loading);
      loading.catch(() => pools.delete(topicId)); // повтор после сбоя — заново
    }
    return pools.get(topicId);
  };

  const similarOf = async (topicId, mistakes) => {
    if (!mistakes.length || picker.similarFailed) return [];
    if (!similar.has(topicId)) {
      try {
        const { groups = [] } = await postSimilar('/remediation', {
          failed_task_ids: mistakes.slice(0, MISTAKES_PER_TOPIC).map((m) => m.id),
          per_task: 5,
          exclude_ids: [...new Set([...history.seen, ...exclude])],
        });
        similar.set(topicId, groups.map((g) => ({ code: g.source?.code || '', ids: (g.picks || []).map((p) => p.task_id) })));
      } catch {
        picker.similarFailed = true;
        return [];
      }
    }
    return similar.get(topicId);
  };

  picker.pick = async (topicId, count, taken = []) => {
    const mistakes = history.mistakes.get(topicId) || [];
    const [pool, groups] = await Promise.all([poolOf(topicId), similarOf(topicId, mistakes)]);
    return pickForTopic({ count, pool, similar: groups, mistakes, seen: history.seen, exclude, taken });
  };
  return picker;
}
