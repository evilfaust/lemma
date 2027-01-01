// Выбор объектов, правка свойств и пробное построение. Формат сцены не меняется.
import { evaluateScene, tryAppendOps } from './scene';
import { toolClick, stepOfTarget } from './tools';
import { pickPoint, pickLabel, pickLines, pickMarkText, pickMark, pickPoly, pickCurve } from './render';
import { describeOp } from './commands';
import { prettyName, lineRefPretty, circleRefKey, mapOpCircles } from './refs';
import { liveNumber } from './live';
import { recognizeTrace } from './locus';
import { lineEquation } from './equation';
import { setFigureSpec, moveConstrainedPoint, constrainedFigure } from './constraints';

export function targetForStep(step) {
  const { op, created } = step;
  const base = { opId: op.id };
  if (op.type === 'arc') return { ...base, kind: 'curve', id: op.id };
  if (op.name) return { ...base, kind: 'point', name: op.name };
  // У этих шагов дорисованные продолжения сторон — не главное.
  if (op.type === 'angle') return { ...base, kind: 'mark', id: op.id };
  if (op.type === 'circle') return { ...base, kind: 'circle', id: op.id, ref: op.circle };
  if (op.type === 'polygon') return { ...base, kind: 'polygon', id: op.id };
  if (created.lines.length) return { ...base, kind: 'line', id: created.lines[0], ref: op.ref };
  if (created.circles.length) return { ...base, kind: 'circle', id: op.id, ref: op.circle };
  if (created.polys.length) return { ...base, kind: 'poly', id: op.id };
  return { ...base, kind: 'mark', id: op.id };
}

export function selectionTitle(target, model) {
  const step = model.steps.find((s) => s.op.id === target?.opId);
  if (!step) return '';
  if (target.kind === 'point') return `Точка ${prettyName(step.op.name)}`;
  if (target.kind === 'line' && Array.isArray(target.ref)) {
    const kind = step.op.type === 'line' ? 'Прямая' : step.op.type === 'ray' ? 'Луч' : 'Отрезок';
    return `${kind} ${lineRefPretty(target.ref)}`;
  }
  return describeOp(step.op);
}

const num = (v) => {
  const r = Math.round(v * 100) / 100;
  return (Object.is(r, -0) ? 0 : r).toString().replace('.', ',').replace('-', '−');
};
/** «3,46 (2√3)»: точное значение — в скобках, когда десятичная его не передаёт. */
const numExact = (v) => {
  const e = liveNumber(v);
  return e.exact && /[√/]/.test(e.plain) ? `${num(v)} (${e.plain})` : num(v);
};
const lengthOf = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
function angleAt(A, V, B) {
  const a = Math.atan2(A.y - V.y, A.x - V.x);
  const b = Math.atan2(B.y - V.y, B.x - V.x);
  let d = Math.abs(a - b) * 180 / Math.PI;
  if (d > 180) d = 360 - d;
  return d;
}

/**
 * Настоящие размеры объекта — только учителю (в свойствах и при наведении):
 * на чертёж и в текст блока не попадают. Строки вида «AB = 5», «∠B = 60°».
 */
