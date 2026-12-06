const {
  validId, audit, listFolders, checkFolderPath, workFolderPath,
} = require('./hermes_training_lib.js');
const { viewOfSessionLink } = require('./lessons_feed_lib.js');

const owned = 'owner = {:owner}';
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const inFolder = (path, prefix) => prefix.every((name, index) => name === path[index]);

function ownedRecord(app, collection, id, owner) {
  if (!validId(id)) throw new BadRequestError('Некорректный идентификатор записи.');
  const row = app.findRecordById(collection, id);
  if (row.getString('owner') !== owner.id) throw new ForbiddenError('Запись принадлежит другому учителю.');
  return row;
}

function setWorkFolder(app, owner, work, path) {
  work.set('folder', path[0] || '');
  work.set('folder_path', path.length > 1 ? path : null);
  app.save(work);
  audit(app, owner, work, work.getString('title') + ' → ' + (path.join(' › ') || 'Без папки'), 'update');
}

function workLocations(app, owner, ids) {
  const values = typeof ids === 'string' ? ids.split(',') : [];
  if (!values.length || values.length > 100) throw new BadRequestError('Укажите от 1 до 100 идентификаторов работ.');
  return values.map(id => {
    const work = ownedRecord(app, 'works', id, owner);
    return { id, folder: workFolderPath(work), show_open: work.getBool('show_open') };
  });
}

function moveWorks(app, owner, { save, to, works }) {
  checkFolderPath(to, true);
  if (typeof save !== 'boolean' || !Array.isArray(works) || !works.length || works.length > 100) {
    throw new BadRequestError('Укажите от 1 до 100 работ для перемещения.');
  }
  if (to.length && !listFolders(app, owner.id).some(path => same(path, to))) {
    throw new BadRequestError('Папка назначения отсутствует. Сначала создайте её.');
  }
  const ids = new Set();
  const result = works.map(entry => {
    const { id, before } = entry || {};
    checkFolderPath(before, true);
    if (ids.has(id)) throw new BadRequestError('В списке повторяется работа.');
    ids.add(id);
    const work = ownedRecord(app, 'works', id, owner);
    const path = workFolderPath(work);
    if (!same(path, before) && !same(path, to)) {
      throw new BadRequestError('Работа ' + id + ' уже в другой папке. Обновите список.');
    }
    if (save && !same(path, to)) setWorkFolder(app, owner, work, to);
    return { id, title: work.getString('title'), before, folder: to };
  });
  return { saved: save, works: result };
}

function folderBranch(app, owner, from, includeUnowned) {
  const records = app.findRecordsByFilter('work_folders', owned, 'id', 0, 0, { owner: owner.id });
  const folders = records.map(row => ({ row, from: JSON.parse(row.getString('path')) }));
  const scope = includeUnowned ? `(${owned} || owner = '')` : owned;
  const works = app.findRecordsByFilter('works', scope + ' && folder = {:root}', 'id', 0, 0,
    { owner: owner.id, root: from[0] })
    .map(row => ({ row, from: workFolderPath(row) }));
  const movedFolders = folders.filter(item => inFolder(item.from, from));
  const movedWorks = works.filter(item => inFolder(item.from, from));
  if (!movedFolders.length && !movedWorks.length) {
    throw new BadRequestError('Исходная папка отсутствует. Перечитайте дерево папок.');
  }
  return { movedFolders, movedWorks };
}

function moveFolder(app, owner, { save, from, to }, { includeUnowned = false, hermes = true } = {}) {
  checkFolderPath(from);
  checkFolderPath(to);
  if (typeof save !== 'boolean' || inFolder(to, from)) {
    throw new BadRequestError('Укажите другой путь вне переносимой ветки.');
  }
  const { movedFolders, movedWorks } = folderBranch(app, owner, from, includeUnowned);
  const paths = listFolders(app, owner.id, hermes || includeUnowned);
  const exists = path => paths.some(actual => same(path, actual));
  if (hermes) {
    const unowned = app.findRecordsByFilter('works', "owner = '' && folder = {:root}", '', 0, 0, { root: from[0] });
    if (unowned.some(work => inFolder(workFolderPath(work), from))) {
      throw new BadRequestError('В исходной ветке есть работы без владельца. Проверьте их в Лемме.');
    }
  }
  if (exists(to)) throw new BadRequestError('Папка назначения уже существует.');
  if (to.length > 1 && !exists(to.slice(0, -1))) throw new BadRequestError('Родительская папка назначения отсутствует.');
  const changes = [...movedFolders, ...movedWorks];
  for (const item of changes) {
    item.to = to.concat(item.from.slice(from.length));
    checkFolderPath(item.to);
  }
  if (save) {
    for (const { row, from, to } of movedFolders) {
      row.set('path', JSON.stringify(to));
      app.save(row);
      audit(app, owner, row, from.join(' › ') + ' → ' + to.join(' › '), 'update');
    }
    for (const { row, to } of movedWorks) setWorkFolder(app, owner, row, to);
  }
  return {
    saved: save, from, to,
    folders: movedFolders.map(item => ({ before: item.from, after: item.to })),
    works: movedWorks.map(item => ({ id: item.row.id, folder: item.to })),
  };
}

