// Добавочная схема. Прежние назначения, ID, ответы и файлы не переписываются.
// История legacy-выполнения фиксируется перед первой изменяющей операцией.
migrate(app => {
  const rel = (name, target, required = false) => ({ name, type: 'relation', collectionId: app.findCollectionByNameOrId(target).id, maxSelect: 1, required, cascadeDelete: false });
  const text = (name, max = 500) => ({ name, type: 'text', max });
  const num = name => ({ name, type: 'number', min: 0 });
  const hidden = (name, maxSize = 8388608) => ({ name, type: 'json', hidden: true, maxSize });
  const closed = (name, fields, indexes = []) => app.save(new Collection({ name, type: 'base', fields, indexes,
    listRule: null, viewRule: null, createRule: null, updateRule: null, deleteRule: null }));
  closed('daily_test_attempts', [rel('assignment', 'daily_test_assignments', true), num('epoch'), text('status'),
    hidden('data'), { name: 'recorded_at', type: 'date' }], [
    'CREATE UNIQUE INDEX idx_daily_attempt_epoch ON daily_test_attempts (assignment, epoch)',
    'CREATE UNIQUE INDEX idx_daily_attempt_current ON daily_test_attempts (assignment) WHERE status = \'current\'',
  ]);
  closed('daily_test_events', [rel('assignment', 'daily_test_assignments', true), text('attempt'), text('action'), text('actor'),
    text('reason', 4000), text('request_key'), hidden('data', 16777216), { name: 'at', type: 'date' }], [
    'CREATE UNIQUE INDEX idx_daily_event_request ON daily_test_events (request_key) WHERE request_key != \'\'',
  ]);
  const series = app.findCollectionByNameOrId('daily_test_series');
  series.fields.add(new Field({ name: 'results_tools', type: 'bool' }));
  series.fields.add(new Field({ name: 'save_to_library', type: 'bool' })); app.save(series);
  const a = app.findCollectionByNameOrId('daily_test_assignments');
  for (const f of [num('attempt_epoch'), text('current_attempt'), { name: 'attempt_blocked', type: 'bool' },
    text('entry_mode'), text('result_source'), { name: 'performed_at', type: 'date' }, text('time_precision'), text('timeliness'),
    hidden('teacher_overrides'), text('credit_kind'), text('credit_id'), text('credit_signature', 4000),
    { name: 'needs_review', type: 'bool' }]) a.fields.add(new Field(f));
  a.indexes.push('CREATE INDEX idx_daily_credit_source ON daily_test_assignments (credit_kind, credit_id)');
  app.save(a);
  const uploads = app.findCollectionByNameOrId('daily_test_uploads');
  uploads.fields.add(new Field(rel('attempt', 'daily_test_attempts'))); app.save(uploads);
}, () => {
  // Отключение функций выполняется совместимым кодом. Down удалил бы историю.
  throw new Error('Историю ЕДТ нельзя удалять автоматическим откатом миграции');
});
