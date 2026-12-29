// «Двусторонний лист»: сколько места у задания, какой величины чертёж и с какой
// стороны на него смотрят. Чистые правила; кнопки и границы — WorkTwoSidedPrint.
//
// В раскладке работы (works.print_layout):
//   items[номер]  = { wide, area, h, room } — во всю ширину; высота ряда, мм;
//                   высота чертежа, мм; доля свободного места;
//   sections[i]   = { …, size, below, room } — чертёж рядом со списком: высота, мм,
//                   и «под списком»; доля свободного места раздела;
//   views[цель]   = 'school' | 'own' | { yaw, pitch } — ракурс во всех вариантах,
//   views['6:11'] — то же только в варианте 6. Цель: номер пункта или «s0» —
//                   чертёж рядом со списком раздела 0.
// Размеры и место — одни на все варианты: листы у класса одинаковые.

export const ROOM_MIN = 24; // = min-height .tss-room
export const ROW_MIN = 20;
export const FIGURE_MIN = 20;

const finite = (value, min, max) => {
  const n = typeof value === 'number' ? value : NaN;
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : null;
};
const round = (n, k = 10) => Math.round(n * k) / k;
const clean = (obj) => Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== null && v !== false && v !== undefined));
const plainObject = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});

/* ── Чтение сохранённого ──────────────────────────────────────────────────── */

export function normalizeItems(raw) {
  return Object.fromEntries(Object.entries(plainObject(raw)).map(([no, it]) => [no, clean({
    wide: it?.wide === true,
    area: finite(it?.area, ROW_MIN, 270),
    h: finite(it?.h, FIGURE_MIN, 270),
    room: finite(it?.room, 0, 100),
  })]).filter(([no, it]) => /^\d+$/.test(no) && Object.keys(it).length));
}

export function normalizeView(raw) {
  if (raw === 'school' || raw === 'own') return raw;
  const yaw = finite(raw?.yaw, -360, 720);
  const pitch = finite(raw?.pitch, -10, 90);
  return yaw === null || pitch === null ? null : { yaw: Math.round(((yaw % 360) + 360) % 360), pitch: Math.round(pitch) };
}

export const normalizeViews = (raw) => Object.fromEntries(Object.entries(plainObject(raw))
  .map(([key, v]) => [key, normalizeView(v)]).filter(([key, v]) => v && /^(?:[^:]+:)?(?:\d+|s\d+)$/.test(key)));

export const normalizeSectionPlace = (raw) => clean({
  size: finite(raw?.size, FIGURE_MIN, 160), below: raw?.below === true, room: finite(raw?.room, 0, 100),
});

/* ── Ракурсы ──────────────────────────────────────────────────────────────── */

const ownKey = (number, target) => `${number}:${target}`;
const sameView = (a, b) => a === b || (typeof a === 'object' && typeof b === 'object' && a.yaw === b.yaw && a.pitch === b.pitch);

/** Ракурс чертежа: свой у варианта → общий для пункта → общий для листа. */
export const viewOf = (layout, number, target) => layout.views?.[ownKey(number, target)] ?? layout.views?.[target] ?? layout.view;
export const hasOwnView = (layout, number, target) => !!layout.views?.[ownKey(number, target)];

/** Варианты, где у этого чертежа свой ракурс. */
export const ownViewNumbers = (layout, target) => Object.keys(layout.views || {})
  .filter((k) => k.endsWith(`:${target}`)).map((k) => k.slice(0, -String(target).length - 1));

/** Свой ракурс варианта убрать — снова общий. */
export function dropOwnView(layout, number, target) {
  const views = { ...layout.views };
  delete views[ownKey(number, target)];
  return { ...layout, views };
}

/** only — только в этом варианте; иначе во всех, кроме тех, где ракурс свой. */
export function setView(layout, { number, target, only }, value) {
  const view = normalizeView(value);
  if (!view) return layout;
  const { views } = only ? layout : dropOwnView(layout, number, target);
  const next = { ...views };
  const key = only ? ownKey(number, target) : String(target);
  const common = only ? next[target] ?? layout.view : layout.view;
  if (sameView(view, common)) delete next[key]; else next[key] = view;
  return { ...layout, views: next };
}

/* ── Ряды и место ─────────────────────────────────────────────────────────── */

/** Пункты сетки → ряды: по два, «во всю ширину» и оставшийся без пары — отдельно. */
export function packRows(items, places = {}) {
  const rows = [];
  let open = null;
  items.forEach((it) => {
    if (places[it.no]?.wide) { rows.push([it.no]); open = null; } else if (open) { open.push(it.no); open = null; } else { open = [it.no]; rows.push(open); }
  });
  return rows;
}

/** Заданная высота ряда или null — делить свободное. */
export const rowArea = (row, places = {}) => {
  const set = row.map((no) => places[no]?.area).filter(Boolean);
  return set.length ? Math.max(...set) : null;
};

const sectionRoom = (section, place) => (place.kind === 'work' ? place.room ?? Math.max(1, section.items.length) : 0);
const itemRoom = (layout, no) => layout.items?.[no]?.room ?? 1;

/** Доля свободного места раздела на стороне (flex-grow). */
export const sectionGrow = (section, place, layout) => (place.kind === 'each'
  ? section.items.reduce((sum, it) => sum + itemRoom(layout, it.no), 0) || 1 : sectionRoom(section, place) || 1);

