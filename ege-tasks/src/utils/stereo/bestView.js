// Подбор ракурса: сечение не «с ребра», точки не сливаются и не садятся на
// чужие рёбра. Чистая геометрия — без рендера, поэтому быстро и для всей работы.
import { cameraBasis } from './camera';
import { dot } from './vec3';

const YAWS = Array.from({ length: 31 }, (_, i) => 10 + 2 * i);
const PITCHES = Array.from({ length: 13 }, (_, i) => 12 + 2 * i);

const toSegment = (p, a, b) => {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = dx * dx + dy * dy;
  const t = len > 1e-12 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len)) : 0;
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
};
const space = (P, A, B) => { // расстояние от точки до отрезка в пространстве
  const d = { x: B.x - A.x, y: B.y - A.y, z: B.z - A.z };
  const v = { x: P.x - A.x, y: P.y - A.y, z: P.z - A.z };
  const t = Math.max(0, Math.min(1, dot(v, d) / Math.max(dot(d, d), 1e-12)));
  return Math.hypot(v.x - t * d.x, v.y - t * d.y, v.z - t * d.z);
};

/** Что важно видеть на чертеже: буквы, рёбра тела, сечения и заливки. */
function outline(model) {
  const size = Math.max(model.radius || 0, 1e-6);
  const points = model.pointOrder.filter((n) => !model.points[n].alias).map((n) => model.points[n].pos);
  const at = (n) => model.points[n]?.pos || model.body.vertices[n];
  const edges = (model.body.edges || []).map(([a, b]) => [at(a), at(b)]).filter(([a, b]) => a && b);
  // Точка и чужие рёбра: на своём ребре ей и положено лежать
  const apart = points.flatMap((p, i) => edges.filter(([a, b]) => space(p, a, b) > size * 0.02).map(([a, b]) => [i, a, b]));
  const polys = (model.polys || []).filter((p) => p.pts?.length >= 3).map((p) => p.pts);
  return { size, points, apart, polys };
}

/**
 * Насколько чертёж читается с этого ракурса; длины — в долях радиуса тела.
 * thin — самая узкая «ширина» сечения (0 — видно ребром).
 */
function measure({ size, points, apart, polys }, camera) {
  const { right, up } = cameraBasis(camera);
  const flat = (P) => ({ x: dot(P, right) / size, y: dot(P, up) / size });
  const dots = points.map(flat);
  let gap = Infinity;
  dots.forEach((a, i) => { for (let j = i + 1; j < dots.length; j += 1) gap = Math.min(gap, Math.hypot(a.x - dots[j].x, a.y - dots[j].y)); });
  let edge = Infinity;
  apart.forEach(([i, a, b]) => { edge = Math.min(edge, toSegment(dots[i], flat(a), flat(b))); });
  let thin = Infinity;
  polys.forEach((pts) => {
    const q = pts.map(flat);
    q.forEach((a, j) => {
      const b = q[(j + 1) % q.length];
      // ширина многоугольника поперёк стороны ab — до самой дальней вершины
      thin = Math.min(thin, Math.max(...q.map((p) => Math.abs((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)) / Math.max(Math.hypot(b.x - a.x, b.y - a.y), 1e-9))));
    });
  });
  return { gap, edge, thin };
}

const grade = ({ gap, edge, thin }) => 1.2 * Math.min(gap, 0.16) + 1.5 * Math.min(edge, 0.06) + Math.min(thin, 0.42);

/** Самая узкая ширина сечений с этого ракурса (доля радиуса тела). */
export const sectionWidth = (model, camera) => measure(outline(model), camera).thin;

/**
 * Лучший поворот сразу для нескольких чертежей (один пункт в разных вариантах):
 * по худшему из них, при равных — ближе к привычному ракурсу.
 * @returns {{ yaw: number, pitch: number } | null}
 */
export function bestView(models) {
  const outlines = models.filter(Boolean).map(outline);
  if (!outlines.length) return null;
  let best = null;
  YAWS.forEach((yaw) => PITCHES.forEach((pitch) => {
    const worst = Math.min(...outlines.map((o) => grade(measure(o, { yaw, pitch }))));
    const score = worst - 0.0018 * Math.abs(yaw - 24) - 0.0028 * Math.abs(pitch - 20);
    if (!best || score > best.score) best = { yaw, pitch, score };
  }));
  return { yaw: best.yaw, pitch: best.pitch };
}
