const lib = require('./daily_tests_lib.js');
const FIELDS = ['state', 'grading_state', 'variant', 'score', 'max_score', 'started_at', 'submitted_at', 'responses', 'results',
  'feedback', 'graded_by', 'graded_at', 'teacher_overrides', 'entry_mode', 'result_source', 'performed_at', 'time_precision',
  'timeliness', 'credit_kind', 'credit_id', 'credit_signature', 'needs_review', 'remediation'];
const stable = value => JSON.stringify(value, (_, v) => v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map(k => [k, v[k]])) : v);
const JSON_FIELDS = new Set(['responses', 'results', 'feedback', 'teacher_overrides', 'remediation']);
function data(a) {
  const out = {};
  for (const key of FIELDS) out[key] = JSON_FIELDS.has(key) ? lib.json(a, key, key === 'results' ? [] : key === 'remediation' ? null : {}) : a.get(key);
  return out;
}
function current(app, a) {
  const id = a.getString('current_attempt');
  return id ? lib.record(app, 'daily_test_attempts', id) : null;
}
function files(app, a, row) {
  return lib.rows(app, 'daily_test_uploads', 'assignment = {:a} && attempt = {:p}', { a: a.id, p: row.id }).map(require('./daily_tests_extended_lib.js').fileView);
}
function ensure(app, a) {
  let row = current(app, a);
  if (!row && a.getString('state') !== 'assigned') {
    row = lib.create(app, 'daily_test_attempts', { assignment: a.id, epoch: a.getInt('attempt_epoch'), status: 'current', data: data(a), recorded_at: new Date().toISOString() });
    a.set('current_attempt', row.id); app.save(a);
    for (const file of lib.rows(app, 'daily_test_uploads', 'assignment = {:a} && attempt = ""', { a: a.id })) {
      file.set('attempt', row.id); app.save(file);
    }
    row.set('data', { ...data(a), files: files(app, a, row) }); app.save(row);
  }
  return row;
}
function client(a, body) {
  const epoch = a.getInt('attempt_epoch');
  if (a.getBool('attempt_blocked')) throw new ForbiddenError('Попытка закрыта учителем. Новый допуск выдаётся отдельно.');
  if ((epoch > 0 && body.epoch === undefined) || (body.epoch !== undefined && Number(body.epoch) !== epoch)) {
    throw new ApiError(409, 'Попытка изменена учителем. Обновите приложение; старый черновик не будет отправлен в новую попытку.');
  }
}
function event(app, auth, a, action, reason, before, after, requestKey = '', request = null) {
  return lib.create(app, 'daily_test_events', { assignment: a.id, attempt: a.getString('current_attempt'), action,
    actor: auth?.id || '', reason, request_key: requestKey, at: new Date().toISOString(), data: { before, after, request, actor_kind: auth?.collection().name || 'system' } });
}
function signature(a) {
  return JSON.stringify([a.id, a.getString('state'), a.getInt('revision'), a.getFloat('score'), a.getFloat('max_score'), a.getString('grading_state')]);
}
function invalidate(app, kind, id, auth) {
  for (const a of lib.rows(app, 'daily_test_assignments', 'credit_kind = {:k} && credit_id = {:id} && needs_review = false', { k: kind, id })) {
    const old = data(a); ensure(app, a);
    a.set('needs_review', true); a.set('grading_state', 'awaiting_review'); a.set('revision', a.getInt('revision') + 1); app.save(a);
    sync(app, auth, a, 'credit_invalidated', 'Источник зачёта изменился; требуется подтверждение', old, true);
  }
}
function preserveRead(app, a, before, after) {
  if (before?.grading_state !== 'graded' || after.grading_state !== 'graded') return;
  const value = x => stable([x.score, x.max_score, x.results, x.feedback]);
  if (value(before) !== value(after)) return;
  const oldKey = 'grade:' + a.id + ':' + (a.getInt('revision') - 1), newKey = 'grade:' + a.id + ':' + a.getInt('revision');
  if (lib.rows(app, 'daily_test_reads', 'student = {:s} && event_key = {:k}', { s: a.getString('student'), k: oldKey }).length
    && !lib.rows(app, 'daily_test_reads', 'student = {:s} && event_key = {:k}', { s: a.getString('student'), k: newKey }).length) {
    lib.create(app, 'daily_test_reads', { student: a.getString('student'), event_key: newKey });
  }
}
function sync(app, auth, a, action, reason = '', before = null, noCascade = false) {
  const row = ensure(app, a);
  if (row) {
    const previous = before || lib.json(row, 'data', {});
    const next = data(a);
    next.files = files(app, a, row);
    preserveRead(app, a, previous, next);
    row.set('data', next); app.save(row);
    if (action && action !== 'save') event(app, auth, a, action, reason, previous, next);
  }
  if (!noCascade && action && action !== 'save') invalidate(app, 'daily', a.id, auth);
}
function eventViews(app, rows) {
  const ids = [...new Set(rows.map(r => r.getString('actor')).filter(Boolean))];
  const chunks = require('./work_results_lib.js').chunks;
  const teachers = new Map(chunks(app, 'teachers', 'id', ids).map(r => [r.id, r.getString('name') || r.getString('username')]));
  const students = new Map(chunks(app, 'students', 'id', ids).map(r => [r.id, r.getString('name')]));
  return rows.map(row => {
    const id = row.getString('actor'), kind = lib.json(row, 'data', {}).actor_kind;
    const name = kind === 'teachers' ? teachers.get(id) : kind === 'students' ? students.get(id) : teachers.has(id) !== students.has(id) ? teachers.get(id) || students.get(id) : '';
    return { id: row.id, action: row.getString('action'), actor: id, actor_name: id ? name || 'Прежний участник' : 'Система', reason: row.getString('reason'), at: row.getString('at') };
  });
}
function history(app, a) {
  return { attempts: lib.rows(app, 'daily_test_attempts', 'assignment = {:a}', { a: a.id }, '-recorded_at').map(row => ({
    id: row.id, epoch: row.getInt('epoch'), status: row.getString('status'), ...lib.json(row, 'data', {}), recorded_at: row.getString('recorded_at'),
  })), events: eventViews(app, lib.rows(app, 'daily_test_events', 'assignment = {:a}', { a: a.id }, '-at').slice(0, 100)) };
}
function eventDetail(app, auth, id) {
  lib.teacher(auth);const row = lib.record(app, 'daily_test_events', id), a = lib.record(app, 'daily_test_assignments', row.getString('assignment'));
  lib.testAccess(app, auth, a.getString('test'));
  const data = lib.json(row, 'data', {});
  return { event: eventViews(app, [row])[0], assignment: a.id, before: data.before || {}, after: data.after || {} };
}

