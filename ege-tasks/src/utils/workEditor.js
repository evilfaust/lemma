// Редактор работы (3.9.625): правки состава, что в нём проверить, подписи.
// Без сети и React — тест workEditor.test.js.
//
// variants: [{ number, tasks: [запись tasks + личные поля из variantOrder] }].
// 🚨 Все правки возвращают НОВЫЙ массив: на прежних снимках держится «Отменить»,
// а прежние обработчики правили варианты на месте.
import { shuffleArray } from './shuffle';
import { withOrderExtras, variantOrder } from './variantOrder';
import { plural } from './todayDesk';
import { sameAnswerKey } from './workResults';
import { shortTopicTitle } from './topicLabel';
import { dayText } from './worksRows';
import { getWorkClass, workClassFields } from './workClass';
import { normalizeCodeQuery } from './taskCode';
import { parseSdamgiaSearch } from '../shared/utils/sdamgiaSearch';

/* ── Правки состава ── */

const editVariant = (variants, index, fn) => variants.map((v, i) => (i === index ? { ...v, tasks: fn(v.tasks || []) } : v));

const spliced = (list, at, remove, ...add) => {
  const next = [...list];
  next.splice(at, remove, ...add);
  return next;
};

const moved = (list, from, to) => {
  if (from === to || !list[from] || to < 0 || to >= list.length) return list;
  return spliced(spliced(list, from, 1), to, 0, list[from]);
};

export const hasTask = (variant, id) => (variant?.tasks || []).some(t => t.id === id);

/** at = null — в конец. Задача, которая уже стоит в варианте, второй раз не встаёт. */
export function insertTask(variants, index, at, task) {
  if (hasTask(variants[index], task.id)) return variants;
  return editVariant(variants, index, tasks => spliced(tasks, at ?? tasks.length, 0, task));
}

export const removeTask = (variants, index, at) => editVariant(variants, index, tasks => tasks.filter((_, i) => i !== at));

export function replaceTask(variants, index, at, task) {
  const taken = (variants[index]?.tasks || []).some((t, i) => i !== at && t.id === task.id);
  return taken ? variants : editVariant(variants, index, tasks => tasks.map((t, i) => (i === at ? task : t)));
}

export const moveTask = (variants, index, from, to) => editVariant(variants, index, tasks => moved(tasks, from, to));

/** В конец другого варианта; если там она уже есть — ничего не меняем. */
export function sendTask(variants, index, at, target) {
  const task = variants[index]?.tasks?.[at];
  if (!task || index === target || !variants[target] || hasTask(variants[target], task.id)) return variants;
  return insertTask(removeTask(variants, index, at), target, null, task);
}

/** Задание выше или ниже сразу во всех вариантах, где есть обе строки. */
export const moveRow = (variants, from, to) => variants.map(v => ({ ...v, tasks: moved(v.tasks || [], from, to) }));

const nextNumber = variants => variants.reduce((max, v) => Math.max(max, v.number || 0), 0) + 1;

export const addVariant = (variants, tasks = []) => [...variants, { number: nextNumber(variants), tasks: [...tasks] }];
export const removeVariant = (variants, index) => variants.filter((_, i) => i !== index);
export const shuffleVariant = (variants, index) => editVariant(variants, index, shuffleArray);

/** Настройка задачи на печатном листе (размер и место чертежа, место для решения). */
export const setTaskOption = (variants, index, at, key, value) => (
  editVariant(variants, index, tasks => tasks.map((t, i) => (i === at ? { ...t, [key]: value } : t)))
);

/** Задачу поправили в банке: новый текст — везде, личные настройки остаются. */
export const patchTask = (variants, task) => variants.map(v => ({
  ...v, tasks: (v.tasks || []).map(t => (t.id === task.id ? { ...t, ...task } : t)),
}));

export const dropTask = (variants, id) => variants.map(v => ({ ...v, tasks: (v.tasks || []).filter(t => t.id !== id) }));

/* ── Загрузка и сравнение ── */

/**
 * Запись варианта → { number, tasks } в порядке `order`. Задачи берутся из
 * expand и из `extra` (догруженные); каких нет нигде — в `missing`.
 */
