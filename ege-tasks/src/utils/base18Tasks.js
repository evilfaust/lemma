/**
 * ЕГЭ база №18 «Неравенства»: задания на соответствие А–Г ↔ 1–4.
 *
 * Общее ядро генератора листов (`text-tasks`, тип листа `base18_matching`)
 * и тренажёра лаборатории «Числа и неравенства». Пять видов задания (`kind`):
 *   segments — числа ↔ отрезки [k; k + 1] (√n, p/q, logₐN, d⁻¹);
 *   mvalue   — «число m равно logₐN»: выражения от m ↔ отрезки;
 *   points   — числа ↔ точки A–D на прямой;
 *   mline    — на прямой число m и точки A–D: выражения от m ↔ точки;
 *   mnseg    — на прямой числа m и n: выражения от m и n ↔ отрезки;
 *   mnline   — на прямой числа m, n и точки A–D: выражения ↔ точки;
 *   ineq     — неравенства ↔ множества решений (линейные, квадратные,
 *              показательные, логарифмические, дробные).
 *
 * Задание строится от ответа: сначала числа/границы, потом запись. Каждая
 * строка знает своё значение (или множество решений) и объяснение, по
 * которому тренажёр показывает ошибку. Пересчёт по напечатанному условию —
 * в сторожe `__tests__/base18Tasks.test.js`.
 *
 * Модель задания:
 *   items   — что ученик оценивает по очереди (левый столбец; у points/mline
 *             — числа правого столбца), у каждого `target` — индекс в targets;
 *   targets — с чем сопоставляют (отрезки, точки, множества решений);
 *   answer  — строка из четырёх цифр под буквами А–Г, как в бланке.
 */

import { generateTextTaskVariants, generateUniqueTextTask } from './textTaskGeneration';

export const LETTERS = ['А', 'Б', 'В', 'Г'];
const POINT_NAMES = ['A', 'B', 'C', 'D'];

