// ЕДТ → настоящая работа в «Моих работах» (этап 5 DAILY_TESTS_REDESIGN.md).
// works + variants с порядком задач из снимка теста. Задачи банка переиспользуются;
// задачи генераторов (и удалённые из банка), а также задачи банка, исправленные
// в ЕДТ без исправления карточки, становятся карточками банка в своей теме
// ТОЛЬКО по явному выбору учителя (`with_cards`), иначе пропускаются.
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

// Ссылки на файлы PocketBase сравниваются без токена и с id коллекции; копия
// картинки, архивированная при публикации ЕДТ, сводится к своему источнику.
const LOCAL_FILE = /^(?:https:\/\/(?:task-ege|student|l)\.oipav\.ru)?\/api\/files\/([a-zA-Z0-9_]+)\/([a-z0-9]{15})\/([^?#)\s]+)/;
const ASSETS = ['daily_test_assets', 'daily_test_library_assets'];
function originUrl(app, url, depth = 0) {
  const raw = String(url || '').trim(), m = raw.match(LOCAL_FILE);
  if (!m) return raw;
  let collection;
  try { collection = app.findCollectionByNameOrId(m[1]); } catch (_) { return raw; }
  if (ASSETS.includes(collection.name) && depth < 3) {
    try { return originUrl(app, app.findRecordById(collection.id, m[2]).getString('source'), depth + 1); } catch (_) { /* копии нет — как есть */ }
  }
  let name = m[3];
  try { name = decodeURIComponent(name); } catch (_) { /* как есть */ }
  return '/api/files/' + collection.id + '/' + m[2] + '/' + name;
}
function markdownOrigin(app, text) {
  return String(text || '').replace(/(!\[[^\]]*\]\()([^\s)]+)(\))/g, (_, a, url, b) => a + originUrl(app, url) + b).trim();
}
function bankImage(row) {
  const image = row.getString('image');
  return image ? '/api/files/' + row.collection().id + '/' + row.id + '/' + image : row.getString('image_url');
}

/**
 * Задание, исправленное в ЕДТ без исправления карточки банка, — своё содержимое:
 * в работу идёт новой карточкой, а не исходной (иначе правка терялась).
 * Исправленное и в банке (`fix_bank`) совпадает с карточкой — берётся она.
 */
function editedApart(app, task, bank) {
  if (!task.edited) return false;
  const same = (a, b) => markdownOrigin(app, a) === markdownOrigin(app, b);
  return !same(task.statement_md, bank.getString('statement_md'))
    || String(task.answer || '').trim() !== bank.getString('answer').trim()
    || !same(task.solution_md, bank.getString('solution_md'))
    || !same(task.criteria_md, bank.getString('criteria_md'))
    || originUrl(app, task.image) !== originUrl(app, bankImage(bank));
}

