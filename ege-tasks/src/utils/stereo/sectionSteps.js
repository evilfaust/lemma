// Построение сечения по шагам: журнал операций движка (стороны в гранях,
// параллельные, следы, след на основании через проекции). Им пользуются
// генератор задач (sectionTasks.js) и редактор («сечение по шагам», expand.js).
// Отдельно от генератора намеренно: блок ```stereo читают и ученики, а тянуть
// к ним весь генератор незачем.

import { prettyName } from './bodies';
import { intersectLinePlane } from './geometry';
import { sub, add, dot, dist, norm, distToLine, paramOnLine } from './vec3';

const VERTEX_NAMES = ['L', 'P', 'Q', 'R', 'E', 'F', 'G'];
const TRACE_NAMES = ['X', 'Y', 'Z', 'T', 'U', 'V', 'W'];
// Запас имён для чертежа редактора, где часть букв уже занята
const SPARE_NAMES = ['L', 'P', 'Q', 'R', 'E', 'F', 'G', 'X', 'Y', 'Z', 'T', 'U', 'V', 'W'].flatMap((c) => [c, `${c}1`, `${c}2`, `${c}3`]);
// Дальше этого (в размерах тела) след уводит чертёж за край листа
const FAR_TRACE = 2.6;
const FAR_TRACE_EDITOR = 4;

// Ребро по-учебному: вершина пирамиды первой («SA»), иначе по алфавиту и
// индексу («A₁D₁», а не «D₁A₁»). Доля переворачивается вместе с ребром.
export function orientEdge(body, edge, ratio) {
  const apex = body.spec.kind === 'pyramid' || body.spec.kind === 'tetra' ? body.order[body.order.length - 1] : null;
  const key = (n) => [n.charCodeAt(0), Number(n.slice(1) || 0)];
  const [u, v] = edge;
  const flip = apex && (u === apex || v === apex)
    ? v === apex
    : key(u)[0] > key(v)[0] || (key(u)[0] === key(v)[0] && key(u)[1] > key(v)[1]);
  return flip ? { edge: [v, u], ratio: [ratio[1], ratio[0]] } : { edge: [u, v], ratio: [...ratio] };
}

// Грань по-учебному: вершина пирамиды первой («SAB»), иначе с наименьшей
// вершины основания, обход сохраняется («AA₁D₁D», а не «DAA₁D₁»). Движку
// порядок имён грани не важен (findFace ищет по набору).
export function faceNames(body, verts) {
  const apex = body.spec.kind === 'pyramid' || body.spec.kind === 'tetra' ? body.order[body.order.length - 1] : null;
  const rank = (n) => (n === apex ? -1 : body.order.indexOf(n));
  let start = 0;
  verts.forEach((n, i) => { if (rank(n) < rank(verts[start])) start = i; });
  const rot = [...verts.slice(start), ...verts.slice(0, start)];
  // из двух направлений обхода — то, где следующая вершина «меньше»
  const rev = [rot[0], ...rot.slice(1).reverse()];
  return rank(rev[1]) < rank(rot[1]) ? rev : rot;
}

// ─── построение методом следов ────────────────────────────────────────────

/**
 * Журнал построения сечения по данным точкам.
 *
 * Генератору заданий хватает `constructSection(body, given, poly)`. Редактор
 * («сечение по шагам») строит на готовом чертеже и передаёт opts:
 *   taken    — занятые имена (новые точки их не берут);
 *   existing — точки чертежа [{ name, pos }]: попали в них — шага не нужно;
 *   notes    — подписать шаги словами;
 *   base     — не сошлось обычными следами — строить след на основании
 *              через проекции точек.
 * @returns {{ ops, traces, parallels, names } | null} — null, если не сошлось
 */
