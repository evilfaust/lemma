/// <reference path="../pb_data/types.d.ts" />

migrate((app) => {
  const works = app.findCollectionByNameOrId('works');
  works.fields.add(new JSONField({ name: 'class_marker', maxSize: 2048, hidden: true }));
  app.save(works);
}, (app) => {
  const works = app.findCollectionByNameOrId('works');
  works.fields.removeByName('class_marker');
  app.save(works);
});
