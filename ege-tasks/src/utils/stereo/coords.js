// Координатный метод на чертеже: координаты точек, уравнение плоскости и
// вектор нормали в системе координат, построенной шагом «оси».
//
// Чертёж считается числами, а в тетради нужны точные значения: дробь и корень
// узнаём по самому числу и по его квадрату (exact.recognizeRational). Что не
// узналось (точку перетащили «куда попало») — десятичная до сотых.
//
// Число — { tex, plain }: LaTeX для подписи чертежа и строка для журнала.

import { add, mul, sub, dot } from './vec3';
import { recognizeRational, sqrtQ, surdComplexity } from './exact';

const ZERO_TOL = 1e-9;
const round2 = (x) => String(Math.round(x * 100) / 100 + 0).replace('.', ',');
const lcm = (a, b) => {
  let [x, y] = [a, b];
  while (y) [x, y] = [y, x % y];
  return (a / x) * b;
};

/** ±k√m/q по числу; null — не узнали. */
function asSurd(x) {
  const r = recognizeRational(x);
  if (r) return { sign: r.n < 0n ? -1 : 1, k: r.n < 0n ? -r.n : r.n, m: 1n, q: r.d };
  const s = sqrtQ(recognizeRational(x * x) || { n: -1n, d: 1n });
  return s && surdComplexity(s) <= 6 ? { ...s, sign: x < 0 ? -1 : 1 } : null;
}

/** Число координаты: «4», «0,5», «1/3», «√3/2», «2,37». */
export function coordNumber(x) {
  if (Math.abs(x) < ZERO_TOL) return { tex: '0', plain: '0', exact: true };
  const s = asSurd(x);
  const minus = x < 0 ? '-' : '';
  if (!s) return { tex: round2(x), plain: round2(x), exact: false };
  if (s.m === 1n) {
    // Короткая десятичная — в строку, как пишут в координатах; иначе дробь.
    if (100n % s.q === 0n) { const t = round2(x); return { tex: t, plain: t, exact: true }; }
    if (s.q > 60n) return { tex: round2(x), plain: round2(x), exact: false };
    return { tex: `${minus}\\frac{${s.k}}{${s.q}}`, plain: `${minus}${s.k}/${s.q}`, exact: true };
  }
  const k = s.k === 1n ? '' : String(s.k);
  const top = `${k}\\sqrt{${s.m}}`;
  return {
    tex: s.q === 1n ? `${minus}${top}` : `${minus}\\frac{${top}}{${s.q}}`,
    plain: `${minus}${k}√${s.m}${s.q === 1n ? '' : `/${s.q}`}`,
    exact: true,
  };
}

/** Координаты точки в системе { o, dirs }. */
export const coordsOf = (P, frame) => frame.dirs.map((d) => dot(sub(P, frame.o), d));

// Отрицательное число — в группе: иначе «; −3» верстается как вычитание.
const list = (nums, open, close) => ({
  tex: `${open === '{' ? '\\{' : open}${nums.map((n) => (n.tex.startsWith('-') ? `{${n.tex}}` : n.tex)).join('; ')}${close === '}' ? '\\}' : close}`,
  plain: `${open}${nums.map((n) => n.plain).join('; ')}${close}`.replace(/-/g, '−'),
  exact: nums.every((n) => n.exact),
});

/** «(4; 0; √3/2)» */
export const pointCoords = (P, frame) => list(coordsOf(P, frame).map(coordNumber), '(', ')');

/** Координаты вектора: «{4; 4; −4}» */
export const vectorCoords = (u, frame) => list(frame.dirs.map((d) => coordNumber(dot(u, d))), '{', '}');

/**
 * Коэффициенты плоскости { n, d } в системе frame: a·x + b·y + c·z + D = 0.
 * Целые взаимно простые, если возможно; иначе с корнями; не узнались —
 * приближённые (старший из a, b, c — единица). Первый ненулевой из a, b, c
 * положителен.
 */
export function planeCoefficients(plane, frame) {
  const raw = [...frame.dirs.map((d) => dot(plane.n, d)), dot(plane.n, frame.o) - plane.d];
  const size = Math.max(...raw.slice(0, 3).map(Math.abs));
  const val = raw.map((x) => (Math.abs(x) < ZERO_TOL * Math.max(1, size) ? 0 : x));
  const lead = val.slice(0, 3).find((x) => x !== 0) < 0 ? -1 : 1;
  let best = null;
  for (const pivot of val.filter((x) => x !== 0)) {
    const surds = val.map((x) => (x === 0 ? null : asSurd(x / Math.abs(pivot))));
    if (surds.some((s, i) => !s && val[i] !== 0)) continue;
    const some = surds.filter(Boolean);
    const up = some.reduce((k, s) => lcm(k, s.q), 1n);
    const ints = surds.map((s) => (s ? s.k * (up / s.q) : 0n));
    const down = ints.filter(Boolean).reduce((a, b) => { let [x, y] = [a, b]; while (y) [x, y] = [y, x % y]; return x; });
    const coefs = surds.map((s, i) => (s ? { sign: s.sign * lead, k: ints[i] / down, m: s.m } : null));
    const cost = coefs.filter(Boolean).reduce((c, s) => c + String(s.k).length + (s.m === 1n ? 0 : 3), 0);
    if (coefs.some((s) => s && s.k > 999n)) continue;
    if (!best || cost < best.cost) best = { coefs, cost };
  }
  if (best) {
    return best.coefs.map((s) => {
      if (!s) return { value: 0, tex: '0', plain: '0', exact: true };
      const k = s.m !== 1n && s.k === 1n ? '' : String(s.k);
      return {
        value: s.sign * Number(s.k) * Math.sqrt(Number(s.m)),
        tex: `${k}${s.m === 1n ? '' : `\\sqrt{${s.m}}`}`,
        plain: `${k}${s.m === 1n ? '' : `√${s.m}`}`,
        exact: true,
      };
    });
  }
  return val.map((x) => {
    const value = (x * lead) / size;
    const t = round2(Math.abs(value));
    return { value: t === '0' ? 0 : value, tex: t, plain: t, exact: false };
  });
}

/** «x + 2y − z − 4 = 0» по коэффициентам planeCoefficients. */
export function equationText(coefs) {
  const build = (key) => {
    let out = '';
    coefs.forEach((c, i) => {
      if (c.value === 0) return;
      const letter = 'xyz'[i] || '';
      const root = c.plain.includes('√');
      const num = letter && c.plain === '1' ? '' : c[key];
      const gap = key === 'plain' && root && letter ? '·' : '';
      const sign = c.value < 0 ? (key === 'plain' ? '−' : '-') : '+';
      out += out ? ` ${sign} ${num}${gap}${letter}` : `${c.value < 0 ? sign : ''}${num}${gap}${letter}`;
    });
    return `${out} = 0`;
  };
  return { tex: build('tex'), plain: build('plain'), exact: coefs.every((c) => c.exact) };
}

/** Вектор нормали — те же коэффициенты при x, y, z: «{1; 1; −2}» и сам вектор. */
export function normalOf(coefs, frame) {
  const abc = coefs.slice(0, 3);
  const nums = abc.map((c) => ({ tex: `${c.value < 0 ? '-' : ''}${c.tex}`, plain: `${c.value < 0 ? '−' : ''}${c.plain}`, exact: c.exact }));
  const vec = abc.reduce((v, c, i) => add(v, mul(frame.dirs[i], c.value)), { x: 0, y: 0, z: 0 });
  return { ...list(nums, '{', '}'), vec };
}
