import { clipPolygonBelow, insideBody } from './geometry';
import { centroid, dist, dot, mul, sub } from './vec3';

/** Сечения, разрезающие видимый выпуклый многогранник на две части. */
export function sectionCuts(model) {
  const body = model?.body;
  if (!body?.faces.length || body.parts || body.cells || body.meshEdges || body.sphere
      || model.hiddenBodies?.has(0)) return [];
  const eps = body.size * 1e-6;
  const cuts = [];
  for (const polygon of model.polys) {
    if (polygon.kind !== 'section' || !polygon.plane) continue;
    const { n, d } = polygon.plane;
    const distances = body.order.map((name) => dot(n, body.vertices[name]) - d);
    if (Math.min(...distances) < -eps && Math.max(...distances) > eps) cuts.push({ polygon, n, d });
  }
  return cuts;
}

function buildPart(model, polygon, plane, cap) {
  const body = model.body;
  const eps = body.size * 1e-6;
  const vertices = {};
  const order = [];
  const vertexAt = (pos) => {
    const existing = order.find((key) => dist(vertices[key], pos) <= eps * 10);
    if (existing) return existing;
    const key = `v${order.length}`;
    order.push(key);
    vertices[key] = pos;
    return key;
  };
  const capVerts = cap.map(vertexAt);
  const faces = body.faces.flatMap((face) => {
    const pts = clipPolygonBelow(face.verts.map((name) => body.vertices[name]), plane, eps);
    return pts.length >= 3 ? [{ ...face, verts: pts.map(vertexAt) }] : [];
  });
  faces.push({ ...plane, id: 'cut', verts: capVerts });
  const edges = new Map();
  // Грани разреза рисует сам многоугольник сечения, поэтому их рёбра
  // не дублируем обычными линиями тела.
  capVerts.forEach((a, i) => edges.set([a, capVerts[(i + 1) % capVerts.length]].sort().join('-'), null));
  for (const face of faces) {
    face.verts.forEach((a, i) => {
      const b = face.verts[(i + 1) % face.verts.length];
      const key = [a, b].sort().join('-');
      if (!edges.has(key)) edges.set(key, [a, b]);
    });
  }
  const lines = [...edges].flatMap(([id, edge]) => {
    if (!edge) return [];
    const [a, b] = edge.map((key) => vertices[key]);
    return [{ id, kind: 'edge', a, b, p: a, u: sub(b, a), step: -1 }];
  });
  const positions = Object.values(vertices);
  const center = centroid(positions);
  const radius = Math.max(...positions.map((pos) => dist(pos, center)));
  const partBody = { vertices, order, faces, center, size: body.size };
  const pointOrder = model.pointOrder.filter((name) => {
    const { pos, alias } = model.points[name];
    return !alias && insideBody(partBody, pos, eps)
      && faces.some(({ n, d }) => Math.abs(dot(n, pos) - d) <= eps);
  });
  return {
    body: partBody, center, radius, pointOrder, points: model.points, lines,
    polys: [{ ...polygon, pts: cap, step: -1 }],
  };
}

/** Две модели для просмотра. Координаты остаются в системе исходного тела. */
export function splitSection(model, { polygon, n, d }) {
  const parts = [
    buildPart(model, polygon, { n, d }, polygon.pts),
    buildPart(model, polygon, { n: mul(n, -1), d: -d }, [...polygon.pts].reverse()),
  ];
  // Общий начальный масштаб сохраняет пропорции относительных размеров.
  const radius = Math.max(...parts.map((part) => part.radius));
  return parts.map((part) => ({ ...part, radius }));
}
