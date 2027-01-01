import { curvePoints, curvePath } from './curves';
// Модель сцены + вид → примитивы для SVG. Чистая функция: её рисует
// React-холст редактора, из неё же собирается SVG-строка для задач, теории и
// печати, по ней же ищется объект под курсором.
//
// Вид — { cx, cy, scale }: точка мира в центре кадра и пикселей на единицу.
// Пометки (дуги углов, штрихи равных отрезков, подписи) имеют постоянный
// экранный размер, поэтому считаются здесь, а не в модели.

import { add, sub, mul, len, lerp, dist } from './vec2';
import { POINT_COLORS, pointColorHex, colorKeyFromWord, splitLabel } from '../stereo/render';
import { measureDrawingLabel, drawingLabelSvg } from '../drawingLabel';

export { POINT_COLORS, pointColorHex, colorKeyFromWord, splitLabel };

export const PLANIM_COLORS = {
  ink: '#1f2937',
  aux: '#475569',
  fill: '#3b82f6',
  point: '#111827',
  label: '#111827',
  active: '#dc2626',
  grid: '#e5e7eb',
  gridAxis: '#cbd5e1',
};

// Шрифты подписей — те же, что у формул KaTeX в условии: буква A на чертеже
// выглядит как $A$ в тексте. Times — запасной (SVG картинкой <img> шрифтов
// страницы не видит).
export const LABEL_FONT = "KaTeX_Math, 'Times New Roman', Times, serif";
export const MARK_FONT = "KaTeX_Main, 'Times New Roman', Times, serif";

/** Буква точки — 17 единиц кадра (её высоту на бумаге задаёт масштаб кадра). */
export const LABEL_SIZE = 17;

const WIDTH = { side: 1.8, segment: 1.7, vector: 1.7, line: 1.4, ray: 1.4, ext: 1.0, circle: 1.6, axis: 1.1 };

/** Наконечник стрелки в точке tip, направленный по (dx, dy) — экранные пиксели. */
function arrowHead(tip, dx, dy, size = 10) {
  const L = Math.hypot(dx, dy) || 1;
  const ux = dx / L; const uy = dy / L;
  const w = size * 0.38;
  const bx = tip.x - ux * size; const by = tip.y - uy * size;
  return [tip, { x: bx - uy * w, y: by + ux * w }, { x: bx + uy * w, y: by - ux * w }];
}
const ptsAttr = (pts) => pts.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' ');
const PAINTED = 1.35;
/** Толщина линии: «толстая AB», «тонкая AB». */
const WEIGHT = { bold: 1.8, thin: 0.6 };
const widthOf = (base, { color, weight }) => base * (weight ? WEIGHT[weight] || 1 : color ? PAINTED : 1);
const TRACE_COLOR = '#7c3aed';

/** Штриховка области (контуры rings, чёт-нечет) наклонными линиями — отрезками. */
export function hatchLines(rings, gap = 7) {
  const edges = rings.flatMap((r) => r.map((p, i) => [p, r[(i + 1) % r.length]]));
  const cs = edges.map(([p]) => p.x + p.y);
  const from = Math.min(...cs); const to = Math.max(...cs);
  const out = [];
  const step = gap * Math.SQRT2;
  // Общий узор для всех областей: линии x + y = k · step.
  for (let c = Math.ceil(from / step + 1e-6) * step, n = 0; c < to && n < 2000; c += step, n++) {
    const hits = [];
    for (const [a, b] of edges) {
      const va = a.x + a.y - c; const vb = b.x + b.y - c;
      if ((va > 0) === (vb > 0)) continue;
      const t = va / (va - vb);
      hits.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    }
    hits.sort((p, q) => p.x - q.x);
    for (let i = 0; i + 1 < hits.length; i += 2) {
      if (hits[i + 1].x - hits[i].x > 0.7) out.push({ x1: hits[i].x, y1: hits[i].y, x2: hits[i + 1].x, y2: hits[i + 1].y });
    }
  }
  return out;
}
const ringPath = (pts) => `M${pts.map((p) => `${p.x.toFixed(2)} ${p.y.toFixed(2)}`).join('L')}Z`;
export const DASH = '6 4';

const GREEK = {
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', phi: 'φ', varphi: 'φ', psi: 'ψ', omega: 'ω',
  theta: 'θ', lambda: 'λ', mu: 'μ', pi: 'π',
  альфа: 'α', бета: 'β', гамма: 'γ', дельта: 'δ', фи: 'φ', пси: 'ψ', омега: 'ω', тета: 'θ',
};

/** Подпись пометки: «sqrt(3)» → «√3», «\alpha» / «альфа» → «α», «^\circ» → «°». */
export function formatMarkText(text) {
  return String(text ?? '')
    .replace(/\$/g, '')
    .replace(/\\sqrt\{([^}]*)\}/g, '√$1')
    .replace(/sqrt\(([^)]*)\)/gi, '√$1')
    .replace(/\^\s*\{?\\circ\}?|\\circ|\\degree/g, '°')
    .replace(/\\?([A-Za-zА-Яа-яё]+)/g, (w, name) => GREEK[name.toLowerCase()] || (w.startsWith('\\') ? name : w))
    .replace(/\s+/g, ' ')
    .trim();
}

/** Курсивом — если в подписи есть буквы (x, a, α); число и градусы — прямым. */
const isItalic = (text) => /[A-Za-zα-ω]/.test(text);

/** Вид, в который чертёж вписан целиком. */
export function fitView(model, viewport, { padding = 40, maxScale = 120, minScale = 2 } = {}) {
  const { width, height } = viewport;
  const b = model?.bbox;
  if (!b) return { cx: 3, cy: 2, scale: 50 };
  const bw = Math.max(b.x1 - b.x0, 1e-9);
  const bh = Math.max(b.y1 - b.y0, 1e-9);
  const availW = Math.max(40, width - 2 * padding);
  const availH = Math.max(40, height - 2 * padding);
  let scale = Math.min(availW / bw, availH / bh);
  if (!Number.isFinite(scale) || bw < 1e-6 && bh < 1e-6) scale = 50;
  scale = Math.min(maxScale, Math.max(minScale, scale));
  return { cx: (b.x0 + b.x1) / 2, cy: (b.y0 + b.y1) / 2, scale };
}

export const SCALE_MIN = 2;
export const SCALE_MAX = 400;

export function clampView(view) {
  const scale = Math.min(SCALE_MAX, Math.max(SCALE_MIN, Number(view?.scale) || 50));
  return { cx: Number(view?.cx) || 0, cy: Number(view?.cy) || 0, scale };
}

/**
 * Шаг сетки редактора — единичная клетка, пока она различима (дальше 2, 5, 10…).
 * Свободные точки прилипают к половине шага: к узлам и серединам клеток.
 */
export function gridStep(scale) {
  for (const s of [1, 2, 5, 10, 20, 50, 100, 200, 500]) if (s * scale >= 18) return s;
  return 1000;
}

