/**
 * Тренажёр «Свойства логарифмов» (ЕГЭ база №16, профиль №7; лаборатория
 * 3.9.605): уровни и задания.
 *
 * Задание — выражение и цепочка преобразований. На каждом шаге ученик
 * выбирает верное продолжение среди 3 вариантов; неверные — типичные ошибки
 * (log(x + y), «множитель — в аргумент», «перевёрнутое» частное) с
 * объяснением. Последний шаг — значение. «Найди ошибку» — четыре равенства,
 * одно неверное: найти и исправить.
 *
 * Ключ шага = свойство (sum · power · base), поэтому у учителя «где ошибается
 * класс» — по свойствам. Числа подбираются от ответа; у каждого варианта
 * хранится его числовое значение — неверный вариант обязан отличаться от
 * верного. Сторож — `__tests__/labLogpropTrainer.test.js` (пересчёт
 * напечатанного независимым вычислителем).
 */
import { rat, mulR, divR, toNum, decTex } from '../linearExpr';
import { numberForms, ratTex } from './lognumTrainer';

export const TASKS_PER_LEVEL = 5;

export const STEP_KEYS = ['sum', 'power', 'base', 'spot', 'value'];

export const STEP_NAMES = {
  sum: 'Сумма и разность', power: 'Множитель и степень', base: 'Основание', spot: 'Ошибка', value: 'Ответ',
};

export const LADDER_LABELS = {
  sum: 'Сумма и разность логарифмов: аргументы умножаются или делятся',
  power: 'Множитель перед логарифмом — показатель степени аргумента',
  base: 'Основание: частное и произведение логарифмов, степень основания',
  spot: 'Найди неверное равенство и исправь его',
  value: 'Вычисли значение',
};

/** Формулы свойств — для подсказок и объяснений. */
export const RULE_TEX = {
  sum: ['\\log_a x + \\log_a y = \\log_a (xy)', '\\log_a x - \\log_a y = \\log_a \\frac{x}{y}'],
  power: ['k\\log_a x = \\log_a x^{k}', 'a^{\\log_a b} = b'],
  base: ['\\frac{\\log_c x}{\\log_c a} = \\log_a x', '\\log_a b\\cdot\\log_b c = \\log_a c', '\\log_{a^{k}} x = \\frac{1}{k}\\log_a x'],
};

// ─── Случайность ─────────────────────────────────────────────────────────────
function tools(rnd = Math.random) {
  const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
  const chance = (p) => rnd() < p;
  const shuffle = (arr) => {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  };
  return { ri, pick, chance, shuffle, rnd };
}

// ─── Запись ──────────────────────────────────────────────────────────────────
const lgv = (a, x) => Math.log(x) / Math.log(a);

/** Положительное рациональное: 4 · 12,5 · \frac{4}{3} (null — некрасиво). */
function fmt(r) {
  if (r.n <= 0) return null;
  if (r.d === 1) return r.n <= 10000 ? String(r.n) : null;
  const d = decTex(r);
  if (d && d.length <= 7) return d;
  return r.d <= 12 && r.n <= 200 ? `\\frac{${r.n}}{${r.d}}` : null;
}

/** log_a с правильной записью: lg для 10. */
const logT = (a, arg) => (String(a) === '10' ? `\\lg ${arg}` : `\\log_{${a}} ${arg}`);
/** Аргумент с действием — в скобках. */
const wrap = (tex) => (/[+\-]|\\cdot/.test(tex) ? `\\left(${tex}\\right)` : tex);

/** Степень числа a (с точностью до половин) — такие аргументы считаются «сразу». */
const isPowerOf = (a, x) => { const k = lgv(a, x) * 2; return Math.abs(k - Math.round(k)) < 1e-9; };

const near = (u, v) => Math.abs(u - v) < 1e-9 * Math.max(1, Math.abs(v));

/**
 * Шаг-преобразование: верное продолжение + неверные (≥ 2, со значением не
 * как у верного). null — вариантов не набралось.
 */
