// ЕДТ → настоящая работа в «Моих работах» (этап 5 DAILY_TESTS_REDESIGN.md).
// works + variants с порядком задач из снимка теста. Задачи банка переиспользуются;
// задачи генераторов (и удалённые из банка) становятся карточками банка в своей
// теме ТОЛЬКО по явному выбору учителя (`with_cards`), иначе пропускаются.
// Повтор запроса с тем же work_id возвращает уже сохранённую работу.
const lib = require('./daily_tests_lib.js');

const ID = /^[a-z0-9]{15}$/;
const CARD_SOURCE = 'Генератор Lemma · ЕДТ';

function bankTask(app, id) {
  if (!ID.test(id || '')) return null;
  try { return app.findRecordById('tasks', id); } catch (_) { return null; }
}

/** Сохранённые из этого теста работы учителя (для подсказки «уже сохранено»). */
function savedWorks(app, auth, testId) {
  const scope = auth.getString('role') === 'superadmin' ? '' : ' && owner = {:o}';
  return lib.rows(app, 'works', 'import_meta ~ {:t}' + scope, { t: testId, o: auth.id })
    .filter(row => lib.json(row, 'import_meta', {})?.daily_test === testId)
    .map(row => ({ id: row.id, title: row.getString('title'), folder: row.getString('folder'), saved_at: lib.json(row, 'import_meta', {}).saved_at || '' }))
    .sort((a, b) => b.saved_at.localeCompare(a.saved_at));
}

/** Состав снимка: что берётся из банка, а чему нужна карточка. */
function composition(app, snapshot) {
  const variants = (snapshot.variants || []).map(variant => ({
    number: variant.number,
    tasks: (variant.tasks || []).slice().sort((a, b) => a.number - b.number).map(task => {
      const bank = bankTask(app, task.source_task);
      return { task, bank };
    }),
  }));
  const cards = new Map();
  for (const variant of variants) for (const { task, bank } of variant.tasks) {
    if (!bank) cards.set(cardKey(task), task);
  }
  return { variants, cards: cards.size };
}
function cardKey(task) {
  return [task.topic, String(task.statement_md || '').trim(), String(task.answer || '').trim()].join('\u0000');
}

function preview(app, auth, body) {
  const test = lib.testAccess(app, auth, body.id);
  const snapshot = lib.json(test, 'snapshot', {});
  const { variants, cards } = composition(app, snapshot);
  const total = variants.reduce((n, v) => n + v.tasks.length, 0);
  return { title: test.getString('title'), variants: variants.length, tasks: total, cards, saved: savedWorks(app, auth, test.id) };
}

function createCard(app, auth, task) {
  const topic = lib.record(app, 'topics', task.topic);
  const statement = String(task.statement_md || '').trim(), answer = String(task.answer || '').trim();
  if (!statement || !answer) throw new BadRequestError('№' + task.number + ': у задания нет условия или ответа');
  // Повторное сохранение того же теста не плодит одинаковые карточки.
  const same = lib.rows(app, 'tasks', 'topic = {:t} && answer = {:a} && statement_md = {:s}', { t: topic.id, a: answer, s: statement })[0];
  if (same) return same;
  const subtopic = (Array.isArray(task.subtopics) ? task.subtopics : []).filter(id => {
    if (!ID.test(id || '')) return false;
    try { return app.findRecordById('subtopics', id).getString('topic') === topic.id; } catch (_) { return false; }
  });
  const source = typeof task.generator === 'string' && task.generator.startsWith('Генератор Lemma') ? task.generator.slice(0, 200) : CARD_SOURCE;
  const card = lib.create(app, 'tasks', { topic: topic.id, subtopic, statement_md: statement, answer, solution_md: String(task.solution_md || ''), source, difficulty: '2' });
  lib.audit(app, auth, card, (card.getString('code') || statement).slice(0, 200) + ' · из ЕДТ', 'create');
  return card;
}

function save(app, auth, body, now) {
  const test = lib.testAccess(app, auth, body.id);
  if (!ID.test(body.work_id || '')) throw new BadRequestError('Обновите окно сохранения');
  const titleText = lib.title(body.title || test.getString('title'));
  const folder = typeof body.folder === 'string' ? body.folder.trim() : '';
  if (Array.from(folder).length > 100) throw new BadRequestError('Название папки — до 100 символов');
  const withCards = body.with_cards === true;

  const found = lib.rows(app, 'works', 'id = {:id}', { id: body.work_id })[0];
  if (found) {
    if (found.getString('owner') !== auth.id || lib.json(found, 'import_meta', {})?.daily_test !== test.id) {
      throw new BadRequestError('Работа уже сохранена с другими параметрами');
    }
    return { work: { id: found.id, title: found.getString('title'), folder: found.getString('folder') }, repeated: true };
  }

  const snapshot = lib.json(test, 'snapshot', {});
  if (!snapshot.variants?.length) throw new BadRequestError('В тесте нет состава');
  const series = lib.record(app, 'daily_test_series', test.getString('series'));
  const { variants } = composition(app, snapshot);
  const made = new Map();
  let created = 0, skipped = 0;
  const prepared = variants.map(variant => {
    const order = [];
    for (const { task, bank } of variant.tasks) {
      let row = bank;
      if (!row) {
        if (!withCards) { skipped += 1; continue; }
        const key = cardKey(task);
        if (!made.has(key)) { made.set(key, createCard(app, auth, task)); created += 1; }
        row = made.get(key);
      }
      if (order.some(entry => entry.taskId === row.id)) continue;
      order.push({ taskId: row.id, position: order.length, ...(task.show_image === false && row.getBool('has_image') ? { showFigure: false } : {}) });
    }
    return { number: variant.number, order };
  }).filter(variant => variant.order.length);
  if (!prepared.length) throw new BadRequestError('В тесте только задания генераторов: включите создание карточек банка');

  const work = lib.create(app, 'works', {
    id: body.work_id, title: titleText, owner: auth.id, folder,
    exam_level: series.getString('exam_type') === 'profile' ? 'profile' : 'base',
    source: 'Домашний тест',
    import_meta: { format: 'daily-test', daily_test: test.id, series: series.id, test_title: test.getString('title'),
      saved_at: new Date(now).toISOString(), cards: made.size, skipped },
  });
  prepared.forEach((variant, index) => lib.create(app, 'variants', {
    work: work.id, number: index + 1, tasks: variant.order.map(entry => entry.taskId), order: variant.order,
  }));
  lib.audit(app, auth, work, 'Работа из домашнего теста «' + test.getString('title') + '»', 'create');
  return { work: { id: work.id, title: work.getString('title'), folder: work.getString('folder') }, cards: made.size, created, skipped };
}

function manage(app, auth, body, now) {
  if (body.action === 'work_preview') return preview(app, auth, body);
  if (body.action === 'save_work') return save(app, auth, body, now);
  throw new BadRequestError('Неизвестное действие');
}

module.exports = { manage, savedWorks, CARD_SOURCE };