/** Шаг линий сетки на экране: при крупном масштабе видны и половинки клеток. */
export function gridLineStep(scale) {
  const s = gridStep(scale);
  return s * scale >= 64 ? s / 2 : s;
}

function segDist(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const L = dx * dx + dy * dy;
  let t = L > 0 ? ((px - x1) * dx + (py - y1) * dy) / L : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + dx * t), py - (y1 + dy * t));
}

const TEX_DIGITS = (t) => t.replace(/√(\d+)/g, '\\sqrt{$1}');
/** Буква с координатами — формулой: «A_{1}(2; 3)». */
function labelTex(name, coords) {
  const { base, sub: s } = splitLabel(name);
  const primes = (base.match(/′/g) || []).length;
  return `${base.replace(/′/g, '')}${s ? `_{${s}}` : ''}${"'".repeat(primes)}${TEX_DIGITS(coords)}`;
}

function labelBox(name) {
  const { base, sub: s } = splitLabel(name);
  const primes = (base.match(/′/g) || []).length;
  return { w: 10 * (base.length - primes) + 4 * primes + 7 * s.length + 2, h: 16 };
}

const DIRS = Array.from({ length: 8 }, (_, k) => {
  const a = (k * Math.PI) / 4;
  return { x: Math.cos(a), y: -Math.sin(a) };
});

/**
 * Буквы точек: 8 позиций вокруг точки, выбирается наименее занятая; учитель
 * может задать угол сам (labelAngle).
 */
function placeLabels(dots, obstacles, center, extraBoxes) {
  const placed = [...extraBoxes];
  const out = [];
  for (const d of dots) {
    if (d.labelHidden) continue;
    const tex = d.coords ? labelTex(d.name, d.coords) : null;
    const tm = tex && measureDrawingLabel(tex, 15);
    const box = tex ? { w: tm.width + 2, h: Math.max(16, tm.ascent + tm.descent) } : labelBox(d.name);
    const lb = splitLabel(d.name);
    const push = (cx, cy, dir) => {
      placed.push({ x: cx, y: cy, w: box.w, h: box.h });
      out.push({
        name: d.name, x: cx, y: cy, base: lb.base, sub: lb.sub, step: d.step,
        color: d.color || null, ghost: !!d.ghost, w: box.w, h: box.h, px: d.x, py: d.y, manual: dir == null,
        ...(tex ? { tex, by: cy + (tm.ascent - tm.descent) / 2 } : {}),
      });
    };
    if (Number.isFinite(d.labelAngle)) {
      const a = (d.labelAngle * Math.PI) / 180;
      const dir = { x: Math.cos(a), y: -Math.sin(a) };
      const r = 9 + Math.abs(dir.x) * box.w / 2 + Math.abs(dir.y) * box.h / 2;
      push(d.x + dir.x * r, d.y + dir.y * r, null);
      continue;
    }
    const away = { x: d.x - center.x, y: d.y - center.y };
    const al = Math.hypot(away.x, away.y) || 1;
    let best = null;
    for (const dir of DIRS) {
      const r = 9 + Math.abs(dir.x) * box.w / 2 + Math.abs(dir.y) * box.h / 2;
      const cx = d.x + dir.x * r;
      const cy = d.y + dir.y * r;
      let score = -2.5 * ((dir.x * away.x + dir.y * away.y) / al);
      for (const p of placed) {
        const ox = Math.max(0, Math.min(cx + box.w / 2, p.x + p.w / 2) - Math.max(cx - box.w / 2, p.x - p.w / 2));
        const oy = Math.max(0, Math.min(cy + box.h / 2, p.y + p.h / 2) - Math.max(cy - box.h / 2, p.y - p.h / 2));
        if (ox > 0 && oy > 0) score += 20 + (ox * oy) / 10;
      }
      const lim = Math.min(box.w, box.h) / 2 + 3;
      for (const s of obstacles) {
        const dd = segDist(cx, cy, s.x1, s.y1, s.x2, s.y2);
        if (dd < lim) score += 6 * (1 + (lim - dd) / lim);
      }
      for (const o of dots) {
        if (o === d) continue;
        if (Math.abs(o.x - cx) < box.w / 2 + 3 && Math.abs(o.y - cy) < box.h / 2 + 3) score += 12;
      }
      if (!best || score < best.score) best = { score, cx, cy };
    }
    push(best.cx, best.cy, true);
  }
  return out;
}

/** Куски линии [0; 1] со стилем отрезков (цвет, пунктир, скрыт); позднее — главнее. */
export function stylePieces(ranges) {
  const cuts = [...new Set([0, 1, ...ranges.flatMap((r) => [r.t0, r.t1])])].sort((a, b) => a - b);
  const out = [];
  for (let i = 0; i + 1 < cuts.length; i++) {
    const t0 = cuts[i];
    const t1 = cuts[i + 1];
    if (t1 - t0 <= 1e-9) continue;
    const mid = (t0 + t1) / 2;
    let color = null;
    let dash = false;
    let hide = false;
    let weight = null;
    for (const r of ranges) {
      if (r.t0 <= mid && mid <= r.t1) {
        if (r.color) color = r.color;
        if (r.dash) dash = true;
        if (r.hide) hide = true;
        if (r.weight) weight = r.weight;
      }
    }
    const last = out[out.length - 1];
    if (last && last.color === color && last.dash === dash && !!last.hide === hide && (last.weight || null) === weight) last.t1 = t1;
    else out.push({ t0, t1, color, dash, ...(hide ? { hide } : {}), ...(weight ? { weight } : {}) });
  }
  return out;
}

const norm = (a) => {
  let x = a;
  while (x <= -Math.PI) x += 2 * Math.PI;
  while (x > Math.PI) x -= 2 * Math.PI;
  return x;
};

/**
 * @param model    — evaluateScene(...)
 * @param view     — { cx, cy, scale }
 * @param viewport — { width, height }
 * @param [opts]   — { grid: boolean } — клетчатый фон (единичные клетки);
 *                   markSize — кегль подписей пометок (по умолчанию 15);
 *                   showHidden — скрытое рисуется бледным (ghost) и ловится
 *                   кликом: так его видит редактор; без флага скрытого нет
 */