function stage(rule, ok, wrongs, R) {
  const seen = new Set([ok.tex]);
  const bad = [];
  for (const w of wrongs) {
    if (!Number.isFinite(w.v) || near(w.v, ok.v) || seen.has(w.tex)) continue;
    seen.add(w.tex);
    bad.push(w);
  }
  if (bad.length < 2) return null;
  const options = R.shuffle([{ tex: ok.tex, v: ok.v, ok: true, why: ok.why }, ...bad.slice(0, 2).map(w => ({ ...w, ok: false }))]);
  return { key: rule, kind: 'choice', expr: ok.tex, why: ok.why, options, answer: options.findIndex(o => o.ok) };
}

// ─── Шаблоны ─────────────────────────────────────────────────────────────────
// Каждый возвращает { tex, value (rat), stages (без шага value), tail (TeX после
// цепочки до ответа: \log_6 36), valueHint, firstHint } или null.

const SUM_WHY = {
  plus: 'Сумма логарифмов — логарифм **произведения** аргументов, а не их суммы.',
  base: 'Основание не меняется: $\\log_a x + \\log_a y = \\log_a (xy)$.',
  prod: 'Сумма логарифмов — не произведение логарифмов: $\\log_a x + \\log_a y = \\log_a (xy)$.',
  minus: 'Разность логарифмов — логарифм **частного** аргументов, а не их разности.',
  quot: 'Частное логарифмов — другое выражение: разность логарифмов равна логарифму частного $\\log_a \\frac{x}{y}$.',
  mul: 'При вычитании логарифмов аргументы **делятся**, а не умножаются.',
};

const powerHint = (a, N) => `Посчитай $${logT(a, N)}$: в какую степень нужно возвести $${a}$, чтобы получилось $${N}$?`;

/** Шаг «сумма/разность» для log_a X ± log_a Y (числа x, y — rat). */
function sumStage(a, x, y, minus, R) {
  const X = fmt(x), Y = fmt(y);
  if (!X || !Y) return null;
  const N = minus ? divR(x, y) : mulR(x, y);
  const v = lgv(a, toNum(N));
  if (!minus) {
    return stage('sum', { tex: logT(a, wrap(`${X}\\cdot ${Y}`)), v, why: '\\log_a x + \\log_a y = \\log_a (xy)' }, [
      { tex: logT(a, wrap(`${X}+${Y}`)), v: lgv(a, toNum(x) + toNum(y)), why: SUM_WHY.plus },
      { tex: `\\log_{${a === 10 ? 20 : 2 * a}} ${wrap(`${X}\\cdot ${Y}`)}`, v: lgv(a === 10 ? 20 : 2 * a, toNum(N)), why: SUM_WHY.base },
      { tex: `${logT(a, X)}\\cdot ${logT(a, Y)}`, v: lgv(a, toNum(x)) * lgv(a, toNum(y)), why: SUM_WHY.prod },
    ], R);
  }
  return stage('sum', { tex: logT(a, `\\frac{${X}}{${Y}}`), v, why: '\\log_a x - \\log_a y = \\log_a \\frac{x}{y}' }, [
    { tex: logT(a, wrap(`${X}-${Y}`)), v: lgv(a, toNum(x) - toNum(y)), why: SUM_WHY.minus },
    { tex: `\\frac{${logT(a, X)}}{${logT(a, Y)}}`, v: lgv(a, toNum(x)) / lgv(a, toNum(y)), why: SUM_WHY.quot },
    { tex: logT(a, wrap(`${X}\\cdot ${Y}`)), v: lgv(a, toNum(x) * toNum(y)), why: SUM_WHY.mul },
  ], R);
}

const SUM_BASES = [2, 3, 5, 6, 10, 10, 6];
const maxV = (a) => ({ 2: 5, 3: 3, 5: 2, 6: 2, 10: 3 }[a]);

function tSum(R, { minus }) {
  const a = R.pick(SUM_BASES);
  const v = R.ri(1, maxV(a));
  const N = a ** v;
  let x, y;
  if (!minus) {
    x = rat(R.ri(2, 40));
    y = divR(rat(N), x);
    if (y.d !== 1 && !(decTex(y) && decTex(y).split('}')[1].length <= 2)) return null; // 2,4 · 0,25, не 1,125
  } else {
    y = rat(R.ri(2, 12));
    x = mulR(rat(N), y);
    if (x.n > 1000) return null;
  }
  if (isPowerOf(a, toNum(x)) || isPowerOf(a, toNum(y)) || toNum(y) <= 0) return null;
  const st = sumStage(a, x, y, minus, R);
  if (!st) return null;
  return {
    tex: `${logT(a, fmt(x))} ${minus ? '-' : '+'} ${logT(a, fmt(y))}`,
    value: rat(v), stages: [st], tail: logT(a, String(N)),
    valueHint: powerHint(a, N), firstHint: minus ? RULE_TEX.sum[1] : RULE_TEX.sum[0],
  };
}

