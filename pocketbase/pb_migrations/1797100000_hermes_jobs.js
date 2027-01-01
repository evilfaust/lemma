/// <reference path="../pb_data/types.d.ts" />

// Поручения Гермесу (3.9.650): очередь «учитель поручил → агент забрал → черновик».
// Пока один вид — `remediation`, работа над ошибками по выбранной работе.
// Писать можно только через хук hermes_jobs.pb.js, читает свои поручения владелец.
migrate((app) => {
  const teachers = app.findCollectionByNameOrId('teachers');
  const works = app.findCollectionByNameOrId('works');
  const own = '@request.auth.collectionName = "teachers" && owner = @request.auth.id';
  app.save(new Collection({
    name: 'hermes_jobs',
    type: 'base',
    listRule: own,
    viewRule: own,
    createRule: null,
    updateRule: null,
    deleteRule: null,
    fields: [
      { name: 'owner', type: 'relation', required: true, collectionId: teachers.id, maxSelect: 1, cascadeDelete: true },
      { name: 'kind', type: 'select', required: true, maxSelect: 1, values: ['remediation'] },
      { name: 'work', type: 'relation', required: true, collectionId: works.id, maxSelect: 1, cascadeDelete: true },
      { name: 'status', type: 'select', required: true, maxSelect: 1,
        values: ['queued', 'running', 'ready', 'failed', 'accepted', 'dismissed'] },
      // { sessions: [id], wishes: 'пожелание учителя' }
      { name: 'params', type: 'json', maxSize: 20000 },
      // { title, summary, groups: [{ source, mistake, tasks: [{ id, why }] }] }
      { name: 'result', type: 'json', maxSize: 100000 },
      { name: 'error', type: 'text', max: 500 },
      { name: 'created_work', type: 'relation', collectionId: works.id, maxSelect: 1, cascadeDelete: false },
      // Ключ выдачи: ответ принимается только от того запуска, который забрал поручение.
      { name: 'claim', type: 'text', max: 64, hidden: true },
      { name: 'claimed_at', type: 'date' },
      { name: 'tries', type: 'number', onlyInt: true, min: 0 },
      { name: 'created', type: 'autodate', onCreate: true },
      { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
    ],
    indexes: [
      'CREATE INDEX idx_hermes_jobs_status ON hermes_jobs (status, created)',
      'CREATE INDEX idx_hermes_jobs_work ON hermes_jobs (work, owner)',
    ],
  }));
}, (app) => {
  app.delete(app.findCollectionByNameOrId('hermes_jobs'));
});