export function renderPlanim(model, view, viewport, opts = {}) {
  const { width, height } = viewport;
  const { cx, cy, scale } = view;
  const showHidden = !!opts.showHidden;
  // Скрытое: без showHidden его в кадре нет, с ним — бледное (ghost).
  const keep = (hidden) => !hidden || showHidden;
  const P = (v) => ({ x: width / 2 + (v.x - cx) * scale, y: height / 2 - (v.y - cy) * scale });
  const toWorld = (x, y) => ({ x: cx + (x - width / 2) / scale, y: cy - (y - height / 2) / scale });

  // Заливки.
  const polys = model.polys.filter((pg) => keep(pg.hidden)).map((pg) => {
    const pts = pg.pts.map(P);
    const rings = [pts, ...(pg.holes || []).map((h) => h.map(P))];
    return {
      id: pg.id, pts, step: pg.step, ghost: !!pg.hidden,
      points: pts.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' '),
      fill: pointColorHex(pg.color) || PLANIM_COLORS.fill,
      opacity: pg.hatch ? 0 : 0.22,
      ...(rings.length > 1 ? { rings, d: rings.map(ringPath).join('') } : {}),
      ...(pg.hatch ? { hatch: hatchLines(rings), hatchColor: pointColorHex(pg.color) || PLANIM_COLORS.aux } : {}),
    };
  });

  // Линии: каждая режется на куски по стилю отрезков.
  const strokes = [];
  const hitLines = [];
  const arrows = [];
  for (const o of model.lines) {
    if (!keep(o.hidden)) continue;
    const base = WIDTH[o.kind] || 1.5;
    const baseColor = o.kind === 'ext' ? PLANIM_COLORS.aux : PLANIM_COLORS.ink;
    const pieces = o.ranges?.length ? stylePieces(o.ranges) : [{ t0: 0, t1: 1, color: null, dash: false }];
    for (const pc of pieces) {
      const ghost = !!o.hidden || !!pc.hide;
      if (!keep(ghost)) continue;
      const a = P(lerp(o.a, o.b, pc.t0));
      const b = P(lerp(o.a, o.b, pc.t1));
      strokes.push({
        id: `${o.id}#${strokes.length}`, objId: o.id, kind: o.kind,
        x1: a.x, y1: a.y, x2: b.x, y2: b.y,
        color: pc.color ? pointColorHex(pc.color) || pc.color : baseColor,
        width: widthOf(base, pc), dash: pc.dash, painted: !!pc.color, step: o.step, ghost,
      });
    }
    const a = P(o.a);
    const b = P(o.b);
    if (o.kind === 'vector') {
      const last = strokes[strokes.length - 1];
      const head = arrowHead(b, b.x - a.x, b.y - a.y, Math.min(11, Math.max(5, dist(a, b) * 0.45)));
      arrows.push({
        id: `${o.id}:arrow`, objId: o.id, step: o.step, ghost: !!o.hidden || !!last?.ghost,
        pts: head, points: ptsAttr(head), color: last?.objId === o.id ? last.color : PLANIM_COLORS.ink,
      });
    }
    hitLines.push({ id: o.id, kind: o.kind, ref: o.ref, x1: a.x, y1: a.y, x2: b.x, y2: b.y, a: o.a, b: o.b, p: o.p, u: o.u });
  }

  // Окружности.
  const circles = model.circles.filter((c) => keep(c.hidden)).map((c) => {
    const s = P(c.c);
    return {
      id: c.id, ref: c.ref, cx: s.x, cy: s.y, r: c.r * scale, step: c.step, ghost: !!c.hidden,
      color: pointColorHex(c.color) || PLANIM_COLORS.ink,
      width: widthOf(WIDTH.circle, c), dash: c.dash, painted: !!c.color,
      c: c.c, rw: c.r,
    };
  });

  const curves = (model.curves || []).filter((c) => keep(c.hidden)).map((c) => {
    const pts = curvePoints(c, 144).map(P);
    const color = pointColorHex(c.color) || PLANIM_COLORS.ink;
    return {
      id: c.id, d: curvePath(c, P, scale), pts,
      step: c.step, ghost: !!c.hidden, region: c.region,
      fill: c.region !== 'arc', color, dash: c.dash,
      width: widthOf(1.5, { weight: c.weight }),
      ...(c.hatch && c.region !== 'arc' ? { noFill: true, hatch: hatchLines([pts]), hatchColor: color } : {}),
    };
  });

  // Следы точек.
  const traces = (model.loci || []).filter((o) => keep(o.hidden)).map((o) => {
    const paths = o.paths.map((path) => path.map(P));
    return {
      id: o.id, step: o.step, ghost: !!o.hidden, paths, dash: o.dash,
      color: pointColorHex(o.color) || TRACE_COLOR, width: 1.8,
      d: paths.map((path) => `M${path.map((p) => `${p.x.toFixed(2)} ${p.y.toFixed(2)}`).join('L')}`).join(''),
    };
  });

  // Препятствия для подписей: линии и окружности (ломаной из 24 звеньев).
  // Скрытое — не препятствие: буквы стоят так же, как на печати.
  const obstacles = strokes.filter((s) => !s.ghost).map((s) => ({ x1: s.x1, y1: s.y1, x2: s.x2, y2: s.y2 }));
  for (const c of curves) if (!c.ghost) {
    for (let i = 1; i < c.pts.length; i++) obstacles.push({ x1: c.pts[i-1].x, y1: c.pts[i-1].y, x2: c.pts[i].x, y2: c.pts[i].y });
  }
  for (const o of traces) if (!o.ghost) {
    for (const path of o.paths) for (let i = 4; i < path.length; i += 4) obstacles.push({ x1: path[i - 4].x, y1: path[i - 4].y, x2: path[i].x, y2: path[i].y });
  }
  for (const c of circles) {
    if (c.ghost) continue;
    for (let k = 0; k < 24; k++) {
      const a0 = (k * Math.PI) / 12;
      const a1 = ((k + 1) * Math.PI) / 12;
      obstacles.push({
        x1: c.cx + c.r * Math.cos(a0), y1: c.cy + c.r * Math.sin(a0),
        x2: c.cx + c.r * Math.cos(a1), y2: c.cy + c.r * Math.sin(a1),
      });
    }
  }

  const center = P(model.center);
  const texts = [];
  const reserved = [];
  // opId — шаг, чья это подпись (её двигают и правят мышью, pickMarkText).
  const markSize = opts.markSize || 15;
  // Подпись — формулой (LaTeX: дробь, корень, индексы; см. utils/drawingLabel).
  // (x, y): y — «строка» как у <text> обычной высоты, середина подписи — y − 5;
  // by — настоящая базовая линия формулы (у дроби она выше).
  const pushText = (id, x, y, raw, step, opId = id, ghost = false, size = markSize) => {
    const text = formatMarkText(raw);
    const m = measureDrawingLabel(raw, size);
    const w = Math.max(6, m.width);
    const h = Math.max(size + 2, m.ascent + m.descent + 2);
    const by = y - 5 + (m.ascent - m.descent) / 2;
    texts.push({ id, opId, x, y, by, raw: String(raw ?? ''), text, italic: isItalic(text), size, step, w, h, ghost });
    if (!ghost) reserved.push({ x, y, w, h });
  };

  // Пометки углов: дуги (или квадратик прямого угла) и подпись.
  const arcs = [];
  const arcsAtVertex = {};
  for (const an of model.angles) {
    if (!keep(an.hidden)) continue;
    const ghost = !!an.hidden;
    const V = P(an.V);
    const va = sub(P(an.A), V);
    const vb = sub(P(an.B), V);
    const la = len(va);
    const lb = len(vb);
    if (la < 1e-6 || lb < 1e-6) continue;
    const ta = Math.atan2(va.y, va.x);
    const delta = norm(Math.atan2(vb.y, vb.x) - ta);
    const short = Math.min(la, lb);
    const key = an.names[1];
    const nth = arcsAtVertex[key] || 0;
    arcsAtVertex[key] = nth + 1;
    const midA = ta + delta / 2;
    if (an.right) {
      const s = Math.max(6, Math.min(11, short * 0.3));
      const ua = { x: va.x / la, y: va.y / la };
      const ub = { x: vb.x / lb, y: vb.y / lb };
      const p1 = { x: V.x + ua.x * s, y: V.y + ua.y * s };
      const p2 = { x: p1.x + ub.x * s, y: p1.y + ub.y * s };
      const p3 = { x: V.x + ub.x * s, y: V.y + ub.y * s };
      arcs.push({
        id: an.id, step: an.step, right: true, ghost, pts: [p1, p2, p3],
        d: `M${p1.x.toFixed(2)} ${p1.y.toFixed(2)}L${p2.x.toFixed(2)} ${p2.y.toFixed(2)}L${p3.x.toFixed(2)} ${p3.y.toFixed(2)}`,
        box: { x0: Math.min(p1.x, p2.x, p3.x, V.x), y0: Math.min(p1.y, p2.y, p3.y, V.y), x1: Math.max(p1.x, p2.x, p3.x, V.x), y1: Math.max(p1.y, p2.y, p3.y, V.y) },
      });
      if (an.label) {
        const at = an.at ? P(add(an.V, an.at)) : { x: V.x + Math.cos(midA) * (s + 16), y: V.y + Math.sin(midA) * (s + 16) };
        pushText(`${an.id}:t`, at.x, at.y + 5, an.label, an.step, an.id, ghost);
      }
      continue;
    }
    // Узкому углу — дуга подальше, иначе она сливается с вершиной.
    const sharp = Math.abs(delta) < 0.6 ? 1.5 : 1;
    const r0 = Math.max(9, Math.min(20 * sharp, short * 0.42)) + nth * 5;
    const parts = [];
    const radii = [];
    let rMax = r0;
    for (let k = 0; k < an.arcs; k++) {
      const r = r0 + k * 3.6;
      rMax = r;
      radii.push(r);
      const x1 = V.x + r * Math.cos(ta);
      const y1 = V.y + r * Math.sin(ta);
      const x2 = V.x + r * Math.cos(ta + delta);
      const y2 = V.y + r * Math.sin(ta + delta);
      parts.push(`M${x1.toFixed(2)} ${y1.toFixed(2)}A${r.toFixed(2)} ${r.toFixed(2)} 0 0 ${delta > 0 ? 1 : 0} ${x2.toFixed(2)} ${y2.toFixed(2)}`);
    }
    arcs.push({
      id: an.id, step: an.step, right: false, ghost, d: parts.join(''),
      vx: V.x, vy: V.y, radii, a0: ta, da: delta,
      box: { x0: V.x - rMax, y0: V.y - rMax, x1: V.x + rMax, y1: V.y + rMax },
    });
    if (an.label) {
      const lm = measureDrawingLabel(an.label, markSize);
      const rl = Math.min(64, Math.max(rMax + 11, 9 / Math.max(0.12, Math.sin(Math.abs(delta) / 2))))
        + lm.width * 0.18 + Math.max(0, lm.ascent + lm.descent - 17) / 2;
      const at = an.at ? P(add(an.V, an.at)) : { x: V.x + Math.cos(midA) * rl, y: V.y + Math.sin(midA) * rl };
      pushText(`${an.id}:t`, at.x, at.y + 5, an.label, an.step, an.id, ghost);
    }
  }

  // Штрихи равных отрезков.
  const tickMarks = [];
  for (const t of model.ticks) {
    if (!keep(t.hidden)) continue;
    const a = P(t.a);
    const b = P(t.b);
    const L = dist(a, b);
    if (L < 1e-6) continue;
    const d = { x: (b.x - a.x) / L, y: (b.y - a.y) / L };
    const n = { x: -d.y, y: d.x };
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    if (t.arrow) {
      // Стрелки параллельных; рядом со штрихами равенства — чуть дальше по отрезку.
      const own = [...t.names].sort().join('-');
      const both = model.ticks.some((o) => !o.arrow && keep(o.hidden) && [...o.names].sort().join('-') === own);
      const shift = both ? Math.min(18, L * 0.2) : 0;
      for (let k = 0; k < t.n; k++) {
        const off = (k - (t.n - 1) / 2) * 6 + 3 + shift;
        const tip = { x: mid.x + d.x * off, y: mid.y + d.y * off };
        for (const side of [1, -1]) {
          tickMarks.push({
            id: `${t.id}:${k}:${side}`, opId: t.opId, step: t.step, ghost: !!t.hidden,
            x1: tip.x, y1: tip.y, x2: tip.x - d.x * 7 + n.x * 5 * side, y2: tip.y - d.y * 7 + n.y * 5 * side,
          });
        }
      }
      continue;
    }
    for (let k = 0; k < t.n; k++) {
      const off = (k - (t.n - 1) / 2) * 4;
      const c = { x: mid.x + d.x * off, y: mid.y + d.y * off };
      tickMarks.push({
        id: `${t.id}:${k}`, opId: t.opId, step: t.step, ghost: !!t.hidden,
        x1: c.x - n.x * 5, y1: c.y - n.y * 5, x2: c.x + n.x * 5, y2: c.y + n.y * 5,
      });
    }
  }

  // Размерная стрелка: линия параллельно отрезку, выносные линии и подпись.
  // Подпись тянут мышью — линия отходит следом за ней.
  const dimension = (ms, a, b, L, ghost) => {
    const n0 = { x: -(b.y - a.y) / L, y: (b.x - a.x) / L };
    const m = measureDrawingLabel(ms.text, markSize);
    const gap = (n) => 9 + Math.abs(n.x) * m.width * 0.5 + Math.abs(n.y) * Math.max(0, m.ascent + m.descent - 15) / 2;
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    let sign; let off; let at;
    if (ms.at) {
      at = P(add(mul(add(ms.a, ms.b), 0.5), ms.at));
      const d = (at.x - mid.x) * n0.x + (at.y - mid.y) * n0.y;
      sign = d < 0 ? -1 : 1;
      off = Math.max(8, Math.abs(d) - gap(n0));
    } else {
      const outward = (mid.x - center.x) * n0.x + (mid.y - center.y) * n0.y;
      const first = Math.abs(outward) > 1e-6 ? Math.sign(outward) : (n0.y > 0 ? 1 : -1);
      off = 17;
      const busy = (s) => obstacles.filter((o) => {
        const q = { x: mid.x + n0.x * s * (off + 6), y: mid.y + n0.y * s * (off + 6) };
        return segDist(q.x, q.y, o.x1, o.y1, o.x2, o.y2) < 12;
      }).length;
      sign = busy(-first) < busy(first) ? -first : first;
      at = { x: mid.x + n0.x * sign * (off + gap(n0)), y: mid.y + n0.y * sign * (off + gap(n0)) };
    }
    const n = { x: n0.x * sign, y: n0.y * sign };
    const shift = (p, k) => ({ x: p.x + n.x * k, y: p.y + n.y * k });
    const [a1, b1] = [shift(a, off), shift(b, off)];
    const line = (key, p, q) => {
      tickMarks.push({ id: `${ms.id}:${key}`, opId: ms.opId || ms.id, step: ms.step, ghost, x1: p.x, y1: p.y, x2: q.x, y2: q.y, width: 0.8 });
    };
    line('d', a1, b1);
    line('e1', shift(a, 3), shift(a, off + 4));
    line('e2', shift(b, 3), shift(b, off + 4));
    const size = Math.min(9, L * 0.4);
    for (const [key, tip, dir] of [['a', a1, -1], ['b', b1, 1]]) {
      const head = arrowHead(tip, (b.x - a.x) * dir, (b.y - a.y) * dir, size);
      arrows.push({ id: `${ms.id}:${key}`, objId: ms.id, step: ms.step, ghost, pts: head, points: ptsAttr(head), color: PLANIM_COLORS.ink });
    }
    pushText(ms.id, at.x, at.y + 5, ms.text, ms.step, ms.id, ghost);
  };

  // Подписи отрезков — у середины. Сторона выбирается по занятости: где меньше
  // чужих линий; при равенстве — с внешней стороны фигуры.
  for (const ms of model.measures) {
    if (!keep(ms.hidden)) continue;
    const ghost = !!ms.hidden;
    const a = P(ms.a);
    const b = P(ms.b);
    const L = dist(a, b);
    if (L < 1e-6) continue;
    if (ms.dim) {
      dimension(ms, a, b, L, ghost);
      continue;
    }
    // Подпись, которую учитель поставил мышью, — на её месте.
    if (ms.at) {
      const at = P(add(mul(add(ms.a, ms.b), 0.5), ms.at));
      pushText(ms.id, at.x, at.y + 5, ms.text, ms.step, ms.id, ghost);
      continue;
    }
    const n0 = { x: -(b.y - a.y) / L, y: (b.x - a.x) / L };
    const w = measureDrawingLabel(ms.text, markSize).width;
    const lim = Math.max(w, 17) / 2 + 1;
    let best = null;
    // Сначала середина; если там тесно — подпись съезжает вдоль отрезка.
    for (const t of [0.5, 0.38, 0.62, 0.28, 0.72]) {
      const mid = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
      for (const sign of [1, -1]) {
        const n = { x: n0.x * sign, y: n0.y * sign };
        const off = 11 + Math.abs(n.x) * w * 0.5;
        const x = mid.x + n.x * off;
        const y = mid.y + n.y * off;
        const outward = (mid.x - center.x) * n.x + (mid.y - center.y) * n.y;
        let score = Math.abs(t - 0.5) * 6;
        score += outward > 1e-6 ? -1 : outward < -1e-6 ? 0 : (n.y < 0 ? -0.5 : 0);
        for (const o of obstacles) {
          // Свой отрезок рядом по построению — считаем линии ближе 3/4 зазора.
          if (segDist(x, y, o.x1, o.y1, o.x2, o.y2) < Math.min(lim, off * 0.75)) score += 4;
        }
        for (const r of reserved) {
          if (Math.abs(r.x - x) < (r.w + w) / 2 + 6 && Math.abs(r.y - (y + 5)) < (r.h + 17) / 2) score += 6;
        }
        if (!best || score < best.score - 1e-9) best = { score, x, y };
      }
    }
    pushText(ms.id, best.x, best.y + 5, ms.text, ms.step, ms.opId || ms.id, ghost);
    if (ms.fixed) texts[texts.length - 1].fixed = true;
  }

  // Координатные оси: стрелки, буквы x, y, O и деления с числами.
  const axisTexts = [];
  for (const ax of model.axes || []) {
    if (!keep(ax.hidden)) continue;
    const ghost = !!ax.hidden;
    const X0 = P({ x: ax.x0, y: 0 }); const X1 = P({ x: ax.x1, y: 0 });
    const Y0 = P({ x: 0, y: ax.y0 }); const Y1 = P({ x: 0, y: ax.y1 });
    for (const [a, b, k] of [[X0, X1, 'x'], [Y0, Y1, 'y']]) {
      strokes.unshift({
        id: `${ax.id}:${k}`, objId: ax.id, kind: 'axis', x1: a.x, y1: a.y, x2: b.x, y2: b.y,
        color: PLANIM_COLORS.ink, width: WIDTH.axis, dash: false, painted: false, step: ax.step, ghost,
      });
      if (!ghost) obstacles.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y });
      const head = arrowHead(b, b.x - a.x, b.y - a.y, 9);
      arrows.unshift({ id: `${ax.id}:${k}:arrow`, objId: ax.id, step: ax.step, ghost, pts: head, points: ptsAttr(head), color: PLANIM_COLORS.ink });
    }
    const O = P({ x: 0, y: 0 });
    axisTexts.push([`${ax.id}:lx`, X1.x - 4, X1.y + 20, 'x']);
    axisTexts.push([`${ax.id}:ly`, Y1.x - 14, Y1.y + 9, 'y']);
    axisTexts.push([`${ax.id}:lo`, O.x - 10, O.y + 19, 'O']);
    const unit = ax.unit;
    if (unit > 0 && unit * scale >= 6) {
      const fmtN = (v) => String(Math.round(v * 1000) / 1000).replace('.', ',').replace('-', '−');
      const every = Math.max(1, Math.ceil(22 / (unit * scale))); // числа не наезжают друг на друга
      const ticksOn = (from, to, horizontal) => {
        let i = Math.ceil(from / unit - 1e-9);
        let n = 0;
        for (; i * unit <= to + 1e-9 && n < 200; i++, n++) {
          if (i === 0) continue;
          const v = i * unit;
          const s = P(horizontal ? { x: v, y: 0 } : { x: 0, y: v });
          tickMarks.push(horizontal
            ? { id: `${ax.id}:tx${i}`, opId: ax.id, step: ax.step, ghost, x1: s.x, y1: s.y - 3.5, x2: s.x, y2: s.y + 3.5 }
            : { id: `${ax.id}:ty${i}`, opId: ax.id, step: ax.step, ghost, x1: s.x - 3.5, y1: s.y, x2: s.x + 3.5, y2: s.y });
          if (ax.numbers && i % every === 0) {
            axisTexts.push(horizontal
              ? [`${ax.id}:nx${i}`, s.x, s.y + 18, fmtN(v), 12]
              : [`${ax.id}:ny${i}`, s.x - 6 - 3.3 * fmtN(v).length, s.y + 5, fmtN(v), 12]);
          }
        }
      };
      // Последнее деление не залезает под стрелку.
      const back = 12 / scale;
      ticksOn(ax.x0, ax.x1 - back, true);
      ticksOn(ax.y0, ax.y1 - back, false);
    }
    for (const [id, x, y, t, size] of axisTexts.splice(0)) {
      pushText(id, x, y, t, ax.step, ax.id, ghost, size || markSize);
      texts[texts.length - 1].fixed = true; // подписи осей не таскаются и не правятся
    }
  }

  // Надписи. Имя прямой, уравнение, мера дуги стоят рядом с линией, наружу от
  // неё; из нескольких мест (options) берётся самое свободное.
  for (const t of model.texts) {
    if (!keep(t.hidden)) continue;
    const s = P(t.pos);
    if (t.dir) {
      const tm = measureDrawingLabel(t.text, markSize);
      const w = tm.width; const h = Math.max(15, tm.ascent + tm.descent);
      const ownLine = (o, q) => segDist(q.x, q.y, o.x1, o.y1, o.x2, o.y2) < 0.5;
      let best = null;
      (t.options || [t]).forEach((opt, i) => {
        const q = P(opt.pos);
        const k = 7 + Math.abs(opt.dir.x) * w * 0.5 + Math.abs(opt.dir.y) * h * 0.5;
        const c = { x: q.x + opt.dir.x * k, y: q.y - opt.dir.y * k };
        let score = i * 0.3;
        for (const o of obstacles) {
          // Свою линию подпись тоже не должна накрывать, но стоит она у неё.
          const hit = [-0.45, -0.2, 0, 0.2, 0.45].some((f) => segDist(c.x + w * f, c.y, o.x1, o.y1, o.x2, o.y2) < h / 2);
          if (hit) score += ownLine(o, q) ? 2 : 4;
        }
        for (const r of reserved) {
          if (Math.abs(r.x - c.x) < (r.w + w) / 2 + 3 && Math.abs(r.y - 5 - c.y) < (r.h + h) / 2) score += 5;
        }
        if (c.x - w / 2 < 0 || c.x + w / 2 > width || c.y - h / 2 < 0 || c.y + h / 2 > height) score += 3;
        if (!best || score < best.score - 1e-9) best = { ...c, score };
      });
      pushText(t.id, best.x, best.y + 5, t.text, t.step, t.id, !!t.hidden);
      continue;
    }
    pushText(t.id, s.x, s.y + 5 + (t.dy || 0), t.text, t.step, t.id, !!t.hidden);
  }

  // Точки и их буквы.
  const dots = [];
  for (const name of model.pointOrder) {
    const pt = model.points[name];
    if (pt.alias || !keep(pt.hidden)) continue;
    const s = P(pt.pos);
    dots.push({
      name, x: s.x, y: s.y, step: pt.step, free: pt.kind === 'free', labelHidden: !!pt.labelHidden,
      corner: !!pt.corner, ghost: !!pt.hidden,
      color: pointColorHex(pt.color), labelAngle: pt.labelAngle, coords: pt.coords || null,
    });
  }
  for (const s of tickMarks) if (!s.ghost) obstacles.push({ x1: s.x1, y1: s.y1, x2: s.x2, y2: s.y2 });
  const labels = placeLabels(dots, obstacles, center, reserved);

  // Клетчатый фон.
  let grid = null;
  if (opts.grid) {
    const step = opts.gridStep || 1;
    const w0 = toWorld(0, height);
    const w1 = toWorld(width, 0);
    const xs = [];
    const ys = [];
    for (let gx = Math.ceil(w0.x / step - 1e-9) * step; gx <= w1.x + 1e-9; gx += step) xs.push(width / 2 + (gx - cx) * scale);
    for (let gy = Math.ceil(w0.y / step - 1e-9) * step; gy <= w1.y + 1e-9; gy += step) ys.push(height / 2 - (gy - cy) * scale);
    grid = { xs, ys, step };
  }

  return {
    width, height, scale, view, project: P, toWorld,
    polys, strokes, circles, curves, traces, arcs, arrows, tickMarks, texts, dots, labels, grid,
    hits: { lines: hitLines, circles, points: dots.filter((d) => keep(d.ghost)), polys },
  };
}