/** k·log_a x ± log_a y: сначала множитель — в показатель, потом сумма. */
function tCoef(R) {
  const a = R.pick([2, 3, 5, 6, 10]);
  const v = R.ri(1, maxV(a));
  const N = a ** v;
  const k = R.pick([rat(2), rat(2), rat(3), rat(1, 2)]);
  let x, xk;
  if (k.d === 2) { const s = R.ri(2, 9); x = rat(s * s); xk = rat(s); } else { x = rat(R.ri(2, 9)); xk = rat(x.n ** k.n); }
  if (xk.n > 1000 || isPowerOf(a, toNum(x))) return null;
  const minus = R.chance(0.4);
  const y = minus ? divR(xk, rat(N)) : divR(rat(N), xk);
  if (isPowerOf(a, toNum(y)) || !fmt(y)) return null;
  const X = fmt(x), XK = fmt(xk), Y = fmt(y);
  const op = minus ? '-' : '+';
  const kTex = k.d === 2 ? '\\frac{1}{2}' : String(k.n);
  const rest = (arg, vv) => ({ tex: `${logT(a, arg)} ${op} ${logT(a, Y)}`, v: minus ? vv - lgv(a, toNum(y)) : vv + lgv(a, toNum(y)) });
  const right = rest(XK, lgv(a, toNum(xk)));
  const kx = fmt(mulR(k, x));
  const wrongs = [
    kx && { ...rest(kx, lgv(a, toNum(mulR(k, x)))), why: `Множитель перед логарифмом становится **показателем степени** аргумента: $k\\log_a x = \\log_a x^{k}$, а не $\\log_a (kx)$.` },
    k.d === 1
      ? { tex: `\\left(${logT(a, X)}\\right)^{${k.n}} ${op} ${logT(a, Y)}`, v: (lgv(a, toNum(x)) ** k.n) + (minus ? -1 : 1) * lgv(a, toNum(y)), why: `$k\\log_a x$ — не степень логарифма: множитель $k$ становится показателем аргумента, $\\log_a x^{k}$.` }
      : { ...rest(String(x.n * x.n), lgv(a, x.n * x.n)), why: '$\\frac{1}{2}\\log_a x = \\log_a \\sqrt{x}$ — корень, а не квадрат.' },
  ].filter(Boolean);
  const p = stage('power', { ...right, why: 'k\\log_a x = \\log_a x^{k}' }, wrongs, R);
  const s = sumStage(a, xk, y, minus, R);
  if (!p || !s) return null;
  return {
    tex: `${kTex}${logT(a, X)} ${op} ${logT(a, Y)}`,
    value: rat(v), stages: [p, s], tail: logT(a, String(N)),
    valueHint: powerHint(a, N), firstHint: RULE_TEX.power[0],
  };
}

/** \frac{\log_c x}{\log_c a} = \log_a x; a и x — степени одного t. */
function tRatio(R) {
  const t = R.pick([2, 3, 5, 2, 3]);
  const beta = R.ri(1, { 2: 3, 3: 2, 5: 2 }[t]);
  const nu = R.pick([rat(2), rat(3), rat(4), rat(5), rat(-1), rat(-2), rat(1, 2), rat(3, 2)]);
  const value = divR(nu, rat(beta));
  if (value.d > 4 || (nu.n === beta && nu.d === 1)) return null;
  const forms = numberForms(t, nu, ['int', 'frac', 'root']);
  if (!forms.length) return null;
  const X = R.pick(forms).tex, A = String(t ** beta);
  const c = R.pick([2, 3, 5, 7, 10, 10].filter(u => u !== t));
  const xv = t ** toNum(nu), av = t ** beta;
  const st = stage('base', { tex: `\\log_{${A}} ${X}`, v: toNum(value), why: '\\frac{\\log_c x}{\\log_c a} = \\log_a x' }, [
    { tex: `${logT(c, X)} - ${logT(c, A)}`, v: lgv(c, xv) - lgv(c, av), why: 'Частное логарифмов не равно их разности (разность логарифмов — это логарифм частного аргументов).' },
    { tex: `\\log_{${X}} ${A}`, v: lgv(xv, av), why: 'Перевёрнуто: аргумент берётся из числителя, основание — из знаменателя: $\\frac{\\log_c x}{\\log_c a} = \\log_a x$.' },
  ], R);
  if (!st) return null;
  return {
    tex: `\\frac{${logT(c, X)}}{${logT(c, A)}}`,
    value, stages: [st], tail: `\\log_{${beta === 1 ? t : `${t}^{${beta}}`}} ${t}^{${ratTex(nu)}}`,
    valueHint: `Основание $${A}$ и аргумент $${X}$ — степени числа $${t}$: подели показатель аргумента на показатель основания.`,
    firstHint: RULE_TEX.base[0],
  };
}

