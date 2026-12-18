/**
 * Тренажёр «Исследование функции» (ЕГЭ профиль №12, лаборатория v3.9.576):
 * уровни и задания.
 *
 * Задание — функция, её производная, нули производной, знаки производной на
 * промежутках, точки экстремума и (для заданий на отрезке) точка, где
 * достигается наибольшее или наименьшее значение, и само значение.
 *
 * Функцию и производную даёт ядро `utils/derivativeCalc.js` (дерево,
 * дифференцирование, упрощение, печать); производная сверяется численно с
 * напечатанной функцией (`verifyDerivative`). Типы заданий («семейства»)
 * только подбирают числа и знают, где нули производной; всё остальное —
 * знаки, экстремумы, ответ — считается в `analyze` по самой производной и
 * перепроверяется плотной выборкой: задание, которое модель не подтвердила,
 * отбраковывается. Сторож — `__tests__/labExtremumTrainer.test.js`.
 */
import {
  N, X, add, mul, pow, neg, exp, ln, sin, cos, poly,
  derivative, simplify, tex, texAsIs, evalAt, verifyDerivative, sameFunction,
} from '../derivativeCalc';
import { rat } from '../linearExpr';

export const TASKS_PER_LEVEL = 5;

/** Все шаги решения в порядке выполнения. */
export const STEP_KEYS = ['deriv', 'zeros', 'signs', 'extrema', 'pick', 'value'];

export const STEP_NAMES = {
  deriv: 'Производная', zeros: 'Нули', signs: 'Знаки',
  extrema: 'Экстремумы', pick: 'Точка', value: 'Значение',
};

export const LADDER_LABELS = {
  deriv: 'Найди производную',
  zeros: 'Найди нули производной',
  signs: 'Поставь знаки производной',
  extrema: 'Отметь максимумы и минимумы',
  pick: 'Выбери точку на отрезке',
  value: 'Вычисли значение функции',
};

const ALL = ['cubic', 'recipFrac', 'sqrt', 'expLin', 'expQuad', 'log', 'mono', 'trig'];

/**
 * families — типы функций уровня; kinds — 'point' (точка максимума/минимума)
 * и/или 'segment' (наибольшее/наименьшее на отрезке); autoDeriv / autoZeros —
 * производная и её нули даны.
 */
export const LEVELS = [
  { name: 'Знаки производной', about: 'Производная и её нули даны. Расставь знаки f′ и найди точки максимума и минимума.', families: ['cubic'], kinds: ['point'], autoDeriv: true, autoZeros: true },
  { name: 'Нули производной', about: 'Нули производной находишь сам: реши уравнение f′(x) = 0.', families: ['cubic', 'recip'], kinds: ['point'], autoDeriv: true },
  { name: 'Производная', about: 'Теперь и производную: выбери верную из нескольких. Многочлены, x + a/x, x√x.', families: ['cubic', 'recip', 'sqrt'], kinds: ['point'] },
  { name: 'Наибольшее на отрезке', about: 'Отрезок: найди точку, где функция принимает наибольшее или наименьшее значение, и вычисли его.', families: ['cubic', 'sqrt'], kinds: ['segment'] },
  { name: 'Экспонента', about: 'Многочлен, умноженный на eˣ: степень e всегда положительна, знак даёт многочлен.', families: ['expLin', 'expQuad'], kinds: ['point', 'segment'] },
  { name: 'Логарифм', about: 'ln(x + a): сначала область определения. Значение в точке — через ln 1 = 0.', families: ['log'], kinds: ['point', 'segment'] },
  { name: 'Дроби и корни', about: 'x + a/x, (x² + a)/x и x√x — на отрезке и без него.', families: ['recip', 'recipFrac', 'sqrt'], kinds: ['segment', 'point'] },
  { name: 'Монотонные функции', about: 'Производная не обращается в ноль: функция монотонна, ответ — на конце отрезка.', families: ['mono', 'trig'], kinds: ['segment'] },
  { name: 'Всё вместе', about: 'Задания всех типов, как в варианте ЕГЭ.', families: ALL, kinds: ['point', 'segment'] },
];

export const LEVEL_COUNT = LEVELS.length;

/** Шаги, которые ученик делает сам на уровне (1…9) в задании вида kind. */
export function stepsFor(level, kind) {
  const L = LEVELS[level - 1];
  return [
    ...(L.autoDeriv ? [] : ['deriv']),
    ...(L.autoZeros ? [] : ['zeros']),
    'signs',
    ...(kind === 'point' ? ['extrema'] : ['pick', 'value']),
  ];
}

