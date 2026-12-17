/// <reference path="../pb_data/types.d.ts" />
// Тренажёр «Метод интервалов» (лаборатория, v3.9.573): включение по классам
// и прогресс ученика. Записи доступны только через хук lab_interval.pb.js.
// Прежние коллекции эксперимента (lab_interval_works/attempts) не трогаются:
// интерфейса у них больше нет, данные остаются как были.
migrate((app) => {
  const relation = (name, collection) => ({
    name, type: 'relation', collectionId: app.findCollectionByNameOrId(collection).id,
    required: true, minSelect: 1, maxSelect: 1, cascadeDelete: true,
  });
  const dates = [
    { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
    { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
  ];
  app.save(new Collection({
    name: 'lab_interval_classes', type: 'base',
    listRule: null, viewRule: null, createRule: null, updateRule: null, deleteRule: null,
    fields: [relation('group', 'teaching_groups'), relation('owner', 'teachers'), { name: 'enabled', type: 'bool' }, ...dates],
    indexes: ['CREATE UNIQUE INDEX idx_lab_interval_class_group ON lab_interval_classes (`group`)'],
  }));
  app.save(new Collection({
    name: 'lab_interval_progress', type: 'base',
    listRule: null, viewRule: null, createRule: null, updateRule: null, deleteRule: null,
    fields: [relation('student', 'students'), { name: 'state', type: 'json', required: true, maxSize: 200000 }, ...dates],
    indexes: ['CREATE UNIQUE INDEX idx_lab_interval_progress_student ON lab_interval_progress (student)'],
  }));
}, (app) => {
  // Down уничтожает прогресс учеников; применять по DATABASE_SAFETY.md.
  app.delete(app.findCollectionByNameOrId('lab_interval_progress'));
  app.delete(app.findCollectionByNameOrId('lab_interval_classes'));
});