// --- выбор объекта под курсором ------------------------------------------------

/** Ближайшая точка в пределах tol пикселей. */
export function pickPoint(frame, x, y, tol = 11) {
  let best = null;
  for (const d of frame.hits.points) {
    const dd = Math.hypot(d.x - x, d.y - y);
    if (dd <= tol && (!best || dd < best.d)) best = { d: dd, name: d.name };
  }
  return best?.name || null;
}

/** Все линии под курсором, ближайшая — первой. t — доля вдоль её отрезка. */
export function pickLines(frame, x, y, tol = 8) {
  const out = [];
  for (const l of frame.hits.lines) {
    const dx = l.x2 - l.x1;
    const dy = l.y2 - l.y1;
    const L = dx * dx + dy * dy;
    if (L < 1e-6) continue;
    const t = Math.max(0, Math.min(1, ((x - l.x1) * dx + (y - l.y1) * dy) / L));
    const dd = Math.hypot(x - (l.x1 + dx * t), y - (l.y1 + dy * t));
    if (dd <= tol) out.push({ d: dd, line: l, t, pos: lerp(l.a, l.b, t) });
  }
  return out.sort((a, b) => a.d - b.d);
}

export function pickLine(frame, x, y, tol = 8) {
  return pickLines(frame, x, y, tol)[0] || null;
}

