// РНО в домашних тестах (этап 3, DAILY_TESTS_REDESIGN.md). По образцу обычных работ
// (work_remediation_lib.js, 3.9.517/522): одна дополнительная сдача только ошибочных
// заданий с автопроверкой; проверка на сервере общим правилом work_answer_check_lib.js
// (через daily_test_answer_lib.js); исправленный результат становится текущим,
// исходная сдача остаётся в неизменяемом снимке `remediation`.
// Вызывается внутри транзакции маршрута /attempt (ученик) и /manage (учитель).
const lib = require('./daily_tests_lib.js');

function snapshotOf(a) { return lib.json(a, 'remediation', null); }
function variantTasks(test, a) {
  return lib.json(test, 'snapshot', {}).variants?.find(v => v.number === a.getInt('variant'))?.tasks || [];
}
// Ошибочные задания: автопроверка, балл ниже максимума, без ручного балла учителя.
function wrongKeys(test, a) {
  const tasks = variantTasks(test, a), overrides = lib.json(a, 'teacher_overrides', {});
  const byKey = new Map(lib.json(a, 'results', []).map(r => [r.key, r]));
  return tasks.filter(t => t.grading_mode !== 'manual' && !overrides[t.key]
    && byKey.has(t.key) && byKey.get(t.key).score !== null && byKey.get(t.key).score < t.max_score).map(t => t.key);
}
// Причина отказа или '' — общее правило для ученика, сводки на главной и учителя.
function blocker(app, test, series, a, now) {
  if (series.getBool('remediation_off')) return 'off';
  if (test.getString('state') !== 'published') return 'closed';
  if (a.getString('state') !== 'submitted') return 'not_submitted';
  if (snapshotOf(a)?.submitted_at) return 'done';
  if (a.getString('grading_state') !== 'graded' || a.getBool('needs_review')) return 'review';
  if (a.getBool('attempt_blocked') || a.getString('credit_kind') || (a.getString('result_source') || 'student') !== 'student'
    || (a.getString('entry_mode') || 'answers') !== 'answers') return 'not_own';
  if (lib.availability(test, a, now) !== 'open') return 'closed';
  if (!wrongKeys(test, a).length) return 'no_errors';
  return '';
}
// Короткий вид для ученика: свои ответы и ✓/✗, без эталонов.
function studentView(app, test, series, a, now) {
  const snap = snapshotOf(a);
  const reason = blocker(app, test, series, a, now);
  const view = { enabled: !series.getBool('remediation_off'), available: !reason, keys: reason ? [] : wrongKeys(test, a) };
  if (snap?.submitted_at) {
    view.submitted = { submitted_at: snap.submitted_at, original_score: snap.original_score, score: snap.score,
      max_score: snap.max_score, fixed: snap.fixed, keys: snap.keys,
      answers: Object.fromEntries(Object.entries(snap.answers || {}).map(([k, v]) => [k, { answer: v.answer, correct: v.correct }])),
      original_responses: snap.original_responses || {} };
  }
  return view;
}
function submit(app, auth, body, now = Date.now()) {
  const a = lib.ownedAssignment(app, auth, body.id);
  const test = lib.record(app, 'daily_tests', a.getString('test'));
  const series = lib.record(app, 'daily_test_series', test.getString('series'));
  const history = require('./daily_test_history_lib.js');
  history.client(a, body);
  const reason = blocker(app, test, series, a, now);
  if (reason === 'done') throw new BadRequestError('Работа над ошибками уже сдана');
  if (reason === 'off') throw new ForbiddenError('Работа над ошибками в этой серии выключена');
  if (reason === 'closed') throw new ForbiddenError('Приём работы закрыт');
  if (reason === 'no_errors') throw new BadRequestError('Нет ошибочных заданий');
  if (reason) throw new BadRequestError('Работа над ошибками для этой сдачи недоступна');
  const keys = wrongKeys(test, a), tasks = variantTasks(test, a), answers = body.responses;
  if (!answers || typeof answers !== 'object' || Array.isArray(answers)
    || Object.keys(answers).length !== keys.length || Object.keys(answers).some(k => !keys.includes(k))) {
    throw new BadRequestError('Отправьте ответы только на все ошибочные задания');
  }
  history.ensure(app, a);
  const before = history.data(a);
  const { check } = require('./daily_test_answer_lib.js');
  const responses = lib.json(a, 'responses', {}), results = lib.json(a, 'results', []);
  const retry = {};
  let fixed = 0;
  for (const key of keys) {
    const raw = answers[key], task = tasks.find(t => t.key === key);
    if (typeof raw !== 'string' || raw.length > 500) throw new BadRequestError('Ответ должен быть строкой до 500 символов');
    const correct = !!raw.trim() && check(raw, task.answer, task.answer_kind);
    if (correct) fixed++;
    retry[key] = { answer: raw, correct };
  }
  const snap = { submitted_at: new Date(now).toISOString(), original_score: a.getFloat('score'), max_score: a.getFloat('max_score'),
    keys, fixed, answers: retry, original_responses: Object.fromEntries(keys.map(k => [k, responses[k] || ''])),
    original_results: results, original_submitted_at: a.getString('submitted_at'), applied: true };
  const nextResults = results.map(r => retry[r.key] ? { ...r, score: retry[r.key].correct ? tasks.find(t => t.key === r.key).max_score : 0 } : r);
  snap.score = nextResults.reduce((sum, r) => sum + (r.score ?? 0), 0);
  for (const key of keys) responses[key] = retry[key].answer;
  // Время, статус и своевременность первоначальной сдачи не меняются.
  a.set('responses', responses);
  a.set('results', nextResults);
  a.set('score', snap.score);
  a.set('remediation', snap);
  a.set('revision', a.getInt('revision') + 1);
  app.save(a);
  history.sync(app, auth, a, 'remediation', 'Работа над ошибками', before);
  return { item: lib.studentItem(app, a, now, true), server_now: new Date(now).toISOString() };
}
function setSeries(app, auth, body) {
  const series = lib.seriesAccess(app, auth, body.id);
  if (typeof body.enabled !== 'boolean') throw new BadRequestError('Укажите, разрешена ли работа над ошибками');
  if (series.getBool('remediation_off') !== !body.enabled) {
    series.set('remediation_off', !body.enabled); app.save(series);
    lib.audit(app, auth, series, 'Работа над ошибками ЕДТ: ' + (body.enabled ? 'включена' : 'выключена'));
  }
  return { series: lib.seriesView(app, series) };
}
// Предложения для главной ученика: недавно сданные тесты с доступной РНО.
function offers(app, auth, now, days = 7) {
  const since = new Date(now - days * 86400000).toISOString().replace('T', ' ');
  return lib.rows(app, 'daily_test_assignments', 'student = {:s} && state = "submitted" && submitted_at >= {:d} && test.state = "published"', { s: auth.id, d: since })
    .map(a => {
      const test = lib.record(app, 'daily_tests', a.getString('test')), series = lib.record(app, 'daily_test_series', test.getString('series'));
      if (blocker(app, test, series, a, now)) return null;
      return { id: a.id, title: test.getString('title'), series_title: series.getString('title'), errors: wrongKeys(test, a).length,
        score: a.getFloat('score'), max_score: a.getFloat('max_score'), deadline: a.getString('deadline') || test.getString('deadline') };
    }).filter(Boolean);
}
module.exports = { wrongKeys, blocker, studentView, submit, setSeries, offers };
