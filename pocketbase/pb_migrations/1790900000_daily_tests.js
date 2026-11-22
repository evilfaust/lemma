/// <reference path="../pb_data/types.d.ts" />

// ЕДТ доступны только через серверный API: снимки с эталонами и персональные
// назначения никогда не читаются/не меняются через общий records API.
migrate(app => {
  const rel = (name, collection, required = true) => ({
    name, type: 'relation', collectionId: app.findCollectionByNameOrId(collection).id,
    maxSelect: 1, required, cascadeDelete: false,
  });
  const text = (name, required = false) => ({ name, type: 'text', required, max: 500 });
  const date = name => ({ name, type: 'date' });
  const number = name => ({ name, type: 'number', min: 0 });
  const select = (name, values) => ({ name, type: 'select', values, maxSelect: 1, required: true });
  const json = (name, maxSize = 262144) => ({ name, type: 'json', maxSize, hidden: true });
  const create = (name, fields, indexes = []) => app.save(new Collection({
    name, type: 'base', fields, indexes,
    listRule: null, viewRule: null, createRule: null, updateRule: null, deleteRule: null,
  }));
  create('daily_test_series', [
    rel('owner', 'teachers'), rel('group', 'teaching_groups'), text('title', true),
    select('exam_type', ['base', 'profile']), select('state', ['active', 'archived']), json('schedule'),
  ]);
  create('daily_tests', [
    rel('series', 'daily_test_series'), rel('source_work', 'works', false), text('title', true), number('sequence'),
    select('state', ['draft', 'published', 'cancelled']), date('opens_at'), date('deadline'), date('published_at'),
    { name: 'strict_deadline', type: 'bool' }, { name: 'intake_closed', type: 'bool' },
    json('snapshot', 8388608),
  ], ['CREATE UNIQUE INDEX idx_daily_test_sequence ON daily_tests (series, sequence)']);
  create('daily_test_assignments', [
    rel('test', 'daily_tests'), rel('student', 'students'), text('student_name', true), number('variant'),
    select('state', ['assigned', 'started', 'submitted']),
    select('grading_state', ['pending', 'graded', 'awaiting_review']),
    { name: 'exempt', type: 'bool' }, text('reason'), date('deadline'), date('started_at'), date('submitted_at'),
    number('score'), number('max_score'), number('revision'), json('responses'), json('results'),
  ], [
    'CREATE UNIQUE INDEX idx_daily_test_student ON daily_test_assignments (test, student)',
    'CREATE INDEX idx_daily_test_student_history ON daily_test_assignments (student, test)',
  ]);
}, app => {
  // Откат удаляет только новые коллекции; не запускать на боевой БД без
  // отдельного решения, бэкапа и проверки сохранённых результатов ЕДТ.
  for (const name of ['daily_test_assignments', 'daily_tests', 'daily_test_series']) {
    app.delete(app.findCollectionByNameOrId(name));
  }
});
