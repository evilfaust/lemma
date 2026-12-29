// Размер и ракурс каждого чертежа в режимах печати «Обычный лист», «Вертикальные
// полосы» и «Копии на листе» (у двустороннего листа — своя раскладка, twoSidedPlace).
//
// Хранится в works.print_layout.figures:
//   { [id задачи]: { [ключ чертежа]: { view, sheet, side, copies } } }
//   ключ — номер чертежа в условии с нуля, 'img' — отдельная картинка задачи;
//   view — 'school' | { yaw, pitch }, общий для режимов (нет — как в задаче);
//   sheet/side/copies — величина в своём режиме, мм (нет — по настройке листа).
//
// Привязка — к задаче, а не к месту в варианте: переставили задачи — чертёж
// остался настроенным. До листа настройка доходит меткой «%fig N» в тексте
// чертежа: MathRenderer снимает её и отдаёт чертёж в FigureSlotContext.
import { stereoInlineFromSpec, stereoSpecFromInline } from './stereo/inline';
import { parseStatement, sheetFigure, solutionFigures, stereoSpec } from './twoSidedSheet';
import { normalizeView } from './twoSidedPlace';
import { EXTERNAL_FIGURE, figureMarkOf } from './figureMark';

export const FIGURE_MODES = ['sheet', 'side', 'copies'];
export { EXTERNAL_FIGURE };
export const FIGURE_MIN_MM = 15;
const FIGURE_MAX_MM = 270;

const FENCE = /^ {0,3}(`{3,}|~{3,})\s*(\S*)/;
const DRAWINGS = /^(?:stereo|planim|plot|vectors|chart|numline)$/i;
// Чертёж в строке `stereo: …` или картинка ![…](…)
const INLINE = /(`)(stereo|planim|plot|vectors|chart|numline)(:)([^`]*)`|!\[(?=[^\]\n]*\]\([^)\n]*\))/gi;
const fenced = (spec) => `\`\`\`stereo\n${spec}\n\`\`\``;

/**
 * Условие → { md, list }: чертежи с метками и ракурсом из items, list —
 * [{ key, kind, inline, md }], md чертежа — без метки, стереочертёж всегда блоком.
 */
export function markFigures(source, items = {}) {
  const list = [];
  const add = (kind, inline, md) => { const key = String(list.length); list.push({ key, kind, inline, md }); return key; };
  const viewOf = () => items[String(list.length)]?.view;
  const out = [];
  let fence = null;
  const close = () => {
    const { lines, kind, tail } = fence;
    const block = [...lines, ...(tail == null ? [] : [tail])].join('\n');
    if (!kind) { out.push(block); fence = null; return; }
    const view = kind === 'stereo' && tail != null ? viewOf() : null;
    const shown = (view ? sheetFigure(block, { view }) : block).split('\n');
    out.push([shown[0], `%fig ${add(kind, false, block)}`, ...shown.slice(1)].join('\n'));
    fence = null;
  };
  for (const raw of String(source || '').split('\n')) {
    const f = FENCE.exec(raw);
    if (fence) {
      if (f && f[1][0] === fence.mark[0] && f[1].length >= fence.mark.length && !f[2]) { fence.tail = raw; close(); } else fence.lines.push(raw);
      continue;
    }
    if (f && !(f[1][0] === '`' && raw.slice(f[0].length).includes('`'))) {
      fence = { mark: f[1], kind: DRAWINGS.test(f[2]) ? f[2].toLowerCase() : null, lines: [raw], tail: null };
      continue;
    }
    out.push(raw.replace(INLINE, (all, tick, kind, colon, body) => {
      if (!tick) return `![%fig ${add('image', true, '')} `;
      const name = kind.toLowerCase();
      if (name !== 'stereo') return `\`${kind}:%fig ${add(name, true, '')}; ${body.trim()}\``;
      const block = fenced(stereoSpecFromInline(body));
      const view = viewOf();
      const text = view ? stereoInlineFromSpec(stereoSpec(sheetFigure(block, { view }))) : body.trim();
      return `\`${kind}:%fig ${add(name, true, block)}; ${text}\``;
    }));
  }
  if (fence) close();
  return { md: out.join('\n'), list };
}

/* ── Настройки ────────────────────────────────────────────────────────────── */

const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

