// Модель сцены + камера → примитивы для SVG. Чистая функция: её рисует
// React-холст (учитель и ученик), из неё же собирается SVG-строка для печати
// и самопроверки, по ней же ищется объект под курсором.

import {
  add as addVec, sub, mul, dot, norm, lerp, len,
} from './vec3';
import { makeProjector } from './camera';
import { measureDrawingLabel, drawingLabelSvg } from '../drawingLabel';
import { splitByVisibility, isPointHidden, isFaceFront } from './visibility';
import { groupOccluder } from './group';

/**
 * Палитра выделения: точки (например, через которые проводится сечение),
 * прямые, отрезки и плоскости. Ключи хранятся в scene.colors — { M: 'red' },
 * scene.lineColors — { 'A-B': 'blue' }, scene.segmentColors и
 * scene.polyColors — { <id шага сечения>: 'green' }.
 */
export const POINT_COLORS = [
  { key: 'red', label: 'красный', hex: '#dc2626', words: ['красный', 'красная', 'красные', 'красным', 'red'] },
  { key: 'blue', label: 'синий', hex: '#2563eb', words: ['синий', 'синяя', 'синие', 'синим', 'blue'] },
  { key: 'green', label: 'зелёный', hex: '#16a34a', words: ['зелёный', 'зеленый', 'зелёная', 'зеленая', 'зелёные', 'зеленые', 'green'] },
  { key: 'orange', label: 'оранжевый', hex: '#ea580c', words: ['оранжевый', 'оранжевая', 'оранжевые', 'orange'] },
  { key: 'violet', label: 'фиолетовый', hex: '#7c3aed', words: ['фиолетовый', 'фиолетовая', 'фиолетовые', 'violet', 'purple'] },
  { key: 'cyan', label: 'голубой', hex: '#0891b2', words: ['голубой', 'голубая', 'голубые', 'голубым', 'cyan'] },
  { key: 'pink', label: 'розовый', hex: '#db2777', words: ['розовый', 'розовая', 'розовые', 'розовым', 'pink'] },
  { key: 'yellow', label: 'жёлтый', hex: '#ca8a04', words: ['жёлтый', 'желтый', 'жёлтая', 'желтая', 'жёлтые', 'желтые', 'жёлтым', 'желтым', 'yellow'] },
  { key: 'brown', label: 'коричневый', hex: '#92400e', words: ['коричневый', 'коричневая', 'коричневые', 'коричневым', 'brown'] },
  { key: 'gray', label: 'серый', hex: '#6b7280', words: ['серый', 'серая', 'серые', 'серым', 'gray', 'grey'] },
];

/** «красный, синий, …» — для подсказок в ошибках. */
export const COLOR_WORDS = POINT_COLORS.map((c) => c.label).join(', ');

