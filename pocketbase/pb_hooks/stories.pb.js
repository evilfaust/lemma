/// <reference path="../pb_data/types.d.ts" />
routerAdd('GET', '/api/lemma/stories/manage', e => {
  e.response.header().set('Cache-Control', 'private, no-store');
  return e.json(200, require(`${__hooks}/stories_lib.js`).teacherData(e.app, e.auth, e.request.url.query().get('story'), e.request.url.query().get('all_groups') === '1'));
}, $apis.requireAuth('teachers'));
routerAdd('POST', '/api/lemma/stories/settings', e => {
  let result; e.app.runInTransaction(app => { result = require(`${__hooks}/stories_lib.js`).saveSettings(app, e.auth, e.requestInfo().body); }); return e.json(200, result);
}, $apis.requireAuth('teachers'));
routerAdd('POST', '/api/lemma/stories/story', e => e.json(200, require(`${__hooks}/stories_lib.js`).saveStory(e)), $apis.requireAuth('teachers'));
routerAdd('POST', '/api/lemma/stories/manage', e => {
  let result; e.app.runInTransaction(app => { result = require(`${__hooks}/stories_lib.js`).manage(app, e.auth, e.requestInfo().body); }); return e.json(200, result);
}, $apis.requireAuth('teachers'));
routerAdd('POST', '/api/lemma/stories/review', e => {
  let result; e.app.runInTransaction(app => { result = require(`${__hooks}/stories_lib.js`).review(app, e.auth, e.requestInfo().body); }); return e.json(200, result);
}, $apis.requireAuth('teachers'));
routerAdd('POST', '/api/lemma/stories/artifact', e => e.json(200, require(`${__hooks}/story_artifacts_lib.js`).save(e)), $apis.requireAuth('teachers'));
routerAdd('GET', '/api/lemma/stories/artifact-file/{id}/{filename}', e => require(`${__hooks}/story_artifacts_lib.js`).serve(e), $apis.requireAuth('teachers', 'students'));
routerAdd('GET', '/api/lemma/stories/my', e => {
  e.response.header().set('Cache-Control', 'private, no-store'); return e.json(200, require(`${__hooks}/stories_lib.js`).myData(e.app, e.auth));
}, $apis.requireAuth('students'));
routerAdd('POST', '/api/lemma/stories/submit', e => e.json(200, require(`${__hooks}/stories_lib.js`).submit(e)), $apis.requireAuth('students'));
routerAdd('GET', '/api/lemma/stories/awards', e => {
  e.response.header().set('Cache-Control', 'private, no-store'); return e.json(200, require(`${__hooks}/stories_lib.js`).myAwards(e.app, e.auth));
}, $apis.requireAuth('students'));
routerAdd('POST', '/api/lemma/stories/awards/seen', e => {
  e.response.header().set('Cache-Control', 'private, no-store');
  let result; e.app.runInTransaction(app => { result = require(`${__hooks}/story_artifacts_lib.js`).seen(app, e.auth, e.requestInfo().body); }); return e.json(200, result);
}, $apis.requireAuth('students'));
routerAdd('GET', '/api/lemma/stories/replies', e => {
  e.response.header().set('Cache-Control', 'private, no-store'); return e.json(200, require(`${__hooks}/stories_lib.js`).myReplies(e.app, e.auth));
}, $apis.requireAuth('students'));
routerAdd('POST', '/api/lemma/stories/replies/seen', e => {
  e.response.header().set('Cache-Control', 'private, no-store');
  let result; e.app.runInTransaction(app => { result = require(`${__hooks}/stories_lib.js`).seenReplies(app, e.auth, e.requestInfo().body); }); return e.json(200, result);
}, $apis.requireAuth('students'));
routerAdd('GET', '/api/lemma/stories/board/{id}', e => {
  e.response.header().set('Cache-Control', 'private, no-store'); return e.json(200, require(`${__hooks}/stories_lib.js`).board(e.app, e.auth, e.request.pathValue('id'), e.request.url.query().get('season')));
}, $apis.requireAuth('students'));
routerAdd('GET', '/api/lemma/stories/file/{id}/{field}/{filename}', e => require(`${__hooks}/stories_lib.js`).serveFile(e), $apis.requireAuth('teachers', 'students'));
routerAdd('GET', '/api/lemma/stories/stream/{id}/{field}/{filename}', e => require(`${__hooks}/stories_lib.js`).streamFile(e));
routerAdd('POST', '/api/lemma/stories/view', e => {
  let result; e.app.runInTransaction(app => { result = require(`${__hooks}/stories_lib.js`).recordView(app, e.auth, e.requestInfo().body.id); }); return e.json(200, result);
}, $apis.requireAuth('students'));
routerAdd('GET', '/api/lemma/stories/audience/{id}', e => e.json(200, require(`${__hooks}/stories_lib.js`).audience(e.app, e.auth, e.request.pathValue('id'))), $apis.requireAuth('teachers'));
routerAdd('GET', '/api/lemma/stories/solution/{id}/{filename}', e => require(`${__hooks}/stories_lib.js`).serveFile(e, true), $apis.requireAuth('teachers', 'students'));

// Пока пилот не имеет отдельного сценария слияния истории, не допускаем
// осиротевших решений/наград при удалении ученика, включая внутренний merge.
onRecordDelete(e => {
  for (const collection of ['story_submissions', 'story_awards', 'story_artifact_unlocks', 'story_participant_controls']) {
    if (e.app.findRecordsByFilter(collection, 'student = {:s}', '', 1, 0, { s: e.record.id }).length) {
      throw new BadRequestError('У ученика есть история сторис. Удаление или слияние аккаунта требует отдельного переноса этой истории.');
    }
  }
  return e.next();
}, 'students');

routerAdd('GET', '/api/lemma/stories/ranking', e => {
  e.response.header().set('Cache-Control', 'private, no-store');
  return e.json(200, require(`${__hooks}/story_participants_lib.js`).ranking(e.app, e.auth));
}, $apis.requireAuth('students'));
routerAdd('POST', '/api/lemma/stories/participant', e => {
  let result; e.app.runInTransaction(app => { result = require(`${__hooks}/story_participants_lib.js`).save(app, e.auth, e.requestInfo().body); });
  return e.json(200, result);
}, $apis.requireAuth('teachers'));
