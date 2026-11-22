const lib = require('./daily_tests_lib.js');
const view = row => ({ id: row.id, title: row.getString('title'), folder: row.getString('folder'), source_test: row.getString('source_test'),
  exam_type: row.getString('exam_type'), edition: row.getInt('edition'), saved_at: row.getString('saved_at'),
  variants_count: lib.json(row, 'snapshot', {}).variants?.length || 0 });
function access(app, auth, id) {
  lib.teacher(auth);
  const entry = lib.record(app, 'daily_test_library', id);
  if (auth.getString('role') !== 'superadmin' && entry.getString('owner') !== auth.id) {
    if (!entry.getString('group')) throw new ForbiddenError('Нет доступа к этой сохранённой работе');
    lib.groupAccess(app, auth, entry.getString('group'));
  }
  return entry;
}
function list(app, auth, id) {
  lib.teacher(auth);
  if (!id) return { items: lib.rows(app, 'daily_test_library', auth.getString('role') === 'superadmin' ? '' : 'owner = {:o} || group.owner = {:o} || group.co_teachers.id ?= {:o}', { o: auth.id }, '-saved_at').map(view) };
  const entry = access(app, auth, id), linked = lib.rows(app, 'daily_tests', 'library_work = {:l} || id = {:t}', { l: id, t: entry.getString('source_test') });
  const tests = linked.filter(t => { try { lib.testAccess(app, auth, t.id); return true; } catch { return false; } });
  const ids = new Set(tests.map(t => t.id));
  const assignments = [];
  const values = [...ids];
  for (let i = 0; i < values.length; i += 50) { const chunk = values.slice(i, i + 50); const params = Object.fromEntries(chunk.map((id, n) => ['t' + n, id])); assignments.push(...lib.rows(app, 'daily_test_assignments', chunk.map((_, n) => 'test = {:t' + n + '}').join(' || '), params).map(lib.assignmentView)); }
  return { work: view(entry), snapshot: lib.json(entry, 'snapshot', {}), file_token: auth.newFileToken(), source_results: require('./daily_test_results_lib.js').ordinary(app, auth, entry.getString('source_work')), tests: tests.map(lib.testView), assignments };
}
function save(app, auth, test, folder, now, publishing = false) {
  if (!publishing && test.getString('state') !== 'published') throw new BadRequestError('Сохранение в каталог доступно для опубликованного теста');
  if (test.getString('library_work')) return access(app, auth, test.getString('library_work'));
  const snapshot = lib.json(test, 'snapshot', {});
  if (!snapshot.variants?.length) throw new BadRequestError('Сначала сохраните состав теста');
  const existing = lib.rows(app, 'daily_test_library', 'owner = {:o} && source_test = {:t}', { o: auth.id, t: test.id });
  // Сравниваем исходный снимок до переписывания URL архивных файлов.
  const source = $security.sha256(require('./daily_test_history_lib.js').stable(snapshot));
  for (const entry of existing) {
    if (entry.getString('source_hash') === source) { test.set('library_work', entry.id); app.save(test); return entry; }
  }
  const series = lib.seriesAccess(app, auth, test.getString('series'));
  const group = lib.record(app, 'teaching_groups', series.getString('group'));
  const path = folder === undefined ? 'Домашние тесты / ' + (group.getString('year') || 'Текущий год') + ' / ' + group.getString('name') : folder;
  if (typeof path !== 'string' || path.length > 500) throw new BadRequestError('Некорректная папка');
  const entry = lib.create(app, 'daily_test_library', { owner: auth.id, group: group.id, source_test: test.id, title: test.getString('title'), folder: path,
    source_work: test.getString('source_work'), exam_type: series.getString('exam_type'), edition: existing.length + 1, saved_at: new Date(now).toISOString(), snapshot, source_hash: source });
  require('./daily_tests_media_lib.js').capture(app, entry, true);
  test.set('library_work', entry.id); app.save(test);
  lib.audit(app, auth, entry, 'Состав ЕДТ сохранён в мои работы');
  return entry;
}
function manage(app, auth, body, now) {
  if (body.action === 'series_library') {
    const series = lib.seriesAccess(app, auth, body.id);
    if (typeof body.enabled !== 'boolean') throw new BadRequestError('Укажите состояние автосохранения');
    series.set('save_to_library', body.enabled); app.save(series);
    lib.audit(app, auth, series, 'Автосохранение ЕДТ в мои работы: ' + body.enabled); return { ok: true };
  }
  if (body.action === 'save_library') {
    const test = lib.testAccess(app, auth, body.id);
    return { work: view(save(app, auth, test, body.folder, now)) };
  }
  const entry = access(app, auth, body.library);
  if (body.action === 'update_library') {
    if (typeof body.folder !== 'string' || body.folder.length > 500) throw new BadRequestError('Некорректная папка');
    entry.set('folder', body.folder.trim()); app.save(entry); lib.audit(app, auth, entry, 'Изменена папка сохранённого ЕДТ'); return { work: view(entry) };
  }
  if (body.action !== 'copy_library') throw new BadRequestError('Неизвестное действие каталога');
  const series = lib.seriesAccess(app, auth, body.series);
  if (series.getString('state') !== 'active' || series.getString('exam_type') !== entry.getString('exam_type')) throw new BadRequestError('Выберите действующую серию того же уровня');
  if (!/^[a-z0-9]{15}$/.test(body.id || '')) throw new BadRequestError('Обновите форму выдачи');
  const opens = lib.date(body.opens_at), due = lib.date(body.deadline);
  if (Date.parse(due) <= Date.parse(opens)) throw new BadRequestError('Срок должен быть позже открытия');
  const found = lib.rows(app, 'daily_tests', 'id = {:id}', { id: body.id })[0];
  if (found) {
    if (found.getString('library_work') !== entry.id || found.getString('series') !== series.id || Date.parse(found.getString('opens_at')) !== Date.parse(opens) || Date.parse(found.getString('deadline')) !== Date.parse(due) || found.getString('title') !== lib.title(body.title || entry.getString('title')) || found.getString('usage') !== (body.usage === 'classwork' ? 'classwork' : 'homework') || found.getBool('strict_deadline') !== !!body.strict_deadline) throw new BadRequestError('Операция уже сохранена с другими параметрами');
    return { test: lib.testView(found) };
  }
  const snapshot = lib.json(entry, 'snapshot', {});
  const rows = lib.rows(app, 'daily_tests', 'series = {:s}', { s: series.id });
  const test = lib.create(app, 'daily_tests', { id: body.id, series: series.id, library_work: entry.id, usage: body.usage === 'classwork' ? 'classwork' : 'homework',
    sequence: rows.reduce((n, t) => Math.max(n, t.getInt('sequence')), 0) + 1, title: lib.title(body.title || entry.getString('title')),
    state: 'draft', opens_at: opens, deadline: due, strict_deadline: !!body.strict_deadline, snapshot, recipients: null });
  lib.audit(app, auth, test, 'Подготовлена новая выдача сохранённой работы'); return { test: lib.testView(test) };
}
module.exports = { list, access, view, save, manage };