/** Цвет точки по ключу палитры (или готовому #hex); null — обычная точка. */
export function pointColorHex(key) {
  if (!key) return null;
  if (/^#[0-9a-f]{6}$/i.test(key)) return key;
  return POINT_COLORS.find((c) => c.key === key)?.hex || null;
}

/** Слово «красный»/«red» → ключ палитры; «чёрный»/«нет» → '' (снять цвет). */
export function colorKeyFromWord(word) {
  const w = String(word || '').toLowerCase().trim();
  if (/^(ч[её]рн\S*|black|нет|без|снять|обычн\S*)$/.test(w)) return '';
  return POINT_COLORS.find((c) => c.words.includes(w))?.key ?? null;
}

export const STEREO_COLORS = {
  edge: '#1f2937',
  construct: '#1d4ed8',
  section: '#2563eb',
  sectionFill: '#3b82f6',
  plane: '#f59e0b',
  sheet: '#64748b',
  fill: '#10b981',
  point: '#111827',
  newPoint: '#dc2626',
  label: '#111827',
};

const WIDTH = { edge: 1.9, segment: 1.7, line: 1.5, ext: 1.3, section: 1.8, mark: 1.25, axis: 1.2 };
// Знак прямого угла и дуга угла — постоянного размера в единицах кадра, как
// буквы (LABEL_SIZE = 17): чертёж на печати строится под место с буквой
// заданной высоты, и доля от тела там превращалась в точку.
export const RIGHT_MARK_PX = 12;
export const ARC_PX = 20;
const PAINTED_WIDTH = 1.45;
export const DASH = '6 4';
const DASH_PERIOD = DASH.split(' ').reduce((a, x) => a + Number(x), 0);

/**
 * Пунктир вдоль ломаной — одним узором: скрытый кусок, который начинается в
 * конце предыдущего скрытого, продолжает его штрих (dashOffset). Иначе
 * окружность из 48–96 коротких кусков (основание, уровень жидкости) у каждого
 * куска начинала штрих заново и выглядела почти сплошной.
 */
function continueDashes(strokes) {
  let prev = null;
  let off = 0;
  for (const s of strokes) {
    if (s.hidden && prev?.hidden && prev.objId.split(':')[0] === s.objId.split(':')[0]
      && Math.abs(prev.x2 - s.x1) < 0.05 && Math.abs(prev.y2 - s.y1) < 0.05) {
      off = (off + Math.hypot(prev.x2 - prev.x1, prev.y2 - prev.y1)) % DASH_PERIOD;
      if (off > 1e-6) s.dashOffset = Math.round(off * 100) / 100;
    } else off = 0;
    prev = s;
  }
}
// Метка скрытого куска линии среди цветов отрезков (colorPieces)
const HIDE = '__hidden';

// Буквы — шрифтом формул KaTeX, как $A$ в условии (Times — запасной: SVG в
// <img> шрифтов страницы не видит). Размер постоянный в единицах кадра — его
// высоту на бумаге задаёт масштаб кадра (stereoPrintFrame).
export const LABEL_FONT = "KaTeX_Math, 'Times New Roman', Times, serif";
export const LABEL_SIZE = 17;
// Подписи длин: цифры прямым шрифтом формул, буквы — курсивом (как «4», «h»,
// «a√3» на рисунках учебника).
export const MAIN_FONT = "KaTeX_Main, 'Times New Roman', Times, serif";
export const LENGTH_SIZE = 15;

/**
 * Подпись длины → куски для <tspan>: буквы курсивом, остальное прямо;
 * подкоренное выражение после «√» — с чертой сверху.
 * @returns {{ text: string, italic: boolean, over: boolean }[]}
 */
export function lengthTextRuns(text) {
  const out = [];
  const push = (t, over) => {
    for (const part of String(t).split(/([A-Za-zα-ωΑ-Ω]+)/)) {
      if (!part) continue;
      const italic = /^[A-Za-zα-ωΑ-Ω]+$/.test(part) && part !== 'π';
      const last = out[out.length - 1];
      if (last && last.italic === italic && last.over === over) last.text += part;
      else out.push({ text: part, italic, over });
    }
  };
  const s = String(text || '');
  let i = 0;
  while (i < s.length) {
    const k = s.indexOf('√', i);
    if (k < 0) { push(s.slice(i), false); break; }
    push(s.slice(i, k + 1), false);
    let j = k + 1;
    if (s[j] === '(' || s[j] === '{') {
      const close = s.indexOf(s[j] === '(' ? ')' : '}', j);
      const end = close < 0 ? s.length : close;
      push(s.slice(j + 1, end), true);
      j = close < 0 ? s.length : close + 1;
    } else {
      const m = /^[0-9A-Za-zα-ωΑ-Ω.,]+/.exec(s.slice(j));
      if (m) { push(m[0], true); j += m[0].length; }
    }
    i = j;
  }
  return out;
}

/** Ширина подписи длины в единицах кадра (оценка по кеглю). */
export function lengthTextWidth(text) {
  let w = 0;
  for (const ch of String(text || '')) {
    if (/[0-9]/.test(ch)) w += 0.5;
    else if (ch === '√') w += 0.85;
    else if (/[A-Za-zα-ωΑ-Ω]/.test(ch)) w += 0.55;
    else if (ch === ' ') w += 0.3;
    else if (/[.,]/.test(ch)) w += 0.3;
    else w += 0.6;
  }
  return w * LENGTH_SIZE + 2;
}

/**
 * Доли [0; 1] линии → куски с цветом отрезка (null — цвет самой линии).
 * Перекрытие: побеждает отрезок, покрашенный позже. Соседние куски одного
 * цвета сливаются.
 */
export function colorPieces(ranges) {
  const cuts = [...new Set([0, 1, ...ranges.flatMap((r) => [r.t0, r.t1])])].sort((a, b) => a - b);
  const out = [];
  for (let i = 0; i + 1 < cuts.length; i++) {
    const t0 = cuts[i];
    const t1 = cuts[i + 1];
    if (t1 - t0 <= 1e-9) continue;
    const mid = (t0 + t1) / 2;
    let color = null;
    for (const r of ranges) if (r.t0 <= mid && mid <= r.t1) color = r.color;
    const last = out[out.length - 1];
    if (last && last.color === color) last.t1 = t1;
    else out.push({ t0, t1, color });
  }
  return out;
}

/**
 * Подпись-формула (LaTeX, utils/drawingLabel) с серединой в (x, y):
 * ширина, высота и базовая линия by.
 */
function texBox(raw, x, y, size) {
  const m = measureDrawingLabel(raw, size);
  return { x, y, w: Math.max(6, m.width), h: Math.max(size, m.ascent + m.descent), by: y + (m.ascent - m.descent) / 2, size };
}

/** «A1» → { base: 'A', sub: '1' }; «A1'» → { base: 'A′', sub: '1' } (штрих — у буквы). */
export function splitLabel(name) {
  const m = /^([A-Z]+)([0-9]*)('*)$/.exec(String(name));
  return m ? { base: m[1] + '′'.repeat(m[3].length), sub: m[2] } : { base: String(name), sub: '' };
}

function labelBox(name) {
  const { base, sub: s } = splitLabel(name);
  const primes = (base.match(/′/g) || []).length;
  return { w: 10 * (base.length - primes) + 4 * primes + 7 * s.length + 2, h: 16 };
}

function segDist(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const L = dx * dx + dy * dy;
  let t = L > 0 ? ((px - x1) * dx + (py - y1) * dy) / L : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + dx * t), py - (y1 + dy * t));
}

const DIRS = Array.from({ length: 8 }, (_, k) => {
  const a = (k * Math.PI) / 4;
  return { x: Math.cos(a), y: -Math.sin(a) };
});

/** Буква с координатами формулой: «C_{1}(4; 4; 4)». */
function coordsTex(name, coords) {
  const { base, sub: s } = splitLabel(name);
  return `${base.replace(/′/g, '')}${s ? `_{${s}}` : ''}${"'".repeat((base.match(/′/g) || []).length)}${coords}`;
}

/** Подписи точек: 8 позиций вокруг точки, выбирается наименее занятая. */
function placeLabels(dots, strokes, center, busy = [], school = false) {
  const placed = dots.some((d) => d.coords) ? [...busy] : [];
  const out = [];
  const ordered = [...dots].sort((a, b) => (!!b.coords - !!a.coords) || (a.vertex === b.vertex ? 0 : a.vertex ? -1 : 1));
  for (const d of ordered) {
    // С координатами буква — одна длинная подпись; линии проверяем по всей её ширине
    const tex = d.coords ? coordsTex(d.name, d.coords.text) : null;
    const box = tex ? texBox(tex, 0, 0, LENGTH_SIZE) : labelBox(d.label || d.name);
    const index = !tex && !!splitLabel(d.label || d.name).sub;
    const probes = tex ? [-0.4, -0.2, 0, 0.2, 0.4] : [0];
    const out2 = { x: d.x - center.x, y: d.y - center.y };
    const ol = Math.hypot(out2.x, out2.y) || 1;
    let best = null;
    for (const dir of DIRS) {
      const r = 9 + Math.abs(dir.x) * box.w / 2 + Math.abs(dir.y) * box.h / 2;
      const cx = d.x + dir.x * r;
      const cy = d.y + dir.y * r;
      let score = -2.5 * ((dir.x * out2.x + dir.y * out2.y) / ol);
      for (const p of placed) {
        const ox = Math.max(0, Math.min(cx + box.w / 2, p.x + p.w / 2) - Math.max(cx - box.w / 2, p.x - p.w / 2));
        const oy = Math.max(0, Math.min(cy + box.h / 2, p.y + p.h / 2) - Math.max(cy - box.h / 2, p.y - p.h / 2));
        if (ox > 0 && oy > 0) score += 20 + (ox * oy) / 10;
      }
      for (const s of strokes) {
        const dd = Math.min(...probes.map((k) => segDist(cx + k * box.w, cy, s.x1, s.y1, s.x2, s.y2)));
        const lim = Math.min(box.w, box.h) / 2 + 2;
        if (dd < lim) score += (s.hidden ? 3 : 6) * (1 + (lim - dd) / lim);
        // В школьном виде рёбра вглубь идут под 45° и попадают на индекс у D₁
        else if (school && index && segDist(cx + box.w / 2 - 4, cy + 6, s.x1, s.y1, s.x2, s.y2) < 5) score += 4;
      }
      for (const o of dots) {
        if (o === d) continue;
        if (Math.abs(o.x - cx) < box.w / 2 + 3 && Math.abs(o.y - cy) < box.h / 2 + 3) score += 12;
      }
      if (!best || score < best.score) best = { score, cx, cy };
    }
    placed.push({ x: best.cx, y: best.cy, w: box.w, h: box.h });
    if (tex) {
      out.push({ tex, coords: true, name: d.name, ...texBox(tex, best.cx, best.cy, LENGTH_SIZE), step: d.coords.step, color: d.color || null });
      continue;
    }
    const lb = splitLabel(d.label || d.name);
    out.push({
      name: d.name, x: best.cx, y: best.cy, base: lb.base, sub: lb.sub, step: d.step, color: d.color || null, ghost: !!d.ghost,
    });
  }
  return out;
}

