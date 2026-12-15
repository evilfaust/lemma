/// <reference path="../pb_data/types.d.ts" />
// Журнал слияния дублей задач банка (хук task_merge.pb.js): одна строка на
// удалённую копию — куда она слита и полный снимок записи, чтобы слияние можно
// было разобрать или восстановить задачу. Пишет только хук; читает superadmin.
migrate(app => {
  const superadmin = '@request.auth.collectionName = "teachers" && @request.auth.role = "superadmin"';
  app.save(new Collection({
    name: 'task_merges', type: 'base',
    listRule: superadmin, viewRule: superadmin, createRule: null, updateRule: null, deleteRule: null,
    fields: [
      { name: 'winner', type: 'text', required: true, max: 15 },
      { name: 'loser', type: 'text', required: true, max: 15 },
      { name: 'loser_code', type: 'text', max: 50 },
      { name: 'snapshot', type: 'json', maxSize: 2000000 },
      { name: 'moved', type: 'json', maxSize: 200000 },
      { name: 'batch', type: 'text', max: 100 },
      { name: 'merged_by', type: 'text', max: 100 },
      { name: 'created', type: 'autodate', onCreate: true },
      { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
    ],
    indexes: [
      'CREATE INDEX idx_task_merges_winner ON task_merges (winner)',
      'CREATE INDEX idx_task_merges_loser ON task_merges (loser)',
    ],
  }));
}, app => {
  app.delete(app.findCollectionByNameOrId('task_merges'));
});