function normalizeItem(raw) {
  const out = {};
  const view = normalizeView(raw?.view);
  if (view && view !== 'own') out.view = view;
  FIGURE_MODES.forEach((mode) => {
    const mm = raw?.[mode];
    if (typeof mm === 'number' && Number.isFinite(mm)) out[mode] = Math.round(Math.min(FIGURE_MAX_MM, Math.max(FIGURE_MIN_MM, mm)) * 10) / 10;
  });
  return out;
}

export function normalizeFigures(raw) {
  const out = {};
  Object.entries(isObject(raw) ? raw : {}).forEach(([id, items]) => {
    const kept = Object.entries(isObject(items) ? items : {})
      .filter(([key]) => /^(?:\d+|img)$/.test(key))
      .map(([key, it]) => [key, normalizeItem(it)])
      .filter(([, it]) => Object.keys(it).length);
    if (kept.length) out[id] = Object.fromEntries(kept);
  });
  return out;
}

export const figureSetting = (figures, id, key) => figures?.[id]?.[key] || {};

/** patch — { view } или { sheet: мм | null }; ids — задачи, у которых меняем. */
export function patchFigure(figures, ids, key, patch) {
  const next = { ...figures };
  ids.forEach((id) => { next[id] = { ...next[id], [key]: { ...next[id]?.[key], ...patch } }; });
  return normalizeFigures(next);
}

/** Размеры чертежей задачи в режиме — снова по листу (ракурс остаётся). */
export const dropFigureSizes = (figures, id, mode) => (figures?.[id] ? normalizeFigures({
  ...figures,
  [id]: Object.fromEntries(Object.entries(figures[id]).map(([key, it]) => [key, { ...it, [mode]: null }])),
}) : figures);

/**
 * Варианты для листа: в условии — метки и ракурсы, у задачи `figures` —
 * { at: 'вариант:задача', items: { ключ: { size } } }.
 */
export const variantsWithFigures = (variants, figures, mode) => variants.map((v, vi) => ({
  ...v,
  tasks: v.tasks.map((task, ti) => {
    const own = figures?.[task.id] || {};
    const items = Object.fromEntries(Object.entries(own).filter(([, it]) => it[mode]).map(([key, it]) => [key, { size: it[mode] }]));
    return { ...task, statement_md: markFigures(task.statement_md, own).md, figures: { at: `${vi}:${ti}`, items } };
  }),
}));

/** Чертёж задачи по ключу: { key, kind, inline, md } или null. */
export const figureOf = (task, key) => (key === EXTERNAL_FIGURE
  ? { key, kind: 'image', inline: false, md: '' }
  : markFigures(task?.statement_md).list.find((f) => f.key === key) || null);

/** Задачи на том же месте в других вариантах с таким же по виду чертежом (и сама задача). */
export function figurePeers(variants, vi, ti, key) {
  const mine = figureOf(variants[vi]?.tasks?.[ti], key);
  if (!mine) return [];
  const seen = new Set();
  return variants.map((v) => v.tasks?.[ti]).filter((task) => {
    if (!task || seen.has(task.id)) return false;
    seen.add(task.id);
    if (key === EXTERNAL_FIGURE) return !!(task.has_image || task.figureUrl);
    const f = figureOf(task, key);
    return f?.kind === mine.kind && f.inline === mine.inline;
  });
}

/** Построение из решения к этому стереочертежу — по нему подбирают ракурс. */
export function figureSolution(task, key) {
  const { md, list } = markFigures(task?.statement_md);
  if (list.find((f) => f.key === key)?.kind !== 'stereo') return null;
  const stereo = (block) => (stereoSpec(block) ? block : null);
  const items = parseStatement(md).sections.flatMap((s) => s.items);
  const drawn = solutionFigures(task.solution_md, items.map((it) => it.no));
  const item = items.find((it) => figureMarkOf(it.figure) === key);
  if (item && drawn.get(item.no)) return stereo(drawn.get(item.no));
  // Один чертёж на несколько построений — чьё показывать, неизвестно
  if (drawn.size > 1 || list.filter((f) => f.kind === 'stereo').length > 1) return null;
  const blocks = String(task.solution_md || '').match(/^ {0,3}(`{3,}|~{3,})\s*stereo\b[\s\S]*?\n {0,3}\1\s*$/gim);
  return blocks ? stereo(blocks[blocks.length - 1]) : null;
}
