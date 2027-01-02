// Новая страница задач (v3.9.659): отбор, счётчики по темам, порядок, адрес.
// Чистые правила без React и сети; список банка отдаёт хук task_desk.pb.js.
import { EXAM_TYPE_OPTIONS } from './examTypes';
import { parseCode, normalizeCodeQuery, topicPrefix } from './taskCode';
import { parseSdamgiaSearch } from '../shared/utils/sdamgiaSearch';

export const FLAG = { picture: 1, answer: 2, solution: 4, review: 8 };
export const DIFFICULTIES = ['', 'базовый', 'средний', 'повышенный', 'высокий', 'олимпиадный'];
export const WEAK_STUDENTS = 3; // меньше решавших — о классе ещё ничего не скажешь
export const WEAK_SHARE = 0.6;

/* ── Список банка ── */

/** Ответ хука { fields, rows } → записи. Не тот вид — ошибка: пустой банк показывать нельзя. */
export function readIndex(data) {
  if (!Array.isArray(data?.rows) || !data.fields?.includes('id')) throw new Error('Список задач пришёл в неизвестном виде');
  return data.rows.map((row) => {
    const entry = {};
    data.fields.forEach((name, i) => { entry[name] = row[i]; });
    return entry;
  });
}

const has = (value) => Boolean(String(value ?? '').trim());
const listOf = (value) => (Array.isArray(value) ? value : value ? [value] : []);

/** Запись задачи после правки → запись списка; где стоит и как решали — прежнее. */
export function entryOf(task, old) {
  return {
    works: 0, solved: 0, correct: 0, ...old,
    id: task.id, code: task.code, created: String(task.created || old?.created || '').slice(0, 16),
    topic: task.topic || '', subtopic: listOf(task.subtopic), tags: listOf(task.tags),
    difficulty: task.difficulty, source: task.source || '', year: task.year || 0,
    flags: (task.has_image ? FLAG.picture : 0) + (has(task.answer) ? FLAG.answer : 0)
      + (has(task.solution_md) ? FLAG.solution : 0) + (task.latex_needs_review ? FLAG.review : 0),
  };
}

/* ── Поиск ── */

