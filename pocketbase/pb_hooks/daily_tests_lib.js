// ЕДТ: новые назначения и снимки поверх существующего банка работ.
// Все мутации вызываются внутри транзакции. Браузер не пишет баллы/статусы.
// Неделя (6 тестов) сразу нескольким классам — одним пакетом.
const MAX_IDS = 72;
function rows(app, collection, filter = '', params = {}, sort = 'id') {
  const out = [];
  for (let offset = 0; ; offset += 500) {
    const page = app.findRecordsByFilter(collection, filter, sort, 500, offset, params);
    out.push(...page);
    if (page.length < 500) return out;
  }
}
function record(app, collection, id) {
  if (typeof id !== 'string' || !/^[a-z0-9]{15}$/.test(id)) throw new BadRequestError('Некорректный идентификатор');
  try { return app.findRecordById(collection, id); }
  catch (_) { throw new NotFoundError('Запись не найдена'); }
}
function json(row, name, fallback) { return JSON.parse(row.getString(name) || 'null') ?? fallback; }
function title(value) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 200) throw new BadRequestError('Укажите название до 200 символов');
  return value.trim();
}
function date(value) {
  if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) throw new BadRequestError('Укажите дату и время');
  return new Date(value).toISOString();
}
function teacher(auth, edit = false) {
  const role = auth.getString('role');
  if (role === 'superadmin') return;
  if (!['editor', 'viewer'].includes(role) || (edit && role !== 'editor')
    || !auth.getStringSlice('allowed_sections').includes('workspace')) throw new ForbiddenError('Нет доступа к домашним тестам');
}
function groupAccess(app, auth, groupId) {
  const group = record(app, 'teaching_groups', groupId);
  if (auth.getString('role') !== 'superadmin' && group.getString('owner') !== auth.id
    && !group.getStringSlice('co_teachers').includes(auth.id)) throw new ForbiddenError('Нет доступа к этому классу');
  return group;
}
function seriesAccess(app, auth, id) {
  const series = record(app, 'daily_test_series', id);
  groupAccess(app, auth, series.getString('group'));
  return series;
}
function testAccess(app, auth, id) {
  const test = record(app, 'daily_tests', id);
  seriesAccess(app, auth, test.getString('series'));
  return test;
}
function audit(app, auth, row, summary, action = 'update') {
  const item = new Record(app.findCollectionByNameOrId('audit_log'));
  item.load({ teacher_id: auth.id, teacher_name: auth.getString('name') || auth.getString('username') || '?',
    action, collection_name: row.collection().name, record_id: row.id, record_summary: summary.slice(0, 500) });
  app.save(item);
}
function create(app, collection, values) {
  const row = new Record(app.findCollectionByNameOrId(collection));
  row.load(values);
  app.save(row);
  return row;
}
function seriesView(app, row) {
  const group = record(app, 'teaching_groups', row.getString('group'));
  return { id: row.id, title: row.getString('title'), group: group.id, group_name: group.getString('name'),
    year: group.getString('year'), exam_type: row.getString('exam_type'), state: row.getString('state'), schedule: json(row, 'schedule', {}), tools_enabled: row.getBool('results_tools'), tool_flags: require('./daily_test_tools_lib.js').flags(row), tool_settings: require('./daily_test_tools_lib.js').settings(row), save_to_library: row.getBool('save_to_library'), remediation: !row.getBool('remediation_off') };
}
function testView(row) {
  const snapshot = json(row, 'snapshot', {});
  return { id: row.id, pack: row.getString('pack'), content_revision: snapshot.content_revision || 0, series: row.getString('series'), title: row.getString('title'), sequence: row.getInt('sequence'),
    variants_count: snapshot.variants?.length || 0, requested_variants: snapshot.editor?.requested_variants || 1,
    content_origin: snapshot.editor ? 'editor' : snapshot.generation ? 'bank' : 'work', source_title: snapshot.source_title || '',
    source_work: row.getString('source_work'), library_work: row.getString('library_work'), usage: row.getString('usage') || 'homework', state: row.getString('state'), opens_at: row.getString('opens_at'),
    deadline: row.getString('deadline'), strict_deadline: row.getBool('strict_deadline'), intake_closed: row.getBool('intake_closed'),
    purpose: row.getString('purpose') || 'regular', parent_test: row.getString('parent_test'), origin_assignment: row.getString('origin_assignment'), published_at: row.getString('published_at'), recipients: json(row, 'recipients', null) };
}
function assignmentView(row) {
  return { id: row.id, test: row.getString('test'), student: row.getString('student'), student_name: row.getString('student_name'),
    variant: row.getInt('variant'), state: row.getString('state'), grading_state: row.getString('grading_state'),
    exempt: row.getBool('exempt'), reason: row.getString('reason'), deadline: row.getString('deadline'),
    started_at: row.getString('started_at'), submitted_at: row.getString('submitted_at'), score: row.getFloat('score'),
    feedback: json(row, 'feedback', {}), graded_at: row.getString('graded_at'), epoch: row.getInt('attempt_epoch'), attempt: row.getString('current_attempt'), attempt_blocked: row.getBool('attempt_blocked'), entry_mode: row.getString('entry_mode') || 'answers', result_source: row.getString('result_source') || 'student', performed_at: row.getString('performed_at'), time_precision: row.getString('time_precision'), timeliness: row.getString('timeliness'), credit_kind: row.getString('credit_kind'), credit_id: row.getString('credit_id'), needs_review: row.getBool('needs_review'), max_score: row.getFloat('max_score'), revision: row.getInt('revision'), remediation: json(row, 'remediation', null) };
}
function teacherData(app, auth, seriesId) {
  teacher(auth);
  const all = rows(app, 'daily_test_series', auth.getString('role') === 'superadmin' ? ''
    : '(group.owner = {:t} || group.co_teachers.id ?= {:t})', { t: auth.id });
  const response = { series: all.map(row => seriesView(app, row)), tests: [], assignments: [], students: [], server_now: new Date().toISOString() };
  if (!seriesId) return response;
  const series = seriesAccess(app, auth, seriesId);
  response.students = roster(app, groupAccess(app, auth, series.getString('group')), Date.now())
    .map(student => ({ id: student.id, name: student.getString('name') || student.id })).sort((a, b) => a.name.localeCompare(b.name, 'ru'));
  response.tests = rows(app, 'daily_tests', 'series = {:s}', { s: seriesId }, 'sequence').map(testView);
  response.assignments = rows(app, 'daily_test_assignments', 'test.series = {:s}', { s: seriesId }).map(assignmentView);
  response.tests.forEach(test => { test.can_delete = auth.getString('role') !== 'viewer'; });
  return response;
}
function teacherPreview(app, auth, id) {
  teacher(auth);
  const test = testAccess(app, auth, id);
  return { test: testView(test), snapshot: json(test, 'snapshot', {}), file_token: auth.newFileToken() };
}
function teacherReview(app, auth, id) {
  teacher(auth);
  const assignment = record(app, 'daily_test_assignments', id);
  const test = testAccess(app, auth, assignment.getString('test'));
  const snapshot = json(test, 'snapshot', {});
  const incoming = rows(app, 'daily_test_assignments', 'credit_kind = "daily" && credit_id = {:id}', { id: assignment.id });
  const incomingTests = require('./work_results_lib.js').chunks(app, 'daily_tests', 'id', incoming.map(a => a.getString('test')));
  const credits = require('./work_results_lib.js').dailyRows(app, auth, incomingTests).filter(a => a.credit_kind === 'daily' && a.credit_id === assignment.id);
  return { credits, file_token: auth.newFileToken(), files: require('./daily_tests_extended_lib.js').uploads(app, assignment.id), related: rows(app, 'daily_tests', 'origin_assignment = {:a}', { a: assignment.id }).map(testView), test: testView(test), assignment: { ...assignmentView(assignment), responses: require('./daily_test_credit_lib.js').responses(app, assignment), results: json(assignment, 'results', []) },
    tasks: snapshot.variants.find(v => v.number === assignment.getInt('variant'))?.tasks || [], tools_enabled: record(app, 'daily_test_series', test.getString('series')).getBool('results_tools'), tool_flags: require('./daily_test_tools_lib.js').flags(record(app, 'daily_test_series', test.getString('series'))), teacher_overrides: json(assignment, 'teacher_overrides', {}), ...require('./daily_test_history_lib.js').history(app, assignment) };
}

