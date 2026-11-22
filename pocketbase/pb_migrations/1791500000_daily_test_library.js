// Закрытый каталог работ из снимков. Эталоны не попадают в публичный банк.
migrate(app => {
  const rel = (name, target, required = false) => ({ name, type: 'relation', collectionId: app.findCollectionByNameOrId(target).id, maxSelect: 1, required, cascadeDelete: false });
  app.save(new Collection({ name: 'daily_test_library', type: 'base', listRule: null, viewRule: null, createRule: null, updateRule: null, deleteRule: null,
    fields: [rel('owner', 'teachers', true), rel('group', 'teaching_groups'), { name: 'title', type: 'text', required: true, max: 200 },
      { name: 'folder', type: 'text', max: 500 }, { name: 'source_test', type: 'text' }, { name: 'source_work', type: 'text' }, { name: 'exam_type', type: 'text' },
      { name: 'source_hash', type: 'text', max: 64 }, { name: 'edition', type: 'number', min: 1 }, { name: 'snapshot', type: 'json', hidden: true, maxSize: 8388608 }, { name: 'saved_at', type: 'date' }] }));
  app.save(new Collection({ name: 'daily_test_library_assets', type: 'base', listRule: null, createRule: null, updateRule: null, deleteRule: null,
    viewRule: '@request.auth.collectionName = "teachers" && (@request.auth.role = "superadmin" || library.owner = @request.auth.id || library.group.owner = @request.auth.id || library.group.co_teachers.id ?= @request.auth.id)',
    fields: [rel('library', 'daily_test_library', true), { name: 'role', type: 'text' }, { name: 'source', type: 'text', max: 4000 },
      { name: 'file', type: 'file', protected: true, maxSelect: 1, maxSize: 15728640, mimeTypes: ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/svg+xml', 'application/pdf'] }] }));
  const tests = app.findCollectionByNameOrId('daily_tests');
  tests.fields.add(new Field(rel('library_work', 'daily_test_library')));
  tests.fields.add(new Field({ name: 'usage', type: 'text', max: 30 })); app.save(tests);
}, () => { throw new Error('Каталог и архивные материалы ЕДТ сохраняются при отключении функции'); });
