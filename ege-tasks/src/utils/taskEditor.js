/**
 * Правила окна правки задачи (TaskEditModal): что лежит в форме, что изменил
 * учитель, что уйдёт на сервер и как объяснить сбой. Без React и сети.
 */

/**
 * Источник — одна строка. Поле «Источник» (Select с вводом своего значения)
 * отдаёт массив, а текстовое поле PocketBase массив молча превращает в пустую
 * строку: источник у задачи стирался (до 3.9.628).
 */
export function sourceText(value) {
  if (!Array.isArray(value)) return String(value ?? '').trim();
  return value.map((item) => String(item ?? '').trim()).filter(Boolean).join(', ');
}

/** Выбор в поле «Источник»: новое значение заменяет прежнее. */
export const pickSource = (value) => (Array.isArray(value) ? sourceText(value.slice(-1)) : sourceText(value));

/** Поля формы для задачи (без задачи — пустая форма новой). */
export function taskFormValues(task) {
  return {
    topic: task?.topic || undefined,
    subtopic: task?.subtopic || undefined,
    difficulty: task?.difficulty,
    answer: task?.answer || '',
    statement_md: task?.statement_md || '',
    solution_md: task?.solution_md || '',
    source: sourceText(task?.source),
    year: task?.year || undefined,
    tags: task?.tags || [],
    image_url: task?.image_url || '',
    criteria_md: task?.criteria_md || '',
    max_score: task?.max_score || null,
    // Метка «Проверить LaTeX»: null — не трогали, иначе какой ей быть.
    review: null,
  };
}

/** Что меняют инструменты и ИИ — это снимает и возвращает «Отменить». */
export const TOOL_FIELDS = ['statement_md', 'answer', 'solution_md', 'criteria_md', 'max_score', 'review'];
export const toolValues = (values) => Object.fromEntries(TOOL_FIELDS.map((key) => [key, values?.[key]]));

// «Пусто» у разных полей пишется по-разному (undefined, null, '', []), одна
// подтема приходит массивом, а из списка выбирается строкой, порядок тегов не важен.
const comparable = (value) => (Array.isArray(value) ? value : [value])
  .filter((item) => item != null && item !== '')
  .map(String)
  .sort()
  .join('\u0000');
const same = (a, b) => comparable(a) === comparable(b);

/** Своя картинка задачи: файл или ссылка (картинки внутри текста не в счёт). */
export const hasPicture = (task) => Boolean(task?.image || task?.image_url);

/**
 * Что отправить про картинку. picture = { kind, file, url }, kind — последнее
 * действие учителя: 'file' (загрузил или нарисовал), 'url' (ввёл ссылку),
 * 'removed' (убрал), null (не трогал).
 * 🚨 Картинку не трогали — поля картинки не отправляем вовсе: признак «с
 * картинкой» бывает включён и без файла, а переключение вкладок — не действие.
 */
export function imagePatch(task, { kind = null, file, url } = {}) {
  if (kind === 'file') return { image: file, image_url: '', has_image: true };
  if (kind === 'removed') return hasPicture(task) ? { image: null, image_url: '', has_image: false } : {};
  if (kind === 'url') {
    const next = String(url || '').trim();
    if (next === (task?.image_url || '')) return {};
    // Ссылку убрали, а файл у задачи есть — картинкой снова становится он.
    return { image_url: next, has_image: Boolean(next || task?.image) };
  }
  return {};
}

/**
 * Критерии, балл и метка «Проверить LaTeX» уходят, только если их изменили:
 * у большинства задач этих полей нет вовсе.
 */
function extraPatch(task, { review, ...values }) {
  const patch = {};
  if (!same(values.criteria_md, task?.criteria_md)) patch.criteria_md = values.criteria_md || '';
  if (!same(values.max_score || null, task?.max_score || null)) patch.max_score = values.max_score || 0;
  if (review != null && review !== Boolean(task?.latex_needs_review)) patch.latex_needs_review = review;
  return patch;
}

/** Есть ли в окне правки, которые пропадут при закрытии. */
export function hasTaskChanges(task, { values = {}, picture } = {}) {
  const was = taskFormValues(task);
  // Адрес картинки меняет что-то, только если его ввёл учитель: это решает imagePatch,
  // а критерии, балл и метку — extraPatch.
  const fields = Object.keys(was).filter((key) => !['image_url', 'criteria_md', 'max_score', 'review'].includes(key)
    // У новой задачи выбор темы или сложности — ещё не работа, которую жалко потерять.
    && (task || ['statement_md', 'answer', 'solution_md', 'source', 'tags'].includes(key)));
  return fields.some((key) => !same(values[key], was[key]))
    || Object.keys(imagePatch(task, picture)).length > 0
    || Object.keys(extraPatch(task, values)).length > 0;
}

