// Сцена стереочертежа = тело + журнал операций построения.
//
// Каждая операция ссылается только на то, что уже есть (точки — по имени,
// прямые — парой имён или id операции «параллельная» / «перпендикуляр к
// плоскости из её точки», плоскости — тремя именами или id операции
// «перпендикулярная плоскость»), поэтому модель
// целиком пересчитывается из журнала: отмена = убрать последнюю операцию,
// пошаговый просмотр = первые k операций, эфир = передать журнал.
//
// Операция с ошибкой ничего не создаёт; её текст показывается учителю
// («MN и AD скрещиваются — общей точки нет»).

import { add, sub, mul, dot, cross, len, norm, dist, paramOnLine, distToLine } from './vec3';
import { nextFreeName, nextFootName } from './naming';
import {
  buildBody, findFace, prettyName, normalizeBodySpec, POINT_NAME_RE,
} from './bodies';
import {
  intersectLines, intersectLinePlane, planeFromPoints, sectionPolygon, orderPolygon,
  affinePoint, clipPolygonBelow, circumcenter, intersectLineCircle,
} from './geometry';
import { blocksSectionPieces } from './blocks';
import { circlePoint, bodySurfacePoint, circlePlane } from './revolution';
import { dimensionValue } from './dimensions';
import {
  pointCoords, vectorCoords, planeCoefficients, equationText, normalOf,
} from './coords';

/** Плоскость-ссылка: имена точек (массив) или id шага «перпендикулярная плоскость». */
export function isPlaneRefId(ref) {
  return typeof ref === 'string';
}

export const OP_TYPES = [
  'pointOnLine', 'pointOnFace', 'segment', 'line', 'intersect', 'trace', 'parallel', 'perp', 'perpPlane', 'parPlane',
  'planeLine', 'dihedral', 'commonPerp', 'vector', 'axes', 'coords', 'vecCoords', 'planeEq', 'normal', 'angle', 'angleMark', 'lengthMark', 'text', 'section', 'plane', 'fill', 'level', 'freePoint', 'sheet', 'circle', 'lineCircle', 'pointOnCircle', 'pointOnBody', 'image',
];

/** Прямая-ссылка: пара имён точек или id операции «параллельная». */
export function isPairRef(ref) {
  return Array.isArray(ref) && ref.length === 2;
}

/**
 * Доля вдоль отрезка по длине шага: `dist` — расстояние от конца `distFrom`
 * (0 — первый, 1 — второй) отрезка длины total. NaN — длина не читается.
 */
export function lengthPosition(op, total) {
  const d = dimensionValue(op.dist);
  if (!(d > 0) || !(total > 0)) return NaN;
  return op.distFrom === 1 ? 1 - d / total : d / total;
}

let idSeq = 0;
/** Уникальный id операции. */
export function newOpId() {
  idSeq += 1;
  return `o${Date.now().toString(36)}${idSeq.toString(36)}`;
}

/** Имя прямой для текста: «MN», «A₁C». */
export function refName(ref, opsById = {}) {
  if (isPairRef(ref)) return ref.map(prettyName).join('');
  const op = opsById[ref];
  if (op?.type === 'parallel') return `через ${prettyName(op.through)} ∥ ${refName(op.ref, opsById)}`;
  if (op?.type === 'perp' && op.plane) return `через ${prettyName(op.from)} ⊥ ${planeName(op.plane, opsById)}`;
  if (op?.type === 'perp' && op.within) {
    return `через ${prettyName(op.from)} ⊥ ${refName(op.ref, opsById)} в ${planeName(op.within, opsById)}`;
  }
  if (op?.plane2) return `${planeName(op.plane, opsById)} ∩ ${planeName(op.plane2, opsById)}`;
  return '?';
}

/** Имя плоскости для текста: «(A₁BD)», «(M ⊥ BD₁)», «(AB ⊥ (SCD))». */
export function planeName(ref, opsById = {}) {
  if (Array.isArray(ref)) return `(${ref.map(prettyName).join('')})`;
  const op = opsById[ref];
  if (op?.type === 'sheet' && op.label) return `(${op.label})`;
  if (op?.type === 'parPlane') {
    return op.from
      ? `(${prettyName(op.from)} ∥ ${planeName(op.plane, opsById)})`
      : `(${refName(op.line, opsById)} ∥ ${refName(op.ref, opsById)})`;
  }
  if (op?.type !== 'perpPlane') return '(?)';
  if (op.from) return `(${prettyName(op.from)} ⊥ ${refName(op.ref, opsById)})`;
  return `(${refName(op.line, opsById)} ⊥ ${planeName(op.plane, opsById)})`;
}

/** Плоскость по именам точек модели (или по id шага); null — точки нет или они на одной прямой. */
function planeOfNames(model, names) {
  if (isPlaneRefId(names)) return model.planes?.[names] || null;
  if (names?.length === 1) return circlePlane(model.body, names[0]);
  const pts = (names || []).map((n) => model.points[n]?.pos);
  if (pts.length < 3 || pts.some((p) => !p)) return null;
  for (let i = 2; i < pts.length; i++) {
    const plane = planeFromPoints(pts[0], pts[1], pts[i], model.body.size);
    if (plane) return plane;
  }
  return null;
}

/**
 * Лежит ли точка на прямой (пара имён или id шага). Из точки на прямой
 * перпендикуляр к ней не единственный — его строят в заданной плоскости.
 * @returns {boolean | null} null — точки или прямой нет
 */
export function pointOnLineRef(model, name, ref) {
  const P = model?.points?.[name]?.pos;
  const line = P ? modelLine(model, ref) : null;
  if (!line) return null;
  return distToLine(P, line.p, line.u) <= 1e-5 * model.body.size;
}

/** Прямая модели по ссылке: { p, u }; null — нет точек или шага. */
function modelLine(model, ref) {
  if (isPairRef(ref)) {
    const A = model.points[ref[0]]?.pos;
    const B = model.points[ref[1]]?.pos;
    return A && B && dist(A, B) > 1e-9 ? { p: A, u: sub(B, A) } : null;
  }
  return model.lines.find((l) => l.id === ref) || null;
}

// [O1] — окружность тела с центром O1; строка — id шага построения окружности.
function circleOf(body, circles, ref) {
  const circle = Array.isArray(ref) ? body.circles?.[ref[0]] : circles.find((c) => c.id === ref);
  return circle?.r > 0 ? circle : null;
}

export function lineCircleHits(model, lineRef, circleRef) {
  const line = modelLine(model, lineRef);
  const circle = circleOf(model.body, model.circles, circleRef);
  return line && circle ? intersectLineCircle(line, circle, model.body.size) : [];
}

// Сечение плоскостью: у выпуклого тела — один многоугольник, у ступенчатого —
// куски по ячейкам (общие стороны кусков не обводятся), у группы — куски по
// частям (кроме каркаса, если есть что-то кроме него).
const convexPieces = (b, plane) => (b.cells
  ? blocksSectionPieces(b, plane)
  : [{ pts: sectionPolygon(b, plane), skip: [] }].filter((pc) => pc.pts.length >= 3));
export function bodySectionPieces(body, plane) {
  return body.parts ? body.parts.flatMap((p) => convexPieces(p.body, plane)) : convexPieces(body, plane);
}

/** Кусок прямой внутри выпуклого тела: [t0, t1]; null — мимо (или тело не выпуклое). */
function lineChord(body, p, u) {
  if (!body.faces.length || body.parts || body.cells) return null;
  const tol = 1e-5 * body.size;
  let lo = -Infinity;
  let hi = Infinity;
  for (const f of body.faces) {
    const k = dot(f.n, u);
    const room = f.d - dot(f.n, p);
    if (Math.abs(k) <= 1e-9 * len(u)) { if (room < -tol) return null; continue; }
    if (k > 0) hi = Math.min(hi, room / k); else lo = Math.max(lo, room / k);
  }
  if (!Number.isFinite(lo) || !Number.isFinite(hi) || lo > hi + tol / len(u)) return null;
  return [Math.min(lo, hi), Math.max(lo, hi)];
}

/**
 * Линия пересечения плоскостей: { p, u, chord }. Вектор u единичный, начало —
 * там, где линия входит в тело (мимо тела — ближайшая к центру точка).
 * null — плоскости параллельны или совпадают.
 */
function planesMeet(body, a, b) {
  const n1 = norm(a.n);
  const n2 = norm(b.n);
  let u = cross(n1, n2);
  if (len(u) <= 1e-7) return null;
  u = norm(u);
  const lead = [u.x, u.y, u.z].find((c) => Math.abs(c) > 1e-9);
  if (lead < 0) u = mul(u, -1);
  const k = dot(n1, n2);
  const r1 = a.d / len(a.n) - dot(n1, body.center);
  const r2 = b.d / len(b.n) - dot(n2, body.center);
  const q = 1 - k * k;
  let p = add(body.center, add(mul(n1, (r1 - k * r2) / q), mul(n2, (r2 - k * r1) / q)));
  let chord = lineChord(body, p, u);
  if (chord) {
    p = add(p, mul(u, chord[0]));
    chord = [0, chord[1] - chord[0]];
  }
  return { p, u, chord };
}

const samePlane = (a, b, tol) => {
  const c = dot(norm(a.n), norm(b.n));
  return Math.abs(b.d / len(b.n) - Math.sign(c) * (a.d / len(a.n))) <= tol;
};

/**
 * Линейный угол двугранного угла. Ребро и две полуплоскости задаются:
 *   pts [S, A, B, C] — ребро AB, грани через S и C (запись учебника SABC);
 *   edge [A, B]      — ребро тела, грани — две его грани;
 *   plane, plane2    — угол между плоскостями (не тупой).
 * Вершина угла — основание перпендикуляра из точки одной грани на ребро:
 * лучше всего та, куда падают перпендикуляры из обеих граней; иначе вторая
 * сторона идёт до края своей грани.
 * @returns {{ line, ref, chord, H, start, startName, end }} start/end — концы сторон
 */
function dihedralPlan(ctx, op) {
  const { body, points, pointOrder } = ctx;
  const tol = 1e-5 * body.size;
  const fail = (m) => { throw new StepError(m); };
  const pos = (n) => points[n]?.pos || fail(`Нет точки ${prettyName(n)}`);
  let line;
  let ref = null;
  let chord;
  let sides;
  const acute = !op.pts && !op.edge;
  const off = (P) => distToLine(P, line.p, line.u) > tol;
  if (!acute) {
    ref = op.pts ? op.pts.slice(1, 3) : op.edge;
    const [A, B] = ref.map(pos);
    if (dist(A, B) <= tol) fail('Концы ребра двугранного угла совпадают');
    line = { p: A, u: sub(B, A) };
    chord = [0, 1];
    if (op.pts) {
      if (op.pts.length !== 4) fail('Двугранный угол — четыре точки, ребро посередине: «двугранный угол SABC»');
      sides = [op.pts[0], op.pts[3]].map((n) => {
        if (!off(pos(n))) fail(`Точка ${prettyName(n)} лежит на ребре ${ref.map(prettyName).join('')}`);
        return { names: [n], plane: planeFromPoints(A, B, pos(n), body.size) };
      });
      if (sides.some((s) => !s.plane)) fail('Грань двугранного угла не определена');
    } else {
      const faces = body.faces.filter((f) => f.verts && ref.every((n) => f.verts.includes(n)));
      if (faces.length !== 2) {
        fail(`${ref.map(prettyName).join('')} — не ребро тела: задайте угол четырьмя точками «двугранный угол SABC» (ребро AB) или плоскостями «угол (SAB) (ABC)»`);
      }
      sides = faces.map((f) => ({ names: f.verts.filter((n) => off(pos(n))), plane: f, poly: f.verts.map(pos) }));
    }
  } else {
    const planes = [op.plane, op.plane2].map((r) => {
      if (Array.isArray(r)) r.forEach((n) => { if (r.length > 1) pos(n); });
      return planeOfNames(ctx, r) || fail(`Плоскость ${planeName(r, ctx.opsById)} не определена`);
    });
    line = planesMeet(body, ...planes);
    const names = `${planeName(op.plane, ctx.opsById)} и ${planeName(op.plane2, ctx.opsById)}`;
    if (!line) {
      fail(samePlane(...planes, tol) ? `Плоскости ${names} совпадают` : `Плоскости ${names} параллельны — угол между ними 0°`);
    }
    chord = line.chord;
    sides = planes.map((plane, i) => {
      const r = i ? op.plane2 : op.plane;
      const usable = (n) => points[n] && !points[n].alias && off(points[n].pos)
        && Math.abs(dot(plane.n, points[n].pos) - plane.d) <= tol;
      let list = Array.isArray(r) ? r.filter(usable) : [];
      if (!list.length) list = pointOrder.filter(usable);
      return { names: list, plane };
    });
  }
  for (const s of sides) {
    if (!s.poly) s.poly = body.parts || body.cells || !body.faces.length ? [] : sectionPolygon(body, s.plane);
  }

  // Докуда идёт луч из H по направлению d внутри многоугольника грани.
  const reach = (side, H, d) => {
    let best = 0;
    side.poly.forEach((a, i) => {
      const e = sub(side.poly[(i + 1) % side.poly.length], a);
      const n = cross(d, e);
      if (len(n) <= 1e-9 * len(e)) return;
      const w = sub(a, H);
      if (Math.abs(dot(w, n)) / len(n) > tol) return;
      const t = dot(cross(w, e), n) / dot(n, n);
      const k = dot(cross(w, d), n) / dot(n, n);
      if (k >= -1e-6 && k <= 1 + 1e-6) best = Math.max(best, t);
    });
    return best;
  };
  const footOf = (P) => add(line.p, mul(line.u, paramOnLine(P, line.p, line.u)));
  const inside = (H) => {
    if (!chord) return true;
    const t = paramOnLine(H, line.p, line.u);
    const m = tol / len(line.u);
    return t >= chord[0] - m && t <= chord[1] + m;
  };

  let best = null;
  const offer = (score, c) => { if (!best || score < best.score - 1e-9) best = { ...c, score }; };
  sides.forEach((from, i) => {
    const to = sides[1 - i];
    from.names.forEach((n1, k1) => {
      const P = points[n1].pos;
      const H = footOf(P);
      to.names.forEach((n2, k2) => {
        const Q = points[n2].pos;
        const F = footOf(Q);
        let d = sub(Q, F);
        const flip = acute && dot(sub(P, H), d) < -tol * body.size;
        if (flip) d = mul(d, -1);
        const same = !flip && dist(F, H) <= tol;
        const t = same ? 1 : reach(to, H, norm(d));
        const end = same ? Q : add(H, t > tol ? mul(norm(d), t) : d);
        // Вторая сторона вышла бы за грань (апофему ведём из середины ребра, а не из угла).
        const outside = !same && t <= tol && to.poly.length ? 8 : 0;
        offer(
          (same ? 0 : 10) + (inside(H) ? 0 : 5) + (flip ? 20 : 0) + outside + i + 0.01 * (k1 + k2),
          { H, start: P, startName: n1, end },
        );
      });
    });
  });
  if (chord) {
    // Без точек: из середины ребра внутри тела — перпендикуляры до краёв граней.
    const H = add(line.p, mul(line.u, (chord[0] + chord[1]) / 2));
    const point = (chord[1] - chord[0]) * len(line.u) <= 10 * tol;
    const dirs = sides.map((s) => {
      const d = norm(cross(line.u, s.plane.n));
      return [d, mul(d, -1)].map((x) => ({ d: x, t: reach(s, H, x) })).filter((x) => x.t > tol);
    });
    for (const a of dirs[0]) {
      for (const b of dirs[1]) {
        if (acute && dot(a.d, b.d) < -1e-9) continue;
        offer(point ? 3 : 14, { H, start: add(H, mul(a.d, a.t)), startName: null, end: add(H, mul(b.d, b.t)) });
      }
    }
  }
  if (!best) fail('Не удалось построить линейный угол — поставьте в каждой плоскости точку вне линии пересечения');
  return { ...best, line, ref, chord };
}