/** Слова запроса без «ё» и регистра; одиночные буквы не ищем — они есть в каждой задаче. */
export function searchWords(query) {
  return [...new Set(String(query || '').toLocaleLowerCase('ru').replace(/ё/g, 'е')
    .split(/[\s,;!?«»"()]+/).map((word) => word.replace(/^[.:—–-]+|[.:—–-]+$/g, '')).filter((word) => word.length > 1))];
}

/** Написания слова для LIKE: строчными и с заглавной, с «ё» на месте каждой «е» (в слове она одна). */
export function wordForms(word) {
  const spelled = [word, ...[...word].flatMap((ch, i) => (ch === 'е' ? [`${word.slice(0, i)}ё${word.slice(i + 1)}`] : []))];
  return [...new Set(spelled.flatMap((form) => [form, form.charAt(0).toLocaleUpperCase('ru') + form.slice(1)]))];
}

/** Строка поиска → запрос хука или null, если искать нечего. */
export function searchBody(query) {
  const text = String(query || '').trim();
  if (text.length < 2) return null;
  const sdamgia = parseSdamgiaSearch(text);
  if (sdamgia.exact) return { sdamgia: sdamgia.id };
  // Длинное слово реже встречается: с него сервер отсеивает быстрее.
  const words = searchWords(text).sort((a, b) => b.length - a.length);
  const code = normalizeCodeQuery(text) || (/\s/.test(text) ? '' : text.toUpperCase());
  return {
    words: words.map(wordForms), code, old: text, ...(sdamgia.id ? { sdamgia: sdamgia.id } : {}),
  };
}

/** Искать по смыслу? Код и номер «Решу» — всегда по словам: смысла в них нет. */
export function searchesMeaning(view) {
  const text = view.q.trim();
  return Boolean(view.meaning) && text.length > 1 && !normalizeCodeQuery(text) && !parseSdamgiaSearch(text).id;
}
/** Переключить «По словам · По смыслу»: вместе с поиском меняется и порядок. */
export const withMeaning = (view, meaning) => ({
  ...view, meaning, inSolution: false, sort: meaning ? 'near' : view.sort === 'near' ? EMPTY_VIEW.sort : view.sort,
});

/** Ответ поиска по смыслу [[id, близость, группа]] → { found: Map id → близость, groups: Map id → группа }. */
export function readMeaning(items) {
  return { found: new Map(items.map(([id, near]) => [id, near])), groups: new Map(items.map(([id, , group]) => [id, group])) };
}

/**
 * Одинаковые задачи с разными числами — одной строкой: первая по порядку, у неё
 * `more` — сколько ещё таких же. Раскрытые (`opened` — Set групп) стоят следом.
 * @returns {{ rows: { entry, group, more, twin }[], different: number }}
 */
export function foldSame(list, groups, opened) {
  const members = new Map();
  for (const entry of list) {
    const group = groups.get(entry.id) ?? entry.id;
    if (members.has(group)) members.get(group).push(entry); else members.set(group, [entry]);
  }
  const rows = [...members].flatMap(([group, [first, ...others]]) => [
    { entry: first, group, more: others.length, twin: false },
    ...(opened.has(group) ? others.map((entry) => ({ entry, group, more: 0, twin: true })) : []),
  ]);
  return { rows, different: members.size };
}

/* ── Темы ── */

const EXAM_ORDER = new Map(EXAM_TYPE_OPTIONS.map(({ value }, i) => [value, i]));
const examOf = (topic) => (EXAM_ORDER.has(topic?.exam_type) ? topic.exam_type : 'other');

/** Темы по порядку экзамена и номера: [{ id, title, exam, prefix, archived }]; архивные — в конце своего экзамена. */
export function orderTopics(topics) {
  const key = (topic) => [
    EXAM_ORDER.get(examOf(topic)), topic.archived ? 1 : 0, Number(topic.ege_number) || 999, Number(topic.order) || 0,
  ];
  return [...topics].sort((a, b) => {
    const [x, y] = [key(a), key(b)];
    const at = x.findIndex((value, i) => value !== y[i]);
    return at < 0 ? String(a.title).localeCompare(String(b.title), 'ru') : x[at] - y[at];
  }).map((topic) => ({
    id: topic.id, title: topic.title, exam: examOf(topic), prefix: topicPrefix(topic), archived: Boolean(topic.archived),
  }));
}

/* ── Отбор ── */

export const EMPTY_VIEW = {
  q: '', meaning: false, inSolution: false, exam: '', topic: '', sub: '', group: '', mode: '', free: false, difficulty: '', source: '',
  tags: [], year: '', picture: false, solution: false, noAnswer: false, review: false, noTopic: false, sort: 'code', task: '',
};
export const MODES = [
  { value: '', label: 'все' }, { value: 'new', label: 'не решали' },
  { value: 'done', label: 'решали' }, { value: 'weak', label: 'решили плохо' },
];
export const SORTS = [
  { value: 'code', label: 'По номерам' }, { value: 'hard', label: 'Хуже решают — выше' },
  { value: 'difficulty', label: 'По сложности' }, { value: 'fresh', label: 'Сначала новые' },
];

export const NEAR_SORT = { value: 'near', label: 'Ближе по смыслу' };

const FILTERS = ['mode', 'free', 'difficulty', 'source', 'tags', 'year', 'picture', 'solution', 'noAnswer', 'review', 'noTopic'];
const isSet = (value) => (Array.isArray(value) ? value.length > 0 : Boolean(value));
/** Сколько фильтров включено (тема, класс без условия, поиск и порядок — не фильтры). */
export const activeFilters = (view) => FILTERS.filter((key) => isSet(view[key]) && (key !== 'mode' || view.group)).length;
export const clearFilters = (view) => ({ ...view, ...Object.fromEntries(FILTERS.map((key) => [key, EMPTY_VIEW[key]])) });

export const isWeak = (score) => Boolean(score && score.n >= WEAK_STUDENTS && score.c / score.n < WEAK_SHARE);

/** Подходит ли задача под фильтры, кроме темы. scores — ответы класса, null — не прочитаны. */
function matcher(view, { scores }) {
  const flag = (entry, bit) => Boolean(entry.flags & bit);
  const mode = view.group && scores ? view.mode : '';
  return (entry) => {
    const score = mode && scores.get(entry.id);
    return !((mode === 'new' && score) || (mode === 'done' && !score) || (mode === 'weak' && !isWeak(score))
      || (view.free && entry.works)
      || (view.difficulty && String(entry.difficulty) !== String(view.difficulty))
      || (view.source && entry.source !== view.source)
      || (view.year && String(entry.year) !== String(view.year))
      || (view.tags.length && !view.tags.some((tag) => entry.tags.includes(tag)))
      || (view.picture && !flag(entry, FLAG.picture))
      || (view.solution && !flag(entry, FLAG.solution))
      || (view.noAnswer && flag(entry, FLAG.answer))
      || (view.review && !flag(entry, FLAG.review))
      || (view.noTopic && entry.topic));
  };
}

const share = (score) => (score?.n ? score.c / score.n : 2); // не решали — в конец
const rest = (entry) => (entry.solved ? { n: entry.solved, c: entry.correct } : null);

function comparator(view, ranks, scores, found) {
  const seq = (entry) => parseCode(entry.code)?.seq ?? 1e6;
  const byCode = (a, b) => a.rank - b.rank || a.seq - b.seq || (a.entry.code < b.entry.code ? -1 : 1);
  const byKey = (x, y) => x.key - y.key || byCode(x, y);
  const key = {
    hard: (entry) => share(view.group && scores ? scores.get(entry.id) : rest(entry)),
    difficulty: (entry) => Number(entry.difficulty) || 9,
    near: (entry) => -(found?.get(entry.id) ?? 0),
  }[view.sort];
  const wrap = (entry) => ({ entry, rank: ranks.get(entry.topic) ?? 1e6, seq: seq(entry), key: key?.(entry) ?? 0 });
  if (view.sort === 'fresh') {
    return [wrap, (a, b) => (a.entry.created === b.entry.created ? byCode(a, b) : a.entry.created < b.entry.created ? 1 : -1)];
  }
  return [wrap, key ? byKey : byCode];
}

/**
 * Что показать.
 * @param found — Map id → 1 (условие, код) | 0 (слова только с решением) | близость по смыслу; null — поиска нет
 * @param scores — Map id → { n, c, at }: как решал выбранный класс; null — неизвестно
 * @returns {{ list, topics, subs, exams, solutionOnly, elsewhere }}
 *   topics/subs/exams — Map «сколько подходит», solutionOnly — сколько ещё задач
 *   нашлось только с решением, elsewhere — сколько найдено в других темах
 */
export function selectTasks(entries, view, { topics, found = null, scores = null }) {
  const fits = matcher(view, { scores });
  const ranks = new Map(topics.map(({ id }, i) => [id, i]));
  const exams = new Map(topics.map(({ id, exam }) => [id, exam]));
  const counts = { topics: new Map(), subs: new Map(), exams: new Map() };
  const add = (map, key) => map.set(key, (map.get(key) || 0) + 1);
  // С поиском и «без темы» экзамен не ограничивает: ищут по всему банку.
  const wide = Boolean(found) || view.noTopic;
  const here = (entry) => (view.topic ? entry.topic === view.topic && (!view.sub || entry.subtopic.includes(view.sub))
    
    : wide || !view.exam || view.exam === 'all' || (exams.get(entry.topic) || 'other') === view.exam);
  const list = [];
  let solutionOnly = 0;
  let total = 0;
  for (const entry of entries) {
    const hit = found ? found.get(entry.id) : 1;
    if (hit === undefined || !fits(entry)) continue;
    if (!hit && !view.inSolution) { if (here(entry)) solutionOnly += 1; continue; }
    total += 1;
    add(counts.topics, entry.topic);
    add(counts.exams, exams.get(entry.topic) || 'other');
    if (view.topic === entry.topic) entry.subtopic.forEach((id) => add(counts.subs, id));
    if (here(entry)) list.push(entry);
  }
  const [wrap, compare] = comparator(view, ranks, scores, found);
  return {
    list: list.map(wrap).sort(compare).map(({ entry }) => entry),
    ...counts, solutionOnly, total, elsewhere: total - list.length,
  };
}

/* ── Адрес ── */

const TEXT = { q: 'q', exam: 'exam', topic: 'topic', sub: 'sub', group: 'class', mode: 'mode', difficulty: 'dif', source: 'source', year: 'year', sort: 'sort', task: 'task' };
const SWITCH = { meaning: 'mean', inSolution: 'insol', free: 'free', picture: 'pic', solution: 'sol', noAnswer: 'noanswer', review: 'review', noTopic: 'notopic' };

export function viewToParams(view) {
  const params = new URLSearchParams();
  for (const [key, name] of Object.entries(TEXT)) if (view[key] && view[key] !== EMPTY_VIEW[key]) params.set(name, view[key]);
  for (const [key, name] of Object.entries(SWITCH)) if (view[key]) params.set(name, '1');
  if (view.tags.length) params.set('tags', view.tags.join(','));
  return params;
}

export function paramsToView(params) {
  const view = { ...EMPTY_VIEW };
  for (const [key, name] of Object.entries(TEXT)) view[key] = params.get(name) || EMPTY_VIEW[key];
  for (const [key, name] of Object.entries(SWITCH)) view[key] = params.get(name) === '1';
  view.tags = (params.get('tags') || '').split(',').filter(Boolean);
  if (!MODES.some(({ value }) => value === view.mode)) view.mode = '';
  if (!SORTS.some(({ value }) => value === view.sort)) view.sort = view.meaning && view.sort === NEAR_SORT.value ? view.sort : EMPTY_VIEW.sort;
  return view;
}

/* ── Строка задачи ── */

const DRAWING = /^ {0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?^ {0,3}\1[^\n]*$/gm;
const PICTURE = /!\[[^\]\n]*\]\([^)\n]*\)(?:[ \t]*\{(?:s|m|l|xl)\})?/gi;

/** Условие для двух строк списка: без рисунков, чертежей и таблиц. */
export function rowText(md) {
  return String(md || '').replace(DRAWING, ' ').replace(PICTURE, ' ').replace(/^\s*\|.*\|\s*$/gm, ' ')
    .replace(/\n{2,}/g, '\n').trim();
}

/** Первая картинка условия (markdown), если единственного рисунка нет. */
export const firstPicture = (md) => String(md || '').match(PICTURE)?.[0] || '';

/** Цвет доли верных: '' — решали единицы, говорить рано. */
export function scoreTone({ n, c }) {
  if (n < WEAK_STUDENTS) return '';
  const part = c / n;
  return part >= 0.75 ? 'good' : part >= 0.5 ? 'fair' : 'weak';
}

/* ── Добавление в готовую работу ── */

/**
 * Вариант + задачи в конец → { tasks, order, added } или null, если все уже там.
 * Личные настройки прежних задач (размер чертежа, место для решения) остаются.
 */
export function appendToVariant(record, taskIds) {
  const tasks = Array.isArray(record.tasks) ? record.tasks : [];
  const added = [...new Set(taskIds)].filter((id) => !tasks.includes(id));
  if (!added.length) return null;
  const old = Array.isArray(record.order) ? record.order : [];
  const known = new Map(old.map((entry) => [entry.taskId, entry]));
  const place = (id, i) => known.get(id)?.position ?? 999 + i;
  const ids = tasks.map((id, i) => [id, place(id, i)]).sort((a, b) => a[1] - b[1]).map(([id]) => id);
  const next = [...ids, ...added];
  return { tasks: next, order: next.map((taskId, position) => ({ ...known.get(taskId), taskId, position })), added };
}

/** Ответ для показа: «18.» без точки — иначе markdown делает из него нумерованный список и сдвигает строку. */
export const answerText = (answer) => String(answer ?? '').trim().replace(/^(-?\d+)\.$/, '$1');
