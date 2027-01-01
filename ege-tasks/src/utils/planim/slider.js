// Ползунок: плавно двигает точку по отрезку или окружности, меняет радиус,
// размер готовой фигуры, угол поворота и коэффициент гомотетии. Шаги
// остаются, чертёж пересчитывается — живые подписи меняются на глазах.

import { prettyName, circleRefKey, circleRefPretty, lineRefPretty, mapOpCircles } from './refs';
import { FIGURE_KINDS, isAngleParam } from './figures';
import { setFigureSpec, validFigureSpec } from './constraints';
import { evaluateScene } from './scene';

const TOP = [10, 20, 50, 100, 200, 500, 1000];

/** Границы и шаг размера: круглые, чтобы не прыгали, пока ползунок едет. */
function sizeRange(value) {
  const max = TOP.find((m) => value <= m) || value;
  return { min: Math.min(value, max / 20), max, step: max / 100 };
}

export const SLIDER_GROUPS = [['point', 'Точки'], ['size', 'Размеры'], ['image', 'Преобразования']];

/** Что можно двигать: [{ key, group, label, value, min, max, step }]. */
export function sliderTargets(scene) {
  const out = [];
  const radii = new Set();
  let model = null;
  for (const op of scene?.ops || []) {
    const P = prettyName(op.name || '');
    if (op.type === 'pointOnLine' && op.d != null) {
      model = model || evaluateScene(scene);
      const L = Array.isArray(op.ref) ? model.lineOf(op.ref) : null;
      const max = L ? Math.round(Math.hypot(L.u.x, L.u.y) * 100) / 100 : sizeRange(op.d).max;
      out.push({
        key: `d:${op.id}`, group: 'point', label: `Точка ${P}: расстояние от ${prettyName(L ? op.ref[0] : op.ref.p)}`, value: op.d,
        min: Math.min(0.1, op.d), max: Math.max(max, op.d), step: 0.1,
      });
    } else if (op.type === 'inclined') {
      out.push({
        key: `incl:${op.id}`, group: 'size', label: `Угол наклона прямой через ${prettyName(op.through)}`, value: op.angle,
        min: Math.min(-180, op.angle), max: Math.max(180, op.angle), step: 1, unit: '°',
      });
    } else if (op.type === 'pointOnLine' && Number.isFinite(Number(op.t))) {
      const t = Number(op.t);
      // На концах точка слилась бы с вершиной — до них чуть не доезжаем.
      out.push({
        key: `t:${op.id}`, group: 'point', label: `Точка ${P} на ${lineRefPretty(op.ref)}`, value: t,
        min: Math.min(Array.isArray(op.ref) ? 0.01 : -3, t), max: Math.max(Array.isArray(op.ref) ? 0.99 : 3, t), step: 0.01,
      });
    } else if (op.type === 'pointOnCircle' && Number.isFinite(Number(op.angle))) {
      out.push({
        key: `angle:${op.id}`, group: 'point', label: `Точка ${P} по окружности`, value: ((Number(op.angle) % 360) + 360) % 360,
        min: 0, max: 360, step: 1, unit: '°',
      });
    } else if (op.type === 'circle' && op.circle?.k === 'cr') {
      const key = circleRefKey(op.circle);
      if (radii.has(key)) continue;
      radii.add(key);
      out.push({
        key: `radius:${op.id}`, group: 'size', label: `Радиус: ${circleRefPretty(op.circle)}`, value: op.circle.r, ...sizeRange(op.circle.r),
      });
    } else if (op.type === 'polygon' && validFigureSpec(op.figure)) {
      const name = op.pts.map(prettyName).join('');
      for (const p of FIGURE_KINDS[op.figure.kind].params) {
        if (p.int) continue;
        const value = op.figure[p.key];
        const range = isAngleParam(p.key) ? { min: Math.min(5, value), max: Math.max(175, value), step: 1, unit: '°' } : sizeRange(value);
        out.push({ key: `figure:${op.id}:${p.key}`, group: 'size', label: `${name}: ${p.label.replace(/, °$/, '')}`, value, ...range });
      }
    } else if (op.type === 'image' && op.tr?.k === 'rotate') {
      out.push({
        key: `rotate:${op.id}`, group: 'image', label: `Поворот вокруг ${prettyName(op.tr.o)}: ${P}`, value: op.tr.angle,
        min: Math.min(-360, op.tr.angle), max: Math.max(360, op.tr.angle), step: 1, unit: '°',
      });
    } else if (op.type === 'image' && op.tr?.k === 'scale') {
      out.push({
        key: `scale:${op.id}`, group: 'image', label: `Гомотетия с центром ${prettyName(op.tr.o)}: ${P}`, value: op.tr.ratio,
        min: Math.min(-3, op.tr.ratio), max: Math.max(3, op.tr.ratio), step: 0.05,
      });
    }
  }
  // Образ фигуры — несколько точек с одним преобразованием: ползунок один.
  const seen = new Set();
  return out.filter((t) => {
    if (t.group !== 'image') return true;
    const op = scene.ops.find((o) => o.id === t.key.split(':')[1]);
    const same = JSON.stringify(op.tr);
    if (seen.has(same)) return false;
    seen.add(same);
    return true;
  });
}

/** Ползунки ученика: точки, которым учитель включил «ползунок K». */
export function playTargets(scene) {
  const names = new Set(scene?.play || []);
  if (!names.size) return [];
  return sliderTargets(scene).filter((t) => {
    const op = scene.ops.find((o) => o.id === t.key.split(':')[1]);
    return ['t', 'd', 'angle', 'rotate', 'scale'].includes(t.key.split(':')[0]) && names.has(op?.name);
  });
}

/**
 * Поставить значение. base — сцена, с которой начали двигать: ошибка не
 * накапливается, а размеры, при которых фигуры нет, пропускаются.
 */
export function applySlider(base, key, value) {
  const [kind, id, param] = String(key).split(':');
  const op = base.ops.find((o) => o.id === id);
  if (!op || !Number.isFinite(value)) return base;
  const patchOps = (fn) => ({ ...base, ops: base.ops.map(fn) });
  switch (kind) {
    case 't': return patchOps((o) => {
      if (o.id !== id) return o;
      const next = { ...o, t: value };
      delete next.ratio;
      return next;
    });
    case 'd': return value > 0 ? patchOps((o) => (o.id === id ? { ...o, d: value } : o)) : null;
    case 'incl': return patchOps((o) => (o.id === id ? { ...o, angle: value } : o));
    case 'angle': return patchOps((o) => (o.id === id ? { ...o, angle: value % 360 } : o));
    case 'radius': {
      if (!(value > 0)) return base;
      // Ссылки на окружность — выражения: радиус меняется во всех сразу.
      const old = circleRefKey(op.circle);
      const swap = (c) => (circleRefKey(c) === old ? { ...c, r: value } : c);
      return patchOps((o) => mapOpCircles(o, swap));
    }
    case 'figure': {
      const res = setFigureSpec(base, id, { ...op.figure, [param]: value });
      return res.error ? null : res.scene;
    }
    case 'rotate':
    case 'scale': {
      if (kind === 'scale' && !value) return null;
      const same = JSON.stringify(op.tr);
      const field = kind === 'rotate' ? 'angle' : 'ratio';
      return patchOps((o) => (o.type === 'image' && JSON.stringify(o.tr) === same ? { ...o, tr: { ...o.tr, [field]: value } } : o));
    }
    default: return base;
  }
}
