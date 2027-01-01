// Готовые фигуры: с них обычно начинается чертёж. Фигура — не особая
// сущность, а просто набор шагов журнала (свободные точки + многоугольник),
// поэтому вершины потом двигаются как любые точки.
//
// Буквы — как в школьных учебниках: у треугольника A слева внизу, B наверху,
// C справа; у четырёхугольника ABCD — A слева внизу, дальше по часовой
// стрелке (AD — нижнее основание, BC — верхнее).

import { newOpId } from './scene';

const r4 = (x) => Math.round(x * 10000) / 10000;
const RAD = Math.PI / 180;

/** Виды фигур: подпись, число вершин, параметры с умолчаниями (для окна «Новый чертёж»). */
export const FIGURE_KINDS = {
  empty: { label: 'Пустой лист', n: 0, params: [] },
  triangle: { label: 'Треугольник', n: 3, params: [] },
  quad: { label: 'Четырёхугольник', n: 4, params: [] },
  triangleSss: {
    label: 'Треугольник по трём сторонам', n: 3,
    params: [{ key: 'a', label: 'AB', def: 5 }, { key: 'b', label: 'BC', def: 6 }, { key: 'c', label: 'AC', def: 7 }],
  },
  triangleSas: {
    label: 'Две стороны и угол между ними', n: 3,
    params: [{ key: 'a', label: 'AB', def: 5 }, { key: 'b', label: 'AC', def: 7 }, { key: 'angle', label: 'Угол A, °', def: 50 }],
  },
  triangleAsa: {
    label: 'Сторона и два угла', n: 3,
    params: [{ key: 'a', label: 'AC', def: 7 }, { key: 'angle', label: 'Угол A, °', def: 50 }, { key: 'angle2', label: 'Угол C, °', def: 60 }],
  },
  rightTriangle: {
    label: 'Прямоугольный треугольник', n: 3,
    params: [{ key: 'a', label: 'Катет AC', def: 3 }, { key: 'b', label: 'Катет BC', def: 4 }],
  },
  isoTriangle: {
    label: 'Равнобедренный треугольник', n: 3,
    params: [{ key: 'a', label: 'Основание AC', def: 6 }, { key: 'h', label: 'Высота', def: 5 }],
  },
  equilateral: { label: 'Равносторонний треугольник', n: 3, params: [{ key: 'a', label: 'Сторона', def: 6 }] },
  square: { label: 'Квадрат', n: 4, params: [{ key: 'a', label: 'Сторона', def: 5 }] },
  rectangle: {
    label: 'Прямоугольник', n: 4,
    params: [{ key: 'a', label: 'AD', def: 7 }, { key: 'b', label: 'AB', def: 4 }],
  },
  parallelogram: {
    label: 'Параллелограмм', n: 4,
    params: [{ key: 'a', label: 'AD', def: 7 }, { key: 'b', label: 'AB', def: 4 }, { key: 'angle', label: 'Угол A, °', def: 60 }],
  },
  rhombus: {
    label: 'Ромб', n: 4,
    params: [{ key: 'a', label: 'Сторона', def: 5 }, { key: 'angle', label: 'Угол A, °', def: 60 }],
  },
  rhombusDiag: {
    label: 'Ромб по диагоналям', n: 4,
    params: [{ key: 'a', label: 'AC', def: 8 }, { key: 'b', label: 'BD', def: 6 }],
  },
  trapezoidSides: {
    label: 'Трапеция по четырём сторонам', n: 4,
    params: [{ key: 'a', label: 'Основание AD', def: 9 }, { key: 'b', label: 'Основание BC', def: 4 }, { key: 'c', label: 'AB', def: 4 }, { key: 'd', label: 'CD', def: 5 }],
  },
  trapezoid: {
    label: 'Трапеция', n: 4,
    params: [{ key: 'a', label: 'Основание AD', def: 8 }, { key: 'b', label: 'Основание BC', def: 4 }, { key: 'h', label: 'Высота', def: 4 }],
  },
  isoTrapezoid: {
    label: 'Равнобедренная трапеция', n: 4,
    params: [{ key: 'a', label: 'Основание AD', def: 8 }, { key: 'b', label: 'Основание BC', def: 4 }, { key: 'h', label: 'Высота', def: 4 }],
  },
  rightTrapezoid: {
    label: 'Прямоугольная трапеция', n: 4,
    params: [{ key: 'a', label: 'Основание AD', def: 8 }, { key: 'b', label: 'Основание BC', def: 4 }, { key: 'h', label: 'Высота', def: 4 }],
  },
  regular: {
    label: 'Правильный многоугольник', n: null,
    params: [{ key: 'n', label: 'Сторон', def: 6, int: true, min: 3, max: 12 }, { key: 'a', label: 'Сторона', def: 3 }],
  },
  circle: { label: 'Окружность', n: 1, params: [{ key: 'r', label: 'Радиус', def: 3 }] },
};

