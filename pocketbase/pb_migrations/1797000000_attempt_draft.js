/// <reference path="../pb_data/types.d.ts" />

// Ответы ученика до сдачи (3.9.637): { v: 1, answers: { <задание>: [ответ, время в мс] } }.
// Раньше они лежали только на устройстве. Разбор и слияние — ege-tasks/src/utils/attemptDraft.js.
// У сданной попытки поле пустое: его очищает session_deadline_lib.js.
migrate((app) => {
  const attempts = app.findCollectionByNameOrId('attempts');
  if (attempts.fields.getByName('draft')) return;
  attempts.fields.add(new JSONField({ name: 'draft', maxSize: 200000 }));
  app.save(attempts);
}, (app) => {
  const attempts = app.findCollectionByNameOrId('attempts');
  attempts.fields.removeByName('draft');
  app.save(attempts);
});
