/// <reference path="../pb_data/types.d.ts" />
migrate((app) => {
  for (const [name, field] of [
    ['work_sessions', new BoolField({ name: 'allow_remediation', id: 'bool_remediation' })],
    ['attempts', new JSONField({ name: 'remediation', id: 'json_remediation', maxSize: 2000000 })],
  ]) {
    const collection = app.findCollectionByNameOrId(name);
    if (!collection.fields.getByName(field.name)) { collection.fields.add(field); app.save(collection); }
  }
}, (app) => {
  for (const [name, key] of [['attempts', 'remediation'], ['work_sessions', 'allow_remediation']]) {
    const collection = app.findCollectionByNameOrId(name), field = collection.fields.getByName(key);
    if (field) { collection.fields.removeById(field.id); app.save(collection); }
  }
});
