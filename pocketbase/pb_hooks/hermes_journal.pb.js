/// <reference path="../pb_data/types.d.ts" />

routerAdd('GET', '/api/lemma/hermes-training/journal', e => {
  const { getOwner } = require(`${__hooks}/hermes_training_lib.js`);
  const { readJournal } = require(`${__hooks}/hermes_journal_lib.js`);
  e.response.header().set('Cache-Control', 'no-store');
  return e.json(200, readJournal(e.app, getOwner(e), e.requestInfo().query));
});

routerAdd('GET', '/api/lemma/hermes-training/answers', e => {
  const { getOwner } = require(`${__hooks}/hermes_training_lib.js`);
  const { analyzeAnswers } = require(`${__hooks}/hermes_answers_lib.js`);
  e.response.header().set('Cache-Control', 'no-store');
  return e.json(200, analyzeAnswers(e.app, getOwner(e), e.requestInfo().query));
});

routerAdd('GET', '/api/lemma/hermes-training/homework', e => {
  const { getOwner } = require(`${__hooks}/hermes_training_lib.js`);
  const { readHomework } = require(`${__hooks}/hermes_homework_lib.js`);
  e.response.header().set('Cache-Control', 'no-store');
  return e.json(200, readHomework(e.app, getOwner(e), e.requestInfo().query));
});
