// Вызывается только из manage внутри общей транзакции.
const lib = require('./daily_tests_lib.js');
function remove(app, auth, body) {
  if (!Array.isArray(body.ids) || !body.ids.length || body.ids.length > lib.MAX_IDS) throw new BadRequestError('Выберите от 1 до ' + lib.MAX_IDS + ' тестов для удаления');
  if (body.confirmed !== true) throw new BadRequestError('Подтвердите полное удаление тестов, результатов, файлов и колонок журнала');
  // Сначала проверяем весь пакет: чужой ID не должен приводить к частичному удалению.
  const tests = [...new Set(body.ids)].map(id => lib.testAccess(app, auth, id));
  const assignments = tests.flatMap(test => lib.rows(app, 'daily_test_assignments', 'test = {:t}', { t: test.id }));
  const testIds = new Set(tests.map(test => test.id)), assignmentIds = new Set(assignments.map(a => a.id));
  for (const a of assignments) require('./daily_test_history_lib.js').invalidate(app, 'daily', a.id, auth);
  // Пересдачи имеют собственный снимок и остаются отдельными тестами.
  for (const test of tests) {
    for (const child of lib.rows(app, 'daily_tests', 'parent_test = {:t} || origin_assignment.test = {:t}', { t: test.id })) {
      if (testIds.has(child.id)) continue;
      // Черновик пересдачи ещё может ссылаться на архив картинок родителя.
      // Создаём его собственные копии до удаления исходных файлов.
      require('./daily_tests_media_lib.js').capture(app, child);
      if (testIds.has(child.getString('parent_test'))) child.set('parent_test', '');
      if (assignmentIds.has(child.getString('origin_assignment'))) child.set('origin_assignment', '');
      app.save(child);
    }
  }
  // Черновики того же набора могли ссылаться на архив рисунков удаляемого теста.
  const packs = new Set(tests.map(test => test.getString('pack')).filter(Boolean));
  for (const pack of packs) {
    const { byPack, detach } = require('./daily_tests_pack_lib.js');
    detach(app, byPack(app, pack).filter(row => !testIds.has(row.id)));
  }
  for (const a of assignments) {
    for (const collection of ['daily_test_uploads', 'daily_test_events', 'daily_test_attempts']) {
      lib.rows(app, collection, 'assignment = {:a}', { a: a.id }).forEach(row => app.delete(row));
    }
    // event_key содержит тип, ID назначения и необязательную ревизию/дату.
    lib.rows(app, 'daily_test_reads', 'event_key ~ {:id}', { id: a.id })
      .filter(row => row.getString('event_key').split(':')[1] === a.id).forEach(row => app.delete(row));
    app.delete(a);
  }
  for (const test of tests) {
    for (const col of lib.rows(app, 'journal_columns', 'daily_test = {:t}', { t: test.id })) {
      lib.rows(app, 'journal_marks', 'col = {:c}', { c: col.id }).forEach(mark => app.delete(mark));
      app.delete(col);
    }
    lib.rows(app, 'daily_test_assets', 'test = {:t}', { t: test.id }).forEach(asset => app.delete(asset));
    lib.audit(app, auth, test, 'Полностью удалён ЕДТ с назначениями, результатами, файлами и журналом: ' + test.getString('title'), 'delete');
    app.delete(test);
  }
  // Исходные работы и независимый архив daily_test_library не затрагиваются.
  return { deleted: tests.map(test => test.id) };
}
module.exports = { remove };