/** Свободно ли место: нет ли там уже точки (синонимы не считаются). */
const placeTaken = (model, P) => model.pointOrder
  .some((n) => !model.points[n].alias && dist(model.points[n].pos, P) <= 1e-5 * model.body.size);

/**
 * Шаг «двугранный угол»: имена новым точкам — только там, где точки ещё нет.
 * @param spec — { pts } | { edge } | { plane, plane2 }
 */
export function makeDihedralOp(model, spec, id) {
  const op = { id, type: 'dihedral', ...spec };
  let plan;
  try { plan = dihedralPlan(model, op); } catch { return op; } // ошибку покажет сам шаг
  const used = new Set(Object.keys(model.points));
  const put = (field, P, next) => {
    if (placeTaken(model, P)) return;
    op[field] = next(used);
    used.add(op[field]);
  };
  put('at', plan.H, nextFootName);
  if (!plan.startName) put('name', plan.start, nextFreeName);
  put('foot', plan.end, nextFreeName);
  return op;
}

/** Ближайшие точки двух прямых: [на первой, на второй]; null — параллельны. */
function closestPoints(L1, L2) {
  const n = cross(L1.u, L2.u);
  const nn = dot(n, n);
  if (Math.sqrt(nn) <= 1e-9 * len(L1.u) * len(L2.u)) return null;
  const w = sub(L2.p, L1.p);
  const t1 = dot(cross(w, L2.u), n) / nn;
  const t2 = dot(cross(w, L1.u), n) / nn;
  return { t1, t2, P1: add(L1.p, mul(L1.u, t1)), P2: add(L2.p, mul(L2.u, t2)) };
}

/** Шаг «общий перпендикуляр»: имена основаниям — где точки ещё нет (или как задал учитель). */
export function makeCommonPerpOp(model, l1, l2, id, names = []) {
  const op = { id, type: 'commonPerp', l1, l2 };
  const L1 = modelLine(model, l1);
  const L2 = modelLine(model, l2);
  const c = L1 && L2 ? closestPoints(L1, L2) : null;
  if (!c) return op;
  const used = new Set([...Object.keys(model.points), ...names.filter(Boolean)]);
  [['name', c.P1, names[0]], ['name2', c.P2, names[1]]].forEach(([field, P, want]) => {
    if (want && !(model.points[want] && dist(model.points[want].pos, P) <= 1e-5 * model.body.size)) op[field] = want;
    else if (!want && !placeTaken(model, P)) { op[field] = nextFootName(used); used.add(op[field]); }
  });
  return op;
}

const perpendicular = (a, b) => Math.abs(dot(a, b)) <= 1e-6 * len(a) * len(b);

/**
 * Три попарно перпендикулярных ребра из вершины — направления осей x, y, z
 * (z — самое «вертикальное», x — вправо); null — таких нет.
 */
export function axesFromVertex(model, name) {
  const O = model.body.vertices[name];
  if (!O) return null;
  const ends = model.body.edges.filter((e) => e.includes(name)).map((e) => (e[0] === name ? e[1] : e[0]));
  const dir = (n) => sub(model.body.vertices[n], O);
  const all = ends.length === 3 && [[0, 1], [0, 2], [1, 2]].every(([i, j]) => perpendicular(dir(ends[i]), dir(ends[j])));
  if (!all) return null;
  const z = [...ends].sort((a, b) => Math.abs(norm(dir(b)).z) - Math.abs(norm(dir(a)).z))[0];
  const rest = ends.filter((n) => n !== z);
  // правая тройка: (x × y) · z > 0
  if (dot(cross(dir(rest[0]), dir(rest[1])), dir(z)) < 0) rest.reverse();
  return [...rest, z];
}

/**
 * Точка прямой, которую проектируют на плоскость для угла: первая из пары
 * (или из построенных на прямой), не совпадающая с точкой пересечения X.
 */
function angleSourcePoint(points, pointOrder, ref, line, X, tol) {
  const names = isPairRef(ref)
    ? ref
    : pointOrder.filter((n) => !points[n].alias && distToLine(points[n].pos, line.p, line.u) <= tol);
  return names.find((n) => points[n] && dist(points[n].pos, X) > tol) || null;
}

/**
 * Шаг «угол между прямой и плоскостью». Имена новым точкам (пересечению
 * и основанию перпендикуляра) даются, только если на их месте ещё нет
 * точки: у SA и (ABC) пересечение — сама A, основание — центр O, если он уже
 * построен. Общая для строки команд и инструмента.
 */
export function makeAngleOp(model, ref, plane, id) {
  const op = { id, type: 'angle', ref, plane };
  const L = model ? modelLine(model, ref) : null;
  const pl = L ? planeOfNames(model, plane) : null;
  if (!pl) return op; // ошибку покажет сам шаг
  const denom = dot(pl.n, L.u);
  if (Math.abs(denom) <= 1e-9 * len(L.u)) return op;
  const tol = 1e-5 * model.body.size;
  const X = add(L.p, mul(L.u, (pl.d - dot(pl.n, L.p)) / denom));
  const src = angleSourcePoint(model.points, model.pointOrder, ref, L, X, tol);
  if (!src) return op;
  const P = model.points[src].pos;
  const H = sub(P, mul(pl.n, dot(pl.n, P) - pl.d));
  const taken = (pos) => model.pointOrder.some((n) => !model.points[n].alias && dist(model.points[n].pos, pos) <= tol);
  const used = new Set(Object.keys(model.points));
  if (!taken(H) && dist(H, X) > tol) { op.foot = nextFootName(used); used.add(op.foot); }
  if (!taken(X)) op.at = nextFreeName(used);
  return op;
}

/**
 * Лежит ли точка в плоскости, заданной именами точек. От этого зависит, что
 * строит «перпендикуляр»: из точки вне плоскости он опускается (основание +
 * отрезок), из точки самой плоскости — восставляется (прямая).
 * @returns {boolean | null} null — точки или плоскости нет
 */
export function pointInPlane(model, name, planeNames) {
  const P = model?.points?.[name]?.pos;
  const plane = P ? planeOfNames(model, planeNames) : null;
  if (!plane) return null;
  return Math.abs(dot(plane.n, P) - plane.d) <= 1e-5 * model.body.size;
}

function sameLine(p1, u1, p2, u2, eps) {
  const c = len({
    x: u1.y * u2.z - u1.z * u2.y,
    y: u1.z * u2.x - u1.x * u2.z,
    z: u1.x * u2.y - u1.y * u2.x,
  });
  if (c > 1e-9 * len(u1) * len(u2)) return false;
  return distToLine(p2, p1, u1) <= eps;
}

/**
 * Вычисляет модель сцены.
 * @param {{ body: object, ops: object[] }} scene
 * @param {{ upTo?: number }} [opts] — учесть только первые upTo операций
 */
