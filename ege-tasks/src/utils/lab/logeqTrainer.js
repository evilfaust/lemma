/**
 * Тренажёр «Логарифмические уравнения» (ЕГЭ профиль №6, база №17;
 * лаборатория 3.9.606): уровни и задания первой части.
 *
 * Уравнение строится от корня. Шаги (общий движок `stageGame.js`):
 * odz — ОДЗ из трёх вариантов · reduce — уравнение без логарифма из трёх
 * (неверные — частые ошибки) · roots — корни этого уравнения · check —
 * «подходит / посторонний» у каждого · answer — сразу ответ («как на экзамене»).
 * Модель уравнения знает свои аргументы (`conds`), поэтому ОДЗ, отбор и
 * объяснения считаются из неё. Сторож — `__tests__/labLogeqTrainer.test.js`
 * (подстановка корней в НАПЕЧАТАННОЕ уравнение независимым вычислителем).
 */
import { rat, toNum, decTex } from '../linearExpr';
import { choiceStage, tools } from './stageGame';

export const TASKS_PER_LEVEL = 5;
export const STEP_KEYS = ['odz', 'reduce', 'roots', 'check', 'answer'];

export const STEP_NAMES = { odz: 'ОДЗ', reduce: 'Без логарифма', roots: 'Корни', check: 'Отбор', answer: 'Ответ' };

export const LADDER_LABELS = {
  odz: 'Найди ОДЗ: аргументы положительны, основание ≠ 1',
  reduce: 'Убери логарифм: какое уравнение получится',
  roots: 'Реши уравнение без логарифма',
  check: 'Отбери корни: подходит или посторонний',
  answer: 'Сразу ответ',
};

// ─── Запись ──────────────────────────────────────────────────────────────────
/** Рациональное: 3 · −2 · 2,5 · \frac{1}{3}. */
export function numTex(r) {
  if (r.d === 1) return String(r.n);
  const d = decTex(r);
  if (d && d.length <= 8) return d;
  return `${r.n < 0 ? '-' : ''}\\frac{${Math.abs(r.n)}}{${r.d}}`;
}

/** p·x + q: «2x − 3», «5 − x», «x». */
export function linTex(p, q) {
  const ax = Math.abs(p) === 1 ? 'x' : `${Math.abs(p)}x`;
  if (q === 0) return p < 0 ? `-${ax}` : ax;
  if (p < 0 && q > 0) return `${q} - ${ax}`;
  return `${p < 0 ? '-' : ''}${ax} ${q < 0 ? '-' : '+'} ${Math.abs(q)}`;
}

/** x² + p·x + q. */
function quadTex(p, q) {
  let s = 'x^{2}';
  if (p) s += ` ${p < 0 ? '-' : '+'} ${Math.abs(p) === 1 ? '' : Math.abs(p)}x`;
  if (q) s += ` ${q < 0 ? '-' : '+'} ${Math.abs(q)}`;
  return s;
}

const paren = (t) => (/^(x|\d+)$/.test(t) ? t : `\\left(${t}\\right)`);
const logT = (a, arg) => (a === 10 ? `\\lg ${arg}` : `\\log_{${a}} ${arg}`);
const ratOk = (r) => r && Math.abs(toNum(r)) <= 60 && (r.d === 1 || (decTex(r) && decTex(r).length <= 6));

// ─── ОДЗ ─────────────────────────────────────────────────────────────────────
/** Условие: линейное p·x + q > 0 (base — ещё и ≠ 1) или квадратное (только для отбора). */
export const linCond = (p, q, base = false) => ({ kind: 'lin', p, q, base, tex: linTex(p, q) });

const condValue = (c, x) => (c.kind === 'lin' ? c.p * x + c.q : x * x + c.p * x + c.q);

/** Корень подходит: все аргументы > 0, основание ≠ 1. Первое нарушенное условие — `bad`. */
export function verdictOf(conds, x) {
  for (const c of conds) {
    const v = condValue(c, x);
    if (v <= 1e-12) return { ok: false, bad: c, v };
    if (c.base && Math.abs(v - 1) < 1e-12) return { ok: false, bad: c, v, one: true };
  }
  return { ok: true };
}

