// «Двусторонний лист»: вариант целиком на одном листе А4 — лицо и оборот.
//
// Работа остаётся обычным текстом: «Дан куб…», разделы «I. Докажите, что»,
// пункты «1.» … «12.», чертёж. Здесь — чистый разбор этого текста на пункты,
// раскладка разделов по сторонам и сборка ключа учителя из ответов и решений.
// Экран и вёрстка — components/worksheet/WorkTwoSidedPrint.

import { splitSideFigure } from '../components/print-sheet/sideFigure';
import { stereoSpecFromInline } from './stereo/inline';
import { planimSpecFromInline } from './planim/inline';
import { ROW_MIN, normalizeItems, normalizeSectionPlace, normalizeViews } from './twoSidedPlace';

/* ── Разбор текста ─────────────────────────────────────────────────────────── */

const FENCE = /^ {0,3}(`{3,}|~{3,})\s*(\S*)/;
const DRAWINGS = new Set(['stereo', 'planim', 'plot', 'vectors', 'chart', 'numline']);
const RULE = /^ {0,3}([-*_])(?:\s*\1){2,}\s*$/;
const DIRECTIVE = /^\s*\{[^}]*\}\s*$/;
const TABLE_RULE = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;
const ROMAN = /^(?:#{1,6}\s*)?(?:\*\*|__)?\s*([IVXІХ]{1,5})[.)]\s*(?:\*\*|__)?\s*(\S.*?)\s*(?:\*\*|__)?\s*$/;
const HEADING = /^#{1,6}\s+(\S.*?)\s*#*\s*$/;
const ITEM = /^\s*(\*\*|__)?(\d{1,3})[.)](\*\*|__)?(?=\s|\$|$)\s*(.*)$/;
const INLINE_DRAWING = /^`\s*(stereo|planim|plot|vectors|chart|numline)\s*:\s*([\s\S]*?)`$/i;
const IMAGE_LINE = /^!\[[^\]]*\]\([^)]*\)(?:\s*\{(?:s|m|l|xl)\})?$/i;

/** Чертёж из ячейки таблицы → блок: он строится под место на бумаге. */
function inlineFigure(cell) {
  const m = INLINE_DRAWING.exec(cell);
  if (!m) return IMAGE_LINE.test(cell) ? cell : null;
  const kind = m[1].toLowerCase();
  if (kind === 'stereo') return `\`\`\`stereo\n${stereoSpecFromInline(m[2])}\n\`\`\``;
  if (kind === 'planim') return `\`\`\`planim\n${planimSpecFromInline(m[2])}\n\`\`\``;
  return cell;
}

const cellsOf = (line) => line.trim().replace(/^\|/, '').replace(/(?<!\\)\|\s*$/, '').split(/(?<!\\)\|/).map((c) => c.trim());

/** Черта «____» для ответа, пустые строки и неразрывные пробелы — место, а не текст. */
const tidy = (text) => text
  .replace(/(?:\\?_){3,}/g, ' ')
  .replace(/[ \u00a0]+$/gm, '')
  .replace(/\n{3,}/g, '\n\n')
  .trim();

/** Чертёж без ракурса и размера — чтобы узнать «тот же самый». */
const figureKey = (md) => String(md || '')
  .split('\n').map((l) => l.trim()).filter((l) => l && !/^(вид|view|размер|size)\s/i.test(l)).join('\n');

/**
 * Условие → { intro, figure, sections: [{ title, figure, items: [{ no, text, figure }] }] }.
 * Чертёж пункта, такой же как общий, не повторяем: figure = null.
 */