export function evaluateScene(scene, opts = {}) {
  const body = buildBody(scene?.body);
  const allOps = Array.isArray(scene?.ops) ? scene.ops : [];
  // upTo — пошаговый просмотр: из опций или из самой сцены (так учитель
  // «отматывает» эфир — ученик получает сцену с upTo).
  const upTo = Number.isFinite(opts.upTo) ? opts.upTo : Number.isFinite(scene?.upTo) ? scene.upTo : null;
  const ops = upTo != null ? allOps.slice(0, Math.max(0, upTo)) : allOps;
  const eps = 1e-6 * body.size;

  const points = {};
  const pointOrder = [];
  const lines = [];
  const polys = [];
  const circles = [];
  const steps = [];
  const rightAngles = []; // заготовки знаков прямого угла — доводятся после журнала
  const arcs = []; // дуги углов: { id, at, u, v, step, color, count?, label?, right? }
  const lengthMarks = []; // подписи длин: { id, a, b, text, dim, step, color }
  const sheets = []; // непрозрачные плоскости-листы: { id, pts, n, d }
  const texts = []; // надписи: { id, pos, near, text, step, color }
  const frames = []; // системы координат (шаги «оси»): { id, center, o, dirs }
  const coordLabels = {}; // координаты у букв: имя → { text, step }
  const hiddenNow = new Set(Array.isArray(scene?.hidden) ? scene.hidden : []);
  const lineDefs = {};
  const planeDefs = {}; // плоскости-шаги («перпендикулярная плоскость»): id → { n, d }
  const opsById = {};
  ops.forEach((op, i) => { opsById[op.id || `s${i}`] = op; });

  for (const name of body.order) {
    points[name] = { name, pos: body.vertices[name], kind: 'vertex', step: -1 };
    if (body.vertexPart) points[name].part = body.vertexPart[name];
    pointOrder.push(name);
  }
  for (const [a, b] of body.edges) {
    const A = body.vertices[a];
    const B = body.vertices[b];
    const line = { id: `edge:${a}-${b}`, kind: 'edge', ref: [a, b], a: A, b: B, p: A, u: sub(B, A), step: -1 };
    if (body.edgePart) line.part = body.edgePart[`${a}-${b}`];
    lines.push(line);
  }

  // --- вспомогательные --------------------------------------------------

  const fail = (msg) => { throw new StepError(msg); };

  // Скрытую точку «координаты всех» не подписывают
  const isConcealed = (n) => {
    if (hiddenNow.has(n)) return true;
    if ((scene?.shown || []).includes(n)) return false;
    return [...(body.concealed || [])].includes(n) || ((body.spec?.bare || body.spec?.cut) && !!body.vertices[n]);
  };
  const piecesOf = convexPieces;
  const sectionPieces = (plane) => bodySectionPieces(body, plane);
  const isSpace = !body.faces.length && !body.parts;
  const degText = (deg) => `≈ ${String(Math.round(deg * 100) / 100).replace('.', ',')}°`;
  const pushPieces = (opId, kind, pieces, stepIdx, created, color, extra = {}) => {
    pieces.forEach((pc, i) => {
      const id = i ? `${opId}:p${i}` : opId;
      polys.push({
        id, ...(i ? { base: opId } : {}), kind, pts: pc.pts, ...(pc.skip?.length ? { skip: pc.skip } : {}),
        step: stepIdx, color, faceId: null, ...extra,
      });
      created.polys.push(id);
    });
  };

  const pointPos = (name) => {
    const pt = points[name];
    if (!pt) fail(`Нет точки ${prettyName(name)}`);
    return pt.pos;
  };

  const resolveLine = (ref) => {
    if (isPairRef(ref)) {
      const A = pointPos(ref[0]);
      const B = pointPos(ref[1]);
      if (dist(A, B) <= eps) fail(`Точки ${prettyName(ref[0])} и ${prettyName(ref[1])} совпадают`);
      return { p: A, u: sub(B, A), pair: true };
    }
    const def = lineDefs[ref];
    if (!def) fail('Нет такой прямой');
    return { ...def, pair: false };
  };

  const resolvePlane = (names) => {
    if (isPlaneRefId(names)) {
      if (!planeDefs[names]) fail('Нет такой плоскости');
      return { plane: planeDefs[names], face: null };
    }
    // «(O)» — плоскость основания тела вращения по его центру
    if (Array.isArray(names) && names.length === 1) {
      const plane = circlePlane(body, names[0]);
      if (!plane) fail(`Нет основания с центром ${prettyName(names[0])}`);
      return { plane, face: null };
    }
    if (!Array.isArray(names) || names.length < 3) fail('Плоскость задаётся тремя точками');
    const pts = names.map(pointPos);
    const face = names.every((n) => body.vertices[n]) ? findFace(body, names) : null;
    if (face) return { plane: { n: face.n, d: face.d }, face };
    let plane = null;
    for (let i = 2; i < pts.length && !plane; i++) plane = planeFromPoints(pts[0], pts[1], pts[i], body.size);
    if (!plane) fail(`Точки ${names.map(prettyName).join(', ')} лежат на одной прямой`);
    if (pts.some((p) => Math.abs(dot(plane.n, p) - plane.d) > 1e-5 * body.size)) {
      fail(`Точки ${names.map(prettyName).join(', ')} не лежат в одной плоскости`);
    }
    return { plane, face: null };
  };

  const addPoint = (name, pos, stepIdx, created) => {
    if (!name || !/^[A-Z][0-9]*$/.test(name)) fail('Имя точки — латинская буква (и цифры)');
    if (points[name]) fail(`Имя ${prettyName(name)} уже занято`);
    const same = pointOrder.find((n) => !points[n].alias && dist(points[n].pos, pos) <= eps * 10);
    if (same) {
      // Точка совпала с уже построенной — это она и есть: имя становится
      // синонимом, а на чертеже ничего нового не появляется.
      points[name] = { name, pos: points[same].pos, kind: 'point', step: stepIdx, alias: same };
      pointOrder.push(name);
      created.note = `Это точка ${prettyName(same)}`;
      return;
    }
    points[name] = { name, pos, kind: 'point', step: stepIdx };
    pointOrder.push(name);
    created.points.push(name);
  };

  // Прямая, на которой построена точка, должна быть видна на чертеже до
  // этой точки: если её нет — дорисовываем, если есть, но точка на
  // продолжении — дорисовываем продолжение.
  const ensureCoverage = (L, ref, t, stepIdx, created, color) => {
    if (!L.pair) return; // «параллельная» рисуется прямой, охватывает всё сама
    const onLine = lines.filter((o) => sameLine(o.p, o.u, L.p, L.u, eps * 10));
    if (onLine.some((o) => o.kind === 'line')) return;
    let lo = Infinity;
    let hi = -Infinity;
    for (const o of onLine) {
      const ta = paramOnLine(o.a, L.p, L.u);
      const tb = paramOnLine(o.b, L.p, L.u);
      lo = Math.min(lo, ta, tb);
      hi = Math.max(hi, ta, tb);
    }
    const tol = 1e-6;
    const segs = [];
    if (!onLine.length) {
      segs.push([Math.min(0, t), Math.max(1, t)]);
    } else if (t < lo - tol) {
      segs.push([t, lo]);
    } else if (t > hi + tol) {
      segs.push([hi, t]);
    }
    segs.forEach(([t0, t1], k) => {
      const id = `${created.opId}:ext${k}`;
      lines.push({
        id, kind: 'ext', ref, a: add(L.p, mul(L.u, t0)), b: add(L.p, mul(L.u, t1)),
        p: L.p, u: L.u, step: stepIdx, color,
      });
      created.lines.push(id);
    });
  };

  // Опущенный перпендикуляр: основание H получает имя, PH — отрезок. Если
  // PH уже нарисован (ребро, прежний отрезок) — второй раз не рисуем.
  // Отрезок AB, если он ещё не нарисован (ребром, прежним отрезком, прямой).
  const segmentOnce = (id, ref, A, B, stepIdx, created, color) => {
    const u = sub(B, A);
    const tol = 1e-6;
    const drawn = lines.some((o) => {
      if (!sameLine(o.p, o.u, A, u, eps * 10)) return false;
      if (o.kind === 'line') return true;
      const ta = paramOnLine(o.a, A, u);
      const tb = paramOnLine(o.b, A, u);
      return Math.min(ta, tb) <= tol && Math.max(ta, tb) >= 1 - tol;
    });
    if (drawn) return;
    lines.push({ id, kind: 'segment', ref, a: A, b: B, p: A, u, step: stepIdx, color });
    created.lines.push(id);
  };

  // Опущенный перпендикуляр: основание H получает имя, PH — отрезок.
  const dropFoot = (op, P, H, stepIdx, created) => {
    if (!op.name) fail('Основанию перпендикуляра нужно имя');
    addPoint(op.name, H, stepIdx, created);
    const foot = points[op.name].alias || op.name;
    segmentOnce(created.opId, [op.from, foot], P, H, stepIdx, created, op.color);
  };

  // Точка по месту: с именем — ставится (или становится синонимом), без
  // имени — берётся та, что уже стоит на этом месте.
  const pointAt = (name, pos, what, stepIdx, created) => {
    if (name) {
      addPoint(name, pos, stepIdx, created);
      return points[name].alias || name;
    }
    const here = pointOrder.find((n) => !points[n].alias && dist(points[n].pos, pos) <= eps * 10);
    if (!here) fail(`Нужно имя ${what}`);
    return here;
  };

  // Восставленный перпендикуляр — прямая через P с направлением d. Вектор
  // единичный и смотрит внутрь тела (доля точки на прямой = расстояние от P).
  const erectLine = (opId, P, dir, stepIdx, created, color) => {
    let d = norm(dir);
    const side = dot(d, sub(body.center, P));
    const lead = [d.z, d.y, d.x].find((c) => Math.abs(c) > 1e-9) || 1;
    if (side < -eps || (Math.abs(side) <= eps && lead < 0)) d = mul(d, -1);
    lineDefs[opId] = { p: P, u: d };
    lines.push({
      id: opId, kind: 'line', ref: opId, a: P, b: add(P, d),
      p: P, u: d, step: stepIdx, color,
    });
    created.lines.push(opId);
    return d;
  };

  // Сторона угла на прямой L из точки X: туда, где прямая нарисована дальше.
  // plus/minus — докуда нарисовано в каждую сторону (прямая — далеко).
  const armOf = (L, X) => {
    const w = norm(L.u);
    let plus = 0;
    let minus = 0;
    for (const o of lines) {
      if (!sameLine(o.p, o.u, X, w, eps * 10)) continue;
      if (o.kind === 'line') { plus = Math.max(plus, 0.45 * body.size); minus = Math.max(minus, 0.45 * body.size); continue; }
      for (const end of [o.a, o.b]) {
        const t = paramOnLine(end, X, w);
        plus = Math.max(plus, t);
        minus = Math.max(minus, -t);
      }
    }
    return { w, plus, minus };
  };

  // Плоскость шага: сечением тела или полупрозрачной; без тела — листом.
  const drawPlane = (op, opId, plane, stepIdx, created) => {
    if (isSpace) { buildSheet({ eq: plane }, opId, stepIdx, created, op.color); return; }
    const pieces = sectionPieces(plane);
    if (!pieces.length) fail('Плоскость не пересекает тело');
    planeDefs[opId] = plane;
    pushPieces(opId, op.style === 'plane' ? 'plane' : 'section', pieces, stepIdx, created, op.color, { plane });
  };

  // Прямая пересечения плоскостей (planesMeet) — рисуется через всё тело.
  const pushMeet = (opId, L, stepIdx, created, color) => {
    lineDefs[opId] = { p: L.p, u: L.u };
    lines.push({
      id: opId, kind: 'line', ref: opId, a: L.p, b: add(L.p, L.u), p: L.p, u: L.u, span: L.chord, step: stepIdx, color,
    });
    created.lines.push(opId);
  };

  const arcCount = (op) => Math.min(3, Math.max(1, Math.round(Number(op.arcs) || 1)));
  const arcLabel = (op) => (op.label ? String(op.label).slice(0, 60) : '');

  // Плоскость-лист (шаг sheet; без тела — и «плоскость ABC»)
  const buildSheet = (op, opId, stepIdx, created, color) => {
    let plane;
    if (op.eq) plane = op.eq;
    else if (Array.isArray(op.pts)) ({ plane } = resolvePlane(op.pts));
    else if (op.through) plane = { n: { x: 0, y: 0, z: 1 }, d: pointPos(op.through).z };
    else if (Number.isFinite(Number(op.z))) plane = { n: { x: 0, y: 0, z: 1 }, d: Number(op.z) };
    else fail('Лист: «лист α ABC», «лист α через M» или «лист α z=0»');
    if (plane.n.z < 0) plane = { n: mul(plane.n, -1), d: -plane.d };
    let e1 = sub({ x: 1, y: 0, z: 0 }, mul(plane.n, plane.n.x));
    if (len(e1) < 0.3) e1 = sub({ x: 0, y: 1, z: 0 }, mul(plane.n, plane.n.y));
    e1 = norm(e1);
    const e2 = cross(plane.n, e1);
    const o = mul(plane.n, plane.d);
    let u0 = Infinity; let u1 = -Infinity; let v0 = Infinity; let v1 = -Infinity;
    for (const nm of pointOrder) {
      if (points[nm].alias) continue;
      const w = sub(points[nm].pos, o);
      const u = dot(w, e1);
      const v = dot(w, e2);
      u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
    }
    if (!Number.isFinite(u0)) { u0 = -3; u1 = 3; v0 = -2; v1 = 2; }
    const pad = 0.22 * Math.max(u1 - u0, v1 - v0, 2);
    let [cu, cv, hu, hv] = [(u0 + u1) / 2, (v0 + v1) / 2, (u1 - u0) / 2 + pad, (v1 - v0) / 2 + pad];
    if (Array.isArray(op.size) && op.size.length === 2 && op.size.every((x) => Number(x) > 0)) {
      [hu, hv] = [Number(op.size[0]) / 2, Number(op.size[1]) / 2];
    }
    const at = (a, b) => add(o, add(mul(e1, cu + a), mul(e2, cv + b)));
    const pts = [at(-hu, -hv), at(hu, -hv), at(hu, hv), at(-hu, hv)];
    planeDefs[opId] = plane;
    sheets.push({ id: opId, pts, n: plane.n, d: plane.d });
    polys.push({
      id: opId, kind: 'sheet', pts, n: plane.n, step: stepIdx, color, faceId: null,
      ...(op.label ? { label: String(op.label).slice(0, 4) } : {}),
    });
    created.polys.push(opId);
  };

  // Система координат шага: выбранная учителем (frame — id шага осей), а без
  // выбора — последняя построенная до этого шага.
  const frameOf = (op) => {
    if (!frames.length) fail('Сначала постройте систему координат: «оси A»');
    if (!op.frame) return frames[frames.length - 1];
    return frames.find((f) => f.id === op.frame) || fail('Нет такой системы координат');
  };
  // «в системе A» — в пояснении, когда систем несколько
  const frameNote = (f) => (frames.length > 1 ? ` (в системе с началом ${prettyName(f.center)})` : '');

  // Где на чертеже плоскость: нарисованный кусок (грань, сечение, лист) —
  // на нём стоят уравнение и нормаль.
  const planePatch = (ref, plane, face) => {
    if (face) return face.pts3 || face.verts.map((v) => body.vertices[v]);
    const sheet = sheets.find((sh) => Math.abs(Math.abs(dot(sh.n, plane.n)) - 1) < 1e-9
      && Math.abs(sh.d * Math.sign(dot(sh.n, plane.n)) - plane.d) <= eps * 10);
    if (sheet) return sheet.pts;
    const pieces = isSpace ? [] : sectionPieces(plane);
    if (pieces.length) return pieces.reduce((a, b) => (b.pts.length > a.pts.length ? b : a)).pts;
    return Array.isArray(ref) ? orderPolygon(ref.map(pointPos), plane.n) : [];
  };
  // Имя плоскости в подписи уравнения: «(A_{1}BD)», у листа — «α»
  const planeTex = (ref) => planeName(ref, opsById).replace(/^\(([α-ωΑ-Ω])\)$/, '$1')
    .replace(/[₀-₉]+/g, (d) => `_{${[...d].map((c) => '₀₁₂₃₄₅₆₇₈₉'.indexOf(c)).join('')}}`);
  const middle = (pts, plane) => (pts.length ? mul(pts.reduce(add), 1 / pts.length) : mul(plane.n, plane.d));

  // --- журнал -------------------------------------------------------------

  ops.forEach((op, stepIdx) => {
    const opId = op.id || `s${stepIdx}`;
    const created = { opId, points: [], lines: [], polys: [], note: null };
    const step = { index: stepIdx, op, ok: true, error: null, created };
    try {
      switch (op.type) {
        case 'pointOnLine': {
          const L = resolveLine(op.ref);
          // Длина «AM = 3» главнее доли: при смене размеров тела она сохраняется.
          const t = op.dist && isPairRef(op.ref) ? lengthPosition(op, len(L.u)) : Number(op.t);
          if (!Number.isFinite(t)) fail('Не задано положение точки');
          ensureCoverage(L, op.ref, t, stepIdx, created, op.color);
          addPoint(op.name, add(L.p, mul(L.u, t)), stepIdx, created);
          break;
        }
        case 'image': {
          // Образ точки: симметрия относительно точки, прямой или плоскости
          // (отрезок до образа и середина видны) либо перенос на сумму векторов.
          const P = pointPos(op.of);
          const pName = prettyName(op.of);
          if (Array.isArray(op.by)) {
            let to = P;
            for (const part of op.by) {
              const k = dimensionValue(part.k ?? '1');
              if (!Number.isFinite(k)) fail('Не понял коэффициент у вектора');
              to = add(to, mul(resolveLine(part.ref).u, k));
            }
            if (dist(to, P) <= eps * 10) fail(`Вектор переноса нулевой — точка ${pName} остаётся на месте`);
            addPoint(op.name, to, stepIdx, created);
            break;
          }
          let H;
          let mark = null;
          if (op.plane) {
            const plane = resolvePlane(op.plane).plane;
            H = add(P, mul(plane.n, (plane.d - dot(plane.n, P)) / dot(plane.n, plane.n)));
            mark = { n: plane.n };
          } else if (op.ref) {
            const L = resolveLine(op.ref);
            H = add(L.p, mul(L.u, paramOnLine(P, L.p, L.u)));
            ensureCoverage(L, op.ref, paramOnLine(P, L.p, L.u), stepIdx, created, op.color);
            mark = { along: L.u };
          } else H = pointPos(op.center);
          if (dist(P, H) <= eps * 10) {
            fail(op.center ? `Точка ${pName} — сам центр симметрии` : `Точка ${pName} уже лежит на ${op.plane ? `плоскости ${planeName(op.plane, opsById)}` : `прямой ${refName(op.ref, opsById)}`} — она симметрична сама себе`);
          }
          const to = add(P, mul(sub(H, P), 2));
          addPoint(op.name, to, stepIdx, created);
          segmentOnce(`${opId}:s`, [op.of, op.name], P, to, stepIdx, created, op.color);
          if (mark) rightAngles.push({ id: opId, at: H, v: sub(P, H), ...mark, step: stepIdx, color: op.color });
          break;
        }
        case 'pointOnFace': {
          // Точка внутри грани (плоскости): аффинные координаты по трём первым
          // точкам — при повороте и сдвиге вершин точка остаётся в плоскости.
          if (!Array.isArray(op.face) || op.face.length < 3) fail('Грань задаётся тремя точками');
          resolvePlane(op.face);
          const [A, B, C] = op.face.slice(0, 3).map(pointPos);
          const s = Number(op.s);
          const t = Number(op.t);
          if (!Number.isFinite(s) || !Number.isFinite(t)) fail('Не задано положение точки');
          addPoint(op.name, affinePoint(A, B, C, s, t), stepIdx, created);
          break;
        }
        case 'segment':
        case 'line': {
          const L = resolveLine(op.ref);
          if (!isPairRef(op.ref)) fail('Прямая задаётся двумя точками');
          lines.push({
            id: opId, kind: op.type, ref: op.ref, a: L.p, b: add(L.p, L.u),
            p: L.p, u: L.u, step: stepIdx, color: op.color,
          });
          created.lines.push(opId);
          break;
        }
        case 'parallel': {
          const src = resolveLine(op.ref);
          const P = pointPos(op.through);
          if (distToLine(P, src.p, src.u) <= eps * 10) {
            fail(`Точка ${prettyName(op.through)} лежит на прямой ${refName(op.ref, opsById)}`);
          }
          lineDefs[opId] = { p: P, u: src.u };
          lines.push({
            id: opId, kind: 'line', ref: opId, a: P, b: add(P, src.u),
            p: P, u: src.u, step: stepIdx, color: op.color,
          });
          created.lines.push(opId);
          break;
        }
        case 'perp': {
          const P = pointPos(op.from);
          if (op.plane) {
            // К плоскости. Точка вне плоскости (и основанию дано имя) —
            // перпендикуляр опускается: основание + отрезок. Точка в самой
            // плоскости — восставляется: прямая, на которую можно ссылаться
            // «(P⊥ABC)».
            const { plane } = resolvePlane(op.plane);
            const h = dot(plane.n, P) - plane.d;
            if (op.name && Math.abs(h) > eps * 10) {
              const H = sub(P, mul(plane.n, h));
              dropFoot(op, P, H, stepIdx, created);
              rightAngles.push({ id: opId, at: H, v: sub(P, H), n: plane.n, step: stepIdx, color: op.color });
              break;
            }
            const n = erectLine(opId, P, plane.n, stepIdx, created, op.color);
            rightAngles.push({ id: opId, at: P, v: n, n: plane.n, step: stepIdx, color: op.color });
            break;
          }
          // К прямой: основание — проекция точки; прямая дорисовывается до него.
          const L = resolveLine(op.ref);
          const t = paramOnLine(P, L.p, L.u);
          const H = add(L.p, mul(L.u, t));
          const ln = refName(op.ref, opsById);
          if (dist(P, H) <= eps * 10) {
            // Точка на самой прямой: перпендикуляров к ней — целая плоскость,
            // поэтому нужна плоскость построения («в ABC»), и получается
            // прямая «(M⊥AC в ABC)».
            if (!op.within) {
              // Подсказка — с гранью, в которой лежат и прямая, и точка.
              const f = body.faces.find((fc) => Math.abs(dot(fc.n, P) - fc.d) <= eps * 10
                && Math.abs(dot(fc.n, norm(L.u))) <= 1e-7);
              // Плоскость — сама прямая и вершина грани вне её: «AB» → «ABC».
              const third = f?.verts && isPairRef(op.ref)
                ? body.order.find((v) => f.verts.includes(v) && distToLine(body.vertices[v], L.p, L.u) > eps * 10)
                : null;
              const hint = third
                ? `, например «${op.from} ⊥ ${op.ref.join('')} в ${op.ref.join('')}${third}»`
                : ' («… в ABC» — три точки плоскости)';
              fail(`Точка ${prettyName(op.from)} лежит на прямой ${ln} — перпендикуляров к ней в пространстве много, укажите плоскость${hint}`);
            }
            const { plane } = resolvePlane(op.within);
            const wn = planeName(op.within, opsById);
            if (Math.abs(dot(plane.n, P) - plane.d) > eps * 10) fail(`Точка ${prettyName(op.from)} не лежит в плоскости ${wn}`);
            if (Math.abs(dot(plane.n, norm(L.u))) > 1e-7) fail(`Прямая ${ln} не лежит в плоскости ${wn}`);
            const d = erectLine(opId, P, cross(plane.n, L.u), stepIdx, created, op.color);
            rightAngles.push({ id: opId, at: P, v: d, along: L.u, step: stepIdx, color: op.color });
            break;
          }
          ensureCoverage(L, op.ref, t, stepIdx, created, op.color);
          dropFoot(op, P, H, stepIdx, created);
          rightAngles.push({ id: opId, at: H, v: sub(P, H), along: L.u, step: stepIdx, color: op.color });
          break;
        }
        case 'angle': {
          // Угол между прямой и плоскостью = угол между прямой и её проекцией:
          // X — пересечение, H — основание перпендикуляра из точки P прямой.
          // Рисуются PH, XH, знак прямого угла у H и дуга у X. Величина —
          // только учителю (created.value), на чертёж и ученикам не идёт.
          const L = resolveLine(op.ref);
          const { plane } = resolvePlane(op.plane);
          const ln = refName(op.ref, opsById);
          const pn = planeName(op.plane, opsById);
          const r = intersectLinePlane(L, plane, body.size);
          if (r.kind === 'parallel') fail(`Прямая ${ln} параллельна плоскости ${pn} — угол между ними 0°`);
          if (r.kind === 'inside') fail(`Прямая ${ln} лежит в плоскости ${pn} — угол между ними 0°`);
          const X = r.point;
          const src = angleSourcePoint(points, pointOrder, op.ref, L, X, eps * 10);
          if (!src) fail(`На прямой ${ln} нет второй точки — поставьте её`);
          const P = points[src].pos;
          const H = sub(P, mul(plane.n, dot(plane.n, P) - plane.d));
          if (dist(H, X) <= eps * 10) fail(`Прямая ${ln} перпендикулярна плоскости ${pn} — угол 90°`);
          ensureCoverage(L, op.ref, r.t, stepIdx, created, op.color);
          const xName = pointAt(op.at, X, 'точке пересечения', stepIdx, created);
          const hName = pointAt(op.foot, H, 'основанию перпендикуляра', stepIdx, created);
          segmentOnce(`${opId}:ph`, [src, hName], P, H, stepIdx, created, op.color);
          segmentOnce(`${opId}:xh`, [xName, hName], X, H, stepIdx, created, op.color);
          rightAngles.push({ id: opId, at: H, v: sub(P, H), n: plane.n, step: stepIdx, color: op.color });
          arcs.push({
            id: `${opId}:arc`, at: X, u: sub(P, X), v: sub(H, X), step: stepIdx, color: op.color,
            count: arcCount(op), label: arcLabel(op),
          });
          const deg = (Math.asin(Math.min(1, Math.abs(dot(plane.n, norm(L.u))))) * 180) / Math.PI;
          created.value = `≈ ${String(Math.round(deg * 100) / 100).replace('.', ',')}°`;
          created.angle = [src, xName, hName];
          created.note = `∠(${ln}, ${pn}) = ∠${[src, xName, hName].map(prettyName).join('')} ${created.value}`;
          break;
        }
        case 'angleMark': {
          // Отметка угла: ∠ABC по трём точкам (вершина — средняя; стороны
          // дорисовываются) или угол между двумя пересекающимися прямыми
          // (вершина — их общая точка, угол — не больше 90°). Дуга (1–3 дуги
          // — равные углы), подпись (α), при 90° — знак прямого угла.
          // Величина — только учителю (created.value).
          const count = arcCount(op);
          const label = arcLabel(op);
          let X;
          let u;
          let v;
          let title;
          let deg;
          if (Array.isArray(op.pts)) {
            if (op.pts.length !== 3) fail('Угол — три точки, вершина посередине: «угол ABC»');
            const [A, B, C] = op.pts.map(pointPos);
            u = sub(A, B);
            v = sub(C, B);
            title = `∠${op.pts.map(prettyName).join('')}`;
            if (len(u) <= eps * 10 || len(v) <= eps * 10) fail(`У угла ${title} вершина совпадает с точкой стороны`);
            if (len(cross(u, v)) <= 1e-7 * len(u) * len(v)) {
              fail(`Точки ${op.pts.map(prettyName).join(', ')} лежат на одной прямой — угла нет`);
            }
            X = B;
            segmentOnce(`${opId}:s1`, [op.pts[1], op.pts[0]], B, A, stepIdx, created, op.color);
            segmentOnce(`${opId}:s2`, [op.pts[1], op.pts[2]], B, C, stepIdx, created, op.color);
            deg = (Math.acos(Math.max(-1, Math.min(1, dot(norm(u), norm(v))))) * 180) / Math.PI;
          } else {
            const L1 = resolveLine(op.l1);
            const L2 = resolveLine(op.l2);
            const n1 = refName(op.l1, opsById);
            const n2 = refName(op.l2, opsById);
            const r = intersectLines(L1, L2, body.size);
            if (r.kind === 'skew') {
              fail(`Прямые ${n1} и ${n2} скрещиваются — угол между ними отмечают после переноса: проведите через точку одной прямую, параллельную другой («Параллельная»), и отметьте угол между пересекающимися`);
            }
            if (r.kind === 'parallel') fail(`Прямые ${n1} и ${n2} параллельны — угол между ними 0°`);
            if (r.kind === 'same') fail(`Прямые ${n1} и ${n2} совпадают`);
            X = r.point;
            ensureCoverage(L1, op.l1, r.t1, stepIdx, created, op.color);
            ensureCoverage(L2, op.l2, r.t2, stepIdx, created, op.color);
            const a1 = armOf(L1, X);
            const a2 = armOf(L2, X);
            let s1 = a1.plus >= a1.minus ? 1 : -1;
            let s2 = a2.plus >= a2.minus ? 1 : -1;
            let r1 = Math.max(a1.plus, a1.minus);
            let r2 = Math.max(a2.plus, a2.minus);
            // Угол между прямыми — не тупой: тупой поворачиваем той стороной,
            // что нарисована длиннее с другой стороны (нигде — дорисуем).
            if (dot(mul(a1.w, s1), mul(a2.w, s2)) < 0) {
              const alt1 = s1 > 0 ? a1.minus : a1.plus;
              const alt2 = s2 > 0 ? a2.minus : a2.plus;
              const flipFirst = alt1 > alt2;
              let alt = flipFirst ? alt1 : alt2;
              if (flipFirst) s1 = -s1; else s2 = -s2;
              if (alt <= eps * 10) {
                alt = 0.3 * body.size;
                const L = flipFirst ? L1 : L2;
                const dir = mul(flipFirst ? a1.w : a2.w, flipFirst ? s1 : s2);
                const id = `${opId}:ext`;
                lines.push({
                  id, kind: 'ext', ref: flipFirst ? op.l1 : op.l2, a: X, b: add(X, mul(dir, alt)),
                  p: L.p, u: L.u, step: stepIdx, color: op.color,
                });
                created.lines.push(id);
              }
              if (flipFirst) r1 = alt; else r2 = alt;
            }
            u = mul(a1.w, s1 * Math.max(r1, eps));
            v = mul(a2.w, s2 * Math.max(r2, eps));
            title = `∠(${n1}, ${n2})`;
            deg = (Math.acos(Math.min(1, Math.abs(dot(a1.w, a2.w)))) * 180) / Math.PI;
          }
          const right = Math.abs(deg - 90) < 1e-6;
          if (right) rightAngles.push({ id: opId, at: X, v: u, along: v, step: stepIdx, color: op.color });
          if (!right || label) {
            arcs.push({
              id: `${opId}:arc`, at: X, u, v, step: stepIdx, color: op.color, count, label, right,
            });
          }
          created.value = `≈ ${String(Math.round(deg * 100) / 100).replace('.', ',')}°`;
          created.note = `${title}${label ? ` = ${label}` : ''} ${created.value}`;
          break;
        }
        case 'lengthMark': {
          // Подпись длины отрезка: «4», «√17», «h» у середины, снаружи тела;
          // dim — размерной стрелкой рядом с отрезком (как «h» у аквариума).
          // Отрезок дорисовывается, если его нет (высота пирамиды SO). Длина
          // на чертеже — только учителю (created.value): видно, если подпись
          // разошлась с телом.
          if (!isPairRef(op.ref)) fail('Подпись ставится у отрезка: «подпись AB 4»');
          const text = String(op.text || '').trim().slice(0, 16);
          if (!text) fail('Нет подписи: «подпись AB 4»');
          const [A, B] = op.ref.map(pointPos);
          const ab = `${prettyName(op.ref[0])}${prettyName(op.ref[1])}`;
          if (dist(A, B) <= eps * 10) fail(`Точки ${prettyName(op.ref[0])} и ${prettyName(op.ref[1])} совпадают`);
          if (!op.dim) segmentOnce(`${opId}:s`, op.ref, A, B, stepIdx, created, op.color);
          lengthMarks.push({ id: opId, a: A, b: B, text, dim: !!op.dim, step: stepIdx, color: op.color });
          created.value = `≈ ${String(Math.round(dist(A, B) * 100) / 100).replace('.', ',')}`;
          created.note = `${ab} = ${text} (на чертеже ${created.value})`;
          break;
        }
        case 'text': {
          // Надпись (LaTeX) в точке пространства или рядом с точкой чертежа;
          // ставит её render.js (у точки — в сторону от центра, как букву).
          const text = String(op.text || '').trim().slice(0, 120);
          if (!text) fail('Нет текста: «текст у M h»');
          let pos;
          if (op.near) pos = pointPos(op.near);
          else {
            const at = Array.isArray(op.at) ? op.at.map(Number) : [];
            if (at.length !== 3 || !at.every(Number.isFinite)) fail('Надпись: «текст (0; 0; 3) a» или «текст у M a»');
            pos = { x: at[0], y: at[1], z: at[2] };
          }
          texts.push({ id: opId, pos, near: op.near || null, text, step: stepIdx, color: op.color });
          created.note = `Надпись: ${text}`;
          break;
        }
        case 'circle': {
          let c;
          let r;
          let e1;
          let n;
          if (op.center) {
            c = pointPos(op.center);
            const plane = op.plane ? resolvePlane(op.plane).plane : { n: { x: 0, y: 0, z: 1 }, d: c.z };
            n = plane.n;
            if (Math.abs(dot(n, c) - plane.d) > eps) fail('Центр окружности должен лежать в выбранной плоскости');
            if (op.through) {
              const a = pointPos(op.through);
              const u = sub(a, c);
              const off = dot(u, n);
              if (Math.abs(off) > eps) fail('Центр и точка окружности должны лежать в одной плоскости');
              const radial = sub(u, mul(n, off));
              r = len(radial);
              e1 = norm(radial);
            } else {
              r = dimensionValue(op.radius);
              e1 = norm(cross(Math.abs(n.z) > 0.9 ? { x: 0, y: 1, z: 0 } : { x: 0, y: 0, z: 1 }, n));
            }
          } else {
            if (op.pts?.length !== 3) fail('Выберите три точки окружности');
            const [a, b, d] = op.pts.map(pointPos);
            c = circumcenter(a, b, d);
            if (!c) fail('Три точки окружности не должны лежать на одной прямой');
            n = norm(cross(sub(b, a), sub(d, a)));
            r = dist(a, c);
            e1 = norm(sub(a, c));
          }
          if (!Number.isFinite(r) || r <= eps) fail('Радиус окружности должен быть больше нуля');
          const circle = { c, r, e1, e2: cross(n, e1) };
          const pts = Array.from({ length: 96 }, (_, i) => circlePoint(circle, (360 * i) / 96));
          circles.push({ ...circle, id: opId, pts, step: stepIdx });
          break;
        }
        case 'pointOnCircle': {
          // Точка на окружности тела вращения (основание, экватор шара) по
          // углу: 0° — вправо, против часовой, если смотреть сверху.
          const circle = body.circles?.[op.center];
          if (!circle) fail(`Нет окружности с центром ${prettyName(op.center || '?')}`);
          const deg = Number(op.angle);
          if (!Number.isFinite(deg)) fail('Угол точки на окружности: «K на окружности O 120»');
          addPoint(op.name, circlePoint(circle, deg), stepIdx, created);
          break;
        }
        case 'pointOnBody': {
          // Точка на поверхности тела вращения: боковая поверхность, круг
          // основания, сфера (revolution.js · bodySurfacePoint).
          const circle = body.circles?.[op.center];
          if (!circle) fail(`Нет тела вращения с центром ${prettyName(op.center || '?')}`);
          const P = bodySurfacePoint(circle, op);
          if (!P) fail('Здесь нет такой поверхности');
          addPoint(op.name, P, stepIdx, created);
          break;
        }
        case 'freePoint': {
          // Точка по координатам (x; y; z), z — вверх. Чертёж без тела
          // начинается с таких точек.
          const at = Array.isArray(op.at) ? op.at.map(Number) : [];
          if (at.length !== 3 || !at.every(Number.isFinite)) fail('Координаты точки: «A = (0; 0; 0)»');
          addPoint(op.name, { x: at[0], y: at[1], z: at[2] }, stepIdx, created);
          break;
        }
        case 'sheet':
          buildSheet(op, opId, stepIdx, created, op.color);
          break;
        case 'lineCircle': {
          const line = resolveLine(op.ref);
          const circle = circleOf(body, circles, op.circle);
          if (!circle) fail('Окружность не найдена');
          const hits = intersectLineCircle(line, circle, body.size);
          if (!hits.length) fail('У прямой и окружности нет общих точек в пространстве');
          const hit = (op.branch === 2 && hits[1]) || hits[0];
          ensureCoverage(line, op.ref, hit.t, stepIdx, created, op.color);
          addPoint(op.name, hit.point, stepIdx, created);
          break;
        }
        case 'intersect': {
          const L1 = resolveLine(op.l1);
          const L2 = resolveLine(op.l2);
          const r = intersectLines(L1, L2, body.size);
          const n1 = refName(op.l1, opsById);
          const n2 = refName(op.l2, opsById);
          if (r.kind === 'skew') fail(`Прямые ${n1} и ${n2} скрещиваются — общей точки нет`);
          if (r.kind === 'parallel') fail(`Прямые ${n1} и ${n2} параллельны — общей точки нет`);
          if (r.kind === 'same') fail(`Прямые ${n1} и ${n2} совпадают`);
          ensureCoverage(L1, op.l1, r.t1, stepIdx, created, op.color);
          ensureCoverage(L2, op.l2, r.t2, stepIdx, created, op.color);
          addPoint(op.name, r.point, stepIdx, created);
          break;
        }
        case 'trace': {
          const L = resolveLine(op.ref);
          const { plane } = resolvePlane(op.plane);
          const r = intersectLinePlane(L, plane, body.size);
          const pn = planeName(op.plane, opsById);
          const ln = refName(op.ref, opsById);
          if (r.kind === 'parallel') fail(`Прямая ${ln} параллельна плоскости ${pn}`);
          if (r.kind === 'inside') fail(`Прямая ${ln} лежит в плоскости ${pn}`);
          ensureCoverage(L, op.ref, r.t, stepIdx, created, op.color);
          addPoint(op.name, r.point, stepIdx, created);
          break;
        }
        case 'perpPlane': {
          // Перпендикулярная плоскость: через точку ⊥ прямой или через
          // прямую ⊥ плоскости. Рисуется её сечение тела; на неё можно
          // ссылаться «(M⊥BD1)», «(AB⊥SCD)» — след, перпендикуляр.
          let P;
          let n;
          if (op.from) {
            P = pointPos(op.from);
            n = resolveLine(op.ref).u;
          } else {
            const L = resolveLine(op.line);
            const { plane } = resolvePlane(op.plane);
            n = cross(L.u, plane.n);
            if (len(n) <= 1e-7 * len(L.u)) {
              fail(`Прямая ${refName(op.line, opsById)} перпендикулярна плоскости ${planeName(op.plane, opsById)} — через неё проходит сколько угодно перпендикулярных плоскостей`);
            }
            P = L.p;
          }
          n = norm(n);
          drawPlane(op, opId, { n, d: dot(n, P) }, stepIdx, created);
          break;
        }
        case 'parPlane': {
          // Параллельная плоскость: через точку ∥ плоскости или через прямую ∥
          // другой прямой. Ссылки — «(K||ABC)», «(BD||AC1)».
          if (op.from) {
            const P = pointPos(op.from);
            const { plane } = resolvePlane(op.plane);
            if (Math.abs(dot(plane.n, P) - plane.d) <= eps * 10) {
              fail(`Точка ${prettyName(op.from)} лежит в плоскости ${planeName(op.plane, opsById)} — параллельной плоскости через неё нет`);
            }
            drawPlane(op, opId, { n: plane.n, d: dot(plane.n, P) }, stepIdx, created);
            break;
          }
          const L = resolveLine(op.line);
          const M = resolveLine(op.ref);
          const n1 = refName(op.line, opsById);
          const n2 = refName(op.ref, opsById);
          let n = cross(L.u, M.u);
          if (len(n) <= 1e-7 * len(L.u) * len(M.u)) {
            fail(`Прямые ${n1} и ${n2} параллельны — через ${n1} проходит сколько угодно плоскостей, параллельных ${n2}`);
          }
          n = norm(n);
          const plane = { n, d: dot(n, L.p) };
          if (Math.abs(dot(n, M.p) - plane.d) <= eps * 10) {
            fail(`Прямые ${n1} и ${n2} пересекаются — плоскости через ${n1}, параллельной ${n2}, нет`);
          }
          drawPlane(op, opId, plane, stepIdx, created);
          break;
        }
        case 'planeLine': {
          // Линия пересечения двух плоскостей; ссылка — «(BC1D∩AB1C)».
          const a = resolvePlane(op.plane).plane;
          const b = resolvePlane(op.plane2).plane;
          const what = `Плоскости ${planeName(op.plane, opsById)} и ${planeName(op.plane2, opsById)}`;
          const L = planesMeet(body, a, b);
          if (!L) fail(samePlane(a, b, eps * 10) ? `${what} совпадают` : `${what} параллельны — общей прямой нет`);
          pushMeet(opId, L, stepIdx, created, op.color);
          break;
        }
        case 'dihedral': {
          // Двугранный угол: линейный угол (два перпендикуляра к ребру в
          // гранях) и отметка. Величина — только учителю.
          const plan = dihedralPlan({ body, points, pointOrder, planes: planeDefs, opsById }, op);
          const { line, H } = plan;
          const tH = paramOnLine(H, line.p, line.u);
          if (plan.ref) ensureCoverage({ ...line, pair: true }, plan.ref, tH, stepIdx, created, op.color);
          else {
            const drawn = lines.some((o) => {
              if (!sameLine(o.p, o.u, line.p, line.u, eps * 10)) return false;
              if (o.kind === 'line') return true;
              const t = paramOnLine(H, o.a, sub(o.b, o.a));
              return t >= -1e-6 && t <= 1 + 1e-6;
            });
            if (!drawn) pushMeet(opId, line, stepIdx, created, op.color);
          }
          const hName = pointAt(op.at, H, 'вершине линейного угла', stepIdx, created);
          const sName = plan.startName || pointAt(op.name, plan.start, 'концу первой стороны угла', stepIdx, created);
          const eName = pointAt(op.foot, plan.end, 'концу второй стороны угла', stepIdx, created);
          segmentOnce(`${opId}:s1`, [hName, sName], H, plan.start, stepIdx, created, op.color);
          segmentOnce(`${opId}:s2`, [hName, eName], H, plan.end, stepIdx, created, op.color);
          const u = sub(plan.start, H);
          const v = sub(plan.end, H);
          const deg = (Math.acos(Math.max(-1, Math.min(1, dot(norm(u), norm(v))))) * 180) / Math.PI;
          const right = Math.abs(deg - 90) < 1e-6;
          const label = arcLabel(op);
          if (right) rightAngles.push({ id: opId, at: H, v: u, along: v, step: stepIdx, color: op.color });
          else {
            rightAngles.push({ id: `${opId}:1`, at: H, v: u, along: line.u, step: stepIdx, color: op.color });
            rightAngles.push({ id: `${opId}:2`, at: H, v, along: line.u, step: stepIdx, color: op.color });
          }
          if (!right || label) {
            arcs.push({ id: `${opId}:arc`, at: H, u, v, step: stepIdx, color: op.color, count: arcCount(op), label, right });
          }
          created.value = degText(deg);
          created.angle = [sName, hName, eName];
          created.note = `Линейный угол ∠${created.angle.map(prettyName).join('')}${label ? ` = ${label}` : ''} ${created.value}`;
          break;
        }
        case 'commonPerp': {
          // Общий перпендикуляр скрещивающихся прямых: отрезок с основаниями
          // на них и знаками прямого угла.
          const L1 = resolveLine(op.l1);
          const L2 = resolveLine(op.l2);
          const both = `Прямые ${refName(op.l1, opsById)} и ${refName(op.l2, opsById)}`;
          const c = closestPoints(L1, L2);
          if (!c) {
            fail(distToLine(L2.p, L1.p, L1.u) <= eps * 10
              ? `${both} совпадают`
              : `${both} параллельны — общих перпендикуляров сколько угодно, проведите перпендикуляр из точки: «H = M ⊥ AB»`);
          }
          if (dist(c.P1, c.P2) <= eps * 10) fail(`${both} пересекаются — общий перпендикуляр строят для скрещивающихся`);
          ensureCoverage(L1, op.l1, c.t1, stepIdx, created, op.color);
          ensureCoverage(L2, op.l2, c.t2, stepIdx, created, op.color);
          const a = pointAt(op.name, c.P1, 'первому основанию', stepIdx, created);
          const b = pointAt(op.name2, c.P2, 'второму основанию', stepIdx, created);
          segmentOnce(`${opId}:s`, [a, b], c.P1, c.P2, stepIdx, created, op.color);
          const v = sub(c.P2, c.P1);
          rightAngles.push({ id: `${opId}:1`, at: c.P1, v, along: L1.u, step: stepIdx, color: op.color });
          rightAngles.push({ id: `${opId}:2`, at: c.P2, v: mul(v, -1), along: L2.u, step: stepIdx, color: op.color });
          created.value = `≈ ${String(Math.round(len(v) * 100) / 100).replace('.', ',')}`;
          created.note = `${prettyName(a)}${prettyName(b)} — общий перпендикуляр, длина ${created.value}`;
          break;
        }
        case 'vector': {
          if (!isPairRef(op.ref)) fail('Вектор — начало и конец: «вектор AB»');
          const L = resolveLine(op.ref);
          lines.push({
            id: opId, kind: 'segment', arrow: true, ref: op.ref, a: L.p, b: add(L.p, L.u),
            p: L.p, u: L.u, step: stepIdx, color: op.color,
          });
          created.lines.push(opId);
          if (frames.length) created.value = vectorCoords(L.u, frames[frames.length - 1]).plain;
          break;
        }
        case 'vecCoords': {
          // Координаты вектора — у стрелки: «AC₁{4; 4; 4}». Стрелки ещё нет —
          // рисуем её сами.
          if (!isPairRef(op.ref)) fail('Вектор — начало и конец: «координаты вектора AB»');
          const f = frameOf(op);
          const L = resolveLine(op.ref);
          const end = add(L.p, L.u);
          if (!lines.some((l) => l.arrow && l.kind === 'segment' && dist(l.a, L.p) <= eps * 10 && dist(l.b, end) <= eps * 10)) {
            lines.push({
              id: opId, kind: 'segment', arrow: true, ref: op.ref, a: L.p, b: end, p: L.p, u: L.u, step: stepIdx, color: op.color,
            });
            created.lines.push(opId);
          }
          const c = vectorCoords(L.u, f);
          const name = op.ref.map(prettyName).join('');
          texts.push({
            id: opId, pos: middle([L.p, end]), along: [L.p, end], near: null, text: `\\overrightarrow{${op.ref.map((nm) => nm.replace(/(\d+)/, '_{$1}')).join('')}}${c.tex}`, step: stepIdx, color: op.color,
          });
          created.value = `${c.exact ? '' : '≈ '}${c.plain}`;
          created.note = `Вектор ${name}: ${created.value}${frameNote(f)}`;
          break;
        }
        case 'axes': {
          // Оси координат: начало и точки на осях x, y, z («оси A B D A1»); без
          // точек — вправо, вглубь и вверх.
          const O = pointPos(op.center);
          const dirs = Array.isArray(op.pts)
            ? op.pts.map((n) => sub(pointPos(n), O))
            : [{ x: 1, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }, { x: 0, y: 0, z: 1 }];
          if (dirs.length !== 3) fail('Оси: начало и три точки на осях x, y, z — «оси A B D A1»');
          if (dirs.some((d) => len(d) <= eps * 10)) fail('Точка на оси совпадает с началом координат');
          if (![[0, 1], [0, 2], [1, 2]].every(([i, j]) => perpendicular(dirs[i], dirs[j]))) {
            fail('Оси координат должны быть попарно перпендикулярны — выберите другие точки');
          }
          dirs.forEach((d, i) => {
            const letter = 'xyz'[i];
            const u = norm(d);
            const id = `${opId}:${letter}`;
            // По ребру ось не дублируем: рисуем её с того места, где ребро кончилось.
            let from = 0;
            for (const o of lines) {
              if (o.kind === 'line' || !sameLine(o.p, o.u, O, u, eps * 10)) continue;
              const ts = [paramOnLine(o.a, O, u), paramOnLine(o.b, O, u)];
              if (Math.min(...ts) <= from + eps * 10) from = Math.max(from, ...ts);
            }
            const to = Math.max(from, Array.isArray(op.pts) ? len(d) : 0.35 * body.size) + 0.3 * body.size;
            lines.push({
              id, kind: 'axis', arrow: true, ref: Array.isArray(op.pts) ? [op.center, op.pts[i]] : id, noPick: !Array.isArray(op.pts),
              a: add(O, mul(u, from)), b: add(O, mul(u, to)), p: O, u, step: stepIdx, color: op.color,
            });
            created.lines.push(id);
            texts.push({ id, pos: add(O, mul(u, to + 0.07 * body.size)), near: null, text: letter, step: stepIdx, color: op.color });
          });
          frames.push({ id: opId, center: op.center, o: O, dirs: dirs.map(norm) });
          break;
        }
        case 'coords': {
          // Координаты точек — у самих букв: «C₁(4; 4; 4)».
          const f = frameOf(op);
          const names = op.all
            ? pointOrder.filter((n) => !points[n].alias && !isConcealed(n))
            : [...new Set((op.pts || []).map((n) => { pointPos(n); return points[n].alias || n; }))];
          if (!names.length) fail(op.all ? 'На чертеже нет видимых точек' : 'Каких точек координаты? «координаты C1» или «координаты всех»');
          const found = names.map((n) => [n, pointCoords(points[n].pos, f)]);
          for (const [n, c] of found) coordLabels[n] = { text: c.tex, step: stepIdx, frame: f.id };
          const said = found.slice(0, 8).map(([n, c]) => `${prettyName(n)}${c.plain}`).join(', ');
          created.note = `${said}${found.length > 8 ? '…' : ''}${frameNote(f)}`;
          if (found.length <= 3) created.value = found.map(([, c]) => c.plain).join(', ');
          break;
        }
        case 'planeEq': {
          const f = frameOf(op);
          const { plane, face } = resolvePlane(op.plane);
          const eq = equationText(planeCoefficients(plane, f));
          const patch = planePatch(op.plane, plane, face);
          const mid = middle(patch, plane);
          texts.push({
            id: opId, pos: mid, near: null, patch: patch,
            text: `${planeTex(op.plane)}: ${eq.tex}`, step: stepIdx, color: op.color,
          });
          created.value = `${eq.exact ? '' : '≈ '}${eq.plain}`;
          created.note = `${planeName(op.plane, opsById)}: ${eq.exact ? '' : '≈ '}${eq.plain}${frameNote(f)}`;
          break;
        }
        case 'normal': {
          // Нормаль — коэффициенты уравнения; стрелка из середины плоскости
          // (или из точки op.at). Длинную или крошечную рисуем условной длины.
          const f = frameOf(op);
          const { plane, face } = resolvePlane(op.plane);
          const n = normalOf(planeCoefficients(plane, f), f);
          const from = op.from ? pointPos(op.from) : middle(planePatch(op.plane, plane, face), plane);
          if (Math.abs(dot(plane.n, from) - plane.d) > eps * 10) {
            fail(`Точка ${prettyName(op.from)} не лежит в плоскости ${planeName(op.plane, opsById)}`);
          }
          const L = len(n.vec);
          const shown = Math.min(0.6 * body.size, Math.max(0.3 * body.size, L));
          const u = mul(n.vec, shown / L);
          const tip = add(from, u);
          lines.push({
            id: opId, kind: 'segment', arrow: true, ref: opId, noPick: true, a: from, b: tip, p: from, u, step: stepIdx, color: op.color,
          });
          created.lines.push(opId);
          rightAngles.push({ id: opId, at: from, v: u, n: plane.n, step: stepIdx, color: op.color });
          texts.push({ id: opId, pos: tip, around: true, near: null, text: `\\vec{n}${n.tex}`, step: stepIdx, color: op.color });
          created.value = `${n.exact ? '' : '≈ '}${n.plain}`;
          created.note = `Нормаль к ${planeName(op.plane, opsById)}: ${n.exact ? '' : '≈ '}${n.plain}${frameNote(f)}`
            + `${Math.abs(shown - L) > eps ? '; длина стрелки условная' : ''}`;
          break;
        }
        case 'section':
        case 'plane': {
          // Без тела рассекать нечего: плоскость рисуется листом.
          if (!body.faces.length && !body.parts) {
            buildSheet({ pts: op.pts, label: op.label }, opId, stepIdx, created, op.color);
            break;
          }
          const { plane, face } = resolvePlane(op.pts);
          if (face) {
            polys.push({ id: opId, kind: op.type, pts: face.pts3 || face.verts.map((v) => body.vertices[v]), step: stepIdx, color: op.color, faceId: face.id });
            created.polys.push(opId);
            break;
          }
          const pieces = sectionPieces(plane);
          if (!pieces.length) fail('Плоскость не пересекает тело');
          pushPieces(opId, op.type, pieces, stepIdx, created, op.color, { plane });
          break;
        }
        case 'level': {
          // Жидкость в сосуде: горизонтальная поверхность на высоте h от дна,
          // на доле t высоты тела или через точку (уровень через W). Рисуется
          // поверхность (контур — как у сечения) и стенки ниже уровня —
          // render.js закрашивает только те, что смотрят на зрителя.
          // Несколько тел: part — номер сосуда (у двух кружек свои уровни);
          // без него — общий уровень по всему чертежу.
          const partNo = op.part == null ? null : Number(op.part);
          if (partNo != null && !body.parts?.[partNo]) fail(`Нет тела ${partNo + 1}: тел на чертеже ${body.parts?.length || 1}`);
          const vessel = partNo != null ? body.parts[partNo].body : body;
          const zs = vessel.extent ? vessel.extent.map((p) => p.z) : vessel.order.map((v) => vessel.vertices[v].z);
          const zmin = Math.min(...zs);
          const zmax = Math.max(...zs);
          let z;
          if (op.through) z = pointPos(op.through).z;
          else if (Number.isFinite(Number(op.t))) z = zmin + Number(op.t) * (zmax - zmin);
          else if (Number.isFinite(Number(op.h))) z = zmin + Number(op.h);
          else fail('Уровень: «уровень 3» (высота от дна), «уровень 60%» или «уровень через W»');
          if (z <= zmin + eps * 10) fail('Уровень на самом дне — жидкости нет');
          if (z > zmax + eps * 10) fail(`Уровень выше сосуда: высота тела ${String(Math.round((zmax - zmin) * 100) / 100).replace('.', ',')}`);
          const plane = { n: { x: 0, y: 0, z: 1 }, d: Math.min(z, zmax) };
          // Полный сосуд: поверхность — чуть ниже верха (у ступенчатого тела
          // сечение по самой грани пусто).
          const piecesAt = (pl) => (partNo != null ? piecesOf(vessel, pl) : sectionPieces(pl));
          let surface = piecesAt(plane);
          if (!surface.length && plane.d >= zmax - eps * 10) surface = piecesAt({ ...plane, d: zmax - eps * 100 });
          if (!surface.length) fail('На этой высоте у тела нет горизонтального сечения');
          const mark = !!op.mark;
          const value = String(Math.round((plane.d - zmin) * 100) / 100).replace('.', ',');
          if (mark) {
            // Отметка уровня: пунктирное кольцо на стенке — куда поднимется
            // (или где была) жидкость; без заливки и без стенок.
            pushPieces(opId, 'levelMark', surface, stepIdx, created, op.color || 'orange');
            created.value = `${value} от дна`;
            created.note = `Отметка уровня: ${created.value}`;
            break;
          }
          const color = op.color || 'cyan';
          pushPieces(opId, 'water', surface, stepIdx, created, color);
          vessel.faces.forEach((f, i) => {
            const pts = clipPolygonBelow(f.pts3 || f.verts.map((v) => body.vertices[v]), plane, eps);
            if (pts.length < 3) return;
            const id = `${opId}:w${i}`;
            polys.push({ id, base: opId, kind: 'waterSide', pts, n: f.n, step: stepIdx, color });
            created.polys.push(id);
          });
          created.value = `${value} от дна`;
          created.note = `Уровень жидкости: ${created.value}`;
          break;
        }
        case 'fill': {
          const { plane } = resolvePlane(op.pts);
          const pts = orderPolygon(op.pts.map(pointPos), plane.n);
          polys.push({ id: opId, kind: 'fill', pts, step: stepIdx, color: op.color });
          created.polys.push(opId);
          break;
        }
        default:
          fail(`Неизвестная операция: ${op.type}`);
      }
    } catch (e) {
      if (!(e instanceof StepError)) throw e;
      step.ok = false;
      step.error = e.message;
      // Частично созданное (дорисованное продолжение) откатываем.
      for (const id of created.lines) {
        const k = lines.findIndex((o) => o.id === id);
        if (k >= 0) lines.splice(k, 1);
      }
      for (let k = texts.length - 1; k >= 0; k--) if (texts[k].step === stepIdx) texts.splice(k, 1);
      created.lines = [];
      created.points = [];
      created.polys = [];
    }
    steps.push(step);
  });

  // --- протяжённость прямых ----------------------------------------------
  // Прямая рисуется через все свои точки и чуть дальше крайних.
  const margin = 0.18 * body.size;
  for (const o of lines) {
    if (o.kind !== 'line') continue;
    const ul = len(o.u);
    const ts = isPairRef(o.ref) ? [0, 1] : [0, ...(o.span || [])];
    for (const n of pointOrder) {
      const pt = points[n];
      if (pt.alias) continue;
      if (distToLine(pt.pos, o.p, o.u) <= eps * 10) ts.push(paramOnLine(pt.pos, o.p, o.u));
    }
    let lo = Math.min(...ts) - margin / ul;
    let hi = Math.max(...ts) + margin / ul;
    const minLen = (0.9 * body.size) / ul;
    if (hi - lo < minLen) {
      const mid = (lo + hi) / 2;
      lo = mid - minLen / 2;
      hi = mid + minLen / 2;
    }
    o.a = add(o.p, mul(o.u, lo));
    o.b = add(o.p, mul(o.u, hi));
  }

  // --- знаки прямого угла ---------------------------------------------------
  // Уголок у основания перпендикуляра: одна сторона — вдоль него, вторая —
  // вдоль прямой, к которой он проведён. У перпендикуляра к плоскости второй
  // стороной служит любая нарисованная прямая этой плоскости через основание
  // (нет такой — знака нет: он появится, когда учитель её проведёт). Сторона
  // смотрит туда, где прямая нарисована дальше.
  const marks = [];
  // Дуги углов: радиус — доля тела, но не длиннее сторон угла. На чертеже
  // размер дуги постоянный в пикселях (как у букв, render.js), cap — потолок
  // по сторонам угла.
  const angleArcs = arcs.map((ar) => {
    const cap = Math.min(0.35 * len(ar.u), 0.35 * len(ar.v));
    return { ...ar, r: Math.min(0.09 * body.size, cap), cap };
  });
  for (const ra of rightAngles) {
    const through = (o) => distToLine(ra.at, o.p, o.u) <= eps * 10;
    let w = ra.along || null;
    if (!w) {
      const inPlane = lines.find((o) => through(o) && Math.abs(dot(norm(o.u), ra.n)) <= 1e-7);
      w = inPlane ? inPlane.u : null;
    }
    if (!w) continue;
    w = norm(w);
    let plus = 0;
    let minus = 0;
    for (const o of lines) {
      if (!sameLine(o.p, o.u, ra.at, w, eps * 10)) continue;
      for (const end of [o.a, o.b]) {
        const t = paramOnLine(end, ra.at, w);
        plus = Math.max(plus, t);
        minus = Math.max(minus, -t);
      }
    }
    const reach = Math.max(plus, minus);
    // cap — потолок по сторонам; на чертеже уголок постоянного размера в
    // пикселях (render.js), иначе на печати мелкого чертежа он пропадал.
    const cap = Math.min(0.4 * len(ra.v), reach > eps ? 0.4 * reach : Infinity);
    const m = Math.min(0.045 * body.size, cap);
    marks.push({
      id: `${ra.id}:ra`, at: ra.at, a: mul(norm(ra.v), m), b: mul(w, plus >= minus ? m : -m),
      cap, step: ra.step, color: ra.color,
    });
  }

  // Описанная сфера всего чертежа (центр — середина габаритного ящика):
  // от неё масштаб камеры. Сфера не зависит от поворота — при вращении
  // чертёж не «дышит»; а след, ушедший далеко от тела, сдвигает центр к себе,
  // и тело не сжимается в точку.
  const all = [];
  for (const n of pointOrder) all.push(points[n].pos);
  for (const o of lines) all.push(o.a, o.b);
  const lo = { x: Infinity, y: Infinity, z: Infinity };
  const hi = { x: -Infinity, y: -Infinity, z: -Infinity };
  for (const sh of sheets) all.push(...sh.pts);
  for (const circle of circles) all.push(...circle.pts);
  if (body.extent) all.push(...body.extent);
  if (!all.length) all.push({ x: -body.size / 2, y: 0, z: 0 }, { x: body.size / 2, y: 0, z: 0 });
  for (const P of all) {
    lo.x = Math.min(lo.x, P.x); lo.y = Math.min(lo.y, P.y); lo.z = Math.min(lo.z, P.z);
    hi.x = Math.max(hi.x, P.x); hi.y = Math.max(hi.y, P.y); hi.z = Math.max(hi.z, P.z);
  }
  const viewCenter = mul(add(lo, hi), 0.5);
  let radius = 0;
  for (const P of all) radius = Math.max(radius, dist(P, viewCenter));

  // Скрытые точки — оформление: scene.hidden = ['M']. Точка остаётся в
  // построениях, но на чертеже (у учеников, в печати) её нет; в редакторе
  // она видна бледной (renderStereo, showHidden).
  for (const name of Array.isArray(scene?.hidden) ? scene.hidden : []) {
    if (points[name]) points[name].concealed = true;
  }
  // Тело «без букв» (срезанные вершины, bare) — вершины не подписываются;
  // у ступенчатого — вершины без имени (V1, V2…).
  if (body.spec?.bare || body.spec?.cut) for (const name of body.order) points[name].concealed = true;
  // «показать O» снимает скрытие телом (scene.shown).
  const shown = new Set(Array.isArray(scene?.shown) ? scene.shown : []);
  for (const name of body.concealed || []) if (points[name] && !shown.has(name)) points[name].concealed = true;
  if (body.spec?.bare || body.spec?.cut) for (const name of shown) if (points[name] && !(scene.hidden || []).includes(name)) points[name].concealed = false;

  for (const [name, c] of Object.entries(coordLabels)) points[name].coords = c;

  // Цвета точек — оформление, не шаг: scene.colors = { M: 'red' }.
  const colors = scene?.colors && typeof scene.colors === 'object' ? scene.colors : {};
  for (const [name, color] of Object.entries(colors)) {
    if (points[name] && color) points[name].color = color;
  }
  // Цвета прямых — тоже оформление: scene.lineColors = { 'A-B': 'red' }.
  // Ключ — сама прямая, а не кусок: ребро AB, его продолжения и отрезок AB
  // красятся вместе.
  const lineColors = scene?.lineColors && typeof scene.lineColors === 'object' ? scene.lineColors : {};
  for (const o of lines) {
    const c = lineColors[lineColorKey(o.ref)];
    if (c) { o.color = c; o.painted = true; }
  }
  // Цвета отрезков — кусок прямой между двумя точками: scene.segmentColors =
  // { 'A-M': 'red' }. Ложится поверх цвета прямой; линия, на которой лежит
  // кусок, получает colorRanges в своих долях (0 — a, 1 — b).
  const segColors = scene?.segmentColors && typeof scene.segmentColors === 'object' ? scene.segmentColors : {};
  for (const [key, color] of Object.entries(segColors)) {
    const ref = refOfLineColorKey(key);
    if (!color || !Array.isArray(ref)) continue;
    const P = points[ref[0]]?.pos;
    const Q = points[ref[1]]?.pos;
    if (!P || !Q || dist(P, Q) <= eps) continue;
    const u = sub(Q, P);
    for (const o of lines) {
      if (!sameLine(o.p, o.u, P, u, eps * 10)) continue;
      const d = sub(o.b, o.a);
      let t0 = paramOnLine(P, o.a, d);
      let t1 = paramOnLine(Q, o.a, d);
      if (t0 > t1) [t0, t1] = [t1, t0];
      t0 = Math.max(0, t0);
      t1 = Math.min(1, t1);
      if (t1 - t0 <= 1e-9) continue;
      (o.colorRanges = o.colorRanges || []).push({ t0, t1, color });
    }
  }

  // Скрытые прямые и отрезки — оформление, как цвет: scene.hiddenLines =
  // ['A-B'] (прямая целиком, с продолжениями), scene.hiddenSegments = ['A-M']
  // (кусок между точками). Линия остаётся в построениях; на чертеже её нет,
  // в редакторе она бледная (renderStereo, showHidden).
  const hidLines = new Set(Array.isArray(scene?.hiddenLines) ? scene.hiddenLines : []);
  for (const o of lines) if (hidLines.has(lineColorKey(o.ref))) o.concealed = true;
  for (const key of Array.isArray(scene?.hiddenSegments) ? scene.hiddenSegments : []) {
    const ref = refOfLineColorKey(key);
    if (!Array.isArray(ref)) continue;
    const P = points[ref[0]]?.pos;
    const Q = points[ref[1]]?.pos;
    if (!P || !Q || dist(P, Q) <= eps) continue;
    const u = sub(Q, P);
    for (const o of lines) {
      if (!sameLine(o.p, o.u, P, u, eps * 10)) continue;
      const d = sub(o.b, o.a);
      let t0 = paramOnLine(P, o.a, d);
      let t1 = paramOnLine(Q, o.a, d);
      if (t0 > t1) [t0, t1] = [t1, t0];
      t0 = Math.max(0, t0);
      t1 = Math.min(1, t1);
      if (t1 - t0 <= 1e-9) continue;
      (o.hideRanges = o.hideRanges || []).push({ t0, t1 });
    }
  }

  // Цвета сечений и плоскостей — оформление по id шага: scene.polyColors =
  // { <id шага>: 'green' }. Красится и заливка, и контур сечения — так на
  // одном теле различаются два сечения.
  const polyColors = scene?.polyColors && typeof scene.polyColors === 'object' ? scene.polyColors : {};
  for (const pg of polys) {
    const c = polyColors[pg.id] || (pg.base && polyColors[pg.base]);
    if (c) { pg.color = c; pg.painted = true; }
  }

  return {
    body, points, pointOrder, lines, polys, circles, marks, arcs: angleArcs, lengthMarks, texts, sheets, steps, opsById, planes: planeDefs, frames,
    hiddenBodies: new Set(Array.isArray(scene?.hiddenBodies) ? scene.hiddenBodies : []),
    radius, viewCenter, center: body.center,
  };
}

