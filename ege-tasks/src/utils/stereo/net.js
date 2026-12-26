// Развёртка: грани тела поворачиваются вокруг общих рёбер, пока не лягут в
// одну плоскость. Вместе с гранью едут точки, отрезки и следы сечений,
// которые на ней нарисованы. Отрезок, проведённый на развёртке, складывается
// обратно на поверхность — так видно кратчайший путь.
//
// Раскладка — дерево граней (planNet): каждая грань висит на соседней по
// общему ребру. «От основания» — боковые грани откидываются от нижней;
// «лентой» — боковая поверхность одной полосой (веером — у пирамиды и конуса),
// основания прицеплены к средней грани.

import {
  add, cross, dist, dot, mul, norm, sub, v3,
} from './vec3';
import { cameraFacing } from './camera';
import {
  clipToPolygon, looseModel, moveTraces, tracesOn,
} from './flat';

const facePts = (body, f) => f.pts3 || f.verts.map((v) => body.vertices[v]);

/** Можно ли развернуть: одно выпуклое тело с плоскими (или круглыми) гранями. */
export function canUnfold(model) {
  const b = model?.body;
  return !!(b?.faces?.length && !b.parts && !b.cells && !b.sphere && !model.hiddenBodies?.has(0) && netVariants(b).length);
}

// --- жёсткие движения: { m: [образы осей], o } ---------------------------------

const ID = { m: [v3(1, 0, 0), v3(0, 1, 0), v3(0, 0, 1)], o: v3(0, 0, 0) };
const turn = (T, u) => add(add(mul(T.m[0], u.x), mul(T.m[1], u.y)), mul(T.m[2], u.z));
const move = (T, p) => add(T.o, turn(T, p));
const back = (T, p) => { const q = sub(p, T.o); return v3(dot(q, T.m[0]), dot(q, T.m[1]), dot(q, T.m[2])); };
const after = (T, R) => ({ m: R.m.map((e) => turn(T, e)), o: move(T, R.o) });

/** Поворот на угол a вокруг прямой через p вдоль k (|k| = 1). */
function rotation(p, k, a) {
  const c = Math.cos(a);
  const s = Math.sin(a);
  const rot = (u) => add(add(mul(u, c), mul(cross(k, u), s)), mul(k, dot(k, u) * (1 - c)));
  return { m: ID.m.map(rot), o: sub(p, rot(p)) };
}

// --- раскладка граней ----------------------------------------------------------

/** Соседство граней по общему ребру: [{ to, p, q }] для каждой. */
function neighbours(polys, eps) {
  const key = (p) => [p.x, p.y, p.z].map((x) => Math.round(x / eps)).join(',');
  const edges = new Map();
  const near = polys.map(() => []);
  polys.forEach((pts, i) => pts.forEach((p, k) => {
    const q = pts[(k + 1) % pts.length];
    const id = [key(p), key(q)].sort().join('|');
    const other = edges.get(id);
    if (other == null) { edges.set(id, i); return; }
    if (other === i) return;
    near[i].push({ to: other, p, q });
    near[other].push({ to: i, p, q });
  }));
  return near;
}

/** Дерево вширь от корня; allowed(i, j) — можно ли прицепить грань j к i. */
function spread(near, root, allowed = () => true) {
  const links = [];
  const seen = new Set([root]);
  const queue = [root];
  while (queue.length) {
    const i = queue.shift();
    for (const e of near[i]) {
      if (seen.has(e.to) || !allowed(i, e.to)) continue;
      seen.add(e.to);
      links.push({ face: e.to, parent: i, p: e.p, q: e.q });
      queue.push(e.to);
    }
  }
  return links.length === near.length - 1 ? links : null;
}