/** Лесенка для экрана уровней. */
export function ladder() {
  return STEP_KEYS.map(key => {
    const cells = LEVELS.map(L => {
      if (key === 'deriv') return L.autoDeriv ? 'auto' : 'self';
      if (key === 'zeros') return L.autoZeros ? 'auto' : 'self';
      if (key === 'signs') return 'self';
      if (key === 'extrema') return L.kinds.includes('point') ? 'self' : 'none';
      return L.kinds.includes('segment') ? 'self' : 'none';
    });
    return { key, from: cells.indexOf('self') + 1, cells };
  });
}

// ─── Числа ───────────────────────────────────────────────────────────────────
const EPS = 1e-9;
const near = (a, b) => Math.abs(a - b) < 1e-7 * Math.max(1, Math.abs(a), Math.abs(b));

/** Число для бланка: целое или конечная десятичная (до сотых). */
export const isNice = (v) => Number.isFinite(v) && Math.abs(v) <= 9999 && Math.abs(v * 100 - Math.round(v * 100)) < 1e-6;

/** Число как в бланке: «−4,5». */
export function numRaw(v) {
  const r = Math.round(v * 100) / 100;
  return (Object.is(r, -0) ? 0 : r).toString().replace('.', ',');
}
export const numTex = (v) => numRaw(v).replace(',', '{,}');

/** Значение производной словами: целое — как есть, иначе ≈ до сотых. */
export function approxTex(v) {
  if (isNice(v)) return `= ${numTex(v)}`;
  return `\\approx ${numTex(Math.round(v * 100) / 100)}`;
}

function tools(rnd) {
  const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
  const chance = (p) => rnd() < p;
  return { ri, pick, chance, rnd };
}

/** x − c как дерево (x при c = 0). */
const xMinus = (c) => (c === 0 ? X : add(X, N(-c)));
/** c − x */
const cMinusX = (c) => (c === 0 ? neg(X) : c < 0 ? add(neg(X), N(c)) : add(N(c), neg(X)));
const plusC = (f, c) => (c === 0 ? f : add(f, N(c)));

// ─── Семейства ───────────────────────────────────────────────────────────────
// build(R, { d, kind }) → spec | null:
//   f — функция; zeros — нули f′ в области определения; lo / loClosed —
//   левая граница области (ln, √); breaks — точки вне области внутри прямой;
//   seg — { a, b, aTex?, bTex? } для заданий на отрезке; ask — 'max' | 'min';
//   wrong — [{ tree, why }] — производные с типичной ошибкой;
//   zerosHint / valueHint — подсказки к шагам.

/** Производные-ошибки для многочлена по коэффициентам (от младшего). */
function polyMistakes(c) {
  const out = [];
  out.push({ tree: poly(c.slice(1)), why: 'Показатель степени переходит в коэффициент: $(x^3)\' = 3x^2$, $(x^2)\' = 2x$ — множитель $3$ и $2$ потерян.' });
  if (c[0]) out.push({ tree: plusC(simplify(derivative(poly(c))), c[0]), why: 'Производная числа равна нулю: свободный член при дифференцировании исчезает.' });
  out.push({ mode: { powKeep: true }, why: 'При дифференцировании степень уменьшается на единицу: $(x^3)\' = 3x^2$, а не $3x^3$.' });
  return out;
}

const SEGMENT_HINT_POLY = 'Подставь число в многочлен и аккуратно посчитай.';