/**
 * @param model   — evaluateScene(...)
 * @param camera  — { yaw, pitch, zoom }
 * @param viewport — { width, height }
 * @param [opts]  — { lastStep } — объекты этого шага подсвечиваются;
 *   showHidden — скрытые точки показать бледными (редактор учителя)
 */
export function renderStereo(model, camera, viewport, opts = {}) {
  const { width, height } = viewport;
  const pr = makeProjector(camera, {
    width, height, center: model.viewCenter || model.center, radius: model.radius || model.body.size / 2,
  });
  const toViewer = pr.basis.toViewer;
  const P = (v) => pr.project(v);
  const { body: geometry, hiddenBodies } = model;
  const bodyHidden = (part = 0) => hiddenBodies?.has(part);
  // Скрытые тела участвуют в построениях, но не закрывают видимые линии.
  let body = model.sheets?.length ? { ...geometry, sheets: model.sheets } : geometry;
  if (hiddenBodies?.size) {
    if (body.parts) body = { ...body, hiddenBodies };
    else if (bodyHidden()) body = { ...body, faces: [], sphere: null, cells: null };
  }

  // Заливки: сечения, плоскости, многоугольники, жидкость. Стенки сосуда
  // ниже уровня закрашиваются только те, что смотрят на зрителя — иначе
  // передняя и задняя легли бы друг на друга двойной краской.
  const OPACITY = { net: 0.07, plane: 0.2, fill: 0.28, water: 0.38, waterSide: 0.2, sheet: 0.13 };
  const polys = model.polys
    .filter((pg) => pg.kind !== 'levelMark' && (pg.kind !== 'waterSide' || dot(pg.n, toViewer) > 1e-9))
    .map((pg) => {
      const pts = pg.pts.map(P);
      const color = pointColorHex(pg.color) || pg.color || (pg.kind === 'plane' ? STEREO_COLORS.plane : pg.kind === 'fill' ? STEREO_COLORS.fill : pg.kind === 'sheet' ? STEREO_COLORS.sheet : STEREO_COLORS.sectionFill);
      return {
        id: pg.id,
        kind: pg.kind,
        pts,
        points: pts.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' '),
        fill: color,
        opacity: OPACITY[pg.kind] ?? 0.3,
        step: pg.step,
      };
    });

  // Линии: каждая режется на видимые и скрытые куски.
  const strokes = [];
  const hitLines = [];
  const pushSplit = (objId, kind, A, B, color, w, step, occ = body, circleRef) => {
    for (const piece of splitByVisibility(occ, A, B, toViewer)) {
      const a = P(lerp(A, B, piece.t0));
      const b = P(lerp(A, B, piece.t1));
      strokes.push({
        id: `${objId}#${strokes.length}`, objId, kind,
        x1: a.x, y1: a.y, x2: b.x, y2: b.y,
        hidden: piece.hidden, color, width: w, step,
        ...(circleRef ? { circleRef } : {}),
      });
    }
  };
  // Группа тел: линии части закрывает и её каркас, остальные — только «сплошные» части.
  const ownerOcc = (part) => (body.parts && part != null ? groupOccluder(body, { owner: part }) : body);
  for (const o of model.lines) {
    if (o.kind === 'edge' && bodyHidden(o.part)) continue;
    const color = pointColorHex(o.color) || o.color || (o.kind === 'edge' || o.kind === 'axis' ? STEREO_COLORS.edge : STEREO_COLORS.construct);
    // Выделенная прямая толще — и в цвете, и в ч/б печати (там цвет — чёрный).
    const w = (WIDTH[o.kind] || 1.5) * (o.painted ? PAINTED_WIDTH : 1);
    // Скрытая прямая / скрытый кусок: у учеников и в печати её нет, в
    // редакторе (showHidden) — бледная (stroke.ghost).
    const ghostFrom = (k) => { for (let i = k; i < strokes.length; i += 1) strokes[i].ghost = true; };
    const ranges = [...(o.colorRanges || []), ...(o.hideRanges || []).map((r) => ({ ...r, color: HIDE }))];
    if (o.concealed) {
      if (opts.showHidden) { const k = strokes.length; pushSplit(o.id, o.kind, o.a, o.b, color, w, o.step, ownerOcc(o.part)); ghostFrom(k); }
    } else if (!ranges.length) pushSplit(o.id, o.kind, o.a, o.b, color, w, o.step, ownerOcc(o.part));
    else {
      // Покрашенные отрезки режут линию на куски: свой цвет — свой кусок;
      // скрытый кусок побеждает цвет.
      const paintedW = (WIDTH[o.kind] || 1.5) * PAINTED_WIDTH;
      for (const pc of colorPieces(ranges)) {
        const hide = pc.color === HIDE;
        if (hide && !opts.showHidden) continue;
        const c = pc.color && !hide ? pointColorHex(pc.color) || pc.color : color;
        const k = strokes.length;
        pushSplit(o.id, o.kind, lerp(o.a, o.b, pc.t0), lerp(o.a, o.b, pc.t1), c, pc.color && !hide ? paintedW : w, o.step, ownerOcc(o.part));
        if (hide) ghostFrom(k);
      }
    }
    const a = P(o.a);
    const b = P(o.b);
    if (o.arrow && (!o.concealed || opts.showHidden)) {
      // Стрелка вектора и оси — постоянного размера на экране, всегда сплошная.
      const L = Math.hypot(b.x - a.x, b.y - a.y);
      const head = Math.min(o.kind === 'axis' ? 9 : 11, L * 0.45);
      for (const sg of L > 3 ? [1, -1] : []) {
        const ang = Math.atan2(a.y - b.y, a.x - b.x) + sg * 0.38;
        strokes.push({
          id: `${o.id}#arrow${strokes.length}`, objId: o.id, kind: 'dim',
          x1: b.x, y1: b.y, x2: b.x + head * Math.cos(ang), y2: b.y + head * Math.sin(ang),
          hidden: false, color, width: w, step: o.step, ...(o.concealed ? { ghost: true } : {}),
        });
      }
    }
    if (o.noPick) continue;
    hitLines.push({ id: o.id, kind: o.kind, ref: o.ref, x1: a.x, y1: a.y, x2: b.x, y2: b.y, a3: o.a, b3: o.b, p: o.p, u: o.u });
  }
  // Тело вращения: окружности оснований (экватор) — по рёбрам многогранника,
  // видимость как у рёбер; контур под ракурс — всегда виден своим телом.
  if (geometry.curves) {
    for (const curve of geometry.curves) {
      const cv = bodyHidden(curve.part) ? curve.coincident?.find((c) => !bodyHidden(c.part)) : curve;
      if (!cv) continue;
      const occ = ownerOcc(cv.part);
      const ref = cv.center ? [cv.center] : null;
      cv.pts.forEach((A, i) => {
        pushSplit(`curve:${cv.id}`, 'edge', A, cv.pts[(i + 1) % cv.pts.length], STEREO_COLORS.edge, WIDTH.edge, -1, occ, ref);
      });
    }
  }
  for (const circle of model.circles || []) {
    circle.pts.forEach((a, i) => {
      pushSplit(circle.id, 'circle', a, circle.pts[(i + 1) % circle.pts.length], STEREO_COLORS.construct, WIDTH.segment, circle.step, body, circle.id);
    });
  }
  if (geometry.silhouette && (geometry.parts || !bodyHidden())) {
    const others = { ...body, faces: [], sphere: null, cells: null, curves: null };
    geometry.silhouette(toViewer).forEach((s, i) => {
      if (bodyHidden(s.part)) return;
      // У группы контур части закрывают другие части, но не она сама
      const [A, B] = s.seg || s;
      const occ = s.seg ? groupOccluder(body, { exclude: s.part }) : others;
      pushSplit(`sil:${i}`, 'edge', A, B, STEREO_COLORS.edge, WIDTH.edge, -1, occ);
    });
  }

  // Отметка уровня жидкости — кольцо целиком пунктиром (как на рисунках
  // задач: «уровень поднимется до…»), без заливки.
  for (const pg of model.polys) {
    if (pg.kind !== 'levelMark') continue;
    const color = pointColorHex(pg.color) || pg.color || STEREO_COLORS.section;
    const k = strokes.length;
    pg.pts.forEach((A, i) => {
      const B = pg.pts[(i + 1) % pg.pts.length];
      if (len(sub(B, A)) > 1e-9) pushSplit(`${pg.id}:e${i}`, 'section', A, B, color, WIDTH.section, pg.step);
    });
    for (let i = k; i < strokes.length; i += 1) strokes[i].hidden = true;
  }

  for (const pg of model.polys) {
    if (pg.kind !== 'section' && pg.kind !== 'water' && pg.kind !== 'sheet') continue;
    const color = pointColorHex(pg.color) || pg.color || (pg.kind === 'sheet' ? STEREO_COLORS.edge : STEREO_COLORS.section);
    pg.pts.forEach((A, i) => {
      const B = pg.pts[(i + 1) % pg.pts.length];
      if (len(sub(B, A)) < 1e-9 || pg.skip?.includes(i)) return;
      pushSplit(`${pg.id}:e${i}`, pg.kind === 'sheet' ? 'sheet' : 'section', A, B, color, pg.kind === 'sheet' ? WIDTH.ext : WIDTH.section, pg.step);
    });
  }

  // Знаки прямого угла — два коротких штриха у основания перпендикуляра.
  // Кликом не выбираются (в hitLines не идут). Пометки (знак и дуги) всегда
  // сплошные, даже за телом: пунктир на штрихе в пару миллиметров — пустота.
  // Размер пометки в плоскости (d1, d2), чтобы на экране она занимала
  // площадь px × px: плоскость, видная почти с ребра (основание призмы при
  // малом наклоне), сплющивает квадратик в полоску — тогда он растёт, но
  // длинная сторона на экране не больше 2·px.
  const markLength = (at, d1, d2, px) => {
    const o = P(at);
    const p1 = P(addVec(at, d1));
    const p2 = P(addVec(at, d2));
    const ax = p1.x - o.x; const ay = p1.y - o.y;
    const bx = p2.x - o.x; const by = p2.y - o.y;
    const area = Math.abs(ax * by - ay * bx);
    const longest = Math.max(Math.hypot(ax, ay), Math.hypot(bx, by), 1e-9);
    const byArea = area > 1e-9 ? px / Math.sqrt(area) : Infinity;
    return Math.min(byArea, (2.4 * px) / longest);
  };
  for (const mk of model.marks || []) {
    const color = pointColorHex(mk.color) || mk.color || STEREO_COLORS.construct;
    const m = Math.min(mk.cap ?? Infinity, markLength(mk.at, norm(mk.a), norm(mk.b), RIGHT_MARK_PX));
    const a = mul(norm(mk.a), m);
    const b = mul(norm(mk.b), m);
    const onPerp = addVec(mk.at, a);
    const corner = addVec(onPerp, b);
    pushSplit(mk.id, 'mark', onPerp, corner, color, WIDTH.mark, mk.step);
    pushSplit(mk.id, 'mark', corner, addVec(mk.at, b), color, WIDTH.mark, mk.step);
  }

  // Дуги углов — ломаной из коротких штрихов (видимость — по каждому).
  // Несколько дуг (равные углы) — внутрь; подпись (α) — за дугой по
  // биссектрисе, на постоянном расстоянии в пикселях.
  const angleTexts = [];
  for (const arc of model.arcs || []) {
    const e1 = norm(arc.u);
    const e2 = norm(sub(arc.v, mul(e1, dot(arc.v, e1))));
    const ar = { ...arc, r: Math.min(arc.cap ?? Infinity, markLength(arc.at, e1, e2, ARC_PX)) };
    const theta = Math.acos(Math.max(-1, Math.min(1, dot(e1, norm(ar.v)))));
    const color = pointColorHex(ar.color) || ar.color || STEREO_COLORS.construct;
    const N = 14;
    const count = ar.right ? 0 : Math.min(3, Math.max(1, ar.count || 1));
    for (let c = 0; c < count; c++) {
      const r = ar.r * (1 - 0.22 * c);
      const at = (t) => addVec(ar.at, addVec(mul(e1, r * Math.cos(t)), mul(e2, r * Math.sin(t))));
      for (let k = 0; k < N; k++) {
        pushSplit(`${ar.id}${c || ''}`, 'mark', at((theta * k) / N), at((theta * (k + 1)) / N), color, WIDTH.mark, ar.step);
      }
    }
    if (ar.label) {
      const bis = norm(addVec(e1, norm(ar.v)));
      const v0 = P(ar.at);
      const v1 = P(addVec(ar.at, mul(bis, ar.right ? ar.r * 0.7 : ar.r)));
      const dx = v1.x - v0.x;
      const dy = v1.y - v0.y;
      const dl = Math.hypot(dx, dy) || 1;
      // высокой подписи (дробь) — дальше от дуги
      const tb = texBox(ar.label, 0, 0, LABEL_SIZE - 1);
      const gap = 11 + Math.max(0, tb.h - 18) / 2 + Math.max(0, tb.w - 14) * 0.25;
      angleTexts.push({
        id: `${ar.id}:t`, ...texBox(ar.label, v1.x + (dx / dl) * gap, v1.y + (dy / dl) * gap, LABEL_SIZE - 1),
        text: ar.label, step: ar.step, color: pointColorHex(ar.color) || ar.color || null,
      });
    }
  }

  // Подписи длин. Размерная стрелка — до подписей точек (буквы её обходят),
  // текст — после (обходит и буквы). Сторона — снаружи тела (от центра
  // чертежа), если там не тесно.
  const c2 = P(model.center);
  const nearStroke = (x, y, lim) => {
    let cost = 0;
    for (const s of strokes) {
      const dd = segDist(x, y, s.x1, s.y1, s.x2, s.y2);
      if (dd < lim) cost += (s.hidden ? 2 : 4) * (1 + (lim - dd) / lim);
    }
    return cost;
  };
  const lengthPlans = [];
  for (const lm of model.lengthMarks || []) {
    const A = P(lm.a);
    const B = P(lm.b);
    const color = pointColorHex(lm.color) || lm.color || null;
    let dx = B.x - A.x;
    let dy = B.y - A.y;
    const L = Math.hypot(dx, dy);
    if (L < 1e-6) { dx = 1; dy = 0; } else { dx /= L; dy /= L; }
    const nx = -dy;
    const ny = dx;
    const M = { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 };
    const outward = (M.x - c2.x) * nx + (M.y - c2.y) * ny;
    const plan = { lm, A, B, L, d: { x: dx, y: dy }, n: { x: nx, y: ny }, M, outward, color, side: null };
    if (lm.dim && L > 6) {
      const OFF = 16;
      let best = null;
      for (const s of [1, -1]) {
        let cost = -2 * Math.sign(outward) * s * Math.min(1, Math.abs(outward) / 20);
        for (let k = 0; k <= 6; k++) {
          const t = k / 6;
          cost += nearStroke(A.x + (B.x - A.x) * t + nx * s * OFF, A.y + (B.y - A.y) * t + ny * s * OFF, 5);
        }
        if (!best || cost < best.cost) best = { cost, s };
      }
      const s = best.s;
      plan.side = s;
      const ox = nx * s;
      const oy = ny * s;
      const lineColor = color || STEREO_COLORS.construct;
      const push = (x1, y1, x2, y2, w = 1.05) => strokes.push({
        id: `${lm.id}#dim${strokes.length}`, objId: lm.id, kind: 'dim',
        x1, y1, x2, y2, hidden: false, color: lineColor, width: w, step: lm.step,
      });
      const a1 = { x: A.x + ox * OFF, y: A.y + oy * OFF };
      const b1 = { x: B.x + ox * OFF, y: B.y + oy * OFF };
      // выносные линии — от отрезка с зазором и чуть за размерную
      push(A.x + ox * 3, A.y + oy * 3, a1.x + ox * 4, a1.y + oy * 4, 0.8);
      push(B.x + ox * 3, B.y + oy * 3, b1.x + ox * 4, b1.y + oy * 4, 0.8);
      push(a1.x, a1.y, b1.x, b1.y);
      // стрелки на концах: острие на выносной линии
      const head = Math.min(7, L / 3);
      const wing = (tip, dirx, diry) => {
        for (const sg of [1, -1]) {
          const c = Math.cos(0.42);
          const sn = Math.sin(0.42) * sg;
          const wx = dirx * c - diry * sn;
          const wy = dirx * sn + diry * c;
          push(tip.x, tip.y, tip.x + wx * head, tip.y + wy * head);
        }
      };
      wing(a1, dx, dy);
      wing(b1, -dx, -dy);
      plan.M = { x: (a1.x + b1.x) / 2, y: (a1.y + b1.y) / 2 };
      plan.gap = 3;
    }
    lengthPlans.push(plan);
  }

  // Подпись листа (α) — у ближнего правого угла, внутри.
  for (const pg of model.polys) {
    if (pg.kind !== 'sheet' || !pg.label) continue;
    const c = P(pg.pts.reduce((acc, q) => addVec(acc, mul(q, 1 / pg.pts.length)), { x: 0, y: 0, z: 0 }));
    const corner = P(pg.pts[1]);
    angleTexts.push({
      id: `${pg.id}:t`, ...texBox(pg.label, corner.x + (c.x - corner.x) * 0.12, corner.y + (c.y - corner.y) * 0.12, LABEL_SIZE - 1),
      text: pg.label, step: pg.step, color: pointColorHex(pg.color) || null,
    });
  }

  // Надписи (шаг «текст») в точке пространства — сразу; «у точки» — после
  // букв (placeNearTexts), чтобы не налезть на них.
  const nearTexts = [];
  for (const t of model.texts || []) {
    const color = pointColorHex(t.color) || t.color || null;
    if (t.near || t.around || t.patch || t.along) { nearTexts.push({ t, color }); continue; }
    const p = P(t.pos);
    angleTexts.push({ id: `${t.id}:txt`, ...texBox(t.text, p.x, p.y, LENGTH_SIZE), text: t.text, step: t.step, color });
  }

  // Точки.
  const dots = [];
  for (const name of model.pointOrder) {
    const pt = model.points[name];
    if (pt.alias) continue;
    if (pt.kind === 'vertex' && bodyHidden(pt.part)) continue;
    if (pt.concealed && !opts.showHidden) continue;
    const s = P(pt.pos);
    dots.push({
      // label — буква, если в кадре несколько таких точек (копии на развёртке)
      name, ...(pt.label ? { label: pt.label } : {}), x: s.x, y: s.y, vertex: pt.kind === 'vertex', step: pt.step,
      hidden: isPointHidden(pt.part != null ? ownerOcc(pt.part) : body, pt.pos, toViewer),
      color: pointColorHex(pt.color), ghost: !!pt.concealed, ...(pt.coords && !pt.concealed ? { coords: pt.coords } : {}),
    });
  }
  const placed = placeLabels(dots, strokes, c2, angleTexts, !!camera?.school);
  const labels = placed.filter((l) => !l.coords);
  for (const l of placed) {
    if (l.coords) angleTexts.push({ id: `${l.name}:xyz`, x: l.x, y: l.y, w: l.w, h: l.h, by: l.by, size: l.size, text: l.tex, step: l.step, color: l.color, halo: true });
  }

  // Надпись у точки: 8 сторон, как у буквы; штраф — чужие буквы, линии и
  // точки, поощрение — сторона от центра чертежа.
  for (const { t, color } of nearTexts) {
    const p = P(t.pos);
    const b0 = texBox(t.text, 0, 0, LENGTH_SIZE);
    const away = { x: p.x - c2.x, y: p.y - c2.y };
    const al = Math.hypot(away.x, away.y) || 1;
    const boxes = [
      ...labels.map((l) => { const b = labelBox(l.name); return { x: l.x, y: l.y, w: b.w, h: b.h }; }),
      ...angleTexts.map((a) => ({ x: a.x, y: a.y, w: a.w, h: a.h })),
    ];
    // Уравнение плоскости — на самой плоскости (середина и к углам), остальное
    // — вокруг своей точки.
    // координаты вектора — вдоль стрелки с любой стороны.
    const spots = t.along ? alongSpots(t.along.map(P), b0) : t.patch
      ? [
        { cx: p.x, cy: p.y, cost: 0 },
        ...t.patch.map(P).flatMap((q) => {
          const d = { x: q.x - p.x, y: q.y - p.y };
          const dl = Math.hypot(d.x, d.y) || 1;
          const r = 8 + (Math.abs(d.x) / dl) * b0.w / 2 + (Math.abs(d.y) / dl) * b0.h / 2;
          return [
            { cx: p.x + d.x / 2, cy: p.y + d.y / 2, cost: 2 },
            { cx: q.x + (d.x / dl) * r, cy: q.y + (d.y / dl) * r, cost: 8 }, // снаружи у вершины
          ];
        }),
      ]
      : Array.from({ length: 8 }, (_, k) => {
        const a = (k * Math.PI) / 4;
        const dir = { x: Math.cos(a), y: -Math.sin(a) };
        const r = 10 + Math.abs(dir.x) * b0.w / 2 + Math.abs(dir.y) * b0.h / 2;
        return { cx: p.x + dir.x * r, cy: p.y + dir.y * r, cost: -3 * ((dir.x * away.x + dir.y * away.y) / al) };
      });
    const probes = b0.w > 40 ? [-0.4, -0.2, 0, 0.2, 0.4] : [0];
    let best = null;
    for (const { cx, cy, cost } of spots) {
      let score = cost;
      for (const q of boxes) {
        const ox = Math.max(0, Math.min(cx + b0.w / 2, q.x + q.w / 2) - Math.max(cx - b0.w / 2, q.x - q.w / 2));
        const oy = Math.max(0, Math.min(cy + b0.h / 2, q.y + q.h / 2) - Math.max(cy - b0.h / 2, q.y - q.h / 2));
        if (ox > 0 && oy > 0) score += 20 + (ox * oy) / 10;
      }
      for (const k of probes) score += nearStroke(cx + k * b0.w, cy, Math.min(b0.w, b0.h) / 2 + 2) / (probes.length > 1 ? 2 : 1);
      if (!best || score < best.score) best = { score, cx, cy };
    }
    angleTexts.push({
      id: `${t.id}:txt`, ...texBox(t.text, best.cx, best.cy, LENGTH_SIZE), text: t.text, step: t.step, color, ...(t.near ? {} : { halo: true }),
    });
  }

  const lengthTexts = [];
  const taken = [
    ...labels.map((l) => { const b = labelBox(l.name); return { x: l.x, y: l.y, w: b.w, h: b.h }; }),
    ...angleTexts.map((t) => ({ x: t.x, y: t.y, w: t.w, h: t.h })),
  ];
  for (const pl of lengthPlans) {
    const mb = texBox(pl.lm.text, 0, 0, LENGTH_SIZE);
    const w = mb.w + 2;
    const h = Math.max(15, mb.h);
    const ext = Math.abs(pl.n.x) * (w / 2) + Math.abs(pl.n.y) * (h / 2);
    const sides = pl.side ? [pl.side] : [1, -1];
    const shiftMax = Math.min(0.3 * pl.L, 40);
    let best = null;
    for (const s of sides) {
      for (const sh of [0, 0.5, -0.5, 1, -1]) {
        const along = sh * shiftMax;
        const gap = pl.gap ?? 5;
        const cx = pl.M.x + pl.d.x * along + pl.n.x * s * (gap + ext);
        const cy = pl.M.y + pl.d.y * along + pl.n.y * s * (gap + ext);
        let score = Math.abs(sh) * 2.5;
        if (!pl.side) score -= 3 * Math.sign(pl.outward) * s * Math.min(1, Math.abs(pl.outward) / 20);
        for (const p of taken) {
          const ox = Math.max(0, Math.min(cx + w / 2, p.x + p.w / 2) - Math.max(cx - w / 2, p.x - p.w / 2));
          const oy = Math.max(0, Math.min(cy + h / 2, p.y + p.h / 2) - Math.max(cy - h / 2, p.y - p.h / 2));
          if (ox > 0 && oy > 0) score += 20 + (ox * oy) / 10;
        }
        score += nearStroke(cx, cy, Math.min(w, h) / 2 + 1.5);
        for (const d of dots) {
          if (Math.abs(d.x - cx) < w / 2 + 3 && Math.abs(d.y - cy) < h / 2 + 3) score += 12;
        }
        if (!best || score < best.score) best = { score, cx, cy };
      }
    }
    taken.push({ x: best.cx, y: best.cy, w, h });
    lengthTexts.push({
      id: `${pl.lm.id}:len`, ...texBox(pl.lm.text, best.cx, best.cy, LENGTH_SIZE), text: pl.lm.text,
      runs: lengthTextRuns(pl.lm.text), step: pl.lm.step, color: pl.color,
    });
  }

  // Грани — для выбора кликом (передние первыми).
  const faces = geometry.faces.filter((f) => !bodyHidden(f.part)).map((f) => ({
    id: f.id,
    verts: f.verts,
    pts: (f.pts3 || f.verts.map((v) => body.vertices[v])).map(P),
    front: isFaceFront(f, toViewer),
    ...(f.surface ? { surface: f.surface, center: f.center } : {}),
  }));

  continueDashes(strokes);
  return {
    width, height, scale: pr.scale, project: pr.project, unproject: pr.unproject,
    polys, strokes, dots, labels, angleTexts, lengthTexts,
    hits: { lines: hitLines, faces, points: dots },
    lastStep: opts.lastStep ?? null,
  };
}

