/** Представление уроков: группировка не меняет сроки, материалы и результаты. */
export function groupLessonHomework(feed) {
  const groups = new Map();
  for (const entry of feed) {
    const { from, due } = entry;
    const key = `${from.group || ''}:${from.owner || ''}:${due?.id || 'pending'}`;
    if (!groups.has(key)) groups.set(key, { key, from, due, entries: [] });
    groups.get(key).entries.push(entry);
  }
  return [...groups.values()];
}

// Сокращаем только действительно общий префикс нумерованных работ.
// Контекст остаётся видимым над строками; исходное название сохраняется.
export function lessonPresentationRows(entries) {
  const parts = entries.map(entry => {
    const match = /^(.*) · (\d{1,2}\.\s+.+)$/u.exec(entry.item.title || '');
    return { entry, prefix: match?.[1] || '', short: match?.[2] || '' };
  });
  const count = new Map();
  for (const p of parts) if (p.prefix) count.set(p.prefix, (count.get(p.prefix) || 0) + 1);
  return parts.map((p, index) => ({ entry: p.entry, index,
    context: count.get(p.prefix) > 1 ? p.prefix : '',
    title: count.get(p.prefix) > 1 ? p.short : p.entry.item.title,
  }));
}

export function visibleLessonRows(rows, expanded) {
  if (expanded || rows.length <= 3) return rows;
  const picked = new Set([0, 1]);
  const different = rows.findIndex((row, i) => i > 1 && row.context !== rows[0].context);
  picked.add(different >= 0 ? different : 2);
  return rows.filter((_, i) => picked.has(i));
}