class StepError extends Error {}

/** Ошибка последней операции (для проверки перед добавлением в журнал). */
export function tryAppendOp(scene, op) {
  const next = { ...scene, ops: [...(scene?.ops || []), op] };
  const model = evaluateScene(next);
  const last = model.steps[model.steps.length - 1];
  return { ok: last.ok, error: last.error, note: last.created.note, scene: next, model };
}

/** Все имена точек, использованные в операции. */
export function opPointNames(op) {
  const out = [];
  const fromRef = (r) => { if (isPairRef(r)) out.push(...r); };
  const fromPlane = (p) => { if (Array.isArray(p)) out.push(...p); };
  switch (op.type) {
    case 'pointOnLine': fromRef(op.ref); break;
    case 'pointOnFace': out.push(...(op.face || [])); break;
    case 'image':
      if (op.of) out.push(op.of);
      if (op.center) out.push(op.center);
      fromRef(op.ref);
      fromPlane(op.plane);
      for (const part of op.by || []) fromRef(part.ref);
      break;
    case 'segment': case 'line': fromRef(op.ref); break;
    case 'parallel': fromRef(op.ref); out.push(op.through); break;
    case 'perp': fromRef(op.ref); fromPlane(op.plane); fromPlane(op.within); out.push(op.from); break;
    case 'perpPlane': case 'parPlane': fromRef(op.ref); fromRef(op.line); fromPlane(op.plane); if (op.from) out.push(op.from); break;
    case 'angle': fromRef(op.ref); fromPlane(op.plane); break;
    case 'planeLine': fromPlane(op.plane); fromPlane(op.plane2); break;
    case 'dihedral': fromRef(op.edge); fromPlane(op.plane); fromPlane(op.plane2); out.push(...(op.pts || [])); break;
    case 'commonPerp': fromRef(op.l1); fromRef(op.l2); break;
    case 'vector': case 'vecCoords': fromRef(op.ref); break;
    case 'axes': out.push(op.center, ...(op.pts || [])); break;
    case 'coords': out.push(...(op.pts || [])); break;
    case 'planeEq': case 'normal': fromPlane(op.plane); if (op.from) out.push(op.from); break;
    case 'angleMark': fromRef(op.l1); fromRef(op.l2); out.push(...(op.pts || [])); break;
    case 'lengthMark': fromRef(op.ref); break;
    case 'text': if (op.near) out.push(op.near); break;
    case 'intersect': fromRef(op.l1); fromRef(op.l2); break;
    case 'lineCircle': fromRef(op.ref); if (Array.isArray(op.circle)) out.push(...op.circle); break;
    case 'trace': fromRef(op.ref); fromPlane(op.plane); break;
    case 'section': case 'plane': case 'fill': out.push(...(op.pts || [])); break;
    case 'circle': fromPlane(op.plane); out.push(...(op.pts || [])); if (op.center) out.push(op.center); if (op.through) out.push(op.through); break;
    case 'level': if (op.through) out.push(op.through); break;
    case 'pointOnCircle': case 'pointOnBody': if (op.center) out.push(op.center); break;
    case 'sheet': if (op.through) out.push(op.through); if (Array.isArray(op.pts)) out.push(...op.pts); break;
    default: break;
  }
  return out;
}