// --- выбор объекта под курсором ------------------------------------------------

/** Ближайшая точка в пределах tol пикселей. */
export function pickPoint(frame, x, y, tol = 12) {
  let best = null;
  for (const d of frame.hits.points) {
    const dd = Math.hypot(d.x - x, d.y - y);
    if (dd <= tol && (!best || dd < best.d)) best = { d: dd, name: d.name };
  }
  return best?.name || null;
}

/** Места подписи вдоль отрезка: у середины и ближе к концам, с обеих сторон. */
function alongSpots([a, b], box) {
  const d = { x: b.x - a.x, y: b.y - a.y };
  const L = Math.hypot(d.x, d.y) || 1;
  const n = { x: -d.y / L, y: d.x / L };
  const gap = 5 + Math.abs(n.x) * (box.w / 2) + Math.abs(n.y) * (box.h / 2);
  return [0.5, 0.65, 0.35, 0.8, 0.2, 0.95].flatMap((t, i) => [1, -1].map((s) => ({
    cx: a.x + d.x * t + n.x * s * gap, cy: a.y + d.y * t + n.y * s * gap, cost: i * 0.8,
  })));
}

/**
 * Ближайшая линия; t — доля вдоль её 3D-отрезка (проекция параллельная,
 * поэтому доля на экране и в пространстве совпадает).
 */
