// Модуль тренажёра (генератор, ход задания, экраны) — отдельным чанком.
// Ключи — utils/lab/trainers.js.
const LOADERS = {
  interval: () => import('../interval/intervalModule'),
  extremum: () => import('../extremum/extremumModule'),
  base18: () => import('../base18/base18Module'),
  roots: () => import('../roots/rootsModule'),
  derivgraph: () => import('../derivgraph/derivgraphModule'),
  wordprob: () => import('../wordprob/wordprobModule'),
  trigeq: () => import('../trigeq/trigeqModule'),
  expeq: () => import('../expeq/expeqModule'),
  expsub: () => import('../expsub/expsubModule'),
  lognum: () => import('../lognum/lognumModule'),
  logprop: () => import('../logprop/logpropModule'),
  logeq: () => import('../logeq/logeqModule'),
  logineq: () => import('../logineq/logineqModule'),
  logeq13: () => import('../logeq13/logeq13Module'),
  logineq15: () => import('../logineq15/logineq15Module'),
};

export const loadTrainer = (key) => LOADERS[key]().then(m => m.default);

/** Синхронно — когда модуль уже загружен (страница учителя). */
export const TRAINER_KEYS = Object.keys(LOADERS);