export function parseStatement(md) {
  const doc = { intro: '', figure: null, sections: [] };
  let section = null;
  let item = null;
  let last = 0;
  let look = ''; // как автор пишет номера: «**5.**» — «1)» внутри пункта останется текстом
  const intro = [];
  const open = (title) => {
    section = { title, lead: [], figure: null, pool: [], items: [] };
    doc.sections.push(section);
    item = null;
  };
  const addFigure = (figure, inTable) => {
    if (!section) { if (doc.figure) intro.push('', figure, ''); else doc.figure = figure; return; }
    if (inTable) section.pool.push(figure);
    else if (item && !item.figure) item.figure = figure;
    else if (!item && !section.figure) section.figure = figure;
    else (item ? item.text : section.lead).push('', figure, '');
  };
  const addText = (raw) => {
    const line = raw.replace(/\u00a0/g, ' ');
    const text = line.trim();
    if (text) {
      const roman = ROMAN.exec(text);
      const heading = roman ? `${roman[1].replace(/І/g, 'I').replace(/Х/g, 'X')}. ${roman[2]}` : HEADING.exec(text)?.[1];
      if (heading) { open(heading); return; }
      const m = ITEM.exec(line);
      const style = m && `${m[1] ? '*' : ''}${/^\s*(?:\*\*|__)?\d+(.)/.exec(line)[1]}`;
      if (m && Number(m[2]) > last && (!look || look === style)) {
        look = style;
        if (!section) open('');
        last = Number(m[2]);
        // «**5. текст**» — жирный целиком: открывающие звёздочки остаются тексту
        item = { no: last, text: [`${m[1] && !m[3] ? m[1] : ''}${m[4]}`], figure: null };
        section.items.push(item);
        return;
      }
    }
    if (item) item.text.push(line.trimEnd());
    else if (section) section.lead.push(line.trimEnd());
    else intro.push(line.trimEnd());
  };

  let fence = null;
  for (const raw of String(md || '').replace(/\r/g, '').split('\n')) {
    if (fence) {
      fence.lines.push(raw);
      const f = FENCE.exec(raw);
      if (f && f[1][0] === fence.mark[0] && f[1].length >= fence.mark.length && !f[2]) {
        if (fence.drawing) addFigure(fence.lines.join('\n'));
        else fence.lines.forEach((l) => (item ? item.text : section ? section.lead : intro).push(l));
        fence = null;
      }
      continue;
    }
    const f = FENCE.exec(raw);
    if (f) { fence = { mark: f[1], drawing: DRAWINGS.has(f[2].toLowerCase()), lines: [raw] }; continue; }
    if (RULE.test(raw) || DIRECTIVE.test(raw)) continue;
    if (/^\s*\|/.test(raw)) {
      if (TABLE_RULE.test(raw)) continue;
      const cells = cellsOf(raw);
      const drawn = cells.map(inlineFigure);
      // Галерея пунктов или чертежей — это раскладка; таблица с данными — текст
      if (cells.every((c, i) => !c || drawn[i] || ITEM.test(c))) {
        cells.forEach((c, i) => { if (drawn[i]) addFigure(drawn[i], true); else if (c) addText(c); });
        continue;
      }
    }
    if (IMAGE_LINE.test(raw.trim())) { addFigure(raw.trim()); continue; }
    addText(raw);
  }
  if (fence?.drawing) addFigure(fence.lines.join('\n'));

  doc.intro = tidy(intro.join('\n'));
  doc.sections = doc.sections.map(({ lead, pool, ...s }) => {
    const items = s.items.map((it) => ({ ...it, text: tidy(it.text.join('\n')) }));
    if (pool.length === items.length) items.forEach((it, i) => { it.figure = it.figure || pool[i]; });
    else if (!s.figure && pool.length) [s.figure] = pool;
    return { ...s, lead: tidy(lead.join('\n')), items };
  });
  const base = doc.figure || doc.sections.find((s) => s.figure)?.figure || doc.sections.flatMap((s) => s.items).find((it) => it.figure)?.figure;
  if (!doc.figure && base && doc.sections.flatMap((s) => [s, ...s.items]).filter((x) => x.figure).every((x) => figureKey(x.figure) === figureKey(base))) doc.figure = base;
  const same = (x) => (x.figure && figureKey(x.figure) === figureKey(doc.figure) ? null : x.figure);
  doc.sections = doc.sections
    .map((s) => ({ ...s, figure: same(s), items: s.items.map((it) => ({ ...it, figure: same(it) })) }))
    .filter((s) => s.items.length || s.lead || s.title);
  return doc;
}

/* ── Ответы и решения по пунктам ──────────────────────────────────────────── */

/** «5) $90°$, 6) $45°$ … 10) Прямоугольник» → Map(5 → «$90°$», …); номера — из условия. */
export function splitAnswers(answer, numbers) {
  const text = String(answer || '');
  const found = [];
  let next = 0;
  let math = false;
  for (let i = 0; i < text.length && next < numbers.length; i += 1) {
    if (text[i] === '\\') { i += 1; continue; }
    if (text[i] === '$') { math = !math; continue; }
    if (math || !/\d/.test(text[i]) || (i && !/[\s,;.(*_]/.test(text[i - 1]))) continue;
    const m = /^(\d{1,3})(?:\*\*|__)?[.)](?:\*\*|__)?(?=\s|\$|\*)/.exec(text.slice(i));
    if (!m) continue;
    const at = numbers.indexOf(Number(m[1]), next);
    if (at < 0) continue;
    found.push({ no: numbers[at], from: i, to: i + m[0].length });
    next = at + 1;
    i += m[0].length - 1;
  }
  const out = new Map();
  found.forEach((f, k) => {
    const body = text.slice(f.to, found[k + 1]?.from ?? text.length).replace(/^[\s*_]+/, '').replace(/[\s,;*_]+$/, '').replace(/\.$/, '');
    if (body) out.set(f.no, body);
  });
  return { note: tidy(text.slice(0, found[0]?.from ?? 0).replace(/[*_\s]+$/, '')), answers: out };
}

