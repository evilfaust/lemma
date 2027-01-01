/// <reference path="../pb_data/types.d.ts" />

// Поручения Гермесу из Lemma. Учительские адреса — по входу учителя-владельца
// ключа Гермеса, адрес агента — по самому ключу. Вся логика — hermes_jobs_lib.js.
// 🚨 На VPS класть оба файла + миграцию 1797100000.

// Можно ли поручать по этой работе, на связи ли Гермес и последнее поручение.
routerAdd('GET', '/api/lemma/hermes-jobs', e => {
  const { state } = require(`${__hooks}/hermes_jobs_lib.js`);
  e.response.header().set('Cache-Control', 'private, no-store');
  return e.json(200, state(e.app, e.auth, e.requestInfo().query.work));
}, $apis.requireAuth('teachers'));

routerAdd('POST', '/api/lemma/hermes-jobs', e => {
  const { create } = require(`${__hooks}/hermes_jobs_lib.js`);
  let result;
  e.app.runInTransaction(app => { result = create(app, e.auth, e.requestInfo().body); });
  return e.json(200, result);
}, $apis.requireAuth('teachers'));

// action: accept — собрать работу из черновика, dismiss — отменить или убрать.
routerAdd('POST', '/api/lemma/hermes-jobs/{id}', e => {
  const { accept, dismiss } = require(`${__hooks}/hermes_jobs_lib.js`);
  const { action, ...body } = e.requestInfo().body;
  const operation = { accept, dismiss }[action];
  if (!operation) throw new BadRequestError('Неизвестное действие.');
  let result;
  e.app.runInTransaction(app => { result = operation(app, e.auth, e.request.pathValue('id'), body); });
  return e.json(200, result);
}, $apis.requireAuth('teachers'));

// Агент: claim — забрать следующее, finish — вернуть черновик, fail — не получилось.
routerAdd('POST', '/api/lemma/hermes-training/jobs', e => {
  const { getOwner } = require(`${__hooks}/hermes_training_lib.js`);
  const { claim, finish, fail } = require(`${__hooks}/hermes_jobs_lib.js`);
  const owner = getOwner(e);
  const { action, ...body } = e.requestInfo().body;
  const operation = { claim, finish, fail }[action];
  if (!operation) throw new BadRequestError('Неизвестное действие.');
  e.response.header().set('Cache-Control', 'private, no-store');
  return e.json(200, operation(e.app, owner, body));
});
