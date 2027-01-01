// Ползунок: плавно двигает точку по её отрезку или меняет размер тела.
// Все шаги построения остаются, чертёж пересчитывается — сечение на глазах
// меняет форму.

import { evaluateScene, lengthPosition } from './scene';
import { bodyFromParts, bodyParts } from './combo';
import { BODY_KINDS, normalizeBodySpec, prettyName } from './bodies';
import { BODY_DIMENSIONS, dimensionValue } from './dimensions';
import { coordNumber } from './coords';
import { dist } from './vec3';

const SIZE_LABELS = {
  a: 'сторона a', b: 'сторона b', c: 'высота c', h: 'высота h', r: 'радиус r', r2: 'верхний радиус r₂', roof: 'высота пирамиды сверху',
};
const KIND_LABELS = {
  cube: { a: 'ребро a' }, octa: { a: 'ребро a' }, tetra: { a: 'ребро a' }, tcone: { r: 'нижний радиус r₁' },
};
const TOP = [10, 20, 50, 100, 200, 500, 1000];

/** Границы и шаг размера: круглые, чтобы не прыгали, пока ползунок едет. */
function sizeRange(value) {
  const max = TOP.find((m) => value <= m) || value;
  const step = max / 100;
  return { min: Math.min(value, max / 20), max, step };
}

/** Что можно двигать: [{ key, group, label, value, min, max, step }]. */
export function sliderTargets(scene) {
  const out = [];
  // Точка, заданная длиной («AM = 3»): доля зависит от нынешних размеров тела.
  const model = (scene?.ops || []).some((o) => o.dist) ? evaluateScene(scene) : null;
  const shareOf = (op) => {
    const [a, b] = op.dist && Array.isArray(op.ref) ? op.ref.map((n) => model.points[n]?.pos) : [];
    return a && b ? lengthPosition(op, dist(a, b)) : Number(op.t);
  };
  for (const op of scene?.ops || []) {
    if (op.type !== 'pointOnLine' || !op.name || !Number.isFinite(shareOf(op))) continue;
    const t = shareOf(op);
    const on = Array.isArray(op.ref) ? op.ref.map(prettyName).join('') : 'прямой';
    out.push({
      key: `point:${op.id}`, group: 'point', label: `Точка ${prettyName(op.name)} на ${on}`, value: t,
      min: Math.min(0, t), max: Math.max(1, t), step: 0.01,
    });
  }
  const parts = scene?.body ? bodyParts(scene.body) : [];
  parts.forEach(({ spec, placement }, i) => {
    // Размер вписанного или описанного тела задан первым телом
    if (['inscribed', 'circumscribed'].includes(placement.kind) || ['hull', 'blocks', 'space'].includes(spec.kind)) return;
    for (const dim of BODY_DIMENSIONS) {
      if (dim === 'cut' || !Number.isFinite(spec[dim])) continue;
      if (dim === 'a' && spec.base === 'poly') continue; // своё основание задано координатами
      const range = sizeRange(spec[dim]);
      if (dim === 'r2') range.max = Math.min(range.max, spec.r * 0.95);
      if (dim === 'r' && spec.r2) range.min = Math.max(range.min, spec.r2 * 1.05);
      const name = KIND_LABELS[spec.kind]?.[dim] || SIZE_LABELS[dim];
      out.push({
        key: `size:${i}:${dim}`, group: 'size', value: spec[dim], ...range,
        label: `${parts.length > 1 ? `${i + 1}. ${BODY_KINDS[spec.kind].label}: ` : ''}${name[0].toUpperCase()}${name.slice(1)}`,
      });
    }
  });
  return out;
}

/** Подписи длин, которые равнялись настоящей длине, меняются вместе с ней. */
function relabel(before, next) {
  const marks = next.ops.filter((o) => o.type === 'lengthMark' && Number.isFinite(dimensionValue(o.text)));
  if (!marks.length) return next;
  const was = evaluateScene(before);
  const now = evaluateScene(next);
  const length = (model, id) => {
    const m = model.lengthMarks.find((x) => x.id === id);
    return m ? dist(m.a, m.b) : NaN;
  };
  const texts = new Map();
  for (const op of marks) {
    const real = length(was, op.id);
    const fresh = length(now, op.id);
    if (!(Math.abs(real - dimensionValue(op.text)) <= 5e-3 * Math.max(1, real)) || !Number.isFinite(fresh)) continue;
    if (Math.abs(fresh - real) > 1e-9) texts.set(op.id, coordNumber(fresh).plain);
  }
  return texts.size ? { ...next, ops: next.ops.map((o) => (texts.has(o.id) ? { ...o, text: texts.get(o.id) } : o)) } : next;
}

/**
 * Поставить значение. base — сцена, с которой начали двигать: подписи длин и
 * исходные выражения размеров считаются от неё, ошибка не накапливается.
 */
export function applySlider(base, key, value) {
  const [group, id, dim] = String(key).split(':');
  let next = null;
  if (group === 'point') {
    const opId = String(key).slice('point:'.length);
    next = {
      ...base,
      ops: base.ops.map((o) => {
        if (o.id !== opId) return o;
        const { ratio, dist: length, distFrom, ...rest } = o;
        void ratio; void length; void distFrom;
        return { ...rest, t: value };
      }),
    };
  } else {
    const parts = bodyParts(base.body);
    const part = parts[Number(id)];
    if (!part) return base;
    const { [dim]: old, ...expressions } = part.spec.expressions || {};
    void old;
    const patch = { [dim]: value, expressions };
    part.spec = { ...part.spec, ...patch };
    const body = parts.length === 1 ? normalizeBodySpec({ ...base.body, ...patch }) : bodyFromParts(parts);
    if (!body) return base;
    next = { ...base, body };
  }
  return relabel(base, next);
}

/** Описание тела без размеров: пока оно то же, тело то же — изменился только размер. */
export function bodyShapeKey(body) {
  return JSON.stringify(body, (k, v) => (BODY_DIMENSIONS.includes(k) || k === 'expressions' || k === 'at' ? undefined : v));
}
