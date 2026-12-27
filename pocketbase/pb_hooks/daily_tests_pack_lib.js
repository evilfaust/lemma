// Набор: один и тот же домашний тест у нескольких классов (3.9.627).
// У каждого класса — своя запись daily_tests в своей серии, поэтому журнал,
// назначения и результаты остаются раздельными; общий — `daily_tests.pack`.
// Пустой pack — тест одного класса (все записи до 3.9.627).
// Все вызовы — внутри manage-транзакции.
const lib = require('./daily_tests_lib.js');

const ID = /^[a-z0-9]{15}$/;
const SERIES_TITLE = 'Домашние тесты';
const MAX_GROUPS = 12;
const MAX_ITEMS = 6;

const groupOf = (app, test) => lib.record(app, 'daily_test_series', test.getString('series')).getString('group');

/** Базовая серия класса: действующая; из архива возвращается; нет — заводится. */
function ensureSeries(app, auth, groupId) {
  const group = lib.groupAccess(app, auth, groupId);
  if (group.getString('kind') === 'course' || group.getBool('archived')) throw new BadRequestError('Выберите действующий школьный класс');
  const own = lib.rows(app, 'daily_test_series', 'group = {:g} && exam_type = "base"', { g: group.id });
  const live = own.filter(row => row.getString('state') === 'active');
  const pool = live.length ? live : own;
  // Две серии у одного класса — пишем в ту, где тестов больше.
  const size = pool.length > 1 ? Object.fromEntries(pool.map(row => [row.id, lib.rows(app, 'daily_tests', 'series = {:s}', { s: row.id }).length])) : {};
  const series = pool.sort((a, b) => size[b.id] - size[a.id])[0];
  if (!series) {
    const created = lib.record(app, 'daily_test_series', lib.manage(app, auth, { action: 'create_series', group: group.id, title: SERIES_TITLE, exam_type: 'base' }).series.id);
    // Исправить ответ или дать новую попытку учитель может сразу, без настройки.
    created.set('results_tools', true);
    app.save(created);
    return created;
  }
  if (series.getString('state') !== 'active') {
    series.set('state', 'active');
    app.save(series);
    lib.audit(app, auth, series, 'Домашние тесты класса возвращены из архива');
  }
  return series;
}

/** Классы формы → серии и получатели. null — весь класс. */
function targets(app, auth, groups, now) {
  if (!Array.isArray(groups) || !groups.length || groups.length > MAX_GROUPS) throw new BadRequestError('Выберите от 1 до ' + MAX_GROUPS + ' классов');
  if (groups.some(entry => !entry || !ID.test(entry.id || '')) || new Set(groups.map(entry => entry.id)).size !== groups.length) throw new BadRequestError('Проверьте выбранные классы');
  return groups.map(entry => {
    const series = ensureSeries(app, auth, entry.id);
    return { group: entry.id, series, recipients: lib.recipients(app, auth, series, entry.recipients, now) };
  });
}

/** Даты и название одного теста формы. */
function when(item) {
  const opens_at = lib.date(item.opens_at), deadline = lib.date(item.deadline);
  if (Date.parse(deadline) <= Date.parse(opens_at)) throw new BadRequestError('Срок сдачи должен быть позже открытия');
  return { title: lib.title(item.title), opens_at, deadline, strict_deadline: !!item.strict_deadline };
}

function items(value) {
  if (!Array.isArray(value) || !value.length || value.length > MAX_ITEMS || value.some(item => !item || !ID.test(item.id || ''))
    || new Set(value.map(item => item.id)).size !== value.length) throw new BadRequestError('Подготовьте от 1 до ' + MAX_ITEMS + ' тестов');
  return value.map(item => ({ id: item.id, ...when(item) }));
}

const byPack = (app, pack) => lib.rows(app, 'daily_tests', 'pack = {:p}', { p: pack });

/** Записи набора: по одной на класс, номера в серии — следующие по порядку. */
function createPack(app, auth, pack, values, list, snapshot, summary) {
  return list.map(target => {
    const known = lib.rows(app, 'daily_tests', 'series = {:s}', { s: target.series.id });
    const test = lib.create(app, 'daily_tests', { ...values, pack, series: target.series.id, recipients: target.recipients, state: 'draft',
      sequence: known.reduce((max, row) => Math.max(max, row.getInt('sequence')), 0) + 1, snapshot });
    lib.audit(app, auth, test, summary);
    return test;
  });
}

/** Черновики того же набора, доступные учителю: состав у них общий. */
function draftPeers(app, auth, test) {
  const pack = test.getString('pack');
  if (!pack) return [test];
  return [test, ...byPack(app, pack).filter(row => {
    if (row.id === test.id || row.getString('state') !== 'draft') return false;
    try { lib.testAccess(app, auth, row.id); return true; } catch (_) { return false; }
  })];
}

/** Состав черновика — сразу всем классам набора. */
function saveContent(app, tests, snapshot, more = {}) {
  for (const test of tests) {
    test.load({ ...more, snapshot, library_work: '' });
    app.save(test);
  }
}