// Серверный эквивалент api.getStudentsByGroup: withPointerMembers и
// selectRosterMemberships(scope=auto). Не ограничивать членства status=active:
// это теряет состав переведённых групп. Совпадение проверяется тестами.
function roster(app, group, now) {
  const memberships = rows(app, 'group_memberships', 'group = {:g}', { g: group.id });
  const known = new Set(memberships.map(row => row.getString('student')));
  const members = memberships.map(row => ({ student: row.getString('student'), status: row.getString('status') || 'active', year: row.getString('year') }));
  for (const student of rows(app, 'students', 'teaching_group = {:g}', { g: group.id })) {
    if (!known.has(student.id)) members.push({ student: student.id, status: student.getString('status') || 'active', year: '' });
  }
  const msk = new Date(now + 3 * 3600000);
  // academicYear.js: новый учебный год начинается 1 августа.
  const start = msk.getUTCFullYear() - (msk.getUTCMonth() < 7 ? 1 : 0);
  const year = start + '/' + (start + 1);
  const active = members.filter(m => m.status === 'active');
  const selected = active.length ? members.filter(m => m.status === 'active' || (m.year && m.year !== year)) : members;
  return [...new Set(selected.map(m => m.student))].map(id => record(app, 'students', id))
    .filter(student => !student.getBool('external') && (!student.getString('status') || student.getString('status') === 'active'));
}