/** Шаги, которые считаются в системе координат. */
export const FRAME_OPS = ['coords', 'vecCoords', 'planeEq', 'normal'];

/**
 * Удалить операцию вместе со всем, что от неё зависит.
 * @returns {{ scene, removed: string[] }} removed — id удалённых операций
 */
export function removeOpCascade(scene, opId) {
  const ops = scene?.ops || [];
  const idx = ops.findIndex((o) => o.id === opId);
  if (idx < 0) return { scene, removed: [] };
  const deadNames = new Set();
  const deadIds = new Set([opId]);
  const mark = (op) => {
    for (const n of [op.name, op.name2, op.at, op.foot]) if (n) deadNames.add(n);
    deadIds.add(op.id);
  };
  mark(ops[idx]);
  for (let i = idx + 1; i < ops.length; i++) {
    const op = ops[i];
    const usesName = opPointNames(op).some((n) => deadNames.has(n));
    // Координаты без выбранной системы держатся на последних осях до шага
    const axesId = FRAME_OPS.includes(op.type)
      ? op.frame || ops.slice(0, i).reverse().find((o) => o.type === 'axes')?.id : null;
    const usesStep = [op.ref, op.l1, op.l2, op.line, op.plane, op.plane2, op.within, op.circle, axesId]
      .some((r) => typeof r === 'string' && deadIds.has(r));
    if (usesName || usesStep) mark(op);
  }
  const next = { ...scene, ops: ops.filter((o) => !deadIds.has(o.id)) };
  if (scene?.colors) next.colors = withoutKeys(scene.colors, deadNames);
  if (scene?.hidden) {
    next.hidden = scene.hidden.filter((n) => !deadNames.has(n));
    if (!next.hidden.length) delete next.hidden;
  }
  for (const field of ['lineColors', 'segmentColors']) {
    if (!scene?.[field]) continue;
    next[field] = Object.fromEntries(Object.entries(scene[field]).filter(([k]) => {
      const ref = refOfLineColorKey(k);
      return Array.isArray(ref) ? !ref.some((n) => deadNames.has(n)) : !deadIds.has(ref);
    }));
  }
  for (const field of ['hiddenLines', 'hiddenSegments']) {
    if (!scene?.[field]) continue;
    next[field] = scene[field].filter((k) => {
      const ref = refOfLineColorKey(k);
      return Array.isArray(ref) ? !ref.some((n) => deadNames.has(n)) : !deadIds.has(ref);
    });
    if (!next[field].length) delete next[field];
  }
  if (scene?.polyColors) {
    next.polyColors = withoutKeys(scene.polyColors, deadIds);
    if (!Object.keys(next.polyColors).length) delete next.polyColors;
  }
  return {
    scene: next,
    removed: ops.filter((o) => deadIds.has(o.id)).map((o) => o.id),
  };
}