const FAMILIES = {
  /** Кубический многочлен: f′ = 3a(x − m)(x − n). */
  cubic: {
    kinds: ['point', 'segment'],
    build(R, { d, kind }) {
      const a = d < 0.35 ? 1 : R.pick([1, 1, 2, -1, -2]);
      const r = 3 + Math.round(4 * d);
      const m = R.ri(-r, r - 1), n = R.ri(m + 1, r);
      if ((a * (m + n)) % 2) return null;
      const c0 = R.ri(-10, 20);
      const c = [c0, 3 * a * m * n, (-3 * a * (m + n)) / 2, a];
      const spec = {
        f: poly(c), zeros: [m, n], wrong: polyMistakes(c),
        zerosHint: '$f\'(x)$ — квадратный трёхчлен: вынеси общий множитель и реши уравнение через дискриминант или теорему Виета.',
        valueHint: SEGMENT_HINT_POLY,
        ask: R.pick(['max', 'min']),
      };
      if (kind === 'segment') {
        const t = R.pick([m, n]);
        spec.seg = { a: t - R.ri(1, 3), b: t + R.ri(1, 3) };
      }
      return spec;
    },
  },

  /** Монотонный многочлен: f′ = 3a(x² + 2px + q), q > p² — нулей нет. */
  mono: {
    kinds: ['segment'],
    build(R) {
      const a = R.pick([1, 1, 2, -1]);
      const p = R.ri(-2, 2), q = p * p + R.ri(1, 4);
      const c = [R.ri(-8, 15), 3 * a * q, 3 * a * p, a];
      const lo = R.ri(-4, 2);
      return {
        f: poly(c), zeros: [], wrong: polyMistakes(c),
        zerosHint: `$f'(x)$ — квадратный трёхчлен с отрицательным дискриминантом: $D < 0$, корней нет. Нажми «Нулей нет».`,
        valueHint: SEGMENT_HINT_POLY,
        ask: R.pick(['max', 'min']),
        seg: { a: lo, b: lo + R.ri(2, 4) },
      };
    },
  },

  /** x + k²/x: нули ±k, x = 0 — вне области определения. */
  recip: {
    kinds: ['point', 'segment'],
    build(R, { d, kind }) {
      const k = R.ri(1, 3 + Math.round(4 * d));
      const s = d < 0.4 ? 1 : R.pick([1, -1]);
      const C = kind === 'segment' ? R.ri(-5, 10) : 0;
      const f = plusC(s > 0 ? add(X, mul(N(k * k), pow(X, -1))) : add(neg(X), mul(N(-k * k), pow(X, -1))), C);
      const spec = {
        f, zeros: [-k, k], breaks: [0], ask: R.pick(['max', 'min']),
        wrong: [
          { mode: { powKeep: true }, why: `$\\frac{${k * k}}{x} = ${k * k}x^{-1}$, поэтому $\\left(\\frac{${k * k}}{x}\\right)' = -\\frac{${k * k}}{x^2}$: степень уменьшается на единицу.` },
          { tree: s > 0 ? add(N(1), mul(N(k * k), pow(X, -2))) : add(N(-1), mul(N(-k * k), pow(X, -2))), why: `$\\left(\\frac{1}{x}\\right)' = -\\frac{1}{x^2}$ — со знаком минус.` },
          { tree: mul(N(-s * k * k), pow(X, -2)), why: 'Производная $x$ равна $1$, а не нулю: слагаемое $x$ даёт в производной $1$.' },
        ],
        zerosHint: `$1 - \\frac{${k * k}}{x^2} = 0$ ⇔ $x^2 = ${k * k}$ — корней два: $x = \\pm ${k}$.`,
        valueHint: `Подставь число: $\\frac{${k * k}}{x}$ — деление нацело.`,
      };
      if (kind === 'segment') {
        // Отрезок по одну сторону от нуля; спрашиваем то, что достигается
        // в точке экстремума (на концах значения дробные).
        const side = R.pick([1, -1]);
        const lo = R.ri(1, Math.max(1, k - 1)), hi = R.ri(k + 1, k + 6);
        if (lo >= k) return null;
        spec.seg = side > 0 ? { a: lo, b: hi } : { a: -hi, b: -lo };
        spec.ask = side * s > 0 ? 'min' : 'max';
      }
      return spec;
    },
  },

  /** (x² + k²)/x — та же функция дробью; производная — по правилу частного. */
  recipFrac: {
    kinds: ['point', 'segment'],
    build(R, { d, kind }) {
      const k = R.ri(2, 4 + Math.round(4 * d));
      const f = mul(add(pow(X, 2), N(k * k)), pow(X, -1));
      const spec = {
        f, zeros: [-k, k], breaks: [0], ask: R.pick(['max', 'min']),
        wrong: [
          { mode: { quotSwap: true }, why: 'Правило частного: $\\left(\\frac{u}{v}\\right)\' = \\frac{u\'v - uv\'}{v^2}$ — сначала $u\'v$, потом $uv\'$.' },
          { mode: { quotPlus: true }, why: 'В числителе правила частного — разность: $u\'v - uv\'$, а не сумма.' },
          { mode: { quotNoSquare: true }, why: 'В знаменателе правила частного — квадрат: $v^2$.' },
        ],
        zerosHint: `Дробь равна нулю, когда числитель равен нулю, а знаменатель — нет: $x^2 - ${k * k} = 0$.`,
        valueHint: `Подставь число в дробь $\\frac{x^2 + ${k * k}}{x}$.`,
      };
      if (kind === 'segment') {
        const side = R.pick([1, -1]);
        const lo = R.ri(1, k - 1), hi = R.ri(k + 1, k + 8);
        spec.seg = side > 0 ? { a: lo, b: hi } : { a: -hi, b: -lo };
        spec.ask = side > 0 ? 'min' : 'max';
      }
      return spec;
    },
  },

  /** 2x√x − 3mx + c: f′ = 3√x − 3m, нуль m², область x ⩾ 0. */
  sqrt: {
    kinds: ['point', 'segment'],
    build(R, { d, kind }) {
      const m = R.ri(1, 2 + Math.round(2 * d));
      const s = d < 0.4 ? 1 : R.pick([1, -1]);
      const C = R.ri(-5, 12);
      const core = add(mul(N(2), pow(X, rat(3, 2))), mul(N(-3 * m), X));
      const f = plusC(s > 0 ? core : add(mul(N(3 * m), X), mul(N(-2), pow(X, rat(3, 2)))), C);
      const spec = {
        f, zeros: [m * m], lo: 0, loClosed: true, ask: R.pick(['max', 'min']),
        wrong: [
          { mode: { powKeep: true }, why: '$x\\sqrt{x} = x^{3/2}$, и степень при дифференцировании уменьшается на единицу: $(x^{3/2})\' = \\frac32 x^{1/2} = \\frac32\\sqrt{x}$.' },
          { tree: add(mul(N(2 * s), pow(X, rat(1, 2))), N(-3 * m * s)), why: '$(x^{3/2})\' = \\frac32 x^{1/2}$ — показатель $\\frac32$ переходит в множитель.' },
          { tree: add(mul(N(3 * s), pow(X, rat(-1, 2))), N(-3 * m * s)), why: '$x\\sqrt{x} = x^{3/2}$, после дифференцирования остаётся $x^{1/2} = \\sqrt{x}$, а не $\\frac{1}{\\sqrt{x}}$.' },
        ],
        zerosHint: `$3\\sqrt{x} = ${3 * m}$ ⇔ $\\sqrt{x} = ${m}$ ⇔ $x = ${m * m}$.`,
        valueHint: `При $x = t^2$: $\\sqrt{x} = t$ и $x\\sqrt{x} = t^3$.`,
      };
      if (kind === 'segment') {
        const t1 = R.ri(0, m - 1), t2 = R.ri(m + 1, m + 2);
        spec.seg = { a: t1 * t1, b: t2 * t2 };
      }
      return spec;
    },
  },

  /** (x − p)·e^{x − x₀} и родственные: нуль x₀, e⁰ = 1 в ответе. */
  expLin: {
    kinds: ['point', 'segment'],
    build(R, { kind }) {
      const v = R.pick(['A', 'B', 'C']);
      const x0 = R.ri(-8, 9), C = R.chance(0.5) ? 0 : R.ri(-5, 9);
      let f, ask;
      if (v === 'A') { f = mul(xMinus(x0 + 1), exp(xMinus(x0))); ask = 'min'; }
      else if (v === 'B') { f = mul(cMinusX(x0 + 1), exp(xMinus(x0))); ask = 'max'; }
      else { f = mul(xMinus(x0 - 1), exp(cMinusX(x0))); ask = 'max'; }
      f = plusC(f, C);
      const spec = {
        f, zeros: [x0], ask,
        wrong: [
          { mode: { naiveProduct: true }, why: 'Производная произведения: $(uv)\' = u\'v + uv\'$, а не $u\'v\'$.' },
          { mode: { noChain: true }, why: 'Сложная функция: $\\left(e^{kx+b}\\right)\' = k\\,e^{kx+b}$ — множитель $k$ (здесь $\\pm 1$) не теряй.' },
          { mode: { expPow: true }, why: '$(e^u)\' = e^u \\cdot u\'$: показательная функция дифференцируется не как степень.' },
          { tree: mul(v === 'A' ? cMinusX(x0 + 2) : v === 'B' ? xMinus(x0 + 2) : xMinus(x0 - 2), exp(v === 'C' ? cMinusX(x0) : xMinus(x0))), why: 'В правиле произведения слагаемые складываются: $(uv)\' = u\'v + uv\'$. Проверь знаки.' },
        ],
        zerosHint: 'Степень $e$ всегда положительна, поэтому ноль производной даёт только множитель-многочлен.',
        valueHint: '$e^{0} = 1$.',
      };
      if (kind === 'segment') spec.seg = { a: x0 - R.ri(1, 3), b: x0 + R.ri(1, 3) };
      return spec;
    },
  },

  /** (x² + px + q)·e^{x − m}: f′ = (x − r₁)(x − r₂)e^{x − m}, m — один из корней. */
  expQuad: {
    kinds: ['point', 'segment'],
    build(R, { kind }) {
      const r1 = R.ri(-6, 5), r2 = r1 + R.ri(2, 5);
      const p = -(r1 + r2) - 2, q = r1 * r2 - p;
      const m = R.pick([r1, r2]);
      const C = R.chance(0.6) ? 0 : R.ri(-5, 9);
      const f = plusC(mul(poly([q, p, 1]), exp(xMinus(m))), C);
      const spec = {
        f, zeros: [r1, r2], ask: kind === 'segment' ? (m === r1 ? 'max' : 'min') : R.pick(['max', 'min']),
        wrong: [
          { mode: { naiveProduct: true }, why: 'Производная произведения: $(uv)\' = u\'v + uv\'$, а не $u\'v\'$.' },
          { mode: { expPow: true }, why: '$(e^u)\' = e^u \\cdot u\'$: показательная функция дифференцируется не как степень.' },
          { tree: mul(poly([p - q, 2 - p, -1]), exp(xMinus(m))), why: 'В правиле произведения слагаемые складываются: $(uv)\' = u\'v + uv\'$, а не вычитаются.' },
        ],
        zerosHint: 'Степень $e$ всегда положительна: ноль производной — корни квадратного трёхчлена.',
        valueHint: '$e^{0} = 1$.',
      };
      if (kind === 'segment') {
        spec.seg = m === r1 ? { a: r1 - R.ri(1, 3), b: R.ri(r1 + 1, r2 - 1) } : { a: R.ri(r1 + 1, r2 - 1), b: r2 + R.ri(1, 3) };
      }
      return spec;
    },
  },

  /** k·ln(x + a) − kx + c (или наоборот): нуль 1 − a, ln 1 = 0 в ответе. */
  log: {
    kinds: ['point', 'segment'],
    build(R, { kind }) {
      const a = R.ri(-4, 9), k = R.ri(1, 6), x0 = 1 - a;
      const C = R.ri(-5, 15);
      const lnPart = mul(N(k), ln(a === 0 ? X : add(X, N(a))));
      const max = R.chance(0.5);
      const f = plusC(max ? add(lnPart, mul(N(-k), X)) : add(mul(N(k), X), neg(lnPart)), C);
      const sg = max ? 1 : -1;
      const inner = a === 0 ? X : add(X, N(a));
      const sh = a === 0 ? 'x' : `x ${a < 0 ? '-' : '+'} ${Math.abs(a)}`;
      const spec = {
        f, zeros: [x0], lo: -a, loClosed: false, ask: max ? 'max' : 'min',
        wrong: [
          { tree: add(mul(N(sg * k), pow(X, -1)), N(-sg * k)), why: `$\\left(\\ln(${sh})\\right)' = \\frac{1}{${sh}}$ — в знаменателе вся скобка.` },
          { tree: add(mul(N(-sg * k), pow(inner, -2)), N(-sg * k)), why: '$(\\ln x)\' = \\frac{1}{x}$ — без минуса и без квадрата.' },
          { tree: add(mul(N(sg * k), pow(inner, -1)), mul(N(-sg * k), X)), why: `Производная $${k === 1 ? '' : k}x$ — число $${k}$, а не $${k === 1 ? '' : k}x$.` },
        ],
        zerosHint: `Производная равна нулю, когда $\\frac{${k}}{${sh}} = ${k}$, то есть $${sh} = 1$. Точка должна лежать в области определения: $${sh} > 0$.`,
        valueHint: '$\\ln 1 = 0$.',
      };
      if (kind === 'segment') spec.seg = { a: x0 - 0.5, b: x0 + R.ri(1, 4) };
      return spec;
    },
  },

  /** A·sin x − Bx + C (B > A) и похожие: f′ знакопостоянна, ответ при x = 0. */
  trig: {
    kinds: ['segment'],
    build(R) {
      const A = R.ri(2, 9), B = A + R.ri(1, 5), C = R.ri(-5, 20);
      const v = R.pick(['sinDec', 'sinInc', 'cosDec']);
      let f, value;
      if (v === 'sinDec') { f = add(mul(N(A), sin(X)), mul(N(-B), X)); value = C; }
      else if (v === 'sinInc') { f = add(mul(N(B), X), mul(N(-A), sin(X))); value = C; }
      else { f = add(mul(N(A), cos(X)), mul(N(-B), X)); value = A + C; }
      f = plusC(f, C);
      const dec = v !== 'sinInc';
      const left = R.chance(0.6);
      const ends = [[Math.PI / 2, '\\frac{\\pi}{2}'], [Math.PI, '\\pi'], [(3 * Math.PI) / 2, '\\frac{3\\pi}{2}'], [2 * Math.PI, '2\\pi']];
      const [len, lenTex] = R.pick(ends);
      // Ответ — при x = 0: на левом конце [0; t] у убывающей ищем наибольшее,
      // на правом конце [−t; 0] — наименьшее (у возрастающей — наоборот).
      const seg = left ? { a: -len, b: 0, aTex: `-${lenTex}`, bTex: '0' } : { a: 0, b: len, aTex: '0', bTex: lenTex };
      const ask = left === dec ? 'min' : 'max';
      const trigName = v === 'cosDec' ? '\\cos' : '\\sin';
      return {
        f, zeros: [], ask, seg, expectValue: value,
        wrong: [
          { mode: { cosSign: true }, why: '$(\\cos x)\' = -\\sin x$ — со знаком минус.' },
          { tree: add(mul(N(v === 'sinInc' ? A : -A), v === 'cosDec' ? sin(X) : cos(X)), N(v === 'sinInc' ? B : -B)), why: v === 'cosDec' ? '$(\\cos x)\' = -\\sin x$: проверь знак.' : '$(\\sin x)\' = \\cos x$ — без минуса.' },
          { tree: add(derivative(f), mul(N(v === 'sinInc' ? B : -B), X), N(v === 'sinInc' ? -B : B)), why: 'Производная $kx$ — число $k$: $x$ после дифференцирования исчезает.' },
          { tree: add(mul(N(v === 'sinInc' ? -A : A), v === 'cosDec' ? cos(X) : sin(X)), N(v === 'sinInc' ? B : -B)), why: `Функция $${trigName} x$ при дифференцировании меняется: $(\\sin x)' = \\cos x$, $(\\cos x)' = -\\sin x$.` },
        ],
        zerosHint: `$|${v === 'cosDec' ? '\\sin' : '\\cos'} x| \\le 1$, поэтому ${A}·${v === 'cosDec' ? 'sin' : 'cos'} x никогда не равно ${B}: нулей нет. Нажми «Нулей нет».`,
        valueHint: '$\\sin 0 = 0$, $\\cos 0 = 1$.',
      };
    },
  },
};