function recipients(app, auth, series, value, now) {
  if (value === undefined || value === null) return null;
  if (!Array.isArray(value) || !value.length || value.some(id => typeof id !== 'string' || !/^[a-z0-9]{15}$/.test(id))) {
    throw new BadRequestError('Выберите хотя бы одного получателя');
  }
  const allowed = new Set(roster(app, groupAccess(app, auth, series.getString('group')), now).map(student => student.id));
  if (value.some(id => !allowed.has(id))) throw new BadRequestError('Один из получателей больше не входит в доступный состав класса. Обновите список');
  return [...new Set(value)].sort();
}

function assignStudents(app, test, students, deadline = '') {
  const snapshot = json(test, 'snapshot', null);
  if (!snapshot?.variants?.length) throw new BadRequestError('В тесте нет вариантов');
  const existing = new Set(rows(app, 'daily_test_assignments', 'test = {:t}', { t: test.id }).map(a => a.getString('student')));
  students.forEach((student, index) => {
    if (existing.has(student.id)) return;
    const variant = snapshot.variants[(index + test.getInt('sequence') - 1) % snapshot.variants.length];
    create(app, 'daily_test_assignments', { test: test.id, student: student.id, student_name: student.getString('name') || student.id,
      variant: variant.number, state: 'assigned', grading_state: 'pending', revision: 0, deadline,
      max_score: variant.tasks.reduce((sum, task) => sum + task.max_score, 0) });
  });
}

function buildSnapshot(app, auth, workId, examType) {
  const work = record(app, 'works', workId);
  if (auth.getString('role') !== 'superadmin' && work.getString('owner') && work.getString('owner') !== auth.id) {
    throw new ForbiddenError('Выберите свою работу');
  }
  if (!['base', 'profile'].includes(examType)) throw new BadRequestError('Некорректный экзамен');
  const count = examType === 'base' ? 21 : 20;
  const variants = rows(app, 'variants', 'work = {:w}', { w: work.id }, 'number');
  if (!variants.length || variants.length > 30) throw new BadRequestError('В работе должно быть от 1 до 30 вариантов');
  const variantNumbers = variants.map(variant => variant.getInt('number'));
  if (variantNumbers.some(number => number < 1) || new Set(variantNumbers).size !== variantNumbers.length) {
    throw new BadRequestError('У вариантов работы должны быть разные положительные номера');
  }
  const taskCache = {}, topicCache = {};
  const prepared = variants.map(variant => {
    const ids = variant.getStringSlice('tasks');
    const order = json(variant, 'order', []);
    const positions = {};
    order.forEach((entry, index) => {
      const id = typeof entry === 'string' ? entry : entry.taskId;
      if (id && positions[id] === undefined) positions[id] = typeof entry === 'string' ? index : Number(entry.position);
    });
    ids.sort((a, b) => (positions[a] ?? Infinity) - (positions[b] ?? Infinity));
    if (ids.length !== count || new Set(ids).size !== ids.length) throw new BadRequestError('Нужен полный вариант: ' + count + ' заданий без дублей');
    const numbers = new Set();
    const tasks = ids.map((id, index) => {
      const task = taskCache[id] || (taskCache[id] = record(app, 'tasks', id));
      const topicId = task.getString('topic');
      const topic = topicCache[topicId] || (topicCache[topicId] = record(app, 'topics', topicId));
      const number = topic.getInt('ege_number');
      if (topic.getString('exam_type') !== (examType === 'base' ? 'ege_base' : 'ege_profile') || number < 1 || number > count || numbers.has(number)) {
        throw new BadRequestError('В варианте должны быть все номера экзамена с 1 по ' + count);
      }
      numbers.add(number);
      const answer = task.getString('answer').trim();
      const statement = task.getString('statement_md').trim();
      const manual = examType === 'profile' && number >= 14;
      if ((!answer && !manual) || !statement) throw new BadRequestError('У всех заданий должны быть условие и ответ');
      if (!manual && !require('./daily_test_answer_lib.js').gradable(answer)) throw new BadRequestError('№' + number + ' (' + task.getString('code') + '): ответ «' + answer.slice(0, 40) + '» нельзя проверить. Исправьте его в банке');
      const image = task.getString('image');
      return { key: String(index + 1), source_task: id, number, topic: topicId, subtopics: task.getStringSlice('subtopic'),
        statement_md: statement, answer, solution_md: task.getString('solution_md'), criteria_md: task.getString('criteria_md'),
        response_type: manual ? 'written' : 'short', grading_mode: manual ? 'manual' : 'auto',
        max_score: manual ? ({ 14: 2, 15: 3, 16: 2, 17: 2, 18: 3, 19: 4, 20: 4 }[number]) : 1,
        image: image ? '/api/files/' + task.collection().id + '/' + task.id + '/' + encodeURIComponent(image) : task.getString('image_url'),
        show_image: task.getBool('has_image') && order.find(entry => entry?.taskId === id)?.showFigure !== false };
    }).sort((a, b) => a.number - b.number).map((task, index) => ({ ...task, key: String(index + 1) }));
    return { number: variant.getInt('number'), tasks };
  });
  return { version: 1, exam_type: examType, source_title: work.getString('title'), variants: prepared };
}

