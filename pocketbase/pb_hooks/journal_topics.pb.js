/// <reference path="../pb_data/types.d.ts" />

routerAdd('POST', '/api/lemma/journal-topics', (e) => {
  const request = e.requestInfo();
  const { group: groupId, id, updated, title, members, action } = request.body;
  const auth = e.auth;
  const role = auth.getString('role');
  const superAdmin = role === 'superadmin';
  if (!superAdmin && (role !== 'editor' || !auth.getStringSlice('allowed_sections').includes('workspace'))) {
    throw new ForbiddenError('Нужны права редактора журнала');
  }
  if (action !== 'save' && action !== 'dissolve') throw new BadRequestError('Неизвестное действие с темой');

  const record = (app, collection, recordId) => {
    if (typeof recordId !== 'string' || !/^[a-z0-9]{15}$/.test(recordId)) throw new BadRequestError('Некорректный идентификатор');
    try {
      return app.findRecordById(collection, recordId);
    } catch (_) {
      throw new NotFoundError('Запись не найдена');
    }
  };
  let response;
  e.app.runInTransaction((app) => {
    const group = record(app, 'teaching_groups', groupId);
    const groupOwner = group.getString('owner') === auth.id;
    const manageAll = superAdmin || groupOwner;
    if (!manageAll && !group.getStringSlice('co_teachers').includes(auth.id)) {
      throw new ForbiddenError('Нет доступа к этому журналу');
    }
    const canManage = (entry) => manageAll || entry.getString('owner') === auth.id;
    const blocks = app.findCollectionByNameOrId('journal_blocks');
    const columns = app.findCollectionByNameOrId('journal_columns');
    const existing = id ? record(app, 'journal_blocks', id) : null;
    if (existing) {
      if (existing.getString('group') !== groupId || existing.getString('kind') !== 'topic') {
        throw new NotFoundError('Тема не найдена в журнале класса');
      }
      if (!canManage(existing)) throw new ForbiddenError('Нет прав на изменение темы');
      if (updated !== existing.getString('updated')) {
        throw new ApiError(409, 'Тема уже изменилась. Откройте её заново');
      }
    }
    const previous = existing
      ? app.findRecordsByFilter('journal_columns', 'block = {:block}', '', 0, 0, { block: existing.id })
      : [];
    const savedColumns = [];
    if (action === 'dissolve') {
      if (!existing) throw new NotFoundError('Тема не найдена');
      for (const column of previous) {
        column.set('block', '');
        column.set('role', '');
        app.save(column);
        savedColumns.push(column);
      }
      app.delete(existing);
      response = { topic: null, columns: savedColumns };
      return;
    }

    const trimmed = typeof title === 'string' ? title.trim() : '';
    if (!trimmed || trimmed.length > 200 || !Array.isArray(members) || !members.length) {
      throw new BadRequestError('Укажите название темы и выберите работы');
    }
    const current = new Map(previous.map((column) => [column.id, column]));
    const selected = new Map();
    for (const member of members) {
      if (!member || typeof member !== 'object') throw new BadRequestError('Проверьте список работ');
      let column;
      if (member.id) {
        column = record(app, 'journal_columns', member.id);
      } else {
        // В журнале такая колонка пока существует только по попыткам.
        const session = record(app, 'work_sessions', member.session);
        if (!app.canAccessRecord(session, request, session.collection().viewRule)) {
          throw new ForbiddenError('Выдача работы недоступна');
        }
        const work = session.getString('work');
        const field = work ? 'work' : 'session';
        const sourceId = work || session.id;
        const found = app.findRecordsByFilter('journal_columns', 'group = {:group} && ' + field + ' = {:source}', '', 1, 0, {
          group: groupId, source: sourceId,
        });
        column = found[0];
        if (!column) {
          const memberTitle = typeof member.title === 'string' ? member.title.trim().slice(0, 200) : '';
          column = new Record(columns);
          column.set('owner', auth.id);
          column.set('group', groupId);
          column.set('title', memberTitle || 'Работа');
          column.set('date', member.date || '');
          column.set('source', field);
          column.set(field, sourceId);
          column.set('assigned', false);
          column.set('weight', 1);
        }
      }
      if (column.getString('group') !== groupId || column.getString('period')) {
        throw new BadRequestError('Работа недоступна для этой темы');
      }
      const assignedBlock = column.getString('block');
      if (assignedBlock && assignedBlock !== existing?.id) {
        throw new ApiError(409, 'Одна из работ уже входит в другой блок');
      }
      if (!current.has(column.id) && !canManage(column)) {
        throw new ForbiddenError('Нет прав на изменение одной из колонок');
      }
      const key = column.getString('work') || column.getString('session')
        ? column.getString('source') + ':' + (column.getString('work') || column.getString('session'))
        : column.id;
      selected.set(key, column);
    }

    const topic = existing || new Record(blocks);
    if (!existing) {
      topic.set('kind', 'topic');
      topic.set('group', groupId);
      topic.set('owner', auth.id);
    }
    topic.set('title', trimmed);
    app.save(topic);

    for (const column of selected.values()) {
      current.delete(column.id);
      if (column.getString('block') !== topic.id) {
        column.set('block', topic.id);
        column.set('role', '');
        app.save(column);
        savedColumns.push(column);
      }
    }
    for (const column of current.values()) {
      column.set('block', '');
      column.set('role', '');
      app.save(column);
      savedColumns.push(column);
    }
    response = { topic, columns: savedColumns };
  });
  return e.json(200, response);
}, $apis.requireAuth('teachers'));
