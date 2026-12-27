// Экран «Домашние тесты» одним запросом (3.9.627): классы учителя и тесты всех
// этих классов со сводкой. Снимки (сотни КБ на тест) не разбираются в JS —
// нужное достаёт SQLite; прежний GET /daily-tests отдаёт только одну серию.
const lib = require('./daily_tests_lib.js');

// Класс виден владельцу и со-учителю (как в «Классах»), и суперадмину — тоже
// только свои: чужие тесты в личном списке мешали бы.
const MINE = `(g.owner = {:me} OR EXISTS (SELECT 1 FROM json_each(CASE WHEN json_valid(g.co_teachers) THEN g.co_teachers ELSE '[]' END) WHERE value = {:me}))`;

const TEST_FIELDS = ['id', 'pack', 'series', 'group', 'title', 'state', 'opens_at', 'deadline', 'strict_deadline', 'intake_closed', 'purpose',
  'published_at', 'recipients', 'library_work', 'revision', 'variants', 'tasks', 'assigned', 'exempt', 'started', 'submitted', 'review', 'score', 'max', 'student', 'losses', 'sequence'];

const TESTS_SQL = `
WITH mine AS (
  SELECT t.*, s."group" AS grp FROM daily_tests t
  JOIN daily_test_series s ON s.id = t.series JOIN teaching_groups g ON g.id = s."group"
  WHERE ${MINE}
),
work AS (
  SELECT a.test, count(*) AS assigned, sum(a.exempt) AS exempt,
    sum(CASE WHEN a.exempt = 0 AND a.state = 'started' THEN 1 ELSE 0 END) AS started,
    sum(CASE WHEN a.exempt = 0 AND a.state = 'submitted' THEN 1 ELSE 0 END) AS submitted,
    sum(CASE WHEN a.exempt = 0 AND a.grading_state = 'awaiting_review' THEN 1 ELSE 0 END) AS review,
    sum(CASE WHEN a.exempt = 0 AND a.grading_state = 'graded' THEN a.score ELSE 0 END) AS score,
    sum(CASE WHEN a.exempt = 0 AND a.grading_state = 'graded' THEN a.max_score ELSE 0 END) AS max,
    CASE WHEN count(*) = 1 THEN max(a.student_name) ELSE '' END AS student
  FROM daily_test_assignments a JOIN mine ON mine.id = a.test GROUP BY a.test
),
lost AS (
  SELECT test, json_group_array(json_array(number, points, total)) AS losses FROM (
    SELECT a.test, json_extract(r.value, '$.number') AS number,
      sum(json_extract(r.value, '$.max_score') - json_extract(r.value, '$.score')) AS points, sum(json_extract(r.value, '$.max_score')) AS total
    FROM daily_test_assignments a JOIN mine ON mine.id = a.test, json_each(CASE WHEN json_valid(a.results) THEN a.results ELSE '[]' END) r
    WHERE a.exempt = 0 AND a.grading_state = 'graded' AND r.type = 'object'
    GROUP BY a.test, number
  ) WHERE points > 0 GROUP BY test
)
SELECT coalesce(json_group_array(json_array(
  m.id, m.pack, m.series, m.grp, m.title, m.state, m.opens_at, m.deadline, m.strict_deadline, m.intake_closed, coalesce(nullif(m.purpose, ''), 'regular'),
  m.published_at, json(CASE WHEN json_valid(m.recipients) THEN m.recipients ELSE 'null' END), m.library_work, coalesce(json_extract(m.snapshot, '$.content_revision'), 0),
  coalesce(json_array_length(m.snapshot, '$.variants'), 0), coalesce(json_array_length(m.snapshot, '$.variants[0].tasks'), 0),
  coalesce(w.assigned, 0), coalesce(w.exempt, 0), coalesce(w.started, 0), coalesce(w.submitted, 0), coalesce(w.review, 0), coalesce(w.score, 0), coalesce(w.max, 0),
  coalesce(w.student, ''), json(coalesce(l.losses, '[]')), m.sequence
)), '[]') AS data
FROM mine m LEFT JOIN work w ON w.test = m.id LEFT JOIN lost l ON l.test = m.id`;

// Последний план номеров каждого класса — «Как в прошлый раз».
const PLANS_SQL = `
SELECT coalesce(json_group_array(json_array(grp, json(plan), days, models)), '[]') AS data FROM (
  SELECT s."group" AS grp, json_extract(t.snapshot, '$.generation.request.plan') AS plan,
    coalesce(json_extract(t.snapshot, '$.generation.request.days'), 28) AS days,
    coalesce(json_extract(t.snapshot, '$.generation.request.avoid_models'), 0) AS models,
    row_number() OVER (PARTITION BY s."group" ORDER BY json_extract(t.snapshot, '$.generation.generated_at') DESC, t.sequence DESC) AS rn
  FROM daily_tests t JOIN daily_test_series s ON s.id = t.series JOIN teaching_groups g ON g.id = s."group"
  WHERE ${MINE} AND s.exam_type = 'base' AND coalesce(nullif(t.purpose, ''), 'regular') = 'regular'
    AND json_extract(t.snapshot, '$.generation.request.plan') IS NOT NULL
) WHERE rn = 1`;

function read(app, sql, params) {
  const row = new DynamicModel({ data: '' });
  app.db().newQuery(sql).bind(params).one(row);
  return JSON.parse(row.data || '[]');
}

function overview(app, auth, now = Date.now()) {
  lib.teacher(auth);
  const params = { me: auth.id };
  const tests = read(app, TESTS_SQL, params).map(row => Object.fromEntries(TEST_FIELDS.map((name, index) => [name, row[index]])))
    .map(test => ({ ...test, strict_deadline: !!test.strict_deadline, intake_closed: !!test.intake_closed }));
  const plans = Object.fromEntries(read(app, PLANS_SQL, params).map(([group, plan, days, models]) => [group, { plan, days, avoid_models: !!models }]));
  const series = lib.rows(app, 'daily_test_series', 'group.owner = {:me} || group.co_teachers.id ?= {:me}', params);
  // Учебный год — с 1 августа по Москве (academicYear.js).
  const msk = new Date(now + 3 * 3600000), start = msk.getUTCFullYear() - (msk.getUTCMonth() < 7 ? 1 : 0), year = start + '/' + (start + 1);
  const used = new Set(series.map(row => row.getString('group')));
  const classes = lib.rows(app, 'teaching_groups', 'owner = {:me} || co_teachers.id ?= {:me}', params, 'sort_order,-created').map(group => ({
    id: group.id, name: group.getString('name'), year: group.getString('year'), color: group.getString('color'), grade: group.getInt('grade'),
    // Кому можно задать новый тест: действующий школьный класс этого года.
    open: group.getString('kind') !== 'course' && !group.getBool('archived') && (!group.getString('year') || group.getString('year') === year),
  })).filter(group => group.open || used.has(group.id)).map(group => ({ ...group,
    students: group.open ? lib.roster(app, lib.record(app, 'teaching_groups', group.id), now).map(student => ({ id: student.id, name: student.getString('name') || student.id }))
      .sort((a, b) => a.name.localeCompare(b.name, 'ru')) : [],
    series: series.filter(row => row.getString('group') === group.id).map(row => lib.seriesView(app, row)), last: plans[group.id] || null }));
  return { server_now: new Date(now).toISOString(), can_edit: auth.getString('role') !== 'viewer', classes, tests };
}
module.exports = { overview, TESTS_SQL, PLANS_SQL, TEST_FIELDS };
