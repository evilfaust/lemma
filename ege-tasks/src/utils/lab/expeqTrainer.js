/**
 * Тренажёр «Показательные уравнения и неравенства» (база №17 и №18, профиль
 * №6; лаборатория 3.9.653): уровни и задания первой части. Замена t = aˣ
 * (№13 а, №15) — отдельный тренажёр (`expsubTrainer.js`).
 *
 * Обе части — степени одного t. Шаги (`stageGame.js`): factor — вынести
 * степень за скобку · base — записать обе части степенями одного числа
 * (неверные: показатели сложили, умножили только первое слагаемое, не та
 * степень) · sign — знак неравенства по основанию · roots — корень ·
 * answer — промежуток. Вариант различается корнем своего уравнения
 * (`sig`), поэтому «неверный» не бывает верным по сути. Сторож —
 * `__tests__/labExpTrainers.test.js` (по напечатанному).
 */
import { rat, toNum, addR, subR, mulR, divR, decTex } from '../linearExpr';
import { choiceStage, generatorOf, stageLadder } from './stageGame';
import { numberForms, ratTex } from './lognumTrainer';
import { linTex, numTex } from './logeqTrainer';
import { FLIP, linSolve, setTex, toggleEnds } from './intervalSet';

export const TASKS_PER_LEVEL = 5;
export const STEP_KEYS = ['factor', 'base', 'sign', 'roots', 'answer'];
export const STEP_NAMES = { factor: 'За скобку', base: 'Одно основание', sign: 'Знак', roots: 'Корень', answer: 'Ответ' };
export const LADDER_LABELS = {
  factor: 'Вынеси степень за скобку',
  base: 'Запиши обе части степенями одного числа',
  sign: 'Знак по основанию: больше 1 или меньше',
  roots: 'Приравняй показатели и найди x',
  answer: 'Запиши ответ',
};

// ─── Запись ──────────────────────────────────────────────────────────────────
const ONE = rat(1);
const isR = (r, v) => r.d === 1 && r.n === v;
export const wrapBase = (tex) => (/^\d+$/.test(tex) ? tex : `\\left(${tex}\\right)`);

/** r·x: «3x», «-x», «\frac{x}{2}». */
function xTex(r) {
  const a = Math.abs(r.n), head = r.n < 0 ? '-' : '';
  return r.d === 1 ? `${head}${a === 1 ? '' : a}x` : `${head}\\frac{${a === 1 ? '' : a}x}{${r.d}}`;
}
/** Линейный показатель с рациональными коэффициентами. */
export function expLin(p, q) {
  if (p.d === 1 && q.d === 1 && p.n) return linTex(p.n, q.n);
  if (!p.n) return ratTex(q);
  if (!q.n) return xTex(p);
  return `${xTex(p)} ${q.n < 0 ? '-' : '+'} ${ratTex({ n: Math.abs(q.n), d: q.d })}`;
}
/** β·(px + q) записью «2(x − 1)», «-(x − 1)», «\frac{x − 1}{2}». */
function timesTex(beta, p, q) {
  if (isR(beta, 1)) return linTex(p, q);
  if (!q) return xTex(mulR(beta, rat(p)));
  const inner = linTex(p, q), n = Math.abs(beta.n), head = beta.n < 0 ? '-' : '';
  if (beta.d !== 1) return `${head}\\frac{${n === 1 ? inner : `${n}\\left(${inner}\\right)`}}{${beta.d}}`;
  return `${head}${n === 1 ? '' : n}\\left(${inner}\\right)`;
}
const formOf = (R, t, e, kinds) => { const f = numberForms(t, e, kinds); return f.length ? R.pick(f).tex : null; };

const okRoot = (x) => x && Math.abs(toNum(x)) <= 20 && (x.d === 1 || (decTex(x) && decTex(x).length <= 6));
/** Корень P₁x + Q₁ = P₂x + Q₂ (рациональные) или null. */
const rootOf = (a, b) => divR(subR(b.q, a.q), subR(a.p, b.p));
const sigEq = (a, b) => { const x = rootOf(a, b); return x ? numTex(x) : 'нет'; };

// ─── Стороны ─────────────────────────────────────────────────────────────────
/**
 * Сторона t^{β(px + q)}: p = 0 — число t^{β} (q = 1). Возвращает запись,
 * показатель по основанию t и его частые ошибки.
 */
