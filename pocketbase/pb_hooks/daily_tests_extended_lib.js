const lib = require('./daily_tests_lib.js');
const { gradable } = require('./daily_test_answer_lib.js');
const modelKey = text => String(text || '').normalize('NFKC').toLowerCase().replace(/\d+(?:[.,]\d+)?/g, '#').replace(/\s+/g, ' ').trim();
const fileView = row => ({ id: row.id, key: row.getString('task_key'), name: row.getString('file'), url: '/api/files/' + row.collection().id + '/' + row.id + '/' + encodeURIComponent(row.getString('file')) });
const uploads = (app, assignment) => { const a = lib.record(app, 'daily_test_assignments', assignment); const current = a.getString('current_attempt'); return lib.rows(app, 'daily_test_uploads', 'assignment = {:a}', { a: assignment }).filter(file => current ? file.getString('attempt') === current || (!file.getString('attempt') && a.getInt('attempt_epoch') === 0) : a.getInt('attempt_epoch') === 0).map(fileView); };

function childTest(app, auth, body, purpose, now) {
  const source = lib.record(app, 'daily_test_assignments', body.assignment);
  const parent = lib.testAccess(app, auth, source.getString('test'));
  const series = lib.seriesAccess(app, auth, parent.getString('series'));
  if (series.getString('state') !== 'active' || parent.getString('state') !== 'published') throw new BadRequestError('Нужна действующая серия и опубликованный исходный тест');
  if (source.getString('state') !== 'submitted' || source.getString('grading_state') !== 'graded') throw new BadRequestError('Сначала сдайте и проверьте исходную работу');
  const selected = lib.recipients(app, auth, series, [source.getString('student')], now);
  const opens_at = lib.date(body.opens_at), deadline = lib.date(body.deadline);
  if (Date.parse(deadline) <= Date.parse(opens_at)) throw new BadRequestError('Срок должен быть позже открытия');
  const id = body.id;
  if (typeof id !== 'string' || !/^[a-z0-9]{15}$/.test(id)) throw new BadRequestError('Обновите форму');
  const existing = lib.rows(app, 'daily_tests', 'id = {:id}', { id })[0];
  if (existing) {
    if (existing.getString('origin_assignment') !== source.id || existing.getString('purpose') !== purpose
      || Date.parse(existing.getString('opens_at')) !== Date.parse(opens_at) || Date.parse(existing.getString('deadline')) !== Date.parse(deadline)) throw new BadRequestError('Этот запрос уже сохранён с другими настройками');
    return { test: lib.testView(existing) };
  }
  const original = lib.json(parent, 'snapshot', {});
  const variant = original.variants.find(v => v.number === source.getInt('variant'));
  if (!variant) throw new BadRequestError('Исходный вариант отсутствует');
  let tasks = variant.tasks;
  if (purpose === 'practice') {
    const weak = new Set(lib.json(source, 'results', []).filter(r => r.score < r.max_score).map(r => r.key));
    if (!weak.size) throw new BadRequestError('В этой работе нет заданий с потерей баллов');
    const seen = new Set();
    const history = lib.rows(app, 'daily_tests', 'series.group = {:g} && state != "cancelled"', { g: series.getString('group') });
    for (const test of history) for (const v of lib.json(test, 'snapshot', {}).variants || []) for (const t of v.tasks) seen.add(modelKey(t.statement_md));
    tasks = tasks.filter(t => weak.has(t.key)).map(slot => {
      const candidates = lib.rows(app, 'tasks', 'topic = {:t}', { t: slot.topic }).filter(task => (slot.grading_mode === 'manual' ? task.getString('answer').trim() : gradable(task.getString('answer')))
        && task.getString('statement_md').trim() && !seen.has(modelKey(task.getString('statement_md')))
        && (!slot.subtopics?.length || task.getStringSlice('subtopic').some(id => slot.subtopics.includes(id))));
      if (!candidates.length) throw new BadRequestError('№' + slot.number + ': нет новой задачи по слабой теме. Пополните банк');
      const task = candidates[Math.floor(Math.random() * candidates.length)]; seen.add(modelKey(task.getString('statement_md')));
      return { ...slot, source_task: task.id, statement_md: task.getString('statement_md'), answer: task.getString('answer'),
        solution_md: task.getString('solution_md'), criteria_md: task.getString('criteria_md'), subtopics: task.getStringSlice('subtopic'),
        image: task.getString('image') ? '/api/files/' + task.collection().id + '/' + task.id + '/' + encodeURIComponent(task.getString('image')) : task.getString('image_url'), show_image: task.getBool('has_image') };
    });
  }
  const all = lib.rows(app, 'daily_tests', 'series = {:s}', { s: series.id });
  const test = lib.create(app, 'daily_tests', { id, series: series.id, source_work: parent.getString('source_work'), parent_test: parent.id, origin_assignment: source.id, purpose,
    title: (purpose === 'retake' ? 'Пересдача · ' : 'Повторение · ') + parent.getString('title').slice(0, 160), state: 'draft',
    sequence: all.reduce((max, row) => Math.max(max, row.getInt('sequence')), 0) + 1,
    opens_at, deadline, recipients: selected, snapshot: { ...original, generation: undefined, variants: [{ number: 1, tasks }] } });
  lib.audit(app, auth, test, purpose === 'retake' ? 'Подготовлена отдельная пересдача' : 'Подготовлено персональное повторение по ошибкам');
  return { test: lib.testView(test) };
}

