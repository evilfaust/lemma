/// <reference path="../pb_data/types.d.ts" />
// Только добавление полей: существующие ответы, начисления и открытия сохранены.
migrate(app => {
  const stories = app.findCollectionByNameOrId('stories');
  stories.fields.add(new JSONField({ name: 'media_layout', maxSize: 1024 })); app.save(stories);
  const rel = (name, collection) => ({ name, type: 'relation', collectionId: app.findCollectionByNameOrId(collection).id, maxSelect: 1, cascadeDelete: false, required: true });
  app.save(new Collection({ name: 'story_participant_controls', type: 'base', listRule: null, viewRule: null, createRule: null, updateRule: null, deleteRule: null,
    fields: [rel('owner', 'teachers'), rel('student', 'students'),
      { name: 'adjustment', type: 'number', min: -1000000, max: 1000000, onlyInt: true },
      { name: 'revision', type: 'number', min: 0, onlyInt: true }, { name: 'note', type: 'text', max: 500 },
      { name: 'artifact_overrides', type: 'json', maxSize: 20000 }],
    indexes: ['CREATE UNIQUE INDEX idx_story_participant_control ON story_participant_controls (owner, student)'] }));
}, () => { throw new Error('Откат ручных наград требует отдельного плана сохранения истории.'); });
