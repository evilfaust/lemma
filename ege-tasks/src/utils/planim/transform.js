import { evaluateScene, opPointNames, newOpId, segKey, mapHoles } from './scene';
import { mapRefNames, mapTrNames, mapAngRefs } from './refs';
import { arcSpan, arcSweep } from './curves';
import { nextFreeName } from './naming';

/** Полная опора выбранных объектов; при желании — построения внутри группы. */
export function selectionClosure(scene, ids, dependents = true) {
  const selected = new Set(ids);
  const byName = new Map(scene.ops.filter((o) => o.name).map((o) => [o.name, o]));
  let changed = true;
  while (changed) {
    const before = selected.size;
    for (const op of scene.ops) if (selected.has(op.id)) {
      for (const name of opPointNames(op)) if (byName.has(name)) selected.add(byName.get(name).id);
      if (op.name) for (const figure of scene.ops) {
        if (figure.figure && figure.pts?.includes(op.name)) selected.add(figure.id);
      }
    }
    if (dependents) {
      const names = new Set(scene.ops.filter((o) => selected.has(o.id) && o.name).map((o) => o.name));
      for (const op of scene.ops) {
        const refs = opPointNames(op);
        if (refs.length && refs.every((n) => names.has(n))) selected.add(op.id);
      }
    }
    changed = selected.size !== before;
  }
  return scene.ops.filter((o) => selected.has(o.id));
}