/** ОДЗ по линейным условиям: { lo, hi, ne } (null — нет границы). */
export function odzOf(conds, { flip = null, only = null } = {}) {
  let lo = null, hi = null;
  const ne = [];
  for (const c of conds) {
    if (c.kind !== 'lin' || (only && c !== only)) continue;
    const b = rat(-c.q, c.p);
    const up = c === flip ? c.p < 0 : c.p > 0;
    if (up) { if (!lo || toNum(b) > toNum(lo)) lo = b; } else if (!hi || toNum(b) < toNum(hi)) hi = b;
    if (c.base) ne.push(rat(1 - c.q, c.p));
  }
  return { lo, hi, ne: ne.filter(e => (!lo || toNum(e) > toNum(lo)) && (!hi || toNum(e) < toNum(hi))) };
}

function odzTex({ lo, hi, ne }, { weak = false, dropNe = false } = {}) {
  const lt = weak ? '\\le' : '<', gt = weak ? '\\ge' : '>';
  let s = lo && hi ? `${numTex(lo)} ${lt} x ${lt} ${numTex(hi)}` : lo ? `x ${gt} ${numTex(lo)}` : hi ? `x ${lt} ${numTex(hi)}` : 'x \\in \\mathbb{R}';
  if (!dropNe) for (const e of ne) s += `,\\ x \\ne ${numTex(e)}`;
  return s;
}

export function odzStage(conds, R) {
  const lin = conds.filter(c => c.kind === 'lin');
  const right = odzOf(lin);
  const okTex = odzTex(right);
  const wrongs = [{ tex: odzTex(right, { weak: true }), why: 'Аргумент логарифма **строго** больше нуля: граница в ОДЗ не входит.' }];
  if (right.ne.length) wrongs.push({ tex: odzTex(right, { dropNe: true }), why: 'Основание логарифма положительно и **не равно 1**: эту точку нужно исключить.' });
  for (const c of lin) {
    const alone = odzTex(odzOf(lin, { only: c }));
    if (alone !== okTex) wrongs.push({ tex: alone, why: 'Положительным должен быть **каждый** аргумент (и основание): ОДЗ — пересечение всех условий.' });
  }
  const neg = lin.find(c => c.p < 0);
  const flipped = odzOf(lin, { flip: neg || lin[0] });
  const empty = flipped.lo && flipped.hi && toNum(flipped.lo) >= toNum(flipped.hi);
  if (!empty) wrongs.push({ tex: odzTex(flipped), why: neg ? 'Реши условие $' + neg.tex + ' > 0$ внимательно: при делении на отрицательное число знак неравенства меняется.' : `Аргумент положителен: $${lin[0].tex} > 0$ — реши это неравенство.` });
  return choiceStage('odz', { tex: okTex }, R.shuffle(wrongs), R, {
    fact: okTex, factLabel: 'ОДЗ', ariaLabel: 'Варианты ОДЗ', empty: 'Выбери ОДЗ уравнения.',
  });
}

// ─── Шаги ────────────────────────────────────────────────────────────────────
function reduceStage(task, ok, wrongs, R, sig) {
  return choiceStage('reduce', { tex: ok, sig: sig ?? ok }, wrongs, R, {
    lead: `${task.tex}\\ \\Rightarrow`, fact: ok, factLabel: 'Без логарифма',
    ariaLabel: 'Уравнение без логарифма', empty: 'Выбери уравнение без логарифма.',
  });
}

const rootsTex = (xs) => xs.map(r => `x = ${numTex(r)}`).join(';\\ ');

function rootsStage(eqTex, cands) {
  const roots = cands.map(r => ({ v: toNum(r), tex: numTex(r) }));
  return {
    key: 'roots', kind: 'roots', label: eqTex, roots,
    fact: roots.length ? rootsTex(cands) : '\\text{корней нет}', factLabel: 'Корни',
    missHint: cands.length > 1 ? `Уравнение $${eqTex}$ квадратное — корней два.` : undefined,
  };
}