export function pickLine(frame, x, y, tol = 9) {
  let best = null;
  for (const l of frame.hits.lines) {
    const dx = l.x2 - l.x1;
    const dy = l.y2 - l.y1;
    const L = dx * dx + dy * dy;
    if (L < 1e-6) continue;
    const t = Math.max(0, Math.min(1, ((x - l.x1) * dx + (y - l.y1) * dy) / L));
    const dd = Math.hypot(x - (l.x1 + dx * t), y - (l.y1 + dy * t));
    if (dd <= tol && (!best || dd < best.d)) best = { d: dd, line: l, t };
  }
  if (!best) return null;
  const { line, t } = best;
  const pos = lerp(line.a3, line.b3, t);
  return { line, t, pos, distance: best.d };
}

/** Окружность под курсором по её проекции, включая пунктирные дуги. */
export function pickCircleTarget(frame, x, y, tol = 6, includeBody = false) {
  let best = null;
  for (const s of frame.strokes) {
    if (s.kind !== 'circle' && !(includeBody && s.circleRef)) continue;
    const d = segDist(x, y, s.x1, s.y1, s.x2, s.y2);
    if (d <= tol && (!best || d < best.distance)) best = { id: s.objId, ref: s.circleRef, distance: d };
  }
  return best;
}

export function pickCircle(frame, x, y, tol = 6) {
  return pickCircleTarget(frame, x, y, tol)?.id || null;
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

/** Сечение/плоскость/закраска под курсором (верхняя — нарисованная последней). */
export function pickPoly(frame, x, y) {
  for (let i = frame.polys.length - 1; i >= 0; i--) {
    const pg = frame.polys[i];
    if (pg.pts?.length >= 3 && pointInPoly(x, y, pg.pts)) return pg;
  }
  return null;
}

/** Грань под курсором: передняя, если есть; иначе задняя. */
export function pickFace(frame, x, y, { back = false } = {}) {
  const hits = frame.hits.faces.filter((f) => pointInPoly(x, y, f.pts));
  if (!hits.length) return null;
  const front = hits.filter((f) => f.front);
  const backs = hits.filter((f) => !f.front);
  if (back && backs.length) return backs[0];
  return (front[0] || backs[0]) ?? null;
}

// --- SVG-строка (печать, самопроверка) ------------------------------------------

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** Подпись кадра (угол, длина, надпись) — SVG формулы; её же рисует холст. */
export function stereoTexSvg(t, { mono = false, halo = false } = {}) {
  const color = t.color && !mono ? t.color : STEREO_COLORS.label;
  return drawingLabelSvg(t.text, t.x, t.by ?? t.y + 5, { size: t.size || LENGTH_SIZE, color, halo });
}

/** Габариты нарисованного (линии, точки, подписи) с полем 8 px. */
export function contentBox(frame, pad = 8) {
  let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
  const add = (x, y) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); };
  for (const s of frame.strokes) { if (!s.ghost) { add(s.x1, s.y1); add(s.x2, s.y2); } }
  for (const d of frame.dots) { add(d.x - 5, d.y - 5); add(d.x + 5, d.y + 5); }
  for (const l of frame.labels) {
    const w = 10 * l.base.length + 7 * l.sub.length;
    add(l.x - w / 2 - 2, l.y - 11);
    add(l.x + w / 2 + 2, l.y + 10);
  }
  for (const t of [...(frame.angleTexts || []), ...(frame.lengthTexts || [])]) {
    const w = t.w ?? 9 * String(t.text).length;
    const h = t.h ?? 16;
    add(t.x - w / 2 - 2, t.y - h / 2 - 3);
    add(t.x + w / 2 + 2, t.y + h / 2 + 3);
  }
  if (!Number.isFinite(x0)) return null;
  return { x: x0 - pad, y: y0 - pad, w: x1 - x0 + 2 * pad, h: y1 - y0 + 2 * pad };
}