/** Переименовать точку во всём журнале. Вершины тела не переименовываются. */
export function renamePointInScene(scene, from, to) {
  const swap = (n) => (n === from ? to : n);
  const swapRef = (r) => (isPairRef(r) ? r.map(swap) : r);
  const ops = (scene?.ops || []).map((op) => {
    const o = { ...op };
    if (o.name) o.name = swap(o.name);
    if (o.name2) o.name2 = swap(o.name2);
    if (o.edge) o.edge = swapRef(o.edge);
    if (Array.isArray(o.plane2)) o.plane2 = o.plane2.map(swap);
    if (o.through) o.through = swap(o.through);
    if (o.center) o.center = swap(o.center);
    if (o.from) o.from = swap(o.from);
    if (o.at) o.at = swap(o.at);
    if (o.foot) o.foot = swap(o.foot);
    if (o.near) o.near = swap(o.near);
    if (o.ref) o.ref = swapRef(o.ref);
    if (o.l1) o.l1 = swapRef(o.l1);
    if (o.l2) o.l2 = swapRef(o.l2);
    if (Array.isArray(o.circle)) o.circle = o.circle.map(swap);
    if (Array.isArray(o.plane)) o.plane = o.plane.map(swap);
    if (Array.isArray(o.within)) o.within = o.within.map(swap);
    if (o.line) o.line = swapRef(o.line);
    if (o.face) o.face = o.face.map(swap);
    if (o.pts) o.pts = o.pts.map(swap);
    if (o.of) o.of = swap(o.of);
    if (Array.isArray(o.by)) o.by = o.by.map((part) => ({ ...part, ref: swapRef(part.ref) }));
    return o;
  });
  const next = { ...scene, ops };
  if (scene?.colors) {
    next.colors = Object.fromEntries(Object.entries(scene.colors).map(([k, v]) => [swap(k), v]));
  }
  if (scene?.hidden) next.hidden = scene.hidden.map(swap);
  if (scene?.shown) next.shown = scene.shown.map(swap);
  for (const field of ['lineColors', 'segmentColors']) {
    if (!scene?.[field]) continue;
    next[field] = Object.fromEntries(Object.entries(scene[field]).map(([k, v]) => {
      const ref = refOfLineColorKey(k);
      return [Array.isArray(ref) ? lineColorKey(ref.map(swap)) : k, v];
    }));
  }
  for (const field of ['hiddenLines', 'hiddenSegments']) {
    if (!scene?.[field]) continue;
    next[field] = scene[field].map((k) => {
      const ref = refOfLineColorKey(k);
      return Array.isArray(ref) ? lineColorKey(ref.map(swap)) : k;
    });
  }
  return next;
}