export function readVariant(record, extra = new Map()) {
  const known = new Map((record.expand?.tasks || []).map(t => [t.id, t]));
  const ids = Array.isArray(record.tasks) && record.tasks.length ? record.tasks : [...known.keys()];
  const entries = new Map((Array.isArray(record.order) ? record.order : []).map(o => [o.taskId, o]));
  const place = (id, i) => entries.get(id)?.position ?? 999 + i;
  const sorted = ids.map((id, i) => [id, place(id, i)]).sort((a, b) => a[1] - b[1]).map(([id]) => id);
  const missing = [];
  const tasks = [];
  for (const id of sorted) {
    const task = known.get(id) || extra.get(id);
    if (task) tasks.push(withOrderExtras(task, entries.get(id)));
    else missing.push(id);
  }
  return { number: record.number, tasks, missing };
}

/** Снимок состава: что из вариантов уйдёт в базу. */
export const composition = variants => JSON.stringify(variants.map(v => ({
  number: v.number, tasks: (v.tasks || []).map(t => t.id), order: variantOrder(v.tasks),
})));

/* ── Параметры работы ── */

export const workMeta = work => ({
  title: work.title || 'Контрольная работа',
  workClass: getWorkClass(work),
  topic: work.topic || null,
  timeLimit: work.time_limit || null,
});

/** Что в параметрах отличается от записи: пишем только это, пусто — нечего. */
export function metaPatch(work, meta) {
  const saved = workMeta(work);
  const nextClass = workClassFields(meta.workClass);
  return {
    ...(meta.title.trim() !== saved.title.trim() ? { title: meta.title.trim() } : {}),
    ...(meta.topic !== saved.topic ? { topic: meta.topic } : {}),
    ...(meta.timeLimit !== saved.timeLimit ? { time_limit: meta.timeLimit } : {}),
    ...(JSON.stringify(nextClass) !== JSON.stringify(workClassFields(saved.workClass)) ? nextClass : {}),
  };
}

/* ── Повторы и копии ── */

export const SAME_COS = 0.995;
export const NEAR_COS = 0.96;

