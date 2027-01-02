import { aiHeaders } from '../services/pocketbase';
import { readMeaning } from './taskDesk';

const PDF_SERVICE_URL = import.meta.env.VITE_PDF_SERVICE_URL || 'http://localhost:3001';

async function post(path, body, signal) {
  const timeout = AbortSignal.timeout(15000);
  const res = await fetch(`${PDF_SERVICE_URL}/tasks/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...aiHeaders() },
    body: JSON.stringify(body),
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) throw new Error(data?.error || `Сервис поиска ответил ${res.status}`);
  return data;
}

export const searchTasksByText = (query, { topicId, mode, signal } = {}) => post('search', { query, topic_id: topicId || undefined, mode }, signal);

/** Ближайшие по смыслу задачи всего банка: { found, groups } — см. readMeaning. */
export const searchTasksByMeaning = async (query) => readMeaning((await post('meaning', { query })).items);