function tasks(app, a) {
  return lib.json(lib.record(app, 'daily_tests', a.getString('test')), 'snapshot', {}).variants.find(v => v.number === a.getInt('variant'))?.tasks || [];
}
function validateResponses(input, list) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new BadRequestError('Некорректные ответы');
  const out = {};
  for (const [key, value] of Object.entries(input)) {
    const task = list.find(t => t.key === key);
    if (!task || typeof value !== 'string' || value.length > (task.grading_mode === 'manual' ? 20000 : 500)) throw new BadRequestError('Некорректный ответ задания');
    out[key] = value;
  }
  return out;
}
function evaluate(a, list, responses, overrides, mode, total) {
  const check = require('./daily_test_answer_lib.js').check;
  const max = list.reduce((sum, t) => sum + t.max_score, 0);
  if (mode === 'score') {
    if (!Number.isInteger(total) || total < 0 || total > max) throw new BadRequestError('Общий балл должен быть целым от 0 до ' + max);
    return { results: [], score: total, max_score: max, grading_state: 'graded' };
  }
  const results = list.map(t => {
    const manual = overrides[t.key];
    const score = manual ? manual.score : mode === 'marks' || t.grading_mode === 'manual' ? null : check(responses[t.key], t.answer, t.answer_kind) ? t.max_score : 0;
    return { key: t.key, number: t.number, topic: t.topic, subtopics: t.subtopics, score, max_score: t.max_score };
  });
  return { results, score: results.reduce((sum, r) => sum + (r.score ?? 0), 0), max_score: max,
    grading_state: results.some(r => r.score === null) ? 'awaiting_review' : 'graded' };
}
function marks(input, list, existing = {}) {
  if (!Array.isArray(input)) throw new BadRequestError('Некорректные баллы');
  const out = { ...existing }, seen = new Set();
  for (const m of input) {
    const t = list.find(t => t.key === m?.key);
    if (!t || seen.has(m.key)) throw new BadRequestError('Некорректный номер задания'); seen.add(m.key);
    if (m.score === null) { delete out[m.key]; continue; }
    if (!Number.isInteger(m.score) || m.score < 0 || m.score > t.max_score || typeof m.comment !== 'string' || m.comment.length > 4000) throw new BadRequestError('Проверьте балл и комментарий задания');
    out[m.key] = { score: m.score, comment: m.comment };
  }
  return out;
}
function dates(app, a, body, now) {
  const precision = body.time_precision || 'unknown';
  if (!['exact', 'day', 'unknown'].includes(precision)) throw new BadRequestError('Некорректная точность даты');
  const test = lib.record(app, 'daily_tests', a.getString('test'));
  const deadline = a.getString('deadline') || test.getString('deadline');
  const value = precision === 'unknown' ? '' : lib.date(body.performed_at);
  if (value && Date.parse(value) > now + 300000) throw new BadRequestError('Дата выполнения не может быть в будущем');
  let timely = 'unknown';
  if (precision === 'exact') timely = Date.parse(value) <= Date.parse(deadline) ? 'on_time' : 'late';
  if (precision === 'day') {
    const day = x => new Date(Date.parse(x) + 10800000).toISOString().slice(0, 10);
    timely = day(value) < day(deadline) ? 'on_time' : day(value) > day(deadline) ? 'late' : ['on_time', 'late'].includes(body.timeliness) ? body.timeliness : 'unknown';
  }
  return { performed_at: value, time_precision: precision, timeliness: timely, submitted_at: precision === 'exact' ? value : new Date(now).toISOString() };
}
function manage(app, auth, body, now) {
  const a = lib.record(app, 'daily_test_assignments', body.id); const test = lib.testAccess(app, auth, a.getString('test'));
  require('./daily_test_tools_lib.js').requireTool(lib.record(app, 'daily_test_series', test.getString('series')), ['record_attempt', 'edit_answers'].includes(body.action) ? 'manual' : 'attempts');
  const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
  if (!reason || reason.length > 4000) throw new BadRequestError('Укажите основание изменения');
  const key = body.request_id ? auth.id + ':' + body.request_id : '';
  if (!/^[a-z0-9]{15}$/.test(body.request_id || '')) throw new BadRequestError('Обновите форму операции');
  const repeated = lib.rows(app, 'daily_test_events', 'request_key = {:k}', { k: key })[0];
  if (repeated) {
    if (repeated.getString('assignment') !== a.id || stable(lib.json(repeated, 'data', {}).request) !== stable(body)) throw new BadRequestError('Идентификатор операции уже использован');
    return { assignment: lib.assignmentView(a), replayed: true };
  }
  if (!Number.isInteger(body.revision) || body.revision !== a.getInt('revision')) throw new ApiError(409, 'Результат изменился. Обновите назначение');
  const before = data(a); let row = ensure(app, a);
  if (['edit_answers', 'record_attempt'].includes(body.action)) {
    if (test.getString('state') !== 'published' || a.getBool('exempt')) throw new BadRequestError('Нужно действующее назначение опубликованного теста');
    const fresh = body.action === 'record_attempt';
    if (fresh && (a.getString('state') !== 'assigned' || a.getBool('attempt_blocked'))) throw new BadRequestError('Сначала разрешите новый допуск; существующую сдачу можно исправить');
    if (!fresh && a.getString('state') !== 'submitted') throw new BadRequestError('Исправлять можно сданную работу. Незавершённую сдачу сначала завершает ученик');
    if (a.getString('credit_kind')) throw new BadRequestError('Сначала отзовите зачёт по другой работе');
    const list = tasks(app, a), mode = body.mode || 'answers';
    if (!['answers', 'marks', 'score'].includes(mode)) throw new BadRequestError('Неизвестный режим ввода');
    const responses = validateResponses(body.responses || {}, list);
    const existing = fresh ? {} : lib.json(a, 'teacher_overrides', {});
    if (!fresh) for (const t of list) if (t.grading_mode === 'manual') {
      const prev = lib.json(a, 'results', []).find(r => r.key === t.key);
      if (!existing[t.key] && prev?.score !== null && prev?.score !== undefined) existing[t.key] = { score: prev.score, comment: lib.json(a, 'feedback', {})[t.key] || '' };
      if ((responses[t.key] || '') !== (lib.json(a, 'responses', {})[t.key] || '')) delete existing[t.key];
    }
    const overrides = mode === 'score' ? {} : marks(body.marks || [], list, existing);
    const entered = mode === 'score' ? {} : responses;
    if (fresh) {
      a.set('attempt_epoch', a.getInt('attempt_epoch') + 1); a.set('current_attempt', '');
      a.load({ started_at: '', remediation: null, ...dates(app, a, body, now) });
    }
    a.load({ responses: entered, teacher_overrides: overrides, entry_mode: mode, result_source: fresh ? 'teacher' : a.getString('result_source') || 'student',
      feedback: Object.fromEntries(Object.entries(overrides).map(([k, v]) => [k, v.comment])),
      ...evaluate(a, list, entered, overrides, mode, body.score), state: 'submitted', needs_review: false, graded_by: auth.id, graded_at: new Date(now).toISOString() });
  } else if (body.action === 'void_attempt') {
    if (a.getString('credit_kind')) throw new BadRequestError('Сначала отзовите зачёт по другой работе');
    if (!row || !['deleted', 'annulled'].includes(body.kind)) throw new BadRequestError('Нет действующей попытки');
    if (lib.rows(app, 'daily_test_assignments', 'credit_kind = "daily" && credit_id = {:id}', { id: a.id }).length
      || lib.rows(app, 'daily_tests', 'origin_assignment = {:id}', { id: a.id }).length) throw new BadRequestError('У попытки есть связанные зачёты или пересдачи. Сначала разрешите эти связи');
    row.set('status', body.kind); row.set('data', { ...before, files: lib.json(row, 'data', {}).files || [] }); app.save(row);
    a.load({ state: 'assigned', grading_state: 'pending', responses: {}, results: [], feedback: {}, teacher_overrides: {}, score: 0,
      started_at: '', submitted_at: '', current_attempt: '', attempt_blocked: true, attempt_epoch: a.getInt('attempt_epoch') + 1,
      entry_mode: '', result_source: '', performed_at: '', time_precision: '', timeliness: '', needs_review: false, remediation: null });
  } else if (body.action === 'reopen_attempt') {
    if (a.getString('state') !== 'assigned' || !a.getBool('attempt_blocked')) throw new BadRequestError('Назначение не ожидает нового допуска');
    if (body.deadline) {
      const deadline = lib.date(body.deadline);
      if (Date.parse(deadline) <= now) throw new BadRequestError('Новый срок должен быть в будущем');
      a.set('deadline', deadline);
    }
    a.set('attempt_blocked', false);
  } else if (body.action === 'restore_attempt') {
    if (a.getString('state') !== 'assigned' || a.getString('current_attempt')) throw new BadRequestError('Сначала удалите текущую попытку');
    row = lib.record(app, 'daily_test_attempts', body.attempt);
    if (row.getString('assignment') !== a.id || !['deleted', 'annulled'].includes(row.getString('status'))) throw new BadRequestError('Эту попытку нельзя восстановить');
    if (lib.json(row, 'data', {}).credit_kind) throw new BadRequestError('Отозванный зачёт нужно оформить заново с проверкой источника');
    const restored = lib.json(row, 'data', {}); delete restored.files;
    a.load(restored); a.set('attempt_epoch', a.getInt('attempt_epoch') + 1); a.set('current_attempt', row.id); a.set('attempt_blocked', false);
    row.set('epoch', a.getInt('attempt_epoch')); row.set('status', 'current'); app.save(row);
  } else throw new BadRequestError('Неизвестная операция с результатом');
  a.set('revision', a.getInt('revision') + 1); app.save(a);
  sync(app, auth, a, '', reason, before);
  event(app, auth, a, body.action, reason, before, data(a), key, body);
  invalidate(app, 'daily', a.id, auth);
  lib.audit(app, auth, a, 'Изменён результат ЕДТ: ' + reason.slice(0, 200));
  return { assignment: lib.assignmentView(a) };
}
module.exports = { eventDetail, stable, data, current, ensure, client, event, signature, invalidate, sync, history, tasks, validateResponses, evaluate, marks, dates, manage };
