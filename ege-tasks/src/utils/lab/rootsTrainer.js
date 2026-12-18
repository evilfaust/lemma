/**
 * Тренажёр «Отбор корней на окружности» (ЕГЭ профиль №13 б, лаборатория
 * v3.9.580): уровни и задания.
 *
 * Задание — серии корней (на последнем уровне — уравнение части 2 из
 * `utils/trig/part2.js`) и отрезок [a; b]. Ученик на единичной окружности
 * отмечает точки серий, дугу отрезка, точки на дуге и называет корень каждой
 * точки с нужным оборотом. Углы — точные доли π (`rat`), точки окружности —
 * сетка через π/12 (индекс k: угол kπ/12), поэтому все серии — табличные.
 * Сторож — `__tests__/labRootsTrainer.test.js` (пересчёт по напечатанному).
 */
import { rat, addR, subR, toNum } from '../linearExpr';
import {
  angPi, piTex, familyPoints, familiesTex, famLin, famPm, famAlt,
} from '../trig/angles';
import { unionFamilies, buildPart2, PART2_GENERATORS } from '../trig/part2';

export const TASKS_PER_LEVEL = 5;
export const GRID = 24; // точки окружности через π/12

export const STEP_KEYS = ['series', 'arc', 'pick', 'values'];

export const STEP_NAMES = {
  series: 'Точки серий', arc: 'Дуга отрезка', pick: 'Точки на дуге', values: 'Корни',
};

export const LADDER_LABELS = {
  series: 'Отметь точки серий на окружности',
  arc: 'Отметь дугу отрезка: начало и конец',
  pick: 'Выбери точки, которые лежат на дуге',
  values: 'Назови корень каждой точки с нужным оборотом',
};

// ─── Случайность ─────────────────────────────────────────────────────────────
function tools(rnd = Math.random) {
  const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
  const chance = (p) => rnd() < p;
  return { ri, pick, chance, rnd };
}

// ─── Точки окружности ────────────────────────────────────────────────────────
const mod = (a, m) => ((a % m) + m) % m;

/** Индекс точки сетки для угла r (доли π) или null, если угол не на сетке. */
export function gridIndex(r) {
  const v = toNum(r) * 12;
  const k = Math.round(v);
  return Math.abs(v - k) < 1e-9 ? mod(k, GRID) : null;
}

/** Угол точки k в [0; 2π) — доли π. */
export const kAngle = (k) => rat(mod(k, GRID), 12);

/** Короткая запись (\frac вместо \dfrac) — для подписей на окружности. */
export const shortTex = (tex) => tex.replace(/\\dfrac/g, '\\frac');

/** Точки окружности, которые даёт серия (индексы сетки, по возрастанию). */
export function familyGrid(fams) {
  const out = new Set();
  for (const f of fams) {
    for (let n = -30; n <= 30; n++) {
      for (const p of familyPoints(f, n)) {
        if (p.arc) return null;
        const k = gridIndex(p.pi);
        if (k == null) return null;
        out.add(k);
      }
    }
  }
  return [...out].sort((a, b) => a - b);
}

/** Пара «серия и n», дающая точку k (для объяснения ошибки). */
export function witness(fams, k) {
  for (let n = 0; n <= 12; n++) {
    for (const sgn of n ? [1, -1] : [1]) {
      for (const f of fams) {
        for (const p of familyPoints(f, sgn * n)) if (gridIndex(p.pi) === k) return { n: sgn * n, r: p.pi };
      }
    }
  }
  return null;
}

/** Корни на отрезке [lo; hi] (доли π), по возрастанию. */
export function rootsOn(fams, lo, hi) {
  const a = toNum(lo), b = toNum(hi);
  const out = [];
  for (const f of fams) {
    for (let n = -60; n <= 60; n++) {
      for (const p of familyPoints(f, n)) {
        const x = toNum(p.pi);
        if (x >= a - 1e-12 && x <= b + 1e-12 && !out.some(o => Math.abs(toNum(o) - x) < 1e-12)) out.push(p.pi);
      }
    }
  }
  return out.sort((u, v) => toNum(u) - toNum(v));
}

/** Точки сетки на дуге от lo против часовой стрелки до hi (концы входят). */
export function arcGrid(lo, hi) {
  const from = Math.round(toNum(lo) * 12), to = Math.round(toNum(hi) * 12);
  const out = [];
  for (let v = from; v <= to; v++) out.push(mod(v, GRID));
  return out;
}

