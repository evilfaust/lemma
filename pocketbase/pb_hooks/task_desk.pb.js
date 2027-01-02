/// <reference path="../pb_data/types.d.ts" />

/**
 * Новая страница задач (v3.9.659). Только учителю; сборка — task_desk_lib.js.
 *
 * GET  /api/lemma/task-desk         — лёгкий список банка { fields, rows }
 * POST /api/lemma/task-desk/search  — { words, code, old, sdamgia } → { rows: [[id, 1|0]] }
 * POST /api/lemma/task-desk/answers — { students: [id] } → { rows: [[задача, n, верно, дата]] }
 *
 * Тело — через JSON: массивы внутри него приходят не массивами JS.
 */
routerAdd('GET', '/api/lemma/task-desk', (e) => {
  const body = require(`${__hooks}/task_desk_lib.js`).index(e.app);
  e.response.header().set('Cache-Control', 'no-store');
  return e.blob(200, 'application/json; charset=utf-8', toBytes(body));
}, $apis.requireAuth('teachers'));

routerAdd('POST', '/api/lemma/task-desk/search', (e) => {
  const body = require(`${__hooks}/task_desk_lib.js`).search(e.app, JSON.parse(JSON.stringify(e.requestInfo().body)));
  return e.blob(200, 'application/json; charset=utf-8', toBytes(body));
}, $apis.requireAuth('teachers'));

routerAdd('POST', '/api/lemma/task-desk/answers', (e) => {
  const body = require(`${__hooks}/task_desk_lib.js`).answers(e.app, JSON.parse(JSON.stringify(e.requestInfo().body)));
  return e.blob(200, 'application/json; charset=utf-8', toBytes(body));
}, $apis.requireAuth('teachers'));
