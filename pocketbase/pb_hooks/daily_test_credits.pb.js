// Сторонняя правка обычной попытки не должна незаметно оставлять старый зачёт ЕДТ.
onRecordAfterUpdateSuccess(e => {
  require(`${__hooks}/daily_test_credit_lib.js`).ordinaryChanged(e.app, e.record, e.record.original());
  return e.next();
}, 'attempts');
onRecordDelete(e => {
  require(`${__hooks}/daily_test_credit_lib.js`).ordinaryDelete(e.app, e.record);
  return e.next();
}, 'attempts');
// Ответы обычных работ редактируются отдельным API: прежний итог может не измениться.
for (const event of [onRecordAfterCreateSuccess, onRecordAfterUpdateSuccess, onRecordAfterDeleteSuccess]) {
  event(e => {
    require(`${__hooks}/daily_test_history_lib.js`).invalidate(e.app, 'ordinary', e.record.getString('attempt'), null);
    return e.next();
  }, 'attempt_answers');
}
