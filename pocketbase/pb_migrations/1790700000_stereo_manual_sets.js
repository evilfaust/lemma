/// <reference path="../pb_data/types.d.ts" />

migrate((app) => {
  const owned = '@request.auth.collectionName = "teachers" && owner = @request.auth.id';
  const edit = owned + ' && @request.auth.role != "viewer"';
  const relation = (name, collection, maxSelect, required = false) => ({
    name, type: 'relation', collectionId: app.findCollectionByNameOrId(collection).id,
    required, maxSelect, cascadeDelete: required,
  });
  app.save(new Collection({
    name: 'stereo_manual_sets',
    type: 'base',
    listRule: owned,
    viewRule: owned,
    createRule: edit,
    updateRule: edit + ' && (@request.body.owner:isset = false || @request.body.owner = owner)',
    fields: [
      relation('owner', 'teachers', 1, true),
      relation('groups', 'teaching_groups', 50),
      relation('students', 'students', 500),
    ],
    indexes: ['CREATE UNIQUE INDEX idx_stereo_manual_sets_owner ON stereo_manual_sets (owner)'],
  }));
}, (app) => {
  app.delete(app.findCollectionByNameOrId('stereo_manual_sets'));
});
