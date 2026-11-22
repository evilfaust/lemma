import { dailyFileUrl, dailyMediaMarkdown } from './dailyTestMedia';

export function dailyEditorVariants(snapshot, token) {
  return (snapshot.variants || []).map(variant => ({ ...variant, tasks: variant.tasks.map(task => ({
    ...task, id: task.source_task || `edt-${variant.number}-${task.key}`, daily_source_task: task.source_task || '',
    isDraft: !task.source_task, subtopic: task.subtopics || [],
    statement_md: dailyMediaMarkdown(task.statement_md, token),
    solution_md: dailyMediaMarkdown(task.solution_md || '', token),
    image: '', image_url: dailyFileUrl(task.image || '', token), has_image: task.show_image,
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

function withoutToken(text) {
  return String(text || '').replace(/([?&])token=[^\s)&#]+&?/g, '$1').replace(/\?(?=[)\s]|$)/g, '').replace(/&(?=[)\s]|$)/g, '');
}

export function dailyEditorPayload(variants, getImageUrl = () => '') {
  return variants.map((variant, index) => ({ number: index + 1, tasks: variant.tasks.map(task => ({
    source_task: task.daily_source_task ?? (task.isDraft ? '' : task.id), topic: task.topic,
    subtopics: Array.isArray(task.subtopic) ? task.subtopic : [], statement_md: withoutToken(task.statement_md),
    answer: String(task.answer ?? ''), solution_md: withoutToken(task.solution_md), criteria_md: withoutToken(task.criteria_md),
    image: withoutToken(task.image_url || (task.image ? getImageUrl(task) : '')), show_image: !!task.has_image,
  })) }));
}