/** Данные задачи для сохранения. part — часть экзамена по теме, для новой задачи. */
export function taskPatch(task, { values, picture, part }) {
  const patch = {
    topic: values.topic,
    subtopic: values.subtopic || null,
    difficulty: values.difficulty,
    answer: values.answer || '',
    statement_md: values.statement_md || '',
    solution_md: values.solution_md || '',
    source: sourceText(values.source),
    year: values.year || null,
    tags: values.tags || [],
    ...extraPatch(task, values),
    ...imagePatch(task, picture),
    ...(!task && part ? { exam_part: part } : {}),
  };
  // Текст поправили — метка «Проверить LaTeX» снята. После «Перепарсить» она
  // выставлена по свежему тексту (values.review), её не трогаем.
  if (values.review == null && task?.latex_needs_review
    && ('criteria_md' in patch || !same(patch.statement_md, task.statement_md) || !same(patch.solution_md, task.solution_md))) {
    patch.latex_needs_review = false;
  }
  return patch;
}

/** Списки справочника вместе с только что созданным в окне: фоновое обновление его не теряет. */
export const withCreated = (list, created) => (created.length
  ? [...list, ...created.filter((item) => !list.some((known) => known.id === item.id))]
  : list);

/** Почему не сохранилось — словами. userText ставит тот, кто сохраняет. */
export function saveErrorText(error) {
  if (error?.userText) return error.userText;
  switch (error?.status) {
    case 0: return 'Нет связи с сервером.';
    case 401: case 403: return 'Сервер не разрешил правку. Возможно, закончился вход: войдите в другой вкладке.';
    // Просроченный вход PocketBase тоже отвечает «не найдено».
    case 404: return 'Задачи нет в банке или закончился вход: проверьте в другой вкладке.';
    case 413: return 'Рисунок слишком большой.';
    default: break;
  }
  const fields = error?.response?.data || error?.data?.data || {};
  const names = { image: 'рисунок', image_url: 'ссылка на рисунок', topic: 'тема', subtopic: 'подтема', difficulty: 'сложность',
    statement_md: 'условие', answer: 'ответ', solution_md: 'решение', source: 'источник', year: 'год', tags: 'теги', criteria_md: 'критерии',
    max_score: 'балл' };
  const bad = Object.keys(fields).map((key) => names[key] || key);
  return bad.length ? `Сервер не принял: ${bad.join(', ')}.` : 'Сервер не ответил как нужно.';
}

/**
 * Перед удалением нескольких задач: свободные, стоящие где-то и решённые
 * учениками (их удалять нельзя — пропали бы ответы).
 * @param usage — Map(id → места) из api.getTasksUsage
 */
export function splitByUsage(tasks, usage) {
  const plan = { free: [], used: [], answered: [] };
  for (const task of tasks) {
    const places = usage.get(task.id) || [];
    if (places.includes('ответы учеников')) plan.answered.push(task);
    else if (places.length) plan.used.push({ task, places });
    else plan.free.push(task);
  }
  return plan;
}

/**
 * Соседи задачи в списке, из которого открыли окно: { label, prev, next } для
 * TaskEditModal. Список из одной задачи или без неё — соседей нет.
 * Повторов в списке быть не должно: соседом задачи стала бы она сама.
 * @param open — (элемент списка) => void | Promise
 */
export function taskNav(list, id, open, label = (at) => `${at + 1} из ${list.length}`) {
  const at = list.findIndex((item) => item.id === id);
  if (at < 0 || list.length < 2) return undefined;
  const go = (item) => (item ? () => open(item) : null);
  return { label: label(at), prev: go(list[at - 1]), next: go(list[at + 1]) };
}

/** Задачи вариантов подряд, каждая один раз — для taskNav; place — где стоит. */
export function variantTaskList(variants) {
  const seen = new Set();
  return variants.flatMap((variant, index) => variant.tasks.map((task, at) => ({
    id: task.id, task,
    place: `${variants.length > 1 ? `Вариант ${variant.number || index + 1} · ` : ''}${at + 1} из ${variant.tasks.length}`,
  }))).filter(({ id }) => id && !seen.has(id) && seen.add(id));
}
