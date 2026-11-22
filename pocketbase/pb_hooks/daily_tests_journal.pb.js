/// <reference path="../pb_data/types.d.ts" />

onRecordCreateRequest(e => {
  const { validateJournalRef } = require(`${__hooks}/daily_tests_journal_lib.js`);
  validateJournalRef(e); return e.next();
}, 'journal_columns');
onRecordUpdateRequest(e => {
  const { validateJournalRef } = require(`${__hooks}/daily_tests_journal_lib.js`);
  validateJournalRef(e); return e.next();
}, 'journal_columns');