/** Последний чертёж в решении каждого пункта: Map(номер → блок). */
export function solutionFigures(solution, numbers) {
  const out = new Map();
  let no = null;
  let fence = null;
  for (const raw of String(solution || '').replace(/\r/g, '').split('\n')) {
    const f = FENCE.exec(raw);
    if (fence) {
      fence.lines.push(raw);
      if (f && f[1][0] === fence.mark[0] && f[1].length >= fence.mark.length && !f[2]) {
        if (no != null && fence.drawing) out.set(no, fence.lines.join('\n'));
        fence = null;
      }
      continue;
    }
    if (f) { fence = { mark: f[1], drawing: DRAWINGS.has(f[2].toLowerCase()), lines: [raw] }; continue; }
    if (ROMAN.test(raw.trim()) || HEADING.test(raw)) { no = null; continue; }
    const m = ITEM.exec(raw);
    if (m && numbers.includes(Number(m[2])) && (no == null || Number(m[2]) > no)) no = Number(m[2]);
  }
  return out;
}

/* ── Лист варианта ─────────────────────────────────────────────────────────── */

// Пункты условия — это разделы с заголовками («II. Найдите») или единственная
// задача варианта. Иначе «1) … 2) …» — варианты ответа внутри обычной задачи.
const structured = (doc, alone) => doc.sections.reduce((n, s) => n + s.items.length, 0) > 1
  && (alone || doc.sections.some((s) => s.title && s.items.length));

/**
 * Вариант → лист. Задача с пунктами раскладывается по своим разделам, обычные
 * задачи становятся пунктами сами. imageOf(task) — адрес картинки задачи.
 * note раздела — общая оговорка к ответам («Пусть a — длина ребра»), только в ключ.
 * @returns {{ number, intro, figure, sections: [{ title, lead, figure, note, items:
 *   [{ no, text, figure, image, answer, solution }] }] }}
 */
export function buildSheet(variant, { imageOf = () => null } = {}) {
  const sheet = { number: variant.number, intro: '', figure: null, sections: [] };
  let last = 0;
  let plain = null;
  for (const task of variant.tasks || []) {
    const doc = parseStatement(task.statement_md);
    if (structured(doc, variant.tasks.length === 1)) {
      plain = null;
      const numbers = doc.sections.flatMap((s) => s.items.map((it) => it.no));
      const { note, answers } = splitAnswers(task.answer, numbers);
      const drawn = solutionFigures(task.solution_md, numbers);
      // Ответ без номеров не теряем — он целиком уходит в оговорку
      const remark = answers.size ? note : tidy(task.answer || '').replace(/^см\.?\s.*$/is, '');
      const noted = Math.max(0, doc.sections.findIndex((s) => s.items.some((it) => answers.has(it.no))));
      const first = !sheet.sections.length;
      if (first) { sheet.intro = doc.intro; sheet.figure = doc.figure; }
      const own = !first && doc.figure && figureKey(doc.figure) !== figureKey(sheet.figure) ? doc.figure : null;
      doc.sections.forEach((s, i) => sheet.sections.push({
        ...s,
        lead: [!first && i === 0 && doc.intro !== sheet.intro ? doc.intro : '', s.lead].filter(Boolean).join('\n\n'),
        figure: s.figure || own,
        note: i === noted ? remark : '',
        items: s.items.map((it) => ({ ...it, image: null, answer: answers.get(it.no) || '', solution: drawn.get(it.no) || null })),
      }));
      last = Math.max(last, ...numbers);
      continue;
    }
    if (!plain) { plain = { title: '', lead: '', figure: null, note: '', items: [] }; sheet.sections.push(plain); }
    const image = imageOf(task);
    const { figure, text } = splitSideFigure(task.statement_md || '', { externalImage: !!image });
    last += 1;
    plain.items.push({
      no: last, text: tidy(text), figure: figure?.md || null, image: image || null, answer: task.answer || '', solution: null,
    });
  }
  // Одни обычные задачи: первая половина — на лицо, вторая — на оборот
  if (sheet.sections.length === 1 && plain && plain.items.length > 1) {
    const half = Math.ceil(plain.items.length / 2);
    sheet.sections = [plain.items.slice(0, half), plain.items.slice(half)].map((items) => ({ ...plain, items }));
  }
  return sheet;
}

