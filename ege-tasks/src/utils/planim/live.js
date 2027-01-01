// Живые числа чертежа: длина, угол, площадь и периметр считаются из самого
// чертежа при каждом пересчёте, поэтому не отстают от сдвинутой точки.
//
// Точное значение (2√3, 10/3) узнаётся по числу. Вершины готовых фигур и
// чертёж из текста хранят координаты до 4 знаков, поэтому, кроме строгого
// совпадения, есть «мягкое» — только для самых простых корней.

import { coordNumber } from '../stereo/coords';
import { cross, dist, sub } from './vec2';

const round2 = (x) => String(Math.round(x * 100) / 100 + 0).replace('.', ',');

/** Погрешность длины при координатах, округлённых до 4 знаков. */
const LOOSE = 1.5e-4;
const SIMPLE = { 1: 100, 2: 5 }; // знаменатель → наибольшее подкоренное число

function looseSurd(x) {
  for (const q of [1, 2]) {
    const n = Math.round((x * q) ** 2);
    if (n < 2 || Math.abs(Math.sqrt(n) / q - x) > LOOSE) continue;
    let k = Math.floor(Math.sqrt(n));
    while (n % (k * k) !== 0) k -= 1;
    const m = n / (k * k);
    if (m === 1 || m > SIMPLE[q] || (q === 2 && k % 2 === 0)) continue;
    const top = (root) => `${k === 1 ? '' : k}${root}`;
    return {
      tex: q === 1 ? top(`\\sqrt{${m}}`) : `\\frac{${top(`\\sqrt{${m}}`)}}{2}`,
      plain: `${top(`√${m}`)}${q === 1 ? '' : '/2'}`,
      exact: true,
    };
  }
  return null;
}

/**
 * Число для подписи: { tex, plain, exact }.
 * @param decimal — всегда десятичной дробью до сотых
 */
export function liveNumber(x, { decimal = false } = {}) {
  const rounded = Math.round(x * 100) / 100;
  // Округление до сотых ничего не потеряло — десятичная и есть точная.
  if (Math.abs(x - rounded) <= 1e-9 * Math.max(1, Math.abs(x))) return { tex: round2(x), plain: round2(x), exact: true };
  if (decimal) return { tex: round2(x), plain: round2(x), exact: false };
  const strict = coordNumber(x);
  if (strict.exact) return strict;
  // 5,99998 — это 6: сторона фигуры с округлёнными вершинами.
  if (Math.abs(x - Math.round(x * 10) / 10) <= LOOSE) return { tex: round2(x), plain: round2(x), exact: true };
  return looseSurd(x) || strict;
}

/** Величина угла: «60°», «36,9°». */
export function liveAngle(deg) {
  const whole = Math.round(deg);
  const v = Math.abs(deg - whole) < 0.02 ? whole : Math.round(deg * 10) / 10;
  return `${String(v).replace('.', ',')}°`;
}

/** k·π подписью: «9π», «2π/3», «≈ 28,27» — у auto = 'dec'. */
export function piNumber(k, auto = 'exact') {
  if (auto === 'dec') return liveNumber(k * Math.PI, { decimal: true }).tex;
  const v = liveNumber(k);
  return v.plain === '1' ? '\\pi' : `${v.tex}\\pi`;
}

/** Отношение длин двумя числами: простое — целыми [2, 1], иначе [1,62; 1]. */
export function ratioNumbers(a, b) {
  for (let q = 1; q <= 30; q++) {
    const p = (a / b) * q;
    if (Math.round(p) > 0 && Math.abs(p - Math.round(p)) <= 1e-4 * q) return [String(Math.round(p)), String(q)];
  }
  return a >= b ? [round2(a / b), '1'] : ['1', round2(b / a)];
}

export const polygonPerimeter = (pts) => pts.reduce((s, p, i) => s + dist(p, pts[(i + 1) % pts.length]), 0);

/** Площадь со знаком и центр тяжести многоугольника (вершины по обходу). */
export function polygonArea(pts) {
  const o = pts[0];
  let s = 0; let cx = 0; let cy = 0;
  for (let i = 1; i + 1 < pts.length; i++) {
    const a = sub(pts[i], o);
    const b = sub(pts[i + 1], o);
    const w = cross(a, b) / 2;
    s += w;
    cx += (w * (a.x + b.x)) / 3;
    cy += (w * (a.y + b.y)) / 3;
  }
  return { area: Math.abs(s), center: s ? { x: o.x + cx / s, y: o.y + cy / s } : o };
}

/** Контур пересекает сам себя — вершины названы не по порядку. */
export function selfCrossing(pts) {
  const n = pts.length;
  const side = (a, b, c) => Math.sign(cross(sub(b, a), sub(c, a)));
  for (let i = 0; i < n; i++) {
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const [a, b, c, d] = [pts[i], pts[i + 1], pts[j], pts[(j + 1) % n]];
      if (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0) return true;
    }
  }
  return false;
}