function powerSide(R, t, beta, p, q, kinds) {
  const bTex = formOf(R, t, beta, kinds);
  if (!bTex) return null;
  const P = mulR(beta, rat(p)), Q = mulR(beta, rat(q));
  const e = { p: P, q: Q, tex: timesTex(beta, p, q) };
  const b = `${bTex} = ${t}^{${ratTex(beta)}}`;
  const wrongs = [];
  if (!isR(beta, 1)) {
    if (q) wrongs.push({ p: P, q: rat(q), why: `На показатель степени умножается **весь** показатель: $${timesTex(beta, p, q)}$, а не только первое слагаемое.` });
    const s = addR(rat(q), beta);
    wrongs.push({ p: rat(p), q: s, why: `$${b}$, а при возведении степени в степень показатели **перемножаются**, а не складываются.` });
    if (beta.n < 0) wrongs.push({ p: mulR(rat(-1), P), q: mulR(rat(-1), Q), why: `$${b}$: число меньше 1 — показатель отрицательный.` });
    else if (beta.d !== 1) wrongs.push({ p: rat(p * beta.d), q: rat(q * beta.d), why: `Корень — это **дробный** показатель: $${b}$.` });
  }
  return { tex: `${wrapBase(bTex)}^{${linTex(p, q)}}`, e, wrongs };
}
function numberSide(R, t, nu, kinds) {
  const tex = formOf(R, t, nu, kinds);
  if (!tex) return null;
  const e = { p: rat(0), q: nu, tex: ratTex(nu) };
  const right = `$${tex} = ${t}^{${ratTex(nu)}}$`;
  const wrongs = [];
  if (nu.n < 0) wrongs.push({ p: rat(0), q: mulR(rat(-1), nu), why: `${right}: число меньше 1 — показатель отрицательный.` });
  if (nu.d !== 1) wrongs.push({ p: rat(0), q: rat(nu.n), why: `${right}: корень — дробный показатель.` });
  const v = t ** toNum(nu);
  if (nu.d === 1 && nu.n >= 2 && v / t <= 50) wrongs.push({ p: rat(0), q: rat(v / t), why: `${right}: считаем, сколько раз перемножили число ${t}, а не делим на ${t}.` });
  wrongs.push({ p: rat(0), q: addR(nu, ONE), why: `Пересчитай степень: ${right}.` });
  if (nu.d === 1) wrongs.push({ p: rat(0), q: subR(nu, ONE), why: `Пересчитай степень: ${right}.` });
  return { tex, e, wrongs };
}

/** Шаг «одно основание»: op — знак между частями, T — запись основания. */
function baseStage(L, N, op, T, lead, R) {
  const show = (a, b) => `${T}^{${a.tex ?? expLin(a.p, a.q)}} ${op} ${T}^{${b.tex ?? expLin(b.p, b.q)}}`;
  // обе части совпали — тождество верно при любом x, «неверным» вариантом быть не может
  const same = (a, b) => toNum(a.p) === toNum(b.p) && toNum(a.q) === toNum(b.q);
  const wrongs = R.shuffle([
    ...L.wrongs.filter(w => !same(w, N.e)).map(w => ({ tex: show(w, N.e), sig: sigEq(w, N.e), why: w.why })),
    ...N.wrongs.filter(w => !same(L.e, w)).map(w => ({ tex: show(L.e, w), sig: sigEq(L.e, w), why: w.why })),
  ]);
  const ok = { tex: show(L.e, N.e), sig: sigEq(L.e, N.e) };
  return choiceStage('base', ok, wrongs, R, {
    lead: `${lead}\\ \\Rightarrow`, fact: ok.tex, factLabel: 'Одно основание',
    ariaLabel: 'Запись степенями одного числа', empty: 'Выбери верную запись.',
  });
}
const rootStage = (label, x) => ({
  key: 'roots', kind: 'roots', label, varTex: 'x', roots: [{ v: toNum(x), tex: numTex(x) }], fact: `x = ${numTex(x)}`, factLabel: 'Корень',
  missHint: 'У линейного уравнения один корень.',
});

// ─── Шаблоны ─────────────────────────────────────────────────────────────────
const lin = (R, lim = 6) => [R.pick([1, 1, 2, 3, -1, -2]), R.ri(-lim, lim)];
const NU = { 2: 6, 3: 4, 5: 3, 6: 2, 7: 2, 10: 3 };