function journalData(app, auth, groupId) {
  teacher(auth);
  groupAccess(app, auth, groupId);
  return {
    tests: rows(app, 'daily_tests', 'series.group = {:g} && state != "draft"', { g: groupId }, 'sequence').map(testView),
    assignments: rows(app, 'daily_test_assignments', 'test.series.group = {:g}', { g: groupId }).map(assignmentView),
  };
}

function analyticsData(app, auth, options, now = Date.now()) {
  teacher(auth);
  const series = seriesAccess(app, auth, options.series);
  const tests = rows(app, 'daily_tests', 'series = {:s}', { s: series.id }).map(testView);
  const assignments = rows(app, 'daily_test_assignments', 'test.series = {:s}', { s: series.id })
    .map(row => ({ ...assignmentView(row), results: json(row, 'results', []) }));
  if (options.student && !assignments.some(row => row.student === options.student)) throw new NotFoundError('Ученик не найден в назначениях серии');
  const labels = { questions: {}, subtopics: {} }, loaded = new Set();
  for (const row of assignments) for (const result of Array.isArray(row.results) ? row.results : []) {
    if (result?.topic && !loaded.has('topic:' + result.topic)) {
      loaded.add('topic:' + result.topic);
      try { labels.questions[result.number] = app.findRecordById('topics', result.topic).getString('title'); } catch (_) { /* Снимок остаётся пригоден после удаления темы. */ }
    }
    for (const id of Array.isArray(result?.subtopics) ? result.subtopics : []) {
      if (loaded.has('subtopic:' + id)) continue;
      loaded.add('subtopic:' + id);
      try { labels.subtopics[id] = app.findRecordById('subtopics', id).getString('name'); } catch (_) { /* Неизвестная подпись не обнуляет результат. */ }
    }
  }
  let result;
  try { result = require(`${__hooks}/daily_tests_analytics_lib.js`).analyze(tests.filter(test => test.purpose === 'regular'), assignments, { ...options, labels, now }); }
  catch (error) { if (error.name === 'RangeError') throw new BadRequestError(error.message); throw error; }
  const range = require('./daily_tests_analytics_lib.js').dateRange(options.from || '', options.to || '');
  const followups = tests.filter(test => test.purpose !== 'regular' && Date.parse(test.opens_at) >= range.start && Date.parse(test.opens_at) < range.end).map(test => ({ test: test.id, title: test.title, purpose: test.purpose, parent_test: test.parent_test, assignments: assignments.filter(a => a.test === test.id && (!options.student || a.student === options.student)) }));
  return { ...result, followups, series: { id: series.id, title: series.getString('title'), exam_type: series.getString('exam_type') }, server_now: new Date(now).toISOString() };
}

