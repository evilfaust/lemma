const checker = require('./work_answer_check_lib.js');
function json(record, field) {
  try { return JSON.parse(record.getString(field) || 'null'); } catch (_) { return null; }
}
function eligible(app, auth, attempt, device, now) {
  // Те же способы владения, что у attempt_answers: аккаунт или своё устройство.
  const mine = auth?.collection().name === 'students' && attempt.getString('student') === auth.id;
  if (!mine && (!device || attempt.getString('device_id') !== device)) throw new ForbiddenError('Нет доступа к попытке');
  const session = app.findRecordById('work_sessions', attempt.getString('session'));
  if (!session.getString('work') || session.getString('mc_test') || session.getString('trig_mc_test')) throw new BadRequestError('РНО доступна для обычных работ');
  if (!session.getBool('allow_remediation') || session.getBool('results_hidden')) throw new ForbiddenError('Работа над ошибками недоступна');
  require('./session_deadline_lib.js').assertIntake(app, session.id, now);
  if (!['submitted', 'corrected'].includes(attempt.getString('status'))) throw new BadRequestError('Сначала сдайте работу');
  if (json(attempt, 'remediation')?.submitted_at) throw new BadRequestError('Работа над ошибками уже сдана');
}
function submit(app, auth, id, device, body, now = Date.now()) {
  let result;
  app.runInTransaction(tx => {
    const attempt = tx.findRecordById('attempts', id);
    eligible(tx, auth, attempt, device, now);
    const rows = tx.findRecordsByFilter('attempt_answers', 'attempt = {:id}', '', 1000, 0, { id });
    const wrong = rows.filter(row => !row.getBool('is_correct'));
    if (!wrong.length) throw new BadRequestError('Нет ошибочных заданий');
    if (new Set(rows.map(row => row.getString('task'))).size !== rows.length || rows.length !== attempt.getInt('total')) {
      throw new BadRequestError('Состав ответов неполный. Обратитесь к учителю');
    }
    const answers = body.answers;
    const ids = wrong.map(row => row.getString('task'));
    if (!answers || typeof answers !== 'object' || Array.isArray(answers)
      || Object.keys(answers).length !== ids.length || Object.keys(answers).some(key => !ids.includes(key))) {
      throw new BadRequestError('Отправьте ответы только на все ошибочные задания');
    }
    const responses = {};
    let fixed = 0;
    for (const row of wrong) {
      const task = row.getString('task'), raw = answers[task];
      if (typeof raw !== 'string' || raw.length > 500) throw new BadRequestError('Ответ должен быть строкой до 500 символов');
      const card = tx.findRecordById('tasks', task);
      const checked = checker.checkTaskAnswer(raw, { answer: card.getString('answer'), statement_md: card.getString('statement_md') });
      if (checked.isCorrect) fixed++;
      responses[task] = { answer_raw: raw, is_correct: checked.isCorrect };
    }
    // Снимок неизменяемый; обычные поля становятся текущим результатом для
    // журнала, прогресса, аналитики и последующей ручной проверки учителем.
    const originalAnswers = {};
    for (const row of rows) originalAnswers[row.getString('task')] = { answer_raw: row.getString('answer_raw'), is_correct: row.getBool('is_correct') };
    result = { submitted_at: new Date(now).toISOString(), original_score: attempt.getFloat('score'),
      total: attempt.getInt('total'), score: rows.filter(row => row.getBool('is_correct')).length + fixed,
      fixed, answers: responses, original_answers: originalAnswers, applied: true };
    for (const row of wrong) {
      const response = responses[row.getString('task')];
      row.set('answer_raw', response.answer_raw);
      row.set('is_correct', response.is_correct);
      const normalized = checker.normalizeAnswer(response.answer_raw);
      row.set('answer_normalized', Number.isFinite(normalized) ? normalized : 0);
      tx.save(row);
    }
    attempt.set('score', result.score);
    attempt.set('remediation', result);
    tx.save(attempt);
  });
  return { remediation: result, score: result.score };
}
// Поле заполняет только транзакционный endpoint, включая учителя.
function guard(e) {
  if (e.record.getString('remediation') !== e.record.original().getString('remediation')) {
    throw new ForbiddenError('РНО отправляется отдельной командой');
  }
  if (!e.hasSuperuserAuth() && e.auth?.collection().name !== 'teachers'
    && json(e.record.original(), 'remediation')?.submitted_at
    && ['score', 'total', 'status', 'session', 'variant'].some(key => e.record.getString(key) !== e.record.original().getString(key))) {
    throw new ForbiddenError('После РНО результат меняет только учитель');
  }
  return e.next();
}
function guardAnswer(e) {
  if (e.hasSuperuserAuth() || e.auth?.collection().name === 'teachers') return e.next();
  for (const row of [e.record, e.record.original()]) {
    const id = row.getString('attempt');
    if (id && json(e.app.findRecordById('attempts', id), 'remediation')?.submitted_at) {
      throw new ForbiddenError('После РНО ответы меняет только учитель');
    }
  }
  return e.next();
}
module.exports = { submit, guard, guardAnswer };