/** Параметры вида с умолчаниями (лишнее отбрасывается, мусор заменяется). */
export function normalizeFigureSpec(spec) {
  const kind = FIGURE_KINDS[spec?.kind] ? spec.kind : 'triangle';
  const out = { kind };
  for (const p of FIGURE_KINDS[kind].params) {
    let v = Number(spec?.[p.key]);
    if (!Number.isFinite(v) || v <= 0) v = p.def;
    if (p.int) v = Math.min(p.max, Math.max(p.min, Math.round(v)));
    out[p.key] = v;
  }
  return out;
}

/** Сколько вершин у фигуры. */
export function figureVertexCount(specIn) {
  const s = normalizeFigureSpec(specIn);
  if (s.kind === 'regular') return s.n;
  return FIGURE_KINDS[s.kind].n;
}

/** Параметр-угол (в градусах): при растяжении фигуры не меняется. */
export const isAngleParam = (key) => /^angle/.test(key);

export const TRAPEZOID_IMPOSSIBLE = 'Такой трапеции нет: боковые стороны и разность оснований должны составлять треугольник';
export const FIGURE_IMPOSSIBLE = 'Такого треугольника нет: сторона не меньше суммы двух других или углы дают 180° и больше';

/**
 * Треугольник по трём данным с буквами: { AB: 5, BC: 6, B: 40 } → параметры
 * готовой фигуры. Ключ стороны — буквы по алфавиту мест (0–1–2).
 * @param names — буквы вершин; @returns spec или { error }
 */
export function solveTriangle(names, given) {
  const side = (i, j) => given[`${i}${j}`] ?? given[`${j}${i}`];
  const S = [side(1, 2), side(0, 2), side(0, 1)]; // сторона напротив вершины i
  const G = [given[0], given[1], given[2]];
  const sides = S.filter((v) => v != null).length;
  const angles = G.filter((v) => v != null).length;
  if (sides + angles !== 3 || !sides) {
    return { error: `Треугольник — по трём данным, хотя бы одно из них сторона: «треугольник ABC AB=5 AC=7 A=60»` };
  }
  if (sides === 3) return { kind: 'triangleSss', a: S[2], b: S[0], c: S[1] };
  if (sides === 2) {
    const v = G.findIndex((x) => x != null);
    if (G[v] >= 180) return { error: FIGURE_IMPOSSIBLE };
    if (S[v] != null) {
      // Угол против стороны: треугольник один, если эта сторона не меньше другой.
      const j = [0, 1, 2].find((i) => i !== v && S[i] != null);
      const k = 3 - v - j;
      const sin = (S[j] * Math.sin(G[v] * RAD)) / S[v];
      if (sin > 1 + 1e-9) return { error: FIGURE_IMPOSSIBLE };
      if (S[v] < S[j] - 1e-9 && sin < 1 - 1e-9) {
        return { error: `Угол ${names[v]} лежит не между данными сторонами — треугольник не один. Дайте угол между ними` };
      }
      const J = Math.asin(Math.min(1, sin)) / RAD;
      const K = 180 - G[v] - J;
      if (!(K > 0.1)) return { error: FIGURE_IMPOSSIBLE };
      S[k] = (S[v] * Math.sin(K * RAD)) / Math.sin(G[v] * RAD);
      return { kind: 'triangleSss', a: S[2], b: S[0], c: S[1] };
    }
    if (v === 0) return { kind: 'triangleSas', a: S[2], b: S[1], angle: G[0] };
    const [p, q] = [0, 1, 2].filter((i) => i !== v);
    S[v] = Math.sqrt(S[p] ** 2 + S[q] ** 2 - 2 * S[p] * S[q] * Math.cos(G[v] * RAD));
    return { kind: 'triangleSss', a: S[2], b: S[0], c: S[1] };
  }
  const third = G.findIndex((x) => x == null);
  G[third] = 180 - G.reduce((sum, x) => sum + (x ?? 0), 0);
  if (!(G[third] > 0.1)) return { error: FIGURE_IMPOSSIBLE };
  const known = S.findIndex((x) => x != null);
  const k = S[known] / Math.sin(G[known] * RAD);
  return { kind: 'triangleAsa', a: known === 1 ? S[1] : k * Math.sin(G[1] * RAD), angle: G[0], angle2: G[2] };
}