export const FAMILY_KEYS = Object.keys(FAMILIES);

// ─── Разбор задания ──────────────────────────────────────────────────────────
class Retry extends Error {}
const retry = () => { throw new Retry(); };

/** Точка внутри промежутка (lo; hi) для подстановки — по возможности целая. */
export function samplePoint(lo, hi) {
  if (lo == null && hi == null) return 0;
  if (lo == null) return Math.floor(hi - 0.5);
  if (hi == null) return Math.ceil(lo + 0.5);
  const i = Math.floor(lo) + 1;
  if (i < hi && i > lo) {
    // Ближе к середине — понятнее
    const mid = Math.round((lo + hi) / 2);
    return mid > lo && mid < hi ? mid : i;
  }
  return (lo + hi) / 2;
}

/** Знак производной на промежутке; null — меняется внутри (задание брак). */
function gapSign(df, lo, hi) {
  const L = lo == null ? (hi == null ? -40 : hi - 40) : lo;
  const H = hi == null ? (lo == null ? 40 : lo + 40) : hi;
  let sign = 0;
  for (let i = 1; i < 400; i++) {
    const x = L + ((H - L) * i) / 400;
    const v = evalAt(df, x);
    if (!Number.isFinite(v)) continue;
    if (Math.abs(v) < 1e-9) continue;
    const sg = v > 0 ? 1 : -1;
    if (!sign) sign = sg;
    else if (sg !== sign) return null;
  }
  return sign || null;
}

