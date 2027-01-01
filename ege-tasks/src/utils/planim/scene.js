// Сцена планиметрического чертежа = журнал операций построения.
//
// Как и в стереочертежах (utils/stereo/scene.js), каждая операция ссылается
// только на уже существующее — точки по имени, прямые и окружности
// выражениями (refs.js), — поэтому модель целиком пересчитывается из журнала:
// отмена = убрать шаг, показ по шагам = первые k операций, перетаскивание
// точки = поменять её координаты и пересчитать.
//
// Тела нет: чертёж начинается со свободных точек (type: 'point'), их можно
// двигать. Операция с ошибкой ничего не создаёт; её текст показывается
// учителю («Прямые AB и CD параллельны — общей точки нет»).

import { arcSweep, arcSpan, curvePoints } from './curves';
import { lineEquation, circleEquation } from './equation';
import { tracePoint, clipTrace } from './locus';
import { coordNumber } from '../stereo/coords';
import {
  add, sub, mul, dot, cross, len, dist, unit, rot90, rotate, paramOnLine, distToLine,
} from './vec2';
import {
  isPairRef, refNames, mapRefNames, trNames, mapTrNames, lineRefPretty, lineRefText, circleRefPretty, circleRefKey,
  prettyName, NAME_RE,
} from './refs';
import {
  intersectLines, lineCircle, circleCircle, circumcircle, incircle, excircle, commonTangent, tangentPoints, angleDeg,
} from './geometry';
import { liveNumber, liveAngle, piNumber, ratioNumbers, polygonArea, polygonPerimeter, selfCrossing } from './live';

export const OP_TYPES = [
  'point', 'pointOnLine', 'pointOnCircle', 'intersect', 'lineCircle', 'circleCircle',
  'foot', 'center', 'tangent', 'commonTangent', 'centroid', 'image',
  'segment', 'line', 'ray', 'parallel', 'perp', 'bisector', 'tangentLine', 'polygon',
  'circle', 'arc', 'fill', 'angle', 'tick', 'parmark', 'measure', 'metric', 'text', 'vector', 'axes',
  'inclined', 'eqLine', 'arcMid', 'ratio', 'arcLabel', 'lineLabel', 'coords', 'vecCoords', 'equation', 'locus',
];

/**
 * Шаги, которые рисуют объект (линию, окружность, заливку, пометку): такой шаг
 * можно скрыть целиком — op.hidden. Точку скрывают отдельно (scene.hidden):
 * шаг, поставивший точку, сам ничего не рисует.
 */
export const HIDEABLE_OPS = new Set([
  'segment', 'line', 'ray', 'parallel', 'perp', 'bisector', 'tangentLine', 'polygon',
  'circle', 'arc', 'fill', 'angle', 'tick', 'parmark', 'measure', 'metric', 'text', 'vector', 'axes',
  'inclined', 'eqLine', 'ratio', 'arcLabel', 'lineLabel', 'coords', 'vecCoords', 'equation', 'locus',
]);

let idSeq = 0;
/** Уникальный id операции. */
export function newOpId() {
  idSeq += 1;
  return `p${Date.now().toString(36)}${idSeq.toString(36)}`;
}

/** Текст координат: «(2; 3)», «{4; −1}». */
export const coordsText = ({ x, y }, [open, close] = ['(', ')']) => `${open}${coordNumber(x).plain}; ${coordNumber(y).plain}${close}`.replace(/-/g, '−');

class StepError extends Error {}

function sameLine(p1, u1, p2, u2, tol) {
  if (Math.abs(cross(u1, u2)) > 1e-9 * len(u1) * len(u2)) return false;
  return distToLine(p2, p1, u1) <= tol;
}