/** Варианты корня для точки: верный и «та же точка, не тот оборот»
 *  (±2π, ±4π, главное значение) — три случайных, по возрастанию. */
export function valueOptions(r, rnd = Math.random) {
  const p0 = kAngle(gridIndex(r));                 // [0; 2π)
  const p1 = toNum(p0) > 1 ? subR(p0, rat(2)) : p0; // (−π; π]
  const pool = [];
  for (const c of [subR(r, rat(2)), addR(r, rat(2)), p0, p1, subR(r, rat(4)), addR(r, rat(4))]) {
    if (toNum(c) !== toNum(r) && !pool.some(u => toNum(u) === toNum(c))) pool.push(c);
  }
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  return [r, ...pool.slice(0, 3)].sort((a, b) => toNum(a) - toNum(b));
}

// ─── Серии для уровней ───────────────────────────────────────────────────────
const A = (n, d = 1) => angPi(n, d);
const ONE_POINT = [[1, 6], [-1, 6], [1, 4], [-1, 4], [1, 3], [-1, 3], [1, 2], [-1, 2], [2, 3], [-2, 3], [3, 4], [-3, 4], [5, 6], [-5, 6], [1, 1], [0, 1]];
const TWO_POINT_A = [[1, 6], [1, 4], [1, 3], [2, 3], [3, 4], [5, 6]];
const ALT_A = [[1, 6], [-1, 6], [1, 4], [-1, 4], [1, 3], [-1, 3]];
const HALF_C = [[0, 1], [1, 2], [1, 6], [-1, 6], [1, 4], [-1, 4], [1, 3], [-1, 3]];

const SERIES = {
  one: (R) => { const [n, d] = R.pick(ONE_POINT); return [famLin(A(n, d), rat(2))]; },
  oneTwo: (R) => {
    const a = SERIES.one(R), b = SERIES.one(R);
    return toNum(a[0].c.pi) === toNum(b[0].c.pi) ? null : [a[0], b[0]].sort((x, y) => toNum(x.c.pi) - toNum(y.c.pi));
  },
  pm: (R) => { const [n, d] = R.pick(TWO_POINT_A); return [famPm(A(0), A(n, d), rat(2))]; },
  alt: (R) => { const [n, d] = R.pick(ALT_A); return [famAlt(A(0), A(n, d), rat(1))]; },
  half: (R) => { const [n, d] = R.pick(HALF_C); return [famLin(A(n, d), rat(1))]; },
  quarter: (R) => { const [n, d] = R.pick([[0, 1], [1, 4], [1, 6], [1, 12]]); return [famLin(A(n, d), rat(1, 2))]; },
  third: (R) => { const [n, d] = R.pick([[0, 1], [1, 6], [1, 12], [1, 3]]); return [famLin(A(n, d), R.pick([rat(2, 3), rat(1, 3)]))]; },
  two: (R) => {
    const kinds = ['one', 'one', 'pm', 'alt', 'half'];
    const a = SERIES[R.pick(kinds)](R), b = SERIES[R.pick(kinds)](R);
    return unionFamilies([...a, ...b]);
  },
  part2: () => {
    const cat = Object.keys(PART2_GENERATORS)[Math.floor(Math.random() * Object.keys(PART2_GENERATORS).length)];
    const built = buildPart2(cat, { withSegment: false });
    return built ? { fams: built.fams, eqTex: built.exprLatex } : null;
  },
};

// Отрезки: концы — кратные π/2; длина π или 3π/2 (меньше оборота: иначе
// концы на окружности совпадают и дуга неоднозначна).
const SEGMENT_STARTS = {
  near: [rat(-1), rat(-1, 2), rat(0), rat(1, 2), rat(1)],
  far: [rat(3, 2), rat(2), rat(5, 2), rat(3), rat(7, 2), rat(4)],
  neg: [rat(-5), rat(-9, 2), rat(-4), rat(-7, 2), rat(-3), rat(-5, 2)],
};
SEGMENT_STARTS.any = [...SEGMENT_STARTS.near, ...SEGMENT_STARTS.far, ...SEGMENT_STARTS.neg];

/**
 * series — виды серий (по очереди по номеру задания), seg — где отрезок,
 * autoArc — дуга отрезка уже отмечена, maxRoots — потолок корней на отрезке.
 */
