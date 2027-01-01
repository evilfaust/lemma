import { FIGURE_KINDS, figurePoints, isAngleParam, normalizeFigureSpec } from './figures';

export function validFigureSpec(spec) {
  const def = FIGURE_KINDS[spec?.kind];
  if (!def || ['empty', 'circle', 'triangle', 'quad'].includes(spec.kind)) return false;
  for (const p of def.params) {
    const value = spec[p.key];
    if (!Number.isFinite(value) || value <= 0 || (isAngleParam(p.key) && value >= 180)) return false;
    if (p.int && (!Number.isInteger(value) || value < p.min || value > p.max)) return false;
  }
  return !!figurePoints(spec);
}

export function constrainedFigure(scene, name) {
  return scene.ops.find((o) => o.type === 'polygon' && o.figure && o.pts.includes(name)) || null;
}

// Восстанавливаем локальную систему фигуры по её вершинам. Она сохраняет
// поворот и отражение при изменении размеров; координаты остаются обычными.
function frameFor(scene, polygon) {
  const base = figurePoints(polygon.figure);
  const points = polygon.pts.map((n) => scene.ops.find((o) => o.type === 'point' && o.name === n));
  if (!base || points.some((p) => !p)) return null;
  const [x0, y0] = base[0];
  for (let i = 1; i < base.length; i++) for (let j = i + 1; j < base.length; j++) {
    const ux = base[i][0] - x0; const uy = base[i][1] - y0;
    const vx = base[j][0] - x0; const vy = base[j][1] - y0;
    const det = ux * vy - uy * vx;
    if (Math.abs(det) < 1e-10) continue;
    const a = { x: points[i].x - points[0].x, y: points[i].y - points[0].y };
    const b = { x: points[j].x - points[0].x, y: points[j].y - points[0].y };
    const X = { x: (a.x * vy - b.x * uy) / det, y: (a.y * vy - b.y * uy) / det };
    const Y = { x: (b.x * ux - a.x * vx) / det, y: (b.y * ux - a.y * vx) / det };
    const determinant = X.x * Y.y - X.y * Y.x;
    if (Math.abs(determinant) < 1e-12) return null;
    return {
      base, points, X, Y,
      project: ([x, y]) => ({ x: points[0].x + X.x * (x - x0) + Y.x * (y - y0), y: points[0].y + X.y * (x - x0) + Y.y * (y - y0) }),
      unproject: (p) => {
        const dx = p.x - points[0].x; const dy = p.y - points[0].y;
        return [x0 + (dx * Y.y - dy * Y.x) / determinant, y0 + (dy * X.x - dx * X.y) / determinant];
      },
    };
  }
  return null;
}

/** Метаданные не должны связывать координаты, которые вручную изменили в тексте. */
export function figureMatches(scene, polygon, spec) {
  if (!validFigureSpec(spec)) return false;
  const frame = frameFor(scene, { ...polygon, figure: spec });
  if (!frame) return false;
  const { X, Y } = frame;
  if (Math.abs(Math.hypot(X.x, X.y) - 1) > 0.001 || Math.abs(Math.hypot(Y.x, Y.y) - 1) > 0.001 || Math.abs(X.x * Y.x + X.y * Y.y) > 0.001) return false;
  return frame.base.every((point, i) => {
    const p = frame.project(point); const q = frame.points[i];
    return Math.hypot(p.x - q.x, p.y - q.y) <= 0.001 * Math.max(1, Math.hypot(q.x - frame.points[0].x, q.y - frame.points[0].y));
  });
}

export function setFigureSpec(scene, opId, spec) {
  if (!validFigureSpec(spec)) return { error: 'Проверьте размеры фигуры и неравенство треугольника; угол должен быть между 0° и 180°' };
  const polygon = scene.ops.find((o) => o.id === opId);
  if (!polygon?.figure) return { error: 'У фигуры нет связанных размеров' };
  const frame = frameFor(scene, polygon);
  const nextPoints = figurePoints(spec);
  if (!frame || nextPoints.length !== polygon.pts.length) return { error: 'Не удалось восстановить систему координат фигуры' };
  const positions = new Map(polygon.pts.map((n, i) => [n, frame.project(nextPoints[i])]));
  return { scene: { ...scene, ops: scene.ops.map((op) => op.id === opId ? { ...op, figure: normalizeFigureSpec(spec) }
    : op.type === 'point' && positions.has(op.name) ? { ...op, ...positions.get(op.name) } : op) } };
}

/** Перетаскивание вершины сохраняет тип фигуры и пересчитывает её размеры. */
export function moveConstrainedPoint(scene, name, position) {
  const polygon = constrainedFigure(scene, name);
  if (!polygon) return null;
  const frame = frameFor(scene, polygon);
  if (!frame) return scene;
  const index = polygon.pts.indexOf(name);
  const anchorIndex = (index + Math.floor(polygon.pts.length / 2)) % polygon.pts.length;
  const anchor = frame.points[anchorIndex];
  const point = frame.points[index];
  const spec = { ...polygon.figure };
  let transform;
  if (spec.kind === 'rectangle') {
    const to = frame.unproject(position); const a = frame.base[anchorIndex]; const p = frame.base[index];
    const sx = (to[0] - a[0]) / (p[0] - a[0]); const sy = (to[1] - a[1]) / (p[1] - a[1]);
    if (!Number.isFinite(sx + sy) || Math.abs(sx * sy) < 1e-7) return scene;
    transform = (_, i) => frame.project([a[0] + (frame.base[i][0] - a[0]) * sx, a[1] + (frame.base[i][1] - a[1]) * sy]);
    spec.a *= Math.abs(sx); spec.b *= Math.abs(sy);
  } else {
    const ux = point.x - anchor.x; const uy = point.y - anchor.y;
    const vx = position.x - anchor.x; const vy = position.y - anchor.y;
    const denom = ux * ux + uy * uy;
    const c = (vx * ux + vy * uy) / denom; const s = (vy * ux - vx * uy) / denom;
    const scale = Math.hypot(c, s);
    if (!Number.isFinite(scale) || scale < 1e-5) return scene;
    transform = (p) => ({ x: anchor.x + c * (p.x - anchor.x) - s * (p.y - anchor.y), y: anchor.y + s * (p.x - anchor.x) + c * (p.y - anchor.y) });
    for (const k of ['a', 'b', 'c', 'd', 'h', 'r']) if (spec[k] != null) spec[k] *= scale;
  }
  const positions = new Map(polygon.pts.map((n, i) => [n, transform(frame.points[i], i)]));
  return { ...scene, ops: scene.ops.map((op) => op.id === polygon.id ? { ...op, figure: spec }
    : op.type === 'point' && positions.has(op.name) ? { ...op, ...positions.get(op.name) } : op) };
}
