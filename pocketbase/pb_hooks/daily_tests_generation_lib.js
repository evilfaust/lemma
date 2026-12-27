const lib = require('./daily_tests_lib.js');
const { gradable } = require('./daily_test_answer_lib.js');
const statementKey = text => String(text || '').replace(/\s+/g, ' ').trim().toLowerCase();
const stable = value => Array.isArray(value) ? value.map(stable) : value && typeof value === 'object'
  ? Object.fromEntries(Object.keys(value).sort().map(key => [key, stable(value[key])])) : value;
const GENERATOR_SOURCE = 'Генератор Lemma · ЕГЭ база · ';

/** Задание снимка из задачи банка. */
function bankTask(slot, chosen) {
  const image = chosen.getString('image');
  const text = chosen.getString('statement_md');
  return { ...slot, source_task: chosen.id, statement_md: text, answer: chosen.getString('answer').trim(),
    solution_md: chosen.getString('solution_md'), criteria_md: chosen.getString('criteria_md'), subtopics: chosen.getStringSlice('subtopic'),
    generator: undefined,
    image: image ? '/api/files/' + chosen.collection().id + '/' + chosen.id + '/' + encodeURIComponent(image) : chosen.getString('image_url'),
    show_image: chosen.getBool('has_image') };
}

/** Задание снимка из задачи генератора (проверка — checkGenerated). */
function generatedTask(slot, task) {
  return { ...slot, source_task: '', statement_md: task.statement_md, answer: task.answer.trim(), solution_md: '', criteria_md: '',
    subtopics: task.subtopic, image: '', show_image: false, generator: task.source };
}

function checkGenerated(app, slot, task, number) {
  if (!task || typeof task.statement_md !== 'string' || !task.statement_md.trim() || task.statement_md.length > 100000 || typeof task.answer !== 'string' || !task.answer.trim() || task.answer.length > 500
    || !Array.isArray(task.subtopic) || !task.subtopic.length || typeof task.source !== 'string' || !task.source.startsWith(GENERATOR_SOURCE)
    || task.subtopic.some(id => lib.record(app, 'subtopics', id).getString('topic') !== slot.topic)) throw new BadRequestError('Некорректная сгенерированная задача №' + number);
}

/** Класс серии и его предшественники по prev_group. */
function lineage(app, series) {
  const groups = [], seen = new Set();
  let group = series.getString('group');
  while (group && !seen.has(group)) {
    seen.add(group); groups.push(group);
    group = lib.record(app, 'teaching_groups', group).getString('prev_group');
  }
  return groups;
}

/** Задания недавних тестов классов (все серии, включая черновики). */
function eachHistoryTask(app, seriesList, since, visit) {
  const groups = new Set([].concat(seriesList).flatMap(series => lineage(app, series)));
  for (const groupId of groups) {
    const history = lib.rows(app, 'daily_tests', 'series.group = {:g} && state != "cancelled" && opens_at >= {:since}', { g: groupId, since });
    for (const test of history) for (const variant of lib.json(test, 'snapshot', {}).variants || []) for (const task of variant.tasks) visit(task, test);
  }
}

/**
 * План по номерам (этап 2 «Собрать неделю»): у номера — подтемы (пусто = весь
 * номер) и, для базы, генератор. Темы — действующие темы экзамена по номерам.
 */