function checkStage(conds, cands) {
  const items = cands.map(r => {
    const x = toNum(r);
    const v = verdictOf(conds, x);
    const shown = conds.map(c => `${c.tex} = ${numTex(rat(Math.round(condValue(c, x) * 1e6), 1e6))}`);
    const badTex = v.ok ? '' : `${v.bad.tex} = ${numTex(rat(Math.round(v.v * 1e6), 1e6))}`;
    return {
      tex: `x = ${numTex(r)}`, ok: v.ok,
      whyOk: `При $x = ${numTex(r)}$: $${shown.join(',\\ ')}$ — всё положительно${conds.some(c => c.base) ? ', основание не равно 1' : ''}. Корень подходит.`,
      whyBad: v.ok ? '' : `При $x = ${numTex(r)}$: $${badTex}$ — ${v.one ? 'основание логарифма не может равняться 1' : v.bad.base ? 'основание логарифма должно быть положительным' : 'аргумент логарифма должен быть положительным'}. Корень посторонний.`,
    };
  });
  const good = cands.filter(r => verdictOf(conds, toNum(r)).ok);
  return {
    key: 'check', kind: 'verdict', items,
    fact: good.length ? rootsTex(good) : '\\text{корней нет}', factLabel: 'Ответ',
  };
}

// ─── Шаблоны ─────────────────────────────────────────────────────────────────
// { tex, conds, eqTex, cands (rat[]), reduce: { ok, wrongs } | null, ask }

const POW = { 2: 6, 3: 4, 5: 3, 7: 2, 10: 3 };

/** f = a^n при неверных «a·n», «n^a», «n». */
function powWrongs(lhs, a, n, A) {
  const out = [];
  const add = (val, why) => { if (val !== A) out.push({ tex: `${lhs} = ${val}`, sig: String(val), why }); };
  add(a * n, `Логарифм — показатель степени: $\\log_a f = n \\Leftrightarrow f = a^{n}$, а не $a\\cdot n$.`);
  add(n ** a, 'В степень $n$ возводится основание: $f = a^{n}$, а не $n^{a}$.');
  add(n, 'Логарифм нельзя просто «снять»: $\\log_a f = n \\Leftrightarrow f = a^{n}$.');
  return out;
}

function tDef(R) {
  const a = R.pick([2, 3, 5, 7, 10, 2, 3]);
  const n = R.ri(a === 10 ? 1 : 0, POW[a]);
  const A = a ** n;
  if (A > 500) return null;
  const frac = R.chance(0.25);
  let lhs, cond, cand;
  if (frac) {
    const k = R.pick([2, 3, 4, 5].filter(v => v !== a));
    lhs = `\\frac{x}{${k}}`; cond = { kind: 'lin', p: 1, q: 0, base: false, tex: 'x' };
    cand = rat(A * k);
  } else {
    const p = R.pick([1, 1, 2, 3, -1, -2]);
    const q = p < 0 ? R.ri(1, 15) : R.ri(-12, 12);
    cand = rat(A - q, p);
    if (!ratOk(cand)) return null;
    lhs = linTex(p, q); cond = linCond(p, q);
  }
  return {
    tex: `${logT(a, paren(lhs))} = ${n}`, conds: [cond], eqTex: `${lhs} = ${A}`, cands: [cand],
    reduce: { ok: `${lhs} = ${A}`, sig: String(A), wrongs: powWrongs(lhs, a, n, A) },
  };
}

