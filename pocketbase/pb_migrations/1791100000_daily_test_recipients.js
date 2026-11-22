/// <reference path="../pb_data/types.d.ts" />

// null — весь состав на момент публикации; массив ID — выбранные ученики.
migrate(app => {
  const collection = app.findCollectionByNameOrId('daily_tests');
  collection.fields.add(new Field({ name: 'recipients', type: 'json', maxSize: 262144, hidden: true }));
  app.save(collection);
}, app => {
  const collection = app.findCollectionByNameOrId('daily_tests');
  collection.fields.removeByName('recipients');
  app.save(collection);
});
