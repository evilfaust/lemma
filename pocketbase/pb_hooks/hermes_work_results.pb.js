/// <reference path="../pb_data/types.d.ts" />

// Результаты своей работы для Гермеса: все выдачи работы, сданные попытки и
// ответы по номерам варианта. Только чтение. Ответы — первая сдача до РНО
// (как /answers), балл — текущий (как «Результаты» учителя), исходный балл
// после РНО — в original_score.
routerAdd('GET', '/api/lemma/hermes-training/work-results', e => {
  const { getOwner } = require(`${__hooks}/hermes_training_lib.js`);
  const { byIds } = require(`${__hooks}/hermes_journal_lib.js`);
  const { variantPositions, firstTry } = require(`${__hooks}/hermes_answers_lib.js`);
  const owner = getOwner(e);
  if (owner.getString('role') !== 'superadmin' && !owner.getStringSlice('allowed_sections').includes('works')) {
    throw new ForbiddenError('Нет доступа к результатам работ.');
  }
  e.response.header().set('Cache-Control', 'private, no-store');

  const query = e.requestInfo().query;
  const valid = /^[a-z0-9]{15}$/;
  if (!valid.test(query.work || '') || (query.session && !valid.test(query.session))) {
    throw new BadRequestError('Нужен ID работы (15 символов) и, по желанию, ID выдачи.');
  }
  const read = (collection, filter, params, cap) => {
    const rows = e.app.findRecordsByFilter(collection, filter, 'id', cap + 1, 0, params);
    if (rows.length > cap) throw new ApiError(413, 'Слишком много данных. Укажите выдачу.');
    return rows;
  };
  const parse = (record, field) => {
    try { return JSON.parse(record.getString(field) || 'null'); } catch (_) { return null; }
  };

  const work = read('works', 'id = {:id} && owner = {:owner}', { id: query.work, owner: owner.id }, 1)[0];
  if (!work) throw new NotFoundError('Работа не найдена.');
  // Как в «Результатах»: владелец работы видит все её выдачи.
  const sessions = query.session
    ? read('work_sessions', 'work = {:w} && id = {:s}', { w: work.id, s: query.session }, 1)
    : read('work_sessions', 'work = {:w}', { w: work.id }, 100);
  if (query.session && !sessions.length) throw new NotFoundError('Выдача не найдена у этой работы.');

  // Номера — по текущему составу варианта (order, иначе tasks), как в /answers.
  const variants = new Map();
  const taskIds = new Set();
  for (const variant of read('variants', 'work = {:w}', { w: work.id }, 200)) {
    const positions = variantPositions(variant);
    const items = Object.keys(positions).map(id => ({ id, number: positions[id] }))
      .sort((a, b) => a.number - b.number);
    items.forEach(item => taskIds.add(item.id));
    variants.set(variant.id, { number: variant.getInt('number'), items });
  }
  // Удалённая задача не роняет отчёт: номер остаётся, кода и ключа нет.
  const tasks = new Map(byIds(e.app, 'tasks', 'id', [...taskIds]).map(task => [task.id, task]));

  const attempts = [];
  for (const session of sessions) {
    for (const attempt of read('attempts', 'session = {:s}', { s: session.id }, 500)) {
      attempts.push({ attempt, session });
      if (attempts.length > 500) throw new ApiError(413, 'Выберите одну выдачу.');
    }
  }
  const result = { work: work.id, title: work.getString('title'), sessions: sessions.map(s => s.id), attempts: [], excluded: 0,
    policy: { answers: 'first_try_before_remediation', score: 'current', creates_records: false } };
  const usable = attempts.filter(({ attempt }) => {
    const drill = parse(attempt, 'drill_answers');
    const ok = ['submitted', 'corrected'].includes(attempt.getString('status')) && !(Array.isArray(drill) && drill.length);
    if (!ok) result.excluded++;
    return ok;
  });

  // Ответы одним чтением; повтор строки задачи — берётся последняя (как в /answers).
  const answersOf = new Map();
  for (const row of byIds(e.app, 'attempt_answers', 'attempt', usable.map(({ attempt }) => attempt.id))) {
    const byTask = answersOf.get(row.getString('attempt')) || new Map();
    const previous = byTask.get(row.getString('task'));
    const stamp = row.getString('updated') || row.getString('created');
    if (!previous || stamp >= (previous.getString('updated') || previous.getString('created'))) byTask.set(row.getString('task'), row);
    answersOf.set(row.getString('attempt'), byTask);
  }

  for (const { attempt, session } of usable) {
    const variant = variants.get(attempt.getString('variant'));
    const byTask = answersOf.get(attempt.id);
    if (byTask && byTask.size > 500) throw new ApiError(413, 'Слишком много ответов в попытке.');
    const answers = [];
    if (variant && byTask && byTask.size) {
      for (const item of variant.items) {
        const task = tasks.get(item.id);
        const row = byTask.get(item.id);
        const { first, fixed } = row ? firstTry(attempt, row) : { first: null, fixed: false };
        answers.push({ number: item.number, code: task ? task.getString('code') : '', expected: task ? task.getString('answer') : null,
          answer: first ? first.answer_raw : '', correct: first ? !!first.is_correct : null, fixed_in_remediation: fixed });
      }
    }
    const remediation = parse(attempt, 'remediation');
    const applied = !!(remediation && remediation.applied);
    result.attempts.push({ id: attempt.id, session: session.id, student: attempt.getString('student'),
      name: attempt.getString('student_name'), variant: variant ? variant.number : null,
      score: attempt.getFloat('score'), total: attempt.getFloat('total'),
      original_score: applied && Number.isFinite(Number(remediation.original_score)) ? Number(remediation.original_score) : null,
      remediation: !!(remediation && remediation.submitted_at),
      submitted_at: attempt.getString('submitted_at') || attempt.getString('created'),
      duration_seconds: attempt.getInt('duration_seconds') || null, answers });
  }
  return e.json(200, result);
});
