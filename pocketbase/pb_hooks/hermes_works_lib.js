// Гермес: варианты и копии своих работ (add-variant, replace-task, clone, archive).
// Каждая операция поддерживает save=false (проверка) и идемпотентна при повторе.
const {
  validId, audit, listFolders, checkFolderPath, workFolderPath,
} = require('./hermes_training_lib.js');

const SOURCE = 'Гермес · вариант работы';
const TEACHER = 'https://l.oipav.ru';
const IMAGE_EXTRAS = ['imageSize', 'figurePlacement', 'showFigure'];
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function textField(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function statementKey(value) {
  return value.normalize('NFC').replace(/ё/gi, 'е').replace(/\s+/g, '').toLowerCase();
}

function hashId(prefix, ...parts) {
  return prefix + $security.sha256(parts.join('\n')).slice(0, 14);
}

function ownedWork(app, owner, id) {
  if (!validId(id)) throw new BadRequestError('Некорректный ID работы.');
  const work = app.findRecordById('works', id);
  if (work.getString('owner') !== owner.id) throw new ForbiddenError('Работа принадлежит другому учителю.');
  return work;
}

function jsonValue(record, field, fallback) {
  try {
    const value = JSON.parse(record.getString(field) || 'null');
    return value === null ? fallback : value;
  } catch (_) {
    return fallback;
  }
}

function variantRows(app, workId) {
  return app.findRecordsByFilter('variants', 'work = {:work}', 'number,id', 0, 0, { work: workId });
}

// Порядок задач варианта: order по position, иначе tasks.
function orderEntries(variant) {
  const order = jsonValue(variant, 'order', []);
  if (Array.isArray(order) && order.length) {
    return order.filter(entry => entry && validId(entry.taskId))
      .slice().sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
  }
  return variant.getStringSlice('tasks').map((taskId, position) => ({ taskId, position }));
}

function orderIds(variant) {
  return orderEntries(variant).map(entry => entry.taskId);
}

function usage(app, workId) {
  const sessions = app.findRecordsByFilter('work_sessions', 'work = {:work}', '', 0, 0, { work: workId });
  const byVariant = {};
  let attempts = 0;
  for (const session of sessions) {
    for (const attempt of app.findRecordsByFilter('attempts', 'session = {:session}', '', 0, 0, { session: session.id })) {
      attempts++;
      const variant = attempt.getString('variant');
      if (variant) byVariant[variant] = (byVariant[variant] || 0) + 1;
    }
  }
  return {
    sessions: sessions.length,
    open_sessions: sessions.filter(session => session.getBool('is_open')).length,
    attempts,
    by_variant_id: byVariant,
  };
}

function publicUsage(info, variants) {
  const numbers = Object.fromEntries(variants.map(v => [v.id, v.getInt('number')]));
  const attempts_by_variant = {};
  for (const [id, count] of Object.entries(info.by_variant_id)) {
    attempts_by_variant[String(numbers[id] ?? '?')] = count;
  }
  return { sessions: info.sessions, open_sessions: info.open_sessions, attempts: info.attempts, attempts_by_variant };
}

function workCard(work) {
  return { id: work.id, title: work.getString('title'), link: `${TEACHER}/app/works/${work.id}/edit` };
}

// Элемент плана: ID карточки банка или новая задача {statement_md, answer, solution_md, subtopic}.
function resolveItem(app, row, newId) {
  if (typeof row === 'string') {
    if (!validId(row)) throw new BadRequestError('Некорректный ID задачи.');
    const task = app.findRecordById('tasks', row);
    return { id: row, code: task.getString('code'), new: false };
  }
  const statement = textField(row?.statement_md);
  const answer = textField(row?.answer);
  const solution = textField(row?.solution_md);
  const subtopicId = row?.subtopic;
  if (!statement || !answer || !solution || !validId(subtopicId)) {
    throw new BadRequestError('Для новой задачи нужны условие, ответ, решение и ID подтемы.');
  }
  const subtopic = app.findRecordById('subtopics', subtopicId);
  return {
    id: newId, new: true, statement, answer, solution, subtopic: subtopicId,
    topic: subtopic.getString('topic'), key: statementKey(statement),
  };
}

function checkNewInBank(app, items) {
  const byTopic = new Map();
  for (const item of items.filter(i => i.new)) {
    if (app.findRecordsByFilter('tasks', 'id = {:id}', '', 1, 0, { id: item.id }).length) continue;
    if (!byTopic.has(item.topic)) {
      const bank = new Map();
      for (const task of app.findRecordsByFilter('tasks', 'topic = {:topic}', '', 0, 0, { topic: item.topic })) {
        bank.set(statementKey(task.getString('statement_md')), task.getString('code') || task.id);
      }
      byTopic.set(item.topic, bank);
    }
    const found = byTopic.get(item.topic).get(item.key);
    if (found) throw new BadRequestError(`Новое условие уже есть в банке (${found}).`);
  }
}

function saveNewTasks(app, owner, items) {
  for (const item of items.filter(i => i.new)) {
    const existing = app.findRecordsByFilter('tasks', 'id = {:id}', '', 1, 0, { id: item.id })[0];
    if (existing) {
      item.code = existing.getString('code');
      continue;
    }
    const task = new Record(app.findCollectionByNameOrId('tasks'));
    task.load({
      id: item.id, topic: item.topic, subtopic: [item.subtopic], statement_md: item.statement,
      answer: item.answer, solution_md: item.solution, source: SOURCE, difficulty: 2,
    });
    app.save(task);
    item.code = task.getString('code');
    if (!item.code) throw new BadRequestError('Новой карточке не присвоен код банка.');
    audit(app, owner, task, item.code);
  }
}

function publicItem(item) {
  return { id: item.id, code: item.code || '', new: item.new === true };
}

function addVariant(app, owner, { save, work: workId, expected_variants: expected, items: rows }) {
  if (typeof save !== 'boolean' || !Array.isArray(expected) || !expected.every(Number.isInteger) ||
      !Array.isArray(rows) || !rows.length || rows.length > 40) {
    throw new BadRequestError('Укажите работу, текущие номера вариантов и от 1 до 40 задач.');
  }
  const work = ownedWork(app, owner, workId);
  let variants = variantRows(app, work.id);
  const numbers = variants.map(v => v.getInt('number'));
  const sortedExpected = expected.slice().sort((a, b) => a - b);
  const next = (sortedExpected.length ? Math.max(...sortedExpected) : 0) + 1;
  if (next > 30) throw new BadRequestError('В работе не может быть больше 30 вариантов.');

  const items = rows.map((row, index) => resolveItem(app, row, hashId('t', work.id, 'variant', next, index)));
  const ids = items.map(item => item.id);
  if (new Set(ids).size !== ids.length) throw new BadRequestError('Задача повторяется в новом варианте.');
  const keys = items.filter(item => item.new).map(item => item.key);
  if (new Set(keys).size !== keys.length) throw new BadRequestError('Новые задачи повторяют друг друга.');

  let applied = false;
  if (!same(numbers, sortedExpected)) {
    const created = variants.find(v => v.getInt('number') === next);
    if (created && same(numbers, [...sortedExpected, next]) && same(orderIds(created), ids)) {
      applied = true;
    } else {
      throw new BadRequestError(`Варианты работы изменились: сейчас ${numbers.join(', ') || 'нет вариантов'}. Перечитайте работу.`);
    }
  }
  if (!applied) checkNewInBank(app, items);

  const others = variants.filter(v => v.getInt('number') !== next);
  const warnings = [];
  const shared = [];
  for (const variant of others) {
    const used = new Set(orderIds(variant));
    for (const [index, id] of ids.entries()) {
      if (used.has(id)) shared.push({ position: index + 1, variant: variant.getInt('number'), task: id });
    }
  }
  if (shared.length) warnings.push('Часть задач уже есть в других вариантах этой работы.');
  const lengths = [...new Set(others.map(v => orderIds(v).length))];
  if (lengths.length && !lengths.includes(ids.length)) {
    warnings.push(`В других вариантах ${lengths.join('/')} задач, в новом — ${ids.length}.`);
  }
  const info = usage(app, work.id);
  if (info.open_sessions) {
    warnings.push('Работа выдана: Лемма раздаст новый вариант следующим ученикам, пока число назначений не сравняется.');
  }

  if (save && !applied) {
    saveNewTasks(app, owner, items);
    const variant = new Record(app.findCollectionByNameOrId('variants'));
    variant.load({
      id: hashId('v', work.id, 'variant', next), work: work.id, number: next, tasks: ids,
      order: ids.map((taskId, position) => ({ taskId, position })),
    });
    app.save(variant);
    audit(app, owner, work, `${work.getString('title')}: вариант ${next} (${ids.length} задач)`, 'update');
    variants = variantRows(app, work.id);
  } else if (applied) {
    for (const item of items.filter(i => i.new)) item.code = app.findRecordById('tasks', item.id).getString('code');
  }
  return {
    saved: save, applied: applied || save, owner: owner.id, work: workCard(work),
    variant: { number: next, items: items.map(publicItem) },
    variants: variants.map(v => ({ number: v.getInt('number'), tasks: orderIds(v).length })),
    shared_with_other_variants: shared, warnings, usage: publicUsage(info, variants),
  };
}

function replaceTask(app, owner, { save, work: workId, variant: number, position, before, after }) {
  if (typeof save !== 'boolean' || !Number.isInteger(number) || !Number.isInteger(position) || position < 1 ||
      !validId(before) || after === undefined) {
    throw new BadRequestError('Укажите работу, номер варианта, позицию с единицы, прежнюю и новую задачу.');
  }
  const work = ownedWork(app, owner, workId);
  const variant = variantRows(app, work.id).find(v => v.getInt('number') === number);
  if (!variant) throw new BadRequestError(`В работе нет варианта ${number}.`);
  const statementSeed = typeof after === 'string' ? after : textField(after?.statement_md);
  const item = resolveItem(app, after, hashId('t', work.id, 'replace', number, position, statementSeed));
  if (item.id === before) throw new BadRequestError('Новая задача совпадает с прежней.');

  const entries = orderEntries(variant);
  if (position > entries.length) throw new BadRequestError(`В варианте ${number} только ${entries.length} задач.`);
  const current = entries[position - 1].taskId;
  const applied = current === item.id;
  if (!applied && current !== before) {
    throw new BadRequestError(`На позиции ${position} сейчас другая задача (${current}). Перечитайте работу.`);
  }
  if (!applied && entries.some(entry => entry.taskId === item.id)) {
    throw new BadRequestError('Новая задача уже есть в этом варианте.');
  }
  const info = usage(app, work.id);
  const attempts = info.by_variant_id[variant.id] || 0;
  if (!applied && attempts) {
    throw new ForbiddenError(`По варианту ${number} уже есть попытки (${attempts}). Замена исказит результаты; добавьте новый вариант.`);
  }
  if (!applied) checkNewInBank(app, [item]);

  if (save && !applied) {
    saveNewTasks(app, owner, [item]);
    const order = entries.map((entry, index) => {
      if (index !== position - 1) return { ...entry, position: index };
      const next = { ...entry, taskId: item.id, position: index };
      for (const key of IMAGE_EXTRAS) delete next[key];
      return next;
    });
    variant.set('order', order);
    variant.set('tasks', order.map(entry => entry.taskId));
    app.save(variant);
    audit(app, owner, work, `${work.getString('title')}: вариант ${number}, №${position} ${before} → ${item.id}`, 'update');
  } else if (applied && item.new) {
    item.code = app.findRecordById('tasks', item.id).getString('code');
  }
  const beforeTask = app.findRecordsByFilter('tasks', 'id = {:id}', '', 1, 0, { id: before })[0];
  return {
    saved: save, applied: applied || save, owner: owner.id, work: workCard(work), variant: number, position,
    before: { id: before, code: beforeTask ? beforeTask.getString('code') : '' }, after: publicItem(item),
    usage: publicUsage(info, [variant]),
  };
}

function cloneWork(app, owner, { save, work: workId, title: rawTitle, class: grade, folder }) {
  const title = textField(rawTitle);
  if (typeof save !== 'boolean' || !title || /[\r\n]/.test(title) || Array.from(title).length > 250 ||
      (grade !== undefined && (!Number.isInteger(grade) || grade < 1 || grade > 11))) {
    throw new BadRequestError('Укажите исходную работу, новое название и при необходимости класс 1–11.');
  }
  const source = ownedWork(app, owner, workId);
  const path = folder === undefined ? workFolderPath(source) : folder;
  checkFolderPath(path, true);
  if (path.length && !listFolders(app, owner.id).some(item => same(item, path))) {
    throw new BadRequestError('Папка назначения отсутствует. Сначала создайте её.');
  }
  const id = hashId('w', owner.id, 'clone', source.id, title);
  const sourceVariants = variantRows(app, source.id);
  if (!sourceVariants.length) throw new BadRequestError('У исходной работы нет вариантов.');
  const existing = app.findRecordsByFilter('works', 'id = {:id}', '', 1, 0, { id })[0];
  if (existing && existing.getString('owner') !== owner.id) throw new ForbiddenError('Работа принадлежит другому учителю.');
  const sameTitle = app.findRecordsByFilter('works', 'owner = {:owner} && title = {:title} && id != {:id}', '', 1, 0,
    { owner: owner.id, title, id });
  if (!existing && sameTitle.length) throw new BadRequestError(`Уже есть работа «${title}». Выберите другое название.`);

  const targetGrade = grade === undefined ? source.getInt('class') : grade;
  if (save && !existing) {
    const meta = jsonValue(source, 'import_meta', {});
    const work = new Record(app.findCollectionByNameOrId('works'));
    work.load({
      id, owner: owner.id, title, class: targetGrade, exam_level: source.getString('exam_level'),
      topic: source.getString('topic'), time_limit: source.get('time_limit'), archived: false, show_open: false,
      folder: path[0] || '', folder_path: path.length > 1 ? path : null,
      import_meta: {
        ...(meta.instructions ? { instructions: meta.instructions } : {}),
        ...(meta.hermes_training ? { hermes_training: { board_count: meta.hermes_training.board_count } } : {}),
        hermes_clone: { source: source.id },
      },
    });
    if (targetGrade === source.getInt('class') && source.getString('class_marker')) {
      work.set('class_marker', jsonValue(source, 'class_marker', null));
    }
    app.save(work);
    for (const variant of sourceVariants) {
      const copy = new Record(app.findCollectionByNameOrId('variants'));
      copy.load({
        id: hashId('v', id, 'clone', variant.getInt('number')), work: id, number: variant.getInt('number'),
        tasks: variant.getStringSlice('tasks'), order: jsonValue(variant, 'order', []),
      });
      app.save(copy);
    }
    audit(app, owner, work, `копия работы ${source.getString('title')} (${sourceVariants.length} вар.)`);
  }
  return {
    saved: save, applied: Boolean(existing) || save, owner: owner.id, source: workCard(source),
    work: { id, title, link: `${TEACHER}/app/works/${id}/edit`, class: targetGrade, folder: path },
    variants: sourceVariants.map(v => ({ number: v.getInt('number'), tasks: orderIds(v) })),
  };
}

function archiveWorks(app, owner, { save, works }) {
  if (typeof save !== 'boolean' || !Array.isArray(works) || !works.length || works.length > 100) {
    throw new BadRequestError('Укажите от 1 до 100 работ.');
  }
  const ids = new Set();
  const result = works.map(entry => {
    const { id, archived } = entry || {};
    if (typeof archived !== 'boolean' || ids.has(id)) throw new BadRequestError('Проверьте ID работ и признак archived.');
    ids.add(id);
    const work = ownedWork(app, owner, id);
    const before = work.getBool('archived');
    if (save && before !== archived) {
      work.set('archived', archived);
      app.save(work);
      audit(app, owner, work, `${work.getString('title')}: ${archived ? 'в архив' : 'из архива'}`, 'update');
    }
    const info = usage(app, work.id);
    return { ...workCard(work), before, archived, changed: before !== archived, open_sessions: info.open_sessions };
  });
  return { saved: save, owner: owner.id, works: result };
}

module.exports = { addVariant, replaceTask, cloneWork, archiveWorks, orderIds, ownedWork };