/** Боковые грани по кругу, начиная от ребра при вершине A; null — не кольцо. */
function sideRing(body, polys, near, isSide) {
  const sides = polys.map((_, i) => i).filter(isSide);
  if (sides.length < 3) return null;
  const linked = (i) => near[i].filter((e) => isSide(e.to));
  if (sides.some((i) => linked(i).length !== 2)) return null;
  const A = body.vertices[body.revolution ? 'A' : body.order[0]] || polys[sides[0]][0];
  const at = (p) => dist(p, A) <= body.size * 1e-3;
  const start = sides.find((i) => polys[i].some(at)) ?? sides[0];
  // Разрез — по ребру из A: идём в другую сторону
  const [e1, e2] = linked(start);
  const ring = [start, at(e1.p) || at(e1.q) ? e2.to : e1.to];
  while (ring.length < sides.length) {
    const next = linked(ring.at(-1)).find((e) => !ring.includes(e.to));
    if (!next) return null;
    ring.push(next.to);
  }
  return ring;
}

/** Грани на плоскости не накладываются (разделяющая ось, выпуклые). */
function overlaps(flat, tol) {
  const apart = (A, B) => A.some((p, i) => {
    const q = A[(i + 1) % A.length];
    const nx = q.y - p.y;
    const ny = p.x - q.x;
    const L = Math.hypot(nx, ny) || 1;
    const span = (P) => P.map((v) => (v.x * nx + v.y * ny) / L);
    const a = span(A);
    const b = span(B);
    return Math.max(...a) <= Math.min(...b) + tol || Math.max(...b) <= Math.min(...a) + tol;
  });
  for (let i = 0; i < flat.length; i += 1) {
    for (let j = 0; j < i; j += 1) if (!apart(flat[i], flat[j]) && !apart(flat[j], flat[i])) return true;
  }
  return false;
}

function buildPlan(body, polys, links, root, kind) {
  const n0 = body.faces[root].n;
  const hinges = links.map((l) => {
    const nc = body.faces[l.face].n;
    const np = body.faces[l.parent].n;
    const k = cross(nc, np);
    const s = Math.hypot(k.x, k.y, k.z);
    return { ...l, axis: s > 1e-9 ? mul(k, 1 / s) : null, angle: Math.atan2(s, dot(nc, np)) };
  });
  const plan = { kind, root, n: n0, hinges, polys };
  plan.flat = placements(plan, 1);
  const e1 = norm(sub(polys[root][1], polys[root][0]));
  const e2 = cross(n0, e1);
  const o = polys[root][0];
  plan.to2 = (P) => ({ x: dot(sub(P, o), e1), y: dot(sub(P, o), e2) });
  plan.from2 = (v) => add(o, add(mul(e1, v.x), mul(e2, v.y)));
  plan.flat2 = polys.map((pts, i) => pts.map((p) => plan.to2(move(plan.flat[i], p))));
  return plan;
}

/** Положение каждой грани при доле разворота t: 0 — тело, 1 — плоская развёртка. */
function placements(plan, t) {
  const T = plan.polys.map(() => null);
  T[plan.root] = ID;
  for (const h of plan.hinges) {
    T[h.face] = h.axis ? after(T[h.parent], rotation(h.p, h.axis, h.angle * t)) : T[h.parent];
  }
  return T;
}

const cache = new WeakMap();

/** Развёртки тела: [{ key, label, plan }] — только те, где грани не налезают друг на друга. */
export function netVariants(body) {
  if (cache.has(body)) return cache.get(body);
  const out = [];
  const polys = body.faces.map((f) => facePts(body, f));
  const near = neighbours(polys, body.size * 1e-6);
  const level = (i) => Math.abs(body.faces[i].n.z) > 1 - 1e-6;
  const isSide = body.revolution ? (i) => body.faces[i].surface === 'side' : (i) => !level(i);
  const good = (links, root, kind) => {
    if (!links) return null;
    const plan = buildPlan(body, polys, links, root, kind);
    return overlaps(plan.flat2, body.size * 1e-5) ? null : plan;
  };
  if (!body.revolution) {
    const roots = polys.map((_, i) => i).sort((i, j) => body.faces[i].n.z - body.faces[j].n.z);
    for (const root of roots) {
      const plan = good(spread(near, root), root, 'star');
      if (plan) { out.push({ key: 'star', label: level(root) ? 'От основания' : 'Крестом', plan }); break; }
    }
  }
  const ring = sideRing(body, polys, near, isSide);
  if (ring) {
    const place = new Map(ring.map((f, i) => [f, i]));
    const root = ring[Math.floor((ring.length - 1) / 2)];
    const plan = good(spread(near, root, (i, j) => (place.has(i) && place.has(j)
      ? Math.abs(place.get(i) - place.get(j)) === 1
      : i === root)), root, 'strip');
    if (plan) out.push({ key: 'strip', label: 'Боковые грани лентой', plan });
  }
  cache.set(body, out);
  return out;
}