export function constructSection(body, given, poly, opts = null) {
  const size = body.size;
  const eps = 1e-6 * size;
  const inPlane = (f, p) => Math.abs(dot(f.n, p) - f.d) <= eps * 50;
  const used = new Set([...body.order, ...given.map((g) => g.name), ...(opts?.taken || [])]);
  const fresh = (list) => {
    const n = (opts ? [...list, ...SPARE_NAMES] : list).find((x) => !used.has(x));
    if (!n) return null;
    used.add(n);
    return n;
  };
  const known = given.map((g) => ({ name: g.name, pos: g.pos }));
  const nameAt = (p) => known.find((k) => dist(k.pos, p) <= eps * 100)?.name || null;
  const existingAt = (p) => (opts?.existing || []).find((k) => dist(k.pos, p) <= eps * 100)?.name || null;
  const edgeOf = (p) => body.edges.find(([u, v]) => {
    const U = body.vertices[u];
    const D = sub(body.vertices[v], U);
    const t = paramOnLine(p, U, D);
    return t > 1e-6 && t < 1 - 1e-6 && distToLine(p, U, D) <= eps * 100;
  }) || null;

  // Стороны сечения и их грани
  const todo = [];
  for (let i = 0; i < poly.length; i += 1) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const face = body.faces.find((f) => inPlane(f, a) && inPlane(f, b));
    if (!face) return null;
    todo.push({ face, a, b });
  }

  const ops = [];
  const done = [];
  let seq = 0;
  const op = (o, note) => {
    seq += 1;
    const x = { id: `c${seq}`, ...o, ...(opts?.notes && note ? { note } : {}) };
    ops.push(x);
    return x;
  };
  const P = prettyName;
  const nm = (arr) => arr.map(P).join('');
  const faceText = (f) => `(${nm(faceNames(body, f.verts))})`;
  let traces = 0;
  let parallels = 0;

  // Недостающие концы стороны — пересечением прямой (l1) с рёбрами грани
  const closeSide = (side, l1, why) => {
    for (const E of [side.a, side.b]) {
      if (nameAt(E)) continue;
      const have = existingAt(E);
      if (have) { known.push({ name: have, pos: E }); continue; }
      const edge = edgeOf(E);
      if (!edge) return false;
      const name = fresh(VERTEX_NAMES);
      if (!name) return false;
      op({ type: 'intersect', name, l1, l2: orientEdge(body, edge, [1, 1]).edge });
      known.push({ name, pos: E });
    }
    side.na = nameAt(side.a);
    side.nb = nameAt(side.b);
    // Сторона, идущая по ребру тела, уже нарисована
    const isEdge = opts && body.edges.some((e) => e.includes(side.na) && e.includes(side.nb));
    if (!isEdge) op({ type: 'segment', ref: [side.na, side.nb] }, why || `Сторона сечения в грани ${faceText(side.face)}`);
    done.push(side);
    todo.splice(todo.indexOf(side), 1);
    return true;
  };
  const refOf = (d) => d.ref || [d.na, d.nb];

  // D. След на основании: M′ и N′ — проекции точек вдоль боковых рёбер (или из
  // вершины пирамиды), X = MN ∩ M′N′ лежит и в основании, и в плоскости сечения.
  const footing = opts?.base ? baseProjection(body) : null;
  const feet = new Map();
  const footOf = (g) => {
    if (feet.has(g.name)) return feet.get(g.name);
    const pos = footing.project(g.pos);
    if (!pos) return null;
    let name = existingAt(pos) || nameAt(pos);
    if (!name) {
      name = fresh([`${g.name}1`, `${g.name}0`, ...TRACE_NAMES]);
      if (!name) return null;
      const edge = edgeOf(pos);
      const line = footing.apex ? [footing.apex, g.name] : op({
        type: 'parallel', through: g.name, ref: [...footing.lateral],
      }, `Проекция точки ${P(g.name)} на основание — параллельно боковому ребру`).id;
      const why = `${P(name)} — проекция точки ${P(g.name)} на основание`;
      if (edge) op({ type: 'intersect', name, l1: line, l2: orientEdge(body, edge, [1, 1]).edge }, why);
      else op({ type: 'trace', name, ref: line, plane: faceNames(body, footing.face.verts) }, why);
    }
    const foot = { name, pos };
    feet.set(g.name, foot);
    return foot;
  };
  const baseStep = (limit) => {
    if (!footing) return false;
    const F = footing.face;
    const spots = known.filter((k) => !inPlane(F, k.pos));
    const inBase = known.filter((k) => inPlane(F, k.pos));
    if (inBase.length >= 2 || done.some((d) => d.face === F)) return false;
    const cands = [];
    for (let i = 0; i < spots.length; i += 1) {
      for (let j = i + 1; j < spots.length; j += 1) {
        const [A, B] = [spots[i], spots[j]];
        const [a1, b1] = [footing.project(A.pos), footing.project(B.pos)];
        if (!a1 || !b1 || dist(a1, b1) < 0.02 * size) continue;
        const r = intersectLinePlane({ p: A.pos, u: sub(B.pos, A.pos) }, { n: F.n, d: F.d }, size);
        if (r.kind === 'point') {
          if (nameAt(r.point)) continue;
          if (inBase.some((k) => dist(k.pos, r.point) < 0.05 * size)) continue;
          // Без новых проекций — дешевле: концы на боковых рёбрах
          const cost = [a1, b1].filter((p) => !existingAt(p) && !nameAt(p)).length;
          cands.push({ A, B, T: r.point, far: dist(r.point, body.center), cost });
        } else if (r.kind === 'parallel' && inBase.length === 1) {
          const line = op({
            type: 'parallel', through: inBase[0].name, ref: [A.name, B.name],
          }, `${nm([A.name, B.name])} ∥ основанию — след идёт параллельно ${nm([A.name, B.name])}`);
          parallels += 1;
          const side = todo.find((s) => s.face === F);
          if (side) { side.ref = line.id; return closeSide(side, line.id); }
          done.push({ face: F, a: inBase[0].pos, b: add(inBase[0].pos, sub(B.pos, A.pos)), ref: line.id });
          return true;
        }
      }
    }
    const c = cands.filter((x) => x.far <= limit * size).sort((x, y) => x.cost - y.cost || x.far - y.far)[0];
    if (!c) return false;
    const f1 = footOf(c.A);
    const f2 = footOf(c.B);
    if (!f1 || !f2) return false;
    let name = existingAt(c.T);
    if (!name) {
      name = fresh(TRACE_NAMES);
      if (!name) return false;
      op({ type: 'intersect', name, l1: [c.A.name, c.B.name], l2: [f1.name, f2.name] },
        `${P(name)} = ${nm([c.A.name, c.B.name])} ∩ ${nm([f1.name, f2.name])} — точка следа на основании`);
    }
    known.push({ name, pos: c.T });
    traces += 1;
    const all = known.filter((k) => inPlane(F, k.pos));
    // Основание сечение не пересекает — след всё равно нужен боковым граням
    if (all.length >= 2 && !todo.some((s) => s.face === F)) {
      done.push({ face: F, a: all[0].pos, b: all[1].pos, na: all[0].name, nb: all[1].name });
    }
    return true;
  };

  for (let iter = 0; todo.length && iter < 40; iter += 1) {
    // A. В грани две известные точки — сторона проводится сразу
    const ready = todo.find((s) => known.filter((k) => inPlane(s.face, k.pos)).length >= 2);
    if (ready) {
      const pts = known.filter((k) => inPlane(ready.face, k.pos));
      let best = [pts[0], pts[1]];
      for (const p of pts) for (const q of pts) if (dist(p.pos, q.pos) > dist(best[0].pos, best[1].pos)) best = [p, q];
      const pair = [best[0].name, best[1].name];
      if (!closeSide(ready, pair, `${P(pair[0])} и ${P(pair[1])} лежат в грани ${faceText(ready.face)}`)) return null;
      continue;
    }
    // B. Противоположная грань уже рассечена — сторона ей параллельна
    let advanced = false;
    for (const s of todo) {
      const Z = known.find((k) => inPlane(s.face, k.pos));
      const par = Z && done.find((d) => dot(d.face.n, s.face.n) < -0.999999);
      if (!par) continue;
      const p = op({ type: 'parallel', through: Z.name, ref: refOf(par) }, `Грани ${faceText(par.face)} и ${faceText(s.face)} параллельны — стороны сечения тоже`);
      parallels += 1;
      if (!closeSide(s, p.id)) return null;
      advanced = true;
      break;
    }
    if (advanced) continue;
    // C. След: продолжить готовую сторону до плоскости грани с одной точкой
    const cands = [];
    for (const s of todo) {
      const Z = known.find((k) => inPlane(s.face, k.pos));
      if (!Z) continue;
      for (const d of done) {
        if (Math.abs(dot(d.face.n, s.face.n)) > 0.999999) continue;
        const r = intersectLinePlane({ p: d.a, u: sub(d.b, d.a) }, { n: s.face.n, d: s.face.d }, size);
        if (r.kind !== 'point' || dist(r.point, Z.pos) < 0.05 * size || nameAt(r.point)) continue;
        cands.push({ s, d, T: r.point, far: dist(r.point, body.center) });
      }
    }
    cands.sort((x, y) => x.far - y.far);
    const near = cands[0] && cands[0].far <= FAR_TRACE * size;
    if (!near && (baseStep(FAR_TRACE) || (!cands.length && baseStep(FAR_TRACE_EDITOR)))) continue;
    if (!cands.length) return null;
    const c = cands[0];
    // след слишком далеко — чертёж не поместится
    if (c.far > (opts ? FAR_TRACE_EDITOR : FAR_TRACE) * size) return null;
    const have = existingAt(c.T);
    if (have) { known.push({ name: have, pos: c.T }); traces += 1; continue; }
    const name = fresh(TRACE_NAMES);
    if (!name) return null;
    op({ type: 'trace', name, ref: refOf(c.d), plane: faceNames(body, c.s.face.verts) },
      `${P(name)} — точка следа в плоскости ${faceText(c.s.face)}`);
    known.push({ name, pos: c.T });
    traces += 1;
  }
  if (todo.length) return null;
  op({ type: 'section', pts: given.map((g) => g.name) });
  let names = poly.map((p) => nameAt(p));
  if (names.some((n) => !n)) return null;
  // Многоугольник — с первой данной точки (M…), обход тот же
  const m = names.indexOf(given[0].name);
  if (m > 0) names = [...names.slice(m), ...names.slice(0, m)];
  return { ops, traces, parallels, names };
}

