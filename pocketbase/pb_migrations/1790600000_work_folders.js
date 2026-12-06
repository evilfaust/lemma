/// <reference path="../pb_data/types.d.ts" />

migrate((app) => {
  const owner = '@request.auth.collectionName = "teachers" && owner = @request.auth.id';
  app.save(new Collection({
    name: 'work_folders',
    type: 'base',
    fields: [
      { name: 'owner', type: 'relation', required: true, collectionId: app.findCollectionByNameOrId('teachers').id, maxSelect: 1, cascadeDelete: true },
      { name: 'path', type: 'text', required: true, max: 4096 },
    ],
    indexes: ['CREATE UNIQUE INDEX idx_work_folders_owner_path ON work_folders (owner, path)'],
    listRule: owner,
    viewRule: owner,
  }));
}, (app) => {
  app.delete(app.findCollectionByNameOrId('work_folders'));
});