function tConst(R) {
  const a = R.pick([2, 3, 5, 2, 3]);
  const m = R.ri(1, Math.min(4, POW[a]));
  const A = a ** m;
  const c = R.ri(1, 5);
  const p = R.pick([1, 2, 1, -1]), q = R.ri(-9, 9);
  const cand = rat(A - q, p);
  if (!ratOk(cand)) return null;
  const lhs = linTex(p, q), L = logT(a, paren(lhs));
  const form = R.pick(['plus', 'minusLog', 'logMinus']);
  // c + log = n (log = n − c) · c − log = n (log = c − n) · log − c = n (log = n + c)
  const n = form === 'plus' ? c + m : form === 'minusLog' ? c - m : m - c;
  const tex = form === 'plus' ? `${c} + ${L} = ${n}` : form === 'minusLog' ? `${c} - ${L} = ${n}` : `${L} - ${c} = ${n}`;
  const wrongs = [];
  const add = (exp, why) => {
    const v = a ** exp;
    if (exp < -3 || exp > 9 || v > 10000 || v === A) return;
    wrongs.push({ tex: `${lhs} = ${numTex(exp < 0 ? rat(1, a ** -exp) : rat(v))}`, sig: String(v), why });
  };
  add(n, `Сначала оставь логарифм один: $\\log_{${a}} f = ${m}$ — и только потом $f = ${a}^{${m}}$.`);
  // знак при переносе: c + log = n → log = n + c; c − log = n → log = n − c; log − c = n → log = n − c
  add(form === 'plus' ? n + c : n - c, 'При переносе слагаемого в другую часть его знак меняется.');
  if (n > 0) wrongs.push({ tex: `${lhs} = ${a ** n - c}`, sig: String(a ** n - c), why: `Число $${c}$ стоит рядом с логарифмом, а не с аргументом: сначала $\\log_{${a}} f = ${m}$.` });
  return { tex, conds: [linCond(p, q)], eqTex: `${lhs} = ${A}`, cands: [cand], reduce: { ok: `${lhs} = ${A}`, sig: String(A), wrongs } };
}

function tRhs(R) {
  const a = R.pick([2, 3, 5, 7]);
  const p = R.pick([1, 2, 1]), q = R.ri(-8, 8);
  const lhs = linTex(p, q);
  const form = R.pick(['sum', 'diff', 'double']);
  let rhs, N, wrongs;
  if (form === 'sum') {
    const b = R.ri(2, 7), c = R.ri(2, 6);
    N = b * c; rhs = `${logT(a, b)} + ${logT(a, c)}`;
    wrongs = [{ tex: `${lhs} = ${b + c}`, sig: String(b + c), why: 'Сумма логарифмов — логарифм **произведения**: $\\log_a b + \\log_a c = \\log_a (bc)$.' },
      { tex: `${lhs} = ${b}^{${c}}`, sig: String(b ** c), why: 'Сумма логарифмов — логарифм произведения $bc$, а не степени.' }];
  } else if (form === 'diff') {
    const c = R.ri(2, 5), k = R.ri(2, 6), b = c * k;
    N = k; rhs = `${logT(a, b)} - ${logT(a, c)}`;
    wrongs = [{ tex: `${lhs} = ${b - c}`, sig: String(b - c), why: 'Разность логарифмов — логарифм **частного**: $\\log_a b - \\log_a c = \\log_a \\frac{b}{c}$.' },
      { tex: `${lhs} = ${b * c}`, sig: String(b * c), why: 'При вычитании логарифмов аргументы делятся, а не умножаются.' }];
  } else {
    const b = R.ri(2, 7), k = R.pick([2, 3]);
    N = b ** k; rhs = `${k}${logT(a, b)}`;
    wrongs = [{ tex: `${lhs} = ${k * b}`, sig: String(k * b), why: `Множитель перед логарифмом — показатель степени: $${k}\\log_a b = \\log_a b^{${k}}$, а не $\\log_a (${k}b)$.` },
      { tex: `${lhs} = ${b}`, sig: String(b), why: `Множитель $${k}$ нельзя потерять: $${k}\\log_a b = \\log_a b^{${k}}$.` }];
  }
  const cand = rat(N - q, p);
  if (!ratOk(cand) || N > 400) return null;
  return {
    tex: `${logT(a, paren(lhs))} = ${rhs}`, conds: [linCond(p, q)], eqTex: `${lhs} = ${N}`, cands: [cand],
    reduce: { ok: `${lhs} = ${N}`, sig: String(N), wrongs },
  };
}