function manage(app, auth, body, now = Date.now()) {
  teacher(auth, true);
  const action = body.action;
  if (['save_library', 'copy_library', 'update_library', 'series_library'].includes(action)) return require('./daily_test_library_lib.js').manage(app, auth, body, now);
  if (action === 'work_preview' || action === 'save_work') return require('./daily_test_work_lib.js').manage(app, auth, body, now);
  if (action === 'series_remediation') return require('./daily_test_remediation_lib.js').setSeries(app, auth, body);
  if (action === 'series_tool_settings') return require('./daily_test_tools_lib.js').manage(app, auth, body);
  if (action === 'history_apply') return require('./daily_test_backfill_lib.js').apply(app, auth, body);
  if (action === 'series_tools') { const series = seriesAccess(app, auth, body.id); if (typeof body.enabled !== 'boolean') throw new BadRequestError('Укажите состояние инструментов'); series.set('results_tools', body.enabled); app.save(series); audit(app, auth, series, 'Инструменты результатов ЕДТ: ' + body.enabled); return { series: seriesView(app, series) }; }
  if (['credit_attempt', 'confirm_credit', 'withdraw_credit'].includes(action)) return require('./daily_test_credit_lib.js').manage(app, auth, body, now);
  if (['edit_answers', 'record_attempt', 'void_attempt', 'restore_attempt', 'reopen_attempt'].includes(action)) return require('./daily_test_history_lib.js').manage(app, auth, body, now);
  if (action === 'prepare_editor') return require('./daily_tests_editor_lib.js').prepare(app, auth, body, now);
  if (action === 'save_draft_content') return require('./daily_tests_editor_lib.js').save(app, auth, body, now);
  if (['retake', 'practice', 'grade', 'series_state'].includes(action)) return require('./daily_tests_extended_lib.js').manage(app, auth, body, now);
  if (action === 'capture_assets') { const test = testAccess(app, auth, body.id); require('./daily_tests_media_lib.js').capture(app, test); audit(app, auth, test, 'Архивированы картинки ЕДТ'); return { test: testView(test) }; }
  if (require('./daily_tests_pack_lib.js').ACTIONS[action]) return require('./daily_tests_pack_lib.js').manage(app, auth, body, now);
  if (action === 'generate_week') return require(`${__hooks}/daily_tests_generation_lib.js`).generateWeek(app, auth, body, now);
  if (action === 'replace_task') return require(`${__hooks}/daily_tests_replace_lib.js`).replaceTask(app, auth, body, now);
  if (action === 'create_series') {
    const group = groupAccess(app, auth, body.group);
    if (group.getString('kind') === 'course' || group.getBool('archived')) throw new BadRequestError('Выберите действующий школьный класс');
    const type = body.exam_type || 'base';
    if (!['base', 'profile'].includes(type)) throw new BadRequestError('Некорректный уровень экзамена');
    const item = create(app, 'daily_test_series', { owner: auth.id, group: group.id, title: title(body.title), exam_type: type,
      state: 'active', schedule: { weekdays: [1, 3, 5], opens_time: '08:00', deadline_time: '22:00', deadline_days: 1, timezone: 'Europe/Moscow' } });
    audit(app, auth, item, 'Создана серия ЕДТ: ' + item.getString('title'));
    return { series: seriesView(app, item) };
  }
  if (action === 'prepare') {
    const series = seriesAccess(app, auth, body.series);
    if (series.getString('state') !== 'active') throw new BadRequestError('Серия находится в архиве');
    if (!Array.isArray(body.items) || !body.items.length || body.items.length > 12) throw new BadRequestError('Подготовьте от 1 до 12 тестов');
    const existing = rows(app, 'daily_tests', 'series = {:s}', { s: series.id });
    let sequence = existing.reduce((max, row) => Math.max(max, row.getInt('sequence')), 0);
    const tests = body.items.map(item => {
      const opens = date(item.opens_at), deadline = date(item.deadline);
      if (Date.parse(deadline) <= Date.parse(opens)) throw new BadRequestError('Срок сдачи должен быть позже открытия');
      const id = item.id;
      const selected = recipients(app, auth, series, item.recipients, now);
      if (typeof id !== 'string' || !/^[a-z0-9]{15}$/.test(id)) throw new BadRequestError('Обновите форму подготовки тестов');
      const found = existing.find(row => row.id === id);
      if (found) {
        if (found.getString('source_work') !== item.work || Date.parse(found.getString('opens_at')) !== Date.parse(opens)
          || Date.parse(found.getString('deadline')) !== Date.parse(deadline) || found.getString('title') !== title(item.title)
          || found.getBool('strict_deadline') !== !!item.strict_deadline
          || JSON.stringify(json(found, 'recipients', null)) !== JSON.stringify(selected)) throw new BadRequestError('Этот пакет уже сохранён с другими настройками');
        return testView(found);
      }
      const snapshot = buildSnapshot(app, auth, item.work, series.getString('exam_type'));
      const test = create(app, 'daily_tests', { id, series: series.id, source_work: item.work, title: title(item.title),
        sequence: ++sequence, state: 'draft', opens_at: opens, deadline, strict_deadline: !!item.strict_deadline, recipients: selected, snapshot });
      audit(app, auth, test, 'Подготовлен черновик ЕДТ: ' + test.getString('title'));
      return testView(test);
    });
    return { tests };
  }
  if (action === 'publish') {
    if (!Array.isArray(body.ids) || !body.ids.length || body.ids.length > MAX_IDS) throw new BadRequestError('Выберите тесты для публикации');
    const packs = {};
    const published = [...new Set(body.ids)].map(id => {
      const test = testAccess(app, auth, id);
      if (test.getString('state') === 'published') return testView(test);
      if (test.getString('state') !== 'draft') throw new BadRequestError('Отменённый тест нельзя опубликовать');
      const series = seriesAccess(app, auth, test.getString('series'));
      const group = groupAccess(app, auth, series.getString('group'));
      if (series.getString('state') !== 'active' || group.getBool('archived')) throw new BadRequestError('Домашние тесты или сам класс находятся в архиве');
      // Просроченный черновик сразу стал бы долгом всего класса.
      if (Date.parse(test.getString('deadline')) <= now) throw new BadRequestError('«' + test.getString('title') + '»: срок сдачи уже прошёл. Выберите новую дату');
      const selected = recipients(app, auth, series, json(test, 'recipients', null), now);
      const students = roster(app, group, now).filter(student => selected === null || selected.includes(student.id)).sort((a, b) => a.id.localeCompare(b.id));
      if (!students.length) throw new BadRequestError('В классе «' + group.getString('name') + '» нет учеников с аккаунтами');
      // Сдвиг по номеру теста распределяет варианты независимо от порядка старта.
      const { undo, ...snapshot } = json(test, 'snapshot', {});
      if (!snapshot.variants?.length) throw new BadRequestError('Сначала соберите и сохраните вариант каждого теста');
      // У классов набора состав один: рисунки и копию в «Мои работы» готовим раз.
      const source = JSON.stringify(snapshot.variants), pack = test.getString('pack');
      const ready = pack && packs[pack]?.source === source ? packs[pack] : null;
      test.set('snapshot', ready ? { ...snapshot, variants: ready.variants } : snapshot);
      require('./daily_tests_media_lib.js').capture(app, test);
      if (ready?.library_work) test.set('library_work', ready.library_work);
      else if (series.getBool('save_to_library')) require('./daily_test_library_lib.js').save(app, auth, test, undefined, now, true);
      if (pack) packs[pack] = { source, variants: json(test, 'snapshot', {}).variants, library_work: test.getString('library_work') };
      assignStudents(app, test, students);
      test.set('state', 'published');
      test.set('published_at', new Date(now).toISOString());
      app.save(test);
      audit(app, auth, test, 'Опубликован ЕДТ: ' + students.length + ' учеников');
      return testView(test);
    });
    return { tests: published };
  }
  if (action === 'edit_draft') {
    const test = testAccess(app, auth, body.id);
    if (test.getString('state') !== 'draft') throw new BadRequestError('Изменять состав можно только у черновика');
    const series = seriesAccess(app, auth, test.getString('series'));
    const selected = recipients(app, auth, series, body.recipients === undefined ? json(test, 'recipients', null) : body.recipients, now);
    const opens = date(body.opens_at), deadline = date(body.deadline);
    if (Date.parse(deadline) <= Date.parse(opens)) throw new BadRequestError('Срок сдачи должен быть позже открытия');
    const previous = json(test, 'snapshot', {});
    const snapshot = Array.isArray(previous.variants) && (body.work || '') === test.getString('source_work')
      ? previous : { ...buildSnapshot(app, auth, body.work, series.getString('exam_type')), content_revision: (previous.content_revision || 0) + 1 };
    if (JSON.stringify(snapshot) !== JSON.stringify(previous)) test.set('library_work', '');
    test.load({ title: title(body.title), source_work: body.work, opens_at: opens, deadline, strict_deadline: !!body.strict_deadline, recipients: selected, snapshot });
    app.save(test);
    audit(app, auth, test, 'Изменён черновик ЕДТ');
    return { test: testView(test) };
  }
  if (action === 'add_participants') {
    const test = testAccess(app, auth, body.id);
    const series = seriesAccess(app, auth, test.getString('series'));
    const group = groupAccess(app, auth, series.getString('group'));
    if (test.getString('state') !== 'published' || series.getString('state') !== 'active' || group.getBool('archived')) {
      throw new BadRequestError('Добавлять получателей можно только в опубликованный тест действующей серии');
    }
    if (!Array.isArray(body.students) || !body.students.length) throw new BadRequestError('Выберите учеников');
    const selected = recipients(app, auth, series, body.students, now);
    const deadline = body.deadline ? date(body.deadline) : '';
    if (deadline && Date.parse(deadline) <= Date.parse(test.getString('opens_at'))) throw new BadRequestError('Срок должен быть позже открытия теста');
    assignStudents(app, test, roster(app, group, now).filter(student => selected.includes(student.id)).sort((a, b) => a.id.localeCompare(b.id)), deadline);
    audit(app, auth, test, 'Добавлены получатели ЕДТ: ' + selected.join(', '));
    return { test: testView(test) };
  }
  if (action === 'delete') return require('./daily_tests_delete_lib.js').remove(app, auth, body);
  if (action === 'participant') {
    const assignment = record(app, 'daily_test_assignments', body.id);
    const test = testAccess(app, auth, assignment.getString('test'));
    if (body.deadline !== undefined) {
      const value = body.deadline ? date(body.deadline) : '';
      if (value && Date.parse(value) <= Date.parse(test.getString('opens_at'))) throw new BadRequestError('Срок должен быть позже открытия теста');
      assignment.set('deadline', value);
    }
    if (body.exempt !== undefined) {
      if (typeof body.exempt !== 'boolean') throw new BadRequestError('Некорректное освобождение');
      assignment.set('exempt', body.exempt);
    }
    assignment.set('reason', title(body.reason));
    app.save(assignment);
    audit(app, auth, assignment, 'Изменено назначение ЕДТ: ' + body.reason);
    return { assignment: assignmentView(assignment) };
  }
  if (action === 'cancel' || action === 'intake') {
    const test = testAccess(app, auth, body.id);
    if (action === 'cancel') test.set('state', 'cancelled');
    else {
      if (test.getString('state') !== 'published' || typeof body.closed !== 'boolean') throw new BadRequestError('Некорректное изменение приёма');
      test.set('intake_closed', body.closed);
    }
    app.save(test);
    audit(app, auth, test, action === 'cancel' ? 'Отменён ЕДТ' : (body.closed ? 'Приём ЕДТ закрыт' : 'Приём ЕДТ открыт'));
    return { test: testView(test) };
  }
  throw new BadRequestError('Неизвестное действие');
}

