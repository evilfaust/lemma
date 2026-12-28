// Только серверное время: часы клиента не влияют на допуск.
// Когда строгий срок выходит, экран ученика сам отправляет введённое. Запрос идёт
// по сети, поэтому начатую попытку сервер дописывает ещё минуту — та же константа
// SUBMIT_GRACE_MS в ege-tasks/src/utils/sessionDeadline.js.
const SUBMIT_GRACE_MS = 60000;
function assertIntake(app, sessionId, now, grace = 0) {
  const session = app.findRecordById('work_sessions', sessionId);
  if (!session.getBool('is_open')) {
    throw new ForbiddenError('Учитель закрыл приём ответов.');
  }
  const deadline = Date.parse(session.getString('deadline'));
  if (session.getBool('strict_deadline') && Number.isFinite(deadline)) {
    if (now >= deadline + grace) throw new ForbiddenError('Срок сдачи истёк. Приём ответов закрыт.');
    return Math.min(now, deadline);
  }
  return now;
}
function guard(e, creating, now = Date.now()) {
  if (e.hasSuperuserAuth() || e.auth?.collection().name === 'teachers') return e.next();
  const isAnswer = e.record.collection().name === 'attempt_answers';
  const records = [e.record];
  if (!creating) records.push(e.record.original());
  const sessions = {};
  let acceptedAt = now;
  for (const record of records) {
    const attempt = isAnswer ? e.app.findRecordById('attempts', record.getString('attempt')) : record;
    const sessionId = attempt.getString('session');
    if (sessionId && !sessions[sessionId]) {
      // Минута — только на сдачу начатой попытки, не на черновик и не на правку сданной.
      const sending = isAnswer ? attempt.getString('status') === 'started'
        : !creating && e.record.original().getString('status') === 'started' && e.record.getString('status') === 'submitted';
      acceptedAt = assertIntake(e.app, sessionId, now, sending ? SUBMIT_GRACE_MS : 0);
      sessions[sessionId] = true;
    }
  }
  if (!isAnswer) {
    const originalStart = creating ? '' : e.record.original().getString('started_at');
    if (creating || (!originalStart && e.record.getString('started_at'))) {
      e.record.set('started_at', new Date(now).toISOString());
    } else if (originalStart) {
      e.record.set('started_at', originalStart);
    }
  }
  if (!isAnswer && e.record.getString('status') === 'submitted'
    && (creating || e.record.original().getString('status') === 'started')) {
    e.record.set('submitted_at', new Date(acceptedAt).toISOString());
    const start = Date.parse(e.record.getString('started_at') || e.record.getString('created'));
    if (Number.isFinite(start)) e.record.set('duration_seconds', Math.max(0, Math.floor((acceptedAt - start) / 1000)));
  }
  // Ответы сданной попытки — в attempt_answers; опоздавший черновик их не дублирует.
  if (!isAnswer && !creating && (e.record.original().getString('status') !== 'started'
    || e.record.getString('status') !== 'started')) e.record.set('draft', null);
  return e.next();
}
module.exports = { guard, assertIntake, SUBMIT_GRACE_MS };
