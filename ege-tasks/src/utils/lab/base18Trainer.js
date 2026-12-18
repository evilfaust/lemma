/**
 * Тренажёр «Числа и неравенства» (ЕГЭ база №18, лаборатория v3.9.577):
 * уровни и задания. Задания строит общее с генератором листов ядро
 * `utils/base18Tasks.js` (сторож — `__tests__/base18Tasks.test.js`).
 *
 * Задание — соответствие А–Г ↔ 1–4. Ученик идёт по строкам; у строки свои
 * шаги: оценить число между целыми, у неравенства — найти особые точки и
 * отметить решение на прямой, затем найти пару в правом столбце.
 */
import { buildMatchTask, NUMBER_FAMILY_KEYS, INEQ_FAMILY_KEYS } from '../base18Tasks';

export const TASKS_PER_LEVEL = 5;

export const STEP_KEYS = ['estimate', 'bounds', 'shade', 'match'];

export const STEP_NAMES = {
  estimate: 'Оценка', bounds: 'Особые точки', shade: 'Решение', match: 'Пара',
};

export const LADDER_LABELS = {
  estimate: 'Зажми число между целыми',
  bounds: 'Найди особые точки неравенства',
  shade: 'Отметь решение на прямой',
  match: 'Найди пару в правом столбце',
};

/**
 * kinds — виды заданий уровня (по очереди по номеру задания) с настройкой
 * ядра; autoBounds — особые точки неравенств даны.
 */
export const LEVELS = [
  { name: 'Корни и дроби', about: 'Числа и отрезки: между какими квадратами число под корнем, сколько целых в дроби.', kinds: [{ kind: 'segments', fams: ['root', 'frac'] }] },
  { name: 'Логарифмы и степени', about: 'Логарифм — между какими степенями основания; степень −1 — это дробь «наоборот».', kinds: [{ kind: 'segments', fams: NUMBER_FAMILY_KEYS }] },
  { name: 'Точки на прямой', about: 'Числа на прямой: оцени каждое и найди его точку.', kinds: [{ kind: 'points', fams: NUMBER_FAMILY_KEYS }] },
  { name: 'Число m на прямой', about: 'По рисунку прикинь m и найди точки m − 1, 2m, −m…', kinds: [{ kind: 'mline', hard: 0 }] },
  {
    name: 'Выражения от m и n', about: 'm², 1/m, √m — и два числа m, n на прямой: m + n, mn, n/m, 1/m + n. Прочитай числа по рисунку и прикинь выражение.',
    kinds: [{ kind: 'mline', hard: 2 }, { kind: 'mnseg', hard: 2 }, { kind: 'mvalue', hard: 2 }, { kind: 'mnline', hard: 2 }],
  },
  { name: 'Линейные и квадратные', about: 'Неравенства и их решения. Особые точки даны: отметь решение на прямой и найди пару.', kinds: [{ kind: 'ineq', fams: ['lin', 'quad'] }], autoBounds: true },
  { name: 'Показательные', about: 'aˣ сравниваем, записав правую часть степенью того же основания. Основание меньше 1 меняет знак.', kinds: [{ kind: 'ineq', fams: ['exp', 'lin'] }] },
  { name: 'Логарифмические', about: 'Сначала область определения, потом граница. Её точка всегда выколота.', kinds: [{ kind: 'ineq', fams: ['log', 'exp'] }] },
  { name: 'Дроби и произведения', about: 'Метод интервалов: нули числителя и знаменателя, квадрат не меняет знак.', kinds: [{ kind: 'ineq', fams: ['rat', 'quad'], form: 'line' }] },
  {
    name: 'Всё вместе', about: 'Задания всех видов, как в варианте ЕГЭ.',
    // any — одно из нескольких видов: за пять заданий встречаются все пять
    kinds: [
      { any: [{ kind: 'segments', fams: NUMBER_FAMILY_KEYS }, { kind: 'points', fams: NUMBER_FAMILY_KEYS }] },
      { kind: 'ineq', fams: INEQ_FAMILY_KEYS },
      { any: [{ kind: 'mline', hard: 1 }, { kind: 'mvalue', hard: 2 }, { kind: 'mnseg', hard: 2 }] },
      { kind: 'ineq', fams: INEQ_FAMILY_KEYS, form: 'line' },
      { any: [{ kind: 'points', fams: NUMBER_FAMILY_KEYS }, { kind: 'mnline', hard: 2 }, { kind: 'segments', fams: NUMBER_FAMILY_KEYS }] },
    ],
  },
];

export const LEVEL_COUNT = LEVELS.length;

/** Шаги одной строки задания вида kind на уровне. */
export function stepsFor(level, kind) {
  const L = LEVELS[level - 1];
  if (kind === 'segments' || kind === 'mvalue' || kind === 'mnseg') return ['estimate'];
  if (kind === 'points' || kind === 'mline' || kind === 'mnline') return ['estimate', 'match'];
  return [...(L.autoBounds ? [] : ['bounds']), 'shade', 'match'];
}

/** Лесенка для экрана уровней. */
export function ladder() {
  return STEP_KEYS.map(key => {
    const cells = LEVELS.map((L, i) => {
      const steps = new Set(L.kinds.flatMap(k => k.any || [k]).flatMap(k => stepsFor(i + 1, k.kind)));
      if (steps.has(key)) return 'self';
      if (key === 'bounds' && L.autoBounds) return 'auto';
      if (key === 'match' && steps.has('estimate')) return 'auto';
      return 'none';
    });
    return { key, from: cells.indexOf('self') + 1, cells };
  });
}

/** Задание уровня: вид — по номеру задания; avoid — ключи недавних. */
export function generateTask(level, { taskNo = 0, avoid = [], rnd = Math.random } = {}) {
  const L = LEVELS[level - 1];
  const entry = (i) => {
    const e = L.kinds[i % L.kinds.length];
    return e.any ? e.any[Math.floor(rnd() * e.any.length)] : e;
  };
  for (let attempt = 0; attempt < 20; attempt++) {
    const { kind, ...opts } = entry(taskNo + attempt);
    const task = buildMatchTask(kind, { ...opts, rnd });
    if (!avoid.includes(task.key)) return task;
  }
  const { kind, ...opts } = entry(taskNo);
  return buildMatchTask(kind, { ...opts, rnd });
}
