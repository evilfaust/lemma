// Новая страница задач (v3.9.659): список банка, поиск по словам и ответы класса.
// Подключается из task_desk.pb.js через require внутри обработчика.
//
// Отбор, счётчики по темам и порядок страница считает сама по лёгкому списку
// всех задач; условия показанных задач дочитывает по id. Через REST тот же
// список — 30 страниц и 22 секунды, одним SQL — доли секунды.
//
// 🚨 Порядок полей — FIELDS: его же ждёт клиент (utils/taskDesk.js → readIndex).
// 🚨 На VPS класть ОБА файла в /opt/pocketbase/pb_hooks/ + restart.

const FIELDS = [
  'id', 'code', 'created', 'topic', 'subtopic', 'tags', 'difficulty', 'source', 'year',
  'flags', 'works', 'solved', 'correct',
];
// flags: 1 — рисунок, 2 — ответ, 4 — решение, 8 — проверить формулы.

// Сочинённые генератором тригонометрии задачи в банк не показываем, как и снимок.
const BASE = "source != 'trig_generator'";
const TTL_MS = 10 * 60 * 1000;
const MAX_WORDS = 12;

const list = (name) => `json(CASE WHEN json_valid(t.${name}) THEN t.${name} ELSE '[]' END)`;

const INDEX_SQL = `
WITH stands AS (
  SELECT j.value AS task, count(DISTINCT v.work) AS n
  FROM variants v, json_each(CASE WHEN json_valid(v.tasks) THEN v.tasks ELSE '[]' END) j GROUP BY j.value
), answers AS (
  SELECT task, count(*) AS n, sum(is_correct) AS c FROM attempt_answers GROUP BY task
)
SELECT coalesce(json_group_array(json_array(
  t.id, t.code, substr(t.created, 1, 16), t.topic, ${list('subtopic')}, ${list('tags')},
  t.difficulty, t.source, t.year,
  (t.has_image = 1) + 2 * (t.answer != '') + 4 * (t.solution_md != '') + 8 * (t.latex_needs_review = 1),
  coalesce(s.n, 0), coalesce(a.n, 0), coalesce(a.c, 0)
)), '[]') AS data
FROM tasks t LEFT JOIN stands s ON s.task = t.id LEFT JOIN answers a ON a.task = t.id
WHERE t.${BASE}`;

function scalar(app, sql, params) {
  const row = new DynamicModel({ data: '' });
  app.db().newQuery(sql).bind(params || {}).one(row);
  return row.data || '';
}

// Ключ свежести: поправили задачу или вариант — собираем заново. Ответы
// учеников в него не входят: во время урока список пересобирался бы без конца.
const stamp = (app) => scalar(app,
  "SELECT (SELECT count(*) || '|' || coalesce(max(updated), '') FROM tasks) || '|' ||"
  + " (SELECT count(*) || '|' || coalesce(max(updated), '') FROM variants) AS data");

function index(app, now) {
  const store = app.store();
  const at = now || Date.now();
  const key = 'tasks.desk';
  const fresh = stamp(app);
  if (store.has(key) && store.get(`${key}:stamp`) === fresh && at - Number(store.get(`${key}:at`)) < TTL_MS) {
    return store.get(key);
  }
  const body = `{"fields":${JSON.stringify(FIELDS)},"rows":${scalar(app, INDEX_SQL)}}`;
  store.set(key, body);
  store.set(`${key}:stamp`, fresh);
  store.set(`${key}:at`, String(at));
  return body;
}

const escapeLike = (text) => String(text).replace(/[\\%_]/g, (ch) => `\\${ch}`);
const strings = (value) => (Array.isArray(value) ? value : []).filter((item) => typeof item === 'string' && item);

/**
 * Запрос поиска → { sql, params }. Пусто — искать нечего.
 * words: [[написания слова], …] — каждое слово должно найтись, в любом порядке;
 *   написания (регистр, е/ё) перебирает клиент: LIKE их у кириллицы не сводит;
 * code, old — код и прежний код; sdamgia — номер «Решу».
 * Строка ответа: [id, 1 — нашлось в условии или по коду | 0 — только с решением].
 */
function searchQuery(body) {
  const params = {};
  const like = (column, text) => {
    const name = `p${Object.keys(params).length}`;
    params[name] = `%${escapeLike(text)}%`;
    return `${column} LIKE {:${name}} ESCAPE '\\'`;
  };
  const words = (Array.isArray(body.words) ? body.words : []).map(strings).filter((w) => w.length).slice(0, MAX_WORDS);
  const inText = (column) => words.map((forms) => `(${forms.map((form) => like(column, form)).join(' OR ')})`);

  const exact = [];
  if (body.code) exact.push(like('code', body.code));
  if (body.old) exact.push(like('old_codes', body.old));
  if (body.sdamgia) {
    params.sdamgia = String(body.sdamgia);
    exact.push('sdamgia_id = {:sdamgia}');
  }
  const statement = inText('statement_md');
  const solution = inText('solution_md');
  const inStatement = statement.length ? [`(${statement.join(' AND ')})`] : [];
  // Условие входит в «условие или решение» — второй раз его не сверяем.
  const anywhere = statement.length
    ? [`(${statement.map((word, i) => `(${word} OR ${solution[i]})`).join(' AND ')})`] : [];
  if (!exact.length && !statement.length) return null;
  return {
    params,
    sql: `
SELECT coalesce(json_group_array(json_array(id, hit)), '[]') AS data
FROM (SELECT id, CASE WHEN ${[...exact, ...inStatement].join(' OR ')} THEN 1 ELSE 0 END AS hit FROM tasks WHERE ${BASE} AND (${[...exact, ...anywhere].join(' OR ')}))`,
  };
}

function search(app, body) {
  const query = searchQuery(body || {});
  return `{"rows":${query ? scalar(app, query.sql, query.params) : '[]'}}`;
}

// Ученик решал дважды — верно, если решил хотя бы раз (как utils/workEditor.solvedByClass).
const ANSWERS_SQL = `
SELECT coalesce(json_group_array(json_array(task, n, c, at)), '[]') AS data FROM (
  SELECT task, count(*) AS n, sum(ok) AS c, substr(max(at), 1, 10) AS at FROM (
    SELECT w.task AS task, max(w.is_correct) AS ok, max(a.created) AS at
    FROM attempts a JOIN attempt_answers w ON w.attempt = a.id
    WHERE a.status != 'started' AND w.task != ''
      AND a.student IN (SELECT value FROM json_each({:students}))
    GROUP BY w.task, a.student
  ) GROUP BY task
)`;

/** Как ученики решали задачи: [[задача, сколько учеников, у скольких верно, дата], …]. */
const answers = (app, body) => `{"rows":${scalar(app, ANSWERS_SQL, { students: JSON.stringify(strings(body && body.students)) })}}`;

module.exports = { FIELDS, TTL_MS, index, searchQuery, search, answers };