/** log_a(p₁x + q₁) = log_a(p₂x + q₂); иногда корень вне ОДЗ — «корней нет». */
function tEqual(R, { valid = null } = {}) {
  const a = R.pick([2, 3, 5, 7, 10]);
  const x0 = R.ri(-6, 12);
  const p1 = R.pick([1, 2, 3, -1]);
  const p2 = R.pick([1, 2, 4, -2, -1].filter(v => v !== p1));
  const good = valid ?? R.chance(0.7);
  const v = good ? R.ri(1, 20) : -R.ri(1, 12);
  const q1 = v - p1 * x0, q2 = v - p2 * x0;
  if (Math.abs(q1) > 40 || Math.abs(q2) > 40) return null;
  const odz = odzOf([linCond(p1, q1), linCond(p2, q2)]);
  if (odz.lo && odz.hi && toNum(odz.lo) >= toNum(odz.hi)) return null; // пустая ОДЗ — не тот урок
  const l1 = linTex(p1, q1), l2 = linTex(p2, q2);
  return {
    tex: `${logT(a, paren(l1))} = ${logT(a, paren(l2))}`,
    conds: [linCond(p1, q1), linCond(p2, q2)], eqTex: `${l1} = ${l2}`, cands: [rat(x0)], reduce: null,
  };
}

/** log_a(x + p) + log_a(x + q) = n: (x + p)(x + q) = aⁿ, второй корень посторонний. */
const POWERS = [[2, 2], [2, 3], [2, 4], [2, 5], [3, 2], [3, 3], [5, 2], [6, 2], [10, 2], [6, 1], [10, 1]];
function tSum(R) {
  const [a, n] = R.pick(POWERS);
  const N = a ** n;
  const pairs = [];
  for (let u = 1; u * u <= N; u++) if (N % u === 0 && u !== N / u) pairs.push([u, N / u]);
  if (!pairs.length) return null;
  const [u, w] = R.shuffle(R.pick(pairs));
  const r1 = R.ri(-4, 8);
  const p = u - r1, q = w - r1;
  if (p === q || !p || !q) return null;
  const r2 = r1 - u - w;
  const A = linTex(1, p), B = linTex(1, q);
  const eqTex = `\\left(${A}\\right)\\left(${B}\\right) = ${N}`;
  return {
    tex: `${logT(a, paren(A))} + ${logT(a, paren(B))} = ${n}`,
    conds: [linCond(1, p), linCond(1, q)], eqTex, cands: [rat(Math.min(r1, r2)), rat(Math.max(r1, r2))],
    reduce: {
      ok: eqTex, sig: `prod:${N}`,
      wrongs: [
        { tex: `\\left(${A}\\right) + \\left(${B}\\right) = ${N}`, sig: `sum:${N}`, why: 'Сумма логарифмов — логарифм **произведения** аргументов: $\\log_a f + \\log_a g = \\log_a (fg)$.' },
        { tex: `\\left(${A}\\right)\\left(${B}\\right) = ${n}`, sig: `prod:${n}`, why: `Логарифм — показатель степени: $\\log_{${a}} (fg) = ${n} \\Leftrightarrow fg = ${a}^{${n}}$.` },
        { tex: `\\left(${A}\\right)\\left(${B}\\right) = ${a * n}`, sig: `prod:${a * n}`, why: `Аргумент равен основанию в степени: $${a}^{${n}}$, а не $${a}\\cdot ${n}$.` },
      ].filter(Boolean),
    },
  };
}

