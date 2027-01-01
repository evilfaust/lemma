// Текстовый формат планиметрического чертежа — блок ```planim в задачах и теории.
//
//   ```planim
//   треугольник ABC 5 6 7
//   H = высота B AC        // подпись к шагу — после двух косых
//   M = медиана B AC
//   угол BAC 30
//   равны AM MC
//   пунктир BH
//   ```
//
// Строки — команды строки редактора (commands.js), служебные: «размер ширина
// [высота]», «сетка» (клетчатый фон 1×1 — задачи «на клетчатой бумаге»),
// «цвет» (по умолчанию чертёж ч/б — печатный стек Lemma печатает только
// чёрным). Строки с «#» — комментарии. Ошибка строки не рушит чертёж: шаг
// пропускается, ошибка возвращается с номером строки.

import { evaluateScene, tryAppendOps, applyAction } from './scene';
import { parseCommand, opToCommand } from './commands';
import { circleRefText } from './refs';
import { validFigureSpec, figureMatches } from './constraints';
import { figureVertexCount as figureMetaCount } from './figures';
import {
  renderPlanim, planimSvgString, contentBox, fitView, POINT_COLORS, LABEL_SIZE,
} from './render';
import { planimInlineFromSpec } from './inline';

export const DEFAULT_SIZE = Object.freeze({ width: 300, height: 240 });

/**
 * Разбор блока.
 * @returns {{ scene, size: {width,height}, color: boolean, grid: boolean, errors: {line:number, message:string}[] }}
 */
