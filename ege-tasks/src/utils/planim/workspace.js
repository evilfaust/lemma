// Выбор объектов, правка свойств и пробное построение. Формат сцены не меняется.
import { evaluateScene, tryAppendOps } from './scene';
import { toolClick, stepOfTarget } from './tools';
import { pickPoint, pickLabel, pickLines, pickMarkText, pickMark, pickPoly, pickCurve } from './render';
import { describeOp } from './commands';
import { prettyName, lineRefPretty, circleRefKey } from './refs';
import { setFigureSpec, moveConstrainedPoint, constrainedFigure } from './constraints';

export function targetForStep(step) {
  const { op, created } = step;
  const base = { opId: op.id };
  if (op.type === 'arc') return { ...base, kind: 'curve', id: op.id };
  if (op.name) return { ...base, kind: 'point', name: op.name };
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
      const changed = { ...op };
      for (const key of ['circle', 'c1', 'c2']) {
        if (op[key] && circleRefKey(op[key]) === oldCircleKey) changed[key] = patch.circle;
      }
      return changed;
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
  'point', 'mid', 'intersect', 'segment', 'line', 'ray', 'polygon', 'parallel', 'perp',
  'altitude', 'median', 'bisector', 'circle', 'circum', 'incircle', 'tangent', 'angle', 'tick', 'measure', 'fill', 'arc', 'sector', 'circularSegment',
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
