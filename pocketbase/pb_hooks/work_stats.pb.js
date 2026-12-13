/// <reference path="../pb_data/types.d.ts" />

/**
 * POST /api/lemma/work-stats { ids: [...] } — сводка карточек «Моих работ»:
 * { items: [[работа, выдач, id последней выдачи, приём открыт 0|1,
 *            попыток, сумма баллов, сумма максимумов], ...] }.
 * Работы без выдач в ответ не попадают. Сборка — work_stats_lib.js.
 */
routerAdd('POST', '/api/lemma/work-stats', e => {
  const body = e.requestInfo().body || {};
  const data = require(`${__hooks}/work_stats_lib.js`).stats(e.app, e.auth, body.ids);
  e.response.header().set('Cache-Control', 'no-store');
  return e.blob(200, 'application/json; charset=utf-8', toBytes('{"items":' + data + '}'));
}, $apis.requireAuth('teachers'));