export function transformSelection(scene, ids, options = {}) {
  const { kind = 'translate', dx = 0, dy = 0, angle = 0, cx = 0, cy = 0, axis = null, copy = false, dependents = true } = options;
  if (![dx, dy, angle, cx, cy].every(Number.isFinite)) return { error: 'Заполните числовые параметры преобразования' };
  const ops = selectionClosure(scene, ids, dependents);
  if (!ops.length) return { error: 'Выберите объекты' };
  const model = evaluateScene(scene);
  let a = 1; let b = 0; let c = 0; let d = 1; let tx = dx; let ty = dy;
  if (kind === 'rotate') {
    const phi = angle * Math.PI / 180;
    a = Math.cos(phi); b = -Math.sin(phi); c = Math.sin(phi); d = Math.cos(phi);
    tx = cx - a * cx - b * cy; ty = cy - c * cx - d * cy;
  } else if (kind === 'reflect') {
    const A = model.points[axis?.[0]]?.pos; const B = model.points[axis?.[1]]?.pos;
    if (!A || !B || Math.hypot(B.x - A.x, B.y - A.y) < model.tol) return { error: 'Ось отражения — две разные точки' };
    const phi = Math.atan2(B.y - A.y, B.x - A.x);
    a = Math.cos(2 * phi); b = Math.sin(2 * phi); c = b; d = -a;
    tx = A.x - a * A.x - b * A.y; ty = A.y - c * A.x - d * A.y;
  } else if (kind !== 'translate') return { error: 'Неизвестное преобразование' };
  const reflected = a * d - b * c < 0;
  const position = (p, offset = true) => ({ x: a * p.x + b * p.y + (offset ? tx : 0), y: c * p.x + d * p.y + (offset ? ty : 0) });
  const direction = (deg) => {
    const v = position({ x: Math.cos(deg * Math.PI / 180), y: Math.sin(deg * Math.PI / 180) }, false);
    return (Math.atan2(v.y, v.x) * 180 / Math.PI + 360) % 360;
  };
  const names = new Map(); const used = new Set(Object.keys(model.points));
  for (const op of ops) if (op.name) {
    const name = copy ? nextFreeName(used, 'free') : op.name;
    used.add(name); names.set(op.name, name);
  }
  const rename = (n) => names.get(n) || n;
  // Угол от прямой при отражении меняет знак, от горизонтали — поворачивается сам.
  const turnAngle = ({ ref, angle: deg }) => (ref ? (reflected ? -deg : deg) : direction(deg));
  const turned = (ref) => mapAngRefs(ref, (r) => ({ ...r, angle: turnAngle(r) }));
  const transformed = ops.map((op) => {
    let next = { ...op, id: copy ? newOpId() : op.id };
    for (const key of ['name', 'from', 'through', 'of', 'by']) if (next[key]) next[key] = rename(next[key]);
    for (const key of ['ref', 'circle', 'l1', 'l2', 'c1', 'c2']) if (next[key]) next[key] = turned(mapRefNames(next[key], rename));
    if (next.tr) next.tr = mapTrNames(next.tr, rename);
    if (reflected && next.tr?.k === 'rotate') next.tr.angle = -next.tr.angle;
    if (next.pts) next.pts = next.pts.map(rename);
    if (next.holes) next.holes = mapHoles(next.holes, rename);
    if (next.segs) next.segs = next.segs.map((s) => s.map(rename));
    if (op.type === 'point' || op.type === 'text') next = { ...next, ...position(op) };
    if (op.type === 'pointOnCircle') next.angle = direction(op.angle);
    if (op.type === 'inclined') next.angle = turnAngle(op);
    if (op.type === 'eqLine') {
      const L = model.lineOf(op.ref);
      const p = position(L.p); const u = position(L.u, false);
      next.ref = { k: 'eq', a: -u.y, b: u.x, c: u.x * p.y - u.y * p.x };
    }
    if (reflected && op.pts?.length === 2 && ['arc', 'arcMid', 'arcLabel'].includes(op.type)) {
      // Полуокружность: после отражения «меньшая» дуга — другая половина.
      const C = model.circleOf(op.circle);
      const half = C && arcSpan(C.c, op.pts.map((n) => model.points[n].pos));
      if (half && Math.abs(Math.abs(arcSweep(half.start, half.end, half.clockwise)) - 180) < 1e-6) next.other = !op.other || undefined;
    }
    if (op.type === 'arc' && !op.pts) {
      next.start = direction(op.start);
      next.end = Math.abs(op.end - op.start) >= 360 - 1e-9 ? next.start + (reflected ? -1 : 1) * (op.end - op.start) : direction(op.end);
      if (reflected) next.clockwise = !op.clockwise;
    }
    if (reflected && ['circleCircle', 'tangent'].includes(op.type)) next.k = op.k ? 0 : 1;
    if (reflected && op.type === 'commonTangent') next.k = op.k ^ 1;
    if (op.at) next.at = position(op.at, false);
    return next;
  });
  const replacements = new Map(transformed.map((o, i) => [ops[i].id, o]));
  let next = { ...scene, ops: copy ? [...scene.ops, ...transformed] : scene.ops.map((o) => replacements.get(o.id) || o) };
  for (const key of ['colors', 'labelAngles']) {
    const values = { ...(scene[key] || {}) };
    for (const [name, value] of Object.entries(scene[key] || {})) if (names.has(name)) values[rename(name)] = key === 'labelAngles' ? direction(value) : value;
    if (Object.keys(values).length) next[key] = values;
  }
  if (copy && scene.hidden) next.hidden = [...scene.hidden, ...scene.hidden.filter((n) => names.has(n)).map(rename)];
  if (copy && scene.segStyles) {
    next.segStyles = { ...scene.segStyles };
    for (const [key, style] of Object.entries(scene.segStyles)) {
      const pair = key.split('-');
      if (pair.every((n) => names.has(n))) next.segStyles[segKey(...pair.map(rename))] = { ...style };
    }
  }
  const errorsBefore = new Set(model.steps.filter((s) => !s.ok).map((s) => s.op.id));
  const error = evaluateScene(next).steps.find((s) => !s.ok && !errorsBefore.has(s.op.id));
  if (error) return { error: `Преобразование не применено: ${error.error}` };
  return { scene: next, ids: transformed.map((o) => o.id), count: transformed.length };
}
