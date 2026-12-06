/// <reference path="../pb_data/types.d.ts" />

routerAdd('GET', '/api/lemma/hermes-training', e => {
  const { getOwner, listWorks } = require(`${__hooks}/hermes_training_lib.js`);
  const owner = getOwner(e);
  const query = e.requestInfo().query;
  if (query.mode === 'works') return e.json(200, listWorks(e.app, owner.id, query));
  return e.json(200, { owner: owner.id });
});

routerAdd('POST', '/api/lemma/hermes-training', e => {
  const { getOwner, processPlan } = require(`${__hooks}/hermes_training_lib.js`);
  const owner = getOwner(e);
  const body = e.requestInfo().body;
  let result;
  e.app.runInTransaction(app => { result = processPlan(app, owner, body); });
  return e.json(200, result);
});

routerAdd('PATCH', '/api/lemma/hermes-training', e => {
  const { getOwner, correctTask } = require(`${__hooks}/hermes_training_lib.js`);
  const owner = getOwner(e);
  const body = e.requestInfo().body;
  let result;
  e.app.runInTransaction(app => { result = correctTask(app, owner, body); });
  return e.json(200, result);
});

routerAdd('POST', '/api/lemma/hermes-training/rename-works', e => {
  const { getOwner, renameWorks } = require(`${__hooks}/hermes_training_lib.js`);
  const owner = getOwner(e);
  const body = e.requestInfo().body;
  let result;
  e.app.runInTransaction(app => { result = renameWorks(app, owner, body); });
  return e.json(200, result);
});

routerAdd('GET', '/api/lemma/hermes-training/folders', e => {
  const { getOwner, listFolders } = require(`${__hooks}/hermes_training_lib.js`);
  const owner = getOwner(e);
  return e.json(200, { folders: listFolders(e.app, owner.id) });
});

routerAdd('POST', '/api/lemma/hermes-training/folders', e => {
  const { getOwner, createFolder } = require(`${__hooks}/hermes_training_lib.js`);
  const owner = getOwner(e);
  const { path } = e.requestInfo().body;
  let result;
  e.app.runInTransaction(app => { result = createFolder(app, owner, path); });
  return e.json(200, result);
});

routerAdd('GET', '/api/lemma/hermes-training/workspace', e => {
  const { getOwner } = require(`${__hooks}/hermes_training_lib.js`);
  const { listGroups, getLessons, workLocations } = require(`${__hooks}/hermes_workspace_lib.js`);
  const owner = getOwner(e);
  const query = e.requestInfo().query;
  if (query.mode === 'groups') return e.json(200, { items: listGroups(e.app, owner) });
  if (query.mode === 'lessons') return e.json(200, { items: getLessons(e.app, owner, query) });
  if (query.mode === 'works') return e.json(200, { items: workLocations(e.app, owner, query.ids) });
  throw new BadRequestError('Неизвестный режим чтения.');
});

routerAdd('POST', '/api/lemma/hermes-training/workspace', e => {
  const { getOwner } = require(`${__hooks}/hermes_training_lib.js`);
  const { moveWorks, moveFolder, editLesson } = require(`${__hooks}/hermes_workspace_lib.js`);
  const owner = getOwner(e);
  const { action, ...plan } = e.requestInfo().body;
  const operations = new Map([['move-works', moveWorks], ['move-folder', moveFolder], ['lesson', editLesson]]);
  const operation = operations.get(action);
  if (!operation) throw new BadRequestError('Неизвестная операция.');
  let result;
  e.app.runInTransaction(app => { result = operation(app, owner, plan); });
  return e.json(200, result);
});