/** Доля пункта внутри раздела «Место после каждого пункта»; сумма долей не меньше 1. */
export const entryGrow = (section, layout, no) => {
  const sum = section.items.reduce((s, it) => s + itemRoom(layout, it.no), 0);
  return sum ? (itemRoom(layout, no) / sum) * section.items.length : 1;
};

/**
 * Что на стороне занимает место, сверху вниз: 'room' — место для решения,
 * 'row' — ряд сетки с чертежами. Между соседями стоит граница, которую двигают.
 * @param sections — sideSections(...) с номером раздела index
 */
export function sideBlocks(sections, layout) {
  return sections.flatMap(({ section, place, index }) => {
    if (place.kind === 'work') return [{ type: 'room', key: `s${index}`, weight: sectionRoom(section, place) }];
    if (place.kind === 'each') return section.items.map((it) => ({ type: 'room', key: String(it.no), weight: itemRoom(layout, it.no) }));
    if (place.kind === 'grid') return packRows(section.items, layout.items).map((nos) => ({ type: 'row', key: String(nos[0]), nos }));
    return [];
  });
}

/** Граница под блоком i: есть у всех, кроме последнего; у него — если места для решения на стороне нет. */
export const hasBoundary = (blocks, i) => i < blocks.length - 1 || (blocks[i]?.type === 'row' && !blocks.some((b) => b.type === 'room'));

const least = (block) => (block.type === 'room' ? ROOM_MIN : ROW_MIN);

/**
 * Насколько можно сдвинуть границу под блоком i: [вверх (≤0), вниз (≥0)], мм.
 * spare — сколько ещё можно отдать рядам, чтобы влез каждый вариант.
 */
export function boundaryLimits(blocks, heights, i, spare) {
  const a = blocks[i];
  const b = blocks[i + 1];
  let up = Math.max(0, heights[i] - least(a));
  let down = b ? Math.max(0, heights[i + 1] - least(b)) : Math.max(0, spare);
  if (b && a.type !== b.type) {
    if (a.type === 'row') down = Math.min(down, Math.max(0, spare)); else up = Math.min(up, Math.max(0, spare));
  }
  return [up ? -up : 0, down];
}

const patchItems = (layout, patches) => {
  const items = { ...layout.items };
  Object.entries(patches).forEach(([no, p]) => { items[no] = clean({ ...items[no], ...p }); });
  return { ...layout, items };
};

/** Высоты рядов — в раскладку (все ряды стороны сразу: авто рядом с заданным «прыгало» бы). */
function writeRows(layout, blocks, heights) {
  const patches = {};
  blocks.forEach((b, i) => { if (b.type === 'row') b.nos.forEach((no) => { patches[no] = { area: round(heights[i]) }; }); });
  return patchItems(layout, patches);
}

/** Сдвинуть границу под блоком i на delta мм (вниз — плюс). */
export function moveBoundary(layout, blocks, heights, i, delta, spare) {
  const [up, down] = boundaryLimits(blocks, heights, i, spare);
  const d = Math.min(down, Math.max(up, delta));
  if (Math.abs(d) < 0.05) return layout;
  const next = heights.map((h, k) => (k === i ? h + d : k === i + 1 ? h - d : h));
  let out = [blocks[i], blocks[i + 1]].some((b) => b?.type === 'row') ? writeRows(layout, blocks, next) : layout;

  const rooms = blocks.map((b, k) => ({ ...b, extra: Math.max(0, next[k] - ROOM_MIN) })).filter((b) => b.type === 'room');
  const extra = rooms.reduce((s, r) => s + r.extra, 0);
  if (rooms.length < 2 || extra < 1) return out;
  const total = Math.max(rooms.length, rooms.reduce((s, r) => s + r.weight, 0));
  const patches = {};
  const sections = [...out.sections];
  rooms.forEach((r) => {
    const room = round((total * r.extra) / extra, 100);
    if (r.key.startsWith('s')) { const k = Number(r.key.slice(1)); sections[k] = { ...sections[k], room }; } else patches[r.key] = { room };
  });
  out = patchItems({ ...out, sections }, patches);
  return out;
}

/** Место на стороне — снова поровну. */
export function resetSide(layout, blocks) {
  const patches = {};
  const sections = [...layout.sections];
  blocks.forEach((b) => {
    if (b.type === 'row') b.nos.forEach((no) => { patches[no] = { area: null }; });
    else if (b.key.startsWith('s')) { const k = Number(b.key.slice(1)); sections[k] = clean({ ...sections[k], room: null }); } else patches[b.key] = { room: null };
  });
  return patchItems({ ...layout, sections }, patches);
}

/** Высота чертежа пункта сетки; не помещается в ряд — ряд растёт в пределах spare. null — авто. */
export function setFigureHeight(layout, blocks, heights, no, h, spare) {
  const i = blocks.findIndex((b) => b.nos?.includes(no));
  const height = h === null || i < 0 ? h : Math.min(h, heights[i] + Math.max(0, spare));
  const grown = height !== null && i >= 0 && height > heights[i]
    ? writeRows(layout, blocks, heights.map((x, k) => (k === i ? height : x))) : layout;
  return patchItems(grown, { [no]: { h: height === null ? null : round(height) } });
}

export const setWide = (layout, no, wide) => patchItems(layout, { [no]: { wide } });
export const patchPlace = (layout, index, patch) => ({
  ...layout, sections: layout.sections.map((s, i) => (i === index ? clean({ ...s, ...patch }) : s)),
});
