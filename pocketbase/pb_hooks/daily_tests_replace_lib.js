// Быстрая замена одного задания в черновике ЕДТ (этап 2 «Собрать неделю»).
// Меняется снимок невыданного черновика. Банк задач трогает только правка
// с `fix_bank: true` (исправление карточки, только editor/superadmin).
// Вызывается внутри manage-транзакции.
const lib = require('./daily_tests_lib.js');
const gen = require('./daily_tests_generation_lib.js');
const { gradable } = require('./daily_test_answer_lib.js');

const MODES = ['another', 'task', 'generated', 'edit', 'undo'];

function text(value, max, label) {
  if (typeof value !== 'string' || !value.trim() || value.length > max) throw new BadRequestError('Проверьте ' + label);
  return value.trim();
}

function replaceTask(app, auth, body, now) {
  const test = lib.testAccess(app, auth, body.id);
  // Один тест нескольким классам: замена — сразу во всех черновиках набора.
  const pack = require('./daily_tests_pack_lib.js');
  const peers = pack.draftPeers(app, auth, test);
  const peerIds = new Set(peers.map(row => row.id));
  if (test.getString('state') !== 'draft' || peers.some(row => lib.rows(app, 'daily_test_assignments', 'test = {:t}', { t: row.id }).length)) {
    throw new BadRequestError('Заменять задания можно только у невыданного черновика');
  }
  const series = lib.seriesAccess(app, auth, test.getString('series'));
  if (series.getString('state') !== 'active') throw new BadRequestError('Серия находится в архиве');
  const examType = series.getString('exam_type');
  if (!MODES.includes(body.mode)) throw new BadRequestError('Неизвестный способ замены');
  const snapshot = lib.json(test, 'snapshot', {});
  if (body.expected_revision !== (snapshot.content_revision || 0)) throw new BadRequestError('Тест уже изменён в другом окне. Обновите просмотр');
  const variantNumber = body.variant ?? 1;
  const variant = (snapshot.variants || []).find(item => item.number === variantNumber);
  const slot = variant?.tasks.find(task => task.number === body.number);
  if (!slot) throw new BadRequestError('Задание не найдено в черновике');

  const request = snapshot.generation?.request || {};
  const planned = request.plan?.[slot.number]?.subtopics || [];
  const others = snapshot.variants.flatMap(item => item.tasks).filter(task => task !== slot);
  const usedIds = new Set(others.map(task => task.source_task).filter(Boolean));
  const usedTexts = new Set(others.map(task => gen.statementKey(task.statement_md)));
  const base = { key: slot.key, number: slot.number, topic: slot.topic, response_type: slot.response_type,
    grading_mode: slot.grading_mode, max_score: slot.max_score, subtopics: planned };

  // Прежняя задача хранится рядом со снимком (`undo`, до публикации): «Вернуть».
  const undoKey = variantNumber + ':' + slot.number;
  let next;
  if (body.mode === 'undo') {
    next = snapshot.undo?.[undoKey];
    if (!next) throw new BadRequestError('Прежняя задача не сохранилась');
    if ((next.source_task && usedIds.has(next.source_task)) || usedTexts.has(gen.statementKey(next.statement_md))) throw new BadRequestError('Прежняя задача уже стоит в этом тесте');
  } else if (body.mode === 'another') {
    // Без повторов: задания этого теста, недавние тесты класса и само заменяемое.
    const days = Number.isInteger(request.days) ? request.days : 28;
    // Тесты той же недели исключаются всегда, даже при периоде 0.
    const since = new Date(Date.parse(test.getString('opens_at')) - Math.max(days, 7) * 86400000).toISOString();
    const modelKey = require('./daily_tests_extended_lib.js').modelKey;
    const models = new Set();
    gen.eachHistoryTask(app, peers.map(row => lib.record(app, 'daily_test_series', row.getString('series'))), since, (task, owner) => {
      if (peerIds.has(owner.id)) return;
      if (task.source_task) usedIds.add(task.source_task);
      usedTexts.add(gen.statementKey(task.statement_md));
      models.add(modelKey(task.statement_md));
    });
    if (slot.source_task) usedIds.add(slot.source_task);
    usedTexts.add(gen.statementKey(slot.statement_md));
    const pool = lib.rows(app, 'tasks', 'topic = {:t}', { t: slot.topic }).filter(task => {
      const key = gen.statementKey(task.getString('statement_md'));
      if (!key || usedIds.has(task.id) || usedTexts.has(key)) return false;
      if (slot.grading_mode !== 'manual' && !gradable(task.getString('answer'))) return false;
      if (request.avoid_models && models.has(modelKey(task.getString('statement_md')))) return false;
      return !planned.length || task.getStringSlice('subtopic').some(id => planned.includes(id));
    });
    if (!pool.length) throw new BadRequestError(`№${slot.number}: других задач без повторов не осталось. Выберите задачу из банка`);
    next = gen.bankTask(base, pool[Math.floor(Math.random() * pool.length)]);
  } else if (body.mode === 'task') {
    const chosen = lib.record(app, 'tasks', body.task_id);
    if (chosen.getString('topic') !== slot.topic) throw new BadRequestError('Задача относится к другому номеру ЕГЭ');
    if (!chosen.getString('statement_md').trim() || (slot.grading_mode !== 'manual' && !gradable(chosen.getString('answer')))) throw new BadRequestError('У задачи нет условия или ответа, который можно проверить. Исправьте её в банке');
    if (usedIds.has(chosen.id)) throw new BadRequestError('Эта задача уже есть в тесте');
    next = gen.bankTask(base, chosen);
  } else if (body.mode === 'generated') {
    if (examType !== 'base') throw new BadRequestError('Математические генераторы доступны для базы');
    gen.checkGenerated(app, base, body.task, slot.number);
    if (usedTexts.has(gen.statementKey(body.task.statement_md))) throw new BadRequestError('Такое условие уже есть в тесте');
    next = gen.generatedTask(base, body.task);
  } else {
    const statement = text(body.statement_md, 100000, 'условие');
    const answer = slot.grading_mode === 'manual' && !String(body.answer || '').trim() ? '' : text(body.answer, 500, 'ответ');
    if (body.fix_bank === true && slot.source_task) {
      // Правка = исправление ошибки: чиним саму карточку банка (решение 08.12.2026),
      // снимок берёт её же — «Сохранить как работу» получит исправленную карточку.
      if (!['superadmin', 'editor'].includes(auth.getString('role'))) throw new ForbiddenError('Исправлять банк задач может только редактор');
      const card = lib.record(app, 'tasks', slot.source_task);
      if (card.getString('topic') !== slot.topic) throw new BadRequestError('Карточка банка относится к другому номеру');
      card.set('statement_md', statement);
      card.set('answer', answer);
      app.save(card);
      lib.audit(app, auth, card, (card.getString('code') || statement).slice(0, 200) + ' · исправлено из ЕДТ');
      const { key, number, topic, response_type, grading_mode, max_score } = slot;
      next = { ...gen.bankTask({ key, number, topic, response_type, grading_mode, max_score }, card),
        ...(slot.show_image === false ? { show_image: false } : {}), edited: true, bank_fixed: true };
    } else {
      next = { ...slot, statement_md: statement, answer, edited: true };
    }
  }

  const variants = snapshot.variants.map(item => item.number !== variantNumber ? item
    : { ...item, tasks: item.tasks.map(task => task === slot ? next : task) });
  const revision = (snapshot.content_revision || 0) + 1;
  const undo = { ...(snapshot.undo || {}), [undoKey]: slot };
  // Исправление карточки банка возвратом снимка не отменить.
  if (next.bank_fixed && body.mode === 'edit') delete undo[undoKey];
  pack.saveContent(app, peers, { ...snapshot, variants, undo, content_revision: revision });
  lib.audit(app, auth, test, `Заменено задание №${slot.number} в черновике ЕДТ (${body.mode})`);
  return { test: lib.testView(test), task: next, content_revision: revision, can_undo: !!undo[undoKey] };
}

module.exports = { replaceTask };