function manage(app, auth, body, now) {
  if (body.action === 'retake' || body.action === 'practice') return childTest(app, auth, body, body.action, now);
  if (body.action === 'series_state') {
    const series = lib.seriesAccess(app, auth, body.id);
    if (!['active', 'archived'].includes(body.state)) throw new BadRequestError('Некорректное состояние серии');
    series.set('state', body.state); app.save(series);
    lib.audit(app, auth, series, body.state === 'archived' ? 'Серия ЕДТ помещена в архив' : 'Серия ЕДТ восстановлена');
    return { ok: true };
  }
  if (body.action === 'grade') {
    const assignment = lib.record(app, 'daily_test_assignments', body.id);
    const test = lib.testAccess(app, auth, assignment.getString('test'));
    if (assignment.getString('state') !== 'submitted') throw new BadRequestError('Работа ещё не сдана');
    if (body.revision !== assignment.getInt('revision')) throw new ApiError(409, 'Проверка уже изменена. Обновите работу');
    const tasks = lib.json(test, 'snapshot', {}).variants.find(v => v.number === assignment.getInt('variant'))?.tasks || [];
    const manual = tasks.filter(t => t.grading_mode === 'manual');
    if (!manual.length || !Array.isArray(body.marks) || body.marks.length !== manual.length || body.marks.some(m => !m || typeof m !== 'object')) throw new BadRequestError('Оцените каждое письменное задание');
    const marks = new Map(body.marks.map(m => [m.key, m]));
    if (marks.size !== manual.length || body.marks.some(m => !manual.some(t => t.key === m.key))) throw new BadRequestError('Некорректные номера заданий');
    const history = require('./daily_test_history_lib.js'); history.ensure(app, assignment);
    if (assignment.getString('credit_kind')) throw new BadRequestError('Результат зачтён из другой работы; сначала отзовите зачёт');
    const overrides = lib.json(assignment, 'teacher_overrides', {});
    const responses = lib.json(assignment, 'responses', {});
    if (assignment.getString('entry_mode') === 'score') throw new BadRequestError('Внесён только общий балл. Для детализации используйте исправление ответов и баллов');
    const next = history.marks(body.marks, tasks, overrides);
    for (const task of manual) if (!next[task.key]) throw new BadRequestError('Оцените каждое письменное задание');
    assignment.load({ ...history.evaluate(assignment, tasks, responses, next, assignment.getString('entry_mode') || 'answers'),
      feedback: Object.fromEntries(Object.entries(next).map(([key, value]) => [key, value.comment])), teacher_overrides: next,
      graded_by: auth.id, graded_at: new Date(now).toISOString(), revision: assignment.getInt('revision') + 1 });
    app.save(assignment); history.sync(app, auth, assignment, 'grade', 'Проверены письменные задания'); lib.audit(app, auth, assignment, 'Проверены письменные задания ЕДТ');
    return { assignment: lib.assignmentView(assignment) };
  }
  throw new BadRequestError('Неизвестное действие');
}