// ─── Числа ───────────────────────────────────────────────────────────────────
export function tools(rnd = Math.random) {
  const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
  const chance = (p) => rnd() < p;
  const shuffle = (arr) => {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  return { ri, pick, chance, shuffle, rnd };
}

const gcd = (a, b) => (b ? gcd(b, a % b) : Math.abs(a));
const round2 = (v) => Math.round(v * 100) / 100;

/** Число для печати: «−4», «0{,}25», «0{,}125». */
export function numTex(v) {
  const r = Math.round(v * 1e6) / 1e6;
  const s = (Object.is(r, -0) ? 0 : r).toString().replace('.', '{,}');
  return s.startsWith('-') ? `-${s.slice(1)}` : s;
}
/** Число словами в тексте: «≈ 1,67». */
export const approx = (v) => numTex(round2(v));
/** Точное ли число (целое или конечная десятичная до тысячных). */
const exactDec = (v) => Math.abs(v * 1000 - Math.round(v * 1000)) < 1e-9;
/** Число с запятой без LaTeX (для DSL числовой прямой). */
const dsl = (v) => String(round2(v));

/** Дробь как в условии: 7/3 → \frac{7}{3}, целое — как есть, со знаком. */
function fracTex(p, q) {
  if (q < 0) { p = -p; q = -q; }
  const g = gcd(p, q); p /= g; q /= g;
  if (q === 1) return String(p);
  return `${p < 0 ? '-' : ''}\\frac{${Math.abs(p)}}{${q}}`;
}

/** Значение дальше `m` от целых — иначе отрезок не определить на глаз. */
const inside = (v, k, m = 0.06) => v > k + m && v < k + 1 - m;

// ─── Числа для оценки (segments, points) ─────────────────────────────────────
// make(k, R) → { tex, v, why, fam } | null — число строго внутри (k; k + 1).
// why — почему оно там (на него опирается тренажёр при ошибке).

const NUMBER_FAMILIES = {
  root(k, R) {
    if (k < 0 || k > 9) return null;
    if (k === 0) {
      const d = R.ri(10, 95);
      if (d % 10 === 0) return null;
      const t = numTex(d / 100);
      return { tex: `\\sqrt{${t}}`, v: Math.sqrt(d / 100), why: `$0 < ${t} < 1$, значит и $0 < \\sqrt{${t}} < 1$.` };
    }
    const n = R.ri(k * k + 1, (k + 1) * (k + 1) - 1);
    const v = Math.sqrt(n);
    if (!inside(v, k)) return null;
    return { tex: `\\sqrt{${n}}`, v, why: `$${k}^2 = ${k * k} < ${n} < ${(k + 1) ** 2} = ${k + 1}^2$, значит $${k} < \\sqrt{${n}} < ${k + 1}$.` };
  },
  frac(k, R) {
    if (k < 0 || k > 9) return null;
    const q = R.ri(3, 13), r = R.ri(1, q - 1), p = q * k + r;
    if (gcd(p, q) !== 1) return null;
    const v = p / q;
    if (!inside(v, k)) return null;
    return {
      tex: `\\frac{${p}}{${q}}`, v,
      why: k === 0
        ? `Числитель меньше знаменателя: $0 < \\frac{${p}}{${q}} < 1$.`
        : `$${q} \\cdot ${k} = ${q * k} < ${p} < ${q * (k + 1)} = ${q} \\cdot ${k + 1}$, значит $${k} < \\frac{${p}}{${q}} < ${k + 1}$.`,
    };
  },
  log(k, R) {
    const a = R.pick([2, 3, 4, 5, 6, 7, 8, 9, 10]);
    if (k === -1) {
      const lo = 1 / a;
      const d = R.ri(Math.floor(lo * 10) + 1, 9) / 10;
      if (!(d > lo && d < 1)) return null;
      const v = Math.log(d) / Math.log(a);
      if (!inside(v, k)) return null;
      const t = numTex(d);
      return { tex: `\\log_{${a}} ${t}`, v, why: `$${a}^{-1} = \\frac{1}{${a}} < ${t} < 1 = ${a}^0$, значит $-1 < \\log_{${a}} ${t} < 0$.` };
    }
    if (k < 0) return null;
    const lo = a ** k, hi = a ** (k + 1);
    if (hi > 1000 || hi - lo < 2) return null;
    const N = R.ri(lo + 1, hi - 1);
    const v = Math.log(N) / Math.log(a);
    if (!inside(v, k)) return null;
    return { tex: `\\log_{${a}} ${N}`, v, why: `$${a}^{${k}} = ${lo} < ${N} < ${hi} = ${a}^{${k + 1}}$, значит $${k} < \\log_{${a}} ${N} < ${k + 1}$.` };
  },
  inv(k, R) {
    if (k < 1 || k > 9) return null;
    if (R.chance(0.5)) {
      // d⁻¹ = 1/d, d — десятичная дробь с двумя знаками
      const lo = Math.ceil(100 / (k + 1)) , hi = Math.floor(100 / k);
      if (hi - lo < 1) return null;
      const n = R.ri(lo, hi);
      if (n % 10 === 0 && R.chance(0.5)) return null;
      const v = 100 / n;
      if (!inside(v, k)) return null;
      const t = numTex(n / 100);
      return { tex: `${t}^{-1}`, v, why: `$${t}^{-1} = \\frac{1}{${t}} = \\frac{100}{${n}}$, а $${n} \\cdot ${k} = ${n * k} < 100 < ${n * (k + 1)}$ — значит число между $${k}$ и $${k + 1}$.` };
    }
    // (p/q)⁻¹ = q/p
    const p = R.ri(2, 9), r = R.ri(1, p - 1), q = p * k + r;
    if (gcd(p, q) !== 1) return null;
    const v = q / p;
    if (!inside(v, k)) return null;
    return { tex: `\\left(\\frac{${p}}{${q}}\\right)^{-1}`, v, why: `$\\left(\\frac{${p}}{${q}}\\right)^{-1} = \\frac{${q}}{${p}}$, а $${p * k} < ${q} < ${p * (k + 1)}$ — значит $${k} < \\frac{${q}}{${p}} < ${k + 1}$.` };
  },
};

export const NUMBER_FAMILY_KEYS = Object.keys(NUMBER_FAMILIES);

function makeNumber(fams, k, R) {
  for (let t = 0; t < 40; t++) {
    const fam = R.pick(fams);
    const x = NUMBER_FAMILIES[fam](k, R);
    if (x) return { ...x, fam };
  }
  return null;
}

// ─── Выражения от m (mvalue, mline) ──────────────────────────────────────────
// f(m) — значение, tex — запись. Лёгкие — сдвиги и знак, трудные — квадрат,
// дробь, корень. ok(m) — где выражение имеет смысл (корень, деление).
const EXPRESSIONS = {
  easy: [
    (R) => { const c = R.ri(1, 3); return { tex: `m - ${c}`, f: m => m - c }; },
    (R) => { const c = R.ri(1, 2); return { tex: `m + ${c}`, f: m => m + c }; },
    (R) => { const c = R.ri(1, 5); return { tex: `${c} - m`, f: m => c - m }; },
    () => ({ tex: '-m', f: m => -m }),
    (R) => { const c = R.ri(2, 4); return { tex: `${c}m`, f: m => c * m }; },
    (R) => { const c = R.ri(1, 3); return { tex: `-m - ${c}`, f: m => -m - c }; },
  ],
  hard: [
    () => ({ tex: 'm^{2}', f: m => m * m }),
    (R) => { const c = R.ri(1, 3); return { tex: `\\frac{${c}}{m}`, f: m => c / m, ok: m => Math.abs(m) > 0.2 }; },
    (R) => { const c = R.ri(1, 3); return { tex: `-\\frac{${c}}{m}`, f: m => -c / m, ok: m => Math.abs(m) > 0.2 }; },
    () => ({ tex: '\\sqrt{m}', f: m => Math.sqrt(m), ok: m => m > 0 }),
    () => ({ tex: '\\sqrt{m + 1}', f: m => Math.sqrt(m + 1), ok: m => m > -1 }),
    () => ({ tex: 'm^{2} - 1', f: m => m * m - 1 }),
    () => ({ tex: '\\frac{1}{m - 1}', f: m => 1 / (m - 1), ok: m => Math.abs(m - 1) > 0.25 }),
  ],
};

/** Четыре разных выражения; hardCount — сколько трудных. */
function pickExpressions(R, hardCount) {
  for (let t = 0; t < 30; t++) {
    const list = [];
    for (let i = 0; i < 4; i++) list.push((i < hardCount ? R.pick(EXPRESSIONS.hard) : R.pick(EXPRESSIONS.easy))(R));
    if (new Set(list.map(e => e.tex)).size === 4) return R.shuffle(list);
  }
  return null;
}

// ─── Выражения от m и n (mnseg, mnline) ──────────────────────────────────────
// Как в банке: сумма, разность, произведение, частное, 1/m + n, m² − n².
const MN_EXPRESSIONS = {
  easy: [
    { tex: 'm + n', f: (m, n) => m + n },
    { tex: 'n - m', f: (m, n) => n - m },
    { tex: 'm - n', f: (m, n) => m - n },
    { tex: '2(m + n)', f: (m, n) => 2 * (m + n) },
    { tex: '2m + n', f: (m, n) => 2 * m + n },
    { tex: 'm + 2n', f: (m, n) => m + 2 * n },
  ],
  hard: [
    { tex: 'mn', f: (m, n) => m * n },
    { tex: '-mn', f: (m, n) => -m * n },
    { tex: '\\frac{n}{m}', f: (m, n) => n / m },
    { tex: '\\frac{m}{n}', f: (m, n) => m / n },
    { tex: '\\frac{1}{m} + n', f: (m, n) => 1 / m + n },
    { tex: '\\frac{1}{n} + m', f: (m, n) => 1 / n + m },
    { tex: 'm^{2} - n^{2}', f: (m, n) => m * m - n * n },
    { tex: 'n^{2} - m^{2}', f: (m, n) => n * n - m * m },
  ],
};

/** m и n на прямой: шаг 0,1, не у целых, не у нуля, не рядом друг с другом. */
function mnPair(R, max = 25) {
  const one = () => {
    for (;;) {
      const v = R.ri(-max, max) / 10;
      const f = v - Math.floor(v);
      if (Math.abs(v) >= 0.3 && f > 0.15 && f < 0.85) return v;
    }
  };
  for (;;) {
    const m = one(), n = one();
    if (Math.abs(m - n) >= 0.5) return { m, n };
  }
}

/** Четыре выражения от m и n: значения не меняют целую часть, если m и n
 *  прочитаны с рисунка с ошибкой до 0,05. */
function mnValues(R, m, n, hard) {
  const pool = R.shuffle(MN_EXPRESSIONS.hard).slice(0, hard).concat(R.shuffle(MN_EXPRESSIONS.easy).slice(0, 4 - hard));
  const D = [-0.05, 0, 0.05];
  return R.shuffle(pool).map(e => {
    const v = e.f(m, n), k = Math.floor(v);
    if (!inside(v, k, 0.1)) retry();
    for (const dm of D) for (const dn of D) {
      const w = e.f(m + dm, n + dn);
      if (!Number.isFinite(w) || !inside(w, k, 0.02)) retry();
    }
    return { tex: e.tex, f: e.f, v, k };
  });
}

const mnWhy = (m, n, x) => `По рисунку $m \\approx ${approx(m)}$, $n \\approx ${approx(n)}$, тогда $${x.tex} \\approx ${approx(x.v)}$ — это между $${x.k}$ и $${x.k + 1}$.`;

// ─── Неравенства ─────────────────────────────────────────────────────────────
// Множество решений — список промежутков `{ lo, hi, loIn, hiIn }`
// (null — бесконечность), отдельная точка — lo = hi.

const OPS = {
  '<': { tex: '<', test: (a, b) => a < b - 1e-12, strict: true },
  '>': { tex: '>', test: (a, b) => a > b + 1e-12, strict: true },
  '<=': { tex: '\\leqslant', test: (a, b) => a <= b + 1e-12, strict: false },
  '>=': { tex: '\\geqslant', test: (a, b) => a >= b - 1e-12, strict: false },
};
const FLIP = { '<': '>', '>': '<', '<=': '>=', '>=': '<=' };

/**
 * Решение методом интервалов: знак выражения = lead · ∏(x − r)^mult (корни
 * знаменателя выколоты всегда), сравнение с нулём op, область — x > domain.
 */
export function solveSigns({ zeros, lead = 1, op, domain = null }) {
  const crit = [...new Set(zeros.map(z => z.r).concat(domain == null ? [] : [domain]))].sort((a, b) => a - b);
  const signAt = (x) => zeros.reduce((s, z) => s * Math.sign(x - z.r) ** z.mult, lead);
  const want = (sg) => (op === '<' || op === '<=' ? sg < 0 : sg > 0);
  const inDomain = (x) => domain == null || x > domain;
  const pts = crit.map(r => {
    if (!inDomain(r)) return false;
    if (zeros.some(z => z.r === r && z.den)) return false;
    const zero = zeros.some(z => z.r === r);
    return zero ? !OPS[op].strict : want(signAt(r));
  });
  const edges = [null, ...crit, null];
  const gaps = [];
  for (let i = 0; i + 1 < edges.length; i++) {
    const lo = edges[i], hi = edges[i + 1];
    const t = lo == null ? (hi == null ? 0 : hi - 1) : hi == null ? lo + 1 : (lo + hi) / 2;
    gaps.push(inDomain(t) && want(signAt(t)));
  }
  return piecesFrom(crit, gaps, pts);
}

/**
 * Промежутки по точкам crit, промежуткам между ними (gaps, их crit.length + 1)
 * и самим точкам (pts) — в решении или нет.
 */
export function piecesFrom(crit, gaps, pts) {
  const atoms = [];
  gaps.forEach((g, i) => {
    atoms.push({ gap: i, in: !!g });
    if (i < crit.length) atoms.push({ r: crit[i], in: !!pts[i] });
  });
  const out = [];
  let cur = null;
  atoms.forEach((a, n) => {
    if (a.in && !cur) {
      cur = a.gap != null ? { lo: a.gap === 0 ? null : crit[a.gap - 1], loIn: false } : { lo: a.r, loIn: true };
    } else if (!a.in && cur) {
      const prev = atoms[n - 1];
      if (prev.gap != null) { cur.hi = crit[prev.gap]; cur.hiIn = false; } else { cur.hi = prev.r; cur.hiIn = true; }
      out.push(cur);
      cur = null;
    }
  });
  if (cur) { cur.hi = null; cur.hiIn = false; out.push(cur); }
  return out;
}

export const piecesKey = (pieces) => pieces.map(p => `${p.lo}${p.loIn ? '[' : '('}${p.hi}${p.hiIn ? ']' : ')'}`).join('|');

export function contains(pieces, x) {
  return pieces.some(p => (p.lo == null || x > p.lo || (p.loIn && x === p.lo))
    && (p.hi == null || x < p.hi || (p.hiIn && x === p.hi)));
}

/** Решение словами, как в КИМ: «x < 1», «1 < x < 3 или x > 3», «x ≠ 2». */
export function piecesTex(pieces) {
  if (!pieces.length) return '\\varnothing';
  if (pieces.length === 2 && pieces[0].lo == null && pieces[1].hi == null
    && pieces[0].hi === pieces[1].lo && !pieces[0].hiIn && !pieces[1].loIn) return `x \\ne ${numTex(pieces[0].hi)}`;
  const one = (p) => {
    if (p.lo == null && p.hi == null) return 'x \\in \\mathbb{R}';
    if (p.lo === p.hi) return `x = ${numTex(p.lo)}`;
    if (p.lo == null) return `x ${p.hiIn ? '\\leqslant' : '<'} ${numTex(p.hi)}`;
    if (p.hi == null) return `x ${p.loIn ? '\\geqslant' : '>'} ${numTex(p.lo)}`;
    return `${numTex(p.lo)} ${p.loIn ? '\\leqslant' : '<'} x ${p.hiIn ? '\\leqslant' : '<'} ${numTex(p.hi)}`;
  };
  return pieces.map(one).join(' \\text{ или } ');
}

/** То же решение числовой прямой — DSL блока ```numline. */
export function piecesNumline(pieces, crit) {
  const xs = [...crit, ...pieces.flatMap(p => [p.lo, p.hi]).filter(v => v != null)];
  const lo = Math.min(...xs), hi = Math.max(...xs);
  const pad = Math.max(1, (hi - lo) * 0.35);
  const cmds = [`domain ${dsl(lo - pad)} ${dsl(hi + pad)}`];
  for (const p of pieces) {
    const f = (inn) => (inn ? 'fill' : 'open');
    if (p.lo == null && p.hi == null) cmds.push('all');
    else if (p.lo === p.hi) cmds.push(`point ${dsl(p.lo)} fill`);
    else if (p.lo == null) cmds.push(`ray left ${dsl(p.hi)} ${f(p.hiIn)}`);
    else if (p.hi == null) cmds.push(`ray right ${dsl(p.lo)} ${f(p.loIn)}`);
    else cmds.push(`seg ${dsl(p.lo)} ${dsl(p.hi)} ${f(p.loIn)} ${f(p.hiIn)}`);
  }
  return cmds.join('; ');
}

/** x − p: «x − 3», «x + 2», «x». */
const linTex = (p) => (p === 0 ? 'x' : `x ${p < 0 ? '+' : '-'} ${Math.abs(p)}`);
const factor = (p) => (p === 0 ? 'x' : `(${linTex(p)})`);

/** Степень основания a: число как в условии (8, \frac{1}{4}, 0{,}5). */
function powTex(base, t) {
  const v = base.v ** t;
  if (Number.isInteger(v)) return String(v);
  if (base.dec && exactDec(v)) return numTex(v);
  if (Number.isInteger(1 / v)) return `\\frac{1}{${Math.round(1 / v)}}`;
  return null;
}

const EXP_BASES = [
  { tex: '2', v: 2 }, { tex: '3', v: 3 }, { tex: '5', v: 5 },
  { tex: '0{,}5', v: 0.5, dec: true }, { tex: '\\frac{1}{3}', v: 1 / 3, paren: true }, { tex: '0{,}2', v: 0.2, dec: true },
];
const baseTex = (b) => (b.paren || b.dec ? `\\left(${b.tex}\\right)` : b.tex);

/**
 * Семейства неравенств: build(pool, R) → { tex, lhs, rhs, op, pieces, crit,
 * fam, boundsWhy, domain? } | null. pool — общие числа задания: у четырёх
 * неравенств одни и те же границы, отличает их форма — как в КИМ.
 * lhs(x)/rhs(x) — значения частей (для проверки подстановкой).
 */
const INEQ_FAMILIES = {
  lin(pool, R) {
    const t = R.pick(pool);
    const a = R.pick([1, 2, 3, -1, -2]);
    const op = R.pick(['<', '>', '<=', '>=']);
    const b = -a * t;
    const aTex = a === 1 ? '' : a === -1 ? '-' : String(a);
    const left = b === 0 ? `${aTex}x` : `${aTex}x ${b < 0 ? '-' : '+'} ${Math.abs(b)}`;
    return {
      tex: `${left} ${OPS[op].tex} 0`, lhs: x => a * x + b, rhs: () => 0, op,
      zeros: [{ r: t, mult: 1 }], lead: Math.sign(a),
      boundsWhy: `Граница — корень уравнения $${left} = 0$, то есть $x = ${numTex(t)}$.`,
    };
  },
  quad(pool, R) {
    if (pool.length < 2) return null;
    const [p, q] = pool;
    const op = R.pick(['<', '>', '<=', '>=']);
    if (p === -q && R.chance(0.5)) {
      return {
        tex: `x^{2} ${OPS[op].tex} ${q * q}`, lhs: x => x * x, rhs: () => q * q, op,
        zeros: [{ r: p, mult: 1 }, { r: q, mult: 1 }], lead: 1,
        boundsWhy: `$x^2 = ${q * q}$ при $x = \\pm ${q}$.`,
      };
    }
    const [u, w] = q === 0 ? [q, p] : [p, q];
    return {
      tex: `${factor(u)}${factor(w)} ${OPS[op].tex} 0`,
      lhs: x => (x - p) * (x - q), rhs: () => 0, op,
      zeros: [{ r: p, mult: 1 }, { r: q, mult: 1 }], lead: 1,
      boundsWhy: `Произведение равно нулю, когда один из множителей равен нулю: $x = ${numTex(p)}$ или $x = ${numTex(q)}$.`,
    };
  },
  exp(pool, R) {
    const t = R.pick(pool);
    const base = R.pick(EXP_BASES);
    const minus = R.chance(0.3);
    const tt = minus ? -t : t;
    const rhs = powTex(base, tt);
    if (rhs == null || Math.abs(base.v ** tt) > 130 || Math.abs(base.v ** tt) < 1 / 130) return null;
    const op = R.pick(['<', '>', '<=', '>=']);
    const up = base.v > 1 ? !minus : minus; // возрастает ли левая часть по x
    const pw = minus ? '-x' : 'x';
    return {
      tex: `${baseTex(base)}^{${pw}} ${OPS[op].tex} ${rhs}`,
      lhs: x => base.v ** (minus ? -x : x), rhs: () => base.v ** tt, op,
      zeros: [{ r: t, mult: 1 }], lead: up ? 1 : -1,
      boundsWhy: `$${rhs} = ${baseTex(base)}^{${tt}}$, поэтому граница — $${pw} = ${tt}$, то есть $x = ${numTex(t)}$.`,
      fam: 'exp',
    };
  },
  log(pool, R) {
    // logₐ(x − p) ⋚ c: область x > p, граница p + a^c
    if (pool.length < 2) {
      const t = pool[0];
      if (!(t > 0)) return null;
      // logₐ x ⋚ c c a^c = t
      const opts = [];
      for (const a of [2, 3, 4, 5, 10]) for (let c = 0; c <= 3; c++) if (a ** c === t) opts.push({ a, c });
      if (t === 1) opts.push({ a: R.pick([2, 3, 5]), c: 0 });
      if (!opts.length) return null;
      const { a, c } = R.pick(opts);
      return logCase(a, c, 0, t, R);
    }
    const [p, q] = pool;
    const d = q - p;
    const opts = [];
    for (const a of [2, 3, 4, 5, 10]) for (let c = 0; c <= 3; c++) if (a ** c === d) opts.push({ a, c });
    if (d === 1) opts.push({ a: R.pick([2, 3, 5, 7]), c: 0 });
    if (!opts.length) return null;
    const { a, c } = R.pick(opts);
    return logCase(a, c, p, q, R);
  },
  rat(pool, R) {
    if (pool.length < 2) return null;
    const [p, q] = R.shuffle(pool);
    const op = R.pick(['<', '>', '<=', '>=']);
    const kind = R.pick(['frac', 'frac', 'sqNum', 'sqDen', 'sqProd']);
    if (kind === 'frac') {
      return {
        tex: `\\frac{${linTex(p)}}{${linTex(q)}} ${OPS[op].tex} 0`,
        lhs: x => (x - p) / (x - q), rhs: () => 0, op,
        zeros: [{ r: p, mult: 1 }, { r: q, mult: 1, den: true }], lead: 1,
        boundsWhy: `Числитель равен нулю при $x = ${numTex(p)}$, знаменатель — при $x = ${numTex(q)}$ (эта точка всегда выколота).`,
      };
    }
    if (kind === 'sqNum') {
      return {
        tex: `\\frac{${factor(p)}^{2}}{${linTex(q)}} ${OPS[op].tex} 0`,
        lhs: x => (x - p) ** 2 / (x - q), rhs: () => 0, op,
        zeros: [{ r: p, mult: 2 }, { r: q, mult: 1, den: true }], lead: 1,
        boundsWhy: `Числитель равен нулю при $x = ${numTex(p)}$ (квадрат не меняет знак), знаменатель — при $x = ${numTex(q)}$ (точка выколота).`,
      };
    }
    if (kind === 'sqDen') {
      return {
        tex: `\\frac{${linTex(p)}}{${factor(q)}^{2}} ${OPS[op].tex} 0`,
        lhs: x => (x - p) / (x - q) ** 2, rhs: () => 0, op,
        zeros: [{ r: p, mult: 1 }, { r: q, mult: 2, den: true }], lead: 1,
        boundsWhy: `Числитель равен нулю при $x = ${numTex(p)}$, знаменатель — при $x = ${numTex(q)}$ (точка выколота, квадрат не меняет знак).`,
      };
    }
    return {
      tex: `${factor(p)}^{2}${factor(q)} ${OPS[op].tex} 0`,
      lhs: x => (x - p) ** 2 * (x - q), rhs: () => 0, op,
      zeros: [{ r: p, mult: 2 }, { r: q, mult: 1 }], lead: 1,
      boundsWhy: `Произведение равно нулю при $x = ${numTex(p)}$ и $x = ${numTex(q)}$; множитель в квадрате знак не меняет.`,
    };
  },
};

function logCase(a, c, p, q, R) {
  const decBase = a === 2 && R.chance(0.35);
  const op = R.pick(['<', '>', '<=', '>=']);
  const arg = p === 0 ? 'x' : `(${linTex(p)})`;
  if (decBase) {
    // log₀,₅(x − p) ⋚ −c: убывает — знак меняется
    return {
      tex: `\\log_{0{,}5} ${arg} ${OPS[op].tex} ${c === 0 ? 0 : -c}`,
      lhs: x => (x > p ? Math.log(x - p) / Math.log(0.5) : NaN), rhs: () => (c === 0 ? 0 : -c), op,
      zeros: [{ r: q, mult: 1 }], lead: -1, domain: p,
      boundsWhy: `Область определения: $${linTex(p)} > 0$, то есть $x > ${numTex(p)}$. Граница: $${linTex(p)} = 0{,}5^{${c === 0 ? 0 : -c}} = ${q - p}$, то есть $x = ${numTex(q)}$.`,
    };
  }
  return {
    tex: `\\log_{${a}} ${arg} ${OPS[op].tex} ${c}`,
    lhs: x => (x > p ? Math.log(x - p) / Math.log(a) : NaN), rhs: () => c, op,
    zeros: [{ r: q, mult: 1 }], lead: 1, domain: p,
    boundsWhy: `Область определения: $${linTex(p)} > 0$, то есть $x > ${numTex(p)}$. Граница: $${linTex(p)} = ${a}^{${c}} = ${q - p}$, то есть $x = ${numTex(q)}$.`,
  };
}

export const INEQ_FAMILY_KEYS = Object.keys(INEQ_FAMILIES);

function buildIneq(fam, pool, R) {
  const x = INEQ_FAMILIES[fam](pool, R);
  if (!x) return null;
  const pieces = solveSigns({ zeros: x.zeros, lead: x.lead, op: x.op, domain: x.domain ?? null });
  const crit = [...new Set(x.zeros.map(z => z.r).concat(x.domain == null ? [] : [x.domain]))].sort((a, b) => a - b);
  return { ...x, fam, pieces, crit, key: piecesKey(pieces) };
}

// ─── Сборка заданий ──────────────────────────────────────────────────────────
class Retry extends Error {}
const retry = () => { throw new Retry(); };

/** Четыре разных отрезка [k; k + 1] подряд или с пропусками, по возрастанию. */
function pickSegments(R, lo, hi) {
  const ks = R.shuffle(Array.from({ length: hi - lo + 1 }, (_, i) => lo + i)).slice(0, 4).sort((a, b) => a - b);
  return ks.length === 4 ? ks : null;
}

const segTex = (k) => `\\left[${numTex(k)};\\,${numTex(k + 1)}\\right]`;

function finishMatch(task) {
  // Ответ под буквами А–Г: у segments/mvalue/ineq буква — строка items,
  // у points/mline — точка (targets), цифра — номер числа (items).
  if (task.lettersOn === 'items') task.answer = task.items.map(it => it.target + 1).join('');
  else task.answer = task.targets.map((_, ti) => task.items.findIndex(it => it.target === ti) + 1).join('');
  return task;
}

function segmentsTask(R, { fams = NUMBER_FAMILY_KEYS } = {}) {
  const neg = fams.includes('log') && R.chance(0.3);
  const ks = pickSegments(R, neg ? -1 : 0, neg ? 5 : 6) || retry();
  const order = R.shuffle([0, 1, 2, 3]);
  // разные типы чисел в строках, если их хватает
  const famOrder = R.shuffle(fams);
  const items = order.map((ti, i) => {
    const k = ks[ti];
    let x = makeNumber([famOrder[i % famOrder.length]], k, R) || makeNumber(fams, k, R);
    if (!x) retry();
    return { ...x, target: ti };
  });
  return finishMatch({
    kind: 'segments', lettersOn: 'items', items,
    targets: ks.map(k => ({ tex: segTex(k), lo: k, hi: k + 1 })),
  });
}

/** Значение m: logₐN, √n или p/q, не целое; why — как его прикинуть. */
function mNumber(R) {
  const k = R.pick([1, 1, 2, 2, 3]);
  const x = makeNumber(R.pick([['log'], ['root'], ['frac']]), k, R) || retry();
  return x;
}

function mvalueTask(R, { hard = 2 } = {}) {
  const m = mNumber(R);
  const exprs = pickExpressions(R, hard) || retry();
  const vals = exprs.map(e => {
    if (e.ok && !e.ok(m.v)) retry();
    // Оценки должно хватать: при m ± 0,08 выражение не уходит из отрезка
    const v = e.f(m.v), k = Math.floor(v);
    for (const d of [-0.08, 0.08]) {
      if (e.ok && !e.ok(m.v + d)) retry();
      const w = e.f(m.v + d);
      if (!inside(w, k, 0.02)) retry();
    }
    if (!inside(v, k, 0.08)) retry();
    return { ...e, v, k };
  });
  const ks = vals.map(x => x.k);
  if (new Set(ks).size !== 4) retry();
  const sorted = ks.slice().sort((a, b) => a - b);
  const items = vals.map(x => ({
    tex: x.tex, v: x.v, target: sorted.indexOf(x.k),
    why: `$m = ${m.tex} \\approx ${approx(m.v)}$, тогда $${x.tex} \\approx ${approx(x.v)}$ — это между $${x.k}$ и $${x.k + 1}$.`,
  }));
  return finishMatch({
    kind: 'mvalue', lettersOn: 'items', m: { tex: m.tex, v: m.v, why: m.why }, items,
    targets: sorted.map(k => ({ tex: segTex(k), lo: k, hi: k + 1 })),
  });
}

/** Прямая: целые засечки от lo до hi, отметки (m, A–D). */
function lineSpec(lo, hi, marks) {
  return [`scale ${lo} ${hi} 1`, ...marks.map(mk => `mark ${mk.label} ${dsl(mk.v)}`)].join('\n');
}

function placePoints(values, extra = []) {
  // Точки A–D слева направо; расстояния — не меньше 0,4, чтобы буквы не слиплись
  const all = [...values, ...extra].sort((a, b) => a - b);
  for (let i = 1; i < all.length; i++) if (all[i] - all[i - 1] < 0.4) retry();
  const lo = Math.floor(Math.min(...all)) - (Math.min(...all) - Math.floor(Math.min(...all)) < 0.3 ? 1 : 0);
  const hi = Math.ceil(Math.max(...all)) + (Math.ceil(Math.max(...all)) - Math.max(...all) < 0.3 ? 1 : 0);
  if (hi - lo > 10) retry();
  return { lo, hi };
}

function pointsTask(R, { fams = NUMBER_FAMILY_KEYS } = {}) {
  const ks = pickSegments(R, 0, 6) || retry();
  const famOrder = R.shuffle(fams);
  const nums = ks.map((k, i) => makeNumber([famOrder[i % famOrder.length]], k, R) || makeNumber(fams, k, R) || retry());
  const { lo, hi } = placePoints(nums.map(n => n.v));
  // Точки по порядку слева направо; числа в правом столбце — вперемешку
  const byPos = nums.map((n, i) => i).sort((a, b) => nums[a].v - nums[b].v);
  const order = R.shuffle([0, 1, 2, 3]);
  const items = order.map(i => ({ ...nums[i], target: byPos.indexOf(i) }));
  const targets = byPos.map((i, ti) => ({ label: POINT_NAMES[ti], v: nums[i].v, tex: POINT_NAMES[ti] }));
  return finishMatch({
    kind: 'points', lettersOn: 'targets', items, targets,
    line: { lo, hi, marks: targets.map(t => ({ label: t.label, v: t.v })) },
  });
}

/** m на прямой — с шагом 0,1, не у целых (иначе положение не прочитать). */
function mlineTask(R, { hard = 1 } = {}) {
  const whole = R.pick([-2, -1, 0, 0, 1, 1, 2]);
  const frac = R.pick([2, 3, 4, 6, 7, 8]) / 10;
  const mv = whole + frac;
  const exprs = pickExpressions(R, hard) || retry();
  const vals = exprs.map(e => {
    if (e.ok && !e.ok(mv)) retry();
    const v = e.f(mv);
    if (Math.abs(v - Math.round(v)) < 0.1) retry();
    return { ...e, v };
  });
  const { lo, hi } = placePoints(vals.map(x => x.v), [mv]);
  const byPos = vals.map((_, i) => i).sort((a, b) => vals[a].v - vals[b].v);
  const items = vals.map((x, i) => ({
    tex: x.tex, v: x.v, target: byPos.indexOf(i),
    why: `По рисунку $m \\approx ${approx(mv)}$, тогда $${x.tex} \\approx ${approx(x.v)}$.`,
  }));
  const targets = byPos.map((i, ti) => ({ label: POINT_NAMES[ti], v: vals[i].v, tex: POINT_NAMES[ti] }));
  return finishMatch({
    kind: 'mline', lettersOn: 'targets', m: { v: mv }, items, targets,
    line: { lo, hi, marks: [{ label: 'm', v: mv }, ...targets.map(t => ({ label: t.label, v: t.v }))] },
  });
}

/** На прямой m и n, выражения от них ↔ отрезки. */
function mnsegTask(R, { hard = 2 } = {}) {
  const { m, n } = mnPair(R);
  const vals = mnValues(R, m, n, hard);
  const ks = vals.map(x => x.k);
  if (new Set(ks).size !== 4 || Math.min(...ks) < -6 || Math.max(...ks) > 6) retry();
  const sorted = ks.slice().sort((a, b) => a - b);
  const items = vals.map(x => ({ tex: x.tex, v: x.v, target: sorted.indexOf(x.k), why: mnWhy(m, n, x) }));
  const lo = Math.floor(Math.min(m, n)) - 1, hi = Math.ceil(Math.max(m, n)) + 1;
  return finishMatch({
    kind: 'mnseg', lettersOn: 'items', m: { v: m }, n: { v: n }, items,
    targets: sorted.map(k => ({ tex: segTex(k), lo: k, hi: k + 1 })),
    line: { lo, hi, marks: [{ label: 'm', v: m }, { label: 'n', v: n }] },
  });
}

/** На прямой m, n и точки A–D, выражения ↔ точки. Ближайшая к значению
 *  точка — своя, даже если m и n прочитаны с ошибкой до 0,05. */
function mnlineTask(R, { hard = 2 } = {}) {
  const { m, n } = mnPair(R, 20);
  const vals = mnValues(R, m, n, hard);
  const { lo, hi } = placePoints(vals.map(x => x.v), [m, n]);
  const D = [-0.05, 0.05];
  for (const x of vals) for (const dm of D) for (const dn of D) {
    const w = x.f(m + dm, n + dn);
    const near = vals.reduce((b, y) => (Math.abs(y.v - w) < Math.abs(b.v - w) ? y : b));
    if (near !== x) retry();
  }
  const byPos = vals.map((_, i) => i).sort((a, b) => vals[a].v - vals[b].v);
  const items = vals.map((x, i) => ({ tex: x.tex, v: x.v, target: byPos.indexOf(i), why: mnWhy(m, n, x) }));
  const targets = byPos.map((i, ti) => ({ label: POINT_NAMES[ti], v: vals[i].v, tex: POINT_NAMES[ti] }));
  return finishMatch({
    kind: 'mnline', lettersOn: 'targets', m: { v: m }, n: { v: n }, items, targets,
    line: { lo, hi, marks: [{ label: 'm', v: m }, { label: 'n', v: n }, ...targets.map(t => ({ label: t.label, v: t.v }))] },
  });
}

/** Общие числа неравенств задания: одна точка или пара. */
function ineqPool(R, fams) {
  const two = fams.some(f => f === 'quad' || f === 'rat') || (fams.includes('log') && R.chance(0.6)) || R.chance(0.5);
  if (!two) return [R.pick([-2, -1, 0, 1, 2, 3])];
  if (R.chance(0.2)) { const q = R.ri(1, 3); return [-q, q]; }
  const p = R.ri(-3, 3);
  return [p, p + R.pick([1, 2, 3, 4])];
}

function ineqTask(R, { fams = INEQ_FAMILY_KEYS, form = 'text' } = {}) {
  const pool = ineqPool(R, fams);
  const cand = [];
  for (let i = 0; i < 60 && cand.length < 24; i++) {
    const fam = fams[i % fams.length];
    const x = buildIneq(fam, pool, R);
    if (x && x.pieces.length && !cand.some(c => c.key === x.key || c.tex === x.tex)) cand.push(x);
  }
  // Четыре разных решения, по возможности разных видов неравенств
  const chosen = [];
  for (const c of R.shuffle(cand)) {
    if (chosen.some(x => x.key === c.key)) continue;
    const sameFam = chosen.filter(x => x.fam === c.fam).length;
    if (fams.length > 1 && sameFam >= 2) continue;
    chosen.push(c);
    if (chosen.length === 4) break;
  }
  if (chosen.length < 4) retry();
  const crit = [...new Set(chosen.flatMap(c => c.crit))].sort((a, b) => a - b);
  // Правый столбец: решения в «естественном» порядке слева направо
  const tOrder = chosen.map((_, i) => i).sort((a, b) => firstPoint(chosen[a].pieces) - firstPoint(chosen[b].pieces) || a - b);
  const targets = tOrder.map(i => ({
    tex: piecesTex(chosen[i].pieces), pieces: chosen[i].pieces, numline: piecesNumline(chosen[i].pieces, crit),
  }));
  const items = chosen.map((c, i) => ({
    tex: c.tex, fam: c.fam, op: c.op, lhs: c.lhs, rhs: c.rhs, pieces: c.pieces, crit: c.crit,
    zeros: c.zeros, domain: c.domain ?? null, boundsWhy: c.boundsWhy, target: tOrder.indexOf(i),
  }));
  return finishMatch({ kind: 'ineq', lettersOn: 'items', form, items, targets });
}

const firstPoint = (pieces) => {
  const p = pieces[0];
  return p.lo == null ? -1e9 + (p.hi ?? 0) : p.lo;
};

const BUILDERS = { segments: segmentsTask, mvalue: mvalueTask, points: pointsTask, mline: mlineTask, mnseg: mnsegTask, mnline: mnlineTask, ineq: ineqTask };
export const KINDS = Object.keys(BUILDERS);

/** Одно задание вида kind; opts — тонкая настройка (семейства, трудность). */
export function buildMatchTask(kind, { rnd = Math.random, ...opts } = {}) {
  const R = tools(rnd);
  for (let attempt = 0; attempt < 3000; attempt++) {
    try {
      const task = BUILDERS[kind](R, opts);
      task.cat = kind;
      task.key = `${kind}:${task.items.map(it => it.tex).join('|')}`;
      task.tex = compactTex(task);
      return task;
    } catch (e) {
      if (!(e instanceof Retry)) throw e;
    }
  }
  throw new Error(`Не удалось составить задание «${kind}»`);
}

/** Короткая запись задания для журнала прогресса (≤ 1500 символов). */
function compactTex(task) {
  const head = task.kind === 'mvalue' ? `m = ${task.m.tex}:\\ ` : task.kind === 'mline' ? `m \\approx ${approx(task.m.v)}:\\ `
    : task.n ? `m \\approx ${approx(task.m.v)},\\ n \\approx ${approx(task.n.v)}:\\ ` : '';
  return `${head}${task.items.map(it => it.tex).join(';\\ ')}`;
}

// ─── Текст условия (генератор листов, банк) ──────────────────────────────────
const ANSWER_TABLE = (letters) => [
  `| ${letters.join(' | ')} |`,
  `| ${letters.map(() => '---').join(' | ')} |`,
  `| ${letters.map(() => ' ').join(' | ')} |`,
].join('\n');

function table(leftHead, rightHead, left, right) {
  return [
    `| ${leftHead} | ${rightHead} |`,
    '|---|---|',
    ...left.map((l, i) => `| ${l} | ${right[i]} |`),
  ].join('\n');
}

const numlineBlock = (line) => ['```numline', lineSpec(line.lo, line.hi, line.marks), '```'].join('\n');

/** Условие задания в разметке задач (как задачи №18 в банке). */
export function statementMd(task) {
  const tail = 'Запишите в ответ цифры, расположив их в порядке, соответствующем буквам:';
  if (task.kind === 'segments' || task.kind === 'mvalue' || task.kind === 'mnseg') {
    return [
      task.kind === 'mvalue' ? `Число $m$ равно $${task.m.tex}$.` : null,
      task.kind === 'mnseg' ? 'На координатной прямой отмечены числа $m$ и $n$.' : null,
      task.kind === 'mnseg' ? numlineBlock(task.line) : null,
      'Каждому из четырёх чисел в левом столбце соответствует отрезок, которому оно принадлежит. Установите соответствие между числами и отрезками из правого столбца.',
      table('ЧИСЛА', 'ОТРЕЗКИ',
        task.items.map((it, i) => `${LETTERS[i]}) $${it.tex}$`),
        task.targets.map((t, i) => `${i + 1}) $${t.tex}$`)),
      tail, ANSWER_TABLE(LETTERS),
    ].filter(Boolean).join('\n\n');
  }
  if (task.kind === 'points' || task.kind === 'mline' || task.kind === 'mnline') {
    return [
      task.kind === 'mline' ? 'На координатной прямой отмечены число $m$ и точки $A$, $B$, $C$ и $D$.'
        : task.kind === 'mnline' ? 'На координатной прямой отмечены числа $m$ и $n$ и точки $A$, $B$, $C$ и $D$.'
          : 'На координатной прямой отмечены точки $A$, $B$, $C$ и $D$.',
      numlineBlock(task.line),
      'Каждой точке соответствует одно из чисел в правом столбце. Установите соответствие между указанными точками и числами.',
      table('ТОЧКИ', 'ЧИСЛА',
        task.targets.map((t, i) => `${LETTERS[i]}) $${t.tex}$`),
        task.items.map((it, i) => `${i + 1}) $${it.tex}$`)),
      tail, ANSWER_TABLE(LETTERS),
    ].join('\n\n');
  }
  return [
    'Каждому из четырёх неравенств в левом столбце соответствует одно из решений в правом столбце. Установите соответствие между неравенствами и их решениями.',
    table('НЕРАВЕНСТВА', 'РЕШЕНИЯ',
      task.items.map((it, i) => `${LETTERS[i]}) $${it.tex}$`),
      task.targets.map((t, i) => (task.form === 'line' ? `${i + 1}) \`numline: ${t.numline}\`` : `${i + 1}) $${t.tex}$`))),
    tail, ANSWER_TABLE(LETTERS),
  ].join('\n\n');
}

// ─── Генератор листов ────────────────────────────────────────────────────────
const NUM = 'Числовые промежутки';
const INEQ = 'Решение неравенств';

/** Типы листа «Неравенства и числа на прямой · ЕГЭ база №18». */
export const EGE_BASE_18_TYPES = {
  segments: { label: 'Числа и отрезки', subtopic: NUM, build: { kind: 'segments' } },
  points: { label: 'Числа и точки на прямой', subtopic: NUM, build: { kind: 'points' } },
  mline: { label: 'Число m на прямой', subtopic: NUM, build: { kind: 'mline', hard: 1 } },
  mvalue: { label: 'Число m задано: выражения и отрезки', subtopic: NUM, build: { kind: 'mvalue', hard: 2 } },
  mnseg: { label: 'Числа m и n: выражения и отрезки', subtopic: NUM, build: { kind: 'mnseg', hard: 2 } },
  mnline: { label: 'Числа m и n и точки на прямой', subtopic: NUM, build: { kind: 'mnline', hard: 2 } },
  ineqBasic: { label: 'Линейные и квадратные неравенства', subtopic: INEQ, build: { kind: 'ineq', fams: ['lin', 'quad'] } },
  ineqExp: { label: 'Показательные неравенства', subtopic: INEQ, build: { kind: 'ineq', fams: ['exp', 'lin'] } },
  ineqLog: { label: 'Логарифмические неравенства', subtopic: INEQ, build: { kind: 'ineq', fams: ['log', 'exp'] } },
  ineqRat: { label: 'Дробно-рациональные неравенства', subtopic: INEQ, build: { kind: 'ineq', fams: ['rat', 'quad'] } },
  ineqMix: { label: 'Неравенства разных видов, ответ на прямой', subtopic: INEQ, build: { kind: 'ineq', form: 'line' } },
};

export const BASE18_LABELS = Object.fromEntries(Object.entries(EGE_BASE_18_TYPES).map(([k, t]) => [k, t.label]));
export const BASE18_GROUPS = [
  { label: 'Числа на прямой и отрезки', keys: ['segments', 'points', 'mline', 'mvalue', 'mnseg', 'mnline'] },
  { label: 'Неравенства и их решения', keys: ['ineqBasic', 'ineqExp', 'ineqLog', 'ineqRat', 'ineqMix'] },
];

/** Задача листа: условие в разметке + ответ из четырёх цифр. */
export function generateBase18Task(type, rnd = Math.random) {
  const { kind, ...opts } = EGE_BASE_18_TYPES[type].build;
  const task = buildMatchTask(kind, { ...opts, rnd });
  return { statement_md: statementMd(task), answer: task.answer, modelKey: task.key };
}

/** Варианты листа (общий конвейер генераторов базы, `TextTaskGenerator`). */
export function generateBase18Variants(settings) {
  return generateTextTaskVariants(settings, EGE_BASE_18_TYPES, (type, usedModels) =>
    generateUniqueTextTask(() => generateBase18Task(type), EGE_BASE_18_TYPES[type].label, usedModels));
}