function planSlots(app, examType, plan) {
  const exam = examType === 'base' ? 'ege_base' : 'ege_profile', size = examType === 'base' ? 21 : 20;
  if (!plan || typeof plan !== 'object' || Array.isArray(plan)) throw new BadRequestError('Некорректный план номеров');
  const keys = Object.keys(plan);
  if (keys.some(key => !/^\d{1,2}$/.test(key) || Number(key) < 1 || Number(key) > size)) throw new BadRequestError('В плане неверный номер задания');
  const topics = lib.rows(app, 'topics', 'exam_type = {:e}', { e: exam })
    .filter(topic => !topic.getBool('archived') && topic.getInt('ege_number') >= 1 && topic.getInt('ege_number') <= size)
    .sort((a, b) => a.getInt('order') - b.getInt('order'));
  const byNumber = {};
  for (const topic of topics) byNumber[topic.getInt('ege_number')] = byNumber[topic.getInt('ege_number')] || topic;
  const normalized = {};
  const slots = Array.from({ length: size }, (_, index) => {
    const number = index + 1, topic = byNumber[number];
    if (!topic) throw new BadRequestError('В банке нет темы задания №' + number);
    const entry = plan[number] || {};
    if (typeof entry !== 'object' || Array.isArray(entry)) throw new BadRequestError('Некорректный план №' + number);
    const subtopics = entry.subtopics === undefined ? [] : entry.subtopics;
    if (!Array.isArray(subtopics) || subtopics.length > 50 || subtopics.some(id => typeof id !== 'string' || !/^[a-z0-9]{15}$/.test(id))) throw new BadRequestError('Некорректные подтемы №' + number);
    const unique = [...new Set(subtopics)].sort();
    if (unique.some(id => lib.record(app, 'subtopics', id).getString('topic') !== topic.id)) throw new BadRequestError('Подтема не относится к заданию №' + number);
    const generator = entry.generator || '';
    if (typeof generator !== 'string' || generator.length > 80 || (generator && !/^[A-Za-z0-9_.:-]+$/.test(generator))) throw new BadRequestError('Некорректный генератор №' + number);
    if (unique.length || generator) normalized[number] = { ...(unique.length ? { subtopics: unique } : {}), ...(generator ? { generator } : {}) };
    const manual = examType === 'profile' && number >= 14;
    return { key: String(number), source_task: '', number, topic: topic.id, subtopics: unique,
      response_type: manual ? 'written' : 'short', grading_mode: manual ? 'manual' : 'auto',
      max_score: manual ? ({ 14: 2, 15: 3, 16: 2, 17: 2, 18: 3, 19: 4, 20: 4 }[number]) : 1 };
  });
  return { slots, plan: normalized };
}

/**
 * Подбор недели. `series` — один класс (прежний контракт), `groups` —
 * [{id, recipients}]: один и тот же состав нескольким классам, id теста формы
 * становится `pack`, повторы исключаются по истории всех классов.
 */