/** Кандидаты на ответ на отрезке: концы и нули производной внутри. */
const candidatesOf = (points, seg) => points.map((_, i) => i)
  .filter(i => points[i].end || (points[i].kind === 'crit' && points[i].v > seg.a.v && points[i].v < seg.b.v));

/** Обычное число отрезка/точки: { v, tex }. */
const pt = (v, texStr) => ({ v, tex: texStr ?? numTex(v) });

/**
 * Полный разбор: производная, точки прямой, знаки, экстремумы, ответ.
 * Бросает Retry, если задание не подтверждается моделью.
 */
export function analyze(spec, family) {
  const f = spec.f;
  const df = derivative(f);
  if (!verifyDerivative(f, df)) retry();
  const zeros = spec.zeros.slice().sort((a, b) => a - b);
  for (const z of zeros) {
    const v = evalAt(df, z);
    if (!Number.isFinite(v) || Math.abs(v) > 1e-7) retry();
  }
  const breaks = (spec.breaks || []).slice();
  const lo = spec.lo ?? null;

  // Точки, где может меняться знак: граница области, разрывы, нули.
  const signPts = [
    ...(lo != null ? [{ ...pt(lo), kind: 'bound', closed: !!spec.loClosed }] : []),
    ...breaks.map(v => ({ ...pt(v), kind: 'break' })),
    ...zeros.map(v => ({ ...pt(v), kind: 'crit' })),
  ].sort((a, b) => a.v - b.v);
  for (let i = 1; i < signPts.length; i++) if (near(signPts[i].v, signPts[i - 1].v)) retry();
  if (lo != null && signPts[0].kind !== 'bound') retry();

  // Отрезок
  let seg = null;
  if (spec.seg) {
    const { a, b } = spec.seg;
    if (!(a < b)) retry();
    if (lo != null && (spec.loClosed ? a < lo : a <= lo)) retry();
    if (breaks.some(v => v >= a && v <= b)) retry();
    if (zeros.some(z => near(z, a) || near(z, b))) retry();
    seg = { a: pt(a, spec.seg.aTex), b: pt(b, spec.seg.bTex) };
  }

  // Точки прямой: точки смены знака + концы отрезка (конец на границе
  // области — та же точка с пометкой end).
  const points = signPts.map(p => ({ ...p }));
  if (seg) {
    for (const [key, e] of [['a', seg.a], ['b', seg.b]]) {
      const same = points.find(p => near(p.v, e.v));
      if (same) { if (same.kind !== 'bound') retry(); same.end = key; same.tex = e.tex; }
      else points.push({ ...e, kind: 'end', end: key });
    }
  }
  points.sort((p, q) => p.v - q.v);
  const signIdx = points.map((p, i) => (p.kind === 'end' ? -1 : i)).filter(i => i >= 0);

  // Промежутки знакопостоянства: от границы области (или −∞) до +∞;
  // −1 и points.length — бесконечности.
  const bounds = lo != null ? [...signIdx, points.length] : [-1, ...signIdx, points.length];
  const gaps = [];
  for (let k = 0; k + 1 < bounds.length; k++) {
    const from = bounds[k], to = bounds[k + 1];
    const L = from >= 0 ? points[from].v : null;
    const H = to < points.length ? points[to].v : null;
    const sign = gapSign(df, L, H);
    if (!sign) retry();
    const t = samplePoint(L, H);
    const dv = evalAt(df, t);
    if (!Number.isFinite(dv)) retry();
    gaps.push({ from, to, sign, t, dv });
  }

  // Экстремумы: смена знака производной в нуле.
  const ext = points.map(() => null);
  for (let k = 0; k + 1 < gaps.length; k++) {
    const i = gaps[k].to;
    if (points[i].kind !== 'crit') continue;
    const l = gaps[k].sign, r = gaps[k + 1].sign;
    ext[i] = l > 0 && r < 0 ? 'max' : l < 0 && r > 0 ? 'min' : null;
  }

  const ask = spec.ask;
  let answer, answerIdx;
  if (!seg) {
    const idx = ext.map((e, i) => (e === ask ? i : -1)).filter(i => i >= 0);
    if (idx.length !== 1) retry();
    answerIdx = idx[0];
    answer = points[answerIdx].v;
  } else {
    // Кандидаты: концы и нули внутри отрезка
    const cand = candidatesOf(points, seg);
    const vals = cand.map(i => evalAt(f, points[i].v));
    if (!vals.every(Number.isFinite)) retry();
    const better = (x, y) => (ask === 'max' ? x > y : x < y);
    let best = 0;
    for (let k = 1; k < cand.length; k++) if (better(vals[k], vals[best])) best = k;
    for (let k = 0; k < cand.length; k++) if (k !== best && Math.abs(vals[k] - vals[best]) < 1e-6) retry();
    // Плотная проверка: на отрезке нет значения «лучше» найденного
    const A = seg.a.v, B = seg.b.v;
    for (let i = 0; i <= 2000; i++) {
      const y = evalAt(f, A + ((B - A) * i) / 2000);
      if (Number.isFinite(y) && better(y, vals[best]) && Math.abs(y - vals[best]) > 1e-6) retry();
    }
    answerIdx = cand[best];
    answer = vals[best];
    if (spec.expectValue != null && !near(answer, spec.expectValue)) retry();
    if (!isNice(answer)) retry();
  }

  return { df, points, gaps, ext, seg, answer, answerIdx, candidates: seg ? candidatesOf(points, seg) : [] };
}

