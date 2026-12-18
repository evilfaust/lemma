/// <reference path="../pb_data/types.d.ts" />
// Тренажёры лаборатории (каркас v3.9.576): включение по классам и прогресс
// ученика — отдельно для каждого тренажёра (поле trainer: 'interval',
// 'extremum', …). Записи доступны только через хук lab_trainer.pb.js.
// Данные тренажёра «Метод интервалов» переносятся из lab_interval_classes /
// lab_interval_progress (1796500000) с trainer = 'interval'. Старые
// коллекции НЕ удаляются: откат миграции возвращает всё как было.
migrate((app) => {
  const relation = (name, collection) => ({
    name, type: 'relation', collectionId: app.findCollectionByNameOrId(collection).id,
    required: true, minSelect: 1, maxSelect: 1, cascadeDelete: true,
  });
  const trainer = { name: 'trainer', type: 'text', required: true, max: 32, pattern: '^[a-z][a-z0-9_]*$' };
  const dates = [
    { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
    { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
  ];
  const closed = { listRule: null, viewRule: null, createRule: null, updateRule: null, deleteRule: null };
  const classes = new Collection({
    name: 'lab_trainer_classes', type: 'base', ...closed,
    fields: [relation('group', 'teaching_groups'), trainer, relation('owner', 'teachers'), { name: 'enabled', type: 'bool' }, ...dates],
    indexes: ['CREATE UNIQUE INDEX idx_lab_trainer_class ON lab_trainer_classes (`group`, trainer)'],
  });
  app.save(classes);
  const progress = new Collection({
    name: 'lab_trainer_progress', type: 'base', ...closed,
    fields: [relation('student', 'students'), trainer, { name: 'state', type: 'json', required: true, maxSize: 200000 }, ...dates],
    indexes: ['CREATE UNIQUE INDEX idx_lab_trainer_progress ON lab_trainer_progress (student, trainer)'],
  });
  app.save(progress);

  for (const r of app.findAllRecords('lab_interval_classes')) {
    const n = new Record(classes);
    n.set('group', r.getString('group'));
    n.set('trainer', 'interval');
    n.set('owner', r.getString('owner'));
    n.set('enabled', r.getBool('enabled'));
    app.save(n);
  }
  for (const r of app.findAllRecords('lab_interval_progress')) {
    const n = new Record(progress);
    n.set('student', r.getString('student'));
    n.set('trainer', 'interval');
    n.set('state', JSON.parse(r.getString('state') || 'null'));
    app.save(n);
  }
}, (app) => {
  // Down уничтожает прогресс всех тренажёров; данные «Метода интервалов»
  // до миграции остаются в lab_interval_*. Применять по DATABASE_SAFETY.md.
  app.delete(app.findCollectionByNameOrId('lab_trainer_progress'));
  app.delete(app.findCollectionByNameOrId('lab_trainer_classes'));
});