/** Взгляд прямо на развёртку: «от основания» — изнутри, как раскрытая коробка; лента — снаружи. */
export function netCamera(plan, zoom = 1) {
  if (plan.n.z < -1 + 1e-6) return { yaw: 0, pitch: 90, zoom };
  const cam = cameraFacing(plan.n);
  if (Math.abs(plan.n.z) > 1 - 1e-6) return { yaw: 0, pitch: 90, zoom };
  const down = plan.n.z < 0;
  return {
    yaw: (Math.atan2(plan.n.x, -plan.n.y) * 180) / Math.PI,
    pitch: down ? -cam.pitch : cam.pitch,
    zoom,
  };
}

const stamp = (p, eps) => `${Math.round(p.x / eps)},${Math.round(p.y / eps)}`;

/**
 * Что лежит на развёртке — один раз на модель и раскладку: точки (копия на
 * каждом разрезанном ребре) и линии каждой грани в координатах тела.
 */
export function netContent(model, plan) {
  const { body } = model;
  // У тела вращения грани — 48 плоских полосок: точка поверхности чуть снаружи
  const tol = body.size * (body.revolution ? 4e-3 : 1e-6);
  const eps = body.size * 1e-4;
  const once = new Set();
  const fresh = (id) => !once.has(id) && once.add(id);
  const dots = [];
  const faces = plan.polys.map((pts, i) => {
    const { n, d } = body.faces[i];
    const flatOf = (P) => stamp(plan.to2(move(plan.flat[i], P)), eps);
    const flush = (P) => (body.revolution ? sub(P, mul(n, dot(n, P) - d)) : P);
    const tr = tracesOn(model, { pts, n, d }, { tol });
    const pair = (o) => [flatOf(o.a), flatOf(o.b)].sort().join('|');
    tr.lines = tr.lines.filter((l) => fresh(`l:${l.id}:${pair(l)}`)).map((l) => ({ ...l, id: `${l.id}@${i}`, a: flush(l.a), b: flush(l.b) }));
    tr.lengthMarks = tr.lengthMarks.filter((m) => fresh(`m:${m.id}:${pair(m)}`)).map((m) => ({ ...m, id: `${m.id}@${i}` }));
    for (const k of ['fills', 'marks', 'arcs']) tr[k] = tr[k].map((m) => ({ ...m, id: `${m.id}@${i}` }));
    for (const name of tr.points) {
      const pos = flush(model.points[name].pos);
      if (body.revolution
        ? dots.some((q) => q.name === name && dist(q.flat, move(plan.flat[i], pos)) < body.size * 0.01)
        : !fresh(`p:${name}:${flatOf(pos)}`)) continue;
      dots.push({ key: `${name}#${i}`, name, face: i, pos, flat: move(plan.flat[i], pos) });
    }
    return tr;
  });
  return { dots, faces };
}

/**
 * Отрезок между двумя точками развёртки: куски по граням (в координатах тела)
 * и длина. whole = false — отрезок выходит за развёртку, по поверхности так
 * не пройти.
 */
