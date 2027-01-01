// След точки: какую линию рисует M, пока K едет по своей прямой или
// окружности. Считается перебором положений K — строим только то, от чего
// зависит M, и запоминаем: чертёж пересчитывается при каждом движении мыши.

import { evaluateScene, opPointNames } from './scene';
import { dist, paramOnLine, distToLine, sub, len } from './vec2';
import { circumcircle } from './geometry';
import { prettyName } from './refs';

const SAMPLES = 180;
const CACHE_MAX = 40;
const cache = new Map();

/** Шаги, от которых зависит точка name. */
function dependencies(ops, name) {
  const need = new Set([name]);
  const out = [];
  for (let i = ops.length - 1; i >= 0; i--) {
    const op = ops[i];
    if (!op.name || !need.has(op.name)) continue;
    out.unshift(op);
    for (const n of opPointNames(op)) need.add(n);
  }
  return out;
}

/** Положения ведущей точки: шаг журнала с другим параметром. */
function driverSteps(op, model, size, wide) {
  if (op.type === 'pointOnCircle') {
    return Array.from({ length: SAMPLES + 1 }, (_, i) => ({ ...op, angle: (i * 360) / SAMPLES }));
  }
  const L = model.lineOf(op.ref);
  if (!L) return [];
  const unit = len(L.u);
  const now = op.d != null ? op.d / unit : Number(op.t);
  const inside = Array.isArray(op.ref) && !wide && now >= 0 && now <= 1;
  const [from, to] = inside ? [0, 1] : [(-4 * size) / unit, (4 * size) / unit];
  const n = inside ? SAMPLES : SAMPLES * 2;
  return Array.from({ length: n + 1 }, (_, i) => {
    const next = { ...op, t: from + ((to - from) * i) / n };
    delete next.d;
    delete next.ratio;
    return next;
  });
}

/** Непрерывные куски: разрыв — где точки нет или она прыгнула на другую ветвь. */
function split(points, size) {
  const steps = [];
  for (let i = 1; i < points.length; i++) if (points[i] && points[i - 1]) steps.push(dist(points[i], points[i - 1]));
  const typical = [...steps].sort((a, b) => a - b)[Math.floor(steps.length / 2)] || 0;
  const jump = Math.max(0.35 * size, 12 * typical);
  const paths = [];
  let cur = [];
  for (const p of points) {
    if (!p || (cur.length && dist(p, cur[cur.length - 1]) > jump)) {
      if (cur.length > 1) paths.push(cur);
      cur = [];
    }
    if (p) cur.push(p);
  }
  if (cur.length > 1) paths.push(cur);
  return paths;
}

/**
 * След точки of, пока едет точка by.
 * @param ops  — шаги до следа; @param opts.wide — ведущая идёт по всей прямой
 * @returns {{ paths } | { error }}
 */
export function tracePoint(ops, of, by, { size, wide = false }) {
  const P = prettyName;
  const deps = dependencies(ops, of);
  const at = deps.findIndex((o) => o.name === by);
  if (of === by || at < 0) return { error: `Точка ${P(of)} не зависит от ${P(by)} — следа не будет` };
  const driver = deps[at];
  if (!['pointOnLine', 'pointOnCircle'].includes(driver.type)) {
    return { error: `${P(by)} должна ехать по линии: поставьте её на отрезок, прямую или окружность` };
  }
  const plain = deps.map(({ id, note, labelHidden, ...o }) => o);
  // Само положение ведущей точки следа не меняет (важно лишь, внутри ли она отрезка).
  const model = evaluateScene({ ops: deps });
  const unit = driver.type === 'pointOnLine' ? len(model.lineOf(driver.ref)?.u || { x: 1, y: 0 }) : 1;
  const t = driver.d != null ? driver.d / unit : Number(driver.t);
  const { t: _t, d: _d, ratio: _r, angle: _a, ...fixed } = plain[at];
  const key = JSON.stringify([of, by, wide, t >= 0 && t <= 1, Math.round(size * 1e6), plain.map((o, i) => (i === at ? fixed : o))]);
  const hit = cache.get(key);
  if (hit) return hit;

  const points = driverSteps(driver, model, size, wide).map((op) => {
    const m = evaluateScene({ ops: deps.map((o, i) => (i === at ? op : o)) });
    return m.points[of]?.pos || null;
  });
  const known = points.filter(Boolean);
  const moved = known.length && known.some((p) => dist(p, known[0]) > 1e-6 * size);
  const res = moved ? { paths: split(points, size) }
    : { error: known.length ? `Точка ${P(of)} стоит на месте, пока едет ${P(by)}` : `Точка ${P(of)} не строится` };
  cache.set(key, res);
  if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
  return res;
}

/** Оставить от следа то, что рядом с чертежом (ветви уходят далеко). */
export function clipTrace(paths, center, radius) {
  return paths.flatMap((path) => split(path.map((p) => (dist(p, center) <= radius ? p : null)), radius * 2));
}

/** На что похож след: { kind: 'circle', c, r } | { kind: 'line' } | null. */
export function recognizeTrace(paths, size) {
  const pts = paths.flat();
  if (pts.length < 8) return null;
  const tol = 1e-5 * size;
  const a = pts[0];
  const far = pts.reduce((best, p) => (dist(p, a) > dist(best, a) ? p : best), a);
  if (pts.every((p) => distToLine(p, a, sub(far, a)) <= tol)) return { kind: 'line' };
  const mid = pts.reduce((best, p) => (Math.abs(paramOnLine(p, a, sub(far, a)) - 0.5) < Math.abs(paramOnLine(best, a, sub(far, a)) - 0.5) ? p : best), a);
  const C = circumcircle(a, mid, far);
  return C && pts.every((p) => Math.abs(dist(p, C.c) - C.r) <= tol) ? { kind: 'circle', ...C } : null;
}
