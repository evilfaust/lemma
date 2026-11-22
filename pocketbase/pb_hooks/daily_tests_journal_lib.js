function validateJournalRef(e) {
  const original = JSON.parse(e.record.original().getString('ref') || 'null');
  const ref = JSON.parse(e.record.getString('ref') || 'null');
  if (original?.type === 'daily_test' && (ref?.type !== original.type || ref?.id !== original.id)) {
    throw new BadRequestError('Нельзя переназначить колонку другого ЕДТ');
  }
  if (ref?.type !== 'daily_test') {
    if (e.record.getString('daily_test')) throw new BadRequestError('Связь с ЕДТ должна соответствовать назначению колонки');
    return;
  }
  const lib = require(`${__hooks}/daily_tests_lib.js`);
  const test = lib.record(e.app, 'daily_tests', ref.id);
  const series = lib.record(e.app, 'daily_test_series', test.getString('series'));
  if (e.record.getString('source') !== 'manual' || e.record.getString('work') || e.record.getString('session')
    || series.getString('group') !== e.record.getString('group') || test.getString('state') === 'draft') {
    throw new BadRequestError('Колонка ЕДТ должна ссылаться на опубликованный тест этого класса');
  }
  e.record.set('daily_test', test.id);
}
module.exports = { validateJournalRef };
