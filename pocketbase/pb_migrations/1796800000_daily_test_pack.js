/// <reference path="../pb_data/types.d.ts" />

// Домашний тест сразу нескольким классам: у каждого класса своя запись
// daily_tests (журнал, назначения и результаты раздельные), а `pack` говорит,
// что это один и тот же тест. Пусто — тест одного класса (все прежние записи).
migrate(app => {
  const tests = app.findCollectionByNameOrId('daily_tests');
  tests.fields.add(new Field({ name: 'pack', type: 'text', max: 15, pattern: '^[a-z0-9]*$' }));
  tests.indexes.push("CREATE INDEX idx_daily_test_pack ON daily_tests (pack) WHERE pack != ''");
  app.save(tests);
}, app => {
  const tests = app.findCollectionByNameOrId('daily_tests');
  tests.indexes = tests.indexes.filter(index => !index.includes('idx_daily_test_pack'));
  tests.fields.removeByName('pack');
  app.save(tests);
});
