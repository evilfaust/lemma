/**
 * План номеров домашнего теста. Чистые функции без сети.
 *
 * Номер: { subtopics: [id…] } — темы банка (пусто — все), { generator: id } —
 * задачи генератора Lemma вместо банка. Экран — `utils/dailyDesk.js`.
 */
export const DEFAULT_AVOID_DAYS = 28;

/** План для сервера: только номера с подтемами или генератором. */
export function planPayload(plan) {
  const result = {};
  for (const [number, entry] of Object.entries(plan || {})) {
    const subtopics = [...new Set(entry?.subtopics || [])].sort();
    const generator = entry?.generator || '';
    if (subtopics.length || generator) result[number] = { ...(subtopics.length ? { subtopics } : {}), ...(generator ? { generator } : {}) };
  }
  return result;
}

/** Номера с генератором, по возрастанию. */
export function generatorNumbers(plan) {
  return Object.entries(plan || {}).filter(([, entry]) => entry?.generator).map(([number]) => Number(number)).sort((a, b) => a - b);
}
