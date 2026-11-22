routerAdd('GET', '/api/lemma/results', e => {
  const query = e.request.url.query();
  return e.json(200, require(`${__hooks}/work_results_lib.js`).overview(e.app, e.auth, query.get('kind'), query.get('id')));
}, $apis.requireAuth('teachers'));

routerAdd('GET', '/api/lemma/results/test', e => {
  const lib = require(`${__hooks}/daily_tests_lib.js`), results = require(`${__hooks}/work_results_lib.js`), q = e.request.url.query();
  const source = results.access(e.app, e.auth, q.get('kind'), q.get('id'));
  if (!['mc', 'trig'].includes(source.kind)) throw new BadRequestError('Выберите тест со снимком вариантов');
  return e.json(200, { id: source.id, title: source.title, variants: lib.json(source.row, 'variants', []), answer_mode: source.row.getString('answer_mode') || 'choice' });
}, $apis.requireAuth('teachers'));