function coverage(app, auth, seriesId, options) {
  lib.teacher(auth);
  const series = lib.seriesAccess(app, auth, seriesId);
  const range = require('./daily_tests_analytics_lib.js').dateRange(options.from || '', options.to || '');
  const tests = lib.rows(app, 'daily_tests', 'series = {:s} && state != "cancelled"', { s: series.id })
    .filter(test => Date.parse(test.getString('opens_at')) >= range.start && Date.parse(test.getString('opens_at')) < range.end);
  const map = new Map(lib.rows(app, 'subtopics', 'topic.exam_type = {:e}', { e: series.getString('exam_type') === 'base' ? 'ege_base' : 'ege_profile' })
    .filter(row => !lib.record(app, 'topics', row.getString('topic')).getBool('archived'))
    .map(row => [row.id, { id: row.id, title: row.getString('name'), topic: row.getString('topic'), tasks: 0, tests: new Set(), recipients: new Set() }]));
  let untagged = 0;
  for (const test of tests) {
    const assigned = lib.rows(app, 'daily_test_assignments', 'test = {:t} && exempt = false', { t: test.id });
    const selected = lib.json(test, 'recipients', null) || lib.roster(app, lib.groupAccess(app, auth, series.getString('group')), Date.now()).map(s => s.id);
    for (const variant of lib.json(test, 'snapshot', {}).variants || []) for (const task of variant.tasks) {
      if (!task.subtopics?.length) untagged++;
      for (const id of new Set(task.subtopics || [])) {
        const row = map.get(id) || { id, title: id, topic: task.topic, tasks: 0, tests: new Set(), recipients: new Set() };
        row.tasks++; row.tests.add(test.id);
        for (const student of test.getString('state') === 'draft' ? selected : assigned.filter(a => a.getInt('variant') === variant.number).map(a => a.getString('student'))) row.recipients.add(student);
        map.set(id, row);
      }
    }
  }
  return { items: [...map.values()].map(row => ({ ...row, tests: row.tests.size, recipients: row.recipients.size })), untagged, tests: tests.length };
}

function notifications(app, auth, now = Date.now()) {
  const read = new Set(lib.rows(app, 'daily_test_reads', 'student = {:s}', { s: auth.id }).map(r => r.getString('event_key')));
  const items = [];
  for (const a of lib.rows(app, 'daily_test_assignments', 'student = {:s} && test.state = "published" && exempt = false', { s: auth.id })) {
    const test = lib.record(app, 'daily_tests', a.getString('test'));
    const opens = Date.parse(test.getString('opens_at')), due = Date.parse(a.getString('deadline') || test.getString('deadline'));
    const add = (key, text, at) => items.push({ key, text, at, assignment: a.id, read: read.has(key) });
    if (a.getString('state') === 'submitted') {
      if (a.getString('grading_state') === 'graded') add('grade:' + a.id + ':' + a.getInt('revision'), test.getString('title') + ': результат ' + a.getFloat('score') + '/' + a.getFloat('max_score'), a.getString('graded_at') || a.getString('submitted_at'));
    } else if (!a.getBool('attempt_blocked') && opens <= now && !test.getBool('intake_closed')) {
      add('open:' + a.id, 'Открыт тест «' + test.getString('title') + '»', test.getString('opens_at'));
      if (due > now && due - now <= 86400000) add('due:' + a.id + ':' + due, 'До срока теста «' + test.getString('title') + '» осталось меньше суток', new Date(due - 86400000).toISOString());
      if (due <= now) add('late:' + a.id + ':' + due, 'Срок теста «' + test.getString('title') + '» прошёл', new Date(due).toISOString());
    }
  }
  items.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  return { items, unread: items.filter(item => !item.read).length };
}
function readNotifications(app, auth, keys) {
  if (!Array.isArray(keys) || keys.length > 500) throw new BadRequestError('Некорректный список уведомлений');
  const valid = notifications(app, auth).items;
  for (const key of new Set(keys)) {
    const item = valid.find(item => item.key === key);
    if (!item) throw new BadRequestError('Уведомление не найдено');
    if (!item.read) lib.create(app, 'daily_test_reads', { student: auth.id, event_key: key });
  }
  return { ok: true };
}
module.exports = { manage, coverage, notifications, readNotifications, uploads, fileView, modelKey };