/** Состав снимка: что берётся из банка, а чему нужна карточка. */
function composition(app, snapshot) {
  const variants = (snapshot.variants || []).map(variant => ({
    number: variant.number,
    tasks: (variant.tasks || []).slice().sort((a, b) => a.number - b.number).map(task => {
      const found = bankTask(app, task.source_task);
      const edited = !!found && editedApart(app, task, found);
      return { task, bank: edited ? null : found, edited, source: found };
    }),
  }));
  const cards = new Map(), edited = new Set();
  for (const variant of variants) for (const { task, bank, edited: apart } of variant.tasks) {
    if (bank) continue;
    cards.set(cardKey(task), task);
    if (apart) edited.add(cardKey(task));
  }
  return { variants, cards: cards.size, edited: edited.size };
}
function cardKey(task) {
  return [task.topic, String(task.statement_md || '').trim(), String(task.answer || '').trim(),
    String(task.solution_md || '').trim(), String(task.image || '').replace(/[?&]token=[^&#]*/g, '')].join('\u0000');
}

function preview(app, auth, body) {
  const test = lib.testAccess(app, auth, body.id);
  const snapshot = lib.json(test, 'snapshot', {});
  const { variants, cards, edited } = composition(app, snapshot);
  const total = variants.reduce((n, v) => n + v.tasks.length, 0);
  return { title: test.getString('title'), variants: variants.length, tasks: total, cards, edited, saved: savedWorks(app, auth, test.id) };
}

/** Картинка задания снимка → поле новой карточки (файл копируется, а не ссылается). */
function cardImage(app, fs, url) {
  const raw = String(url || '').trim();
  if (!raw) return {};
  const data = raw.match(/^data:image\/(png|jpeg|webp|gif|svg\+xml);base64,([A-Za-z0-9+/=\s]+)$/i);
  if (data) {
    const ext = data[1].toLowerCase() === 'svg+xml' ? 'svg' : data[1].toLowerCase().replace('jpeg', 'jpg');
    return { image: $filesystem.fileFromBytes(base64Bytes(data[2]), 'edt-image.' + ext), image_url: '' };
  }
  const m = raw.match(LOCAL_FILE);
  if (m) {
    const collection = app.findCollectionByNameOrId(m[1]);
    let name = m[3];
    try { name = decodeURIComponent(name); } catch (_) { /* как есть */ }
    if (/[\\/]/.test(name) || name === '.' || name === '..') throw new BadRequestError('Некорректное имя картинки');
    return { image: fs.getReuploadableFile(collection.id + '/' + m[2] + '/' + name, false), image_url: '' };
  }
  return /^https:\/\//i.test(raw) ? { image_url: raw } : {};
}
function base64Bytes(text) {
  const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const clean = String(text).replace(/[^A-Za-z0-9+/]/g, ''), out = [];
  for (let i = 0, buf = 0, bits = 0; i < clean.length; i += 1) {
    buf = (buf << 6) | abc.indexOf(clean[i]); bits += 6;
    if (bits >= 8) { bits -= 8; out.push((buf >> bits) & 255); }
  }
  return out;
}

function createCard(app, auth, task, source, fs) {
  const topic = lib.record(app, 'topics', task.topic);
  const manual = task.grading_mode === 'manual';
  const md = text => (source ? markdownOrigin(app, text) : String(text || '').trim());
  const statement = md(task.statement_md), answer = String(task.answer || '').trim();
  if (!statement || (!answer && !manual)) throw new BadRequestError('№' + task.number + ': у задания нет условия или ответа');
  // Повторное сохранение того же теста не плодит одинаковые карточки;
  // исправленное задание не должно «совпасть» со своей исходной карточкой.
  const solution = md(task.solution_md);
  // Условие сравнивается в коде: фильтр PB по тексту с «\\frac{…}» совпадений не находит.
  const same = lib.rows(app, 'tasks', 'topic = {:t} && answer = {:a} && id != {:src}', { t: topic.id, a: answer, src: source?.id || '' })
    .find(row => row.getString('statement_md').trim() === statement
      && (!source || (row.getString('solution_md').trim() === solution && !!row.getString('image') === !!String(task.image || '').trim())));
  if (same) return same;
  const subtopic = (Array.isArray(task.subtopics) ? task.subtopics : []).filter(id => {
    if (!ID.test(id || '')) return false;
    try { return app.findRecordById('subtopics', id).getString('topic') === topic.id; } catch (_) { return false; }
  });
  const values = { topic: topic.id, subtopic, statement_md: statement, answer, solution_md: solution, difficulty: '2' };
  if (source) {
    // Правка задачи банка из ЕДТ: параметры — от исходной карточки, текст и картинка — из теста.
    Object.assign(values, { criteria_md: md(task.criteria_md), difficulty: source.getString('difficulty') || '2',
      source: ('Правка из ЕДТ · ' + (source.getString('code') || source.id)).slice(0, 200),
      has_image: !!String(task.image || '').trim() && task.show_image !== false, ...cardImage(app, fs, task.image) });
    for (const field of ['exam_part', 'max_score']) if (source.collection().fields.getByName(field)) values[field] = source.get(field);
  } else {
    values.source = typeof task.generator === 'string' && task.generator.startsWith('Генератор Lemma') ? task.generator.slice(0, 200) : CARD_SOURCE;
  }
  const card = lib.create(app, 'tasks', values);
  lib.audit(app, auth, card, (card.getString('code') || statement).slice(0, 200) + (source ? ' · правка из ЕДТ' : ' · из ЕДТ'), 'create');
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
  const fs = app.newFilesystem();
  let prepared;
  try {
  prepared = variants.map(variant => {
    const order = [];
    for (const { task, bank, edited, source } of variant.tasks) {
      let row = bank;
      if (!row) {
        if (!withCards) { skipped += 1; continue; }
        const key = cardKey(task);
        if (!made.has(key)) { made.set(key, createCard(app, auth, task, edited ? source : null, fs)); created += 1; }
        row = made.get(key);
      }
      if (order.some(entry => entry.taskId === row.id)) continue;
      order.push({ taskId: row.id, position: order.length, ...(task.show_image === false && row.getBool('has_image') ? { showFigure: false } : {}) });
    }
    return { number: variant.number, order };
  }).filter(variant => variant.order.length);
  } finally { fs.close(); }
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