export function parsePlanimBlock(text) {
  const lines = String(text || '').split(/\r?\n/);
  let scene = { ops: [] };
  let size = { ...DEFAULT_SIZE };
  let color = false;
  let grid = false;
  const errors = [];
  // «скрыть шаг» без номера — про шаг строкой выше; если та строка не
  // построилась, скрывать нечего (иначе скрылся бы чужой шаг).
  let lastFailed = false;

  lines.forEach((raw, i) => {
    const lineNo = i + 1;
    const meta = /^\s*# planim-meta (.+)$/.exec(raw);
    if (meta && scene.ops.length) {
      try {
        const data = JSON.parse(meta[1]);
        const op = scene.ops[scene.ops.length - 1];
        if (op.type === 'polygon' && validFigureSpec(data.figure) && op.pts.length === figureMetaCount(data.figure) && figureMatches(scene, op, data.figure)) op.figure = data.figure;
        if (['arc', 'fill', 'locus'].includes(op.type) && typeof data.color === 'string' && POINT_COLORS.some((c) => c.key === data.color)) op.color = data.color;
        if (['arc', 'locus'].includes(op.type) && data.dash === true) op.dash = true;
        if (op.type === 'arc' && data.hatch === true) op.hatch = true;
        if (op.type === 'arc' && ['bold', 'thin'].includes(data.weight)) op.weight = data.weight;
        if (op.name && data.labelHidden === true) op.labelHidden = true;
      } catch { /* комментарий с повреждёнными метаданными не меняет чертёж */ }
      return;
    }
    const noComment = raw.replace(/^\s*#.*$/, '');
    const [cmdPart, ...noteParts] = noComment.split('//');
    const cmd = cmdPart.trim();
    const note = noteParts.join('//').trim();
    if (!cmd) return;
    const low = cmd.toLowerCase();

    const m = /^(?:размер|size)\s+(\d+)(?:\s+(\d+))?$/i.exec(cmd);
    if (m) {
      const w = Math.min(900, Math.max(100, Number(m[1])));
      const h = m[2] ? Math.min(900, Math.max(80, Number(m[2]))) : Math.round(w * 0.8);
      size = { width: w, height: h };
      return;
    }
    if (/^(цвет|цветной|color)$/.test(low)) { color = true; return; }
    if (/^(сетка|клетка|клетки|grid)$/.test(low)) { grid = true; return; }

    const r = parseCommand(cmd, evaluateScene(scene));
    if (r.error) { errors.push({ line: lineNo, message: r.error }); lastFailed = true; return; }
    if (r.action === 'undo') { errors.push({ line: lineNo, message: 'Эта команда в блоке не работает' }); return; }
    if (r.action) {
      if (r.step === 'last' && lastFailed) return;
      const res = applyAction(scene, r);
      if (res.error) errors.push({ line: lineNo, message: res.error });
      else scene = res.scene;
      return;
    }
    const ops = r.ops || [r.op];
    if (note && ops.length) ops[0] = { ...ops[0], note };
    const res = tryAppendOps(scene, ops);
    lastFailed = !res.ok;
    if (!res.ok) { errors.push({ line: lineNo, message: res.error }); return; }
    scene = res.scene;
    for (const style of r.after || []) scene = applyAction(scene, style).scene || scene;
  });

  return { scene, size, color, grid, errors };
}

/**
 * Сцена → текст блока (без ограждения ```).
 * @returns {{ text, skipped }} skipped — сколько шагов текстом не выразились
 */
export function buildPlanimBlock(scene, { color = false, grid = false, size = null } = {}) {
  const out = [];
  let skipped = 0;
  const wordOf = (key) => POINT_COLORS.find((c) => c.key === key)?.label || key;
  for (const op of scene?.ops || []) {
    const cmd = opToCommand(op);
    if (!cmd) { skipped += 1; out.push(`# шаг не выражается текстом: ${op.type}`); continue; }
    out.push(op.note ? `${cmd} // ${op.note}` : cmd);
    const meta = {};
    if (op.type === 'polygon' && op.figure) meta.figure = op.figure;
    if (['arc', 'fill', 'locus'].includes(op.type) && op.color) meta.color = op.color;
    if (['arc', 'locus'].includes(op.type) && op.dash) meta.dash = true;
    if (op.type === 'arc' && op.hatch) meta.hatch = true;
    if (op.type === 'arc' && op.weight) meta.weight = op.weight;
    if (op.name && op.labelHidden) meta.labelHidden = true;
    if (Object.keys(meta).length) out.push(`# planim-meta ${JSON.stringify(meta)}`);
    // Скрытый шаг — строкой сразу за ним.
    if (op.hidden) out.push('скрыть шаг');
    // Оформление самой окружности живёт в её шаге.
    if (op.type === 'circle') {
      const ref = circleRefText(op.circle);
      if (ref && op.color) out.push(`цвет ${ref} ${wordOf(op.color)}`);
      if (ref && op.dash) out.push(`пунктир ${ref}`);
      if (ref && op.weight) out.push(`${WEIGHT_WORD[op.weight]} ${ref}`);
    }
  }
  // Цвета точек — одной строкой на цвет: «цвет MNB красный».
  const byColor = {};
  for (const [name, key] of Object.entries(scene?.colors || {})) {
    if (key) (byColor[key] = byColor[key] || []).push(name);
  }
  for (const [key, names] of Object.entries(byColor)) out.push(`цвет ${names.join('')} ${wordOf(key)}`);
  // Стиль отрезков: «цвет отрезков AB, CD красный», «пунктир CH, BK».
  const segByColor = {};
  const dashed = [];
  const hiddenSegs = [];
  const heavy = { bold: [], thin: [] };
  for (const [k, st] of Object.entries(scene?.segStyles || {})) {
    const seg = k.split('-').join('');
    if (st?.color) (segByColor[st.color] = segByColor[st.color] || []).push(seg);
    if (st?.dash) dashed.push(seg);
    if (st?.hide) hiddenSegs.push(seg);
    if (heavy[st?.weight]) heavy[st.weight].push(seg);
  }
  for (const [key, segs] of Object.entries(segByColor)) {
    out.push(`цвет ${segs.length > 1 ? 'отрезков' : 'отрезка'} ${segs.join(', ')} ${wordOf(key)}`);
  }
  if (dashed.length) out.push(`пунктир ${dashed.join(', ')}`);
  for (const [w, segs] of Object.entries(heavy)) if (segs.length) out.push(`${WEIGHT_WORD[w]} ${segs.join(', ')}`);
  if (hiddenSegs.length) out.push(`скрыть ${hiddenSegs.length > 1 ? 'отрезки' : 'отрезок'} ${hiddenSegs.join(', ')}`);
  if (scene?.hidden?.length) out.push(`скрыть ${scene.hidden.join('')}`);
  if (scene?.play?.length) out.push(`ползунок ${scene.play.join('')}`);
  for (const [name, a] of Object.entries(scene?.labelAngles || {})) out.push(`метка ${name} ${Math.round(a)}`);
  if (size && (size.width !== DEFAULT_SIZE.width || size.height !== DEFAULT_SIZE.height)) {
    out.push(`размер ${size.width} ${size.height}`);
  }
  if (grid) out.push('сетка');
  if (color) out.push('цвет');
  return { text: out.join('\n'), skipped };
}

/** Кадр сцены, вписанный в рамку size (для статичной картинки). */
export function planimFrame(scene, { size = DEFAULT_SIZE, grid = false, markSize } = {}) {
  const model = evaluateScene(scene);
  const view = fitView(model, size, { padding: Math.min(26, size.width * 0.1), maxScale: 400 });
  return renderPlanim(model, view, size, { grid, gridStep: 1, markSize });
}

const WEIGHT_WORD = { bold: 'толстая', thin: 'тонкая' };

const errorsHtml = (errors) => {
  if (!errors.length) return '';
  const esc = (s) => String(s).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
  const list = errors.slice(0, 3).map((e) => `строка ${e.line}: ${esc(e.message)}`).join('; ');
  return `<span class="stereo-svg-errors" style="display:block;color:#b91c1c;font-size:12px">${list}</span>`;
};

/**
 * Чертёж для печати — построенный под своё место на бумаге, а не ужатый
 * картинкой. Буквы, дуги углов, штрихи и линии у движка постоянного размера в
 * единицах кадра, поэтому кадр берётся в единицах «буква = letterMm»: место
 * widthMm × heightMm → рамка (widthMm·k) × (heightMm·k), k = 17 / letterMm.
 * Фигура вписывается в рамку, а буквы остаются ровно letterMm — как в
 * условии, при любом размере S/M/L/XL.
 *
 * @returns {{ svg: string, widthMm: number, heightMm: number }}
 */
export function planimPrintFrame(scene, {
  widthMm, heightMm, letterMm, grid = false, color = false,
}) {
  const k = LABEL_SIZE / letterMm;
  const W = widthMm * k;
  const H = heightMm * k;
  const model = evaluateScene(scene);
  const b = model.bbox || { x0: 0, y0: 0, x1: 1, y1: 1 };
  const bw = Math.max(b.x1 - b.x0, 1e-6);
  const bh = Math.max(b.y1 - b.y0, 1e-6);
  const viewport = { width: W, height: H };
  const at = (scale) => {
    const frame = renderPlanim(model, { cx: (b.x0 + b.x1) / 2, cy: (b.y0 + b.y1) / 2, scale }, viewport, {
      grid, gridStep: 1, markSize: LABEL_SIZE,
    });
    return { frame, box: contentBox(frame), scale };
  };
  // Чертёж = фигура (растёт с масштабом) + поля под буквы и пометки (их размер
  // постоянный). Масштаб — такой, чтобы фигура заняла место за вычетом полей;
  // поля чуть зависят от раскладки букв, поэтому несколько уточнений.
  let cur = at(Math.max(0.5, Math.min(W / bw, H / bh) * 0.6));
  let best = null;
  for (let i = 0; i < 8 && cur.box; i++) {
    const fits = cur.box.w <= W + 0.5 && cur.box.h <= H + 0.5;
    if (fits && (!best || cur.scale > best.scale)) best = cur;
    const ow = cur.box.w - cur.scale * bw;
    const oh = cur.box.h - cur.scale * bh;
    const next = Math.max(0.5, Math.min((W - ow) / bw, (H - oh) / bh));
    if (Math.abs(next - cur.scale) < cur.scale * 0.002 && fits) break;
    cur = at(fits ? next : Math.min(next, cur.scale * 0.97));
  }
  const { frame, box } = best || cur;
  const svg = planimSvgString(frame, { background: false, mono: !color, crop: true, unitsPerMm: k });
  return { svg, widthMm: box ? box.w / k : 0, heightMm: box ? box.h / k : 0 };
}

/** Блок → SVG для печати под место widthMm × heightMm с буквой letterMm. */
export function planimPrintSvgFromSpec(text, { widthMm, heightMm, letterMm }) {
  const { scene, color, grid, errors } = parsePlanimBlock(text);
  const { svg } = planimPrintFrame(scene, { widthMm, heightMm, letterMm, grid, color });
  return svg + errorsHtml(errors);
}

/** Блок → SVG-строка для текста задачи/теории (ошибки — подписью под чертежом). */
export function planimSvgFromSpec(text, { maxWidth } = {}) {
  const { scene, size: full, color, grid, errors } = parsePlanimBlock(text);
  // Узкое место (ячейка таблицы) — чертёж строится сразу в меньшей рамке, а не
  // ужимается картинкой: буквы и пометки остаются своего размера.
  const size = maxWidth && maxWidth < full.width
    ? { width: maxWidth, height: Math.round((full.height * maxWidth) / full.width) }
    : full;
  const frame = planimFrame(scene, { size, grid });
  const box = contentBox(frame);
  const svg = planimSvgString(frame, {
    background: false, responsive: true, mono: !color, crop: true,
    maxWidth: box ? Math.max(box.w, 40) : size.width,
  });
  return svg + errorsHtml(errors);
}

// --- чертёж как чертёж геометрической задачи ------------------------------------
//
// У геометрической задачи чертёж живёт отдельно от текста (drawing_svg + макет
// печати). Планиметрический чертёж кладётся туда SVG-картинкой, а исходник
// блока — комментарием внутри SVG: по нему чертёж снова открывается в
// редакторе. Комментарий при показе вырезает санитайзер.

const SPEC_RE = /<!--planim:([A-Za-z0-9+/=]+)-->/;

function toBase64(text) {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  bytes.forEach((b) => { bin += String.fromCharCode(b); });
  return btoa(bin);
}

function fromBase64(b64) {
  const bin = atob(b64);
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

/** SVG-чертёж для задачи с исходником внутри. */
export function planimDrawingSvg(scene, { color = false, grid = false, width = 520, height = 440 } = {}) {
  const frame = planimFrame(scene, { size: { width, height }, grid });
  // Резиновый и обрезанный по содержимому — как SVG из GeoGebra: размер на
  // листе задаёт макет задачи.
  const svg = planimSvgString(frame, { background: false, mono: !color, crop: true, responsive: true })
    .replace(/style="max-width:[^"]*"/, 'style="width:100%;height:auto;display:block;"');
  const spec = buildPlanimBlock(scene, { color, grid }).text;
  return svg.replace(/^(<svg[^>]*>)/, `$1<!--planim:${toBase64(spec)}-->`);
}

/** Исходник чертежа из SVG задачи; null — это не планиметрический чертёж. */
export function planimSpecFromSvg(svg) {
  const m = SPEC_RE.exec(String(svg || ''));
  if (!m) return null;
  try { return fromBase64(m[1]); } catch { return null; }
}

/** Блок для вставки в текст: с оградой и пустыми строками вокруг. */
export function planimBlockMarkdown(scene, { color = false, grid = false, size = null, format = 'block' } = {}) {
  const { text } = buildPlanimBlock(scene, { color, grid, size });
  // В строку — для ячейки таблицы: `planim: …` (см. inline.js).
  if (format === 'inline') return `\`planim: ${planimInlineFromSpec(text)}\``;
  return `\n\`\`\`planim\n${text}\n\`\`\`\n`;
}
