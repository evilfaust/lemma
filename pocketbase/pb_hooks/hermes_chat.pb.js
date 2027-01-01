/// <reference path="../pb_data/types.d.ts" />

// Раздел «Гермес»: переписка. Учительские адреса — только учителю-владельцу ключа
// Гермеса, адрес агента — по самому ключу. Логика — hermes_chat_lib.js.
// 🚨 На VPS класть вместе: этот файл, hermes_chat_lib.js, hermes_chat_text.js,
// hermes_jobs_lib.js и миграцию 1797200000.

routerAdd('GET', '/api/lemma/hermes-chat', e => {
  const { overview, allowed } = require(`${__hooks}/hermes_chat_lib.js`);
  e.response.header().set('Cache-Control', 'private, no-store');
  // ?check=1 — только «показывать ли пункт меню».
  return e.json(200, e.requestInfo().query.check ? { available: allowed(e.auth) } : overview(e.app, e.auth));
}, $apis.requireAuth('teachers'));

routerAdd('GET', '/api/lemma/hermes-chat/{id}', e => {
  const { open } = require(`${__hooks}/hermes_chat_lib.js`);
  e.response.header().set('Cache-Control', 'private, no-store');
  return e.json(200, open(e.app, e.auth, e.request.pathValue('id')));
}, $apis.requireAuth('teachers'));

// Вопрос: { chat?, text, attachments }. Без chat — новая переписка.
routerAdd('POST', '/api/lemma/hermes-chat', e => {
  const { send } = require(`${__hooks}/hermes_chat_lib.js`);
  let result;
  e.app.runInTransaction(app => { result = send(app, e.auth, e.requestInfo().body); });
  return e.json(200, result);
}, $apis.requireAuth('teachers'));

// action: stop | retry | rename | remove | accept (черновик → работа без выдачи).
routerAdd('POST', '/api/lemma/hermes-chat/{id}', e => {
  const { stop, retry, rename, remove, accept } = require(`${__hooks}/hermes_chat_lib.js`);
  const { action, ...body } = e.requestInfo().body;
  const operation = { stop, retry, rename, remove, accept }[action];
  if (!operation) throw new BadRequestError('Неизвестное действие.');
  let result;
  e.app.runInTransaction(app => { result = operation(app, e.auth, e.request.pathValue('id'), body); });
  return e.json(200, result);
}, $apis.requireAuth('teachers'));

// Агент: claim — забрать вопрос, finish — ответить, fail — не получилось.
routerAdd('POST', '/api/lemma/hermes-training/chat', e => {
  const { getOwner } = require(`${__hooks}/hermes_training_lib.js`);
  const { claim, finish, fail } = require(`${__hooks}/hermes_chat_lib.js`);
  const owner = getOwner(e);
  const { action, ...body } = e.requestInfo().body;
  const operation = { claim, finish, fail }[action];
  if (!operation) throw new BadRequestError('Неизвестное действие.');
  e.response.header().set('Cache-Control', 'private, no-store');
  return e.json(200, operation(e.app, owner, body));
});
