// Сводка «Моих работ» одним SQL (v3.9.554): по каждой работе — число выдач,
// последняя выдача (id, приём открыт) и попытки (сколько, сумма баллов, сумма
// максимумов). Подключается из work_stats.pb.js через require внутри обработчика.
//
// Раньше страница читала ВСЕ выдачи работ (кусками по 50 id), а потом ВСЕ
// попытки этих выдач — тоже кусками по 50, все куски разом. Выдачи бывают по
// одной на ученика (каникулярные программы), поэтому у суперадмина это сотни
// запросов на каждое открытие страницы и смену фильтра. Здесь — один запрос:
// GROUP BY по индексам work_sessions(work) и attempts(session).
//
// 🚨 На VPS класть ОБА файла в /opt/pocketbase/pb_hooks/ + restart. Клиент без
// хука откатывается на прежние запросы (pb/works.js → getWorkStats).

const MAX_IDS = 20000;
const ID_RE = /^[a-z0-9]{15}$/;

// Видимость — как у правил works (миграция 1783300000): своя, ничья или
// суперадмин. Строка ответа: [работа, выдач, id последней, приём открыт,
// попыток, сумма баллов, сумма максимумов].
const STATS_SQL = `
WITH ids(id) AS (SELECT DISTINCT value FROM json_each({:ids})),
vis AS (
  SELECT w.id FROM works w JOIN ids ON ids.id = w.id
  WHERE {:all} = 1 OR w.owner = {:me} OR w.owner = ''
),
ss AS (
  SELECT s.work, s.id, s.is_open,
         count(*) OVER (PARTITION BY s.work) AS n,
         row_number() OVER (PARTITION BY s.work ORDER BY s.created DESC, s.id DESC) AS rn
  FROM work_sessions s JOIN vis ON vis.id = s.work
),
aa AS (
  SELECT s.work, count(a.id) AS attempts,
         coalesce(sum(a.score), 0) AS score, coalesce(sum(a.total), 0) AS total
  FROM attempts a
  JOIN work_sessions s ON s.id = a.session
  JOIN vis ON vis.id = s.work
  GROUP BY s.work
)
SELECT coalesce(json_group_array(json_array(
  ss.work, ss.n, ss.id, CASE WHEN ss.is_open THEN 1 ELSE 0 END,
  coalesce(aa.attempts, 0), coalesce(aa.score, 0), coalesce(aa.total, 0)
)), '[]') AS data
FROM ss LEFT JOIN aa ON aa.work = ss.work
WHERE ss.rn = 1`;

function cleanIds(raw) {
  if (!Array.isArray(raw)) throw new BadRequestError('Нужен список работ');
  const ids = [];
  const seen = {};
  for (const id of raw) {
    if (typeof id !== 'string' || !ID_RE.test(id) || seen[id]) continue;
    seen[id] = true;
    ids.push(id);
  }
  if (ids.length > MAX_IDS) throw new BadRequestError('Слишком много работ');
  return ids;
}

function stats(app, auth, rawIds) {
  const ids = cleanIds(rawIds);
  if (!ids.length) return '[]';
  const row = new DynamicModel({ data: '' });
  app.db().newQuery(STATS_SQL).bind({
    ids: JSON.stringify(ids),
    me: auth.id,
    all: auth.getString('role') === 'superadmin' ? 1 : 0,
  }).one(row);
  return row.data || '[]';
}

module.exports = { STATS_SQL, MAX_IDS, cleanIds, stats };