/* ── Раскладка ─────────────────────────────────────────────────────────────── */

export const SHEET_MODE = 'two-sided';

export const SECTION_KINDS = [
  { value: 'work', label: 'Общее место внизу' },
  { value: 'each', label: 'Место после каждого пункта' },
  { value: 'lines', label: 'Линейки для ответов' },
  { value: 'grid', label: 'Чертёж у каждого пункта' },
];
export const SECTION_SIDES = [{ value: 'front', label: 'Лицо' }, { value: 'back', label: 'Оборот' }];
export const FIGURE_SIZES = [
  { value: 'none', label: 'нет' }, { value: 's', label: 'S' }, { value: 'm', label: 'M' }, { value: 'l', label: 'L' },
];
/** Чертёж рядом со списком, мм. */
export const FIGURE_MM = { s: { w: 48, h: 44 }, m: { w: 62, h: 56 }, l: { w: 78, h: 70 } };
export const ASIDE_MAX = 98;
export const BELOW_MAX = 160;

/** Чертёж раздела, мм: S/M/L или своя высота; под списком — во всю ширину. */
export function asideSize(place, bodyMm) {
  const base = FIGURE_MM[place.figure];
  if (!base) return null;
  if (place.below) return { w: bodyMm, h: place.size || base.h };
  if (!place.size) return base;
  const h = Math.min(place.size, ASIDE_MAX);
  return { w: Math.round((h * 78) / 70), h };
}

const pick = (value, options, fallback) => (options.some((o) => o.value === value) ? value : fallback);

function defaultSection(section, index) {
  const title = section.title.toLowerCase();
  const kind = /постро|изобраз|начерт/.test(title) ? 'grid'
    : /найди|вычисли|определи/.test(title) ? 'lines'
      : !section.title && section.items.length > 1 ? 'each' : 'work';
  return { side: index ? 'back' : 'front', kind, figure: kind === 'lines' ? 'm' : 'l' };
}

/**
 * Сохранённая раскладка → полная: чего нет или что не подходит — по умолчанию.
 * Разделы — по порядку, одни на все варианты.
 */
export function normalizeLayout(raw, sections) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const flag = (key, def) => (typeof src[key] === 'boolean' ? src[key] : def);
  const size = Number(src.fontSize);
  return {
    title: typeof src.title === 'string' ? src.title : '',
    view: src.view === 'own' ? 'own' : 'school',
    fontSize: size >= 9 && size <= 14 ? size : 11.5,
    showName: flag('showName', true),
    showClass: flag('showClass', true),
    showDate: flag('showDate', true),
    nameOnBack: flag('nameOnBack', true),
    showFooter: flag('showFooter', true),
    sections: sections.map((s, i) => {
      const def = defaultSection(s, i);
      const own = src.sections?.[i] || {};
      return {
        side: pick(own.side, SECTION_SIDES, def.side),
        kind: pick(own.kind, SECTION_KINDS, def.kind),
        figure: pick(own.figure, FIGURE_SIZES, def.figure),
        ...normalizeSectionPlace(own),
      };
    }),
    items: normalizeItems(src.items),
    views: normalizeViews(src.views),
  };
}

/** Что записать в работу. */
export const savedLayout = (layout, on) => ({ ...layout, mode: on ? SHEET_MODE : '' });
export const isTwoSided = (raw) => raw?.mode === SHEET_MODE;

/** Самый полный набор разделов среди вариантов — по нему настраивают раскладку. */
export const layoutSections = (sheets) => sheets.reduce((best, s) => (s.sections.length > best.length ? s.sections : best), []);

/** Разделы стороны вместе со своей раскладкой. */
export const sideSections = (sheet, layout, side) => sheet.sections
  .map((section, index) => ({ section, place: layout.sections[index], index }))
  .filter((x) => x.place?.side === side);

/** Есть ли у стороны что показать в ключе (построения — только у сетки чертежей). */
export const sideHasKey = (sheet, layout, side) => sideSections(sheet, layout, side)
  .some(({ section, place }) => section.note || section.items.some((it) => it.answer || (place.kind === 'grid' && it.solution)));