export function measureInfo(model, target) {
  if (!target || !model) return [];
  const P = prettyName;
  const pos = (n) => model.points[n]?.pos;
  const step = model.steps.find((s) => s.op.id === target.opId);
  const op = step?.op;
  if (target.kind === 'point') {
    const p = pos(target.name || op?.name);
    return p ? [`${P(target.name || op.name)}(${num(p.x)}; ${num(p.y)})`] : [];
  }
  if (target.kind === 'line' && Array.isArray(target.ref)) {
    const [a, b] = target.ref.map(pos);
    if (!a || !b) return [];
    const name = target.ref.map(P).join('');
    const out = [`${name} = ${numExact(lengthOf(a, b))}`];
    if (op?.type === 'vector') out.push(`координаты {${num(b.x - a.x)}; ${num(b.y - a.y)}}`);
    else if (Math.abs(b.x - a.x) > 1e-9) out.push(`наклон ${num(Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI)}°`);
    return out;
  }
  if (target.kind === 'line') {
    const o = model.lines.find((l) => l.id === target.id);
    return o && (model.axes?.length || op?.type === 'eqLine') && !/\\/.test(lineEquation(o)) ? [lineEquation(o)] : [];
  }
  if (op?.type === 'locus') {
    const o = model.loci.find((l) => l.id === op.id);
    const shape = o && recognizeTrace(o.full, o.size);
    if (!shape) return [];
    return shape.kind === 'line' ? ['след — по прямой'] : [`след — по окружности, r = ${numExact(shape.r)}`, `центр (${num(shape.c.x)}; ${num(shape.c.y)})`];
  }
  if (target.kind === 'circle') {
    const c = model.circles.find((x) => x.id === target.id);
    if (!c) return [];
    return [`r = ${num(c.r)}`, `d = ${num(2 * c.r)}`, `C = ${num(2 * Math.PI * c.r)}`, `S = ${num(Math.PI * c.r * c.r)}`];
  }
  if (target.kind === 'curve') {
    const c = model.curves.find((x) => x.id === target.id);
    if (!c) return [];
    const deg = Math.abs(c.sweep);
    const out = [`дуга ${num(deg)}°`, `длина дуги ${num(Math.PI * c.r * deg / 180)}`];
    if (c.region === 'sector') out.push(`S сектора = ${num(Math.PI * c.r * c.r * deg / 360)}`);
    if (c.region === 'segment') out.push(`S сегмента = ${num(c.r * c.r / 2 * (deg * Math.PI / 180 - Math.sin(deg * Math.PI / 180)))}`);
    return out;
  }
  if ((target.kind === 'polygon' || target.kind === 'poly') && Array.isArray(op?.pts) && !op.holes) {
    const pts = op.pts.map(pos);
    if (pts.some((p) => !p)) return [];
    const n = pts.length;
    const sides = op.pts.map((name, i) => `${P(name)}${P(op.pts[(i + 1) % n])} = ${numExact(lengthOf(pts[i], pts[(i + 1) % n]))}`);
    const angles = op.pts.map((name, i) => `∠${P(name)} = ${num(angleAt(pts[(i + n - 1) % n], pts[i], pts[(i + 1) % n]))}°`);
    let area = 0; let per = 0;
    for (let i = 0; i < n; i++) {
      const p = pts[i]; const q = pts[(i + 1) % n];
      area += p.x * q.y - q.x * p.y;
      per += lengthOf(p, q);
    }
    return [...sides, ...angles, `P = ${numExact(per)}`, `S = ${numExact(Math.abs(area) / 2)}`];
  }
  if (op?.type === 'angle') {
    const an = model.angles.find((x) => x.id === op.id);
    return an ? [`∠${op.pts.map(P).join('')} = ${num(an.deg)}°`] : [];
  }
  if (['measure', 'tick', 'ratio', 'vecCoords'].includes(op?.type)) {
    const segs = op.type === 'measure' || op.type === 'vecCoords' ? [op.ref] : op.segs || [];
    return segs.map((ref) => {
      const [a, b] = ref.map(pos);
      return a && b ? `${ref.map(P).join('')} = ${numExact(lengthOf(a, b))}` : '';
    }).filter(Boolean);
  }
  return [];
}

export function snapCaption(hit) {
  if (!hit) return '';
  if (hit.point) return `Точка ${prettyName(hit.point)}`;
  if (hit.line && hit.line2) return 'Пересечение прямых';
  if (hit.line?.ratio && Array.isArray(hit.line.ref)) {
    const label = lineRefPretty(hit.line.ref);
    return hit.line.ratio[0] === hit.line.ratio[1] ? `Середина ${label}` : `${label}: ${hit.line.ratio.join(':')}`;
  }
  if (hit.line) return `На прямой ${lineRefPretty(hit.line.ref)}`;
  if (hit.circle) return 'На окружности';
  return hit.free ? 'Без привязки к сетке' : 'Привязка к сетке';
}