/** Варианты производной: верная + до трёх ошибочных (не совпадающих с ней). */
function derivOptions(spec, df) {
  const opts = [{ tex: tex(df), ok: true, tree: df }];
  for (const w of spec.wrong) {
    let tree;
    try { tree = w.mode ? derivative(spec.f, w.mode) : simplify(w.tree); } catch { continue; }
    if (sameFunction(tree, df)) continue;
    if (opts.some(o => sameFunction(o.tree, tree) || o.tex === tex(tree))) continue;
    opts.push({ tex: tex(tree), ok: false, why: w.why, tree });
    if (opts.length === 4) break;
  }
  if (opts.length < 3) {
    const tree = simplify(neg(df));
    if (!opts.some(o => sameFunction(o.tree, tree))) opts.push({ tex: tex(tree), ok: false, why: 'Проверь знаки каждого слагаемого производной.', tree });
  }
  if (opts.length < 3) retry();
  return opts.map(({ tex: t, ok, why }) => ({ tex: t, ok, ...(why ? { why } : {}) }));
}

const ASK_WORD = { max: 'максимума', min: 'минимума' };
const ASK_VALUE = { max: 'наибольшее', min: 'наименьшее' };

/** Снимок задания для пошагового решения. */
export function buildTask(spec, family, kind) {
  const a = analyze(spec, family);
  const fTex = texAsIs(spec.f);
  const segTex = a.seg ? `\\left[${a.seg.a.tex};\\,${a.seg.b.tex}\\right]` : '';
  const question = a.seg
    ? `Найдите ${ASK_VALUE[spec.ask]} значение функции на отрезке $${segTex}$.`
    : `Найдите точку ${ASK_WORD[spec.ask]} функции.`;
  const qTex = a.seg ? `\\${spec.ask}\\limits_{${segTex}} y` : `x_{\\${spec.ask}}`;
  return {
    family, kind, ask: spec.ask,
    f: spec.f, fTex, dfTex: tex(a.df), df: a.df,
    tex: `y = ${fTex}\\quad\\left(${qTex}\\right)`,
    question, segTex,
    zeros: spec.zeros.slice().sort((x, y) => x - y).map(v => pt(v)),
    points: a.points, gaps: a.gaps, ext: a.ext, seg: a.seg, candidates: a.candidates,
    answer: pt(a.answer), answerIdx: a.answerIdx,
    options: derivOptions(spec, a.df),
    zerosHint: spec.zerosHint, valueHint: spec.valueHint,
    hasBound: spec.lo != null,
  };
}

