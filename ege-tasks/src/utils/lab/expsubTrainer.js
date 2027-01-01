/**
 * Тренажёр «Показательные: №13 а и №15» (профиль, вторая часть; лаборатория
 * 3.9.653): уравнения и неравенства с заменой t = aˣ. Одно основание без
 * замены — `expeqTrainer.js`.
 *
 * Задания строятся от корней квадратного относительно t (t = aⁿ или
 * отрицательное). Шаги (`stageGame.js`): subst — уравнение или неравенство
 * относительно t (неверные: a²ˣ как 2t, aˣ⁺ᵏ как t + k, a⁻ˣ как −t) ·
 * troots — корни t · keep — какие t годятся (aˣ > 0) · back — вернуться к x ·
 * tsol — решение относительно t при t > 0 · answer — ответ. Неверная замена
 * отбрасывается, если выполняется на тех же t. Сторож —
 * `__tests__/labExpTrainers.test.js`.
 */
import { rat, toNum, mulR } from '../linearExpr';
import { choiceStage, generatorOf, stageLadder } from './stageGame';
import { ratTex } from './lognumTrainer';
import { linTex } from './logeqTrainer';
import { FLIP, quadSolve, meet, setTex } from './intervalSet';

export const TASKS_PER_LEVEL = 5;
export const STEP_KEYS = ['subst', 'troots', 'keep', 'back', 'tsol', 'answer'];
export const STEP_NAMES = { subst: 'Замена', troots: 'Корни t', keep: 'Отбор t', back: 'Корни x', tsol: 'Решение для t', answer: 'Ответ' };
export const LADDER_LABELS = {
  subst: 'Замена t = aˣ: что получится относительно t',
  troots: 'Реши уравнение относительно t',
  keep: 'Отбери t: степень всегда положительна',
  back: 'Вернись к x',
  tsol: 'Реши неравенство относительно t при t > 0',
  answer: 'Запиши ответ',
};

