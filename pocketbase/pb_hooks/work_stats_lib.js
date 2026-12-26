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

// «Судьба» работы для строки списка (v3.9.621): где давали и сдали ли. Строка —
// на КАЖДУЮ запрошенную работу, порядок полей — FATE_FIELDS:
//   variants, tasks_min, tasks_max — сколько вариантов и задач в них;
//   done, started — ученики, которые сдали / только начали (не попытки:
//     пересдача второго ученика не добавляет);
//   score, max — баллы СДАННЫХ попыток: у начатой максимум уже стоит, а баллов
//     ещё нет, и средний занижался;
//   lessons — уроков с этой работой (кроме отменённых), last_* — последний из
//     них; show — на каком-то уроке показаны условия;
//   programs, students — каникулярные программы и сколько в них учеников.
const FATE_FIELDS = [
  'work', 'variants', 'tasks_min', 'tasks_max', 'done', 'started', 'score', 'max',
  'lessons', 'last_at', 'last_group', 'last_deliver', 'show', 'programs', 'students',
];

const list = expr => `CASE WHEN json_valid(${expr}) AND json_type(${expr}) = 'array' THEN ${expr} ELSE '[]' END`;
const field = name => `CASE WHEN m.type = 'object' THEN json_extract(m.value, '$.${name}') END`;

const FATE_SQL = `
WITH ids(id) AS (SELECT DISTINCT value FROM json_each({:ids})),
vis AS (
  SELECT w.id FROM works w JOIN ids ON ids.id = w.id
  WHERE {:all} = 1 OR w.owner = {:me} OR w.owner = ''
),
ss AS (SELECT s.id, s.work FROM work_sessions s JOIN vis ON vis.id = s.work),
vv AS (
  SELECT work, count(*) AS variants, min(tasks) AS lo, max(tasks) AS hi FROM (
    SELECT v.work, json_array_length(${list('v.tasks')}) AS tasks FROM variants v JOIN vis ON vis.id = v.work
  ) GROUP BY work
),
people AS (
  SELECT ss.work, max(a.status = 'submitted') AS done,
         sum(CASE WHEN a.status = 'submitted' THEN a.score ELSE 0 END) AS score,
         sum(CASE WHEN a.status = 'submitted' THEN a.total ELSE 0 END) AS total
  FROM attempts a JOIN ss ON ss.id = a.session
  GROUP BY ss.work, coalesce(nullif(a.student, ''), nullif(a.student_name, ''), a.id)
),
pp AS (
  SELECT work, sum(done) AS done, sum(1 - done) AS started, sum(score) AS score, sum(total) AS total
  FROM people GROUP BY work
),
mats AS (
  SELECT l.id, coalesce(nullif(l.date_fact, ''), l.date_plan) AS at, g.name AS grp,
         ${field('type')} AS type, ${field('id')} AS ref, coalesce(${field('deliver')}, '') AS deliver
  FROM lessons l
  LEFT JOIN teaching_groups g ON g.id = l."group"
  JOIN json_each(${list('l.materials')}) m
  WHERE l.status != 'cancelled' AND ({:all} = 1 OR l.owner = {:me} OR l.owner = ''
    OR EXISTS (SELECT 1 FROM json_each(${list('g.co_teachers')}) t WHERE t.value = {:me})
    OR EXISTS (SELECT 1 FROM json_each(${list('l.shared_with')}) t WHERE t.value = {:me}))
),
given AS (
  -- Старые уроки хранят выдачу. LEFT JOIN — чтобы выдача искалась по id, а не
  -- перебором «все работы × все уроки» (было 400 мс из 540).
  SELECT coalesce(s.work, mats.ref) AS work, mats.id, at, grp,
         CASE type WHEN 'work_view' THEN 'show' WHEN 'session' THEN 'online' ELSE deliver END AS deliver
  FROM mats LEFT JOIN work_sessions s ON mats.type = 'session' AND s.id = mats.ref
  WHERE type IN ('work', 'work_view', 'session')
),
ll AS (
  SELECT given.work, given.id, max(at) AS at, max(grp) AS grp, max(deliver) AS deliver,
         max(deliver = 'show') AS shown
  FROM given JOIN vis ON vis.id = given.work GROUP BY given.work, given.id
),
lessons_of AS (
  SELECT *, count(*) OVER (PARTITION BY work) AS n, max(shown) OVER (PARTITION BY work) AS any_shown,
         row_number() OVER (PARTITION BY work ORDER BY at DESC, id DESC) AS rn
  FROM ll
),
prog AS (
  SELECT x.work, count(DISTINCT p.id) AS programs, count(DISTINCT nullif(p.student, '')) AS students
  FROM (
    -- CROSS JOIN держит порядок: сначала пункты программ, потом поиск по id.
    SELECT s.work, i.program FROM study_program_items i
    CROSS JOIN work_sessions s ON s.id = i.session CROSS JOIN vis ON vis.id = s.work
    UNION
    SELECT vis.id, i.program FROM study_program_items i
    CROSS JOIN vis ON vis.id = CASE WHEN json_valid(i.params) THEN json_extract(i.params, '$.workId') END
  ) x JOIN study_programs p ON p.id = x.program GROUP BY x.work
)
SELECT coalesce(json_group_array(json_array(
  vis.id, coalesce(vv.variants, 0), coalesce(vv.lo, 0), coalesce(vv.hi, 0),
  coalesce(pp.done, 0), coalesce(pp.started, 0), coalesce(pp.score, 0), coalesce(pp.total, 0),
  coalesce(ls.n, 0), coalesce(ls.at, ''), coalesce(ls.grp, ''), coalesce(ls.deliver, ''), coalesce(ls.any_shown, 0),
  coalesce(prog.programs, 0), coalesce(prog.students, 0)
)), '[]') AS data
FROM vis
LEFT JOIN vv ON vv.work = vis.id
LEFT JOIN pp ON pp.work = vis.id
LEFT JOIN lessons_of ls ON ls.work = vis.id AND ls.rn = 1
LEFT JOIN prog ON prog.work = vis.id`;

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
  const answer = (items, fate) => `{"items":${items}`
    + (fate ? `,"fateFields":${JSON.stringify(FATE_FIELDS)},"fate":${fate}` : '') + '}';
  if (!ids.length) return answer('[]', '[]');
  const params = {
    ids: JSON.stringify(ids),
    me: auth.id,
    all: auth.getString('role') === 'superadmin' ? 1 : 0,
  };
  const read = sql => {
    const row = new DynamicModel({ data: '' });
    app.db().newQuery(sql).bind(params).one(row);
    return row.data || '[]';
  };
  let fate = '';
  // Сбой «судьбы» не отнимает сводку: клиент без неё показывает строку короче.
  try { fate = read(FATE_SQL); } catch (err) { app.logger().error('work-stats: судьба работ', 'error', String(err)); }
  return answer(read(STATS_SQL), fate);
}

module.exports = { STATS_SQL, FATE_SQL, FATE_FIELDS, MAX_IDS, cleanIds, stats };
