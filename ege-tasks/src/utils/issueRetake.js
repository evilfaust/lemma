import { api } from '../services/pocketbase';
import { pickRetakeVariant, mcVariantKey } from './retakeVariant';

/**
 * Новая попытка ученику от его попытки: та же выдача, другой вариант.
 * cache — выдачи, попытки и варианты, уже прочитанные в этой пачке: выдача
 * «тем, у кого ниже порога» создаёт попытки десятку учеников подряд.
 * → номер выданного варианта. Ошибки бросает.
 */
export async function issueRetake(attempt, cache = {}) {
  const sessionId = attempt.session;
  cache.sessions ||= {};
  cache.attempts ||= {};
  cache.variants ||= {};
  if (!(sessionId in cache.sessions)) {
    const session = await api.getSession(sessionId);
    if (!session) throw new Error('Выдача не найдена');
    cache.attempts[sessionId] = await api.getAttemptsBySession(sessionId, { strict: true });
    cache.sessions[sessionId] = session;
  }
  const session = cache.sessions[sessionId];
  const written = cache.attempts[sessionId];
  const base = {
    session: sessionId,
    student_name: attempt.student_name,
    device_id: attempt.device_id,
    student: attempt.student || null,
    status: 'started',
    score: 0,
  };

  let created;
  let number;
  if (session.mc_test) {
    // Варианты теста лежат в нём самом, попытка хранит номер в `mc_variant`.
    const key = `mc:${session.mc_test}`;
    cache.variants[key] ||= (await api.getMCTest(session.mc_test))?.variants || [];
    const list = cache.variants[key];
    const picked = pickRetakeVariant(list.map((v) => String(v.number)), written, attempt, mcVariantKey);
    const chosen = list.find((v) => String(v.number) === picked);
    if (!chosen) throw new Error('В тесте нет вариантов');
    number = chosen.number;
    created = await api.createAttempt({ ...base, mc_variant: Number(number), total: (chosen.tasks || []).length });
  } else {
    // Без работы запрос вернул бы осиротевшие варианты чужих работ.
    if (!session.work) throw new Error('В работе нет вариантов');
    const key = `w:${session.work}`;
    cache.variants[key] ||= await api.getVariantsByWork(session.work);
    const list = cache.variants[key];
    if (!list.length) throw new Error('В работе нет вариантов');
    const picked = pickRetakeVariant(list.map((v) => v.id), written, attempt, (a) => a.variant);
    const chosen = list.find((v) => v.id === picked);
    number = chosen.number;
    created = await api.createAttempt({ ...base, variant: chosen.id, total: (chosen.expand?.tasks || []).length });
  }
  // Следующему ученику пачки вариант подбирается с учётом только что выданных.
  written.push(created);
  return number;
}
