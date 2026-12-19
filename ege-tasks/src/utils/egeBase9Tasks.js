// ЕГЭ база №9 «Задачи на квадратной решётке»: площадь фигуры с вершинами
// в узлах клетчатой бумаги и площадь участка на плане местности.
// Фигура задаётся вершинами в узлах сетки, чертёж — блоком ```planim с `сетка`
// (буквы вершин скрыты: на экзамене их нет). Площадь — по формуле шнурка,
// точно (целое или половинка). Сторож — __tests__/egeBase9Tasks.test.jsx:
// разбирает НАПЕЧАТАННЫЙ блок и считает площадь по формуле Пика.
import { rand, randInt } from './linearExpr';
import { generateTextTaskVariants, generateUniqueTextTask } from './textTaskGeneration';

const TRIANGLE = 'Треугольник';
const TRAPEZOID = 'Трапеция';
const RHOMBUS = 'Ромб';
const QUAD = 'Произвольный четырехугольник';
const PLAN = 'План местности';

/** Окно чертежа в клетках: фигура должна в него уложиться. */
const MAX_X = 10, MAX_Y = 8;
const LETTERS = 'ABCDEFGH';

const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
/** Удвоенная ориентированная площадь (формула шнурка). */
function area2(poly) {
  let s = 0;
  poly.forEach((p, i) => { const q = poly[(i + 1) % poly.length]; s += p[0] * q[1] - q[0] * p[1]; });
  return s;
}
/** Простой многоугольник без самопересечений и без трёх вершин на одной прямой подряд. */
function isSimple(poly) {
  const n = poly.length;
  for (let i = 0; i < n; i++) {
    if (cross(poly[i], poly[(i + 1) % n], poly[(i + 2) % n]) === 0) return false;
  }
  const seg = (a, b, c, d) => {
    const d1 = cross(a, b, c), d2 = cross(a, b, d), d3 = cross(c, d, a), d4 = cross(c, d, b);
    return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
  };
  for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) {
    if (i === 0 && j === n - 1) continue;
    if (seg(poly[i], poly[(i + 1) % n], poly[j], poly[(j + 1) % n])) return false;
  }
  return true;
}
const isConvex = poly => {
  const signs = poly.map((p, i) => Math.sign(cross(p, poly[(i + 1) % poly.length], poly[(i + 2) % poly.length])));
  return signs.every(s => s === signs[0] && s !== 0);
};

/** Случайный поворот на 90°·k и отражение — чертёж не всегда «основанием вниз». */
function shuffleOrientation(poly) {
  const k = randInt(0, 3), flip = Math.random() < 0.5;
  return poly.map(([x, y]) => {
    let p = flip ? [-x, y] : [x, y];
    for (let i = 0; i < k; i++) p = [-p[1], p[0]];
    return p;
  });
}
/** Сдвиг в окно [0..MAX]: null — фигура не помещается. */
function fitWindow(poly) {
  const xs = poly.map(p => p[0]), ys = poly.map(p => p[1]);
  const w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
  if (w > MAX_X || h > MAX_Y) return null;
  const dx = randInt(0, MAX_X - w) - Math.min(...xs), dy = randInt(0, MAX_Y - h) - Math.min(...ys);
  return poly.map(([x, y]) => [x + dx, y + dy]);
}

/** Блок ```planim: вершины, контур, заливка, буквы скрыты, клетчатый фон. */
export function gridFigureBlock(poly) {
  const names = LETTERS.slice(0, poly.length);
  return [
    '```planim',
    ...poly.map(([x, y], i) => `${names[i]} = (${x}; ${y})`),
    `многоугольник ${names}`,
    `заливка ${names}`,
    `скрыть ${names}`,
    'сетка',
    '```',
  ].join('\n');
}

const decimal = v => String(v).replace('.', ',');
function figureTask(type, poly, statement, scale = 1) {
  const placed = fitWindow(poly);
  if (!placed || !isSimple(placed)) return null;
  const area = Math.abs(area2(placed)) / 2 * scale * scale;
  if (area < 1) return null;
  return {
    statement_md: `${statement}\n\n${gridFigureBlock(placed)}`,
    answer: decimal(area),
    modelKey: JSON.stringify([type, placed]),
  };
}

const PAPER = 'изображённого на клетчатой бумаге с размером клетки 1 см × 1 см (см. рис.). Ответ дайте в квадратных сантиметрах.';
const figure = (what, fem = false) => `Найдите площадь ${what}, ${fem ? PAPER.replace('изображённого', 'изображённой') : PAPER}`;

