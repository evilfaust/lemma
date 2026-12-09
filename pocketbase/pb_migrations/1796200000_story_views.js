/// <reference path="../pb_data/types.d.ts" />
// Просмотры сторис: одна строка на (сторис, ученик). Records API закрыт,
// запись и чтение — только через /api/lemma/stories/*.
migrate(app => {
  const relation = (name, collection) => ({ name, type: 'relation', collectionId: app.findCollectionByNameOrId(collection).id, maxSelect: 1, required: true, cascadeDelete: true });
  app.save(new Collection({
    name: 'story_views', type: 'base', listRule: null, viewRule: null, createRule: null, updateRule: null, deleteRule: null,
    fields: [relation('story', 'stories'), relation('student', 'students'), { name: 'first_seen', type: 'date' }, { name: 'last_seen', type: 'date' },
      { name: 'created', type: 'autodate', onCreate: true }, { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true }],
    indexes: ['CREATE UNIQUE INDEX idx_story_views_pair ON story_views (story, student)', 'CREATE INDEX idx_story_views_student ON story_views (student)'],
  }));
}, app => {
  app.delete(app.findCollectionByNameOrId('story_views'));
});