// ─── Запись ──────────────────────────────────────────────────────────────────
/** Сумма слагаемых [коэффициент, запись] с верными знаками. */
function sumTex(terms) {
  let s = '';
  for (const [c, body] of terms) {
    if (!c) continue;
    const a = Math.abs(c), head = s ? (c < 0 ? ' - ' : ' + ') : (c < 0 ? '-' : '');
    const dot = /^(\d|\\left\(\\frac)/.test(body) ? '\\cdot ' : '';
    s += head + (!body ? a : a === 1 ? body : `${a}${dot}${body}`);
  }
  return s || '0';
}
const polyT = ([A, B, C]) => sumTex([[A, 't^{2}'], [B, 't'], [C, '']]);
const or = (xs) => xs.join('\\ \\text{или}\\ ');
const evalP = ([A, B, C], t) => A * t * t + B * t + C;

/** Многочлен с корнями r₁, r₂ (рациональные): целые коэффициенты. */
const polyOf = (r1, r2) => [r1.d * r2.d, -(r1.n * r2.d + r2.n * r1.d), r1.n * r2.n];
const powR = (b, n) => { const k = Math.abs(n), num = n < 0 ? rat(b.d, b.n) : b; return rat(num.n ** k, num.d ** k); };

// ─── Корни t ─────────────────────────────────────────────────────────────────
const MAXU = { 2: 5, 3: 3, 5: 2, 7: 1 };
/** Пара корней: { t: [rat, rat] по возрастанию, u: [показатель | null] }. */
function pairOf(R, base, lim, neg) {
  const u1 = R.ri(-1, lim);
  const t1 = powR(base, u1);
  if (neg) {
    const t2 = rat(-R.pick([1, 2, 3, 4, 5]));
    return { t: [t2, t1], u: [null, u1] };
  }
  const u2 = R.ri(-1, lim);
  if (u1 === u2 || (u1 < 0 && u2 < 0)) return null;
  const pair = [[t1, u1], [powR(base, u2), u2]].sort((x, y) => toNum(x[0]) - toNum(y[0]));
  return { t: pair.map(x => x[0]), u: pair.map(x => x[1]) };
}

// ─── Виды записи ─────────────────────────────────────────────────────────────
// { lhs(op) → напечатанное, subTex(op), wrongs: [{tex(op), f(t), why}], base: {tex, r}, pair }
const fits = (p) => p.every(c => Math.abs(c) <= 400);

/** k·a²ˣ + b·aˣ + c: a²ˣ записан как 4ˣ или 2²ˣ; down — основание 1/a. */
function vSquare(R, { neg, down = false }) {
  const a = R.pick(down ? [2, 3, 5, 2] : [2, 3, 5, 2, 3, 7]);
  const r = down ? rat(1, a) : rat(a);
  const pr = pairOf(R, r, down ? 1 : MAXU[a], neg);
  const pair = down && !neg ? downPair(R, a) : pr;
  if (!pair) return null;
  const p = polyOf(...pair.t);
  if (!fits(p)) return null;
  const bTex = down ? `\\left(\\frac{1}{${a}}\\right)` : String(a);
  const sq = down ? `\\left(\\frac{1}{${a * a}}\\right)^{x}` : p[0] !== 1 || R.chance(0.6) ? `${a * a}^{x}` : `${a}^{2x}`;
  const sqWhy = down ? `\\left(\\frac{1}{${a * a}}\\right)^{x} = \\left(\\left(\\frac{1}{${a}}\\right)^{x}\\right)^{2}` : `${a * a}^{x} = ${a}^{2x} = \\left(${a}^{x}\\right)^{2}`;
  return {
    left: sumTex([[p[0], sq], [p[1], `${bTex}^{x}`], [p[2], '']]), right: '0', p, pair, base: { tex: bTex, r },
    sub: polyT(p), subRight: '0',
    wrongs: [
      { q: [0, 2 * p[0] + p[1], p[2]], why: `$${sqWhy} = t^{2}$ — это **квадрат**, а не $2t$.` },
      { q: [p[0], p[1], -p[2]], why: 'При замене меняется только запись степени — числа и знаки остаются прежними.' },
      p[1] && { q: [p[0], -p[1], p[2]], why: 'При замене меняется только запись степени — числа и знаки остаются прежними.' },
    ],
  };
}
/** Корни для основания 1/a: целые t — отрицательные показатели. */
function downPair(R, a) {
  const u1 = R.ri(-MAXU[a], 1), u2 = R.ri(-MAXU[a], 1);
  if (u1 === u2) return null;
  const pair = [u1, u2].map(u => [powR(rat(1, a), u), u]).sort((x, y) => toNum(x[0]) - toNum(y[0]));
  return { t: pair.map(x => x[0]), u: pair.map(x => x[1]) };
}

/** Сдвиг: a^{2x + s}, m·a^{x + j}. */
function vShift(R, { neg }) {
  const a = R.pick([2, 3, 2, 3, 5]);
  const pair = pairOf(R, rat(a), MAXU[a], neg);
  if (!pair) return null;
  let p = polyOf(...pair.t);
  if (p[0] === 1 && R.chance(0.4)) p = p.map(c => c * a);
  if (!fits(p)) return null;
  const s = p[0] === a ? 1 : p[0] === 1 ? 0 : null;
  if (s == null) return null;
  const j = p[1] && p[1] % (a * a) === 0 && R.chance(0.5) ? 2 : p[1] && p[1] % a === 0 ? 1 : 0;
  if (!s && !j) return null;
  const m = p[1] / a ** j;
  const sq = `${a}^{${linTex(2, s)}}`, one = `${a}^{${linTex(1, j)}}`;
  return {
    left: sumTex([[1, sq], [m, one], [p[2], '']]), right: '0', p, pair, base: { tex: String(a), r: rat(a) },
    sub: polyT(p), subRight: '0',
    wrongs: R.shuffle([
      s && { q: [1, p[1], p[2] + s], why: `$${sq} = ${a}\\cdot ${a}^{2x} = ${a}t^{2}$: при сложении показателей степени **умножаются**.` },
      s && { q: [a * a, p[1], p[2]], why: `$${sq} = ${a}^{2x}\\cdot ${a} = ${a}t^{2}$: множитель — ровно $${a}$.` },
      j && { q: [p[0], m, p[2] + m * j], why: `$${one} = ${a}^{x}\\cdot ${j === 1 ? a : `${a}^{${j}}`} = ${a ** j}t$: при сложении показателей степени **умножаются**.` },
      j && { q: [p[0], m * a * j, p[2]], why: `$${one} = ${a}^{x}\\cdot ${j === 1 ? a : `${a}^{${j}}`} = ${a ** j}t$ — множитель $${a ** j}$.` },
      { q: [0, 2 * p[0] + p[1], p[2]], why: `$${a}^{2x} = \\left(${a}^{x}\\right)^{2} = t^{2}$ — это **квадрат**, а не $2t$.` },
    ]),
  };
}

/** aˣ + k·a⁻ˣ = s (k·a⁻ˣ — ещё и записью a^{m − x}). */
function vInverse(R, { neg }) {
  const a = R.pick([2, 3, 5, 2, 3]);
  const pair = pairOf(R, rat(a), MAXU[a], neg);
  if (!pair) return null;
  const p = polyOf(...pair.t);
  if (p[0] !== 1 || !p[1] || !fits(p)) return null;
  const k = p[2], s = -p[1], ka = Math.abs(k), sgn = k < 0 ? '-' : '+';
  const m = Math.round(Math.log(ka) / Math.log(a));
  const asPow = m > 0 && a ** m === ka && R.chance(0.6);
  const body = asPow ? `${a}^{${m} - x}` : `${ka === 1 ? '' : `${ka}\\cdot `}${a}^{-x}`;
  const why = asPow ? `$${a}^{${m} - x} = \\dfrac{${a}^{${m}}}{${a}^{x}} = \\dfrac{${ka}}{t}$` : `$${a}^{-x} = \\dfrac{1}{${a}^{x}} = \\dfrac{1}{t}$`;
  return {
    left: `${a}^{x} ${sgn} ${body}`, right: String(s), p, pair, base: { tex: String(a), r: rat(a) },
    sub: `t ${sgn} \\frac{${ka}}{t}`, subRight: String(s), inverse: true,
    wrongs: [
      asPow
        ? { tex: `t ${sgn} \\left(${ka} - t\\right)`, f: (t) => t + Math.sign(k) * (ka - t) - s, why: `${why}: при вычитании показателей степени **делятся**.` }
        : { tex: `t ${k < 0 ? '+' : '-'} ${ka === 1 ? '' : ka}t`, f: (t) => t - k * t - s, why: `${why}: минус в показателе — это **обратное** число, а не минус перед степенью.` },
      { tex: `t ${sgn} \\frac{1}{${ka === 1 ? '' : ka}t}`, f: (t) => t + 1 / (k * t) - s, why: `${why}${asPow ? '' : `, поэтому слагаемое равно $\\dfrac{${ka}}{t}$`}.` },
      { tex: `t ${sgn} ${ka === 1 ? '' : ka}t`, f: (t) => t + k * t - s, why: `${why}, а не просто $t$.` },
    ],
  };
}

/** P·(a²)ˣ + Q·(ab)ˣ + S·(b²)ˣ = 0, t = (a/b)ˣ. */
const DUO = [[2, 3], [2, 5], [3, 5], [3, 2], [5, 2], [3, 4], [2, 7]];
function vHomog(R, { neg }) {
  const [a, b] = R.pick(DUO);
  const r = rat(a, b);
  const u1 = R.pick([1, -1, 1, 0, 2]);
  const u2 = R.pick([0, 1, -1].filter(u => u !== u1));
  const pair = neg
    ? { t: [rat(-R.pick([1, 2, 1])), powR(r, u1)], u: [null, u1] }
    : (() => { const q = [u1, u2].map(u => [powR(r, u), u]).sort((x, y) => toNum(x[0]) - toNum(y[0])); return { t: q.map(x => x[0]), u: q.map(x => x[1]) }; })();
  const p = polyOf(...pair.t);
  if (!p[1] || p.some(c => Math.abs(c) > 60)) return null;
  const [A, M, B] = [`${a * a}^{x}`, `${a * b}^{x}`, `${b * b}^{x}`];
  const bTex = `\\left(\\frac{${a}}{${b}}\\right)`;
  const div = `Делим на $${B}$:`;
  return {
    left: sumTex([[p[0], A], [p[1], M], [p[2], B]]), right: '0', p, pair, base: { tex: bTex, r },
    sub: polyT(p), subRight: '0', lead: `\\text{Делим на } ${B},\\ t = ${bTex}^{x}:`,
    wrongs: [
      { q: [p[2], p[1], p[0]], why: `${div} $\\dfrac{${A}}{${B}} = ${bTex}^{2x} = t^{2}$, а $\\dfrac{${B}}{${B}} = 1$.` },
      { q: [p[0] + p[1], 0, p[2]], tex: sumTex([[p[0], 't^{2}'], [p[1], 't^{2}'], [p[2], '']]), why: `${div} $\\dfrac{${M}}{${B}} = ${bTex}^{x} = t$, а не $t^{2}$.` },
      { q: [0, 2 * p[0] + p[1], p[2]], why: `${div} $\\dfrac{${A}}{${B}} = ${bTex}^{2x} = t^{2}$ — это **квадрат**, а не $2t$.` },
    ],
  };
}

// ─── Шаги ────────────────────────────────────────────────────────────────────
const T_GRID = Array.from({ length: 97 }, (_, k) => 2.03 ** ((k - 48) / 6));
function substStage(v, op, R) {
  const ts = v.pair.t.map(toNum);
  const wrongs = v.wrongs.filter(Boolean).map(w => {
    const f = w.f || ((t) => evalP(w.q, t));
    if (ts.every(t => Math.abs(f(t)) < 1e-9)) return null;
    // неравенство с теми же решениями при t > 0 — не ошибка
    if (op !== '=' && T_GRID.every(t => Math.sign(f(t)) === Math.sign((t - ts[0]) * (t - ts[1])))) return null;
    return { tex: `${w.tex || polyT(w.q)} ${op} ${v.subRight}`, why: w.why };
  }).filter(w => w && /t/.test(w.tex.replace(/\\[a-z]+/g, '')));
  const ok = `${v.sub} ${op} ${v.subRight}`;
  return choiceStage('subst', { tex: ok }, wrongs, R, {
    lead: v.lead || `t = ${v.base.tex}^{x}:`, fact: ok, factLabel: 'Замена',
    ariaLabel: 'Запись относительно t', empty: 'Выбери, что получится относительно t.',
  });
}
function equationStages(v, R, keep) {
  const { pair, base } = v;
  const sub = substStage(v, '=', R);
  if (!sub) return null;
  const good = pair.u.flatMap((u, i) => (u == null ? [] : [{ u, t: pair.t[i] }])).sort((x, y) => x.u - y.u);
  const xs = good.map(g => ({ v: g.u, tex: String(g.u) }));
  const tr = {
    key: 'troots', kind: 'roots', label: `${v.sub} = ${v.subRight}`, varTex: 't',
    roots: pair.t.map(t => ({ v: toNum(t), tex: ratTex(t) })), fact: or(pair.t.map(t => `t = ${ratTex(t)}`)), factLabel: 'Корни t',
    missHint: v.inverse ? 'Умножь на $t$: получится квадратное уравнение — корней два.' : 'Уравнение квадратное — корней два.',
  };
  const check = keep && {
    key: 'keep', kind: 'verdict',
    items: pair.t.map((t, i) => ({
      tex: `t = ${ratTex(t)}`, ok: pair.u[i] != null,
      whyOk: `$t = ${ratTex(t)} > 0$: такое значение степень $${base.tex}^{x}$ принимает.`,
      whyBad: `$${base.tex}^{x} = ${ratTex(t)}$ решений не имеет: степень положительного числа всегда **положительна**.`,
    })),
    fact: or(good.map(g => `${base.tex}^{x} = ${ratTex(g.t)}`)), factLabel: 'Годятся',
  };
  const back = {
    key: 'back', kind: 'roots', label: or(good.map(g => `${base.tex}^{x} = ${ratTex(g.t)}`)), varTex: 'x',
    roots: xs, fact: or(xs.map(x => `x = ${x.tex}`)), factLabel: 'Ответ', missHint: 'Каждому подходящему $t$ — свой корень.',
  };
  return { xs, stages: [sub, tr, ...(check ? [check] : []), back] };
}

const POS = [{ lo: rat(0), loIn: false, hi: null, hiIn: false }];
const ZERO = (r) => r && r.n === 0;
/** Переключить строгость концов; 0 (граница t > 0) не трогаем. */
const toggle = (set, zero) => set.map(p => ({
  ...p, loIn: p.lo && !(zero && ZERO(p.lo)) ? !p.loIn : p.loIn, hiIn: p.hi ? !p.hiIn : p.hiIn,
}));
function inequalityStages(v, R, op, max) {
  const { pair, base } = v, [t1, t2] = pair.t, down = toNum(base.r) < 1;
  const sub = substStage(v, op, R);
  if (!sub) return null;
  const quad = quadSolve(t1, t2, op), anti = quadSolve(t1, t2, FLIP[op]);
  const T = meet(quad, POS), A = meet(anti, POS);
  const inner = quad.length === 1;
  // t → x: границы t — степени основания; 0 и +∞ — бесконечности
  const expo = (t) => pair.u[pair.t.indexOf(t)];
  const toX = (set, flip) => set.map(p => {
    const lo = p.lo && !ZERO(p.lo) ? rat(expo(p.lo)) : null, hi = p.hi ? rat(expo(p.hi)) : null;
    return flip ? { lo: hi, loIn: p.hiIn, hi: lo, hiIn: p.loIn } : { lo, loIn: lo ? p.loIn : false, hi, hiIn: p.hiIn };
  }).sort((a, b) => (a.lo == null ? -1 : b.lo == null ? 1 : toNum(a.lo) - toNum(b.lo)));
  const X = toX(T, down), XA = toX(A, down);
  const negX = (set) => set.map(p => ({ lo: p.hi && mulR(rat(-1), p.hi), loIn: p.hiIn, hi: p.lo && mulR(rat(-1), p.lo), hiIn: p.loIn })).reverse();
  const mis = toX(T, !down);
  const misOk = mis.every(p => !p.lo || !p.hi || toNum(p.lo) < toNum(p.hi));
  const tt = (s) => `t \\in ${setTex(s)}`, xt = (s) => `x \\in ${setTex(s)}`;
  const W_ENDS = 'Проверь границы: квадратная скобка — только у нестрогого знака.';
  const tsol = choiceStage('tsol', { tex: tt(T), sig: setTex(T) }, [
    { tex: tt(A), sig: setTex(A), why: `Ветви параболы вверх: значения ${inner ? 'меньше нуля — **между** корнями' : 'больше нуля — **вне** отрезка между корнями'}.` },
    toNum(t1) < 0 && inner && { tex: tt(quad), sig: setTex(quad), why: `$t = ${base.tex}^{x}$ — степень, она всегда положительна: отрицательные $t$ убираем.` },
    { tex: tt(toggle(T, true)), sig: setTex(toggle(T, true)), why: W_ENDS },
  ], R, {
    lead: `${v.sub} ${op} ${v.subRight},\\ t > 0`, fact: tt(T), factLabel: 'Для t',
    ariaLabel: 'Решение относительно t', empty: 'Выбери решение относительно t.',
  });
  const rawT = T.map(p => ({ ...p, lo: ZERO(p.lo) ? null : p.lo }));
  const ans = choiceStage('answer', { tex: xt(X), sig: setTex(X) }, [
    down && misOk && { tex: xt(mis), sig: setTex(mis), why: `Основание $${ratTex(base.r)} < 1$: функция убывает — большему $t$ отвечает **меньший** $x$.` },
    down && { tex: xt(negX(X)), sig: setTex(negX(X)), why: `Пересчитай показатели: $${base.tex}^{x} = ${ratTex(pair.t[1])}$ при $x = ${pair.u[1]}$.` },
    { tex: xt(rawT), sig: setTex(rawT), why: `Это границы для $t$. Вернись к $x$: $${base.tex}^{x} = ${ratTex(pair.t[1])}$ при $x = ${pair.u[1]}$.` },
    { tex: xt(XA), sig: setTex(XA), why: 'Это решения неравенства с противоположным знаком.' },
    { tex: xt(toggle(X)), sig: setTex(toggle(X)), why: W_ENDS },
  ], R, { fact: xt(X), factLabel: 'Ответ', ariaLabel: 'Варианты ответа', empty: 'Выбери ответ.' }, max);
  return tsol && ans && { set: X, ans, stages: [sub, tsol, ans] };
}

// ─── Уровни ──────────────────────────────────────────────────────────────────
const half = (R) => R.chance(0.5);
const TEMPLATES = {
  square: (R) => vSquare(R, { neg: false }), squareNeg: (R) => vSquare(R, { neg: true }),
  shift: (R) => vShift(R, { neg: half(R) }), inverse: (R) => vInverse(R, { neg: half(R) }), homog: (R) => vHomog(R, { neg: half(R) }),
  ineq: (R) => vSquare(R, { neg: half(R) }), ineqDown: (R) => vSquare(R, { neg: R.chance(0.3), down: true }),
  ineqShift: (R) => (half(R) ? vShift : vInverse)(R, { neg: half(R) }),
};
const KEEP = ['subst', 'troots', 'keep', 'back'], INEQ = ['subst', 'tsol', 'answer'];
export const TEMPLATE_STEPS = {
  square: ['subst', 'troots', 'back'], squareNeg: KEEP, shift: KEEP, inverse: KEEP, homog: KEEP, ineq: INEQ, ineqDown: INEQ, ineqShift: INEQ,
};
const ALL = Object.keys(TEMPLATES);

export const LEVELS = [
  { name: 'Замена t = aˣ', about: '9ˣ − 4·3ˣ + 3 = 0: квадратное относительно t = 3ˣ.', kinds: ['square'] },
  { name: 'Лишний корень t', about: '4ˣ − 3·2ˣ − 4 = 0: t = −1 не подходит, степень положительна.', kinds: ['squareNeg'] },
  { name: 'Сдвиг в показателе', about: '2²ˣ⁺¹ − 9·2ˣ + 4 = 0: 2²ˣ⁺¹ — это 2t².', kinds: ['shift'] },
  { name: 'aˣ и a⁻ˣ', about: '2ˣ + 2³⁻ˣ = 9: вторая степень — 8/t.', kinds: ['inverse'] },
  { name: 'Три основания', about: '3·4ˣ − 5·6ˣ + 2·9ˣ = 0: делим на 9ˣ, t = (2/3)ˣ.', kinds: ['homog'] },
  { name: 'Неравенства', about: '4ˣ − 6·2ˣ + 8 ≤ 0: сначала решение для t, потом для x.', kinds: ['ineq'] },
  { name: 'Неравенства: основание меньше 1', about: 't = (1/2)ˣ убывает: границы меняются местами.', kinds: ['ineqDown'] },
  { name: 'Неравенства: сдвиг и a⁻ˣ', about: '2ˣ + 2³⁻ˣ ≥ 9: на t > 0 можно умножить.', kinds: ['ineqShift'] },
  { name: 'Всё вместе', about: 'Уравнения и неравенства вперемешку — шаг за шагом.', kinds: ALL, mix: true },
  { name: 'Как на экзамене', about: 'Сразу ответ: все корни или промежуток.', kinds: ALL, mix: true, exam: true },
];
export const LEVEL_COUNT = LEVELS.length;
export const ladder = () => stageLadder(STEP_KEYS, LEVELS, L => (L.exam ? ['answer'] : L.kinds.flatMap(k => TEMPLATE_STEPS[k])));

const OPS = ['>', '<', '\\ge', '\\le'];
export const generateTask = generatorOf((level, R, taskNo) => {
  const L = LEVELS[level - 1];
  const kind = L.mix ? R.pick(L.kinds) : L.kinds[taskNo % L.kinds.length];
  const v = TEMPLATES[kind](R);
  if (!v) return null;
  const isEq = !kind.startsWith('ineq'), op = isEq ? '=' : R.pick(OPS);
  const tex = `${v.left} ${op} ${v.right}`;
  const made = isEq ? equationStages(v, R, TEMPLATE_STEPS[kind].includes('keep')) : inequalityStages(v, R, op, L.exam ? 3 : 2);
  if (!made) return null;
  const answerTex = isEq ? or(made.xs.map(x => `x = ${x.tex}`)) : `x \\in ${setTex(made.set)}`;
  let stages = made.stages;
  if (L.exam) {
    stages = isEq ? [{
      key: 'answer', kind: 'roots', label: '\\text{Корни уравнения:}', varTex: 'x', roots: made.xs, fact: answerTex, factLabel: 'Ответ',
      missHint: 'Найдены не все корни: проверь каждое положительное $t$.',
      extraHint: (r) => `$x = ${r.tex}$ не подходит: подставь в уравнение и проверь.`,
    }] : [made.ans];
  }
  return {
    kind, tex, key: tex, question: isEq ? 'Решите уравнение.' : 'Решите неравенство.',
    xs: made.xs || null, set: made.set || null, base: v.base, answerTex,
    stages, steps: stages.map(s => s.key), finishText: `**Ответ:** $${answerTex}$`,
  };
});