// ── Треугольник ──
function triRight() {
  const a = randInt(2, 8), b = randInt(2, 7);
  return figureTask('triRight', shuffleOrientation([[0, 0], [a, 0], [0, b]]), figure('треугольника'));
}
function triBase() {
  const base = randInt(2, 8), h = randInt(2, 7), apex = randInt(-2, base + 2);
  if (apex === 0 || apex === base) return null; // это прямоугольный — отдельный тип
  return figureTask('triBase', shuffleOrientation([[0, 0], [base, 0], [apex, h]]), figure('треугольника'));
}
function triGeneral() {
  const pts = [[randInt(0, 9), randInt(0, 7)], [randInt(0, 9), randInt(0, 7)], [randInt(0, 9), randInt(0, 7)]];
  // ни одна сторона не лежит на линии сетки — площадь только «достраиванием»
  for (let i = 0; i < 3; i++) {
    const [p, q] = [pts[i], pts[(i + 1) % 3]];
    if (p[0] === q[0] || p[1] === q[1]) return null;
  }
  if (Math.abs(area2(pts)) < 6) return null;
  return figureTask('triGeneral', pts, figure('треугольника'));
}

// ── Трапеция ──
function trapHorizontal() {
  const b1 = randInt(3, 9), b2 = randInt(1, 8), h = randInt(2, 6), shift = randInt(-2, b1 - b2 + 2);
  if (b1 === b2) return null;
  return figureTask('trapHorizontal', shuffleOrientation([[0, 0], [b1, 0], [shift + b2, h], [shift, h]]), figure('трапеции', true));
}
function trapSlanted() {
  const u = rand([[1, 1], [1, -1], [2, 1], [1, 2], [2, -1], [1, -2]]);
  const k1 = randInt(1, 4), k2 = randInt(1, 4), w = [randInt(-3, 3), randInt(1, 4)];
  if (k1 === k2 || cross([0, 0], u, w) === 0) return null;
  const p0 = [0, 0], p1 = [k1 * u[0], k1 * u[1]], p3 = w, p2 = [w[0] + k2 * u[0], w[1] + k2 * u[1]];
  const poly = [p0, p1, p2, p3];
  if (!isConvex(poly)) return null;
  return figureTask('trapSlanted', poly, figure('трапеции', true));
}

// ── Ромб ──
function rhombusAxis() {
  const a = randInt(1, 5), b = randInt(1, 4);
  if (a === b) return null; // квадрат
  return figureTask('rhombusAxis', [[0, b], [a, 0], [2 * a, b], [a, 2 * b]], figure('ромба'));
}
function rhombusSlanted() {
  const p = randInt(1, 4), q = randInt(1, 4);
  if (p === q) return null;
  const u = [p, q], v = [q, p];
  return figureTask('rhombusSlanted', shuffleOrientation([[0, 0], u, [p + q, p + q], v]), figure('ромба'));
}

// ── Произвольный четырёхугольник ──
function parallelogram() {
  const u = [randInt(2, 6), randInt(-2, 2)], v = [randInt(-3, 3), randInt(2, 5)];
  if (cross([0, 0], u, v) === 0) return null;
  if (u[0] * v[0] + u[1] * v[1] === 0) return null; // прямоугольник (и квадрат) в любом наклоне
  return figureTask('parallelogram', shuffleOrientation([[0, 0], u, [u[0] + v[0], u[1] + v[1]], v]), figure('параллелограмма'));
}
function quadGeneral() {
  const pts = Array.from({ length: 4 }, () => [randInt(0, 9), randInt(0, 7)]);
  const c = [pts.reduce((s, p) => s + p[0], 0) / 4, pts.reduce((s, p) => s + p[1], 0) / 4];
  pts.sort((p, q) => Math.atan2(p[1] - c[1], p[0] - c[0]) - Math.atan2(q[1] - c[1], q[0] - c[0]));
  if (!isConvex(pts) || Math.abs(area2(pts)) < 10) return null;
  // не трапеция и не параллелограмм: противоположные стороны не параллельны
  const side = i => [pts[(i + 1) % 4][0] - pts[i][0], pts[(i + 1) % 4][1] - pts[i][1]];
  if (cross([0, 0], side(0), side(2)) === 0 || cross([0, 0], side(1), side(3)) === 0) return null;
  return figureTask('quadGeneral', pts, figure('четырёхугольника'));
}
function quadConcave() {
  // «стрелка»: вершина D внутри треугольника ABC
  const a = [0, 0], b = [randInt(3, 7), randInt(0, 2)], c = [randInt(0, 4), randInt(3, 6)];
  const d = [randInt(1, 4), randInt(1, 3)];
  const inside = [cross(a, b, d), cross(b, c, d), cross(c, a, d)];
  // D заметно внутри: каждый из трёх «подтреугольников» — не меньше 2 клеток (cross ≥ 4)
  if (!(inside.every(s => s >= 4) || inside.every(s => s <= -4))) return null;
  return figureTask('quadConcave', shuffleOrientation([a, b, c, d]), figure('четырёхугольника'));
}