export const LEVELS = [
  { name: 'Серии α + 2πn', about: 'Каждая серия x = α + 2πn — одна точка окружности. Отрезок — в пределах первого оборота, дуга уже отмечена.', series: ['oneTwo'], seg: 'near', autoArc: true },
  { name: '±α и (−1)ⁿα', about: 'Две точки окружности: x = ±α + 2πn и x = (−1)ⁿα + πn. Дугу отрезка отмечаешь сам.', series: ['pm', 'alt'], seg: 'near' },
  { name: 'Период π', about: 'x = α + πn — две противоположные точки окружности.', series: ['half', 'oneTwo', 'half', 'pm'], seg: 'near' },
  { name: 'Отрезок дальше от нуля', about: 'Отрезок вроде [2π; 7π/2]: точка та же, но корень — на втором обороте.', series: ['oneTwo', 'pm', 'half', 'alt'], seg: 'far' },
  { name: 'Отрицательный отрезок', about: 'Отрезок вроде [−7π/2; −2π]: обороты считаем в минус.', series: ['pm', 'oneTwo', 'alt', 'half'], seg: 'neg' },
  { name: 'Две серии', about: 'Как в ответе пункта а): две серии сразу, точки обеих — на одной окружности.', series: ['two'], seg: 'any' },
  { name: 'Период π/2 и π/3', about: 'x = α + πn/2 — четыре точки, x = α + 2πn/3 — три, x = α + πn/3 — шесть.', series: ['quarter', 'third'], seg: 'any', maxRoots: 7 },
  { name: 'Как на ЕГЭ', about: 'Уравнение части 2 и его корни — пункт а) уже решён. Отбери корни на отрезке.', series: ['part2'], seg: 'any' },
];

export const LEVEL_COUNT = LEVELS.length;

export function stepsFor(level) {
  return LEVELS[level - 1].autoArc ? ['series', 'pick', 'values'] : STEP_KEYS.slice();
}

export function ladder() {
  return STEP_KEYS.map(key => {
    const cells = LEVELS.map((L, i) => (stepsFor(i + 1).includes(key) ? 'self' : 'auto'));
    return { key, from: cells.indexOf('self') + 1, cells };
  });
}

const segTex = (lo, hi) => `\\left[${piTex(lo)};\\,${piTex(hi)}\\right]`;

function buildTask(level, R, taskNo) {
  const L = LEVELS[level - 1];
  const kind = L.series[taskNo % L.series.length];
  const made = SERIES[kind](R);
  if (!made) return null;
  const fams = Array.isArray(made) ? made : made.fams;
  const eqTex = Array.isArray(made) ? null : made.eqTex;
  const pts = familyGrid(fams);
  if (!pts || !pts.length || pts.length > 8) return null;
  const lo = R.pick(SEGMENT_STARTS[L.seg]);
  const hi = addR(lo, R.pick([rat(1), rat(3, 2)]));
  const roots = rootsOn(fams, lo, hi);
  if (!roots.length || roots.length > (L.maxRoots || 5)) return null;
  // Отбирать есть что: хоть одна точка серии — не на дуге
  const onArc = new Set(arcGrid(lo, hi));
  if (pts.every(k => onArc.has(k))) return null;
  const famTex = familiesTex(fams);
  return {
    kind, fams, eqTex, famTex,
    seg: { lo, hi, tex: segTex(lo, hi), kLo: gridIndex(lo), kHi: gridIndex(hi) },
    pts,
    roots: roots.map(r => ({ r, k: gridIndex(r), tex: piTex(r), options: valueOptions(r, R.rnd) })),
    key: `${famTex}|${segTex(lo, hi)}`,
    tex: `${eqTex ? `${eqTex};\\ ` : ''}${famTex};\\ ${segTex(lo, hi)}`,
    answerTex: roots.map(r => piTex(r)).join(';\\ '),
  };
}

/** Задание уровня; avoid — ключи недавних. */
export function generateTask(level, { taskNo = 0, avoid = [], rnd = Math.random } = {}) {
  const R = tools(rnd);
  let last = null;
  for (let attempt = 0; attempt < 400; attempt++) {
    const t = buildTask(level, R, taskNo);
    if (!t) continue;
    last = t;
    if (!avoid.includes(t.key)) return t;
  }
  if (last) return last;
  throw new Error(`Не удалось составить задание уровня ${level}`);
}