function deleteFolder(app, owner, path, includeUnowned) {
  checkFolderPath(path);
  const { movedFolders, movedWorks } = folderBranch(app, owner, path, includeUnowned);
  const parent = path.slice(0, -1);
  for (const { row } of movedWorks) setWorkFolder(app, owner, row, parent);
  for (const { row, from } of movedFolders) {
    app.delete(row);
    audit(app, owner, row, from.join(' › '), 'delete');
  }
  return { from: path, to: parent, works: movedWorks.map(({ row }) => ({ id: row.id, folder: parent })) };
}

function groupSummary(group) {
  return {
    id: group.id, name: group.getString('name'), year: group.getString('year'),
    student_schedule: group.getBool('student_schedule'),
  };
}

function listGroups(app, owner) {
  return app.findRecordsByFilter('teaching_groups', owned + ' && archived = false && completed = false',
    'name,id', 0, 0, { owner: owner.id }).map(groupSummary);
}

function dayStart(day) {
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) {
    throw new BadRequestError('Укажите дату по Москве в формате ГГГГ-ММ-ДД.');
  }
  const calendar = new Date(day + 'T00:00:00Z');
  if (!Number.isFinite(calendar.getTime()) || calendar.toISOString().slice(0, 10) !== day) {
    throw new BadRequestError('Некорректная дата.');
  }
  return new Date(day + 'T00:00:00+03:00').getTime();
}

function pbDate(value) {
  return new Date(value).toISOString().replace('T', ' ');
}

function lessonSummary(row) {
  return {
    id: row.id, group: row.getString('group'), title: row.getString('title'),
    date_plan: row.getString('date_plan'), date_fact: row.getString('date_fact'),
    status: row.getString('status'), note_md: row.getString('note_md'),
    time_slot: row.getString('time_slot'), updated: row.getString('updated'),
    hidden_from_students: row.getBool('hidden_from_students'),
    materials: JSON.parse(row.getString('materials') || 'null') || [],
  };
}

function getLessons(app, owner, { id, day, group }) {
  if (id) return lessonSummary(ownedRecord(app, 'lessons', id, owner));
  if (group) ownedRecord(app, 'teaching_groups', group, owner);
  const start = dayStart(day);
  const filter = owned + ' && date_plan >= {:start} && date_plan < {:end}' + (group ? ' && group = {:group}' : '');
  return app.findRecordsByFilter('lessons', filter, 'date_plan,id', 0, 0, {
    owner: owner.id, start: pbDate(start), end: pbDate(start + 86400000), group: group || '',
  }).map(lessonSummary);
}

function lessonChanges(app, owner, changes) {
  if (!changes || typeof changes !== 'object' || Array.isArray(changes)) {
    throw new BadRequestError('Поле changes должно быть объектом.');
  }
  const next = {};
  for (const [field, value] of Object.entries(changes)) {
    switch (field) {
      case 'title':
      case 'note_md':
      case 'time_slot':
        if (typeof value !== 'string') throw new BadRequestError('Строковое поле: ' + field);
        next[field] = value;
        break;
      case 'status':
        if (!['planned', 'done', 'cancelled'].includes(value)) throw new BadRequestError('Некорректный статус урока.');
        next[field] = value;
        break;
      case 'hidden_from_students':
        if (typeof value !== 'boolean') throw new BadRequestError('Укажите, скрыт ли урок от учеников.');
        next[field] = value;
        break;
      case 'group':
        if (value !== '') ownedRecord(app, 'teaching_groups', value, owner);
        next[field] = value;
        break;
      case 'date_plan':
      case 'date_fact':
        if (field === 'date_fact' && value === '') {
          next[field] = '';
          break;
        }
        if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?(?:Z|[+-]\d\d:\d\d)$/.test(value)
          || !Number.isFinite(Date.parse(value))) {
          throw new BadRequestError('Укажите дату, время и часовой пояс для ' + field + '.');
        }
        dayStart(value.slice(0, 10));
        next[field] = pbDate(value);
        break;
      default:
        throw new BadRequestError('Недоступное поле урока: ' + field);
    }
  }
  return next;
}

