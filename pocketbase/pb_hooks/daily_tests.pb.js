/// <reference path="../pb_data/types.d.ts" />

routerAdd('GET', '/api/lemma/daily-tests', e => {
  const lib = require(`${__hooks}/daily_tests_lib.js`);
  return e.json(200, lib.teacherData(e.app, e.auth, e.request.url.query().get('series') || ''));
}, $apis.requireAuth('teachers'));

routerAdd('GET', '/api/lemma/daily-tests/overview', e =>
  e.json(200, require(`${__hooks}/daily_tests_overview_lib.js`).overview(e.app, e.auth)), $apis.requireAuth('teachers'));

// Результаты класса: ответы всех учеников; с number — условия этого номера.
routerAdd('GET', '/api/lemma/daily-tests/results', e => {
  const lib = require(`${__hooks}/daily_tests_table_lib.js`), query = e.request.url.query(), series = query.get('series') || '', number = query.get('number') || '';
  return e.json(200, number ? lib.conditions(e.app, e.auth, series, number) : lib.results(e.app, e.auth, series));
}, $apis.requireAuth('teachers'));

routerAdd('GET', '/api/lemma/daily-tests/preview', e => {
  const lib = require(`${__hooks}/daily_tests_lib.js`);
  return e.json(200, lib.teacherPreview(e.app, e.auth, e.request.url.query().get('test') || ''));
}, $apis.requireAuth('teachers'));

routerAdd('GET', '/api/lemma/daily-tests/review', e => {
  const lib = require(`${__hooks}/daily_tests_lib.js`);
  return e.json(200, lib.teacherReview(e.app, e.auth, e.request.url.query().get('assignment') || ''));
}, $apis.requireAuth('teachers'));

routerAdd('GET', '/api/lemma/daily-tests/journal', e => {
  const lib = require(`${__hooks}/daily_tests_lib.js`);
  return e.json(200, lib.journalData(e.app, e.auth, e.request.url.query().get('group') || ''));
}, $apis.requireAuth('teachers'));

routerAdd('GET', '/api/lemma/daily-tests/analytics', e => {
  const lib = require(`${__hooks}/daily_tests_lib.js`);
  const query = e.request.url.query();
  return e.json(200, lib.analyticsData(e.app, e.auth, { series: query.get('series') || '', from: query.get('from') || '', to: query.get('to') || '', student: query.get('student') || '' }));
}, $apis.requireAuth('teachers'));

routerAdd('POST', '/api/lemma/daily-tests/manage', e => {
  const lib = require(`${__hooks}/daily_tests_lib.js`);
  let result;
  e.app.runInTransaction(app => { result = lib.manage(app, e.auth, e.requestInfo().body); });
  return e.json(200, result);
}, $apis.requireAuth('teachers'));

routerAdd('GET', '/api/lemma/daily-tests/my', e => {
  const lib = require(`${__hooks}/daily_tests_lib.js`);
  if (e.request.url.query().get('summary') === '1') return e.json(200, lib.studentSummary(e.app, e.auth));
  return e.json(200, lib.studentData(e.app, e.auth, e.request.url.query().get('assignment') || ''));
}, $apis.requireAuth('students'));

routerAdd('POST', '/api/lemma/daily-tests/attempt', e => {
  const lib = require(`${__hooks}/daily_tests_lib.js`);
  let result;
  e.app.runInTransaction(app => { result = lib.attempt(app, e.auth, e.requestInfo().body); });
  return e.json(200, result);
}, $apis.requireAuth('students'));

routerAdd('GET', '/api/lemma/daily-tests/coverage', e => {
  const query = e.request.url.query();
  return e.json(200, require(`${__hooks}/daily_tests_extended_lib.js`).coverage(e.app, e.auth, query.get('series') || '', { from: query.get('from'), to: query.get('to') }));
}, $apis.requireAuth('teachers'));
routerAdd('GET', '/api/lemma/daily-tests/template', e => {
  const lib = require(`${__hooks}/daily_tests_lib.js`);
  lib.teacher(e.auth, true);
  const snapshot = lib.buildSnapshot(e.app, e.auth, e.request.url.query().get('work'), 'base');
  return e.json(200, { snapshot, topics: snapshot.variants[0].tasks.map(t => ({ id: t.topic, exam_type: 'ege_base', ege_number: t.number })),
    subtopics: lib.rows(e.app, 'subtopics', 'topic.exam_type = "ege_base"').map(s => ({ id: s.id, topic: s.getString('topic'), name: s.getString('name') })) });
}, $apis.requireAuth('teachers'));
routerAdd('GET', '/api/lemma/daily-tests/notifications', e => e.json(200, require(`${__hooks}/daily_tests_extended_lib.js`).notifications(e.app, e.auth)), $apis.requireAuth('students'));
routerAdd('POST', '/api/lemma/daily-tests/notifications', e => {
  let result;
  e.app.runInTransaction(app => { result = require(`${__hooks}/daily_tests_extended_lib.js`).readNotifications(app, e.auth, e.requestInfo().body.keys); });
  return e.json(200, result);
}, $apis.requireAuth('students'));
routerAdd('POST', '/api/lemma/daily-tests/upload', e => require(`${__hooks}/daily_tests_media_lib.js`).upload(e), $apis.requireAuth('students'));
routerAdd('POST', '/api/lemma/daily-tests/remove-upload', e => {
  let result;
  e.app.runInTransaction(app => { result = require(`${__hooks}/daily_tests_media_lib.js`).removeUpload(app, e.auth, e.requestInfo().body.id, e.requestInfo().body.epoch); });
  return e.json(200, result);
}, $apis.requireAuth('students'));

routerAdd('GET', '/api/lemma/daily-tests/library', e => e.json(200, require(`${__hooks}/daily_test_library_lib.js`).list(e.app, e.auth, e.request.url.query().get('id') || '')), $apis.requireAuth('teachers'));

routerAdd('GET', '/api/lemma/daily-tests/credit-sources', e => e.json(200, require(`${__hooks}/daily_test_credit_lib.js`).candidates(e.app, e.auth, e.request.url.query().get('assignment') || '')), $apis.requireAuth('teachers'));

routerAdd('GET', '/api/lemma/daily-tests/history-plan', e => e.json(200, require(`${__hooks}/daily_test_backfill_lib.js`).plan(e.app, e.auth, e.request.url.query().get('series'))), $apis.requireAuth('teachers'));

routerAdd('GET', '/api/lemma/daily-tests/history-event', e => e.json(200, require(`${__hooks}/daily_test_history_lib.js`).eventDetail(e.app, e.auth, e.request.url.query().get('id'))), $apis.requireAuth('teachers'));