/** log_x(kx + c) = 2 или log_{x+p} N = 2: основание с неизвестным. */
function tBase(R) {
  if (R.chance(0.5)) {
    const r1 = R.ri(2, 7), r2 = R.pick([-1, -2, -3, -4, 1]);
    const k = r1 + r2, c = -r1 * r2;
    if (!k) return null;
    const arg = linTex(k, c);
    const eqTex = `x^{2} = ${arg}`;
    return {
      tex: `\\log_{x} ${paren(arg)} = 2`,
      conds: [{ kind: 'lin', p: 1, q: 0, base: true, tex: 'x' }, linCond(k, c)], eqTex,
      cands: [rat(Math.min(r1, r2)), rat(Math.max(r1, r2))],
      reduce: { ok: eqTex, wrongs: [
        { tex: `2x = ${arg}`, why: 'Основание возводится **в квадрат**: $\\log_x f = 2 \\Leftrightarrow x^{2} = f$, а не $2x = f$.' },
        { tex: `\\left(${arg}\\right)^{2} = x`, why: 'В степень возводится основание, а не аргумент: $\\log_x f = 2 \\Leftrightarrow x^{2} = f$.' },
      ] },
    };
  }
  const s = R.ri(2, 9), p = R.ri(-6, 6);
  const N = s * s;
  const base = linTex(1, p);
  const eqTex = `\\left(${base}\\right)^{2} = ${N}`;
  const r1 = s - p, r2 = -s - p;
  return {
    tex: `\\log_{${base}} ${N} = 2`,
    conds: [linCond(1, p, true)], eqTex, cands: [rat(r2), rat(r1)],
    reduce: { ok: eqTex, wrongs: [
      { tex: `2\\left(${base}\\right) = ${N}`, why: 'Основание возводится **в квадрат**: $\\log_b N = 2 \\Leftrightarrow b^{2} = N$.' },
      { tex: `${base} = ${N}^{2}`, why: 'В степень возводится основание, а не число под логарифмом: $b^{2} = N$.' },
    ] },
  };
}

/** log_a(x² + px + q) = n: оба корня подходят — в ответ меньший или больший. */
function tSquare(R) {
  const [a, n] = R.pick([[2, 2], [2, 3], [2, 4], [3, 2], [3, 3], [5, 2], [5, 1], [7, 1], [10, 1], [2, 1], [3, 1]]);
  const N = a ** n;
  const r1 = R.ri(-7, 6), r2 = R.ri(r1 + 1, 9);
  const p = -(r1 + r2), q = r1 * r2 + N;
  const arg = quadTex(p, q);
  const eqTex = `${arg} = ${N}`;
  const wr = powWrongs(arg, a, n, N);
  return {
    tex: `${logT(a, `\\left(${arg}\\right)`)} = ${n}`,
    conds: [{ kind: 'quad', p, q, base: false, tex: arg }], eqTex, cands: [rat(r1), rat(r2)],
    reduce: { ok: eqTex, sig: String(N), wrongs: wr }, ask: R.pick(['min', 'max']),
  };
}

const TEMPLATES = { def: tDef, const: tConst, rhs: tRhs, equal: tEqual, sum: tSum, base: tBase, square: tSquare };

/** Шаги шаблона (без «как на экзамене»): ОДЗ — где есть линейные условия с ловушкой. */
export const TEMPLATE_STEPS = {
  def: ['reduce', 'roots'], const: ['reduce', 'roots'], rhs: ['reduce', 'roots'],
  equal: ['odz', 'roots', 'check'], sum: ['odz', 'reduce', 'roots', 'check'],
  base: ['odz', 'reduce', 'roots', 'check'], square: ['reduce', 'roots', 'check', 'answer'],
};

