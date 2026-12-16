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

/**
 * Пункты карточки урока — по тому, КОГДА их делать (v3.9.569): ученик
 * с первого взгляда отличает классную работу от домашней. Раньше карточка
 * делилась на «Обязательно / Материалы», а «ДЗ к этому уроку» / «на уроке»
 * стояло серой подписью под каждым пунктом — при 10–12 заданиях на паре
 * домашнее и классное сливались. Обязательность теперь — метка «по желанию».
 */
export const LESSON_GROUPS = [
  { key: 'due', label: 'ДЗ к этому уроку', tone: 'hw' },
  { key: 'class', label: 'На уроке', tone: 'class' },
  { key: 'next', label: 'ДЗ к следующему уроку', tone: 'hw' },
  { key: 'results', label: 'Результаты', tone: 'result' },
];

/** Группа своего пункта урока: 'due' | 'class' | 'next' | 'results'. */
export function lessonItemGroup(item) {
  if (item?.kind === 'paper') return 'results';
  if (item?.role === 'homework') return item.due === 'next' ? 'next' : 'due';
  return 'class';
}

/**
 * Группы карточки: `incoming` — ДЗ, заданное на прошлых уроках к этому
 * (`{ item, from }`), идёт в «ДЗ к этому уроку». Пустые группы не отдаются.
 */
export function groupLessonItems(lesson, incoming = []) {
  const buckets = new Map(LESSON_GROUPS.map(g => [g.key, []]));
  for (const entry of incoming) buckets.get(entry.item?.kind === 'paper' ? 'results' : 'due').push(entry);
  for (const item of Array.isArray(lesson?.items) ? lesson.items : []) {
    buckets.get(lessonItemGroup(item)).push({ item, from: lesson });
  }
  return LESSON_GROUPS.map(g => ({ ...g, entries: buckets.get(g.key) })).filter(g => g.entries.length);
}

/** Метка «по желанию» — только у того, что делают (работа, условия), не у файлов. */
export function isOptionalTask(item, required) {
  return !required && (item?.kind === 'work' || item?.kind === 'show');
}
