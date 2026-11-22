/// <reference path="../pb_data/types.d.ts" />
migrate(app => {
  const rel = (name, collection, required = false) => ({ name, type: 'relation', collectionId: app.findCollectionByNameOrId(collection).id, maxSelect: 1, required, cascadeDelete: false });
  const tests = app.findCollectionByNameOrId('daily_tests');
  tests.fields.add(new Field({ name: 'purpose', type: 'select', values: ['regular', 'retake', 'practice'], maxSelect: 1 }));
  tests.fields.add(new Field(rel('parent_test', 'daily_tests')));
  tests.fields.add(new Field(rel('origin_assignment', 'daily_test_assignments')));
  app.save(tests);
  const assignments = app.findCollectionByNameOrId('daily_test_assignments');
  assignments.fields.add(new Field({ name: 'feedback', type: 'json', maxSize: 262144, hidden: true }));
  assignments.fields.add(new Field({ name: 'graded_by', type: 'text' }));
  assignments.fields.add(new Field({ name: 'graded_at', type: 'date' }));
  app.save(assignments);
  // JSON allowed_sections проверяется дополнительно в media-хуке через teacher().
  const teacher = '@request.auth.collectionName = "teachers" && (@request.auth.role = "superadmin" || (@request.auth.role = "editor" || @request.auth.role = "viewer") && (test.series.group.owner = @request.auth.id || test.series.group.co_teachers.id ?= @request.auth.id))';
  app.save(new Collection({ name: 'daily_test_assets', type: 'base', fields: [rel('test', 'daily_tests', true),
    { name: 'file', type: 'file', maxSelect: 1, maxSize: 15728640, protected: true, mimeTypes: ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf'] },
    { name: 'source', type: 'text', max: 4000 }, { name: 'role', type: 'text' }], listRule: null, createRule: null, updateRule: null, deleteRule: null,
    viewRule: '(' + teacher + ') || (@request.auth.collectionName = "students" && role = "condition" && test.state = "published" && test.opens_at <= @now && test.daily_test_assignments_via_test.student ?= @request.auth.id)' }));
  const uploadsTeacher = teacher.replaceAll('test.', 'assignment.test.');
  app.save(new Collection({ name: 'daily_test_uploads', type: 'base', fields: [rel('assignment', 'daily_test_assignments', true),
    { name: 'task_key', type: 'text', required: true },
    { name: 'file', type: 'file', maxSelect: 1, maxSize: 10485760, protected: true, mimeTypes: ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'] }],
    listRule: null, createRule: null, updateRule: null, deleteRule: null,
    viewRule: '(' + uploadsTeacher + ') || (@request.auth.collectionName = "students" && assignment.student = @request.auth.id)' }));
  app.save(new Collection({ name: 'daily_test_reads', type: 'base', fields: [rel('student', 'students', true),
    { name: 'event_key', type: 'text', required: true, max: 200 }],
    indexes: ['CREATE UNIQUE INDEX idx_daily_read ON daily_test_reads (student, event_key)'],
    listRule: null, viewRule: null, createRule: null, updateRule: null, deleteRule: null }));
}, app => {
  // Ручной откат только после бэкапа: удаляет новые файлы и связи истории.
  for (const name of ['daily_test_reads', 'daily_test_uploads', 'daily_test_assets']) app.delete(app.findCollectionByNameOrId(name));
  const tests = app.findCollectionByNameOrId('daily_tests');
  for (const name of ['purpose', 'parent_test', 'origin_assignment']) tests.fields.removeByName(name);
  app.save(tests);
  const assignments = app.findCollectionByNameOrId('daily_test_assignments');
  for (const name of ['feedback', 'graded_by', 'graded_at']) assignments.fields.removeByName(name);
  app.save(assignments);
});
