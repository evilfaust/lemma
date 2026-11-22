const lib = require('./daily_tests_lib.js');
const history = require('./daily_test_history_lib.js');
function ordinarySignature(a) {
  return $security.sha256(JSON.stringify([a.id, a.getString('student'), a.getString('status'), a.getFloat('score'), a.getFloat('total'), a.getString('submitted_at'), a.getString('variant'), a.getString('mc_variant'), a.getString('drill_answers'), a.getString('blank_photo')]));
}
function ordinaryProof(a, answers) {
  return $security.sha256(history.stable([ordinarySignature(a), answers.map(r => [r.id, r.getString('answer_raw'), r.get('answer_normalized'), r.getBool('is_correct')])]));
}
function source(app, auth, target, kind, id, options = {}) {
  if (kind === 'daily') {
    if (id === target.id) throw new BadRequestError('Нельзя зачесть назначение само в себя');
    const a = lib.record(app, 'daily_test_assignments', id); lib.testAccess(app, auth, a.getString('test'));
    if (a.getString('student') !== target.getString('student') || a.getString('state') !== 'submitted'
      || a.getString('grading_state') !== 'graded' || a.getString('credit_kind')) throw new BadRequestError('Выберите проверенное собственное выполнение этого ученика');
    return { score: a.getFloat('score'), max: a.getFloat('max_score'), signature: history.signature(a),
      submitted_at: a.getString('submitted_at'), performed_at: a.getString('performed_at'), time_precision: a.getString('time_precision'),
      assignment: a, tasks: history.tasks(app, a) };
  }
  if (kind !== 'ordinary') throw new BadRequestError('Неизвестный источник зачёта');
  const a = options.record || lib.record(app, 'attempts', id);
  const origin = options.origin || require('./work_results_lib.js').access(app, auth, 'session', a.getString('session'));
  const session = origin.session;
  if (a.getFloat('total') <= 0 || a.getFloat('score') < 0 || a.getFloat('score') > a.getFloat('total') || a.getString('student') !== target.getString('student') || !['submitted', 'corrected'].includes(a.getString('status'))) throw new BadRequestError('Выберите сданную работу этого ученика');
  return { score: a.getFloat('score'), max: a.getFloat('total'), signature: options.deferProof ? '' : ordinaryProof(a, lib.rows(app, 'attempt_answers', 'attempt = {:id}', { id: a.id })), session: session.id, source_type: require('./work_results_lib.js').sourceType(origin), source_title: origin.title, submitted_at: a.getString('submitted_at'), time_precision: 'unknown' };
}
function same(app, a, b) {
  const left = lib.record(app, 'daily_tests', a.getString('test')), right = lib.record(app, 'daily_tests', b.getString('test'));
  if (left.getString('library_work') && left.getString('library_work') === right.getString('library_work') && a.getInt('variant') === b.getInt('variant')) return true;
  return history.stable(history.tasks(app, a)) === history.stable(history.tasks(app, b));
}
function manage(app, auth, body, now) {
  const a = lib.record(app, 'daily_test_assignments', body.id); const test = lib.testAccess(app, auth, a.getString('test'));
  require('./daily_test_tools_lib.js').requireTool(lib.record(app, 'daily_test_series', test.getString('series')), 'credits');
  const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
  if (!reason || reason.length > 4000 || !/^[a-z0-9]{15}$/.test(body.request_id || '')) throw new BadRequestError('Укажите основание и обновите форму');
  const key = auth.id + ':' + body.request_id;
  const replay = lib.rows(app, 'daily_test_events', 'request_key = {:k}', { k: key })[0];
  if (replay) {
    if (replay.getString('assignment') !== a.id || history.stable(lib.json(replay, 'data', {}).request) !== history.stable(body)) throw new BadRequestError('Операция уже сохранена с другими параметрами');
    return { assignment: lib.assignmentView(a), replayed: true };
  }
  if (body.revision !== a.getInt('revision')) throw new ApiError(409, 'Результат изменился. Обновите назначение');
  const before = history.data(a); history.ensure(app, a);
  if (body.action === 'withdraw_credit') {
    if (!a.getString('credit_kind')) throw new BadRequestError('У назначения нет внешнего зачёта');
    const row = history.current(app, a);
    if (row) { row.set('status', 'annulled'); app.save(row); }
    a.load({ state: 'assigned', grading_state: 'pending', score: 0, results: [], responses: {}, feedback: {}, teacher_overrides: {},
      current_attempt: '', attempt_epoch: a.getInt('attempt_epoch') + 1, attempt_blocked: true, needs_review: false,
      credit_kind: '', credit_id: '', credit_signature: '', submitted_at: '', performed_at: '', timeliness: '', result_source: '', entry_mode: '' });
  } else {
    const confirm = body.action === 'confirm_credit';
    if (test.getString('state') !== 'published' || a.getBool('exempt')) throw new BadRequestError('Нужно действующее опубликованное назначение');
    if (!confirm && (a.getString('state') !== 'assigned' || a.getBool('attempt_blocked'))) throw new BadRequestError('Сначала разрешите новый допуск; текущую сдачу нельзя заменить зачётом');
    if (confirm && !a.getString('credit_kind')) throw new BadRequestError('Нет зачёта для подтверждения');
    const kind = confirm ? a.getString('credit_kind') : body.source_kind, id = confirm ? a.getString('credit_id') : body.source_id;
    const src = source(app, auth, a, kind, id);
    if (body.source_signature && body.source_signature !== src.signature) throw new ApiError(409, 'Источник изменился. Обновите форму зачёта и подтвердите актуальный результат');
    if (body.confirmed !== true) throw new BadRequestError('Подтвердите принятие результата и выбранную шкалу');
    const mode = body.mode || 'score';
    if (!['score', 'exact'].includes(mode)) throw new BadRequestError('Выберите общий или подробный зачёт');
    let results = [], score = body.score;
    if (mode === 'exact') {
      if (kind !== 'daily' || !same(app, a, src.assignment) || src.assignment.getString('entry_mode') === 'score') throw new BadRequestError('Для подробного зачёта нужны одинаковые зафиксированные задания и критерии');
      results = lib.json(src.assignment, 'results', []); score = src.score;
    }
    if (!Number.isInteger(score) || score < 0 || score > a.getFloat('max_score')) throw new BadRequestError('Подтвердите целый балл в шкале целевого варианта');
    if (!confirm) a.set('attempt_epoch', a.getInt('attempt_epoch') + 1);
    const time = src.performed_at || src.submitted_at;
    const precision = src.time_precision || 'exact';
    const timely = history.dates(app, a, { time_precision: precision, performed_at: time }, now).timeliness;
    a.load({ state: 'submitted', grading_state: 'graded', score, results, responses: {}, feedback: {}, teacher_overrides: {},
      entry_mode: mode === 'exact' ? 'credited_answers' : 'score', result_source: 'credit', credit_kind: kind, credit_id: id,
      credit_signature: src.signature, needs_review: false, performed_at: src.performed_at || '', time_precision: src.time_precision || 'exact',
      timeliness: timely, submitted_at: src.submitted_at || new Date(now).toISOString(), graded_by: auth.id, graded_at: new Date(now).toISOString() });
  }
  a.set('revision', a.getInt('revision') + 1); app.save(a);
  history.sync(app, auth, a, '', reason, before, true); history.event(app, auth, a, body.action, reason, before, history.data(a), key, body);
  lib.audit(app, auth, a, 'Зачёт ЕДТ по существующему результату: ' + reason.slice(0, 200));
  return { assignment: lib.assignmentView(a) };
}
function ordinaryChanged(app, a, previous) {
  if (ordinarySignature(a) !== ordinarySignature(previous)) history.invalidate(app, 'ordinary', a.id, null);
}
function ordinaryDelete(app, a) {
  if (lib.rows(app, 'daily_test_assignments', 'credit_kind = "ordinary" && credit_id = {:id}', { id: a.id }).length) throw new BadRequestError('У выполнения есть зачёты домашних назначений. Сначала отзовите зачёты');
}
function candidates(app, auth, id) {
  lib.teacher(auth);
  const target = lib.record(app, 'daily_test_assignments', id);lib.testAccess(app, auth, target.getString('test'));
  const results = require('./work_results_lib.js'), items = [];
  const daily = lib.rows(app, 'daily_test_assignments', 'student = {:s} && state = "submitted" && grading_state = "graded"', { s: target.getString('student') }).filter(a => a.id !== id && !a.getString('credit_kind'));
  const tests = new Map(results.chunks(app, 'daily_tests', 'id', [...daily.map(a => a.getString('test')), target.getString('test')]).map(t => [t.id, t]));
  const series = new Map(results.chunks(app, 'daily_test_series', 'id', [...tests.values()].map(t => t.getString('series'))).map(s => [s.id, s]));
  const groups = new Map(results.chunks(app, 'teaching_groups', 'id', [...series.values()].map(s => s.getString('group'))).map(g => [g.id, g]));
  const targetTest = tests.get(target.getString('test')), targetTasks = history.stable(history.tasks(app, target));
  for (const a of daily) {
    const test = tests.get(a.getString('test')), group = groups.get(series.get(test?.getString('series'))?.getString('group'));
    if (!test || !group || (auth.getString('role') !== 'superadmin' && group.getString('owner') !== auth.id && !group.getStringSlice('co_teachers').includes(auth.id))) continue;
    if (a.getFloat('max_score') <= 0 || a.getFloat('score') < 0 || a.getFloat('score') > a.getFloat('max_score')) continue;
    const equal = test.getString('library_work') && test.getString('library_work') === targetTest.getString('library_work') && a.getInt('variant') === target.getInt('variant');
    const tasks = lib.json(test, 'snapshot', {}).variants?.find(v => v.number === a.getInt('variant'))?.tasks || [];
    items.push({ kind: 'daily', id: a.id, title: test.getString('title'), score: a.getFloat('score'), max_score: a.getFloat('max_score'), submitted_at: a.getString('submitted_at'),
      series: test.getString('series'), source_signature: history.signature(a), exact: a.getString('entry_mode') !== 'score' && (equal || history.stable(tasks) === targetTasks) });
  }
  if (auth.getString('role') === 'superadmin' || auth.getStringSlice('allowed_sections').some(key => ['works', 'trig'].includes(key))) {
    const records = lib.rows(app, 'attempts', 'student = {:s} && (status = "submitted" || status = "corrected")', { s: target.getString('student') });
    const sessions = results.chunks(app, 'work_sessions', 'id', records.map(a => a.getString('session')));
    const contexts = new Map();
    for (const [kind, collection, field] of [['work', 'works', 'work'], ['mc', 'mc_tests', 'mc_test'], ['trig', 'trig_mc_tests', 'trig_mc_test']]) {
      const parents = new Map(results.chunks(app, collection, 'id', sessions.map(s => s.getString(field))).map(p => [p.id, p]));
      for (const session of sessions.filter(s => s.getString(field) && (kind === 'work' || !s.getString('work')) && (kind !== 'trig' || !s.getString('mc_test')))) {
        try { contexts.set(session.id, { ...results.authorize(auth, kind, parents.get(session.getString(field))), session }); } catch { /* Недоступный источник не раскрывается. */ }
      }
    }
    const accepted = [];
    for (const a of records) {
      if (!contexts.has(a.getString('session'))) continue;
      try {
        const src = source(app, auth, target, 'ordinary', a.id, { record: a, origin: contexts.get(a.getString('session')), deferProof: true });
        accepted.push(a);items.push({ kind: 'ordinary', id: a.id, title: src.source_title, session: src.session, source_type: src.source_type, score: src.score, max_score: src.max, submitted_at: src.submitted_at, exact: false });
      } catch { /* Повреждённые/несданные результаты не предлагаются к зачёту. */ }
    }
    const answers = results.chunks(app, 'attempt_answers', 'attempt', accepted.map(a => a.id)), byAttempt = new Map();
    for (const a of answers) { const id = a.getString('attempt');if (!byAttempt.has(id)) byAttempt.set(id, []);byAttempt.get(id).push(a); }
    const proofs = new Map(accepted.map(a => [a.id, ordinaryProof(a, byAttempt.get(a.id) || [])]));
    for (const item of items) if (item.kind === 'ordinary') item.source_signature = proofs.get(item.id);
  }
  return { items };
}

function responses(app, a) {
  if (a.getString('credit_kind') !== 'daily' || a.getString('entry_mode') !== 'credited_answers' || a.getBool('needs_review')) return lib.json(a, 'responses', {});
  const src = lib.record(app, 'daily_test_assignments', a.getString('credit_id'));
  if (src.getString('student') !== a.getString('student') || history.signature(src) !== a.getString('credit_signature')) return {};
  return lib.json(src, 'responses', {});
}
module.exports = { manage, source, same, candidates, responses, ordinarySignature, ordinaryChanged, ordinaryDelete };