/**
 * Страницы листов: у каждого варианта всегда лицо и оборот, чтобы при печати с
 * двух сторон следующий вариант начинался с нового листа. Если на оборот ничего
 * не положено — листы односторонние.
 * @returns {{ pages: [{ index, side }], keyPages: [{ index, side }], duplex: boolean }}
 */
export function sheetPages(sheets, layout, indexes, { showKey = true } = {}) {
  const duplex = indexes.some((i) => sideSections(sheets[i], layout, 'back').length > 0);
  const sides = duplex ? ['front', 'back'] : ['front'];
  const pages = indexes.flatMap((index) => sides.map((side) => ({ index, side })));
  return { duplex, pages, keyPages: showKey ? pages.filter((p) => sideHasKey(sheets[p.index], layout, p.side)) : [] };
}

/* ── Чертежи листа ─────────────────────────────────────────────────────────── */

const STEREO_FENCE = /^( {0,3}(?:`{3,}|~{3,})\s*stereo\b[^\n]*\n)([\s\S]*?)(\n {0,3}(?:`{3,}|~{3,})\s*)$/i;
const VIEW_LINE = /^\s*(?:вид|view)\s/i;

/** Текст блока ```stereo без ограждения или null (чертёж другого вида). */
export const stereoSpec = (md) => STEREO_FENCE.exec(String(md || ''))?.[2] ?? null;

/** Ракурс стереочертежа, который стоит в тексте блока. */
const viewLine = (md) => String(md || '').split('\n').find((l) => VIEW_LINE.test(l)) || null;

/**
 * Чертёж для листа: школьный вид (кроме шаров — они в нём вытянуты), а в ключе
 * ещё и без цвета, с тем же ракурсом, что на листе ученика (`like`).
 * view — 'school', 'own' (из задачи) или свой поворот { yaw, pitch }.
 */
export function sheetFigure(md, { view = 'school', key = false, like = null } = {}) {
  const m = STEREO_FENCE.exec(String(md || ''));
  if (!m) return md;
  let lines = m[2].split('\n').filter((l) => !/^\s*(?:размер|size)\s/i.test(l));
  if (key) lines = lines.filter((l) => !/^\s*(?:цвет|color)/i.test(l));
  const ball = /(^|\s)(шар|сфера|sphere)(\s|$)/im.test(m[2]);
  const shown = typeof view === 'object' ? `вид ${view.yaw} ${view.pitch}`
    : view === 'school' && !ball ? 'вид школьный' : key ? viewLine(like) : null;
  if (shown) lines = [...lines.filter((l) => !VIEW_LINE.test(l)), shown];
  return `${m[1]}${lines.join('\n')}${m[3]}`;
}

/* ── Высота чертежей в сетке ───────────────────────────────────────────────── */

export const GRID_FIGURE_MAX = 95;
export const GRID_FIGURE_MIN = 32;
// Рядом с местом для решения чертежи не растягиваем на весь лист
const GRID_FIGURE_SHARED = 52;

/**
 * Свободная высота стороны → высота рядов сетки.
 * @param rows   — сколько рядов делят место сами
 * @param fixed  — высоты, заданные учителем; не помещаются — ужимаются
 * @returns {{ figureMm: number, scale: number, overflow: boolean }} scale — для shrinkRow
 */
export function planSide({ freeMm, rows, shared, fixed = [] }) {
  if (!rows && !fixed.length) return { figureMm: 0, scale: 1, overflow: freeMm < -0.5 };
  const least = fixed.length * ROW_MIN;
  const extra = fixed.reduce((a, b) => a + b, 0) - least;
  const room = freeMm - rows * GRID_FIGURE_MIN - least;
  const scale = extra > 0 ? Math.min(1, Math.max(0, room / extra)) : 1;
  const each = rows ? (freeMm - least - Math.max(0, extra) * scale) / rows : GRID_FIGURE_MIN;
  const figureMm = rows
    ? Math.floor(Math.max(GRID_FIGURE_MIN, Math.min(each, shared ? GRID_FIGURE_SHARED : GRID_FIGURE_MAX)) * 10) / 10 : 0;
  return { figureMm, scale, overflow: room < -0.5 };
}

/** Заданная высота ряда на тесной стороне: всё, что сверх минимума, — в scale раз меньше. */
export const shrinkRow = (area, scale) => (scale < 1 ? Math.floor((ROW_MIN + (area - ROW_MIN) * scale) * 10) / 10 : area);
