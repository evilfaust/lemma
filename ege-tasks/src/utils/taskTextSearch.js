import { aiHeaders } from '../services/pocketbase';

const PDF_SERVICE_URL = import.meta.env.VITE_PDF_SERVICE_URL || 'http://localhost:3001';

export async function searchTasksByText(query, { topicId, mode, signal } = {}) {
  const timeout = AbortSignal.timeout(15000);
  const res = await fetch(`${PDF_SERVICE_URL}/tasks/search`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...aiHeaders() },
    body: JSON.stringify({ query, topic_id: topicId || undefined, mode }),
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) throw new Error(data?.error || `Сервис поиска ответил ${res.status}`);
  return data;
}
