// Сервис похожих задач (pdf-service, pocketbase/vec-search.js).
import { api } from '../services/pocketbase';
import { isCopy } from './workEditor';

const URL_BASE = import.meta.env.VITE_PDF_SERVICE_URL || 'http://localhost:3001';

/** POST к сервису; любой сбой — исключение. */
export async function postSimilar(path, body, signal) {
  const response = await fetch(`${URL_BASE}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: signal || AbortSignal.timeout(30000),
  });
  if (!response.ok) throw new Error(`Сервис похожих задач ответил ${response.status}`);
  return response.json();
}

/**
 * Вариант «те же типы задач, другие числа». Где похожей не нашлось — стоит
 * прежняя задача, её номер — в `repeated`.
 */
export async function similarVariant(tasks, takenIds) {
  const { variants = [], error } = await postSimilar('/parallel-variants', {
    task_ids: tasks.map(t => t.id), count: 3, exclude_task_ids: takenIds,
  });
  if (error) throw new Error(error);
  const ids = [...new Set(variants.flat().map(cell => cell?.task_id).filter(Boolean))];
  const full = new Map((ids.length ? await api.getTasksByIds(ids, { strict: true }) : []).map(t => [t.id, t]));
  const used = new Set(takenIds);
  const repeated = [];
  const picked = tasks.map((task, i) => {
    const found = variants.map(v => full.get(v[i]?.task_id)).find(t => t && !used.has(t.id) && !isCopy(task, t));
    if (!found) {
      repeated.push(i + 1);
      return task;
    }
    used.add(found.id);
    return found;
  });
  return { tasks: picked, repeated };
}