const OTHER = [3, 5, 7, 11, 13, 6, 10];

/** \frac{\log_a b}{\log_{a^k} b} = k: степень основания — множитель 1/k. */
function tBasePow(R) {
  const a = R.pick([2, 3, 5, 7]);
  const k = R.pick([2, 3]);
  const A = a ** k;
  if (A > 125) return null;
  const b = R.pick(OTHER.filter(u => u !== a && !isPowerOf(a, u)));
  const flip = R.chance(0.35);
  const L = `\\log_{${a}} ${b}`, LA = `\\log_{${A}} ${b}`;
  const frac = (top, bottom) => `\\frac{${top}}{${bottom}}`;
  const tex = flip ? frac(LA, L) : frac(L, LA);
  const value = flip ? rat(1, k) : rat(k);
  const put = (part, vPart) => ({ tex: flip ? frac(part, L) : frac(L, part), v: flip ? vPart : 1 / vPart });
  const st = stage('base', { ...put(`\\frac{1}{${k}}${L}`, 1 / k), why: '\\log_{a^{k}} x = \\frac{1}{k}\\log_a x' }, [
    { ...put(`${k}${L}`, k), why: 'Показатель основания выносится **обратным** числом: $\\log_{a^{k}} x = \\frac{1}{k}\\log_a x$.' },
    { ...put(`\\log_{${a}} ${b ** k}`, k), why: `$\\log_{a^{k}} x \\ne \\log_a x^{k}$: степень основания даёт множитель $\\frac{1}{k}$ перед логарифмом.` },
  ], R);
  if (!st) return null;
  return {
    tex, value, stages: [st], tail: null,
    valueHint: `Логарифм $${L}$ сокращается — остаётся число.`, firstHint: RULE_TEX.base[2],
  };
}

/** \log_a b · \log_b c = \log_a c. */
function tProduct(R) {
  const a = R.pick([2, 3, 5]);
  const m = R.pick([rat(2), rat(3), rat(4), rat(-1), rat(-2), rat(1, 2), rat(3, 2)]);
  const forms = numberForms(a, m, ['int', 'frac', 'root']);
  if (!forms.length) return null;
  const C = R.pick(forms).tex, cv = a ** toNum(m);
  const b = R.pick(OTHER.filter(u => u !== a && !isPowerOf(a, u)));
  const first = `\\log_{${a}} ${b}`, second = `\\log_{${b}} ${C}`;
  const swap = R.chance(0.3);
  const st = stage('base', { tex: `\\log_{${a}} ${C}`, v: toNum(m), why: '\\log_a b\\cdot\\log_b c = \\log_a c' }, [
    { tex: `\\log_{${a}} ${wrap(`${b}\\cdot ${C}`)}`, v: lgv(a, b * cv), why: 'Произведение логарифмов — не логарифм произведения (логарифм произведения — это **сумма** логарифмов).' },
    { tex: second, v: lgv(b, cv), why: 'Сокращается «внутреннее» число: $\\log_a b\\cdot\\log_b c = \\log_a c$ — основание первого, аргумент второго.' },
    { tex: `\\log_{${a * b}} ${wrap(`${b}\\cdot ${C}`)}`, v: lgv(a * b, b * cv), why: 'Перемножать основания и аргументы нельзя: $\\log_a b\\cdot\\log_b c = \\log_a c$.' },
  ], R);
  if (!st) return null;
  return {
    tex: swap ? `${second}\\cdot ${first}` : `${first}\\cdot ${second}`,
    value: m, stages: [st], tail: `\\log_{${a}} ${a}^{${ratTex(m)}}`,
    valueHint: `Запиши аргумент $${C}$ степенью числа $${a}$.`, firstHint: RULE_TEX.base[1],
  };
}

