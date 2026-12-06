/// <reference path="../pb_data/types.d.ts" />

migrate((app) => {
  const works = app.findCollectionByNameOrId('works');
  works.fields.add(new SelectField({
    name: 'exam_level',
    values: ['school', 'base', 'profile'],
    maxSelect: 1,
  }));
  app.save(works);
}, (app) => {
  const works = app.findCollectionByNameOrId('works');
  works.fields.removeByName('exam_level');
  app.save(works);
});
