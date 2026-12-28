// Черновик ответов ученика — чистая логика без сети. Лежит в двух местах: на
// устройстве (localStorage) и в попытке (`attempts.draft`), чтобы начать на
// телефоне и продолжить на компьютере.
//
// Внутри — карта { <задание>: [ответ, время правки в мс] }: ответ — строка или
// номер варианта. Два черновика сливаются по каждому заданию отдельно, позже
// введённое побеждает; стёртый ответ хранится пустой строкой, иначе он вернулся
// бы с другого устройства.

const VERSION = 1;
const isValue = (value) => typeof value === 'string' || Number.isInteger(value);

export const isFilledValue = (value) => (typeof value === 'string' ? value.trim() !== '' : Number.isInteger(value));

/** Сохранённое → карта. Прежний вид на устройстве — просто { задание: ответ }. */
export function readDraft(source) {
  if (!source || typeof source !== 'object' || Array.isArray(source)) return {};
  const current = source.v === VERSION && source.answers && typeof source.answers === 'object';
  const map = {};
  for (const [id, item] of Object.entries(current ? source.answers : source)) {
    const [value, time] = current && Array.isArray(item) ? item : [item, 1];
    if (isValue(value)) map[id] = [value, Number(time) || 1];
  }
  return map;
}

export const packDraft = (map) => ({ v: VERSION, answers: map });

/** Ответ вписан: всегда новее того, что было, даже если часы устройства отстают. */
export function editDraft(map, id, value, now) {
  return { ...map, [id]: [value, Math.max(now, (map[id]?.[1] || 0) + 1)] };
}

export function mergeDrafts(a, b) {
  const out = { ...a };
  for (const [id, item] of Object.entries(b)) if (!out[id] || item[1] > out[id][1]) out[id] = item;
  return out;
}

/** Есть ли в `map` то, чего ещё нет в `saved`. */
export const hasUnsaved = (map, saved) => Object.entries(map).some(([id, item]) => !saved[id] || item[1] > saved[id][1]);

export const draftAnswers = (map) => Object.fromEntries(Object.entries(map).map(([id, [value]]) => [id, value]));

/** Учителю о несданной попытке: { filled, total }; null — черновика нет. */
export function draftProgress(attempt) {
  if (attempt?.status !== 'started' || !attempt.draft) return null;
  const total = Number(attempt.total) || 0;
  const filled = Object.values(readDraft(attempt.draft)).filter(([value]) => isFilledValue(value)).length;
  return { filled: total ? Math.min(filled, total) : filled, total };
}