/**
 * Задание уровня. d ∈ [0; 1] — сложность внутри уровня; avoid — ключи
 * недавних заданий (`task.key`), чтобы не повторяться подряд.
 */
export function generateTask(level, { d = 0.5, taskNo = 0, avoid = [], rnd = Math.random } = {}) {
  const L = LEVELS[level - 1];
  const R = tools(rnd);
  // Тип функции выбирается один раз (подбор чисел повторяется внутри него),
  // иначе типы с частым отказом почти не выпадали бы.
  const start = Math.floor(rnd() * L.families.length);
  for (let attempt = 0; attempt < 900; attempt++) {
    const family = L.families[(start + Math.floor(attempt / 300)) % L.families.length];
    const F = FAMILIES[family];
    const kinds = L.kinds.filter(k => F.kinds.includes(k));
    if (!kinds.length) continue;
    const kind = kinds[(taskNo + Math.floor(rnd() * 2)) % kinds.length];
    try {
      const spec = F.build(R, { d, kind });
      if (!spec) continue;
      if (kind === 'segment' && !spec.seg) continue;
      if (kind === 'point') delete spec.seg;
      const task = buildTask(spec, family, kind);
      task.key = `${family}:${task.tex}`;
      if (avoid.includes(task.key)) continue;
      return task;
    } catch (e) {
      if (!(e instanceof Retry)) throw e;
    }
  }
  throw new Error(`Не удалось составить задание уровня ${level}`);
}

export const FAMILIES_FOR_TEST = FAMILIES;
