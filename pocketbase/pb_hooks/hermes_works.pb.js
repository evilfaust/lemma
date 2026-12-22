/// <reference path="../pb_data/types.d.ts" />

// Гермес: варианты и копии своих работ. Операции — hermes_works_lib.js.
routerAdd('POST', '/api/lemma/hermes-training/works', e => {
  const { getOwner } = require(`${__hooks}/hermes_training_lib.js`);
  const { addVariant, replaceTask, cloneWork, archiveWorks } = require(`${__hooks}/hermes_works_lib.js`);
  const owner = getOwner(e);
  const { action, ...plan } = e.requestInfo().body;
  const operations = new Map([
    ['add-variant', addVariant], ['replace-task', replaceTask], ['clone', cloneWork], ['archive', archiveWorks],
  ]);
  const operation = operations.get(action);
  if (!operation) throw new BadRequestError('Неизвестная операция.');
  let result;
  e.app.runInTransaction(app => { result = operation(app, owner, plan); });
  return e.json(200, result);
});
