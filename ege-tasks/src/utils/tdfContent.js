/** Общая модель печатного содержимого ТДФ. Старые PNG/GeoGebra остаются валидны. */
export function tdfObject(value) {
  if (typeof value === 'string') {
    try { value = JSON.parse(value); } catch { return {}; }
  }
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

export function tdfDrawing(item, control = false) {
  const md = String(item?.[control ? 'drawing_control_md' : 'drawing_md'] || '').trim();
  const image = item?.[control ? 'drawing_image_control' : 'drawing_image'];
  return { md, image, exists: !!(md || image) };
}

export function tdfHasDrawing(item) {
  return tdfDrawing(item).exists || [item?.formulation_md, item?.short_notation_md]
    .some(md => /(?:`{3,}|~{3,})\s*(?:planim|stereo|plot|vectors|chart|numline)\b|`(?:planim|stereo|plot|vectors|chart|numline):/i.test(md || ''));
}

export function tdfItemLayout(item) {
  const raw = tdfObject(item?.print_layout);
  const width = Number(raw.drawingPercent);
  return {
    position: ['right', 'above', 'below'].includes(raw.position) ? raw.position : 'right',
    drawingPercent: Number.isFinite(width) && width >= 20 && width <= 80 ? width : null,
    pageBreakBefore: raw.pageBreakBefore === true,
  };
}

export function tdfQuestionSettings(value) {
  const raw = tdfObject(value);
  const height = Number(raw.answerMm);
  return {
    mode: ['auto', 'full', 'gaps', 'headers', 'drawing'].includes(raw.mode) ? raw.mode : 'auto',
    answerMm: Number.isFinite(height) && height >= 10 && height <= 160 ? Math.round(height / 5) * 5 : null,
  };
}

/** Удалённые/снятые с выбора пункты не оставляют настройки в варианте. */
export function tdfVariantSettings(itemIds, value) {
  const raw = tdfObject(value);
  return Object.fromEntries(itemIds.map(id => [id, tdfQuestionSettings(raw[id])]));
}

/** Порядок эталона не меняется при сборке/перестановке варианта. */
export function tdfVariantItems(items, ids) {
  const byId = new Map(items.filter(i => !i.is_section_header).map(i => [i.id, i]));
  return [...new Set(ids || [])].map(id => byId.get(id)).filter(Boolean);
}

/** Пагинация поточного листа: держим раздел с первым пунктом, учитываем разрывы. */
export function paginateTdfFlow(items, heights, firstCap, restCap) {
  if (!items.length) return [[]];
  const pages = [];
  let page = [], used = 0;
  for (let idx = 0; idx < items.length; idx++) {
    const item = items[idx];
    const height = heights[item.id] ?? 50;
    let groupHeight = height;
    if (item.is_section_header) {
      for (let next = idx + 1; next < items.length; next++) {
        groupHeight += heights[items[next].id] ?? 50;
        if (!items[next].is_section_header) break;
      }
    }
    const cap = pages.length ? restCap : firstCap;
    if (page.length && (tdfItemLayout(item).pageBreakBefore || used + groupHeight > cap)) {
      // Если заголовки уже стоят в конце страницы, забираем их к пункту.
      const headers = [];
      while (page.at(-1)?.is_section_header) headers.unshift(page.pop());
      if (page.length) pages.push(page);
      page = headers;
      used = headers.reduce((sum, h) => sum + (heights[h.id] ?? 50), 0);
    }
    page.push(item);
    used += height;
  }
  if (page.length) pages.push(page);
  return pages;
}