function equation(L, N, t, R) {
  const x = rootOf(L.e, N.e);
  if (!okRoot(x)) return null;
  const tex = `${L.tex} = ${N.tex}`;
  const base = baseStage(L, N, '=', String(t), tex, R);
  return base && { tex, xs: [x], stages: [base, rootStage(`${L.e.tex} = ${N.e.tex}`, x)] };
}
/** a^{px + q} = число. */
function tNumber(R, { frac = false } = {}) {
  const t = frac ? R.pick([2, 3, 5, 10, 2, 3]) : R.pick([2, 3, 5, 6, 7, 10, 2, 3]);
  const [p, q] = lin(R);
  const nu = R.ri(frac ? -2 : -3, NU[t]);
  if (!nu || t ** Math.abs(nu) > 1000) return null;
  const L = powerSide(R, t, rat(frac ? -1 : 1), p, q, frac ? ['frac', 'dec'] : ['int']);
  const N = numberSide(R, t, rat(nu), ['int', 'frac', 'dec']);
  return L && N && equation(L, N, t, R);
}
/** b₁^{…} = b₂^{…}: 4^{x + 1} = 8^{x − 2}. */
const BETAS = { 2: [1, 2, 3, -1, -2], 3: [1, 2, 3, -1], 5: [1, 2, -1] };
function twoSides(R) {
  const t = R.pick([2, 2, 3, 5]);
  const [b1, b2] = R.shuffle(BETAS[t]);
  const [p1, q1] = lin(R, 5), [p2, q2] = lin(R, 5);
  if (b1 * p1 === b2 * p2) return null;
  const L = powerSide(R, t, rat(b1), p1, q1, ['int', 'frac', 'dec']);
  const N = powerSide(R, t, rat(b2), p2, q2, ['int', 'frac', 'dec']);
  return L && N && { t, L, N };
}
function tTwo(R) { const s = twoSides(R); return s && equation(s.L, s.N, s.t, R); }
/** Корни и десятичные: (√3)^{x} = 27, 25^{x} = √5. */
function tRoot(R) {
  const t = R.pick([2, 3, 5, 2, 7]);
  const half = R.chance(0.5);
  const beta = half ? rat(1, 2) : R.pick([rat(1), rat(2), rat(-1), rat(-2)]);
  const nu = half ? rat(R.pick([-2, -1, 1, 2, 3])) : rat(R.pick([-3, -1, 1, 3]), 2);
  const [p, q] = [R.pick([1, 2, 1, -1]), R.ri(-4, 4)];
  const L = powerSide(R, t, beta, p, q, ['int', 'frac', 'dec', 'root']);
  const N = numberSide(R, t, nu, ['int', 'frac', 'dec', 'root', 'mixed', 'recipRoot']);
  return L && N && equation(L, N, t, R);
}
/** a^{x + m} ± a^{x + k} = число: вынести a^{x + k}. */
function tFactor(R) {
  const a = R.pick([2, 3, 5, 2, 3]);
  const k = R.pick([0, 0, -1, 1]), d = R.ri(1, a === 2 ? 4 : 2), m = k + d;
  const plus = R.chance(0.5), sgn = plus ? '+' : '-';
  const S = a ** d + (plus ? 1 : -1), n = R.ri(0, a === 2 ? 5 : 3);
  const N = S * a ** n;
  if (S < 2 || N > 2000) return null;
  const pw = (j) => `${a}^{${linTex(1, j)}}`;
  const first = R.chance(0.7) || !plus;
  const tex = first ? `${pw(m)} ${sgn} ${pw(k)} = ${N}` : `${pw(k)} ${sgn} ${pw(m)} = ${N}`;
  const ad = d === 1 ? String(a) : `${a}^{${d}}`;
  const show = (inside) => `${pw(k)}\\left(${inside}\\right) = ${N}`;
  const sig = (c) => (c > 0 ? (Math.log(N / c) / Math.log(a)).toFixed(6) : 'нет');
  const factor = choiceStage('factor', { tex: show(`${ad} ${sgn} 1`), sig: sig(S) }, [
    { tex: show(`${d} ${sgn} 1`), sig: sig(d + (plus ? 1 : -1)), why: `$${pw(m)} = ${pw(k)}\\cdot ${ad}$: при сложении показателей степени **умножаются**, в скобке — $${ad}$, а не ${d}.` },
    { tex: `${pw(k)}\\cdot ${ad} = ${N}`, sig: sig(a ** d), why: `Степень $${pw(k)}$ вынесли целиком — на её месте остаётся 1: $${ad} ${sgn} 1$.` },
    { tex: `${a}^{${plus ? linTex(2, m + k) : d}} = ${N}`, sig: 'сложили показатели', why: 'Складывать и вычитать показатели можно только при умножении и делении степеней. Здесь сумма — выноси за скобку.' },
  ], R, { lead: `${tex}\\ \\Rightarrow`, fact: show(`${ad} ${sgn} 1`), factLabel: 'За скобку', ariaLabel: 'Вынесение за скобку', empty: 'Выбери верное разложение.' });
  const L = { e: { p: ONE, q: rat(k), tex: linTex(1, k) }, wrongs: [] };
  const num = { e: { p: rat(0), q: rat(n), tex: String(n) }, wrongs: [
    { p: rat(0), q: rat(n + 1), why: `Раздели ${N} на ${S}: получится $${a ** n} = ${a}^{${n}}$.` },
    { p: rat(0), q: rat(n + 2), why: `Раздели ${N} на ${S}: получится $${a ** n} = ${a}^{${n}}$.` },
    n > 0 && { p: rat(0), q: rat(n - 1), why: `Раздели ${N} на ${S}: получится $${a ** n} = ${a}^{${n}}$.` },
  ].filter(Boolean) };
  const base = baseStage(L, num, '=', String(a), `${pw(k)}\\cdot ${S} = ${N}`, R);
  if (!factor || !base) return null;
  const x = rat(n - k);
  return { tex, xs: [x], stages: [factor, base, rootStage(`${linTex(1, k)} = ${n}`, x)] };
}