export function netPath(model, plan, content, keys) {
  const [A, B] = keys.map((k) => content.dots.find((d) => d.key === k));
  if (!A || !B) return null;
  const length = dist(A.flat, B.flat);
  const tol = model.body.size * 1e-6;
  const [a, b] = [plan.to2(A.flat), plan.to2(B.flat)];
  const pieces = [];
  const spans = [];
  plan.flat2.forEach((poly, i) => {
    for (const [t0, t1] of clipToPolygon(a, b, poly, tol)) {
      spans.push([t0, t1]);
      const at = (t) => back(plan.flat[i], add(A.flat, mul(sub(B.flat, A.flat), t)));
      pieces.push({ face: i, a: at(t0), b: at(t1) });
    }
  });
  spans.sort((x, y) => x[0] - y[0]);
  let end = 0;
  for (const [t0, t1] of spans) { if (t0 > end + 1e-4) break; end = Math.max(end, t1); }
  return { from: A.name, to: B.name, length, pieces, whole: end > 1 - 1e-4 };
}

/** Модель кадра: тело, развёрнутое на долю t. */
export function netModel(model, plan, content, t, path = null) {
  const { body } = model;
  const T = placements(plan, t);
  const smooth = !!body.revolution;
  const parts = {
    lines: [], polys: [], points: {}, pointOrder: [], lengthMarks: [], marks: [], arcs: [],
  };
  const all = [];
  const sheets = [];
  const hinge = new Set(plan.hinges.map((h) => [h.face, h.parent].sort((x, y) => x - y).join('-')));
  const near = neighbours(plan.polys, body.size * 1e-6);
  const same = (e, p, q) => (dist(e.p, p) + dist(e.q, q) < body.size * 1e-6) || (dist(e.p, q) + dist(e.q, p) < body.size * 1e-6);
  plan.polys.forEach((pts, i) => {
    const pos = (P) => move(T[i], P);
    const dir = (u) => turn(T[i], u);
    const moved = pts.map(pos);
    all.push(...moved);
    const n = dir(body.faces[i].n);
    if (!smooth) parts.polys.push({ id: `net:${i}`, kind: 'net', pts: moved, step: -1 });
    if (!smooth || t < 1e-3) sheets.push({ id: `net:${i}`, pts: moved, n, d: dot(n, moved[0]) });
    pts.forEach((p, k) => {
      const q = pts[(k + 1) % pts.length];
      const e = near[i].find((x) => same(x, p, q));
      const fold = e && hinge.has([i, e.to].sort((x, y) => x - y).join('-'));
      const round = smooth && e && body.faces[i].surface === 'side' && body.faces[e.to].surface === 'side';
      // Сгиб рисуем один раз и тонко; у гладкой поверхности сгибов нет
      if (fold && (round || e.to < i)) return;
      if (round && t < 1e-3) return;
      const a = moved[k];
      const b = moved[(k + 1) % moved.length];
      parts.lines.push({
        id: `net:${i}:${k}`, kind: fold && !smooth && t > 1e-3 ? 'ext' : 'edge', color: '#1f2937', a, b, p: a, u: sub(b, a), step: -1, noPick: true,
      });
    });
    const tr = moveTraces(content.faces[i], pos, dir);
    parts.polys.push(...tr.fills);
    for (const k of ['lines', 'lengthMarks', 'marks', 'arcs']) parts[k].push(...tr[k]);
  });
  const placed = [];
  for (const d of content.dots) {
    const pos = move(T[d.face], d.pos);
    // Сложенное тело: копии одной вершины сошлись — буква одна
    if (placed.some((q) => q.name === d.name && dist(q.pos, pos) < body.size * 0.02)) continue;
    placed.push({ name: d.name, pos });
    parts.points[d.key] = { ...model.points[d.name], pos, label: d.name, part: undefined, coords: undefined };
    parts.pointOrder.push(d.key);
  }
  (path?.pieces || []).forEach((pc, k) => {
    const a = move(T[pc.face], pc.a);
    const b = move(T[pc.face], pc.b);
    parts.lines.push({
      id: `path:${k}`, kind: 'segment', color: '#dc2626', painted: true, a, b, p: a, u: sub(b, a), step: -1, noPick: true,
    });
  });
  const out = looseModel(parts, all, body.size);
  return t < 1 - 1e-6 ? { ...out, sheets } : out;
}
