/// <reference path="../pb_data/types.d.ts" />

routerAdd('POST', '/api/lemma/ege-base-work', e => {
  const { saveEgeBaseWork } = require(`${__hooks}/ege_base_work_lib.js`);
  const role = e.auth.getString('role');
  if (role !== 'editor' && role !== 'superadmin') throw new ForbiddenError('Для сохранения нужны права редактора');

  const body = e.requestInfo().body;
  let result;
  e.app.runInTransaction(tx => { result = saveEgeBaseWork(tx, e.auth, body); });
  return e.json(200, result);
}, $apis.requireAuth('teachers'));