// ─── Неравенства ─────────────────────────────────────────────────────────────
const OPS = ['>', '<', '\\ge', '\\le'];
const KEEP = '\\text{знак сохраняется}', CHANGE = '\\text{знак меняется}';

/** down — общее основание 1/t (знак меняется). L, N — показатели по основанию t. */
function inequality(L, N, t, down, R) {
  const k = down ? rat(-1) : ONE;
  const turn = (S) => {
    const tr = (e) => ({ p: mulR(k, e.p), q: mulR(k, e.q) });
    const e = { ...tr(S.e), tex: null };
    return { e: { ...e, tex: down ? (S.own ?? expLin(e.p, e.q)) : S.e.tex }, wrongs: S.wrongs.map(w => ({ ...tr(w), why: w.why })) };
  };
  const A = turn(L), B = turn(N);
  const P = subR(A.e.p, B.e.p), Q = subR(A.e.q, B.e.q);
  if (!P.n || P.d !== 1 || Q.d !== 1) return null;
  const x = rootOf(A.e, B.e);
  if (!okRoot(x)) return null;
  const op = R.pick(OPS), T = down ? `\\left(\\frac{1}{${t}}\\right)` : String(t);
  const tex = `${L.tex} ${op} ${N.tex}`;
  const op2 = down ? FLIP[op] : op;
  const set = linSolve(P.n, Q.n, op2, rat(0)), flip = linSolve(P.n, Q.n, FLIP[op2], rat(0));
  const base = baseStage(A, B, op, T, tex, R);
  const cmp = down ? `\\frac{1}{${t}} < 1` : `${t} > 1`;
  const expIneq = `${A.e.tex} ${op2} ${B.e.tex}`;
  const sign = choiceStage('sign', { tex: down ? CHANGE : KEEP }, [{
    tex: down ? KEEP : CHANGE,
    why: down
      ? `Основание $${cmp}$: показательная функция убывает — при переходе к показателям знак **меняется**.`
      : `Основание $${cmp}$: показательная функция возрастает — знак **сохраняется**.`,
  }], R, {
    lead: `\\text{Основание: } ${down ? `\\frac{1}{${t}}` : t}`, fact: `${cmp} \\Rightarrow ${expIneq}`, factLabel: 'Показатели',
    ariaLabel: 'Знак неравенства', empty: 'Выбери: сохраняется знак или меняется.',
  }, 1);
  const neg = linSolve(P.n, -Q.n, op2, rat(0));
  const answer = (max) => choiceStage('answer', { tex: setTex(set) }, [
    { tex: setTex(flip), why: P.n < 0
      ? `Реши $${expIneq}$: при делении на отрицательное число знак меняется ещё раз.`
      : `Реши $${expIneq}$ внимательно: знак здесь уже верный, разворачивать его не нужно.` },
    { tex: setTex(toggleEnds(set)), why: 'Проверь границу: квадратная скобка — только у нестрогого знака.' },
    Q.n !== 0 && { tex: setTex(neg), why: `Проверь знаки при переносе: граница — корень уравнения $${A.e.tex} = ${B.e.tex}$, это $${numTex(x)}$.` },
  ], R, { fact: setTex(set), factLabel: 'Ответ', ariaLabel: 'Варианты ответа', empty: 'Выбери ответ.' }, max);
  return base && { tex, set, stages: [base, sign], answer };
}
function tIneqUp(R) {
  const t = R.pick([2, 3, 5, 10, 7]), [p, q] = lin(R), nu = R.ri(-2, NU[t]);
  if (!nu) return null;
  const L = powerSide(R, t, ONE, p, q, ['int']), N = numberSide(R, t, rat(nu), ['int', 'frac', 'dec']);
  return L && N && inequality(L, N, t, false, R);
}
function tIneqDown(R) {
  const t = R.pick([2, 3, 5, 2, 10]), [p, q] = lin(R), nu = R.ri(-3, Math.min(3, NU[t]));
  if (!nu) return null;
  const L = powerSide(R, t, rat(-1), p, q, ['frac', 'dec']), N = numberSide(R, t, rat(nu), ['int', 'frac', 'dec']);
  if (!L || !N) return null;
  // Слева основание уже 1/t: показатель не меняется, ошибиться можно только в правой части.
  return inequality({ ...L, own: linTex(p, q), wrongs: [] }, N, t, true, R);
}
function tIneqTwo(R) { const s = twoSides(R); return s && inequality(s.L, s.N, s.t, false, R); }