/** a^{\log_a b} = b — только значение. */
function tIdentity(R) {
  const a = R.pick([2, 3, 5, 7, 10]);
  const b = R.pick([3, 4, 5, 6, 7, 8, 9, 11, 12, 13, 15, 0.5, 2.5].filter(u => u !== a));
  const B = fmt(rat(Math.round(b * 10), 10));
  return {
    tex: `${a}^{${logT(a, B)}}`, value: rat(Math.round(b * 10), 10), stages: [], tail: null,
    valueHint: 'Основное тождество: $a^{\\log_a b} = b$.', firstHint: RULE_TEX.power[1],
  };
}

/** Шаг «множитель в показатель» у a^{k log_a b}: a^{\log_a b^k}. */
function powerExpStage(a, k, b, R) {
  const kv = toNum(k), bk = b ** kv;
  if (!Number.isInteger(bk)) return null;
  const kTex = k.d === 2 ? '\\frac{1}{2}' : String(k.n);
  const kb = fmt(mulR(k, rat(b)));
  return stage('power', { tex: `${a}^{${logT(a, bk)}}`, v: bk, why: 'k\\log_a b = \\log_a b^{k}' }, [
    kb && { tex: `${a}^{${logT(a, kb)}}`, v: kv * b, why: 'Множитель перед логарифмом становится **показателем степени** аргумента, а не множителем: $k\\log_a b = \\log_a b^{k}$.' },
    { tex: `${kTex}\\cdot ${a}^{${logT(a, b)}}`, v: kv * b, why: 'Множитель стоит в показателе — вынести его вперёд нельзя. Сначала $k\\log_a b = \\log_a b^{k}$.' },
  ].filter(Boolean), R);
}

/** a^{k\log_a b} → a^{\log_a b^k} → b^k. */
function tIdentityK(R) {
  const a = R.pick([2, 3, 5, 7, 10]);
  const k = R.pick([2, 2, 3]);
  const b = R.pick([2, 3, 4, 5, 6].filter(u => u !== a && u ** k <= 125));
  const st = powerExpStage(a, rat(k), b, R);
  if (!st) return null;
  return {
    tex: `${a}^{${k}${logT(a, b)}}`, value: rat(b ** k), stages: [st], tail: null,
    valueHint: 'Основное тождество: $a^{\\log_a b} = b$.', firstHint: RULE_TEX.power[0],
  };
}

