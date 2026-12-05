export const DEFAULT_KIM_COVER_TITLE = 'Тренировочная работа по МАТЕМАТИКЕ';

export function kimCoverDefaults(variant, kimMeta, level = '') {
  return {
    title: kimMeta.coverTitle?.trim() || DEFAULT_KIM_COVER_TITLE,
    class: kimMeta.classNum ? `${kimMeta.classNum} класс` : '',
    date: kimMeta.displayDate || '',
    variant: `Вариант ${kimMeta.variantNumberOverride || variant.number}`,
    level,
  };
}

/** Титул, колонтитулы и ответы используют одни значения, включая скрытые строки. */
export function resolveKimCoverHead(variant, kimMeta, level = '') {
  const defaults = kimCoverDefaults(variant, kimMeta, level);
  return Object.fromEntries(Object.entries(defaults).map(([field, value]) => {
    const key = field === 'variant' ? `variant:${variant.number}` : field;
    return [field, kimMeta.coverEdits?.[key] ?? value];
  }));
}

export function kimPageHeader(variant, kimMeta, examLabel = '') {
  const head = resolveKimCoverHead(variant, kimMeta, examLabel);
  return ['Математика', examLabel && head.level, head.class, head.variant].filter(Boolean).join('. ');
}