function ownedAssignment(app, auth, id) {
  const assignment = record(app, 'daily_test_assignments', id);
  if (assignment.getString('student') !== auth.id) throw new NotFoundError('Назначение не найдено');
  return assignment;
}
function availability(test, assignment, now) {
  if (test.getString('state') !== 'published') return 'cancelled';
  if (assignment.getBool('exempt')) return 'exempt';
  if (now < Date.parse(test.getString('opens_at'))) return 'scheduled';
  const deadline = assignment.getString('deadline') || test.getString('deadline');
  if (test.getBool('intake_closed') || (test.getBool('strict_deadline') && now >= Date.parse(deadline))) return 'closed';
  return 'open';
}
function studentItem(app, assignment, now, detail) {
  const test = record(app, 'daily_tests', assignment.getString('test'));
  const series = record(app, 'daily_test_series', test.getString('series'));
  const item = { ...assignmentView(assignment), title: test.getString('title'), sequence: test.getInt('sequence'),
    series: series.id, series_title: series.getString('title'), exam_type: series.getString('exam_type'),
    opens_at: test.getString('opens_at'), deadline: assignment.getString('deadline') || test.getString('deadline'),
    purpose: test.getString('purpose') || 'regular', parent_test: test.getString('parent_test'),
    strict_deadline: test.getBool('strict_deadline'), epoch: assignment.getInt('attempt_epoch'), attempt: assignment.getString('current_attempt'), attempt_blocked: assignment.getBool('attempt_blocked'), entry_mode: assignment.getString('entry_mode') || 'answers', result_source: assignment.getString('result_source') || 'student', time_precision: assignment.getString('time_precision'), performed_at: assignment.getString('performed_at'), timeliness: assignment.getString('timeliness'), needs_review: assignment.getBool('needs_review'), availability: availability(test, assignment, now) };
  delete item.student;
  delete item.student_name;
  item.remediation = item.state === 'submitted' ? require('./daily_test_remediation_lib.js').studentView(app, test, series, assignment, now) : null;
  const ownHistory = item.availability === 'cancelled' && item.state !== 'assigned';
  if (detail && (ownHistory || !['scheduled', 'cancelled', 'exempt'].includes(item.availability))) {
    const snapshot = json(test, 'snapshot', {});
    const variant = snapshot.variants?.find(v => v.number === item.variant);
    if (!variant) throw new BadRequestError('Вариант недоступен');
    item.file_token = assignment.getString('student') === '' ? '' : record(app, 'students', assignment.getString('student')).newFileToken();
    item.files = require('./daily_tests_extended_lib.js').uploads(app, assignment.id);
    item.tasks = variant.tasks.map(task => ({ key: task.key, number: task.number, statement_md: task.statement_md,
      image: task.image, show_image: task.show_image, max_score: task.max_score, response_type: task.response_type }));
    item.responses = require('./daily_test_credit_lib.js').responses(app, assignment);
    if (item.state === 'submitted') item.results = json(assignment, 'results', []).map(result => ({ key: result.key, score: result.score, max_score: result.max_score }));
  }
  return item;
}
function studentData(app, auth, assignmentId, now = Date.now()) {
  if (assignmentId) return { item: studentItem(app, ownedAssignment(app, auth, assignmentId), now, true), server_now: new Date(now).toISOString() };
  return { items: rows(app, 'daily_test_assignments', 'student = {:s}', { s: auth.id })
    .map(assignment => studentItem(app, assignment, now, false)), server_now: new Date(now).toISOString() };
}
function studentSummary(app, auth, now = Date.now()) {
  const found = app.findRecordsByFilter('daily_test_assignments', 'student = {:s} && test.state = "published"', '', 1, 0, { s: auth.id });
  // Карточки «Сделать» на главной: открытые и просроченные несданные тесты.
  const opened = new Date(now).toISOString().replace('T', ' ');
  const due = rows(app, 'daily_test_assignments', 'student = {:s} && state != "submitted" && exempt = false && test.state = "published" && test.opens_at <= {:n}', { s: auth.id, n: opened })
    .map(a => {
      const test = record(app, 'daily_tests', a.getString('test'));
      if (a.getBool('attempt_blocked') || availability(test, a, now) !== 'open') return null;
      const series = record(app, 'daily_test_series', test.getString('series'));
      return { id: a.id, title: test.getString('title'), series_title: series.getString('title'), sequence: test.getInt('sequence'),
        state: a.getString('state'), opens_at: test.getString('opens_at'), deadline: a.getString('deadline') || test.getString('deadline'),
        purpose: test.getString('purpose') || 'regular' };
    }).filter(Boolean);
  return { has_tests: found.length > 0, unread: require('./daily_tests_extended_lib.js').notifications(app, auth).unread,
    due, remediation: require('./daily_test_remediation_lib.js').offers(app, auth, now) };
}