/**
 * Переименовать любую точку — построенную или вершину тела. Вершина меняет
 * имя в самом теле (scene.body.names), построения и цвета переписываются.
 * @returns {{ scene } | { error }}
 */
export function renamePoint(scene, from, to) {
  if (!POINT_NAME_RE.test(to || '')) return { error: 'Имя — латинская буква, можно с цифрами: K, M1' };
  const model = evaluateScene(scene);
  const pt = model.points[from];
  if (!pt) return { error: `Нет точки ${prettyName(from)}` };
  if (from === to) return { scene };
  if (model.points[to]) return { error: `Имя ${prettyName(to)} уже занято` };
  const next = renamePointInScene(scene, from, to);
  if (pt.kind === 'vertex' && model.body.group) {
    // Вершина части группы: имя — в описании этой части (names).
    const { part, name: local } = model.body.localName[from];
    const spec = normalizeBodySpec(scene.body);
    const { at, frame, ...ps } = spec.parts[part];
    if (ps.kind === 'blocks') return { error: 'Вершину ступенчатого тела в группе переименуйте строкой «вершины …»' };
    const pb = buildBody(ps);
    const display = Object.fromEntries(Object.entries(model.body.localName).filter(([, v]) => v.part === part).map(([g, v]) => [v.name, g]));
    const names = pb.order.map((n) => (n === local ? to : display[n] || n));
    const parts = spec.parts.map((p, i) => (i === part ? { ...ps, names, at, ...(frame ? { frame } : {}) } : p));
    next.body = { ...spec, parts };
    return { scene: next };
  }
  if (pt.kind === 'vertex' && model.body.coordOf) {
    // Ступенчатое тело: имя вершины — по её координате (labels).
    const labels = { ...(normalizeBodySpec(scene.body).labels || {}) };
    for (const [k, v] of Object.entries(labels)) if (v === from) delete labels[k];
    labels[model.body.coordOf[from]] = to;
    next.body = { ...normalizeBodySpec(scene.body), labels };
    return { scene: next };
  }
  if (pt.kind === 'vertex') {
    const names = model.body.order.map((n) => (n === from ? to : n));
    next.body = { ...normalizeBodySpec(scene.body), names };
  }
  return { scene: next };
}