/**
 * Проектирование на основание: вдоль боковых рёбер призмы или из вершины
 * пирамиды. Основанием берётся самая нижняя подходящая грань.
 * @returns {{ face, apex?, lateral?, project(pos) } | null}
 */
function baseProjection(body) {
  const onFace = (f, v) => f.verts.includes(v);
  const low = (f) => f.verts.reduce((z, v) => z + body.vertices[v].z / f.verts.length, 0);
  const faces = [...body.faces].sort((a, b) => low(a) - low(b));
  for (const face of faces) {
    const out = body.order.filter((v) => !onFace(face, v));
    const onto = (line) => {
      const r = intersectLinePlane(line, { n: face.n, d: face.d }, body.size);
      return r.kind === 'point' ? r.point : null;
    };
    if (out.length === 1 && face.verts.length === body.order.length - 1) {
      const S = body.vertices[out[0]];
      return { face, apex: out[0], project: (p) => (dist(p, S) < 1e-6 * body.size ? null : onto({ p, u: sub(p, S) })) };
    }
    const side = body.edges.filter(([u, v]) => onFace(face, u) !== onFace(face, v))
      .map(([u, v]) => (onFace(face, u) ? [u, v] : [v, u]));
    if (side.length !== face.verts.length || out.length !== face.verts.length) continue;
    const dir = (e) => norm(sub(body.vertices[e[1]], body.vertices[e[0]]));
    if (side.some((e) => Math.abs(dot(dir(e), dir(side[0]))) < 1 - 1e-9)) continue;
    const u = sub(body.vertices[side[0][1]], body.vertices[side[0][0]]);
    return { face, lateral: side[0], project: (p) => onto({ p, u }) };
  }
  return null;
}