const ownPicture = task => Boolean(task.image || task.image_url || task.has_image);
const anyPicture = task => ownPicture(task) || /!\[[^\]]*\]\(/.test(task.statement_md || '');

// Знаки сохраняем: «x > 3» и «x < 3» — разные задачи.
const exactText = task => String(task.statement_md || '').replace(/\s+/g, '').replace(/[.,;]+$/, '');
const looseText = task => String(task.statement_md || '').replace(/!\[[^\]]*\]\([^)]*\)/g, '')
  .replace(/\\[a-z]+/gi, '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

// 'same' | 'other' | 'unknown' — у задачи без ответа сравнивать нечего.
function compareAnswers(a, b) {
  const [x, y] = [sameAnswerKey(a.answer), sameAnswerKey(b.answer)];
  if (!x || !y) return 'unknown';
  return x === y ? 'same' : 'other';
}

/**
 * Насколько две задачи — одна: 'same', 'near' или null.
 * cos — близость условий из сервиса похожих; без него работает сравнение текста.
 */
export function pairKind(a, b, cos = 0) {
  const answers = compareAnswers(a, b);
  const text = exactText(a);
  const equal = Boolean(text) && text === exactText(b);
  if (!equal && cos < NEAR_COS) return null;
  // «Найдите площадь фигуры на рисунке»: текст один, рисунки разные.
  if (ownPicture(a) || ownPicture(b) || (!equal && (anyPicture(a) || anyPicture(b)))) return answers === 'same' ? 'near' : null;
  if (equal) return 'same';
  return cos > SAME_COS && answers === 'same' ? 'same' : 'near';
}

/** Группы повторов варианта: [{ same, ids }], ids — в порядке задач. */
export function twinGroups(tasks, pairs = []) {
  const cosOf = new Map(pairs.flatMap(({ a, b, cos }) => [[`${a}|${b}`, cos], [`${b}|${a}`, cos]]));
  const groups = [];
  tasks.forEach((a, i) => tasks.slice(i + 1).forEach(b => {
    const kind = pairKind(a, b, cosOf.get(`${a.id}|${b.id}`));
    if (!kind) return;
    const same = kind === 'same';
    const joined = groups.filter(g => g.same === same && (g.ids.has(a.id) || g.ids.has(b.id)));
    const merged = { same, ids: new Set([a.id, b.id, ...joined.flatMap(g => [...g.ids])]) };
    joined.forEach(g => groups.splice(groups.indexOf(g), 1));
    groups.push(merged);
  }));
  return groups
    .map(g => ({ same: g.same, ids: tasks.map(t => t.id).filter(id => g.ids.has(id)) }))
    .sort((a, b) => b.same - a.same);
}

/** Та же задача другой записью банка: в «похожих» такая не нужна. */
export function isCopy(a, b) {
  if (a.id === b.id) return true;
  const text = looseText(a);
  if (!text || text !== looseText(b)) return false;
  const answers = compareAnswers(a, b);
  return anyPicture(a) || anyPicture(b) ? answers === 'same' : answers !== 'other';
}

/** Кандидаты без копий: ни задач из `taken`, ни друг друга. */
export function withoutCopies(candidates, taken = []) {
  const kept = [];
  for (const task of candidates) {
    if (![...taken, ...kept].some(t => isCopy(t, task))) kept.push(task);
  }
  return kept;
}

/* ── Поиск в банке ── */

/** Отбор панели → фильтры api. Код или номер «Решу» ищем по всему банку. */
export function bankFilters({ search = '', exam, topic, subtopic, difficulty, tags } = {}) {
  const query = search.trim();
  const code = normalizeCodeQuery(query);
  // «найти 3» тоже похоже на код — верим, если пробела нет или цифра в приставке.
  const isCode = code && (!/\s/.test(query) || /\d/.test(code.split('-')[0]));
  if (isCode || parseSdamgiaSearch(query).exact) return { search: query };
  return {
    ...(query ? { search: query } : {}),
    ...(topic ? { topic } : exam ? { exam_type: exam } : {}),
    ...(subtopic ? { subtopic } : {}),
    ...(difficulty ? { difficulty } : {}),
    ...(tags?.length ? { tags } : {}),
  };
}

/* ── Кто из класса уже решал ── */

/**
 * Ответы учеников (api.getTaskAnswerHistory) → Map id задачи →
 * { students, times: [{ key, date, title, students, correct }] }.
 * Считаются только ученики класса и сданные попытки других работ.
 */
export function solvedByClass(answers, { students, workId } = {}) {
  const roster = new Set(students);
  const byTask = new Map();
  for (const answer of answers) {
    const attempt = answer.expand?.attempt;
    const session = attempt?.expand?.session;
    if (!attempt || attempt.status === 'started' || !roster.has(attempt.student)) continue;
    if (workId && session?.work === workId) continue;
    const key = session?.work || attempt.session || session?.id || '';
    const times = byTask.get(answer.task) || byTask.set(answer.task, new Map()).get(answer.task);
    const time = times.get(key) || times.set(key, { key, date: '', title: session?.student_title || '', who: new Map() }).get(key);
    // Решал дважды — верно, если решил хотя бы раз.
    time.who.set(attempt.student, time.who.get(attempt.student) || Boolean(answer.is_correct));
    if (String(attempt.created) > time.date) time.date = String(attempt.created);
  }
  return new Map([...byTask].map(([task, times]) => [task, {
    students: new Set([...times.values()].flatMap(t => [...t.who.keys()])).size,
    times: [...times.values()].sort((a, b) => (a.date < b.date ? 1 : -1)).map(({ who, ...time }) => ({
      ...time, students: who.size, correct: [...who.values()].filter(Boolean).length,
    })),
  }]));
}

/** «Класс уже решал» — если решала хотя бы треть состава. */
export const classSolved = (entry, roster) => Boolean(entry && roster && entry.students >= roster / 3);

export function solvedText(entry, now = new Date()) {
  return entry.times.map(t => (
    `${dayText(t.date, now)} — ${t.students} ${plural(t.students, 'ученик', 'ученика', 'учеников')}, верно у ${t.correct}`
  )).join('; ');
}

/* ── Что проверить ── */

export const listText = items => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} и ${items.at(-1)}`);

/** Замечания к варианту: [{ key, ids, text }] — строка над задачами, она же отбор. */
export function variantChecks(tasks, { pairs = [], solved = new Map(), roster = 0 } = {}) {
  const numbers = ids => listText(ids.map(id => tasks.findIndex(t => t.id === id) + 1));
  const checks = twinGroups(tasks, pairs).map(({ same, ids }) => ({
    key: `${same ? 'same' : 'near'}:${ids[0]}`,
    ids,
    text: `№ ${numbers(ids)} ${same ? '— одна и та же задача' : 'почти одинаковые'}`,
  }));
  const add = (key, found, text) => {
    const ids = found.map(t => t.id);
    if (ids.length) checks.push({ key, ids, text: `№ ${numbers(ids)} ${text}` });
  };
  add('solved', tasks.filter(t => classSolved(solved.get(t.id), roster)), 'класс уже решал');
  add('answer', tasks.filter(t => !String(t.answer ?? '').trim()), 'без ответа');
  return checks;
}

/** Повторы одной задачи: [{ same, numbers: [номера остальных] }]. */
export function twinsOf(id, tasks, groups) {
  return groups.filter(g => g.ids.includes(id)).map(g => ({
    same: g.same,
    numbers: g.ids.filter(other => other !== id).map(other => tasks.findIndex(t => t.id === other) + 1),
  }));
}

/* ── Варианты рядом ── */

const subtopicId = task => (Array.isArray(task.subtopic) ? task.subtopic[0] : task.subtopic) || '';
export const taskType = task => subtopicId(task) || task.topic || '';

/** Номера строк (с нуля), где у вариантов задачи разных типов. */
export function mismatchedRows(variants) {
  const rows = Math.max(0, ...variants.map(v => v.tasks.length));
  return Array.from({ length: rows }, (_, i) => i)
    .filter(i => new Set(variants.map(v => v.tasks[i]).filter(Boolean).map(taskType)).size > 1);
}

/** Разнобой в паре строк — похоже на ошибку; почти везде — так и задумано. */
export function mismatchNote(variants) {
  const rows = Math.max(0, ...variants.map(v => v.tasks.length));
  const odd = mismatchedRows(variants);
  if (!rows) return null;
  if (!odd.length) return { text: 'Типы задач во всех вариантах совпадают', rows: [] };
  if (odd.length > rows / 3) return { text: `Варианты собраны из разных типов задач: совпадают ${rows - odd.length} из ${rows}`, rows: [] };
  const numbers = listText(odd.map(i => i + 1));
  return { text: `В ${odd.length === 1 ? 'задании' : 'заданиях'} ${numbers} у вариантов разные типы задач`, rows: odd };
}

/* ── Подписи ── */

/** Чем одна задача отличается от другой в списке: темой, подтемой или кодом. */
export function taskLabels(tasks, { topics = new Map(), subtopics = new Map() } = {}) {
  const topic = t => shortTopicTitle((topics.get(t.topic) || t.expand?.topic)?.title || '');
  const sub = t => subtopics.get(subtopicId(t))?.name || '';
  const various = of => new Set(tasks.map(of)).size > 1;
  const pick = various(t => t.topic) ? t => topic(t) || sub(t) : various(subtopicId) ? sub : () => '';
  return tasks.map(t => pick(t) || t.code || 'Без кода');
}

export const subtopicName = (task, subtopics) => subtopics.get(subtopicId(task))?.name || '';

/** Markdown всей работы (для Obsidian). */
export function workMarkdown(title, variants) {
  const parts = variants.map(v => `## Вариант ${v.number}\n\n${(v.tasks || []).map((t, i) => (
    `**${i + 1}.** \`${t.code}\`\n\n${t.statement_md}\n\n${t.answer ? `> **Ответ:** ${t.answer}\n\n` : ''}---\n\n`
  )).join('')}`);
  return `# ${title}\n\n${parts.join('')}`;
}