/** Окружность под курсором; angle — угол точки на ней в градусах. */
export function pickCircle(frame, x, y, tol = 8) {
  let best = null;
  for (const c of frame.hits.circles) {
    const dd = Math.abs(Math.hypot(x - c.cx, y - c.cy) - c.r);
    if (dd <= tol && (!best || dd < best.d)) best = { d: dd, circle: c };
  }
  if (!best) return null;
  const w = frame.toWorld(x, y);
  const angle = (Math.atan2(w.y - best.circle.c.y, w.x - best.circle.c.x) * 180) / Math.PI;
  return { circle: best.circle, angle: (angle + 360) % 360 };
}

function pointInPoly(x, y, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i];
    const b = pts[j];
    if ((a.y > y) !== (b.y > y) && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** Заливка под курсором (верхняя — нарисованная последней). */
export function pickPoly(frame, x, y) {
  for (let i = frame.polys.length - 1; i >= 0; i--) {
    const pg = frame.polys[i];
    if (pg.pts?.length >= 3 && pointInPoly(x, y, pg.pts)) return pg;
  }
  return null;
}

/**
 * Подпись пометки под курсором — надпись, «длина», подпись угла. Последняя
 * нарисованная — сверху, её и берём. В ответе opId — шаг журнала.
 */
export function pickMarkText(frame, x, y, withFixed = false) {
  for (let i = frame.texts.length - 1; i >= 0; i--) {
    const t = frame.texts[i];
    if (t.fixed && !withFixed) continue;
    if (Math.abs(x - t.x) <= t.w / 2 + 3 && Math.abs(y - (t.y - 5)) <= t.h / 2 + 2) return t;
  }
  return null;
}

/**
 * Дуга угла или штрих равных отрезков под курсором — пометка без подписи.
 * В ответе opId — шаг журнала.
 */
export function pickMark(frame, x, y, tol = 6) {
  for (const o of frame.traces || []) {
    for (const path of o.paths) for (let i = 1; i < path.length; i++) {
      if (segDist(x, y, path[i - 1].x, path[i - 1].y, path[i].x, path[i].y) <= tol) return { opId: o.id };
    }
  }
  for (const s of frame.tickMarks) {
    if (segDist(x, y, s.x1, s.y1, s.x2, s.y2) <= tol) return { opId: s.opId };
  }
  for (const a of frame.arcs) {
    if (a.right) {
      const [p1, p2, p3] = a.pts;
      if (segDist(x, y, p1.x, p1.y, p2.x, p2.y) <= tol || segDist(x, y, p2.x, p2.y, p3.x, p3.y) <= tol) {
        return { opId: a.id };
      }
      continue;
    }
    const d = Math.hypot(x - a.vx, y - a.vy);
    if (!a.radii.some((r) => Math.abs(d - r) <= tol)) continue;
    // Внутри сектора дуги: угол от её начала в сторону обхода — от 0 до |da|.
    const rel = norm(Math.atan2(y - a.vy, x - a.vx) - a.a0) * Math.sign(a.da || 1);
    const t = rel < 0 ? rel + 2 * Math.PI : rel;
    if (t <= Math.abs(a.da) + 0.15 || t >= 2 * Math.PI - 0.15) return { opId: a.id };
  }
  return null;
}

/** Дуга или заливка сектора под курсором. */
export function pickCurve(frame, x, y, tol = 8) {
  for (const curve of [...(frame.curves || [])].reverse()) {
    for (let i = 1; i < curve.pts.length; i++) {
      const a = curve.pts[i-1]; const b = curve.pts[i];
      if (segDist(x, y, a.x, a.y, b.x, b.y) <= tol) return curve;
    }
    if (curve.fill && pointInPoly(x, y, curve.pts)) return curve;
  }
  return null;
}

/** Буква точки под курсором (её можно перетащить вокруг точки). */
export function pickLabel(frame, x, y) {
  for (const l of frame.labels) {
    if (Math.abs(x - l.x) <= l.w / 2 + 2 && Math.abs(y - l.y) <= l.h / 2 + 2) return l;
  }
  return null;
}

// --- SVG-строка (задача, теория, печать) ------------------------------------------

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** Нужно ли рисовать точку жирной на печатном чертеже. */
const dotVisible = (d) => !d.ghost && (!d.corner || !!d.color);

/** Габариты нарисованного с полем. */
export function contentBox(frame, pad = 8) {
  let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
  const add = (x, y) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); };
  const shown = (arr) => arr.filter((o) => !o.ghost);
  for (const s of shown(frame.strokes)) { add(s.x1, s.y1); add(s.x2, s.y2); }
  for (const s of shown(frame.tickMarks)) { add(s.x1, s.y1); add(s.x2, s.y2); }
  for (const a of shown(frame.arrows || [])) for (const p of a.pts) add(p.x, p.y);
  for (const c of shown(frame.circles)) { add(c.cx - c.r, c.cy - c.r); add(c.cx + c.r, c.cy + c.r); }
  for (const c of shown(frame.curves || [])) for (const p of c.pts) add(p.x, p.y);
  for (const o of shown(frame.traces || [])) for (const path of o.paths) for (const p of path) add(p.x, p.y);
  for (const a of shown(frame.arcs)) { add(a.box.x0, a.box.y0); add(a.box.x1, a.box.y1); }
  for (const pg of shown(frame.polys)) for (const p of pg.pts) add(p.x, p.y);
  for (const d of frame.dots) if (!d.ghost) { add(d.x - 4, d.y - 4); add(d.x + 4, d.y + 4); }
  for (const l of frame.labels) {
    if (l.ghost) continue;
    add(l.x - l.w / 2 - 2, l.y - 11);
    add(l.x + l.w / 2 + 2, l.y + 10);
  }
  for (const t of shown(frame.texts)) { add(t.x - t.w / 2 - 2, t.y - 5 - t.h / 2); add(t.x + t.w / 2 + 2, t.y - 5 + t.h / 2); }
  if (!Number.isFinite(x0)) return null;
  return { x: x0 - pad, y: y0 - pad, w: x1 - x0 + 2 * pad, h: y1 - y0 + 2 * pad };
}

