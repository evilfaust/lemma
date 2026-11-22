const lib = require('./daily_tests_lib.js'), history = require('./daily_test_history_lib.js'), results = require('./work_results_lib.js');
const dates = ['started_at', 'submitted_at', 'performed_at', 'graded_at'];
function canonical(value) {
  const out = { ...value };
  for (const key of dates) out[key] = Number.isFinite(Date.parse(String(out[key] || ''))) ? Date.parse(String(out[key])) : '';
  return out;
}
function currentData(a) {
  const data = history.data(a);for (const key of dates) data[key] = a.getString(key);return canonical(data);
}
function plan(app, auth, seriesId) {
  lib.teacher(auth);lib.seriesAccess(app, auth, seriesId);
  const assignments = lib.rows(app, 'daily_test_assignments', 'test.series = {:s}', { s: seriesId });
  const ledgers = results.chunks(app, 'daily_test_attempts', 'assignment', assignments.map(a => a.id));
  const files = results.chunks(app, 'daily_test_uploads', 'assignment', assignments.map(a => a.id));
  const group = list => { const out = new Map(); for (const row of list) { const id = row.getString('assignment');if (!out.has(id)) out.set(id, []);out.get(id).push(row); }return out; };
  const byLedger = group(ledgers), byFile = group(files);
  const items = assignments.map(a => {
    const rows = byLedger.get(a.id) || [], uploads = byFile.get(a.id) || [], current = rows.find(r => r.id === a.getString('current_attempt'));
    let decision = 'none', reason = 'Назначение ещё не начиналось';
    if (a.getString('current_attempt')) {
      const expected = currentData(a), stored = current && lib.json(current, 'data', {});
      decision = current && current.getString('status') === 'current' && current.getInt('epoch') === a.getInt('attempt_epoch') && !uploads.some(f => !f.getString('attempt') || !rows.some(r => r.id === f.getString('attempt'))) && history.stable((Array.isArray(stored?.files) ? stored.files : []).map(f => f.id).sort()) === history.stable(uploads.filter(f => f.getString('attempt') === current.id).map(f => f.id).sort()) && history.stable(expected) === history.stable(stored && canonical(Object.fromEntries(Object.keys(expected).map(key => [key, stored[key]])))) ? 'captured' : 'conflict';
      reason = decision === 'captured' ? 'Действующая история уже согласована' : 'Связь или данные текущего выполнения требуют проверки';
    } else if (a.getString('state') !== 'assigned') {
      const ambiguous = rows.length || a.getInt('attempt_epoch') !== 0 || a.getString('credit_kind') || uploads.some(f => f.getString('attempt'));
      decision = ambiguous ? 'conflict' : 'ready';reason = ambiguous ? 'Нельзя однозначно определить прежнее выполнение и его файлы' : 'Прежнюю единственную попытку можно сохранить без изменения результата';
    } else if (rows.some(r => r.getString('status') === 'current') || uploads.some(f => !f.getString('attempt'))) {
      decision = 'conflict';reason = 'У неначатого назначения найдены несогласованные история или файлы';
    }
    const fingerprint = $security.sha256(history.stable([currentData(a), a.getInt('revision'), a.getInt('attempt_epoch'), a.getString('current_attempt'), rows.map(r => [r.id, r.getString('status'), r.getString('data')]), uploads.map(f => [f.id, f.getString('attempt'), f.getString('file'), f.getString('task_key')])]));
    return { id: a.id, student_name: a.getString('student_name'), state: a.getString('state'), score: a.getFloat('score'), max_score: a.getFloat('max_score'), files: uploads.length, decision, reason, fingerprint };
  });
  return { series: seriesId, items, summary: Object.fromEntries(['ready', 'captured', 'none', 'conflict'].map(key => [key, items.filter(a => a.decision === key).length])) };
}
function apply(app, auth, body) {
  lib.teacher(auth, true);lib.seriesAccess(app, auth, body.series);
  if (body.confirmed !== true || (typeof body.reason !== 'string' || !body.reason.trim()) || body.reason.length > 4000 || !/^[a-z0-9]{15}$/.test(body.request_id || '') || !Array.isArray(body.items) || !body.items.length || body.items.length > 100 || !body.items.every(a => a && /^[a-z0-9]{15}$/.test(a.id || '') && /^[a-f0-9]{64}$/.test(a.fingerprint || '')) || new Set(body.items.map(a => a.id)).size !== body.items.length) throw new BadRequestError('Подтвердите выбранные записи и укажите основание');
  const key = id => auth.id + ':history:' + body.request_id + ':' + id;
  const previous = body.items.map(a => lib.rows(app, 'daily_test_events', 'request_key = {:k}', { k: key(a.id) })[0]);
  if (previous.some(Boolean)) {
    if (!previous.every(row => row && history.stable(lib.json(row, 'data', {}).request) === history.stable(body))) throw new BadRequestError('Идентификатор операции уже использован');
    return { captured: body.items.length, replayed: true };
  }
  const snapshot = plan(app, auth, body.series), byId = new Map(snapshot.items.map(a => [a.id, a]));
  for (const choice of body.items) {
    const item = byId.get(choice.id);
    if (!item || item.decision !== 'ready' || item.fingerprint !== choice.fingerprint) throw new ApiError(409, 'Данные или файлы изменились. Повторите предварительную проверку истории');
  }
  for (const choice of body.items) {
    const a = lib.record(app, 'daily_test_assignments', choice.id), before = history.data(a);
    history.ensure(app, a); history.event(app, auth, a, 'history_backfill', body.reason.trim(), before, history.data(a), key(a.id), body);
    lib.audit(app, auth, a, 'Сохранена история прежнего выполнения ЕДТ без изменения результата');
  }
  return { captured: body.items.length, replayed: false };
}
module.exports = { plan, apply };