/** Координаты вершин фигуры (левый нижний угол — в начале координат). */
export function figurePoints(specIn) {
  const s = normalizeFigureSpec(specIn);
  switch (s.kind) {
    case 'triangle': return [[0, 0], [2, 4], [6, 0]];
    case 'quad': return [[0, 0], [1, 3.5], [5, 4.5], [6.5, 0]];
    case 'triangleSss': {
      // AB = a, BC = b, AC = c; A(0;0), C(c;0), B — сверху.
      const { a, b, c } = s;
      if (a + b <= c || a + c <= b || b + c <= a) return null;
      const x = (a * a - b * b + c * c) / (2 * c);
      return [[0, 0], [x, Math.sqrt(Math.max(0, a * a - x * x))], [c, 0]];
    }
    case 'triangleSas':
      if (s.angle >= 180) return null;
      return [[0, 0], [s.a * Math.cos(s.angle * RAD), s.a * Math.sin(s.angle * RAD)], [s.b, 0]];
    case 'triangleAsa': {
      if (s.angle + s.angle2 >= 179.9) return null;
      const c = (s.a * Math.sin(s.angle2 * RAD)) / Math.sin((s.angle + s.angle2) * RAD);
      return [[0, 0], [c * Math.cos(s.angle * RAD), c * Math.sin(s.angle * RAD)], [s.a, 0]];
    }
    case 'rightTriangle': return [[0, s.a], [s.b, 0], [0, 0]]; // прямой угол C
    case 'isoTriangle': return [[0, 0], [s.a / 2, s.h], [s.a, 0]];
    case 'equilateral': return [[0, 0], [s.a / 2, (s.a * Math.sqrt(3)) / 2], [s.a, 0]];
    case 'square': return [[0, 0], [0, s.a], [s.a, s.a], [s.a, 0]];
    case 'rectangle': return [[0, 0], [0, s.b], [s.a, s.b], [s.a, 0]];
    case 'parallelogram': {
      const dx = s.b * Math.cos(s.angle * RAD);
      const dy = s.b * Math.sin(s.angle * RAD);
      return [[0, 0], [dx, dy], [dx + s.a, dy], [s.a, 0]];
    }
    case 'rhombus': {
      const dx = s.a * Math.cos(s.angle * RAD);
      const dy = s.a * Math.sin(s.angle * RAD);
      return [[0, 0], [dx, dy], [dx + s.a, dy], [s.a, 0]];
    }
    case 'rhombusDiag': return [[0, s.b / 2], [s.a / 2, s.b], [s.a, s.b / 2], [s.a / 2, 0]];
    case 'trapezoidSides': {
      // Треугольник со сторонами AB, CD и разностью оснований.
      const e = s.a - s.b;
      if (Math.abs(e) < 1e-9) return null;
      const x = (s.c * s.c - s.d * s.d + e * e) / (2 * e);
      const h2 = s.c * s.c - x * x;
      return h2 > 1e-9 ? [[0, 0], [x, Math.sqrt(h2)], [x + s.b, Math.sqrt(h2)], [s.a, 0]] : null;
    }
    case 'trapezoid': {
      const shift = (s.a - s.b) * 0.3;
      return [[0, 0], [shift, s.h], [shift + s.b, s.h], [s.a, 0]];
    }
    case 'isoTrapezoid': return [[0, 0], [(s.a - s.b) / 2, s.h], [(s.a + s.b) / 2, s.h], [s.a, 0]];
    case 'rightTrapezoid': return [[0, 0], [0, s.h], [s.b, s.h], [s.a, 0]];
    case 'regular': {
      // Нижняя сторона горизонтальна, A — слева внизу, дальше по часовой.
      const R = s.a / (2 * Math.sin(Math.PI / s.n));
      const start = -90 - 180 / s.n;
      const pts = Array.from({ length: s.n }, (_, k) => {
        const phi = (start - (k * 360) / s.n) * RAD;
        return [R * Math.cos(phi), R * Math.sin(phi)];
      });
      const minX = Math.min(...pts.map((p) => p[0]));
      const minY = Math.min(...pts.map((p) => p[1]));
      return pts.map(([x, y]) => [x - minX, y - minY]);
    }
    case 'circle': return [[0, 0]];
    default: return [];
  }
}

/**
 * Шаги журнала для фигуры.
 * @param names  — имена вершин (по числу вершин фигуры)
 * @param origin — куда поставить левый нижний угол
 * @returns {{ ops } | { error }}
 */
export function figureOps(specIn, names, origin = { x: 0, y: 0 }) {
  const s = normalizeFigureSpec(specIn);
  if (s.kind === 'empty') return { ops: [] };
  const pts = figurePoints(s);
  if (!pts) return { error: s.kind === 'trapezoidSides' ? TRAPEZOID_IMPOSSIBLE : FIGURE_IMPOSSIBLE };
  if (!Array.isArray(names) || names.length !== pts.length || new Set(names).size !== names.length) {
    return { error: `Нужно ${pts.length} разных имён вершин` };
  }
  const ops = pts.map(([x, y], i) => ({
    id: newOpId(), type: 'point', name: names[i], x: r4(x + origin.x), y: r4(y + origin.y),
  }));
  if (s.kind === 'circle') {
    ops.push({ id: newOpId(), type: 'circle', circle: { k: 'cr', o: names[0], r: s.r } });
    return { ops };
  }
  ops.push({ id: newOpId(), type: 'polygon', pts: [...names], ...(!['triangle', 'quad'].includes(s.kind) ? { figure: s } : {}) });
  if (s.kind === 'rightTriangle') {
    ops.push({ id: newOpId(), type: 'angle', pts: [names[0], names[2], names[1]], right: true });
  }
  return { ops };
}