/**
 * SVG-строка кадра.
 * @param opts.background — белый фон (для файла); в тексте задачи — прозрачный
 * @param opts.responsive — ширина 100 % с потолком maxWidth
 * @param opts.mono       — только чёрная краска (печатный стек Lemma)
 * @param opts.crop       — обрезать по содержимому
 * @param opts.unitsPerMm — размер на бумаге: ширина и высота в мм (единиц
 *   кадра на миллиметр); чертёж не растягивается по контейнеру, только
 *   ужимается, если не влез
 */
export function planimSvgString(frame, opts = {}) {
  const { background = true, responsive = false, mono = false, crop = false } = opts;
  const ink = (c) => (mono ? '#000000' : c);
  const parts = [];
  let vb = { x: 0, y: 0, w: frame.width, h: frame.height };
  if (crop) {
    const b = contentBox(frame);
    if (b) vb = b;
  }
  // Клетчатый фон: рамка — по целым клеткам вокруг чертежа.
  let gridLines = null;
  if (frame.grid) {
    const step = frame.grid.step;
    const w0 = frame.toWorld(vb.x, vb.y + vb.h);
    const w1 = frame.toWorld(vb.x + vb.w, vb.y);
    const gx0 = (crop ? Math.floor(w0.x / step + 1e-9) : Math.ceil(w0.x / step - 1e-9)) * step;
    const gx1 = (crop ? Math.ceil(w1.x / step - 1e-9) : Math.floor(w1.x / step + 1e-9)) * step;
    const gy0 = (crop ? Math.floor(w0.y / step + 1e-9) : Math.ceil(w0.y / step - 1e-9)) * step;
    const gy1 = (crop ? Math.ceil(w1.y / step - 1e-9) : Math.floor(w1.y / step + 1e-9)) * step;
    if (crop) {
      const a = frame.project({ x: gx0, y: gy1 });
      const b = frame.project({ x: gx1, y: gy0 });
      vb = { x: a.x - 0.5, y: a.y - 0.5, w: b.x - a.x + 1, h: b.y - a.y + 1 };
    }
    gridLines = { xs: [], ys: [] };
    const nx = Math.round((gx1 - gx0) / step);
    const ny = Math.round((gy1 - gy0) / step);
    for (let i = 0; i <= nx && nx < 400; i++) gridLines.xs.push(frame.project({ x: gx0 + i * step, y: 0 }).x);
    for (let i = 0; i <= ny && ny < 400; i++) gridLines.ys.push(frame.project({ x: 0, y: gy0 + i * step }).y);
  }
  const maxWidth = Math.round(opts.maxWidth || vb.w);
  const k = opts.unitsPerMm;
  const size = k
    ? `width="${(vb.w / k).toFixed(2)}mm" height="${(vb.h / k).toFixed(2)}mm" style="width:${(vb.w / k).toFixed(2)}mm;max-width:100%;height:auto;display:block;margin:0 auto"`
    : responsive
      ? `width="100%" style="max-width:${maxWidth}px;height:auto;display:block;margin:0 auto"`
      : `width="${Math.round(vb.w)}" height="${Math.round(vb.h)}"`;
  parts.push(`<svg xmlns="http://www.w3.org/2000/svg" class="stereo-svg planim-svg" ${size} viewBox="${vb.x.toFixed(1)} ${vb.y.toFixed(1)} ${vb.w.toFixed(1)} ${vb.h.toFixed(1)}">`);
  if (background) parts.push(`<rect x="${vb.x.toFixed(1)}" y="${vb.y.toFixed(1)}" width="${vb.w.toFixed(1)}" height="${vb.h.toFixed(1)}" fill="#ffffff"/>`);
  if (gridLines) {
    const gc = mono ? '#000000' : PLANIM_COLORS.gridAxis;
    const gw = mono ? 0.35 : 0.7;
    for (const x of gridLines.xs) {
      parts.push(`<line x1="${x.toFixed(2)}" y1="${vb.y.toFixed(2)}" x2="${x.toFixed(2)}" y2="${(vb.y + vb.h).toFixed(2)}" stroke="${gc}" stroke-width="${gw}"/>`);
    }
    for (const y of gridLines.ys) {
      parts.push(`<line x1="${vb.x.toFixed(2)}" y1="${y.toFixed(2)}" x2="${(vb.x + vb.w).toFixed(2)}" y2="${y.toFixed(2)}" stroke="${gc}" stroke-width="${gw}"/>`);
    }
  }
  const hatchLine = (h, color) => `<line x1="${h.x1.toFixed(2)}" y1="${h.y1.toFixed(2)}" x2="${h.x2.toFixed(2)}" y2="${h.y2.toFixed(2)}" stroke="${esc(ink(color))}" stroke-width="0.7"/>`;
  for (const pg of frame.polys) {
    if (pg.ghost) continue;
    for (const h of pg.hatch || []) parts.push(hatchLine(h, pg.hatchColor));
    if (pg.hatch) continue;
    if (pg.d) {
      parts.push(`<path d="${pg.d}" fill-rule="evenodd" fill="${mono ? '#000000' : esc(pg.fill)}" fill-opacity="${mono ? 0.12 : pg.opacity}" stroke="none"/>`);
      continue;
    }
    parts.push(`<polygon points="${pg.points}" fill="${mono ? '#000000' : esc(pg.fill)}" fill-opacity="${mono ? 0.12 : pg.opacity}" stroke="none"/>`);
  }
  const dashAttr = (on) => (on ? ` stroke-dasharray="${DASH}"` : '');
  for (const c of frame.circles) {
    if (c.ghost) continue;
    parts.push(`<circle cx="${c.cx.toFixed(2)}" cy="${c.cy.toFixed(2)}" r="${c.r.toFixed(2)}" fill="none" stroke="${esc(ink(c.color))}" stroke-width="${c.width.toFixed(2)}"${dashAttr(c.dash)}/>`);
  }
  for (const c of frame.curves || []) {
    if (c.ghost) continue;
    for (const h of c.hatch || []) parts.push(hatchLine(h, c.hatchColor));
    parts.push(`<path d="${c.d}" fill="${c.fill && !c.noFill ? esc(ink(c.color)) : 'none'}" fill-opacity="${mono ? 0.12 : 0.2}" stroke="${esc(ink(c.color))}" stroke-width="${c.width}"${dashAttr(c.dash)}/>`);
  }
  for (const o of frame.traces || []) {
    if (o.ghost) continue;
    parts.push(`<path d="${o.d}" fill="none" stroke="${esc(ink(o.color))}" stroke-width="${o.width}" stroke-linejoin="round"${dashAttr(o.dash)}/>`);
  }
  for (const s of frame.strokes) {
    if (s.ghost) continue;
    parts.push(`<line x1="${s.x1.toFixed(2)}" y1="${s.y1.toFixed(2)}" x2="${s.x2.toFixed(2)}" y2="${s.y2.toFixed(2)}" stroke="${esc(ink(s.color))}" stroke-width="${s.width.toFixed(2)}" stroke-linecap="round"${dashAttr(s.dash)}/>`);
  }
  for (const a of frame.arrows || []) {
    if (a.ghost) continue;
    parts.push(`<polygon points="${a.points}" fill="${esc(ink(a.color))}" stroke="${esc(ink(a.color))}" stroke-width="0.6" stroke-linejoin="round"/>`);
  }
  for (const a of frame.arcs) {
    if (a.ghost) continue;
    parts.push(`<path d="${a.d}" fill="none" stroke="${ink(PLANIM_COLORS.ink)}" stroke-width="1.1" stroke-linejoin="miter"/>`);
  }
  for (const s of frame.tickMarks) {
    if (s.ghost) continue;
    parts.push(`<line x1="${s.x1.toFixed(2)}" y1="${s.y1.toFixed(2)}" x2="${s.x2.toFixed(2)}" y2="${s.y2.toFixed(2)}" stroke="${ink(PLANIM_COLORS.ink)}" stroke-width="${s.width || 1.2}" stroke-linecap="round"/>`);
  }
  for (const d of frame.dots) {
    if (!dotVisible(d)) continue;
    const r = d.color ? (mono ? 3.6 : 3.4) : 2.4;
    const fill = d.color && !mono ? d.color : PLANIM_COLORS.point;
    parts.push(`<circle cx="${d.x.toFixed(2)}" cy="${d.y.toFixed(2)}" r="${r}" fill="${fill}"/>`);
  }
  const halo = ' paint-order="stroke" stroke="#ffffff" stroke-width="3" stroke-linejoin="round"';
  for (const l of frame.labels) {
    if (l.ghost) continue;
    if (l.tex) {
      parts.push(drawingLabelSvg(l.tex, l.x, l.by, { size: 15, color: l.color && !mono ? l.color : PLANIM_COLORS.label, halo: true }));
      continue;
    }
    parts.push(
      `<text x="${l.x.toFixed(2)}" y="${(l.y + 5).toFixed(2)}" text-anchor="middle" font-family="${LABEL_FONT}" font-style="italic" font-size="${LABEL_SIZE}"${l.color && mono ? ' font-weight="bold"' : ''} fill="${l.color && !mono ? l.color : PLANIM_COLORS.label}"${halo}>${esc(l.base)}${l.sub ? `<tspan dy="4" font-size="11">${esc(l.sub)}</tspan>` : ''}</text>`,
    );
  }
  for (const t of frame.texts) {
    if (t.ghost) continue;
    parts.push(drawingLabelSvg(t.raw, t.x, t.by, { size: t.size, color: PLANIM_COLORS.label, halo: true }));
  }
  parts.push('</svg>');
  return parts.join('');
}
