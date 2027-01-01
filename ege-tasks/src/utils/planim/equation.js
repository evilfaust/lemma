// Уравнения прямой и окружности: разбор «y = 2x + 1», «2x + 3y = 6»,
// «(x − 1)² + (y + 2)² = 9» и обратная запись по готовому чертежу.
//
// Прямая хранится как a·x + b·y = c. Дробь «y = 1/3x» умножается на
// знаменатель — иначе после выгрузки в текст 0,3333 сдвинула бы прямую.

import { planeCoefficients, equationText, coordNumber } from '../stereo/coords';

const gcd = (a, b) => (b ? gcd(b, a % b) : Math.abs(a));
const lcm = (a, b) => (a / gcd(a, b)) * b;

/** Одна запись: строчные латинские x и y, точка, без пробелов и знаков умножения. */
const clean = (text) => String(text || '').toLowerCase()
  .replace(/[xх×]/g, 'x').replace(/[yу]/g, 'y').replace(/[−–]/g, '-').replace(/²/g, '^2')
  .replace(/[\s*·]/g, '').replace(/,/g, '.');

const TERM = /^([+-]?)(\d+(?:\.\d+)?)?(?:\/(\d+))?([xy])?(?:\/(\d+))?/;

/** «2x+1» → { x, y, n, den } или null. */
function linearSide(s) {
  const out = { x: 0, y: 0, n: 0, den: 1 };
  const terms = [];
  let rest = s;
  while (rest) {
    const m = TERM.exec(rest);
    if (!m || !m[0] || (!m[2] && !m[4]) || (terms.length && !m[1])) return null;
    if ((m[3] && !m[2]) || (m[5] && !m[4])) return null;
    const den = Number(m[3] || 1) * Number(m[5] || 1);
    if (!den) return null;
    terms.push({ v: (m[1] === '-' ? -1 : 1) * Number(m[2] ?? 1), den, k: m[4] || 'n' });
    out.den = lcm(out.den, den);
    rest = rest.slice(m[0].length);
  }
  if (!terms.length) return null;
  for (const t of terms) out[t.k] += (t.v * out.den) / t.den;
  return out;
}

const r4 = (v) => Math.round(v * 1e4) / 1e4 + 0;

/** «y = 2x + 1» → { k: 'eq', a, b, c }; null — это не уравнение прямой. */
export function parseLineEquation(text) {
  const parts = clean(text).split('=');
  if (parts.length !== 2) return null;
  const L = linearSide(parts[0]);
  const R = linearSide(parts[1]);
  if (!L || !R) return null;
  const den = lcm(L.den, R.den);
  const k = (side) => den / side.den;
  const a = L.x * k(L) - R.x * k(R);
  const b = L.y * k(L) - R.y * k(R);
  const c = R.n * k(R) - L.n * k(L);
  if (!a && !b) return null;
  return { k: 'eq', a: r4(a), b: r4(b), c: r4(c) };
}

const SQ = '(?:([xy])\\^2|\\(([xy])([+-]\\d+(?:\\.\\d+)?)\\)\\^2)';
const CIRCLE = new RegExp(`^${SQ}\\+${SQ}=(\\d+(?:\\.\\d+)?)(\\^2)?$`);

/** «(x-1)^2 + (y+2)^2 = 9» → { x, y, r }; null — не уравнение окружности. */
export function parseCircleEquation(text) {
  const m = CIRCLE.exec(clean(text));
  if (!m) return null;
  const at = {};
  at[m[1] || m[2]] = -Number(m[3] || 0);
  at[m[4] || m[5]] = -Number(m[6] || 0);
  if (!('x' in at) || !('y' in at)) return null;
  const r = m[8] ? Number(m[7]) : Math.sqrt(Number(m[7]));
  return r > 0 ? { x: at.x + 0, y: at.y + 0, r } : null;
}

const fmt = (v) => String(Math.abs(r4(v))).replace('.', ',');

/** { a, b, c } → «y=2x+1», «x=3», «2x+3y=6» — так же читается обратно. */
export function lineEquationText({ a, b, c }) {
  const join = (terms) => terms.filter(([v]) => v).map(([v, letter], i) => {
    const num = letter && Math.abs(v) === 1 ? '' : fmt(v);
    return `${v < 0 ? '-' : i ? '+' : ''}${num}${letter}`;
  }).join('') || '0';
  if (Math.abs(b) === 1) return `y=${join([[-a / b, 'x'], [c / b, '']])}`;
  if (!b && Math.abs(a) === 1) return `x=${join([[c / a, '']])}`;
  return `${join([[a, 'x'], [b, 'y']])}=${join([[c, '']])}`;
}

const DIRS = [{ x: 1, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }, { x: 0, y: 0, z: 1 }];
const FRAME = { o: { x: 0, y: 0, z: 0 }, dirs: DIRS };

/** Слагаемое «+ b»: свой знак, ноль пропускается. */
const plus = (n) => (n.plain === '0' ? '' : n.tex.startsWith('-') ? ` - ${n.tex.slice(1)}` : ` + ${n.tex}`);

/**
 * Уравнение прямой { p, u } подписью.
 * @param general — общий вид «2x + 3y − 6 = 0»; иначе y = kx + b
 */
export function lineEquation({ p, u }, { general = false } = {}) {
  const size = Math.hypot(u.x, u.y);
  if (general) {
    const n = { x: -u.y / size, y: u.x / size, z: 0 };
    return equationText(planeCoefficients({ n, d: n.x * p.x + n.y * p.y }, FRAME)).tex;
  }
  if (Math.abs(u.x) < 1e-9 * size) return `x = ${coordNumber(p.x).tex}`;
  const slope = u.y / u.x;
  const k = coordNumber(slope);
  const b = coordNumber(p.y - slope * p.x);
  if (k.plain === '0') return `y = ${b.tex}`;
  const kx = k.plain === '1' ? 'x' : k.plain === '-1' ? '-x' : `${k.tex}x`;
  return `y = ${kx}${plus(b)}`;
}

/** Уравнение окружности { c, r } подписью. */
export function circleEquation({ c, r }) {
  const part = (letter, v) => {
    const shift = plus(coordNumber(-v));
    return shift ? `(${letter}${shift})^2` : `${letter}^2`;
  };
  return `${part('x', c.x)} + ${part('y', c.y)} = ${coordNumber(r * r).tex}`;
}
