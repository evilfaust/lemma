/// <reference path="../pb_data/types.d.ts" />

migrate((app) => {
  const works = app.findCollectionByNameOrId('works');
  works.fields.add(new JSONField({ name: 'folder_path', maxSize: 32768, hidden: true }));
  app.save(works);
}, (app) => {
  const works = app.findCollectionByNameOrId('works');
  works.fields.removeByName('folder_path');
  app.save(works);
});