// ─── Уровни ──────────────────────────────────────────────────────────────────
export const LEVELS = [
  { name: 'По определению', about: 'log₂(3x + 1) = 4 ⇒ 3x + 1 = 2⁴: аргумент равен основанию в степени.', kinds: ['def'] },
  { name: 'Число рядом с логарифмом', about: '3 + log₂(x − 1) = 5: сначала оставь логарифм один.', kinds: ['const'] },
  { name: 'Логарифмы справа', about: 'log₃(x + 2) = log₃ 4 + log₃ 5: собери правую часть по свойствам.', kinds: ['rhs'] },
  { name: 'Равные аргументы и ОДЗ', about: 'log₅(2x − 3) = log₅(x + 4): аргументы равны, но корень проверяется по ОДЗ — его может не быть.', kinds: ['equal'] },
  { name: 'Сумма логарифмов', about: 'log₂(x + 1) + log₂(x + 3) = 3: квадратное уравнение, один корень посторонний.', kinds: ['sum'] },
  { name: 'Неизвестное в основании', about: 'log_x(x + 6) = 2: основание положительно и не равно 1.', kinds: ['base'] },
  { name: 'Квадрат под логарифмом', about: 'log₂(x² − 2x) = 3: оба корня подходят — в ответ меньший или больший.', kinds: ['square'] },
  { name: 'Всё вместе', about: 'Все виды вперемешку — шаг за шагом.', kinds: ['def', 'const', 'rhs', 'equal', 'sum', 'base', 'square'], mix: true },
  { name: 'Как на экзамене', about: 'Сразу ответ, как в бланке №1.', kinds: ['def', 'const', 'rhs', 'equal', 'sum', 'base', 'square'], mix: true, exam: true },
];

export const LEVEL_COUNT = LEVELS.length;

export function ladder() {
  return STEP_KEYS.map(key => {
    const cells = LEVELS.map(L => {
      const keys = L.exam ? ['answer'] : L.kinds.flatMap(k => TEMPLATE_STEPS[k]);
      return keys.includes(key) ? 'self' : 'none';
    });
    return { key, from: cells.indexOf('self') + 1, cells };
  });
}

// ─── Задание ─────────────────────────────────────────────────────────────────
const ASK_TEXT = { min: 'меньший', max: 'больший' };

function finalize(t, kind, exam, R) {
  const good = t.cands.filter(r => verdictOf(t.conds, toNum(r)).ok);
  if (exam && !good.length) return null;
  const pickAns = good.length > 1 ? (t.ask === 'max' ? good[good.length - 1] : good[0]) : good[0] || null;
  const ask = good.length > 1 ? (t.ask || 'min') : null;
  const question = `Решите уравнение${ask ? `. Если корней несколько, в ответе укажите ${ASK_TEXT[ask]} из них` : ''}.`;
  const answerStage = pickAns && { key: 'answer', kind: 'value', v: toNum(pickAns), label: 'x', hint: `Убери логарифм: $${t.eqTex}$ — и проверь корни по ОДЗ${ask ? `; в ответ — ${ASK_TEXT[ask]}` : ''}.` };
  let stages;
  if (exam) stages = [answerStage];
  else {
    stages = [];
    for (const key of TEMPLATE_STEPS[kind]) {
      if (key === 'answer' && !ask) continue;
      const st = key === 'odz' ? odzStage(t.conds, R)
        : key === 'reduce' ? reduceStage(t, t.reduce.ok, t.reduce.wrongs, R, t.reduce.sig)
          : key === 'roots' ? rootsStage(t.eqTex, t.cands)
            : key === 'check' ? checkStage(t.conds, t.cands) : answerStage;
      if (!st) return null;
      stages.push(st);
    }
  }
  const answerTex = good.length ? good.map(r => `x = ${numTex(r)}`).join(';\\ ') : '\\text{корней нет}';
  return {
    kind, tex: t.tex, key: t.tex, question, conds: t.conds, eqTex: t.eqTex, cands: t.cands,
    good, answer: pickAns, ask, answerTex,
    stages, steps: stages.map(s => s.key),
    finishText: `**Ответ:** $${ask ? `x = ${numTex(pickAns)}` : answerTex}$`,
  };
}

function buildTask(level, R, taskNo) {
  const L = LEVELS[level - 1];
  const kind = L.mix ? R.pick(L.kinds) : L.kinds[taskNo % L.kinds.length];
  const t = TEMPLATES[kind](R);
  return t ? finalize(t, kind, !!L.exam, R) : null;
}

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

