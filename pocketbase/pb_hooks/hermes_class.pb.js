/// <reference path="../pb_data/types.d.ts" />

// Гермес: выдача работ, отметки журнала, тренажёры классу. Логика — hermes_class_lib.js.
// GET — чтение; у каждой операции POST save=false — проверка без записи.
routerAdd('GET', '/api/lemma/hermes-training/class', e => {
  const { getOwner } = require(`${__hooks}/hermes_training_lib.js`);
  const { listIssues, listColumns, listTrainers } = require(`${__hooks}/hermes_class_lib.js`);
  const owner = getOwner(e);
  const query = e.requestInfo().query;
  const operation = new Map([['issues', listIssues], ['columns', listColumns], ['trainers', listTrainers]]).get(query.mode);
  if (!operation) throw new BadRequestError('Режим: issues, columns или trainers.');
  e.response.header().set('Cache-Control', 'no-store');
  return e.json(200, operation(e.app, owner, query));
});

routerAdd('POST', '/api/lemma/hermes-training/class', e => {
  const { getOwner } = require(`${__hooks}/hermes_training_lib.js`);
  const { issueWork, updateIssue, saveMarks, setTrainer } = require(`${__hooks}/hermes_class_lib.js`);
  const owner = getOwner(e);
  const { action, ...plan } = e.requestInfo().body;
  const operation = new Map([
    ['issue', issueWork], ['update-issue', updateIssue], ['marks', saveMarks], ['trainer', setTrainer],
  ]).get(action);
  if (!operation) throw new BadRequestError('Неизвестная операция.');
  let result;
  e.app.runInTransaction(app => { result = operation(app, owner, plan); });
  return e.json(200, result);
});
