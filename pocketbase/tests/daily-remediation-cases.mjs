// Этап 3 DAILY_TESTS_REDESIGN.md: РНО в домашних тестах и карточки главной.
// Вызывается из daily-tests.integration.mjs на той же синтетической БД.
import assert from 'node:assert/strict';

const managePath = '/api/lemma/daily-tests/manage', myPath = '/api/lemma/daily-tests/my', attemptPath = '/api/lemma/daily-tests/attempt';

export async function dailyRemediationCases({ request, owner, viewer, alice, login, relative }) {
  // Второй ученик класса: к этому моменту прежний bob объединён с другим аккаунтом.
  await request('/api/fixture/change-source', owner, {});
  const bob = await login('students', 3);
  const { series } = await request(managePath, owner, { action: 'create_series', title: 'РНО база', group: 'g11111111111111', exam_type: 'base' });
  assert.equal(series.remediation, true, 'РНО включена по умолчанию');
  const item = id => ({ id, work: 'w11111111111111', title: 'РНО ' + id.slice(-1), opens_at: relative(-3600000), deadline: relative(7200000) });
  await request(managePath, owner, { action: 'prepare', series: series.id, items: [item('r50900000000001'), item('r50900000000002')] });
  await request(managePath, owner, { action: 'publish', ids: ['r50900000000001'] });
  const preview = (await request('/api/lemma/daily-tests/preview?test=r50900000000001', owner)).snapshot;
  const keyAnswer = (variant, key) => preview.variants.find(v => v.number === variant).tasks.find(t => t.key === key).answer;
  const mine = async (token, test) => (await request(myPath, token)).items.find(a => a.test === test);
  const aliceA = await mine(alice, 'r50900000000001');

  // Главная: открытый несданный тест — карточка «Сделать».
  let summary = await request(myPath + '?summary=1', alice);
  assert(summary.due.some(row => row.id === aliceA.id && row.state === 'assigned'), 'Открытый тест в карточках главной');
  assert(!JSON.stringify(summary).includes('statement_md'), 'В сводке нет условий');
  await request(attemptPath, alice, { action: 'remediate', id: aliceA.id, responses: {} }, 400);

  const started = (await request(attemptPath, alice, { action: 'start', id: aliceA.id })).item;
  assert.equal((await request(myPath + '?summary=1', alice)).due.find(row => row.id === aliceA.id).state, 'started');
  const tasks = started.tasks;
  const wrong = [tasks[2], tasks[4]];
  const answerOf = t => keyAnswer(started.variant, t.key);
  const responses = Object.fromEntries(tasks.map(t => [t.key, answerOf(t)]));
  responses[wrong[0].key] = '0'; responses[wrong[1].key] = '';
  const submitted = (await request(attemptPath, alice, { action: 'submit', id: aliceA.id, revision: started.revision, responses })).item;
  assert.equal(submitted.score, 19);
  assert.equal(submitted.remediation.available, true);
  assert.deepEqual([...submitted.remediation.keys].sort(), wrong.map(t => t.key).sort(), 'В РНО только ошибочные задания, включая пропуск');
  assert(!JSON.stringify(submitted.remediation).includes('"answer_kind"'));
  summary = await request(myPath + '?summary=1', alice);
  assert(!summary.due.some(row => row.id === aliceA.id), 'Сданный тест уходит из «Сделать»');
  assert.equal(summary.remediation.find(row => row.id === aliceA.id)?.errors, 2, 'Предложение РНО на главной');

  // Состав ответа строго — все ошибочные и только они; чужое назначение не найдено.
  const fix = { [wrong[0].key]: answerOf(wrong[0]), [wrong[1].key]: 'x' };
  await request(attemptPath, alice, { action: 'remediate', id: aliceA.id, responses: { ...fix, [tasks[0].key]: '1' } }, 400);
  await request(attemptPath, alice, { action: 'remediate', id: aliceA.id, responses: { [wrong[0].key]: '1' } }, 400);
  await request(attemptPath, alice, { action: 'remediate', id: aliceA.id, responses: { ...fix, [wrong[1].key]: 'x'.repeat(501) } }, 400);
  await request(attemptPath, bob, { action: 'remediate', id: aliceA.id, responses: fix }, 404);
  await request('/api/collections/daily_test_assignments/records/' + aliceA.id, alice, { remediation: { submitted_at: 'x' } }, 403, 'PATCH');

  const fixed = (await request(attemptPath, alice, { action: 'remediate', id: aliceA.id, responses: fix })).item;
  assert.equal(fixed.score, 20, 'Исправленный результат становится текущим');
  assert.equal(fixed.submitted_at, submitted.submitted_at, 'Время исходной сдачи сохраняется');
  assert.equal(fixed.remediation.available, false);
  assert.equal(fixed.remediation.submitted.original_score, 19);
  assert.equal(fixed.remediation.submitted.fixed, 1);
  assert.equal(fixed.remediation.submitted.answers[wrong[0].key].correct, true);
  assert.equal(fixed.remediation.submitted.answers[wrong[1].key].correct, false);
  assert.equal(fixed.remediation.submitted.original_responses[wrong[0].key], '0');
  assert.equal(fixed.results.find(r => r.key === wrong[0].key).score, 1);
  assert.equal(fixed.responses[wrong[0].key], answerOf(wrong[0]));
  await request(attemptPath, alice, { action: 'remediate', id: aliceA.id, responses: fix }, 400);
  assert(!(await request(myPath + '?summary=1', alice)).remediation.some(row => row.id === aliceA.id));

  // Учитель видит снимок и событие истории; результат в аналитике — текущий.
  const review = await request('/api/lemma/daily-tests/review?assignment=' + aliceA.id, owner);
  assert.equal(review.assignment.score, 20);
  assert.equal(review.assignment.remediation.original_score, 19);
  assert.equal(review.assignment.remediation.original_results.find(r => r.key === wrong[0].key).score, 0);
  assert(review.events.some(e => e.action === 'remediation'), 'РНО записана в историю');
  const analytics = await request('/api/lemma/daily-tests/analytics?series=' + series.id, owner);
  assert.equal(analytics.summary.average_percent, 95.2);

  // Учительское удаление попытки снимает снимок, восстановление возвращает его.
  await request(managePath, owner, { action: 'series_tools', id: series.id, enabled: true });
  const voided = await request(managePath, owner, { id: aliceA.id, revision: review.assignment.revision, action: 'void_attempt', kind: 'annulled', reason: 'Проверка РНО', request_id: 'r50900000000011' });
  assert.equal(voided.assignment.remediation, null);
  const afterVoid = await request('/api/lemma/daily-tests/review?assignment=' + aliceA.id, owner);
  const restored = await request(managePath, owner, { id: aliceA.id, revision: afterVoid.assignment.revision, action: 'restore_attempt', attempt: afterVoid.attempts[0].id, reason: 'Проверка РНО', request_id: 'r50900000000012' });
  assert.equal(restored.assignment.remediation.original_score, 19, 'Снимок РНО хранится в истории попытки');
  assert.equal(restored.assignment.score, 20);

  // Настройка серии: только редактор; выключенная РНО недоступна ученику.
  await request(managePath, viewer, { action: 'series_remediation', id: series.id, enabled: false }, 403);
  await request(managePath, owner, { action: 'series_remediation', id: series.id, enabled: 'нет' }, 400);
  assert.equal((await request(managePath, owner, { action: 'series_remediation', id: series.id, enabled: false })).series.remediation, false);
  const bobA = await mine(bob, 'r50900000000001');
  const bobStart = (await request(attemptPath, bob, { action: 'start', id: bobA.id })).item;
  const bobAnswers = Object.fromEntries(bobStart.tasks.map(t => [t.key, '0']));
  const bobDone = (await request(attemptPath, bob, { action: 'submit', id: bobA.id, revision: bobStart.revision, responses: bobAnswers })).item;
  assert.equal(bobDone.remediation.enabled, false);
  assert.equal(bobDone.remediation.available, false);
  await request(attemptPath, bob, { action: 'remediate', id: bobA.id, responses: { [bobStart.tasks[0].key]: '1' } }, 403);
  await request(managePath, owner, { action: 'series_remediation', id: series.id, enabled: true });
  assert.equal((await mine(bob, 'r50900000000001')).remediation.available, true);

  // Закрытый приём запрещает РНО, открытие возвращает.
  await request(managePath, owner, { action: 'intake', id: 'r50900000000001', closed: true });
  assert.equal((await mine(bob, 'r50900000000001')).remediation.available, false);
  await request(attemptPath, bob, { action: 'remediate', id: bobA.id, responses: Object.fromEntries(bobStart.tasks.map(t => [t.key, keyAnswer(bobStart.variant, t.key)])) }, 403);
  await request(managePath, owner, { action: 'intake', id: 'r50900000000001', closed: false });
  const bobFix = (await request(attemptPath, bob, { action: 'remediate', id: bobA.id, responses: Object.fromEntries(bobStart.tasks.map(t => [t.key, keyAnswer(bobStart.variant, t.key)])) })).item;
  assert.equal(bobFix.score, 21);
  assert.equal(bobFix.remediation.submitted.fixed, 21);

  // Черновик и неопубликованные тесты в «Сделать» не попадают.
  assert(!(await request(myPath + '?summary=1', alice)).due.some(row => row.title === 'РНО 2'));
}
