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
      const correct = tx.findRecordById('tasks', task).getString('answer');
      const checked = checker.checkAnswer(raw, correct);
      if (checked.isCorrect) fixed++;
      responses[task] = { answer_raw: raw, is_correct: checked.isCorrect };
    }
    // Исходные поля ответа/попытки не меняются. Снимок сохраняет обе оценки,
    // даже если учитель позже исправит исходный результат вручную.
    const originalAnswers = {};
    for (const row of rows) originalAnswers[row.getString('task')] = { answer_raw: row.getString('answer_raw'), is_correct: row.getBool('is_correct') };
    result = { submitted_at: new Date(now).toISOString(), original_score: attempt.getFloat('score'),
      total: attempt.getInt('total'), score: rows.filter(row => row.getBool('is_correct')).length + fixed,
      fixed, answers: responses, original_answers: originalAnswers };
    attempt.set('remediation', result);
    tx.save(attempt);
  });
  return { remediation: result };
}
// Поле заполняет только транзакционный endpoint, включая учителя.
function guard(e) {
  if (e.record.getString('remediation') !== e.record.original().getString('remediation')) {
    throw new ForbiddenError('РНО отправляется отдельной командой');
  }
  return e.next();
}
module.exports = { submit, guard };
