const lib = require('./daily_tests_lib.js');
const statementKey = text => String(text || '').replace(/\s+/g, ' ').trim().toLowerCase();
const stable = value => Array.isArray(value) ? value.map(stable) : value && typeof value === 'object'
  ? Object.fromEntries(Object.keys(value).sort().map(key => [key, stable(value[key])])) : value;

function generateWeek(app, auth, body, now) {
  const series = lib.seriesAccess(app, auth, body.series);
  if (series.getString('state') !== 'active') throw new BadRequestError('Серия находится в архиве');
  const count = body.variants_count;
  const days = body.avoid_days;
  if (!Number.isInteger(count) || count < 1 || count > 10 || !Number.isInteger(days) || days < 0 || days > 365
    || !Array.isArray(body.items) || !body.items.length || body.items.length > 6) {
    throw new BadRequestError('Укажите 1–6 тестов, 1–10 вариантов и период исключения повторов 0–365 дней');
  }
  const items = body.items.map(item => {
    if (typeof item.id !== 'string' || !/^[a-z0-9]{15}$/.test(item.id)) throw new BadRequestError('Некорректный идентификатор пакета');
    const opens_at = lib.date(item.opens_at), deadline = lib.date(item.deadline);
    if (Date.parse(deadline) <= Date.parse(opens_at)) throw new BadRequestError('Срок сдачи должен быть позже открытия');
    const recipients = lib.recipients(app, auth, series, item.recipients, now);
    return { id: item.id, title: lib.title(item.title), opens_at, deadline, strict_deadline: !!item.strict_deadline,
      ...(recipients === null ? {} : { recipients }) };
  });
  if (new Set(items.map(item => item.id)).size !== items.length) throw new BadRequestError('В пакете повторяется идентификатор теста');
  const generated = body.generated || {};
  if (typeof generated !== 'object' || Array.isArray(generated)) throw new BadRequestError('Некорректные задачи генератора');
  const request = { template: body.template, count, days, same_difficulty: !!body.same_difficulty, same_subtopics: !!body.same_subtopics, items, ...(body.avoid_models ? { avoid_models: true } : {}), ...(Object.keys(generated).length ? { generated } : {}) };
  const existing = lib.rows(app, 'daily_tests', 'series = {:s}', { s: series.id });
  const saved = items.map(item => existing.find(test => test.id === item.id));
  if (saved.some(Boolean)) {
    if (!saved.every(test => test && JSON.stringify(stable(lib.json(test, 'snapshot', {}).generation?.request)) === JSON.stringify(stable(request)))) {
      throw new BadRequestError('Этот пакет уже сохранён с другими настройками. Обновите расписание');
    }
    return { tests: saved.map(lib.testView), generation: lib.json(saved[0], 'snapshot', {}).generation.report };
  }
  const template = lib.buildSnapshot(app, auth, body.template, series.getString('exam_type'));
  // История всего класса и его предшественников, в том числе других серий.
  const groups = [], seen = new Set();
  let group = series.getString('group');
  while (group && !seen.has(group)) {
    seen.add(group); groups.push(group);
    group = lib.record(app, 'teaching_groups', group).getString('prev_group');
  }
  const earliest = Math.min(...items.map(item => Date.parse(item.opens_at)));
  const since = new Date(earliest - days * 86400000).toISOString();
  const ids = new Set(), texts = new Set(), models = new Set(), subtopics = {};
  const modelKey = require('./daily_tests_extended_lib.js').modelKey;
  const remember = task => {
    ids.add(task.source_task); texts.add(statementKey(task.statement_md)); models.add(modelKey(task.statement_md));
    for (const id of task.subtopics?.length ? task.subtopics : ['_']) subtopics[id] = (subtopics[id] || 0) + 1;
  };
  if (days) for (const groupId of groups) {
    const history = lib.rows(app, 'daily_tests', 'series.group = {:g} && state != "cancelled" && opens_at >= {:since}', { g: groupId, since });
    for (const test of history) for (const variant of lib.json(test, 'snapshot', {}).variants || []) for (const task of variant.tasks) remember(task);
  }
  const required = count * items.length;
  const sourceTasks = template.variants[0].tasks;
  const generatedNumbers = new Set(Object.keys(generated).map(Number));
  if (generatedNumbers.size && series.getString('exam_type') !== 'base') throw new BadRequestError('Математические генераторы доступны для базы');
  if ([...generatedNumbers].some(n => !sourceTasks.some(t => t.number === n))) throw new BadRequestError('Неверный номер генерации');
  for (const number of generatedNumbers) {
    const slot = sourceTasks.find(t => t.number === number);
    const original = lib.record(app, 'tasks', slot.source_task);
    const tasks = generated[number];
    if (!Array.isArray(tasks) || tasks.length !== required) throw new BadRequestError('Неполный пакет генерации');
    for (const task of tasks) {
      if (!task || typeof task.statement_md !== 'string' || !task.statement_md.trim() || task.statement_md.length > 100000 || typeof task.answer !== 'string' || !task.answer.trim() || task.answer.length > 500
        || !Array.isArray(task.subtopic) || !task.subtopic.length || (typeof task.source !== 'string' || !task.source.startsWith('Генератор Lemma · ЕГЭ база · '))
        || task.subtopic.some(id => lib.record(app, 'subtopics', id).getString('topic') !== slot.topic)) throw new BadRequestError('Некорректная сгенерированная задача №' + number);
      if (body.same_difficulty && String(task.difficulty || '') !== original.getString('difficulty')) throw new BadRequestError('№' + number + ': сложность генератора отличается от образца. Измените ограничение сложности');
      if (body.same_subtopics && slot.subtopics.length && !task.subtopic.some(id => slot.subtopics.includes(id))) throw new BadRequestError('№' + number + ': генератор не соответствует подтеме образца');
      if (texts.has(statementKey(task.statement_md)) || (body.avoid_models && models.has(modelKey(task.statement_md)))) throw new BadRequestError('№' + number + ': генератор повторил недавнее условие или модель. Соберите пакет заново');
      remember({ ...task, source_task: '', subtopics: task.subtopic });
    }
  }
  const pools = sourceTasks.map(slot => {
    if (generatedNumbers.has(slot.number)) return [];
    const original = lib.record(app, 'tasks', slot.source_task);
    const distinct = new Set();
    const pool = lib.rows(app, 'tasks', 'topic = {:t}', { t: slot.topic }).filter(task => {
      const text = statementKey(task.getString('statement_md'));
      if (!text || (!task.getString('answer').trim() && slot.grading_mode !== 'manual') || ids.has(task.id) || texts.has(text) || distinct.has(text) || (body.avoid_models && models.has(modelKey(task.getString('statement_md'))))) return false;
      if (body.same_difficulty && task.getString('difficulty') !== original.getString('difficulty')) return false;
      if (body.same_subtopics && slot.subtopics.length && !task.getStringSlice('subtopic').some(id => slot.subtopics.includes(id))) return false;
      distinct.add(text); return true;
    }).map(task => ({ row: task, id: task.id, key: statementKey(task.getString('statement_md')), subtopics: task.getStringSlice('subtopic') }));
    if (pool.length < required) throw new BadRequestError(`№${slot.number}: после исключения повторов доступно ${pool.length} задач, нужно ${required}. Измените фильтры, период или число вариантов`);
    for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
    return pool;
  });
  const score = task => Math.min(...(task.subtopics.length ? task.subtopics : ['_']).map(id => subtopics[id] || 0));
  const snapshots = items.map(() => ({ version: 1, exam_type: series.getString('exam_type'), source_title: template.source_title, variants: [] }));
  snapshots.forEach((snapshot, testIndex) => {
    for (let number = 1; number <= count; number++) {
      const tasks = sourceTasks.map((slot, index) => {
        if (generatedNumbers.has(slot.number)) {
          const task = generated[slot.number][testIndex * count + number - 1];
          return { ...slot, source_task: '', statement_md: task.statement_md, answer: task.answer, subtopics: task.subtopic, image: '', show_image: false, generator: task.source };
        }
        const pool = pools[index];
        // Пробелы/подтемы кэшируются один раз. Не обходить все 21 пула и
        // не вызывать Go-getters при каждом сравнении кандидатов.
        let bestIndex = -1, bestScore = Infinity;
        for (let i = 0; i < pool.length; i++) {
          if (ids.has(pool[i].id) || texts.has(pool[i].key) || (body.avoid_models && models.has(modelKey(pool[i].row.getString('statement_md'))))) continue;
          const value = score(pool[i]);
          if (value < bestScore) { bestIndex = i; bestScore = value; }
        }
        if (bestIndex < 0) throw new BadRequestError(`№${slot.number}: не хватает различных условий для всего пакета. Уменьшите число вариантов`);
        const chosen = pool.splice(bestIndex, 1)[0].row;
        const image = chosen.getString('image');
        const text = chosen.getString('statement_md');
        const task = { ...slot, source_task: chosen.id, statement_md: text, answer: chosen.getString('answer').trim(),
          solution_md: chosen.getString('solution_md'), criteria_md: chosen.getString('criteria_md'), subtopics: chosen.getStringSlice('subtopic'),
          answer_kind: (series.getString('exam_type') === 'base' && [7, 11].includes(slot.number)) || /последовательност[ьи].{0,30}цифр|набор.{0,20}цифр/i.test(text) ? 'sequence' : 'numeric',
          image: image ? '/api/files/' + chosen.collection().id + '/' + chosen.id + '/' + encodeURIComponent(image) : chosen.getString('image_url'),
          show_image: chosen.getBool('has_image') };
        remember(task);
        return task;
      });
      snapshot.variants.push({ number, tasks });
    }
  });
  const report = { tests: items.length, variants_per_test: count, tasks: required * sourceTasks.length, generated_tasks: generatedNumbers.size * required, avoid_models: !!body.avoid_models, avoided_days: days,
    excluded_task_ids: Math.max(0, ids.size - required * (sourceTasks.length - generatedNumbers.size)), distinct_conditions: true };
  let sequence = existing.reduce((max, test) => Math.max(max, test.getInt('sequence')), 0);
  const tests = items.map((item, index) => {
    snapshots[index].generation = { request, report, generated_at: new Date(now).toISOString() };
    const test = lib.create(app, 'daily_tests', { ...item, series: series.id, source_work: body.template,
      sequence: ++sequence, state: 'draft', snapshot: snapshots[index] });
    lib.audit(app, auth, test, 'Собран ЕДТ из банка: ' + count + ' вариантов, без повторов за ' + days + ' дней');
    return lib.testView(test);
  });
  return { tests, generation: report };
}
module.exports = { generateWeek, statementKey };
