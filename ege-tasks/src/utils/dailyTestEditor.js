import { dailyFileUrl, dailyMediaMarkdown } from './dailyTestMedia';

export function dailyEditorVariants(snapshot, token) {
  return (snapshot.variants || []).map(variant => ({ ...variant, tasks: variant.tasks.map(task => ({
    ...task, id: task.source_task || `edt-${variant.number}-${task.key}`, daily_source_task: task.source_task || '',
    isDraft: !task.source_task, subtopic: task.subtopics || [],
    statement_md: dailyMediaMarkdown(task.statement_md, token),
    solution_md: dailyMediaMarkdown(task.solution_md || '', token),
    criteria_md: dailyMediaMarkdown(task.criteria_md || '', token),
    image: '', image_url: dailyFileUrl(task.image || '', token), has_image: task.show_image,
    ...(task.edited ? { daily_edited: true } : {}),
  })) }));
}

// Полный редактор умеет возвращать File. В ЕДТ изображение принадлежит
// снимку черновика; карточка банка при применении не изменяется.
export async function dailyLocalTask(task, patch) {
  let imageUrl;
  if (patch.image instanceof Blob) imageUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = reject; reader.readAsDataURL(patch.image);
  });
  return { ...task, ...patch, image: '', image_url: imageUrl ?? (patch.image === null ? '' : patch.image_url ?? task.image_url ?? ''),
    // Банк хранит имя файла, редактор снимка — полный URL.
    ...(imageUrl || patch.image === null ? { has_image: !!imageUrl } : {}), daily_edited: true };
}

export function withoutToken(text) {
  return String(text || '').replace(/([?&])token=[^\s)&#]+&?/g, '$1').replace(/\?(?=[)\s]|$)/g, '').replace(/&(?=[)\s]|$)/g, '');
}

export function dailyEditorPayload(variants, getImageUrl = () => '') {
  return variants.map((variant, index) => ({ number: index + 1, tasks: variant.tasks.map(task => ({
    source_task: task.daily_source_task ?? (task.isDraft ? '' : task.id), topic: task.topic,
    subtopics: Array.isArray(task.subtopic) ? task.subtopic : [], statement_md: withoutToken(task.statement_md),
    answer: String(task.answer ?? ''), solution_md: withoutToken(task.solution_md), criteria_md: withoutToken(task.criteria_md),
    image: withoutToken(task.image_url || (task.image ? getImageUrl(task) : '')), show_image: !!task.has_image,
    // Правка задачи банка: «Сохранить как работу» сверит её с карточкой.
    ...(task.daily_edited ? { edited: true } : {}),
  })) }));
}

/**
 * Исправление карточки банка правкой из редактора ЕДТ (решение 08.12.2026):
 * только поля, которые учитель мог изменить, без токенов файлов снимка.
 * Картинка уходит, только если её заменили или убрали.
 */
export function dailyBankPatch(task, values) {
  const patch = {
    statement_md: withoutToken(values.statement_md ?? task.statement_md),
    answer: String(values.answer ?? task.answer ?? ''),
    solution_md: withoutToken(values.solution_md ?? task.solution_md),
    // Критерии окно отдаёт, только если их правили.
    ...('criteria_md' in values ? { criteria_md: withoutToken(values.criteria_md) } : {}),
  };
  if (values.image instanceof Blob) Object.assign(patch, { image: values.image, image_url: '', has_image: true });
  else if (values.image === null) Object.assign(patch, { image: null, image_url: '', has_image: false });
  else if (values.image_url !== undefined && withoutToken(values.image_url) !== withoutToken(task.image_url) && !/^data:/i.test(values.image_url || '')) {
    Object.assign(patch, { image_url: withoutToken(values.image_url), has_image: !!values.image_url });
  }
  return patch;
}

/** Задание снимка после исправления карточки: содержимое — как у банка. */
export function dailyTaskFromBank(task, record, imageUrl) {
  return { ...task, statement_md: record.statement_md ?? task.statement_md, answer: record.answer ?? task.answer,
    solution_md: record.solution_md ?? task.solution_md, criteria_md: record.criteria_md ?? task.criteria_md, image: '', image_url: imageUrl,
    has_image: !!record.has_image, daily_edited: true, daily_bank_fixed: true };
}