const TEMPLATES = {
  number: (R) => tNumber(R), frac: (R) => tNumber(R, { frac: true }), two: tTwo, root: tRoot, factor: tFactor,
  ineqUp: tIneqUp, ineqDown: tIneqDown, ineqTwo: tIneqTwo,
};
const EQ = ['base', 'roots'], INEQ = ['base', 'sign', 'answer'];
export const TEMPLATE_STEPS = { number: EQ, frac: EQ, two: EQ, root: EQ, factor: ['factor', ...EQ], ineqUp: INEQ, ineqDown: INEQ, ineqTwo: INEQ };
const ALL = Object.keys(TEMPLATES);

// ─── Уровни ──────────────────────────────────────────────────────────────────
export const LEVELS = [
  { name: 'Степень равна числу', about: '3ˣ⁻² = 27 и 5ˣ = 1/25: число справа — тоже степень.', kinds: ['number'] },
  { name: 'Основание — дробь', about: '(1/3)ˣ⁺² = 9: дробь — это степень с минусом.', kinds: ['frac'] },
  { name: 'Разные основания', about: '4ˣ⁺¹ = 8ˣ⁻²: 4 и 8 — степени двойки, показатели перемножаются.', kinds: ['two'] },
  { name: 'Корни', about: '25ˣ = √5 и (√3)ˣ = 27: корень — дробный показатель.', kinds: ['root'] },
  { name: 'Вынести за скобку', about: '2ˣ⁺³ − 2ˣ = 56: общая степень — за скобку.', kinds: ['factor'] },
  { name: 'Неравенства: основание больше 1', about: '2ˣ⁻¹ < 8: знак сохраняется.', kinds: ['ineqUp'] },
  { name: 'Неравенства: основание меньше 1', about: '(1/3)²ˣ⁻¹ ≥ 9: знак меняется.', kinds: ['ineqDown'] },
  { name: 'Неравенства: разные основания', about: '4ˣ > 8ˣ⁻¹: сначала одно основание, потом знак.', kinds: ['ineqTwo'] },
  { name: 'Всё вместе', about: 'Уравнения и неравенства вперемешку — шаг за шагом.', kinds: ALL, mix: true },
  { name: 'Как на экзамене', about: 'Сразу ответ: корень или промежуток.', kinds: ALL, mix: true, exam: true },
];
export const LEVEL_COUNT = LEVELS.length;
export const ladder = () => stageLadder(STEP_KEYS, LEVELS, L => (L.exam ? ['answer'] : L.kinds.flatMap(k => TEMPLATE_STEPS[k])));

export const generateTask = generatorOf((level, R, taskNo) => {
  const L = LEVELS[level - 1];
  const kind = L.mix ? R.pick(L.kinds) : L.kinds[taskNo % L.kinds.length];
  const t = TEMPLATES[kind](R);
  if (!t) return null;
  const answerTex = t.xs ? `x = ${numTex(t.xs[0])}` : setTex(t.set);
  let stages;
  if (t.xs) {
    stages = L.exam
      ? [{ ...rootStage('\\text{Корень уравнения:}', t.xs[0]), key: 'answer', factLabel: 'Ответ', extraHint: (r) => `$x = ${r.tex}$ не подходит: подставь в уравнение и проверь.` }]
      : t.stages;
  } else {
    const ans = t.answer(L.exam ? 3 : 2);
    stages = L.exam ? [ans] : [...t.stages, ans];
  }
  if (stages.some(s => !s)) return null;
  return {
    kind, tex: t.tex, key: t.tex, question: t.xs ? 'Решите уравнение.' : 'Решите неравенство.',
    xs: t.xs?.map(x => ({ v: toNum(x), tex: numTex(x) })) || null, set: t.set || null, answerTex,
    stages, steps: stages.map(s => s.key), finishText: `**Ответ:** $${answerTex}$`,
  };
});