/** Готовая работа или пустой черновик под редактор. */
function createTests(app, auth, body, now) {
  const list = items(body.items);
  if (!['work', 'blank'].includes(body.source)) throw new BadRequestError('Укажите, из чего собрать тест');
  const variants = body.variants_count ?? 1;
  if (!Number.isInteger(variants) || variants < 1 || variants > 30) throw new BadRequestError('Укажите от 1 до 30 вариантов на тест');
  const classes = targets(app, auth, body.groups, now);
  const works = body.items.map(item => (body.source === 'work' ? item.work : ''));
  const saved = list.map(item => byPack(app, item.id));
  if (saved.some(rows => rows.length)) {
    const equal = saved.every((rows, index) => rows.length === classes.length && rows.every(row => row.getString('source_work') === works[index]
      && row.getString('title') === list[index].title && Date.parse(row.getString('opens_at')) === Date.parse(list[index].opens_at)
      && Date.parse(row.getString('deadline')) === Date.parse(list[index].deadline)
      && classes.some(target => target.series.id === row.getString('series'))));
    if (!equal) throw new BadRequestError('Эти тесты уже сохранены с другими настройками. Обновите страницу');
    return { tests: saved.flat().map(lib.testView) };
  }
  const cache = {};
  const tests = list.flatMap((item, index) => {
    const { id, ...values } = item;
    const snapshot = body.source === 'blank'
      ? { version: 1, exam_type: 'base', source_title: item.title, variants: [], content_revision: 0, editor: { requested_variants: variants } }
      : cache[works[index]] || (cache[works[index]] = lib.buildSnapshot(app, auth, works[index], 'base'));
    return createPack(app, auth, id, { ...values, source_work: works[index] }, classes, snapshot,
      body.source === 'blank' ? 'Создан пустой черновик домашнего теста' : 'Домашний тест собран из готовой работы');
  });
  return { tests: tests.map(lib.testView) };
}

/** Тот же состав другому классу или на другую дату. */
function copyTest(app, auth, body, now) {
  const source = lib.testAccess(app, auth, body.from);
  if ((source.getString('purpose') || 'regular') !== 'regular') throw new BadRequestError('Пересдачу одного ученика повторить для класса нельзя');
  if (lib.record(app, 'daily_test_series', source.getString('series')).getString('exam_type') !== 'base') throw new BadRequestError('Повторить можно тест базового уровня');
  const [item] = items([body]);
  const classes = targets(app, auth, body.groups, now);
  const found = byPack(app, item.id);
  if (found.length) return { tests: found.map(lib.testView) };
  const { undo, ...snapshot } = lib.json(source, 'snapshot', {});
  if (!snapshot.variants?.length) throw new BadRequestError('В исходном тесте ещё нет задач');
  const { id, ...values } = item;
  const tests = createPack(app, auth, id, { ...values, source_work: source.getString('source_work') }, classes,
    { ...snapshot, content_revision: 0 }, 'Домашний тест повторён: ' + source.getString('title'));
  // Свои копии рисунков: исходный тест могут удалить.
  detach(app, tests);
  return { tests: tests.map(lib.testView) };
}

/** Рисунки из архива ДРУГОГО теста — копией в свой. */
function detach(app, tests) {
  const archive = '/api/files/' + app.findCollectionByNameOrId('daily_test_assets').id + '/';
  for (const test of tests) if (test.getString('snapshot').includes(archive)) require('./daily_tests_media_lib.js').capture(app, test);
}

function pick(app, auth, ids) {
  if (!Array.isArray(ids) || !ids.length || ids.length > lib.MAX_IDS) throw new BadRequestError('Выберите тест');
  const tests = [...new Set(ids)].map(id => lib.testAccess(app, auth, id));
  return tests;
}

