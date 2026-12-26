/// <reference path="../pb_data/types.d.ts" />

/**
 * GET /api/lemma/works — список работ учителя (активные и архив) одним запросом:
 * { fields, rows: [[...], ...], topicFields, topics: [[...], ...] }, новые сверху.
 * Только учителю и только свои работы (суперадмину — все). Сборка — works_list_lib.js.
 */
routerAdd('GET', '/api/lemma/works', e => {
  const body = require(`${__hooks}/works_list_lib.js`).list(e.app, e.auth);
  e.response.header().set('Cache-Control', 'no-store');
  return e.blob(200, 'application/json; charset=utf-8', toBytes(body));
}, $apis.requireAuth('teachers'));
