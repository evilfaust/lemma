// Вынос плоскости: грань или сечение отдельным плоским чертежом рядом с
// телом — в натуральной форме, со всеми точками, отрезками и пометками,
// которые лежат в этой плоскости. Здесь же — «что нарисовано на куске
// плоскости» (tracesOn): тем же пользуется развёртка (net.js).
//
// Результат — обычная модель для renderStereo: фигура лежит в z = 0, смотреть
// на неё строго сверху (FLAT_CAMERA). В журнал и в эфир ничего не пишется.

import {
  add, cross, dist, dot, lerp, mul, norm, sub, v3,
} from './vec3';
import { cameraBasis, DEFAULT_CAMERA } from './camera';
import { prettyName } from './bodies';
import { describeOp } from './commands';
import { STEREO_COLORS } from './render';

export const FLAT_CAMERA = Object.freeze({ yaw: 0, pitch: 90, zoom: 1 });

/** Нормаль многоугольника (Ньюэлл); нулевой длины — вырожден. */
export function polygonNormal(pts) {
  const n = v3(0, 0, 0);
  pts.forEach((a, i) => {
    const b = pts[(i + 1) % pts.length];
    n.x += (a.y - b.y) * (a.z + b.z);
    n.y += (a.z - b.z) * (a.x + b.x);
    n.z += (a.x - b.x) * (a.y + b.y);
  });
  return norm(n);
}

/** Плоские координаты внутри куска плоскости { pts, n }. */
function planeBasis({ pts, n }) {
  const e1 = norm(sub(pts[1], pts[0]));
  const e2 = cross(n, e1);
  return (P) => ({ x: dot(sub(P, pts[0]), e1), y: dot(sub(P, pts[0]), e2) });
}

const distToSide = (p, a, b) => {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const L = dx * dx + dy * dy;
  const t = L > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L)) : 0;
  return Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t);
};