/** Даты, название, классы и ученики — разом у всего набора. */
function edit(app, auth, body, now) {
  const tests = pick(app, auth, body.ids);
  const values = when(body);
  const states = new Set(tests.map(test => test.getString('state')));
  if (states.size > 1 || new Set(tests.map(test => test.getString('pack') || test.id)).size > 1) throw new BadRequestError('Тест изменился в другом окне. Обновите страницу');
  if (states.has('cancelled')) throw new BadRequestError('Отменённый тест изменить нельзя');
  if (states.has('published')) {
    if (body.groups !== undefined) throw new BadRequestError('У выданного теста классы не меняются. Повторите его для другого класса');
    for (const test of tests) {
      const moved = Date.parse(values.opens_at) !== Date.parse(test.getString('opens_at'));
      if (moved && Date.parse(test.getString('opens_at')) <= now) throw new BadRequestError('Тест уже открылся: время открытия не меняется');
      if (Date.parse(values.deadline) !== Date.parse(test.getString('deadline')) && Date.parse(values.deadline) <= now) throw new BadRequestError('Новый срок сдачи уже прошёл. Выберите другой или закройте приём');
      test.load(values);
      app.save(test);
      lib.audit(app, auth, test, 'Изменены даты домашнего теста');
    }
    return { tests: tests.map(lib.testView) };
  }
  const classes = body.groups === undefined ? null : targets(app, auth, body.groups, now);
  const pack = tests[0].getString('pack') || (classes?.length > 1 ? tests[0].id : '');
  const kept = [], removed = [];
  for (const test of tests) {
    const target = classes?.find(entry => entry.group === groupOf(app, test));
    if (classes && !target) { removed.push(test); continue; }
    test.load({ ...values, pack, ...(target ? { recipients: target.recipients } : {}) });
    app.save(test);
    lib.audit(app, auth, test, 'Изменён черновик домашнего теста');
    kept.push(test);
  }
  const present = new Set(tests.map(test => groupOf(app, test)));
  const added = (classes || []).filter(entry => !present.has(entry.group));
  if (added.length) {
    const sample = tests[0];
    const fresh = createPack(app, auth, pack || sample.id, { ...values, source_work: sample.getString('source_work') }, added, lib.json(sample, 'snapshot', {}), 'Домашний тест добавлен ещё одному классу');
    // Единственный прежний класс убрали: набор остаётся за новыми.
    detach(app, fresh);
    kept.push(...fresh);
  }
  if (removed.length) require('./daily_tests_delete_lib.js').remove(app, auth, { ids: removed.map(test => test.id), confirmed: true });
  return { tests: kept.map(lib.testView) };
}

/** Опубликованный, но ещё не открывшийся тест — обратно в черновики. */
function withdraw(app, auth, body, now) {
  const tests = pick(app, auth, body.ids);
  for (const test of tests) {
    if (test.getString('state') !== 'published') throw new BadRequestError('Вернуть в черновики можно только опубликованный тест');
    if (Date.parse(test.getString('opens_at')) <= now) throw new BadRequestError('Тест уже открылся. Его можно закрыть или отменить');
    const assignments = lib.rows(app, 'daily_test_assignments', 'test = {:t}', { t: test.id });
    for (const row of assignments) {
      const touched = row.getString('state') !== 'assigned' || row.getString('credit_kind')
        || ['daily_test_attempts', 'daily_test_events', 'daily_test_uploads'].some(name => lib.rows(app, name, 'assignment = {:a}', { a: row.id }).length)
        || lib.rows(app, 'daily_tests', 'origin_assignment = {:a}', { a: row.id }).length;
      if (touched) throw new BadRequestError('У теста уже есть результаты: ' + row.getString('student_name') + '. Вернуть его в черновики нельзя');
    }
    for (const col of lib.rows(app, 'journal_columns', 'daily_test = {:t}', { t: test.id })) {
      if (lib.rows(app, 'journal_marks', 'col = {:c}', { c: col.id }).length) throw new BadRequestError('В журнале уже есть отметки за этот тест');
      app.delete(col);
    }
    assignments.forEach(row => app.delete(row));
    test.load({ state: 'draft', published_at: '', intake_closed: false });
    app.save(test);
    lib.audit(app, auth, test, 'Домашний тест возвращён в черновики');
  }
  return { tests: tests.map(lib.testView) };
}

/** Закрыть/открыть приём или отменить — у всех классов набора. */
function setState(app, auth, body) {
  const tests = pick(app, auth, body.ids);
  return { tests: tests.map(test => lib.manage(app, auth, body.action === 'pack_cancel'
    ? { action: 'cancel', id: test.id } : { action: 'intake', id: test.id, closed: body.closed }).test) };
}

/** Привычное время класса: им форма заполняет новый тест. */
function schedule(app, auth, body) {
  const series = ensureSeries(app, auth, body.group), value = body.schedule || {};
  const time = /^([01]\d|2[0-3]):[0-5]\d$/;
  if (!Array.isArray(value.weekdays) || value.weekdays.some(day => !Number.isInteger(day) || day < 1 || day > 7) || new Set(value.weekdays).size !== value.weekdays.length
    || !time.test(value.opens_time || '') || !time.test(value.deadline_time || '') || !Number.isInteger(value.deadline_days) || value.deadline_days < 0 || value.deadline_days > 30
    || typeof value.strict !== 'boolean') throw new BadRequestError('Проверьте дни и время');
  if (!value.deadline_days && value.deadline_time <= value.opens_time) throw new BadRequestError('Срок сдачи должен быть позже открытия');
  series.set('schedule', { weekdays: [...value.weekdays].sort(), opens_time: value.opens_time, deadline_time: value.deadline_time,
    deadline_days: value.deadline_days, strict: value.strict, timezone: 'Europe/Moscow' });
  app.save(series);
  lib.audit(app, auth, series, 'Изменено обычное время домашних тестов');
  return { series: lib.seriesView(app, series) };
}

const ACTIONS = { pack_create: createTests, pack_copy: copyTest, pack_edit: edit, pack_withdraw: withdraw, pack_cancel: setState, pack_intake: setState, class_schedule: schedule };
function manage(app, auth, body, now) { return ACTIONS[body.action](app, auth, body, now); }

module.exports = { ACTIONS, manage, targets, items, byPack, createPack, draftPeers, saveContent, detach };