/** (t^β)^{\log_t b} → t^{β\log_t b} → t^{\log_t b^β} → b^β; или t^{\log_{t^2} s^2} → s. */
function tIdentityBase(R) {
  const t = R.pick([2, 3, 5]);
  if (R.chance(0.6)) {
    const beta = t === 2 ? R.pick([2, 3]) : 2;
    const b = R.pick([3, 4, 5, 6, 7].filter(u => u !== t && u ** beta <= 125 && !isPowerOf(t, u)));
    if (!b) return null;
    const T = t ** beta;
    const st1 = stage('base', { tex: `${t}^{${beta}${logT(t, b)}}`, v: b ** beta, why: `${T} = ${t}^{${beta}}` }, [
      { tex: `${t}^{${logT(t, b)}}`, v: b, why: `$${T} = ${t}^{${beta}}$ — показатель $\\log_{${t}} ${b}$ умножается на $${beta}$: $${T}^{\\log_{${t}} ${b}} = ${t}^{${beta}\\log_{${t}} ${b}}$.` },
      { tex: `${t}^{${logT(t, beta * b)}}`, v: beta * b, why: `Множитель $${beta}$ встаёт перед логарифмом: $${t}^{${beta}\\log_{${t}} ${b}}$, а не в аргумент.` },
    ], R);
    const st2 = powerExpStage(t, rat(beta), b, R);
    if (!st1 || !st2) return null;
    return {
      tex: `${T}^{${logT(t, b)}}`, value: rat(b ** beta), stages: [st1, st2], tail: null,
      valueHint: 'Основное тождество: $a^{\\log_a b} = b$.', firstHint: `${T} = ${t}^{${beta}}`,
    };
  }
  // t^{\log_{t^2} s^2} → t^{\frac12\log_t s^2} → t^{\log_t s} → s
  const s = R.pick([2, 3, 4, 5, 6, 7].filter(u => u !== t && !isPowerOf(t, u)));
  const T = t * t, S = s * s;
  const st1 = stage('base', { tex: `${t}^{\\frac{1}{2}${logT(t, S)}}`, v: s, why: '\\log_{a^{k}} x = \\frac{1}{k}\\log_a x' }, [
    { tex: `${t}^{2${logT(t, S)}}`, v: S ** 2, why: 'Показатель основания выносится **обратным** числом: $\\log_{a^{2}} x = \\frac{1}{2}\\log_a x$.' },
    { tex: `${t}^{${logT(t, S)}}`, v: S, why: `Основание $${T} = ${t}^{2}$: перед логарифмом появляется множитель $\\frac{1}{2}$.` },
  ], R);
  const st2 = stage('power', { tex: `${t}^{${logT(t, s)}}`, v: s, why: '\\frac{1}{2}\\log_a x = \\log_a \\sqrt{x}' }, [
    { tex: `${t}^{${logT(t, fmt(rat(S, 2)))}}`, v: S / 2, why: '$\\frac{1}{2}\\log_a x = \\log_a \\sqrt{x}$ — корень из аргумента, а не половина.' },
    { tex: `\\frac{1}{2}\\cdot ${t}^{${logT(t, S)}}`, v: S / 2, why: 'Множитель стоит в показателе — вынести его вперёд нельзя.' },
  ], R);
  if (!st1 || !st2) return null;
  return {
    tex: `${t}^{\\log_{${T}} ${S}}`, value: rat(s), stages: [st1, st2], tail: null,
    valueHint: 'Основное тождество: $a^{\\log_a b} = b$.', firstHint: RULE_TEX.base[2],
  };
}

const TEMPLATES = {
  sum: (R) => tSum(R, { minus: false }),
  diff: (R) => tSum(R, { minus: true }),
  coef: tCoef,
  ratio: tRatio,
  basePow: tBasePow,
  product: tProduct,
  identity: tIdentity,
  identityK: tIdentityK,
  identityBase: tIdentityBase,
};

// ─── Уровни ──────────────────────────────────────────────────────────────────
/** kinds — шаблоны по номеру задания (по кругу); exam — только ответ; spot — «найди ошибку». */
export const LEVELS = [
  { name: 'Сумма логарифмов', about: 'log₆ 4 + log₆ 9 = log₆ (4·9): основание одно — аргументы умножаются.', kinds: ['sum'] },
  { name: 'Разность логарифмов', about: 'log₂ 24 − log₂ 3 = log₂ (24/3): при вычитании аргументы делятся.', kinds: ['diff', 'diff', 'sum', 'diff', 'sum'] },
  { name: 'Множитель перед логарифмом', about: '2 log₆ 3 + log₆ 4: множитель уходит в показатель аргумента, потом — сумма.', kinds: ['coef'] },
  { name: 'Частное логарифмов', about: 'lg 8 / lg 2 = log₂ 8 и log₇ 13 / log₄₉ 13: переход к одному основанию.', kinds: ['ratio', 'ratio', 'basePow', 'ratio', 'basePow'] },
  { name: 'Произведение логарифмов', about: 'log₃ 5 · log₅ 9 = log₃ 9: «внутреннее» число сокращается.', kinds: ['product'] },
  { name: 'Основное тождество', about: '7^(log₇ 9) = 9, 7^(2 log₇ 3), 9^(log₃ 4), 5^(log₂₅ 9).', kinds: ['identity', 'identityK', 'identityBase', 'identityK', 'identityBase'] },
  { name: 'Всё вместе', about: 'Все свойства вперемешку — шаг за шагом.', kinds: ['coef', 'ratio', 'product', 'identityBase', 'diff', 'basePow', 'identityK'], mix: true },
  { name: 'Как на экзамене', about: 'Сразу ответ: преобразования — в уме.', kinds: ['coef', 'ratio', 'product', 'identityBase', 'diff', 'sum', 'basePow', 'identityK'], mix: true, exam: true },
  { name: 'Найди ошибку', about: 'Четыре равенства, одно неверное: найди его и выбери, как должно быть.', spot: true },
];

