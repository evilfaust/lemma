/// <reference path="../pb_data/types.d.ts" />

// Гермес: сводки дня и карточка ученика. Только чтение, логика — hermes_digest_lib.js.
routerAdd('GET', '/api/lemma/hermes-training/digest', e => {
  const { getOwner } = require(`${__hooks}/hermes_training_lib.js`);
  const { readDigest } = require(`${__hooks}/hermes_digest_lib.js`);
  e.response.header().set('Cache-Control', 'no-store');
  return e.json(200, readDigest(e.app, getOwner(e), e.requestInfo().query));
});

routerAdd('GET', '/api/lemma/hermes-training/student', e => {
  const { getOwner } = require(`${__hooks}/hermes_training_lib.js`);
  const { readStudent } = require(`${__hooks}/hermes_digest_lib.js`);
  e.response.header().set('Cache-Control', 'no-store');
  return e.json(200, readStudent(e.app, getOwner(e), e.requestInfo().query));
});
