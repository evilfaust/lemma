/// <reference path="../pb_data/types.d.ts" />
// РНО в домашних тестах (этап 3 DAILY_TESTS_REDESIGN.md). Добавочная схема:
// - daily_test_series.remediation_off — серия запрещает РНО (по умолчанию РНО включена);
// - daily_test_assignments.remediation — неизменяемый снимок исходной сдачи и повторных ответов.
// Прежние записи не переписываются; Records API обеих коллекций остаётся закрытым.
migrate((app) => {
  const series = app.findCollectionByNameOrId('daily_test_series');
  if (!series.fields.getByName('remediation_off')) {
    series.fields.add(new Field({ name: 'remediation_off', type: 'bool' }));
    app.save(series);
  }
  const assignments = app.findCollectionByNameOrId('daily_test_assignments');
  if (!assignments.fields.getByName('remediation')) {
    assignments.fields.add(new Field({ name: 'remediation', type: 'json', hidden: true, maxSize: 2000000 }));
    app.save(assignments);
  }
}, (app) => {
  for (const [name, key] of [['daily_test_assignments', 'remediation'], ['daily_test_series', 'remediation_off']]) {
    const collection = app.findCollectionByNameOrId(name), field = collection.fields.getByName(key);
    if (field) { collection.fields.removeById(field.id); app.save(collection); }
  }
});