function generateWeek(app, auth, body, now) {
  const pack = body.groups === undefined ? null : require('./daily_tests_pack_lib.js');
  const targets = pack ? pack.targets(app, auth, body.groups, now) : [{ series: lib.seriesAccess(app, auth, body.series) }];
  const series = targets[0].series;
  if (series.getString('state') !== 'active') throw new BadRequestError('Серия находится в архиве');
  if (pack && body.plan === undefined) throw new BadRequestError('Укажите план номеров');
  const examType = series.getString('exam_type');
  const planMode = body.plan !== undefined;
  if (planMode && body.template) throw new BadRequestError('Укажите план номеров или работу-образец, но не оба');
  const count = planMode ? (body.variants_count ?? 1) : body.variants_count;
  const days = body.avoid_days;
  if (!Number.isInteger(count) || count < 1 || count > 10 || !Number.isInteger(days) || days < 0 || days > 365
    || !Array.isArray(body.items) || !body.items.length || body.items.length > 6) {
    throw new BadRequestError('Укажите 1–6 тестов, 1–10 вариантов и период исключения повторов 0–365 дней');
  }
  const items = body.items.map(item => {
    if (typeof item.id !== 'string' || !/^[a-z0-9]{15}$/.test(item.id)) throw new BadRequestError('Некорректный идентификатор пакета');
    const opens_at = lib.date(item.opens_at), deadline = lib.date(item.deadline);
    if (Date.parse(deadline) <= Date.parse(opens_at)) throw new BadRequestError('Срок сдачи должен быть позже открытия');
    const recipients = pack ? null : lib.recipients(app, auth, series, item.recipients, now);
    return { id: item.id, title: lib.title(item.title), opens_at, deadline, strict_deadline: !!item.strict_deadline,
      ...(recipients === null ? {} : { recipients }) };
  });
  if (new Set(items.map(item => item.id)).size !== items.length) throw new BadRequestError('В пакете повторяется идентификатор теста');
  const generated = body.generated || {};
  if (typeof generated !== 'object' || Array.isArray(generated)) throw new BadRequestError('Некорректные задачи генератора');
  // В режиме плана подтемы задаёт сам план, сложность не ограничивается.
  const planned = planMode ? planSlots(app, examType, body.plan) : null;
  const sameDifficulty = !planMode && !!body.same_difficulty;
  const sameSubtopics = planMode || !!body.same_subtopics;
  const request = planMode
    ? { plan: planned.plan, count, days, items, ...(pack ? { groups: targets.map(({ group, recipients }) => ({ group, recipients })) } : {}), ...(body.avoid_models ? { avoid_models: true } : {}), ...(Object.keys(generated).length ? { generated } : {}) }
    : { template: body.template, count, days, same_difficulty: sameDifficulty, same_subtopics: sameSubtopics, items, ...(body.avoid_models ? { avoid_models: true } : {}), ...(Object.keys(generated).length ? { generated } : {}) };
  const existing = pack ? [] : lib.rows(app, 'daily_tests', 'series = {:s}', { s: series.id });
  const saved = pack ? items.flatMap(item => { const rows = pack.byPack(app, item.id); return rows.length ? rows : [undefined]; }) : items.map(item => existing.find(test => test.id === item.id));
  if (saved.some(Boolean)) {
    if (!saved.every(test => test && JSON.stringify(stable(lib.json(test, 'snapshot', {}).generation?.request)) === JSON.stringify(stable(request)))) {
      throw new BadRequestError('Этот пакет уже сохранён с другими настройками. Обновите расписание');
    }
    return { tests: saved.map(lib.testView), generation: lib.json(saved[0], 'snapshot', {}).generation.report };
  }
  const template = planMode ? null : lib.buildSnapshot(app, auth, body.template, examType);
  const earliest = Math.min(...items.map(item => Date.parse(item.opens_at)));
  const since = new Date(earliest - days * 86400000).toISOString();
  const ids = new Set(), texts = new Set(), models = new Set(), subtopics = {};
  const modelKey = require('./daily_tests_extended_lib.js').modelKey;
  const remember = task => {
    ids.add(task.source_task); texts.add(statementKey(task.statement_md)); models.add(modelKey(task.statement_md));
    for (const id of task.subtopics?.length ? task.subtopics : ['_']) subtopics[id] = (subtopics[id] || 0) + 1;
  };
  // История классов и их предшественников, в том числе других серий.
  if (days) eachHistoryTask(app, targets.map(target => target.series), since, remember);
  const required = count * items.length;
  const sourceTasks = planMode ? planned.slots : template.variants[0].tasks;
  const generatedNumbers = new Set(Object.keys(generated).map(Number));
  if (generatedNumbers.size && examType !== 'base') throw new BadRequestError('Математические генераторы доступны для базы');
  if ([...generatedNumbers].some(n => !sourceTasks.some(t => t.number === n))) throw new BadRequestError('Неверный номер генерации');
  for (const number of generatedNumbers) {
    const slot = sourceTasks.find(t => t.number === number);
    const original = sameDifficulty ? lib.record(app, 'tasks', slot.source_task) : null;
    const tasks = generated[number];
    if (!Array.isArray(tasks) || tasks.length !== required) throw new BadRequestError('Неполный пакет генерации');
    for (const task of tasks) {
      checkGenerated(app, slot, task, number);
      if (original && String(task.difficulty || '') !== original.getString('difficulty')) throw new BadRequestError('№' + number + ': сложность генератора отличается от образца. Измените ограничение сложности');
      if (sameSubtopics && slot.subtopics.length && !task.subtopic.some(id => slot.subtopics.includes(id))) throw new BadRequestError('№' + number + ': генератор не соответствует подтеме образца');
      if (texts.has(statementKey(task.statement_md)) || (body.avoid_models && !pack && models.has(modelKey(task.statement_md)))) throw new BadRequestError('№' + number + ': генератор повторил недавнее условие или модель. Соберите пакет заново');
      remember({ ...task, source_task: '', subtopics: task.subtopic });
    }
  }
  // «Другие типы задач» у набора — пожелание: где разных сюжетов в банке не
  // хватает, номер берётся без этого условия, а не срывает подбор недели.
  const loose = new Set();
  const repeats = (slot, text) => body.avoid_models && !loose.has(slot.number) && models.has(modelKey(text));
  const poolOf = slot => {
    if (generatedNumbers.has(slot.number)) return [];
    const original = sameDifficulty ? lib.record(app, 'tasks', slot.source_task) : null;
    const distinct = new Set();
    const pool = lib.rows(app, 'tasks', 'topic = {:t}', { t: slot.topic }).filter(task => {
      const text = statementKey(task.getString('statement_md'));
      if (!text || (slot.grading_mode !== 'manual' && !gradable(task.getString('answer'))) || ids.has(task.id) || texts.has(text) || distinct.has(text) || repeats(slot, task.getString('statement_md'))) return false;
      if (original && task.getString('difficulty') !== original.getString('difficulty')) return false;
      if (sameSubtopics && slot.subtopics.length && !task.getStringSlice('subtopic').some(id => slot.subtopics.includes(id))) return false;
      distinct.add(text); return true;
    }).map(task => ({ row: task, id: task.id, key: statementKey(task.getString('statement_md')), subtopics: task.getStringSlice('subtopic') }));
    // Разные условия одного типа считаются одним сюжетом.
    const kinds = pack && body.avoid_models && !loose.has(slot.number) ? new Set(pool.map(task => modelKey(task.row.getString('statement_md')))).size : required;
    if (kinds < required) { loose.add(slot.number); return poolOf(slot); }
    if (pool.length < required) throw new BadRequestError(planMode
      ? `№${slot.number}: после исключения повторов доступно ${pool.length} задач, нужно ${required}. Добавьте подтемы, уменьшите период без повторов или выберите генератор`
      : `№${slot.number}: после исключения повторов доступно ${pool.length} задач, нужно ${required}. Измените фильтры, период или число вариантов`);
    for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
    return pool;
  };
  const pools = sourceTasks.map(poolOf);
  const score = task => Math.min(...(task.subtopics.length ? task.subtopics : ['_']).map(id => subtopics[id] || 0));
  const sourceTitle = planMode ? 'Подбор по номерам' : template.source_title;
  const snapshots = items.map(() => ({ version: 1, exam_type: examType, source_title: sourceTitle, variants: [], content_revision: 0 }));
  snapshots.forEach((snapshot, testIndex) => {
    for (let number = 1; number <= count; number++) {
      const tasks = sourceTasks.map((slot, index) => {
        if (generatedNumbers.has(slot.number)) {
          return generatedTask(slot, generated[slot.number][testIndex * count + number - 1]);
        }
        const pool = pools[index];
        // Пробелы/подтемы кэшируются один раз. Не обходить все 21 пула и
        // не вызывать Go-getters при каждом сравнении кандидатов.
        const best = () => {
          let bestIndex = -1, bestScore = Infinity;
          for (let i = 0; i < pool.length; i++) {
            if (ids.has(pool[i].id) || texts.has(pool[i].key) || repeats(slot, pool[i].row.getString('statement_md'))) continue;
            const value = score(pool[i]);
            if (value < bestScore) { bestIndex = i; bestScore = value; }
          }
          return bestIndex;
        };
        let bestIndex = best();
        // Сюжет мог уйти соседнему номеру.
        if (bestIndex < 0 && pack && body.avoid_models) { loose.add(slot.number); bestIndex = best(); }
        if (bestIndex < 0) throw new BadRequestError(`№${slot.number}: не хватает различных условий для всего пакета. Уменьшите число вариантов`);
        const task = bankTask(slot, pool.splice(bestIndex, 1)[0].row);
        remember(task);
        return task;
      });
      snapshot.variants.push({ number, tasks });
    }
  });
  const report = { tests: items.length, variants_per_test: count, tasks: required * sourceTasks.length, generated_tasks: generatedNumbers.size * required, avoid_models: !!body.avoid_models, avoided_days: days,
    excluded_task_ids: Math.max(0, ids.size - required * (sourceTasks.length - generatedNumbers.size)), distinct_conditions: true, ...(planMode ? { mode: 'plan' } : {}) };
  let sequence = existing.reduce((max, test) => Math.max(max, test.getInt('sequence')), 0);
  const tests = items.flatMap((item, index) => {
    snapshots[index].generation = { request, report, generated_at: new Date(now).toISOString() };
    if (pack) {
      const { id, ...values } = item;
      return pack.createPack(app, auth, id, values, targets, snapshots[index], 'Собран домашний тест: без повторов за ' + days + ' дней').map(lib.testView);
    }
    const test = lib.create(app, 'daily_tests', { ...item, series: series.id, source_work: planMode ? '' : body.template,
      sequence: ++sequence, state: 'draft', snapshot: snapshots[index] });
    lib.audit(app, auth, test, planMode
      ? 'Собран ЕДТ по номерам: без повторов за ' + days + ' дней'
      : 'Собран ЕДТ из банка: ' + count + ' вариантов, без повторов за ' + days + ' дней');
    return lib.testView(test);
  });
  return { tests, generation: report };
}
module.exports = { generateWeek, statementKey, bankTask, generatedTask, checkGenerated, eachHistoryTask, planSlots };