/**
 * SVG-строка кадра.
 * @param opts.background — белый фон (для файла); в тексте задачи — прозрачный
 * @param opts.responsive — ширина 100 % с потолком maxWidth (блок в задаче/теории)
 * @param opts.mono       — только чёрная краска (печатный стек Lemma): линии
 *                          чёрные, заливки — светло-серые
 * @param opts.crop       — обрезать по содержимому (чертёж в задаче без пустых полей)
 * @param opts.unitsPerMm — размер на бумаге: ширина и высота в мм (единиц
 *   кадра на миллиметр); чертёж не растягивается по контейнеру
 */
export function stereoSvgString(frame, opts = {}) {
  const { background = true, responsive = false, mono = false, crop = false } = opts;
  const ink = (c) => (mono ? '#000000' : c);
  const parts = [];
  let vb = { x: 0, y: 0, w: frame.width, h: frame.height };
  if (crop) {
    const b = contentBox(frame);
    if (b) vb = b;
  }
  const maxWidth = Math.round(opts.maxWidth || vb.w);
  const k = opts.unitsPerMm;
  const size = k
    ? `width="${(vb.w / k).toFixed(2)}mm" height="${(vb.h / k).toFixed(2)}mm" style="width:${(vb.w / k).toFixed(2)}mm;max-width:100%;height:auto;display:block;margin:0 auto"`
    : responsive
      ? `width="100%" style="max-width:${maxWidth}px;height:auto;display:block;margin:0 auto"`
      : `width="${Math.round(vb.w)}" height="${Math.round(vb.h)}"`;
  parts.push(`<svg xmlns="http://www.w3.org/2000/svg" class="stereo-svg" ${size} viewBox="${vb.x.toFixed(1)} ${vb.y.toFixed(1)} ${vb.w.toFixed(1)} ${vb.h.toFixed(1)}">`);
  if (background) parts.push(`<rect x="${vb.x.toFixed(1)}" y="${vb.y.toFixed(1)}" width="${vb.w.toFixed(1)}" height="${vb.h.toFixed(1)}" fill="#ffffff"/>`);
  for (const pg of frame.polys) {
    const fill = mono ? '#000000' : pg.fill;
    const op = mono ? Math.min(0.14, pg.opacity * 0.45) : pg.opacity;
    parts.push(`<polygon points="${pg.points}" fill="${esc(fill)}" fill-opacity="${op}" stroke="none"/>`);
  }
  const line = (s) => {
    const w = (s.hidden ? s.width * 0.8 : s.width) * (mono && s.kind !== 'edge' && s.kind !== 'section' && s.kind !== 'mark' ? 0.85 : 1);
    return `<line x1="${s.x1.toFixed(2)}" y1="${s.y1.toFixed(2)}" x2="${s.x2.toFixed(2)}" y2="${s.y2.toFixed(2)}" stroke="${esc(ink(s.color))}" stroke-width="${w.toFixed(2)}" stroke-linecap="round"${s.hidden && s.kind !== 'mark' ? ` stroke-dasharray="${DASH}"${s.dashOffset ? ` stroke-dashoffset="${s.dashOffset}"` : ''}` : ''}/>`;
  };
  for (const s of frame.strokes) if (s.hidden && !s.ghost) parts.push(line(s));
  for (const s of frame.strokes) if (!s.hidden && !s.ghost) parts.push(line(s));
  for (const d of frame.dots) {
    if (d.ghost) continue;
    // Выделенная точка: цветом, а в ч/б — крупнее, с белым ободком.
    const r = d.color ? (mono ? 4.4 : 4) : d.vertex ? 2.4 : 3.2;
    const fill = d.color && !mono ? d.color : STEREO_COLORS.point;
    const ring = d.color ? ' stroke="#ffffff" stroke-width="1.2"' : '';
    parts.push(`<circle cx="${d.x.toFixed(2)}" cy="${d.y.toFixed(2)}" r="${r}" fill="${fill}"${ring}/>`);
  }
  for (const t of [...(frame.angleTexts || []), ...(frame.lengthTexts || [])]) {
    parts.push(stereoTexSvg(t, { mono, halo: !!t.halo }));
  }
  for (const l of frame.labels) {
    if (l.ghost) continue;
    parts.push(
      `<text x="${l.x.toFixed(2)}" y="${(l.y + 5).toFixed(2)}" text-anchor="middle" font-family="${LABEL_FONT}" font-style="italic" font-size="${LABEL_SIZE}"${l.color && mono ? ' font-weight="bold"' : ''} fill="${l.color && !mono ? l.color : STEREO_COLORS.label}">${esc(l.base)}${l.sub ? `<tspan dy="4" font-size="11">${esc(l.sub)}</tspan>` : ''}</text>`,
    );
  }
  parts.push('</svg>');
  return parts.join('');
}