function attempt(app, auth, body, now = Date.now()) {
  if (body?.action === 'remediate') return require('./daily_test_remediation_lib.js').submit(app, auth, body, now);
  const assignment = ownedAssignment(app, auth, body.id);
  const test = record(app, 'daily_tests', assignment.getString('test'));
  const history = require('./daily_test_history_lib.js');
  history.client(assignment, body);
  history.ensure(app, assignment);
  if (!['start', 'save', 'submit'].includes(body.action)) throw new BadRequestError('Неизвестное действие');
  // Повтор доставки «сдать» после потери HTTP-ответа возвращает ту же сдачу.
  if (assignment.getString('state') === 'submitted') {
    if (body.action !== 'submit') throw new BadRequestError('Работа уже сдана');
    return { item: studentItem(app, assignment, now, true), server_now: new Date(now).toISOString() };
  }
  if (availability(test, assignment, now) !== 'open') throw new ForbiddenError('Сейчас нельзя сдавать этот тест');
  if (body.action === 'start') {
    if (assignment.getString('state') === 'assigned') {
      assignment.set('state', 'started');
      assignment.set('started_at', new Date(now).toISOString());
      assignment.set('revision', assignment.getInt('revision') + 1);
      app.save(assignment); history.sync(app, auth, assignment, 'start');
    }
    return { item: studentItem(app, assignment, now, true), server_now: new Date(now).toISOString() };
  }
  if (assignment.getString('state') !== 'started') throw new BadRequestError('Сначала начните тест');
  if (!Number.isInteger(body.revision) || body.revision !== assignment.getInt('revision')) {
    throw new ApiError(409, 'Ответы изменились на другом устройстве. Обновите тест перед сохранением.');
  }
  const snapshot = json(test, 'snapshot', {});
  const variant = snapshot.variants.find(v => v.number === assignment.getInt('variant'));
  if (!body.responses || typeof body.responses !== 'object' || Array.isArray(body.responses)) throw new BadRequestError('Некорректные ответы');
  const keys = new Set(variant.tasks.map(task => task.key));
  const responses = {};
  for (const [key, value] of Object.entries(body.responses)) {
    if (!keys.has(key) || typeof value !== 'string' || value.length > (variant.tasks.find(t => t.key === key)?.grading_mode === 'manual' ? 20000 : 500)) throw new BadRequestError('Некорректный ответ задания');
    responses[key] = value;
  }
  assignment.set('responses', responses);
  assignment.set('revision', assignment.getInt('revision') + 1);
  if (body.action === 'submit') {
    const { check } = require(`${__hooks}/daily_test_answer_lib.js`);
    const results = variant.tasks.map(task => ({ key: task.key, number: task.number, topic: task.topic, subtopics: task.subtopics,
      score: task.grading_mode === 'manual' ? null : check(responses[task.key], task) ? task.max_score : 0, max_score: task.max_score }));
    assignment.set('results', results);
    assignment.set('score', results.reduce((sum, result) => sum + result.score, 0));
    assignment.set('state', 'submitted');
    assignment.set('grading_state', variant.tasks.some(t => t.grading_mode === 'manual') ? 'awaiting_review' : 'graded');
    assignment.set('submitted_at', new Date(now).toISOString());
  }
  app.save(assignment); history.sync(app, auth, assignment, body.action);
  return { item: studentItem(app, assignment, now, true), server_now: new Date(now).toISOString() };
}

module.exports = { MAX_IDS, teacherData, teacherPreview, teacherReview, manage, studentData, attempt, roster, availability, buildSnapshot,
  teacher, groupAccess, testAccess, assignmentView, ownedAssignment, journalData, analyticsData, studentSummary, rows, record, json, title, date, seriesAccess, create, audit, testView, recipients, studentItem, seriesView };
