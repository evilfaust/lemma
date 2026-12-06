/// <reference path="../pb_data/types.d.ts" />

routerAdd('GET', '/api/lemma/hermes-training/journal', e => {
  const { getOwner } = require(`${__hooks}/hermes_training_lib.js`);
  const { readJournal } = require(`${__hooks}/hermes_journal_lib.js`);
  e.response.header().set('Cache-Control', 'no-store');
  return e.json(200, readJournal(e.app, getOwner(e), e.requestInfo().query));
});