function withoutKeys(obj, keys) {
  return Object.fromEntries(Object.entries(obj || {}).filter(([k]) => !keys.has(k)));
}

/**
 * Покрасить точки (или снять цвет: color = '' / null). Цвет — оформление,
 * в журнал шагов не попадает. Пустой объект colors из сцены убирается.
 */
export function setPointColors(scene, names, color) {
  const colors = { ...(scene?.colors || {}) };
  for (const n of names) {
    if (color) colors[n] = color; else delete colors[n];
  }
  const next = { ...scene, colors };
  if (!Object.keys(colors).length) delete next.colors;
  return next;
}

/**
 * Скрыть точки (hidden = true) или показать снова. Оформление, не шаг:
 * точка остаётся в построениях. Пустой список из сцены убирается.
 */
export function setPointsHidden(scene, names, hidden = true) {
  const set = new Set(scene?.hidden || []);
  // Точки, скрытые самим телом (вершины без имени, тела вращения), «показать»
  // открывает списком shown.
  const body = buildBody(scene?.body);
  const byBody = new Set([...(body.concealed || []), ...(body.spec?.bare || body.spec?.cut ? body.order : [])]);
  const shown = new Set(scene?.shown || []);
  for (const n of names) {
    if (hidden) { set.add(n); shown.delete(n); } else {
      set.delete(n);
      if (byBody.has(n)) shown.add(n);
    }
  }
  const next = { ...scene, hidden: [...set], shown: [...shown] };
  if (!next.hidden.length) delete next.hidden;
  if (!next.shown.length) delete next.shown;
  return next;
}

/**
 * Скрыть прямые (field = 'hiddenLines', ключи lineColorKey) или отрезки
 * ('hiddenSegments', ключи «A-M») — или показать снова. Оформление, не шаг.
 */
export function setLinesHidden(scene, keys, hidden = true, field = 'hiddenLines') {
  const set = new Set(scene?.[field] || []);
  for (const k of keys) {
    if (hidden) set.add(k); else set.delete(k);
  }
  const next = { ...scene, [field]: [...set] };
  if (!next[field].length) delete next[field];
  return next;
}

/** Видимость тела по его порядковому индексу. Геометрия и журнал остаются в сцене. */
export function setBodyHidden(scene, part, hidden = true) {
  const parts = new Set(Array.isArray(scene.hiddenBodies) ? scene.hiddenBodies : []);
  if (hidden) parts.add(part); else parts.delete(part);
  const next = { ...scene, hiddenBodies: [...parts] };
  if (!parts.size) delete next.hiddenBodies;
  return next;
}

/**
 * Команда «скрыть / показать» (точки, прямые, отрезки, тело, «все»)
 * → новая сцена. Общая для строки команд и блока ```stereo.
 * @returns {{ scene } | { error }}
 */
export function applyHideCommand(scene, r) {
  const model = evaluateScene(scene);
  if (r.names === 'all') {
    let next = setPointsHidden(scene, [...(scene.hidden || [])], false);
    next = { ...next };
    delete next.hiddenLines;
    delete next.hiddenSegments;
    delete next.hiddenBodies;
    return { scene: next };
  }
  if (r.bodyPart != null) {
    const count = model.body.parts?.length ?? (model.body.spec.kind === 'space' ? 0 : 1);
    if (!Number.isInteger(r.bodyPart) || r.bodyPart < 0 || r.bodyPart >= count) {
      return { error: `Нет тела ${r.bodyPart + 1}: тел на чертеже ${count}` };
    }
    return { scene: setBodyHidden(scene, r.bodyPart, r.hidden) };
  }
  const lines = r.lines || [];
  const segs = r.segments || [];
  const missing = [...(r.names || []), ...lines.flat(), ...segs.flat()].filter((n) => !model.points[n]);
  if (missing.length) return { error: `Нет точки ${missing.map(prettyName).join(', ')}` };
  if (r.hidden) {
    for (const [a, b] of [...lines, ...segs]) {
      const err = segmentColorError(model, a, b);
      if (err) return { error: err.replace('не лежит на нарисованной линии', 'не нарисован — скрывать нечего') };
    }
  }
  let next = scene;
  if (r.names?.length) next = setPointsHidden(next, r.names, r.hidden);
  if (lines.length) next = setLinesHidden(next, lines.map(lineColorKey), r.hidden, 'hiddenLines');
  if (segs.length) next = setLinesHidden(next, segs.map(lineColorKey), r.hidden, 'hiddenSegments');
  return { scene: next };
}

/**
 * Ключ цвета прямой: пара точек — без учёта порядка («A-A1»), прямая по
 * ссылке (параллельная) — «#<id шага>».
 */
export function lineColorKey(ref) {
  if (isPairRef(ref)) return [...ref].sort().join('-');
  return `#${ref}`;
}

/** Обратно: «A-A1» → ['A', 'A1'], «#o12» → 'o12'. */
export function refOfLineColorKey(key) {
  const k = String(key);
  return k.startsWith('#') ? k.slice(1) : k.split('-');
}

/** Покрасить прямые по ключам lineColorKey (color = '' — снять). */
export function setLineColors(scene, keys, color) {
  const lineColors = { ...(scene?.lineColors || {}) };
  for (const k of keys) {
    if (color) lineColors[k] = color; else delete lineColors[k];
  }
  const next = { ...scene, lineColors };
  if (!Object.keys(lineColors).length) delete next.lineColors;
  return next;
}

/** Покрасить отрезки (куски прямых) по ключам «A-M» (color = '' — снять). */
export function setSegmentColors(scene, keys, color) {
  const segmentColors = { ...(scene?.segmentColors || {}) };
  for (const k of keys) {
    if (color) segmentColors[k] = color; else delete segmentColors[k];
  }
  const next = { ...scene, segmentColors };
  if (!Object.keys(segmentColors).length) delete next.segmentColors;
  return next;
}

/** Покрасить сечения/плоскости по id их шагов (color = '' — снять). */
export function setPolyColors(scene, ids, color) {
  const polyColors = { ...(scene?.polyColors || {}) };
  for (const id of ids) {
    if (color) polyColors[id] = color; else delete polyColors[id];
  }
  const next = { ...scene, polyColors };
  if (!Object.keys(polyColors).length) delete next.polyColors;
  return next;
}

/**
 * Сечение/плоскость/закраска через названные точки (для команды
 * «цвет сечения MNB …»): сначала шаг, построенный ровно по этим точкам,
 * иначе — последний, в плоскости которого все они лежат.
 * @returns {string | null} id шага
 */
export function polyThroughPoints(model, names) {
  const want = [...names].sort().join(',');
  for (let i = model.polys.length - 1; i >= 0; i--) {
    const op = model.opsById[model.polys[i].id];
    if (Array.isArray(op?.pts) && [...op.pts].sort().join(',') === want) return op.id;
  }
  const tol = 1e-5 * model.body.size;
  for (let i = model.polys.length - 1; i >= 0; i--) {
    const pg = model.polys[i];
    if (pg.pts.length < 3) continue;
    // Нормаль Ньюэлла — устойчива и для почти вырожденных углов.
    const n = { x: 0, y: 0, z: 0 };
    pg.pts.forEach((a, k) => {
      const b = pg.pts[(k + 1) % pg.pts.length];
      n.x += (a.y - b.y) * (a.z + b.z);
      n.y += (a.z - b.z) * (a.x + b.x);
      n.z += (a.x - b.x) * (a.y + b.y);
    });
    if (len(n) < 1e-12) continue;
    const u = norm(n);
    const d = dot(u, pg.pts[0]);
    if (names.every((nm) => Math.abs(dot(u, model.points[nm].pos) - d) <= tol)) return pg.id;
  }
  return null;
}

/** Точки модели, лежащие на прямой p + t·u, по возрастанию t. */
function pointsOnLine(model, p, u) {
  const tol = 1e-5 * model.body.size;
  const out = [];
  for (const name of model.pointOrder) {
    const pt = model.points[name];
    if (pt.alias || distToLine(pt.pos, p, u) > tol) continue;
    out.push({ name, t: paramOnLine(pt.pos, p, u) });
  }
  return out.sort((a, b) => a.t - b.t);
}

/**
 * Кусок прямой под кликом: две соседние точки на ней вокруг pos.
 * @param line — { p, u } прямой, по которой кликнули
 * @returns {[string, string] | null} null — с одной стороны точек нет
 */
export function segmentAt(model, line, pos) {
  if (!line?.p || !line?.u || !pos) return null;
  const pts = pointsOnLine(model, line.p, line.u);
  const tc = paramOnLine(pos, line.p, line.u);
  let left = null;
  let right = null;
  for (const q of pts) {
    if (q.t <= tc) left = q;
    else if (!right) right = q;
  }
  if (!left || !right || Math.abs(right.t - left.t) < 1e-9) return null;
  return [left.name, right.name];
}

/** Можно ли покрасить отрезок AB: обе точки есть и лежат на нарисованной линии. */
export function segmentColorError(model, a, b) {
  const P = model.points[a]?.pos;
  const Q = model.points[b]?.pos;
  if (!P || !Q) return `Нет точки ${prettyName(P ? b : a)}`;
  if (dist(P, Q) <= 1e-6 * model.body.size) return `Точки ${prettyName(a)} и ${prettyName(b)} совпадают`;
  const u = sub(Q, P);
  const drawn = model.lines.some((o) => sameLine(o.p, o.u, P, u, 1e-5 * model.body.size));
  return drawn ? null : `Отрезок ${prettyName(a)}${prettyName(b)} не лежит на нарисованной линии`;
}

/**
 * Команда цвета («цвет MN красный», «цвет прямой AB …», «цвет отрезка AM …»,
 * «цвет сечения MNB …»)
 * → новая сцена. Общая для строки команд и блока ```stereo.
 * @returns {{ scene } | { error }}
 */
export function applyColorCommand(scene, r) {
  const model = evaluateScene(scene);
  const lines = r.lines || [];
  const segs = r.segments || [];
  const planes = r.planes || [];
  const missing = [...(r.names || []), ...lines.flat(), ...segs.flat(), ...planes.filter(Array.isArray).flat()].filter((n) => !model.points[n]);
  if (missing.length) return { error: `Нет точки ${missing.map(prettyName).join(', ')}` };
  if (r.color) {
    for (const [a, b] of segs) {
      const err = segmentColorError(model, a, b);
      if (err) return { error: err };
    }
  }
  const polyIds = [];
  for (const names of planes) {
    // «цвет сечения (K||ABC) …» — плоскость-шаг по ссылке
    if (!Array.isArray(names)) { polyIds.push(names); continue; }
    const id = polyThroughPoints(model, names);
    if (!id) return { error: `Через ${names.map(prettyName).join('')} не построено ни сечения, ни плоскости` };
    polyIds.push(id);
  }
  let next = setPointColors(scene, r.names || [], r.color);
  if (lines.length) next = setLineColors(next, lines.map(lineColorKey), r.color);
  if (segs.length) next = setSegmentColors(next, segs.map(lineColorKey), r.color);
  if (polyIds.length) next = setPolyColors(next, polyIds, r.color);
  return { scene: next };
}