// ── План местности ──
const planText = cell => `План местности разбит на клетки. Каждая клетка обозначает квадрат ${cell} м × ${cell} м. Найдите площадь участка, изображённого на плане. Ответ дайте в квадратных метрах.`;

function planOrthogonal() {
  const W = randInt(4, 9), H = randInt(3, 7), a = randInt(1, W - 2), b = randInt(1, H - 1);
  const cell = rand([1, 1, 1, 10]);
  const shape = rand(['L', 'U']);
  let poly;
  if (shape === 'L') {
    poly = [[0, 0], [W, 0], [W, H - b], [W - a, H - b], [W - a, H], [0, H]];
  } else {
    const x1 = randInt(1, W - a - 1), x2 = x1 + a;
    if (x2 >= W) return null;
    poly = [[0, 0], [W, 0], [W, H], [x2, H], [x2, H - b], [x1, H - b], [x1, H], [0, H]];
  }
  return figureTask('planOrthogonal', shuffleOrientation(poly), planText(cell), cell);
}
function planLattice() {
  const pts = Array.from({ length: 7 }, () => [randInt(0, 9), randInt(0, 7)]);
  // выпуклая оболочка (Эндрю)
  const sorted = [...new Map(pts.map(p => [p.join(), p])).values()].sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const half = list => list.reduce((h, p) => {
    while (h.length >= 2 && cross(h[h.length - 2], h[h.length - 1], p) <= 0) h.pop();
    h.push(p); return h;
  }, []);
  const lower = half(sorted), upper = half([...sorted].reverse());
  const hull = [...lower.slice(0, -1), ...upper.slice(0, -1)];
  if (hull.length < 5 || hull.length > 6 || Math.abs(area2(hull)) < 30) return null;
  const cell = rand([1, 1, 10]);
  return figureTask('planLattice', hull, planText(cell), cell);
}

const MAKERS = {
  triRight, triBase, triGeneral, trapHorizontal, trapSlanted, rhombusAxis, rhombusSlanted,
  parallelogram, quadGeneral, quadConcave, planOrthogonal, planLattice,
};
const TYPES = {
  triRight: ['Прямоугольный треугольник', TRIANGLE],
  triBase: ['Треугольник со стороной по линии сетки', TRIANGLE],
  triGeneral: ['Треугольник «в наклон» (достраивание)', TRIANGLE],
  trapHorizontal: ['Трапеция с основаниями по линиям сетки', TRAPEZOID],
  trapSlanted: ['Трапеция с наклонными основаниями', TRAPEZOID],
  rhombusAxis: ['Ромб с диагоналями по линиям сетки', RHOMBUS],
  rhombusSlanted: ['Ромб «в наклон»', RHOMBUS],
  parallelogram: ['Параллелограмм', QUAD],
  quadGeneral: ['Произвольный выпуклый четырёхугольник', QUAD],
  quadConcave: ['Невыпуклый четырёхугольник', QUAD],
  planOrthogonal: ['Участок из прямоугольников', PLAN],
  planLattice: ['Участок-многоугольник', PLAN],
};

export const EGE_BASE_9_TYPES = Object.fromEntries(
  Object.entries(TYPES).map(([type, [label, subtopic]]) => [type, { label, subtopic }]),
);
export const GRID_AREA_LABELS = Object.fromEntries(Object.entries(TYPES).map(([type, [label]]) => [type, label]));
export const GRID_AREA_GROUPS = [
  ['Треугольник', TRIANGLE], ['Трапеция', TRAPEZOID], ['Ромб', RHOMBUS],
  ['Четырёхугольник', QUAD], ['План местности', PLAN],
].map(([label, subtopic]) => ({ label, keys: Object.keys(TYPES).filter(type => TYPES[type][1] === subtopic) }));

/** Одно задание типа или null (числа не подошли). */
export function makeGridAreaTask(type) {
  for (let attempt = 0; attempt < 2000; attempt++) {
    const t = MAKERS[type]();
    if (t) return t;
  }
  return null;
}

export function generateEgeBase9Task(type, usedModels, usedStatements) {
  return generateUniqueTextTask(() => makeGridAreaTask(type), TYPES[type][0], usedModels, usedStatements);
}

export function generateGridAreaVariants(settings) {
  return generateTextTaskVariants(settings, EGE_BASE_9_TYPES, generateEgeBase9Task);
}

