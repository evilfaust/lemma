// Этап 5 DAILY_TESTS_REDESIGN.md: домашний тест → настоящая работа в «Моих работах».
// Вызывается из daily-tests.integration.mjs на той же синтетической БД.
import assert from 'node:assert/strict';

const managePath = '/api/lemma/daily-tests/manage';

export async function dailyWorkCases({ request, owner, viewer, outsider, alice }) {
  // e11111111111111 — опубликованный тест редактора: №1 — задача банка, исправленная только
  // в тесте (с новой картинкой), №2 без карточки банка, остальное из банка.
  const testId = 'e11111111111111';
  const saved = id => request('/api/fixture/saved-work?id=' + id, owner);
  let preview = await request(managePath, owner, { action: 'work_preview', id: testId });
  assert.equal(preview.tasks, 21); assert.equal(preview.cards, 2); assert.equal(preview.edited, 1); assert.deepEqual(preview.saved, []);
  for (const token of [viewer, outsider, alice]) await request(managePath, token, { action: 'work_preview', id: testId }, 403);

  const body = { action: 'save_work', id: testId, work_id: 'k11111111111111', title: 'ЕДТ как работа', folder: 'Домашние тесты' };
  await request(managePath, viewer, body, 403);
  await request(managePath, owner, { ...body, work_id: 'плохой' }, 400);
  await request(managePath, owner, { ...body, folder: 'x'.repeat(101) }, 400);

  // Без явного выбора задача без карточки банка пропускается, в банк ничего не пишется.
  const tasksBefore = (await request('/api/fixture/completion-counts', owner)).tasks;
  const plain = await request(managePath, owner, body);
  assert.equal(plain.cards, 0); assert.equal(plain.skipped, 2);
  let work = await saved('k11111111111111');
  assert.equal(work.title, 'ЕДТ как работа'); assert.equal(work.folder, 'Домашние тесты'); assert.equal(work.exam_level, 'base');
  assert.equal(work.import_meta.daily_test, testId); assert.equal(work.variants.length, 1);
  assert.equal(work.variants[0].tasks.length, 19, 'Девятнадцать задач банка без правок');
  assert.deepEqual(work.variants[0].order.map(entry => entry.position), [...Array(19).keys()]);
  assert.equal((await request('/api/fixture/completion-counts', owner)).tasks, tasksBefore, 'Без согласия карточек нет');
  // Повтор запроса возвращает ту же работу; чужой work_id с другим тестом — отказ.
  assert.equal((await request(managePath, owner, body)).repeated, true);
  await request(managePath, owner, { ...body, id: 'e22222222222222' }, 400);

  // С карточками: задача становится записью банка в своей теме, порядок по номерам.
  const full = await request(managePath, owner, { ...body, work_id: 'k22222222222222', with_cards: true });
  assert.equal(full.cards, 2); assert.equal(full.created, 2); assert.equal(full.skipped, 0);
  work = await saved('k22222222222222');
  assert.equal(work.variants[0].tasks.length, 21);
  const card = work.tasks.find(task => task.statement_md === 'Новая задача без карточки банка');
  assert(card, 'Карточка банка создана'); assert.equal(card.topic, 'b00000000000002'); assert.equal(card.source, 'Генератор Lemma · ЕДТ');
  assert.equal(work.variants[0].tasks[1], card.id, 'Карточка на месте №2');
  // Правка задачи банка, оставшаяся в тесте, — своя карточка с текстом, ответом и картинкой теста.
  const fixedCard = work.tasks.find(task => task.id === work.variants[0].tasks[0]);
  assert.equal(fixedCard.statement_md, 'Исправленная формула $\\frac{1}{2}$'); assert.equal(fixedCard.answer, '0,5');
  assert.match(fixedCard.source, /^Правка из ЕДТ · /); assert(fixedCard.image, 'Картинка правки скопирована файлом'); assert.equal(fixedCard.has_image, true);
  // Повторное сохранение того же теста не плодит одинаковые карточки.
  const again = await request(managePath, owner, { ...body, work_id: 'k33333333333333', with_cards: true });
  assert.equal(again.cards, 2);
  const againWork = await saved('k33333333333333');
  assert.equal(againWork.variants[0].tasks[1], card.id); assert.equal(againWork.variants[0].tasks[0], fixedCard.id);
  assert.equal((await request('/api/fixture/completion-counts', owner)).tasks, tasksBefore + 2);

  preview = await request(managePath, owner, { action: 'work_preview', id: testId });
  assert.deepEqual(preview.saved.map(w => w.id).sort(), ['k11111111111111', 'k22222222222222', 'k33333333333333']);
}
