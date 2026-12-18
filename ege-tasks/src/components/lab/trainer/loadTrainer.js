// Модуль тренажёра (генератор, ход задания, экраны) — отдельным чанком.
// Ключи — utils/lab/trainers.js.
const LOADERS = {
  interval: () => import('../interval/intervalModule'),
  extremum: () => import('../extremum/extremumModule'),
};

export const loadTrainer = (key) => LOADERS[key]().then(m => m.default);

/** Синхронно — когда модуль уже загружен (страница учителя). */
export const TRAINER_KEYS = Object.keys(LOADERS);