function existingWorkItem(app, item) {
  if (item?.type === 'work') return { id: item.id, mode: item.deliver };
  if (item?.type === 'work_view') return { id: item.id, mode: 'show' };
  if (item?.type !== 'session') return null;
  const view = viewOfSessionLink(item);
  if (view) return view.type === 'work_view' ? { id: view.id, mode: 'show' } : null;
  const sessionId = validId(item.id) ? item.id : /\/s\/([a-z0-9]{15})(?:[/?#]|$)/i.exec(String(item.id || ''))?.[1];
  if (!sessionId) return null;
  const session = app.findRecordsByFilter('work_sessions', 'id = {:id}', '', 1, 0, { id: sessionId })[0];
  return session ? { id: session.getString('work'), mode: 'online' } : null;
}

function lessonWorks(app, owner, materials, requests) {
  if (!Array.isArray(requests) || requests.length > 100) throw new BadRequestError('Укажите до 100 работ.');
  const positions = new Map();
  for (const [index, item] of materials.entries()) {
    const work = existingWorkItem(app, item);
    if (!work?.id) continue;
    if (!positions.has(work.id)) positions.set(work.id, []);
    positions.get(work.id).push({ index, mode: work.mode });
  }
  const ids = new Set();
  return requests.map(entry => {
    const { id, mode } = entry || {};
    if (!['private', 'show'].includes(mode) || ids.has(id)) {
      throw new BadRequestError('Укажите уникальные работы и режим private или show.');
    }
    ids.add(id);
    const work = ownedRecord(app, 'works', id, owner);
    const matches = positions.get(id) || [];
    if (matches.length > 1 || matches.some(hit => hit.mode && hit.mode !== 'show')) {
      throw new BadRequestError('У работы ' + id + ' уже есть выдача или несколько пунктов в уроке.');
    }
    const index = matches[0]?.index ?? materials.length;
    const item = { ...materials[index], type: 'work', id, title: work.getString('title') };
    delete item.session;
    if (mode === 'show') {
      item.deliver = 'show';
      if (item.visible === false) delete item.visible;
    } else {
      delete item.deliver;
    }
    materials[index] = item;
    return { work, mode };
  });
}

function editLesson(app, owner, { save, id, expected_updated, changes = {}, works = [] }) {
  if (typeof save !== 'boolean') throw new BadRequestError('Укажите режим проверки или сохранения.');
  if (id !== undefined && !validId(id)) throw new BadRequestError('Укажите корректный ID урока.');
  const next = lessonChanges(app, owner, changes);
  if (!Array.isArray(works) || (!Object.keys(next).length && !works.length)) {
    throw new BadRequestError('Укажите изменения урока или работы для прикрепления.');
  }
  const collection = app.findCollectionByNameOrId('lessons');
  let row;
  let creating = !id;
  if (id) {
    row = ownedRecord(app, 'lessons', id, owner);
    if (!expected_updated || expected_updated !== row.getString('updated')) {
      throw new BadRequestError('Урок изменился. Перечитайте запись и проверьте план.');
    }
  } else {
    next.title = (next.title || '').trim();
    if (!next.title || !next.date_plan) throw new BadRequestError('Для нового урока нужны название и время.');
    const params = { owner: owner.id, title: next.title, date: next.date_plan, group: next.group || '' };
    const existing = app.findRecordsByFilter('lessons', owned + ' && title = {:title} && date_plan = {:date} && group = {:group}',
      'id', 2, 0, params);
    if (existing.length > 1) throw new BadRequestError('Найдено несколько таких уроков. Укажите конкретный урок.');
    if (existing.length) {
      row = existing[0];
      creating = false;
    } else {
      row = new Record(collection);
      row.load({ owner: owner.id, status: 'planned' });
    }
  }
  const before = lessonSummary(row);
  if (works.length && !Array.isArray(before.materials)) {
    throw new BadRequestError('Урок хранит материалы в старом формате. Проверьте их в Лемме.');
  }
  const materials = works.length ? [...before.materials] : before.materials;
  const attachments = works.length ? lessonWorks(app, owner, materials, works) : [];
  if (attachments.some(item => item.mode === 'show')
    && ((next.hidden_from_students ?? before.hidden_from_students) || (next.status ?? before.status) === 'cancelled')) {
    throw new BadRequestError('Урок скрыт от учеников или отменён. Сначала уточните его статус.');
  }
  const fieldsChanged = Object.entries(next).some(([key, value]) => before[key] !== value);
  const materialsChanged = !same(before.materials, materials);
  const showChanged = attachments.filter(({ work, mode }) => mode === 'show' && !work.getBool('show_open'));
  if (!id && !creating && (fieldsChanged || materialsChanged || showChanged.length)) {
    throw new BadRequestError('Такой урок уже существует. Перечитайте его и внесите изменения по ID.');
  }
  row.load(next);
  if (materialsChanged) row.set('materials', materials);
  if (save && (creating || fieldsChanged || materialsChanged)) {
    app.save(row);
    audit(app, owner, row, row.getString('title'), creating ? 'create' : 'update');
  } else if (!save) {
    app.validate(row);
  }
  if (save) {
    for (const { work } of showChanged) {
      work.set('show_open', true);
      app.save(work);
      audit(app, owner, work, work.getString('title') + ': открыты условия к уроку ' + row.id, 'update');
    }
  }
  return {
    saved: save, created: save && creating, lesson: lessonSummary(row),
    works: attachments.map(({ work, mode }) => ({
      id: work.id, title: work.getString('title'), mode, show_open: work.getBool('show_open'),
    })),
  };
}

module.exports = { moveWorks, moveFolder, deleteFolder, workLocations, listGroups, getLessons, editLesson };
