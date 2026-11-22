/// <reference path="../pb_data/types.d.ts" />

// ЕДТ использует ref и служебную relation для уникальности, без фиктивных
// work_sessions/attempts. PB не допускает expression-index по json_extract.
// Одна материализованная колонка на событие расписания в журнале класса.
migrate(app => {
  const collection = app.findCollectionByNameOrId('journal_columns');
  collection.fields.add(new Field({ name: 'daily_test', type: 'relation', collectionId: app.findCollectionByNameOrId('daily_tests').id, maxSelect: 1, cascadeDelete: false }));
  collection.indexes = [...collection.indexes, 'CREATE UNIQUE INDEX idx_journal_daily_test ON journal_columns (`group`, daily_test) WHERE daily_test != \'\''];
  app.save(collection);
}, app => {
  const collection = app.findCollectionByNameOrId('journal_columns');
  collection.indexes = collection.indexes.filter(index => !index.includes('idx_journal_daily_test'));
  collection.fields.removeByName('daily_test');
  app.save(collection);
});