/** Размер чертежа по свободным точкам — от него считаются допуски. */
function baseSize(ops) {
  let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
  for (const op of ops) {
    if (op?.type !== 'point') continue;
    const x = Number(op.x);
    const y = Number(op.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
  }
  const d = Number.isFinite(x0) ? Math.hypot(x1 - x0, y1 - y0) : 0;
  return d > 0 ? d : 4;
}

/**
 * Сдвиг подписи пометки, который учитель задал мышью: у «длины» — от
 * середины отрезка, у угла — от вершины, в единицах чертежа. Без него
 * подпись ставится сама (render.js). null — сдвига нет.
 */
export function markOffset(at) {
  const x = Number(at?.x);
  const y = Number(at?.y);
  return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
}

/** Ключ отрезка между двумя точками — без учёта порядка: «A-B». */
export const segKey = (a, b) => [a, b].sort().join('-');

/**
 * Вычисляет модель сцены.
 * @param {{ ops: object[], colors?, segStyles?, hidden?, labelAngles? }} scene
 * @param {{ upTo?: number }} [opts] — учесть только первые upTo операций
 */
export function evaluateScene(scene, opts = {}) {
  const allOps = Array.isArray(scene?.ops) ? scene.ops : [];
  const upTo = Number.isFinite(opts.upTo) ? opts.upTo : Number.isFinite(scene?.upTo) ? scene.upTo : null;
  const ops = upTo != null ? allOps.slice(0, Math.max(0, upTo)) : allOps;
  const size0 = baseSize(allOps);
  const tol = 1e-6 * size0;

  const points = {};
  const pointOrder = [];
  const lines = [];
  const circles = [];
  const curves = [];
  const polys = [];
  const angles = [];
  const ticks = [];
  const measures = [];
  const texts = [];
  const axes = []; // координатные оси — не больше одних (шаг «оси»)
  const loci = []; // следы точек
  const coordSteps = []; // шаги «координаты …»: подписи ставятся у букв
  const steps = [];
  const centers = {}; // ключ окружности → имя её центра (шаг «центр»)

  // --- вспомогательные --------------------------------------------------

  const fail = (msg) => { throw new StepError(msg); };
  const P = prettyName;

  const pointPos = (name) => {
    const pt = points[name];
    if (!pt) fail(`Нет точки ${P(name)}`);
    return pt.pos;
  };

  const lineOf = (ref) => {
    if (isPairRef(ref)) {
      const A = pointPos(ref[0]);
      const B = pointPos(ref[1]);
      if (dist(A, B) <= tol) fail(`Точки ${P(ref[0])} и ${P(ref[1])} совпадают`);
      return { p: A, u: sub(B, A) };
    }
    switch (ref?.k) {
      case 'par': return { p: pointPos(ref.p), u: lineOf(ref.ref).u };
      case 'perp': return { p: pointPos(ref.p), u: rot90(lineOf(ref.ref).u) };
      case 'tan': {
        const C = circleOf(ref.circle);
        const A = pointPos(ref.p);
        // Точка могла прийти из текста с округлёнными координатами.
        if (Math.abs(dist(A, C.c) - C.r) > Math.max(tol * 10, 1e-3 * C.r)) {
          fail(`Точка ${P(ref.p)} не лежит на окружности — касательной в ней нет`);
        }
        return { p: A, u: rot90(sub(A, C.c)) };
      }
      case 'ang': {
        const L = ref.ref ? lineOf(ref.ref) : { u: { x: 1, y: 0 } };
        const angle = (Number(ref.angle) * Math.PI) / 180;
        if (!Number.isFinite(angle)) fail('Не задан угол');
        // Из конца отрезка угол откладывается к самому отрезку: у C — от луча CA.
        const back = isPairRef(ref.ref) && ref.ref[1] === ref.p;
        return { p: pointPos(ref.p), u: rotate(back ? mul(L.u, -1) : L.u, angle) };
      }
      case 'eq': {
        const n = { x: Number(ref.a), y: Number(ref.b) };
        const s = len(n);
        if (!(s > 0) || !Number.isFinite(Number(ref.c))) fail('В уравнении прямой нет ни x, ни y');
        const u = unit({ x: n.y, y: -n.x });
        return { p: mul(n, ref.c / (s * s)), u: u.x < -1e-12 || (Math.abs(u.x) <= 1e-12 && u.y < 0) ? mul(u, -1) : u };
      }
      case 'bisx': {
        const L = lineOf({ k: 'bis', pts: ref.pts });
        return { p: L.p, u: rot90(L.u) };
      }
      case 'bis': {
        if (!Array.isArray(ref.pts) || ref.pts.length !== 3) fail('Угол задаётся тремя точками');
        const [A, V, B] = ref.pts.map(pointPos);
        if (dist(A, V) <= tol || dist(B, V) <= tol) fail(`Угол ${ref.pts.map(P).join('')} вырожден`);
        const a = unit(sub(A, V));
        let d = add(a, unit(sub(B, V)));
        if (len(d) < 1e-9) d = rot90(a); // развёрнутый угол — биссектриса перпендикулярна
        return { p: V, u: mul(unit(d), Math.min(dist(A, V), dist(B, V))) };
      }
      default: return fail('Нет такой прямой');
    }
  };

  const circleOf = (ref) => {
    switch (ref?.k) {
      case 'cp': {
        const O = pointPos(ref.o);
        const r = dist(O, pointPos(ref.a));
        if (r <= tol) fail(`Точки ${P(ref.o)} и ${P(ref.a)} совпадают — радиус нулевой`);
        return { c: O, r };
      }
      case 'cr': {
        const r = Number(ref.r);
        if (!(r > 0)) fail('Радиус должен быть положительным');
        return { c: pointPos(ref.o), r };
      }
      case 'circum':
      case 'ex':
      case 'in': {
        if (!Array.isArray(ref.pts) || ref.pts.length !== 3) fail('Окружность треугольника — по трём вершинам');
        const [A, B, C] = ref.pts.map(pointPos);
        const res = (ref.k === 'circum' ? circumcircle : ref.k === 'ex' ? excircle : incircle)(A, B, C, tol);
        if (!res) fail(`Точки ${ref.pts.map(P).join(', ')} лежат на одной прямой — треугольника нет`);
        return res;
      }
      case 'dia': {
        const [A, B] = ref.pts.map(pointPos);
        const r = dist(A, B) / 2;
        if (r <= tol) fail(`Точки ${ref.pts.map(P).join(' и ')} совпадают — диаметра нет`);
        return { c: mul(add(A, B), 0.5), r };
      }
      case 'tl': {
        const O = pointPos(ref.o);
        const L = lineOf(ref.ref);
        const r = distToLine(O, L.p, L.u);
        if (r <= tol * 10) fail(`Центр ${P(ref.o)} лежит на прямой ${lineRefPretty(ref.ref)} — касаться нечему`);
        return { c: O, r };
      }
      case 'ina': {
        const r = Number(ref.r);
        if (!(r > 0)) fail('Радиус должен быть положительным');
        const L = lineOf({ k: 'bis', pts: ref.pts });
        const half = Math.sin((angleDeg(...ref.pts.map(pointPos)) * Math.PI) / 360);
        if (half < 1e-4) fail(`Угол ${ref.pts.map(P).join('')} нулевой — окружность в него не вписать`);
        return { c: add(L.p, mul(unit(L.u), r / half)), r };
      }
      case 'cs': {
        const r = len(lineOf(ref.seg).u);
        return { c: pointPos(ref.o), r };
      }
      default: return fail('Нет такой окружности');
    }
  };

  const trianglePos = (pts) => {
    if (!Array.isArray(pts) || pts.length !== 3) fail('Треугольник — по трём вершинам');
    const pos = pts.map(pointPos);
    if (Math.abs(cross(sub(pos[1], pos[0]), sub(pos[2], pos[0]))) <= tol * size0) {
      fail(`Точки ${pts.map(P).join(', ')} лежат на одной прямой — треугольника нет`);
    }
    return pos;
  };

  /** Образ точки при преобразовании (refs.js, TRANSFORM_KINDS). */
  const imageOf = (A, tr) => {
    const about = (fn) => { const O = pointPos(tr.o); return add(O, fn(sub(A, O))); };
    switch (tr?.k) {
      case 'axis': {
        const L = lineOf(tr.ref);
        const foot = add(L.p, mul(L.u, paramOnLine(A, L.p, L.u)));
        return sub(mul(foot, 2), A);
      }
      case 'center': return about((v) => mul(v, -1));
      case 'rotate': {
        const phi = (Number(tr.angle) * Math.PI) / 180;
        if (!Number.isFinite(phi)) fail('Не задан угол поворота');
        return about((v) => rotate(v, phi));
      }
      case 'scale': {
        const k = Number(tr.ratio);
        if (!Number.isFinite(k) || k === 0) fail('Коэффициент гомотетии — число, не равное нулю');
        return about((v) => mul(v, k));
      }
      case 'shift': return add(A, lineOf(tr.ref).u);
      default: return fail('Неизвестное преобразование');
    }
  };

  /** Дуга шага: концы точками окружности (pts) или углами start, end. */
  const arcOf = (op) => {
    const C = circleOf(op.circle);
    if (!op.pts) return { C, start: Number(op.start), end: Number(op.end), clockwise: !!op.clockwise };
    const pos = op.pts.map(pointPos);
    op.pts.forEach((n, i) => {
      if (Math.abs(dist(pos[i], C.c) - C.r) > Math.max(tol * 10, 1e-3 * C.r)) fail(`Точка ${P(n)} не лежит на окружности`);
    });
    return { C, ...arcSpan(C.c, pos, op.other) };
  };

  /** Область заливки: контур по точкам или круг. */
  const regionOf = (f) => {
    if (f.circle) { const C = circleOf(f.circle); return curvePoints({ ...C, start: 0, sweep: 360 }, 120); }
    if (!Array.isArray(f.pts) || f.pts.length < 3) fail('Многоугольник — не меньше трёх точек');
    return f.pts.map(pointPos);
  };

  const addPoint = (name, pos, stepIdx, created, kind = 'point') => {
    if (!name || !NAME_RE.test(name)) fail('Имя точки — латинская буква (и цифры)');
    if (points[name]) fail(`Имя ${P(name)} уже занято`);
    const same = pointOrder.find((n) => !points[n].alias && dist(points[n].pos, pos) <= tol * 10);
    if (same) {
      // Точка совпала с уже построенной — это она и есть: имя становится
      // синонимом, а на чертеже ничего нового не появляется.
      points[name] = { name, pos: points[same].pos, kind, step: stepIdx, alias: same };
      pointOrder.push(name);
      created.points.push(name);
      created.note = `Это точка ${P(same)}`;
      return;
    }
    points[name] = { name, pos, kind, step: stepIdx, labelHidden: !!ops[stepIdx]?.labelHidden };
    pointOrder.push(name);
    created.points.push(name);
  };

  // Точка построена на продолжении уже нарисованного отрезка (основание
  // высоты тупоугольного треугольника) — отрезок дорисовывается до неё.
  // Если на этой прямой ничего не нарисовано, ничего и не появляется.
  const ensureCoverage = (L, ref, t, stepIdx, created) => {
    const onLine = lines.filter((o) => !o.hidden && sameLine(o.p, o.u, L.p, L.u, tol * 10));
    if (!onLine.length || onLine.some((o) => o.kind === 'line')) return;
    let lo = Infinity;
    let hi = -Infinity;
    for (const o of onLine) {
      const ta = paramOnLine(o.a, L.p, L.u);
      const tb = paramOnLine(o.b, L.p, L.u);
      if (o.kind === 'ray') {
        if (tb > ta) { lo = Math.min(lo, ta); hi = Infinity; } else { hi = Math.max(hi, ta); lo = -Infinity; }
      } else {
        lo = Math.min(lo, ta, tb);
        hi = Math.max(hi, ta, tb);
      }
    }
    const e = 1e-9;
    let seg = null;
    if (t < lo - e) seg = [t, lo];
    else if (t > hi + e) seg = [hi, t];
    if (!seg) return;
    const id = `${created.opId}:ext${created.lines.length}`;
    lines.push({
      id, kind: 'ext', ref, a: add(L.p, mul(L.u, seg[0])), b: add(L.p, mul(L.u, seg[1])),
      p: L.p, u: L.u, step: stepIdx,
    });
    created.lines.push(id);
  };

  const needPair = (ref, what) => { if (!isPairRef(ref)) fail(what); };
  const pushLine = (id, kind, ref, L, stepIdx, created) => {
    lines.push({ id, kind, ref, a: L.p, b: add(L.p, L.u), p: L.p, u: L.u, step: stepIdx });
    created.lines.push(id);
  };

  // Подпись у конца прямой (at — точка и направление, место найдётся после
  // расчёта длин) или у точки окружности — с отступом dir наружу.
  const nearText = (op, id, at, dir, text, stepIdx, created) => {
    const moved = markOffset(op.at);
    const t = { id, text, step: stepIdx, moved };
    if (dir) Object.assign(t, { anchor: at, pos: moved ? add(at, moved) : at, dir: moved ? null : dir });
    else t.line = at;
    texts.push(t);
    created.marks.push(id);
  };

  // --- журнал -------------------------------------------------------------

  ops.forEach((op, stepIdx) => {
    const opId = op.id || `s${stepIdx}`;
    const created = { opId, points: [], lines: [], circles: [], polys: [], marks: [], note: null };
    const step = { index: stepIdx, op, ok: true, error: null, created };
    const mark = {
      lines: lines.length, circles: circles.length, curves: curves.length, polys: polys.length,
      angles: angles.length, ticks: ticks.length, measures: measures.length, texts: texts.length,
      axes: axes.length, loci: loci.length, coords: coordSteps.length, order: pointOrder.length,
    };
    try {
      switch (op.type) {
        case 'point': {
          const x = Number(op.x);
          const y = Number(op.y);
          if (!Number.isFinite(x) || !Number.isFinite(y)) fail('Не заданы координаты точки');
          addPoint(op.name, { x, y }, stepIdx, created, 'free');
          break;
        }
        case 'pointOnLine': {
          const L = lineOf(op.ref);
          // d — расстояние от начала прямой, t — доля.
          const t = op.d != null ? Number(op.d) / len(L.u) : Number(op.t);
          if (!Number.isFinite(t)) fail('Не задано положение точки');
          ensureCoverage(L, op.ref, t, stepIdx, created);
          addPoint(op.name, add(L.p, mul(L.u, t)), stepIdx, created);
          break;
        }
        case 'pointOnCircle': {
          const C = circleOf(op.circle);
          const a = (Number(op.angle) * Math.PI) / 180;
          if (!Number.isFinite(a)) fail('Не задан угол точки на окружности');
          addPoint(op.name, { x: C.c.x + C.r * Math.cos(a), y: C.c.y + C.r * Math.sin(a) }, stepIdx, created);
          break;
        }
        case 'intersect': {
          const L1 = lineOf(op.l1);
          const L2 = lineOf(op.l2);
          const r = intersectLines(L1, L2, tol);
          const n1 = lineRefPretty(op.l1);
          const n2 = lineRefPretty(op.l2);
          if (r.kind === 'parallel') fail(`Прямые ${n1} и ${n2} параллельны — общей точки нет`);
          if (r.kind === 'same') fail(`Прямые ${n1} и ${n2} совпадают`);
          ensureCoverage(L1, op.l1, r.t1, stepIdx, created);
          ensureCoverage(L2, op.l2, r.t2, stepIdx, created);
          addPoint(op.name, r.point, stepIdx, created);
          break;
        }
        case 'lineCircle': {
          const L = lineOf(op.ref);
          const C = circleOf(op.circle);
          const hits = lineCircle(L, C, tol);
          if (!hits.length) fail(`Прямая ${lineRefPretty(op.ref)} не пересекает окружность`);
          const hit = hits[Math.min(op.k ? 1 : 0, hits.length - 1)];
          ensureCoverage(L, op.ref, hit.t, stepIdx, created);
          addPoint(op.name, hit.point, stepIdx, created);
          break;
        }
        case 'circleCircle': {
          const r = circleCircle(circleOf(op.c1), circleOf(op.c2), tol);
          if (r.kind === 'same') fail('Окружности совпадают');
          if (r.kind === 'none') fail('Окружности не пересекаются');
          addPoint(op.name, r.points[Math.min(op.k ? 1 : 0, r.points.length - 1)], stepIdx, created);
          break;
        }
        case 'foot': {
          const A = pointPos(op.from);
          const L = lineOf(op.ref);
          if (distToLine(A, L.p, L.u) <= tol * 10) {
            fail(`Точка ${P(op.from)} лежит на прямой ${lineRefPretty(op.ref)} — перпендикуляр не опустить`);
          }
          const t = paramOnLine(A, L.p, L.u);
          ensureCoverage(L, op.ref, t, stepIdx, created);
          addPoint(op.name, add(L.p, mul(L.u, t)), stepIdx, created);
          break;
        }
        case 'center': {
          const C = circleOf(op.circle);
          addPoint(op.name, C.c, stepIdx, created);
          const key = circleRefKey(op.circle);
          centers[key] = centers[key] || op.name;
          for (const c of circles) if (c.key === key && !c.centerName) c.centerName = op.name;
          break;
        }
        case 'tangent': {
          const A = pointPos(op.from);
          const C = circleOf(op.circle);
          const r = tangentPoints(A, C, tol * 10);
          if (r.kind === 'inside') fail(`Точка ${P(op.from)} внутри окружности — касательной нет`);
          if (r.kind === 'on') {
            fail(`Точка ${P(op.from)} лежит на окружности: касательная в ней — перпендикуляр к радиусу`);
          }
          addPoint(op.name, r.points[op.k ? 1 : 0], stepIdx, created);
          break;
        }
        case 'commonTangent': {
          const pair = commonTangent(circleOf(op.c1), circleOf(op.c2), Number(op.k) || 0, tol);
          if (!pair) fail(`Такой общей касательной нет: ${op.k >= 2 ? 'окружности пересекаются или касаются' : 'одна окружность внутри другой'}`);
          addPoint(op.name, pair[op.on === 2 ? 1 : 0], stepIdx, created);
          break;
        }
        case 'arcMid': {
          const a = arcOf(op);
          const phi = ((a.start + arcSweep(a.start, a.end, a.clockwise) / 2) * Math.PI) / 180;
          addPoint(op.name, { x: a.C.c.x + a.C.r * Math.cos(phi), y: a.C.c.y + a.C.r * Math.sin(phi) }, stepIdx, created);
          break;
        }
        case 'centroid': {
          const [A, B, C] = trianglePos(op.pts);
          addPoint(op.name, mul(add(add(A, B), C), 1 / 3), stepIdx, created);
          break;
        }
        case 'image': {
          addPoint(op.name, imageOf(pointPos(op.of), op.tr), stepIdx, created);
          break;
        }
        case 'tangentLine': {
          const ref = { k: 'tan', p: op.through, circle: op.circle };
          pushLine(opId, 'line', ref, lineOf(ref), stepIdx, created);
          break;
        }
        case 'vector': {
          needPair(op.ref, 'Вектор задаётся двумя точками: начало и конец — «вектор AB»');
          pushLine(opId, 'vector', op.ref, lineOf(op.ref), stepIdx, created);
          break;
        }
        case 'axes': {
          if (axes.length) fail('Оси уже есть на чертеже');
          const stepVal = op.step == null || op.step === '' ? 0 : Number(op.step);
          if (!Number.isFinite(stepVal) || stepVal < 0) fail('Шаг делений осей — положительное число: «оси 1»');
          axes.push({ id: opId, unit: stepVal, numbers: op.numbers !== false, step: stepIdx });
          created.marks.push(opId);
          break;
        }
        case 'segment':
        case 'line':
        case 'ray': {
          needPair(op.ref, 'Задаётся двумя точками');
          pushLine(opId, op.type, op.ref, lineOf(op.ref), stepIdx, created);
          break;
        }
        case 'parallel': {
          const base = lineOf(op.ref);
          if (distToLine(pointPos(op.through), base.p, base.u) <= tol * 10) {
            fail(`Точка ${P(op.through)} лежит на прямой ${lineRefPretty(op.ref)}`);
          }
          const ref = { k: 'par', p: op.through, ref: op.ref };
          pushLine(opId, 'line', ref, lineOf(ref), stepIdx, created);
          break;
        }
        case 'perp': {
          const ref = { k: 'perp', p: op.through, ref: op.ref };
          pushLine(opId, 'line', ref, lineOf(ref), stepIdx, created);
          break;
        }
        case 'inclined': {
          const ref = { k: 'ang', p: op.through, ref: op.ref || null, angle: op.angle };
          pushLine(opId, op.ray ? 'ray' : 'line', ref, lineOf(ref), stepIdx, created);
          break;
        }
        case 'eqLine': {
          pushLine(opId, 'line', op.ref, lineOf(op.ref), stepIdx, created);
          break;
        }
        case 'bisector': {
          const ref = { k: op.ext ? 'bisx' : 'bis', pts: op.pts };
          pushLine(opId, op.ext ? 'line' : 'ray', ref, lineOf(ref), stepIdx, created);
          break;
        }
        case 'polygon': {
          if (!Array.isArray(op.pts) || op.pts.length < 3) fail('Многоугольник — не меньше трёх точек');
          if (new Set(op.pts).size !== op.pts.length) fail('Вершины многоугольника не должны повторяться');
          op.pts.forEach((a, i) => {
            const ref = [a, op.pts[(i + 1) % op.pts.length]];
            pushLine(`${opId}:s${i}`, 'side', ref, lineOf(ref), stepIdx, created);
          });
          break;
        }
        case 'circle': {
          const C = circleOf(op.circle);
          const key = circleRefKey(op.circle);
          // Вневписанная касается продолжений сторон — дорисовываем их.
          if (op.circle.k === 'ex') {
            const [A, V, B] = op.circle.pts;
            for (const n of [A, B]) ensureCoverage(lineOf([V, n]), [V, n], C.reach / dist(pointPos(V), pointPos(n)), stepIdx, created);
          }
          circles.push({
            id: opId, ref: op.circle, key, c: C.c, r: C.r, step: stepIdx,
            color: op.color || null, dash: !!op.dash, weight: op.weight || null,
            centerName: op.circle.o || centers[key] || null,
          });
          created.circles.push(opId);
          break;
        }
        case 'arc': {
          const { C, start, end, clockwise } = arcOf(op);
          if (!Number.isFinite(start) || !Number.isFinite(end)) fail('Укажите начальный и конечный углы дуги');
          const sweep = arcSweep(start, end, clockwise);
          if (Math.abs(sweep) < 1e-9) fail('Начало и конец дуги совпадают');
          if (!['arc', 'sector', 'segment'].includes(op.region || 'arc')) fail('Неизвестный вид дуги');
          curves.push({ id: opId, ref: op.circle, ...C, start, end, sweep, region: op.region || 'arc', color: op.color || null, dash: !!op.dash, hatch: !!op.hatch, weight: op.weight || null, step: stepIdx });
          created.marks.push(opId);
          break;
        }
        case 'fill': {
          polys.push({
            id: opId, names: op.pts || [], pts: regionOf(op), holes: (op.holes || []).map(regionOf),
            hatch: !!op.hatch, step: stepIdx, color: op.color || null,
          });
          created.polys.push(opId);
          break;
        }
        case 'angle': {
          if (!Array.isArray(op.pts) || op.pts.length !== 3) fail('Угол задаётся тремя точками: «угол ABC» (вершина — средняя)');
          const [A, V, B] = op.pts.map(pointPos);
          if (dist(A, V) <= tol || dist(B, V) <= tol) fail(`Угол ${op.pts.map(P).join('')} вырожден`);
          // Внешний угол — между продолжением AV за вершину и стороной VB.
          const A1 = op.ext ? sub(mul(V, 2), A) : A;
          if (op.ext) {
            const L = { p: V, u: mul(unit(sub(A1, V)), 0.45 * Math.min(dist(A, V), dist(B, V))) };
            const covered = lines.some((o) => !o.hidden && sameLine(o.p, o.u, L.p, L.u, tol * 10) && (o.kind === 'line'
              || (o.kind === 'ray' && dot(o.u, L.u) > 0)
              || Math.max(paramOnLine(o.a, L.p, L.u), paramOnLine(o.b, L.p, L.u)) > 1e-6));
            if (!covered) pushLine(`${opId}:ext`, 'ext', [op.pts[0], op.pts[1]], L, stepIdx, created);
          }
          const deg = angleDeg(A1, V, B);
          angles.push({
            id: opId, names: op.pts, A: A1, V, B, deg,
            arcs: Math.min(3, Math.max(1, Math.round(Number(op.arcs) || 1))),
            label: op.auto ? liveAngle(deg) : op.label ? String(op.label) : '',
            right: !!op.right || Math.abs(deg - 90) < 0.01,
            at: markOffset(op.at),
            step: stepIdx,
          });
          created.marks.push(opId);
          break;
        }
        case 'parmark':
        case 'tick': {
          if (!Array.isArray(op.segs) || !op.segs.length) fail('Какие отрезки отметить: «равны AB CD»');
          const lead = lineOf(op.segs[0]).u;
          op.segs.forEach((seg, i) => {
            needPair(seg, 'Отрезок — две точки');
            const L = lineOf(seg);
            // Стрелки параллельных смотрят в одну сторону — как у первой.
            const back = op.type === 'parmark' && dot(L.u, lead) < 0;
            const ends = [L.p, add(L.p, L.u)];
            ticks.push({
              id: `${opId}:${i}`, opId, names: seg, a: ends[back ? 1 : 0], b: ends[back ? 0 : 1],
              arrow: op.type === 'parmark',
              n: Math.min(3, Math.max(1, Math.round(Number(op.n) || 1))), step: stepIdx,
            });
          });
          created.marks.push(opId);
          break;
        }
        case 'measure': {
          needPair(op.ref, 'Отрезок — две точки: «длина AB 5»');
          const L = lineOf(op.ref);
          const text = op.auto ? liveNumber(len(L.u), { decimal: op.auto === 'dec' }).tex : String(op.text ?? '').trim();
          if (!text) fail('Нет подписи отрезка');
          measures.push({
            id: opId, names: op.ref, a: L.p, b: add(L.p, L.u), text, at: markOffset(op.at), dim: !!op.dim, step: stepIdx,
          });
          created.marks.push(opId);
          break;
        }
        case 'ratio': {
          // Отношение двух отрезков числами у них: «2» и «1».
          const both = (op.segs || []).map((seg) => { needPair(seg, 'Отношение — двух отрезков: «отношение AD DC»'); return lineOf(seg); });
          if (both.length !== 2) fail('Отношение — двух отрезков: «отношение AD DC»');
          const said = op.text || ratioNumbers(len(both[0].u), len(both[1].u));
          both.forEach((L, i) => measures.push({
            id: `${opId}:${i}`, opId, names: op.segs[i], a: L.p, b: add(L.p, L.u), fixed: true, at: null, step: stepIdx,
            text: `${op.unit && String(said[i]) === '1' ? '' : said[i]}${op.unit || ''}`,
          }));
          created.marks.push(opId);
          break;
        }
        case 'arcLabel': {
          const a = arcOf(op);
          const sweep = arcSweep(a.start, a.end, a.clockwise);
          const phi = ((a.start + sweep / 2) * Math.PI) / 180;
          const dir = { x: Math.cos(phi), y: Math.sin(phi) };
          const text = op.auto ? (op.what === 'len' ? piNumber((a.C.r * Math.abs(sweep)) / 180, op.auto) : liveAngle(Math.abs(sweep))) : String(op.text ?? '').trim();
          if (!text) fail('Нет подписи дуги');
          nearText(op, opId, add(a.C.c, mul(dir, a.C.r)), dir, text, stepIdx, created);
          break;
        }
        case 'lineLabel': {
          const text = String(op.text ?? '').trim();
          if (!text) fail('Имя прямой: «имя прямой AB a»');
          nearText(op, opId, lineOf(op.ref), null, text, stepIdx, created);
          break;
        }
        case 'equation': {
          if (op.circle) {
            const C = circleOf(op.circle);
            const dir = { x: Math.SQRT1_2, y: Math.SQRT1_2 };
            nearText(op, opId, add(C.c, mul(dir, C.r)), dir, circleEquation(C), stepIdx, created);
            if (!op.at) {
              texts[texts.length - 1].options = [45, 135, 315, 225, 75, 285].map((g) => {
                const e = { x: Math.cos((g * Math.PI) / 180), y: Math.sin((g * Math.PI) / 180) };
                return { pos: add(C.c, mul(e, C.r)), dir: e };
              });
            }
          } else nearText(op, opId, lineOf(op.ref), null, lineEquation(lineOf(op.ref), { general: op.form === 'general' }), stepIdx, created);
          break;
        }
        case 'coords': {
          const names = op.all ? [] : (op.pts || []);
          names.forEach(pointPos);
          if (!op.all && !names.length) fail('Каких точек координаты: «координаты A, B» или «координаты всех»');
          coordSteps.push({ all: !!op.all, names, hidden: !!op.hidden, step: stepIdx });
          created.marks.push(opId);
          break;
        }
        case 'vecCoords': {
          needPair(op.ref, 'Вектор — начало и конец: «координаты вектора AB»');
          const L = lineOf(op.ref);
          const c = coordsText(L.u, ['\\{', '\\}']).replace(/√(\d+)/g, '\\sqrt{$1}');
          measures.push({
            id: opId, names: op.ref, a: L.p, b: add(L.p, L.u), at: markOffset(op.at), step: stepIdx,
            text: `\\overrightarrow{${op.ref.map((n) => n.replace(/(\d+)/, '_{$1}')).join('')}}${c}`,
          });
          created.marks.push(opId);
          break;
        }
        case 'locus': {
          pointPos(op.of);
          pointPos(op.by);
          const from = ops.slice(0, stepIdx).find((o) => o.name === op.by);
          const L = from?.type === 'pointOnLine' ? lineOf(from.ref) : null;
          const wide = !!L && lines.some((o) => o.kind === 'line' && sameLine(o.p, o.u, L.p, L.u, tol * 10));
          const r = tracePoint(ops.slice(0, stepIdx), op.of, op.by, { size: size0, wide });
          if (r.error) fail(r.error);
          loci.push({ id: opId, of: op.of, by: op.by, full: r.paths, size: size0, color: op.color || null, dash: !!op.dash, step: stepIdx });
          created.marks.push(opId);
          break;
        }
        case 'metric': {
          if (op.circle) {
            const C = circleOf(op.circle);
            const len2 = op.what === 'perimeter';
            const at = markOffset(op.at);
            texts.push({
              id: opId, pos: at ? add(C.c, at) : C.c, anchor: C.c, dy: at ? 0 : len2 ? 38 : 20, step: stepIdx,
              text: `${len2 ? 'C' : 'S'} ${op.auto === 'dec' ? '\\approx' : '='} ${piNumber(len2 ? 2 * C.r : C.r * C.r, op.auto)}`,
            });
            created.marks.push(opId);
            break;
          }
          if (!Array.isArray(op.pts) || op.pts.length < 3 || new Set(op.pts).size !== op.pts.length) {
            fail('Площадь и периметр — по вершинам: «площадь ABC»');
          }
          const pts = op.pts.map(pointPos);
          if (selfCrossing(pts)) fail(`Стороны ${op.pts.map(P).join('')} пересекаются — назовите вершины по порядку обхода`);
          const { area, center: anchor } = polygonArea(pts);
          if (area <= tol * size0) fail(`Точки ${op.pts.map(P).join(', ')} лежат на одной прямой`);
          const per = op.what === 'perimeter';
          const v = liveNumber(per ? polygonPerimeter(pts) : area, { decimal: op.auto === 'dec' });
          const at = markOffset(op.at);
          texts.push({
            id: opId, pos: at ? add(anchor, at) : anchor, anchor, dy: per && !at ? 20 : 0,
            text: `${per ? 'P' : 'S'} ${v.exact ? '=' : '\\approx'} ${v.tex}`, step: stepIdx,
          });
          created.marks.push(opId);
          break;
        }
        case 'text': {
          const x = Number(op.x);
          const y = Number(op.y);
          const text = String(op.text ?? '').trim();
          if (!Number.isFinite(x) || !Number.isFinite(y)) fail('Не заданы координаты надписи');
          if (!text) fail('Пустая надпись');
          texts.push({ id: opId, pos: { x, y }, text, step: stepIdx });
          created.marks.push(opId);
          break;
        }
        default:
          fail(`Неизвестная операция: ${op.type}`);
      }
      // Скрытый шаг: всё, что он нарисовал, на чертеже не видно, но на его
      // прямые и окружности по-прежнему можно опираться.
      if (op.hidden && HIDEABLE_OPS.has(op.type)) {
        const made = [
          [lines, mark.lines], [circles, mark.circles], [curves, mark.curves], [polys, mark.polys], [angles, mark.angles],
          [ticks, mark.ticks], [measures, mark.measures], [texts, mark.texts], [axes, mark.axes], [loci, mark.loci],
        ];
        for (const [arr, from] of made) for (let i = from; i < arr.length; i++) arr[i].hidden = true;
      }
    } catch (e) {
      if (!(e instanceof StepError)) throw e;
      step.ok = false;
      step.error = e.message;
      // Частично созданное откатываем.
      lines.length = mark.lines;
      circles.length = mark.circles;
      curves.length = mark.curves;
      polys.length = mark.polys;
      angles.length = mark.angles;
      ticks.length = mark.ticks;
      measures.length = mark.measures;
      texts.length = mark.texts;
      axes.length = mark.axes;
      loci.length = mark.loci;
      coordSteps.length = mark.coords;
      for (const n of pointOrder.splice(mark.order)) delete points[n];
      Object.assign(created, { points: [], lines: [], circles: [], polys: [], marks: [], note: null });
    }
    steps.push(step);
  });

  // --- размер чертежа ------------------------------------------------------
  const real = pointOrder.filter((n) => !points[n].alias);
  const box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  const grow = (b, x, y) => {
    b.x0 = Math.min(b.x0, x); b.y0 = Math.min(b.y0, y);
    b.x1 = Math.max(b.x1, x); b.y1 = Math.max(b.y1, y);
  };
  for (const n of real) grow(box, points[n].pos.x, points[n].pos.y);
  for (const c of circles) { grow(box, c.c.x - c.r, c.c.y - c.r); grow(box, c.c.x + c.r, c.c.y + c.r); }
  for (const curve of curves) for (const p of curvePoints(curve)) grow(box, p.x, p.y);
  // След бывает бесконечным — на чертеже остаётся то, что рядом с построением.
  for (const o of loci) {
    const c = Number.isFinite(box.x0) ? { x: (box.x0 + box.x1) / 2, y: (box.y0 + box.y1) / 2 } : { x: 0, y: 0 };
    o.paths = clipTrace(o.full, c, 0.9 * Math.max(size0, Math.hypot(box.x1 - box.x0, box.y1 - box.y0) || 0));
    o.size = size0;
  }
  const diag = Number.isFinite(box.x0) ? Math.hypot(box.x1 - box.x0, box.y1 - box.y0) : 0;
  const size = diag > 0 ? diag : 4;

  // --- протяжённость прямых и лучей ------------------------------------------
  // Прямая рисуется через все свои точки и чуть дальше крайних; луч — от
  // начала через все свои точки и чуть дальше.
  const margin = 0.16 * size;
  for (const o of lines) {
    if (o.kind !== 'line' && o.kind !== 'ray') continue;
    const ul = len(o.u);
    const ts = isPairRef(o.ref) ? [0, 1] : [0, o.kind === 'ray' ? 1 : 0];
    for (const n of real) {
      const pt = points[n];
      if (distToLine(pt.pos, o.p, o.u) <= tol * 10) ts.push(paramOnLine(pt.pos, o.p, o.u));
    }
    // Наклонная проходит чертёж насквозь: до противоположной стороны рамки.
    if (o.ref?.k === 'ang' && Number.isFinite(box.x0)) {
      const exit = (d, v, lo, hi) => (Math.abs(d) < 1e-12 ? Infinity : ((d > 0 ? hi : lo) - v) / d);
      const t = Math.min(exit(o.u.x, o.p.x, box.x0, box.x1), exit(o.u.y, o.p.y, box.y0, box.y1));
      if (Number.isFinite(t) && t > 0) ts.push(t);
    }
    // Прямая по уравнению не привязана к точкам — рисуем её рядом с чертежом.
    if (o.ref?.k === 'eq') {
      const mid = paramOnLine({ x: Number.isFinite(box.x0) ? (box.x0 + box.x1) / 2 : 0, y: Number.isFinite(box.y0) ? (box.y0 + box.y1) / 2 : 0 }, o.p, o.u);
      ts.splice(0, 2, mid - (0.35 * size) / ul, mid + (0.35 * size) / ul);
    }
    let lo = Math.min(...ts) - margin / ul;
    let hi = Math.max(...ts) + margin / ul;
    if (o.kind === 'ray') lo = 0;
    const minLen = ((o.kind === 'ray' ? 0.45 : 0.7) * size) / ul;
    if (hi - lo < minLen) {
      if (o.kind === 'ray') hi = lo + minLen;
      else {
        const mid = (lo + hi) / 2;
        lo = mid - minLen / 2;
        hi = mid + minLen / 2;
      }
    }
    o.a = add(o.p, mul(o.u, lo));
    o.b = add(o.p, mul(o.u, hi));
  }

  // Имя прямой и уравнение — у её конца (у отрезка — ближе к концу).
  for (const t of texts) {
    if (!t.line) continue;
    const { p, u } = t.line;
    const drawn = lines.filter((o) => sameLine(o.p, o.u, p, u, tol * 10));
    const whole = (o) => (o.kind === 'line' || o.kind === 'ray' ? 1e6 : 1) * dist(o.a, o.b);
    const o = drawn.sort((a, b) => whole(b) - whole(a))[0] || { a: p, b: add(p, u) };
    const [a, b] = o.b.x - o.a.x > -1e-9 && (Math.abs(o.b.x - o.a.x) > 1e-9 || o.b.y > o.a.y) ? [o.a, o.b] : [o.b, o.a];
    const far = o.kind === 'line' || o.kind === 'ray';
    const n = unit(rot90(sub(b, a)));
    t.anchor = add(a, mul(sub(b, a), far ? 0.95 : 0.75));
    t.pos = t.moved ? add(t.anchor, t.moved) : t.anchor;
    if (!t.moved) {
      const out = n.x > 0.2 ? mul(n, -1) : n;
      t.dir = out;
      // Где тесно, подпись переедет: другой конец прямой или другая сторона.
      t.options = (far ? [0.95, 0.82, 0.05, 0.18] : [0.75, 0.25, 0.6, 0.4])
        .flatMap((k) => [1, -1].map((side) => ({ pos: add(a, mul(sub(b, a), k)), dir: mul(out, side) })));
    }
    delete t.line;
  }

  // --- оформление -------------------------------------------------------------
  const colors = scene?.colors && typeof scene.colors === 'object' ? scene.colors : {};
  for (const [name, color] of Object.entries(colors)) {
    if (points[name] && color) points[name].color = color;
  }
  const hidden = Array.isArray(scene?.hidden) ? scene.hidden : [];
  for (const name of hidden) if (points[name]) points[name].hidden = true;
  for (const c of coordSteps) {
    if (c.hidden) continue;
    for (const n of c.all ? real : c.names) {
      const pt = points[points[n]?.alias || n];
      if (pt && !(c.all && pt.hidden)) pt.coords = coordsText(pt.pos);
    }
  }
  const labelAngles = scene?.labelAngles && typeof scene.labelAngles === 'object' ? scene.labelAngles : {};
  for (const [name, a] of Object.entries(labelAngles)) {
    if (points[name] && Number.isFinite(Number(a))) points[name].labelAngle = Number(a);
  }
  // Стиль отрезка — кусок прямой между двумя точками: цвет и/или пунктир.
  // Ложится на любую нарисованную линию, на которой лежит кусок.
  const segStyles = scene?.segStyles && typeof scene.segStyles === 'object' ? scene.segStyles : {};
  for (const [key, st] of Object.entries(segStyles)) {
    const [a, b] = String(key).split('-');
    const A = points[a]?.pos;
    const B = points[b]?.pos;
    if (!st || !A || !B || dist(A, B) <= tol) continue;
    const u = sub(B, A);
    for (const o of lines) {
      if (!sameLine(o.p, o.u, A, u, tol * 10)) continue;
      const d = sub(o.b, o.a);
      let t0 = paramOnLine(A, o.a, d);
      let t1 = paramOnLine(B, o.a, d);
      if (t0 > t1) [t0, t1] = [t1, t0];
      t0 = Math.max(0, t0);
      t1 = Math.min(1, t1);
      if (t1 - t0 <= 1e-9) continue;
      const range = { t0, t1, color: st.color || null, dash: !!st.dash };
      if (st.hide) range.hide = true;
      if (st.weight) range.weight = st.weight;
      (o.ranges = o.ranges || []).push(range);
    }
  }

  // «Угловая» точка — вершина, в которой сходятся отрезки: на печатном чертеже
  // её не рисуют жирной точкой (только буква). Точка внутри отрезка и центр
  // окружности — рисуются.
  for (const n of real) {
    const pt = points[n];
    let inner = false;
    const dirs = [];
    for (const o of lines) {
      if (o.hidden) continue;
      const d = sub(o.b, o.a);
      const dl = len(d);
      if (dl <= tol || distToLine(pt.pos, o.a, d) > tol * 10) continue;
      const t = paramOnLine(pt.pos, o.a, d);
      const e = (tol * 10) / dl;
      if (t > e && t < 1 - e) inner = true;
      else if (Math.abs(t) <= e || Math.abs(t - 1) <= e) {
        if (!dirs.some((q) => Math.abs(cross(q, d)) <= 1e-9 * len(q) * dl)) dirs.push(d);
      }
    }
    const isCenter = circles.some((c) => dist(c.c, pt.pos) <= tol * 10);
    pt.corner = !inner && !isCenter && dirs.length >= 2;
  }

  // Габариты всего нарисованного (без скрытого) — для вписывания в кадр.
  const bbox = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  for (const n of real) if (!points[n].hidden) grow(bbox, points[n].pos.x, points[n].pos.y);
  for (const o of lines) if (!o.hidden) { grow(bbox, o.a.x, o.a.y); grow(bbox, o.b.x, o.b.y); }
  for (const c of circles) {
    if (!c.hidden) { grow(bbox, c.c.x - c.r, c.c.y - c.r); grow(bbox, c.c.x + c.r, c.c.y + c.r); }
  }
  for (const t of texts) if (!t.hidden) grow(bbox, t.pos.x, t.pos.y);
  for (const o of loci) if (!o.hidden) for (const q of o.paths.flat()) grow(bbox, q.x, q.y);
  for (const pg of polys) if (!pg.hidden) for (const q of pg.pts) grow(bbox, q.x, q.y);

  for (const curve of curves) if (!curve.hidden) for (const p of curvePoints(curve)) grow(bbox, p.x, p.y);

  // Координатные оси: через начало координат, чуть дальше всего нарисованного.
  for (const ax of axes) {
    const b = Number.isFinite(bbox.x0) ? { ...bbox } : { x0: -3, y0: -3, x1: 3, y1: 3 };
    const m = Math.max(0.8, 0.12 * Math.max(b.x1 - b.x0, b.y1 - b.y0, 2));
    ax.x0 = Math.min(b.x0, 0) - m;
    ax.x1 = Math.max(b.x1, 0) + m;
    ax.y0 = Math.min(b.y0, 0) - m;
    ax.y1 = Math.max(b.y1, 0) + m;
    if (!ax.hidden) { grow(bbox, ax.x0, ax.y0); grow(bbox, ax.x1, ax.y1); }
  }

  let cx = 0;
  let cy = 0;
  for (const n of real) { cx += points[n].pos.x; cy += points[n].pos.y; }
  const center = real.length ? { x: cx / real.length, y: cy / real.length } : { x: 0, y: 0 };

  const safe = (fn) => (ref) => {
    try { return fn(ref); } catch (e) { if (e instanceof StepError) return null; throw e; }
  };

  return {
    points, pointOrder, lines, circles, curves, polys, angles, ticks, measures, texts, axes, loci, steps,
    size, tol, center, bbox: Number.isFinite(bbox.x0) ? bbox : null,
    lineOf: safe(lineOf), circleOf: safe(circleOf),
  };
}

/** Добавить операции в журнал; все должны построиться. */
export function tryAppendOps(scene, opsIn) {
  const add1 = Array.isArray(opsIn) ? opsIn : [opsIn];
  const base = scene?.ops || [];
  const next = { ...scene, ops: [...base, ...add1] };
  const model = evaluateScene(next);
  const fresh = model.steps.slice(base.length);
  const bad = fresh.find((st) => !st.ok);
  const note = fresh.map((st) => st.created.note).find(Boolean) || null;
  return { ok: !bad, error: bad ? bad.error : null, note, scene: next, model };
}

export const tryAppendOp = tryAppendOps;

/** Имена точек, на которые операция опирается (не те, что создаёт). */
export function opPointNames(op) {
  switch (op?.type) {
    case 'pointOnLine': return refNames(op.ref);
    case 'pointOnCircle': return refNames(op.circle);
    case 'intersect': return [...refNames(op.l1), ...refNames(op.l2)];
    case 'lineCircle': return [...refNames(op.ref), ...refNames(op.circle)];
    case 'circleCircle': return [...refNames(op.c1), ...refNames(op.c2)];
    case 'foot': return [op.from, ...refNames(op.ref)];
    case 'center': return refNames(op.circle);
    case 'tangent': return [op.from, ...refNames(op.circle)];
    case 'commonTangent': return [...refNames(op.c1), ...refNames(op.c2)];
    case 'image': return [op.of, ...trNames(op.tr)];
    case 'tangentLine': return [op.through, ...refNames(op.circle)];
    case 'segment': case 'line': case 'ray': case 'measure': case 'vector': return refNames(op.ref);
    case 'parallel': case 'perp': return [op.through, ...refNames(op.ref)];
    case 'inclined': return [op.through, ...refNames(op.ref)];
    case 'lineLabel': case 'equation': case 'vecCoords': return [...refNames(op.ref), ...refNames(op.circle)];
    case 'locus': return [op.of, op.by];
    case 'bisector': case 'polygon': case 'angle': case 'centroid': case 'coords': return [...(op.pts || [])];
    case 'fill': return [op, ...(op.holes || [])].flatMap((f) => [...(f.pts || []), ...refNames(f.circle)]);
    case 'circle': return refNames(op.circle);
    case 'arc': case 'arcMid': case 'arcLabel': case 'metric': return [...refNames(op.circle), ...(op.pts || [])];
    case 'tick': case 'parmark': case 'ratio': return (op.segs || []).flat();
    default: return [];
  }
}

const cleanDecor = (scene, next, dead) => {
  const out = next;
  if (scene?.colors) {
    out.colors = Object.fromEntries(Object.entries(scene.colors).filter(([k]) => !dead.has(k)));
    if (!Object.keys(out.colors).length) delete out.colors;
  }
  if (scene?.labelAngles) {
    out.labelAngles = Object.fromEntries(Object.entries(scene.labelAngles).filter(([k]) => !dead.has(k)));
    if (!Object.keys(out.labelAngles).length) delete out.labelAngles;
  }
  if (scene?.hidden) {
    out.hidden = scene.hidden.filter((n) => !dead.has(n));
    if (!out.hidden.length) delete out.hidden;
  }
  if (scene?.play) {
    out.play = scene.play.filter((n) => !dead.has(n));
    if (!out.play.length) delete out.play;
  }
  if (scene?.segStyles) {
    out.segStyles = Object.fromEntries(
      Object.entries(scene.segStyles).filter(([k]) => !k.split('-').some((n) => dead.has(n))),
    );
    if (!Object.keys(out.segStyles).length) delete out.segStyles;
  }
  return out;
};

/**
 * Удалить операцию вместе со всем, что от неё зависит.
 * @returns {{ scene, removed: string[] }} removed — id удалённых операций
 */
export function removeOpCascade(scene, opId) {
  const ops = scene?.ops || [];
  const idx = ops.findIndex((o) => o.id === opId);
  if (idx < 0) return { scene, removed: [] };
  const deadNames = new Set();
  const deadIds = new Set();
  const markDead = (op) => {
    if (op.name) deadNames.add(op.name);
    deadIds.add(op.id);
  };
  markDead(ops[idx]);
  for (let i = idx + 1; i < ops.length; i++) {
    if (opPointNames(ops[i]).some((n) => deadNames.has(n))) markDead(ops[i]);
  }
  const next = cleanDecor(scene, { ...scene, ops: ops.filter((o) => !deadIds.has(o.id)) }, deadNames);
  return { scene: next, removed: ops.filter((o) => deadIds.has(o.id)).map((o) => o.id) };
}

/** Вырезы заливки с переименованными точками. */
export const mapHoles = (holes, fn) => holes.map((h) => (h.circle ? { ...h, circle: mapRefNames(h.circle, fn) } : { ...h, pts: h.pts.map(fn) }));

/** Переименовать точку во всём журнале и в оформлении. */
export function renamePoint(scene, from, to) {
  if (!NAME_RE.test(to || '')) return { error: 'Имя — латинская буква, можно с цифрами: K, M1' };
  const model = evaluateScene(scene);
  if (!model.points[from]) return { error: `Нет точки ${prettyName(from)}` };
  if (from === to) return { scene };
  if (model.points[to]) return { error: `Имя ${prettyName(to)} уже занято` };
  const swap = (n) => (n === from ? to : n);
  const ops = (scene?.ops || []).map((op) => {
    const o = { ...op };
    for (const f of ['name', 'from', 'through', 'of', 'by']) if (o[f]) o[f] = swap(o[f]);
    for (const f of ['ref', 'l1', 'l2', 'circle', 'c1', 'c2']) if (o[f]) o[f] = mapRefNames(o[f], swap);
    if (o.tr) o.tr = mapTrNames(o.tr, swap);
    if (o.pts) o.pts = o.pts.map(swap);
    if (o.segs) o.segs = o.segs.map((s) => s.map(swap));
    if (o.holes) o.holes = mapHoles(o.holes, swap);
    return o;
  });
  const next = { ...scene, ops };
  if (scene?.colors) next.colors = Object.fromEntries(Object.entries(scene.colors).map(([k, v]) => [swap(k), v]));
  if (scene?.labelAngles) {
    next.labelAngles = Object.fromEntries(Object.entries(scene.labelAngles).map(([k, v]) => [swap(k), v]));
  }
  if (scene?.hidden) next.hidden = scene.hidden.map(swap);
  if (scene?.play) next.play = scene.play.map(swap);
  if (scene?.segStyles) {
    next.segStyles = Object.fromEntries(
      Object.entries(scene.segStyles).map(([k, v]) => [segKey(...k.split('-').map(swap)), v]),
    );
  }
  return { scene: next };
}

// --- оформление: цвет, пунктир, скрытые точки, место подписи -----------------------

/** Покрасить точки (color = '' / null — снять). В журнал шагов не попадает. */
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
 * Стиль отрезков (кусков прямых между двумя точками) по ключам «A-B».
 * patch: { color?: 'red' | '', dash?: boolean, hide?: boolean } — заданное
 * меняется, остальное остаётся. hide — кусок не рисуется (скрытый отрезок).
 */
export function setSegStyles(scene, keys, patch) {
  const segStyles = { ...(scene?.segStyles || {}) };
  for (const k of keys) {
    const st = { ...(segStyles[k] || {}) };
    if ('color' in patch) { if (patch.color) st.color = patch.color; else delete st.color; }
    if ('dash' in patch) { if (patch.dash) st.dash = true; else delete st.dash; }
    if ('hide' in patch) { if (patch.hide) st.hide = true; else delete st.hide; }
    if ('weight' in patch) { if (patch.weight) st.weight = patch.weight; else delete st.weight; }
    if (Object.keys(st).length) segStyles[k] = st; else delete segStyles[k];
  }
  const next = { ...scene, segStyles };
  if (!Object.keys(segStyles).length) delete next.segStyles;
  return next;
}

/**
 * Стиль самой операции (окружность, заливка): цвет и пунктир живут в шаге.
 * hidden — шаг скрыт целиком (HIDEABLE_OPS): объект не рисуется, но
 * построения на нём держатся.
 */
export function setOpStyle(scene, opIds, patch) {
  const ids = new Set(opIds);
  return {
    ...scene,
    ops: (scene?.ops || []).map((o) => {
      if (!ids.has(o.id)) return o;
      const next = { ...o };
      if ('color' in patch) { if (patch.color) next.color = patch.color; else delete next.color; }
      if ('dash' in patch) { if (patch.dash) next.dash = true; else delete next.dash; }
      if ('hidden' in patch) { if (patch.hidden) next.hidden = true; else delete next.hidden; }
      if ('weight' in patch) { if (patch.weight) next.weight = patch.weight; else delete next.weight; }
      if ('hatch' in patch) { if (patch.hatch) next.hatch = true; else delete next.hatch; }
      return next;
    }),
  };
}

/** Скрыть / показать точки (скрытая не рисуется, но на неё можно ссылаться). */
export function setHidden(scene, names, hide) {
  const set = new Set(scene?.hidden || []);
  for (const n of names) { if (hide) set.add(n); else set.delete(n); }
  const next = { ...scene, hidden: [...set] };
  if (!set.size) delete next.hidden;
  return next;
}

/** Точка, у которой есть своё движение: по линии, по окружности, поворотом. */
export const playable = (scene, name) => (scene?.ops || []).some((o) => o.name === name
  && (['pointOnLine', 'pointOnCircle'].includes(o.type) || (o.type === 'image' && ['rotate', 'scale'].includes(o.tr?.k))));

/** Ползунок ученику: какие точки он может двигать в пособии и статье. */
export function setPlay(scene, names, on) {
  const set = new Set(scene?.play || []);
  for (const n of names) { if (on) set.add(n); else set.delete(n); }
  const next = { ...scene, play: [...set] };
  if (!set.size) delete next.play;
  return next;
}

/** Куда поставить букву точки: угол в градусах (0 — справа, 90 — сверху); null — авто. */
export function setLabelAngle(scene, name, angle) {
  const labelAngles = { ...(scene?.labelAngles || {}) };
  if (angle == null || !Number.isFinite(Number(angle))) delete labelAngles[name];
  else labelAngles[name] = ((Math.round(Number(angle)) % 360) + 360) % 360;
  const next = { ...scene, labelAngles };
  if (!Object.keys(labelAngles).length) delete next.labelAngles;
  return next;
}

// --- подписи пометок: надпись, «длина», подпись угла --------------------------
//
// Подпись на чертеже — это шаг журнала (text) или часть шага (measure.text,
// angle.label). Двигают и правят её мышью, поэтому здесь — чистые операции
// над сценой: куда подпись встала и что в ней написано.

const round2 = (v) => Math.round(v * 100) / 100 + 0;

/** Откуда отсчитывается сдвиг подписи шага (в единицах чертежа). */
export function markTextAnchor(model, op) {
  if (op?.type === 'measure' || op?.type === 'vecCoords') {
    const m = model.measures.find((x) => x.id === op.id);
    return m ? mul(add(m.a, m.b), 0.5) : null;
  }
  if (op?.type === 'angle') return model.angles.find((x) => x.id === op.id)?.V || null;
  if (['metric', 'arcLabel', 'lineLabel', 'equation'].includes(op?.type)) return model.texts.find((x) => x.id === op.id)?.anchor || null;
  if (op?.type === 'text') return { x: 0, y: 0 };
  return null;
}

/**
 * Подпись шага opId встала в точку world (центр текста, единицы чертежа).
 * Надпись получает новые координаты, «длина» и угол — сдвиг `at` от своей
 * опоры. world = null снимает сдвиг (подпись снова ставится сама).
 */
export function setMarkTextPosition(scene, opId, world) {
  const model = evaluateScene(scene);
  return {
    ...scene,
    ops: scene.ops.map((op) => {
      if (op.id !== opId) return op;
      if (op.type === 'text') {
        return world ? { ...op, x: round2(world.x), y: round2(world.y) } : op;
      }
      const next = { ...op };
      const anchor = markTextAnchor(model, op);
      if (world && anchor) next.at = { x: round2(world.x - anchor.x), y: round2(world.y - anchor.y) };
      else delete next.at;
      return next;
    }),
  };
}

/** Текст подписи шага: надпись, «длина», подпись угла (пусто — у угла без подписи). */
/** Шаги, у которых подпись — свой текст в поле text. */
export const TEXT_OPS = new Set(['text', 'measure', 'arcLabel', 'lineLabel']);

export function markTextOf(op) {
  if (TEXT_OPS.has(op?.type)) return String(op.text ?? '');
  if (op?.type === 'angle') return String(op.label ?? '');
  return '';
}

/**
 * Новый текст подписи. Пустая надпись или «длина» шагом не бывают —
 * вызывающий удаляет такой шаг сам (removeOpCascade); у угла пустой текст
 * снимает подпись, дуга остаётся.
 */
export function setMarkText(scene, opId, text) {
  const value = String(text ?? '').trim();
  return {
    ...scene,
    ops: scene.ops.map((op) => {
      if (op.id !== opId) return op;
      if (TEXT_OPS.has(op.type)) { const next = { ...op, text: value }; delete next.auto; return next; }
      if (op.type === 'angle') {
        const next = { ...op };
        delete next.auto;
        if (value) next.label = /^\d+(?:[.,]\d+)?$/.test(value) ? `${value}°` : value;
        else { delete next.label; delete next.at; }
        return next;
      }
      return op;
    }),
  };
}

/** Точки модели, лежащие на прямой p + t·u, по возрастанию t. */
function pointsOnLine(model, p, u) {
  const out = [];
  for (const name of model.pointOrder) {
    const pt = model.points[name];
    if (pt.alias || distToLine(pt.pos, p, u) > model.tol * 10) continue;
    out.push({ name, t: paramOnLine(pt.pos, p, u) });
  }
  return out.sort((a, b) => a.t - b.t);
}

/**
 * Кусок прямой под кликом: две соседние точки на ней вокруг pos.
 * @returns {[string, string] | null} null — с одной стороны точек нет
 */
export function segmentAt(model, line, pos) {
  if (!line?.p || !line?.u || !pos) return null;
  const tc = paramOnLine(pos, line.p, line.u);
  let left = null;
  let right = null;
  for (const q of pointsOnLine(model, line.p, line.u)) {
    if (q.t <= tc) left = q;
    else if (!right) right = q;
  }
  if (!left || !right || Math.abs(right.t - left.t) < 1e-9) return null;
  return [left.name, right.name];
}

/** Можно ли оформить отрезок AB: обе точки есть и лежат на нарисованной линии. */
export function segStyleError(model, a, b) {
  const A = model.points[a]?.pos;
  const B = model.points[b]?.pos;
  if (!A || !B) return `Нет точки ${prettyName(A ? b : a)}`;
  if (dist(A, B) <= model.tol) return `Точки ${prettyName(a)} и ${prettyName(b)} совпадают`;
  const u = sub(B, A);
  const drawn = model.lines.some((o) => sameLine(o.p, o.u, A, u, model.tol * 10));
  return drawn ? null : `Отрезок ${prettyName(a)}${prettyName(b)} не нарисован`;
}

// --- скрытие: точки, куски линий, шаги целиком -----------------------------------

const lineKeyOf = (ref) => (isPairRef(ref) ? [...ref].sort().join('-') : lineRefText(ref));
const sameSet = (a, b) => a.length === b.length && a.every((x) => b.includes(x));

/** Снять всё скрытое: точки, куски линий, скрытые шаги. */
export function showAll(scene) {
  const next = {
    ...scene,
    ops: (scene?.ops || []).map((o) => {
      if (!o.hidden) return o;
      const n = { ...o };
      delete n.hidden;
      return n;
    }),
  };
  delete next.hidden;
  const keys = Object.keys(scene?.segStyles || {}).filter((k) => scene.segStyles[k]?.hide);
  return keys.length ? setSegStyles(next, keys, { hide: false }) : next;
}

/**
 * Скрыть / показать объекты чертежа. Скрытое не рисуется (в редакторе видно
 * бледным), но построения на нём держатся.
 * r: { hide, all?, names?, segments?, circles?, lines?, angles?, fills?, polygons?, step? }
 *   names — точки; segments — куски линий между двумя точками («скрыть отрезок AM»);
 *   circles / lines / angles / fills / polygons — шаги, которые их нарисовали;
 *   step — номер шага (с 1) или 'last'.
 * @returns {{ scene } | { error }}
 */
export function hideObjects(scene, model, r) {
  const hide = r.hide !== false;
  if (r.all) return hide ? { error: 'Скрыть можно точку, отрезок, прямую, окружность, угол…' } : { scene: showAll(scene) };
  const missing = (names) => names.filter((n) => !model.points[n]);
  const segs = [...(r.segments || [])];
  const bad = missing([...(r.names || []), ...segs.flat(), ...(r.lines || []).flatMap(refNames), ...(r.angles || []).flat(),
    ...(r.fills || []).flat(), ...(r.polygons || []).flat()]);
  if (bad.length) return { error: `Нет точки ${bad.map(prettyName).join(', ')}` };

  const ops = scene?.ops || [];
  const opIds = [];
  const opOfStep = (step) => model.steps[step]?.op.id;

  for (const cref of r.circles || []) {
    const key = circleRefKey(cref);
    const ids = model.circles.filter((c) => c.key === key).map((c) => c.id);
    if (!ids.length) return { error: `Не нарисована: ${circleRefPretty(cref)}` };
    opIds.push(...ids);
  }
  for (const ref of r.lines || []) {
    const key = lineKeyOf(ref);
    const own = model.lines.filter((l) => l.kind !== 'side' && l.kind !== 'ext' && lineKeyOf(l.ref) === key);
    if (own.length) { opIds.push(...own.map((l) => opOfStep(l.step)).filter(Boolean)); continue; }
    // Сторона многоугольника — своего шага у неё нет: скрывается кусок.
    if (isPairRef(ref) && !segStyleError(model, ref[0], ref[1])) { segs.push(ref); continue; }
    return { error: `Не нарисована прямая ${lineRefPretty(ref)}` };
  }
  const byPts = (type, list, match, what) => {
    for (const pts of list || []) {
      const ids = ops.filter((o) => o.type === type && Array.isArray(o.pts) && match(o.pts, pts)).map((o) => o.id);
      if (!ids.length) return `${what} ${pts.map(prettyName).join('')}`;
      opIds.push(...ids);
    }
    return null;
  };
  const sameAngle = (a, b) => a[1] === b[1] && sameSet([a[0], a[2]], [b[0], b[2]]);
  const err = byPts('angle', r.angles, sameAngle, 'Нет пометки угла')
    || byPts('fill', r.fills, sameSet, 'Нет заливки')
    || byPts('polygon', r.polygons, sameSet, 'Нет многоугольника');
  if (err) return { error: err };
  if (r.step != null) {
    const op = r.step === 'last' ? ops[ops.length - 1] : ops[Number(r.step) - 1];
    if (!op) return { error: `Нет шага ${r.step === 'last' ? '' : r.step}`.trim() };
    if (!HIDEABLE_OPS.has(op.type)) {
      return { error: `Шаг «${op.type}» ничего не рисует — точку скрывают командой «скрыть ${op.name || 'O'}»` };
    }
    opIds.push(op.id);
  }
  if (hide) {
    for (const [a, b] of segs) {
      const e = segStyleError(model, a, b);
      if (e) return { error: e };
    }
  }

  let next = scene;
  if (r.names?.length) next = setHidden(next, r.names, hide);
  if (segs.length) next = setSegStyles(next, segs.map(([a, b]) => segKey(a, b)), { hide });
  if (opIds.length) next = setOpStyle(next, opIds, { hidden: hide });
  return { scene: next };
}

/**
 * Команда-оформление (не шаг журнала) → новая сцена. Общая для строки команд
 * и блока ```planim.
 * r: { action: 'style', names?, segments?, circles?, patch }
 *  | { action: 'hide', hide, names?, segments?, circles?, lines?, … } — см. hideObjects
 *  | { action: 'label', name, angle }
 *  | { action: 'rename', from, to }
 * @returns {{ scene } | { error }}
 */
export function applyAction(scene, r) {
  const model = evaluateScene(scene);
  const missing = (names) => names.filter((n) => !model.points[n]);
  if (r.action === 'rename') return renamePoint(scene, r.from, r.to);
  if (r.action === 'hide') return hideObjects(scene, model, r);
  if (r.action === 'play') {
    if (!r.on && !r.names.length) return { scene: setPlay(scene, scene?.play || [], false) };
    const bad = missing(r.names);
    if (bad.length) return { error: `Нет точки ${bad.map(prettyName).join(', ')}` };
    const stuck = r.names.find((n) => r.on && !playable(scene, n));
    if (stuck) return { error: `Точка ${prettyName(stuck)} ползунком не двигается: поставьте её на отрезок, прямую или окружность` };
    return { scene: setPlay(scene, r.names, r.on) };
  }
  if (r.action === 'label') {
    if (!model.points[r.name]) return { error: `Нет точки ${prettyName(r.name)}` };
    return { scene: setLabelAngle(scene, r.name, r.angle) };
  }
  if (r.action === 'style') {
    const segs = r.segments || [];
    const bad = missing([...(r.names || []), ...segs.flat()]);
    if (bad.length) return { error: `Нет точки ${bad.map(prettyName).join(', ')}` };
    const turnsOn = !!r.patch.color || !!r.patch.dash || !!r.patch.weight;
    if (turnsOn) {
      for (const [a, b] of segs) {
        const err = segStyleError(model, a, b);
        if (err) return { error: err };
      }
    }
    let next = scene;
    if (r.names?.length && 'color' in r.patch) next = setPointColors(next, r.names, r.patch.color);
    if (segs.length) next = setSegStyles(next, segs.map(([a, b]) => segKey(a, b)), r.patch);
    for (const cref of r.circles || []) {
      const key = circleRefKey(cref);
      const ids = model.circles.filter((c) => c.key === key).map((c) => c.id);
      if (!ids.length) return { error: `Не нарисована: ${circleRefPretty(cref)}` };
      next = setOpStyle(next, ids, r.patch);
    }
    return { scene: next };
  }
  return { error: 'Неизвестная команда' };
}
