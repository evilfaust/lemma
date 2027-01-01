// Дуги, секторы и круговые сегменты. Углы — от оси X, в градусах.
export function arcSweep(start, end, clockwise = false) {
  const raw = clockwise ? start - end : end - start;
  const span = Math.abs(raw) >= 360 - 1e-9 ? 360 : ((raw % 360) + 360) % 360;
  return clockwise ? -span : span;
}

export function curvePoints(curve, count = 72) {
  const n = Math.max(2, Math.ceil(Math.abs(curve.sweep) / 360 * count));
  const pts = Array.from({ length: n + 1 }, (_, i) => {
    const a = (curve.start + curve.sweep * i / n) * Math.PI / 180;
    return { x: curve.c.x + curve.r * Math.cos(a), y: curve.c.y + curve.r * Math.sin(a) };
  });
  if (Math.abs(curve.sweep) >= 360 - 1e-9) return pts;
  return curve.region === 'sector' ? [curve.c, ...pts, curve.c] : curve.region === 'segment' ? [...pts, pts[0]] : pts;
}

/** SVG A-команды сохраняют точную окружность при любом масштабе печати. */
export function curvePath(curve, project, scale) {
  const at = (angle) => project({ x: curve.c.x + curve.r * Math.cos(angle * Math.PI / 180), y: curve.c.y + curve.r * Math.sin(angle * Math.PI / 180) });
  const a = at(curve.start);
  const center = project(curve.c);
  const xy = (p) => `${p.x.toFixed(3)} ${p.y.toFixed(3)}`;
  let path = curve.region === 'sector' && Math.abs(curve.sweep) < 360 - 1e-9 ? `M${xy(center)}L${xy(a)}` : `M${xy(a)}`;
  const parts = Math.ceil(Math.abs(curve.sweep) / 180);
  for (let i = 1; i <= parts; i++) {
    const end = at(curve.start + curve.sweep * i / parts);
    path += `A${(curve.r * scale).toFixed(3)} ${(curve.r * scale).toFixed(3)} 0 0 ${curve.sweep < 0 ? 1 : 0} ${xy(end)}`;
  }
  if (curve.region !== 'arc') path += 'Z';
  return path;
}

/** Направление из центра на точку, градусы. */
export const angleFrom = (c, p) => (Math.atan2(p.y - c.y, p.x - c.x) * 180) / Math.PI;

/**
 * Дуга между точками окружности: [A, B] — меньшая, [A, C, B] — проходящая
 * через C; other — другая дуга с теми же концами.
 * @param pts — координаты точек; @returns {{ start, end, clockwise }}
 */
export function arcSpan(c, pts, other = false) {
  const start = angleFrom(c, pts[0]);
  const end = angleFrom(c, pts[pts.length - 1]);
  const ccw = arcSweep(start, end);
  let clockwise = pts.length === 3 ? arcSweep(start, angleFrom(c, pts[1])) > ccw : ccw > 180 + 1e-6;
  if (other) clockwise = !clockwise;
  return { start, end, clockwise };
}