/** В перекрестье можно выбрать нужную линию; буквы и пометки имеют приоритет. */
export function selectionAt(frame, model, x, y) {
  const point = pickPoint(frame, x, y);
  if (point) return [{ kind: 'point', name: point, opId: stepOfTarget(model, { kind: 'point', name: point }) }];
  const mark = pickMarkText(frame, x, y) || pickMark(frame, x, y);
  if (mark) return [{ kind: 'mark', id: mark.opId, opId: mark.opId }];
  const fixed = pickMarkText(frame, x, y, true);
  if (fixed) return [{ kind: 'mark', id: fixed.opId, opId: fixed.opId }];
  const label = pickLabel(frame, x, y);
  if (label) return [{ kind: 'point', name: label.name, opId: stepOfTarget(model, { kind: 'point', name: label.name }) }];
  const curve = pickCurve(frame, x, y);
  const candidates = pickLines(frame, x, y).map(({ line, pos }) => ({
    kind: 'line', id: line.id, ref: line.ref, pos,
    opId: stepOfTarget(model, { kind: 'line', id: line.id }),
  }));
  for (const circle of frame.circles) {
    if (Math.abs(Math.hypot(x - circle.cx, y - circle.cy) - circle.r) <= 8) {
      const c = model.circles.find((item) => item.id === circle.id);
      candidates.push({ kind: 'circle', id: circle.id, ref: c?.ref, opId: circle.id });
    }
  }
  if (curve) candidates.unshift({ kind: 'curve', id: curve.id, opId: curve.id });
  if (!candidates.length) {
    const poly = pickPoly(frame, x, y);
    if (poly) candidates.push({ kind: 'poly', id: poly.id, opId: poly.id });
    else {
      for (const step of [...model.steps].reverse()) {
        if (!step.ok || step.op.type !== 'polygon') continue;
        const polygon = { id: step.op.id, pts: step.op.pts.map((n) => frame.project(model.points[n].pos)) };
        if (pickPoly({ polys: [polygon] }, x, y)) candidates.push({ kind: 'polygon', id: step.op.id, opId: step.op.id });
      }
    }
  }
  const seen = new Set();
  return candidates.filter((c) => {
    const key = `${c.kind}:${c.id}`;
    if (!c.opId || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Применить форму атомарно: новая ошибка зависимого построения отменяет правку. */
export function updateObject(scene, opId, patch) {
  const index = scene.ops.findIndex((o) => o.id === opId);
  if (index < 0) return { error: 'Объект уже удалён' };
  const old = scene.ops[index];
  const oldCircleKey = old.type === 'circle' && patch.circle ? circleRefKey(old.circle) : null;
  let source = scene;
  if (patch.figure) {
    const resized = setFigureSpec(scene, opId, patch.figure);
    if (resized.error) return resized;
    source = resized.scene;
  } else if (old.type === 'point' && patch.x != null && patch.y != null) {
    source = moveConstrainedPoint(scene, old.name, { x: patch.x, y: patch.y }) || scene;
    if (source === scene && constrainedFigure(scene, old.name) && (old.x !== patch.x || old.y !== patch.y)) return { error: 'Фигура не может иметь нулевую сторону' };
  }
  const next = { ...source, ops: source.ops.map((op, i) => {
    if (i === index) return { ...op, ...patch, id: op.id, type: op.type };
    // Ссылки на окружность в текущем DSL — выражения, а не id. При правке
    // радиуса обновляем их копии у последующих точек, касательных и пересечений.
    if (i > index && oldCircleKey) {
      return mapOpCircles(op, (c) => (circleRefKey(c) === oldCircleKey ? patch.circle : c));
    }
    return op;
  }) };
  const before = evaluateScene(scene);
  const model = evaluateScene(next);
  const bad = model.steps.find((s, i) => !s.ok && (i === index || before.steps[i]?.ok));
  if (bad) return { error: `Шаг ${bad.index + 1}: ${bad.error}` };
  return { scene: next };
}

const PREVIEW_TOOLS = new Set([
  'point', 'mid', 'intersect', 'segment', 'line', 'ray', 'vector', 'axes', 'polygon', 'parallel', 'perp',
  'altitude', 'median', 'bisector', 'circle', 'circum', 'incircle', 'tangent', 'angle', 'tick', 'measure', 'fill', 'arc', 'sector', 'circularSegment',
  'transform', 'excircle', 'midline', 'tripoint', 'parmark',
  'sized', 'vecops', 'locus', 'arcmid', 'radius', 'ratio', 'linelabel', 'coords',
]);

/** Только временная модель: не попадает в журнал, историю, библиотеку и черновик. */
export function previewConstruction(scene, tool, pending, hit, opts = {}) {
  if (!hit || !PREVIEW_TOOLS.has(tool)) return null;
  const model = evaluateScene(scene);
  const result = toolClick(tool, pending, hit, model, opts);
  if (result.error) return { error: result.error };
  const ops = [...(result.ops || [])];
  // Незамкнутый многоугольник показывает следующую сторону до клика.
  if (tool === 'polygon' && pending.length && result.pending?.length > pending.length) {
    const last = pending[pending.length - 1].name;
    const next = result.pending[result.pending.length - 1].name;
    ops.push({ id: '__preview_edge', type: 'segment', ref: [last, next] });
  }
  if (!ops.length) return null;
  const trial = tryAppendOps(scene, ops);
  return trial.ok ? { model: trial.model, fromStep: scene.ops.length } : { error: trial.error };
}