/** Точка внутри многоугольника или на его границе (с допуском). */
export function insidePolygon(p, poly, tol) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i, i += 1) {
    const a = poly[i];
    const b = poly[j];
    if (distToSide(p, a, b) <= tol) return true;
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** Куски отрезка ab внутри многоугольника (не обязательно выпуклого): [[t0, t1], …]. */
export function clipToPolygon(a, b, poly, tol) {
  const L = Math.hypot(b.x - a.x, b.y - a.y);
  if (L <= tol) return [];
  const cuts = [0, 1];
  const d = { x: b.x - a.x, y: b.y - a.y };
  poly.forEach((p, i) => {
    const q = poly[(i + 1) % poly.length];
    const e = { x: q.x - p.x, y: q.y - p.y };
    const den = d.x * e.y - d.y * e.x;
    if (Math.abs(den) < 1e-12) {
      // сторона вдоль отрезка: режем в её концах
      for (const v of [p, q]) cuts.push(((v.x - a.x) * d.x + (v.y - a.y) * d.y) / (L * L));
      return;
    }
    cuts.push(((p.x - a.x) * e.y - (p.y - a.y) * e.x) / den);
  });
  const ts = [...new Set(cuts.filter((t) => t >= 0 && t <= 1))].sort((x, y) => x - y);
  const out = [];
  for (let i = 0; i + 1 < ts.length; i += 1) {
    const [t0, t1] = [ts[i], ts[i + 1]];
    if ((t1 - t0) * L <= tol) continue;
    const m = (t0 + t1) / 2;
    if (!insidePolygon({ x: a.x + d.x * m, y: a.y + d.y * m }, poly, tol)) continue;
    const last = out[out.length - 1];
    if (last && (t0 - last[1]) * L <= 2 * tol) last[1] = t1;
    else out.push([t0, t1]);
  }
  return out;
}

const cutRanges = (ranges, t0, t1) => (ranges || [])
  .map((r) => ({ ...r, t0: Math.max(0, (r.t0 - t0) / (t1 - t0)), t1: Math.min(1, (r.t1 - t0) / (t1 - t0)) }))
  .filter((r) => r.t1 - r.t0 > 1e-6);

/**
 * Всё, что нарисовано на куске плоскости { pts, n, d }: точки, линии (по его
 * границам), следы других сечений, закраски, пометки. Координаты — прежние.
 * @param skipBase — id сечения, которое само и есть этот кусок
 * @param whole — вся плоскость: без обрезки по границам куска
 */
export function tracesOn(model, piece, { tol, skipBase = null, whole = false } = {}) {
  const { pts, n, d } = piece;
  const to2 = planeBasis(piece);
  const poly = pts.map(to2);
  const onPlane = (P) => Math.abs(dot(n, P) - d) <= tol;
  const has = (P) => onPlane(P) && (whole || insidePolygon(to2(P), poly, tol));
  const flatDir = (u) => Math.abs(dot(n, norm(u))) <= 1e-6;
  const lines = [];
  const pushLine = (o, a, b) => {
    if (!onPlane(a) || !onPlane(b)) return;
    (whole ? [[0, 1]] : clipToPolygon(to2(a), to2(b), poly, tol)).forEach(([t0, t1], i) => {
      lines.push({
        ...o, id: i ? `${o.id}~${i}` : o.id, a: lerp(a, b, t0), b: lerp(a, b, t1), noPick: true,
        colorRanges: cutRanges(o.colorRanges, t0, t1), hideRanges: cutRanges(o.hideRanges, t0, t1),
        arrow: !!o.arrow && t1 > 1 - 1e-6,
      });
    });
  };
  for (const o of model.lines) {
    if (o.kind === 'axis') continue;
    // Контур куска рисуется отдельно; ребро тела нужно, только если выделено цветом
    if (o.kind === 'edge' && !o.color && !o.colorRanges?.length) continue;
    pushLine(o, o.a, o.b);
  }
  for (const c of model.circles || []) {
    c.pts.forEach((a, i) => pushLine({ id: `${c.id}:c${i}`, kind: 'segment', step: c.step, color: c.color }, a, c.pts[(i + 1) % c.pts.length]));
  }
  const fills = [];
  for (const pg of model.polys) {
    if ((pg.base || pg.id) === skipBase) continue;
    if (pg.kind === 'fill' && pg.pts.every(has)) { fills.push(pg); continue; }
    if (pg.kind !== 'section' || pg.pts.every(onPlane)) continue;
    pg.pts.forEach((a, i) => {
      if (pg.skip?.includes(i)) return;
      pushLine({ id: `${pg.id}:e${i}`, kind: 'section', step: pg.step, color: pg.color || STEREO_COLORS.section }, a, pg.pts[(i + 1) % pg.pts.length]);
    });
  }
  return {
    lines,
    fills,
    points: model.pointOrder.filter((name) => !model.points[name].alias && has(model.points[name].pos)),
    lengthMarks: (model.lengthMarks || []).filter((m) => has(m.a) && has(m.b)),
    marks: (model.marks || []).filter((m) => has(m.at) && flatDir(m.a) && flatDir(m.b)),
    arcs: (model.arcs || []).filter((m) => has(m.at) && flatDir(m.u) && flatDir(m.v)),
  };
}

/** Перенести найденное на куске: pos — точки, dir — направления. */
export function moveTraces(tr, pos, dir) {
  return {
    lines: tr.lines.map((l) => ({ ...l, a: pos(l.a), b: pos(l.b), p: pos(l.a), u: dir(sub(l.b, l.a)) })),
    fills: tr.fills.map((pg) => ({ ...pg, pts: pg.pts.map(pos) })),
    lengthMarks: tr.lengthMarks.map((m) => ({ ...m, a: pos(m.a), b: pos(m.b) })),
    marks: tr.marks.map((m) => ({ ...m, at: pos(m.at), a: dir(m.a), b: dir(m.b) })),
    arcs: tr.arcs.map((m) => ({ ...m, at: pos(m.at), u: dir(m.u), v: dir(m.v) })),
  };
}

/** Модель без тела: только переданное (вынос и развёртка). */
export function looseModel(parts, allPts, size) {
  const lo = v3(Infinity, Infinity, Infinity);
  const hi = v3(-Infinity, -Infinity, -Infinity);
  for (const p of allPts) {
    for (const k of ['x', 'y', 'z']) { lo[k] = Math.min(lo[k], p[k]); hi[k] = Math.max(hi[k], p[k]); }
  }
  const center = mul(add(lo, hi), 0.5);
  return {
    body: { spec: { kind: 'space' }, vertices: {}, order: [], edges: [], faces: [], center, size },
    circles: [], texts: [], sheets: [], steps: [], opsById: {}, frames: [],
    ...parts,
    center,
    radius: Math.max(...allPts.map((p) => dist(p, center)), size * 1e-3),
  };
}

const hiddenPart = (model, part) => !!model.hiddenBodies?.has(part || 0);

function faceTitle(face) {
  if (face.verts) {
    // Обход грани — снаружи; нижнее основание читаем сверху: ABCD, а не DCBA
    const names = face.n.z < -0.9 ? [...face.verts].reverse() : face.verts;
    return `Грань ${names.map(prettyName).join('')}`;
  }
  return `Круг с центром ${prettyName(face.center)}`;
}

/**
 * Что можно вынести: сечения и плоскости (последнее построенное — первым),
 * потом плоские грани. [{ key, label, section }]
 */
export function flatTargets(model) {
  const out = [];
  const seen = new Set();
  for (const pg of model.polys) {
    const base = pg.base || pg.id;
    if (!['section', 'plane', 'sheet', 'fill'].includes(pg.kind) || pg.pts.length < 3 || seen.has(base)) continue;
    seen.add(base);
    const op = model.opsById[base];
    out.unshift({ key: `poly:${base}`, label: op ? describeOp(op, model.opsById) : 'Сечение', section: true });
  }
  for (const f of model.body.faces || []) {
    if (hiddenPart(model, f.part) || !(f.verts || f.surface === 'disk')) continue;
    out.push({ key: `face:${f.id}`, label: faceTitle(f), section: false });
  }
  return out;
}

/** Клик инструмента «Вынести»: попадание → ключ выноса; null — не плоскость. */
export function flatKeyOf(model, target) {
  const key = target?.kind === 'poly'
    ? `poly:${model.polys.find((p) => p.id === target.id)?.base || target.id}`
    : `face:${target?.id}`;
  return flatTargets(model).some((t) => t.key === key) ? key : null;
}

/** Куски плоскости по ключу: у невыпуклого тела их может быть несколько. */
function piecesOf(model, key) {
  const id = String(key).replace(/^(poly|face):/, '');
  if (key.startsWith('face:')) {
    const f = model.body.faces.find((x) => x.id === id);
    if (!f || hiddenPart(model, f.part)) return [];
    return [{ pts: f.pts3 || f.verts.map((v) => model.body.vertices[v]), n: f.n, face: f }];
  }
  return model.polys.filter((p) => (p.base || p.id) === id && p.pts.length >= 3)
    .map((pg) => ({ pts: pg.pts, n: polygonNormal(pg.pts), pg }));
}

/**
 * Плоский чертёж выбранной плоскости; null — её больше нет.
 * Верх листа — вверх по самой плоскости: ребро основания ложится вниз, как
 * рисуют выносной чертёж в тетради. Грань видна снаружи, сечение — с той
 * стороны, с какой его видно «как в учебнике», горизонтальное — сверху.
 *
 * whole — вся плоскость: точки и прямые, которые лежат в ней за пределами
 * грани (пересечения продолжений, следы), — на них и держатся построения.
 * outside в ответе — за гранью что-то есть (вся плоскость ≠ одна грань).
 */
export function flatModel(model, key, { whole = true } = {}) {
  const pieces = key ? piecesOf(model, key) : [];
  if (!pieces.length) return null;
  const { size } = model.body;
  const tol = size * 1e-6;
  let { n } = pieces[0];
  if (!(dot(n, n) > 0.5)) return null;
  const level = Math.abs(n.z) > 1 - 1e-9;
  if (level ? n.z < 0 : !pieces[0].face && dot(n, cameraBasis(DEFAULT_CAMERA).toViewer) < 0) n = mul(n, -1);
  const up = level ? v3(0, 1, 0) : norm(sub(v3(0, 0, 1), mul(n, n.z)));
  const right = cross(up, n);
  const o = pieces[0].pts[0];
  const dir = (u) => v3(dot(u, right), dot(u, up), 0);
  const pos = (P) => dir(sub(P, o));

  const parts = {
    lines: [], polys: [], points: {}, pointOrder: [], lengthMarks: [], marks: [], arcs: [],
  };
  const all = [];
  pieces.forEach(({ pts, face, pg }, i) => {
    const flat = pts.map(pos);
    all.push(...flat);
    const piece = { pts, n: polygonNormal(pts) };
    piece.d = dot(piece.n, pts[0]);
    // Вся плоскость у кусков общая — собираем её один раз
    if (!whole || i === 0) {
      const tr = tracesOn(model, piece, { tol, whole, skipBase: pg ? pg.base || pg.id : null });
      const moved = moveTraces(tr, pos, dir);
      parts.polys.push(...moved.fills);
      for (const k of ['lines', 'lengthMarks', 'marks', 'arcs']) parts[k].push(...moved[k]);
      for (const name of tr.points) {
        if (parts.points[name]) continue;
        parts.points[name] = { ...model.points[name], pos: pos(model.points[name].pos), part: undefined };
        parts.pointOrder.push(name);
      }
    }
    if (pg) parts.polys.push({ ...pg, kind: 'section', color: pg.color || (pg.kind === 'plane' ? STEREO_COLORS.plane : pg.kind === 'sheet' ? STEREO_COLORS.sheet : undefined), pts: flat });
    else {
      flat.forEach((a, k) => {
        const b = flat[(k + 1) % flat.length];
        parts.lines.push({ id: `${face.id}:${i}:${k}`, kind: 'edge', a, b, p: a, u: sub(b, a), step: -1, noPick: true });
      });
    }
  });
  // Что нарисовано за гранью — в кадр; скрытое место не занимает
  const drawn = [
    ...parts.lines.filter((l) => !l.concealed).flatMap((l) => [l.a, l.b]),
    ...parts.polys.flatMap((p) => p.pts),
    ...parts.pointOrder.map((k) => parts.points[k]).filter((p) => !p.concealed).map((p) => p.pos),
  ];
  const outlines = pieces.map(({ pts }) => pts.map(pos));
  const out = drawn.filter((p) => !outlines.some((o2) => insidePolygon(p, o2, tol * 10)));
  if (out.length) {
    // Саму грань слегка тонируем: видно, где кончается тело и начинается плоскость
    pieces.forEach(({ face }, i) => {
      if (face) parts.polys.unshift({ id: `${face.id}:fill${i}`, kind: 'net', pts: outlines[i], step: -1 });
    });
  }
  return { ...looseModel(parts, [...all, ...drawn], size), outside: out.length > 0 };
}
