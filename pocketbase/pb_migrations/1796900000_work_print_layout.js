/// <reference path="../pb_data/types.d.ts" />

// Раскладка «двустороннего листа» — своя у работы (3.9.634):
// { mode: 'two-sided' | '', title, view, fontSize, showName…, sections: [{ side, kind, figure }] }.
// Разбор — ege-tasks/src/utils/twoSidedSheet.js.
migrate((app) => {
  const works = app.findCollectionByNameOrId('works');
  works.fields.add(new JSONField({ name: 'print_layout', maxSize: 32768 }));
  app.save(works);
}, (app) => {
  const works = app.findCollectionByNameOrId('works');
  works.fields.removeByName('print_layout');
  app.save(works);
});