export const LEVEL_COUNT = LEVELS.length;

const SPOT_KINDS = ['sum', 'diff', 'coef', 'ratio', 'basePow', 'product', 'identityK', 'identityBase'];

/** Шаги шаблонов (сторож сверяет с заданиями). */
export const TEMPLATE_KEYS = {
  sum: ['sum'], diff: ['sum'], coef: ['power', 'sum'], ratio: ['base'], basePow: ['base'],
  product: ['base'], identity: [], identityK: ['power'], identityBase: ['base', 'power'],
};

/** Какие шаги встречаются на уровне (для лесенки). */
function levelKeys(L) {
  if (L.spot) return ['spot', 'sum', 'power', 'base'];
  if (L.exam) return ['value'];
  return ['value', ...L.kinds.flatMap(k => TEMPLATE_KEYS[k])];
}

let LADDER = null;
/** Лесенка: делаешь сам / не нужно на этом уровне. */
export function ladder() {
  if (!LADDER) {
    const per = LEVELS.map(levelKeys);
    LADDER = STEP_KEYS.map(key => {
      const cells = per.map(keys => (keys.includes(key) ? 'self' : 'none'));
      return { key, from: cells.indexOf('self') + 1, cells };
    });
  }
  return LADDER;
}

// ─── Задание ─────────────────────────────────────────────────────────────────
function solutionOf(t) {
  return [t.tex, ...t.stages.map(s => s.expr), t.tail, ratTex(t.value)].filter(Boolean).join(' = ');
}

function finalize(t, kind, exam) {
  const stages = exam ? [] : t.stages;
  const steps = [...stages.map(s => s.key), 'value'];
  return {
    kind, tex: t.tex, key: t.tex, value: t.value, valueTex: ratTex(t.value),
    stages: [...stages, { key: 'value', kind: 'value' }], steps,
    chain: t.stages.map(s => s.expr), solutionTex: solutionOf(t),
    valueHint: t.valueHint, firstHint: t.firstHint,
    last: exam || !t.stages.length ? t.tex : t.stages[t.stages.length - 1].expr,
  };
}

/** «Найди ошибку»: четыре равенства «выражение = первый шаг», одно — с ошибкой. */
function buildSpot(R) {
  const kinds = R.shuffle(SPOT_KINDS).slice(0, 4);
  const lines = [];
  for (const kind of kinds) {
    let t = null;
    for (let i = 0; i < 50 && !t; i++) { const c = TEMPLATES[kind](R); if (c && c.stages.length) t = c; }
    if (!t) return null;
    lines.push({ kind, tex: t.tex, stage: t.stages[0] });
  }
  const wrong = R.ri(0, 3);
  const out = lines.map((l, i) => {
    const bad = l.stage.options.filter(o => !o.ok);
    const right = i === wrong ? R.pick(bad) : l.stage.options[l.stage.answer];
    return { tex: `${l.tex} = ${right.tex}`, ok: i !== wrong, why: right.why, rule: l.stage.why };
  });
  const fixStage = { ...lines[wrong].stage, prefix: lines[wrong].tex };
  const tex = out.map(l => l.tex).join(';\\ ');
  return {
    kind: 'spot', tex, key: tex, value: null, valueTex: null,
    lines: out, wrong,
    stages: [{ key: 'spot', kind: 'spot', answer: wrong }, fixStage],
    steps: ['spot', fixStage.key],
    chain: [], solutionTex: `${lines[wrong].tex} = ${lines[wrong].stage.expr}`,
    valueHint: null, firstHint: null, last: null,
  };
}

function buildTask(level, R, taskNo) {
  const L = LEVELS[level - 1];
  if (L.spot) return buildSpot(R);
  const kind = L.mix ? R.pick(L.kinds) : L.kinds[taskNo % L.kinds.length];
  const t = TEMPLATES[kind](R);
  return t ? finalize(t, kind, !!L.exam) : null;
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

/** Шаги уровня — у каждого задания свои (по шаблону); для лесенки — levelKeys. */
export const stepsOf = (task) => task.steps.slice();
