/**
 * Множества решений неравенств для тренажёров: объединение промежутков с
 * рациональными концами (null — бесконечность). Чистое, без React.
 * Промежуток: { lo, loIn, hi, hiIn } (lo/hi — rat из linearExpr или null).
 */
import { rat, toNum } from '../linearExpr';
import { numTex } from './logeqTrainer';

export const ALL = [{ lo: null, loIn: false, hi: null, hiIn: false }];

const cmpLo = (a, b) => (a.lo == null ? -1 : b.lo == null ? 1 : toNum(a.lo) - toNum(b.lo));

/** Знак сравнения: '>', '<', '\\ge', '\\le'. */
export const FLIP = { '>': '<', '<': '>', '\\ge': '\\le', '\\le': '\\ge' };
export const STRICT = { '>': '>', '<': '<', '\\ge': '>', '\\le': '<' };
export const LOOSE = { '>': '\\ge', '<': '\\le', '\\ge': '\\ge', '\\le': '\\le' };
const isStrict = (op) => op === '>' || op === '<';
const isUp = (op) => op === '>' || op === '\\ge';

/** p·x + q op c → луч. */
export function linSolve(p, q, op, c) {
  const b = rat((c.n - q * c.d), c.d * p); // (c − q)/p
  const o = p < 0 ? FLIP[op] : op;
  return isUp(o)
    ? [{ lo: b, loIn: !isStrict(o), hi: null, hiIn: false }]
    : [{ lo: null, loIn: false, hi: b, hiIn: !isStrict(o) }];
}

/** (x − r₁)(x − r₂) op 0, r₁ < r₂ (рациональные). */
export function quadSolve(r1, r2, op) {
  const inc = !isStrict(op);
  return isUp(op)
    ? [{ lo: null, loIn: false, hi: r1, hiIn: inc }, { lo: r2, loIn: inc, hi: null, hiIn: false }]
    : [{ lo: r1, loIn: inc, hi: r2, hiIn: inc }];
}

function meetPiece(a, b) {
  let lo, loIn, hi, hiIn;
  if (a.lo == null) { lo = b.lo; loIn = b.loIn; } else if (b.lo == null) { lo = a.lo; loIn = a.loIn; } else {
    const d = toNum(a.lo) - toNum(b.lo);
    if (d > 0) { lo = a.lo; loIn = a.loIn; } else if (d < 0) { lo = b.lo; loIn = b.loIn; } else { lo = a.lo; loIn = a.loIn && b.loIn; }
  }
  if (a.hi == null) { hi = b.hi; hiIn = b.hiIn; } else if (b.hi == null) { hi = a.hi; hiIn = a.hiIn; } else {
    const d = toNum(a.hi) - toNum(b.hi);
    if (d < 0) { hi = a.hi; hiIn = a.hiIn; } else if (d > 0) { hi = b.hi; hiIn = b.hiIn; } else { hi = a.hi; hiIn = a.hiIn && b.hiIn; }
  }
  if (lo != null && hi != null) {
    const d = toNum(hi) - toNum(lo);
    if (d < 0 || (d === 0 && !(loIn && hiIn))) return null;
  }
  return { lo, loIn, hi, hiIn };
}

/** Пересечение двух множеств. */
export function meet(A, B) {
  const out = [];
  for (const a of A) for (const b of B) { const m = meetPiece(a, b); if (m) out.push(m); }
  return out.sort(cmpLo);
}

/** Множество из ОДЗ { lo, hi } (строгие границы). */
export const fromOdz = ({ lo, hi }) => [{ lo: lo || null, loIn: false, hi: hi || null, hiIn: false }];

export function contains(set, x) {
  return set.some(p => (p.lo == null || x > toNum(p.lo) || (p.loIn && x === toNum(p.lo)))
    && (p.hi == null || x < toNum(p.hi) || (p.hiIn && x === toNum(p.hi))));
}

/** Запись множества: (−∞;\ 3] ∪ [5;\ +∞), {2}, ∅. */
export function setTex(set) {
  if (!set.length) return '\\varnothing';
  return set.map(p => {
    if (p.lo && p.hi && toNum(p.lo) === toNum(p.hi)) return `\\{${numTex(p.lo)}\\}`;
    const L = p.lo == null ? '(-\\infty' : `${p.loIn ? '[' : '('}${numTex(p.lo)}`;
    const H = p.hi == null ? '+\\infty)' : `${numTex(p.hi)}${p.hiIn ? ']' : ')'}`;
    return `${L};\\ ${H}`;
  }).join(' \\cup ');
}

/** То же множество с переключённой строгостью концов (ошибка «граница не та»). */
export const toggleEnds = (set) => set.map(p => ({ ...p, loIn: p.lo != null ? !p.loIn : false, hiIn: p.hi != null ? !p.hiIn : false }));
