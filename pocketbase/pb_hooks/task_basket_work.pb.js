/// <reference path="../pb_data/types.d.ts" />

routerAdd('POST', '/api/lemma/task-basket-work', e => {
  const role = e.auth.getString('role');
  if (role !== 'editor' && role !== 'superadmin') throw new ForbiddenError('Для создания работы нужны права редактора.');

  const validId = id => typeof id === 'string' && /^[a-z0-9]{15}$/.test(id);
  const { id, work, variants } = e.requestInfo().body;
  if (!validId(id) || typeof work?.title !== 'string' || !work.title.trim()
    || (work.topic !== '' && !validId(work.topic))
    || !Number.isInteger(work.time_limit) || work.time_limit < 0 || work.time_limit > 300
    || !Array.isArray(variants) || !variants.length || variants.length > 6) {
    throw new BadRequestError('Проверьте название, тему и число вариантов.');
  }
  const used = new Set();
  for (const [index, variant] of variants.entries()) {
    if (variant?.number !== index + 1 || !Array.isArray(variant.order) || !variant.order.length) {
      throw new BadRequestError('В каждом варианте должна быть хотя бы одна задача.');
    }
    for (const [position, entry] of variant.order.entries()) {
      if (!validId(entry?.taskId) || entry.position !== position || used.has(entry.taskId)) {
        throw new BadRequestError('Проверьте порядок задач и повторяющиеся задания.');
      }
      used.add(entry.taskId);
    }
  }
  const fields = { title: work.title.trim(), topic: work.topic, time_limit: work.time_limit };

  e.app.runInTransaction(app => {
    const existing = app.findRecordsByFilter('works', 'id = {:id}', '', 1, 0, { id })[0];
    if (existing) {
      if (existing.getString('owner') !== e.auth.id) throw new ForbiddenError('Работа принадлежит другому учителю.');
      const saved = app.findRecordsByFilter('variants', 'work = {:id}', 'number', 7, 0, { id });
      const sameVariants = saved.length === variants.length && saved.every((row, index) => {
        const variant = variants[index];
        const order = JSON.parse(row.getString('order') || '[]');
        return row.getInt('number') === variant.number && Array.isArray(order)
          && order.length === variant.order.length
          && order.every((entry, i) => entry?.taskId === variant.order[i].taskId && entry.position === i);
      });
      if (sameVariants && existing.getString('title') === fields.title && existing.getString('topic') === fields.topic
        && existing.getInt('time_limit') === fields.time_limit) return;
      throw new BadRequestError('Работа уже сохранена. Откройте её в разделе «Мои работы».');
    }

    const record = new Record(app.findCollectionByNameOrId('works'));
    record.load({ ...fields, id, owner: e.auth.id });
    app.save(record);

    const collection = app.findCollectionByNameOrId('variants');
    for (const { number, order } of variants) {
      const row = new Record(collection);
      row.load({
        work: id,
        number,
        tasks: order.map(entry => entry.taskId),
        order: order.map(({ taskId, position }) => ({ taskId, position })),
      });
      app.save(row);
    }
    const audit = new Record(app.findCollectionByNameOrId('audit_log'));
    audit.load({
      teacher_id: e.auth.id,
      teacher_name: e.auth.getString('name') || e.auth.getString('username') || '?',
      action: 'create',
      collection_name: 'works',
      record_id: id,
      record_summary: fields.title.slice(0, 500),
    });
    app.save(audit);
  });

  return e.json(200, { id });
}, $apis.requireAuth('teachers'));
