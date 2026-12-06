function validId(id) {
  return typeof id === 'string' && /^[a-z0-9]{15}$/.test(id);
}

function audit(app, auth, record, summary) {
  const row = new Record(app.findCollectionByNameOrId('audit_log'));
  row.load({
    teacher_id: auth.id,
    teacher_name: auth.getString('name') || auth.getString('username') || '?',
    action: 'create',
    collection_name: record.collection().name,
    record_id: record.id,
    record_summary: summary.slice(0, 500),
  });
  app.save(row);
}

function resultFor(work, tasks) {
  return {
    work: {
      id: work.id,
      owner: work.getString('owner'),
      title: work.getString('title'),
      class: work.getInt('class'),
      exam_level: work.getString('exam_level'),
      class_marker: JSON.parse(work.getString('class_marker') || 'null'),
      time_limit: work.getInt('time_limit'),
    },
    tasks: tasks.map(task => ({
      id: task.id,
      code: task.getString('code'),
      collectionId: task.collection().id,
      collectionName: 'tasks',
      statement_md: task.getString('statement_md'),
      answer: task.getString('answer'),
    })),
  };
}

function saveEgeBaseWork(app, auth, { id, work, variants, drafts }) {
  if (!validId(id) || !work || typeof work.title !== 'string' || !work.title.trim()
    || !Array.isArray(variants) || !variants.length || variants.length > 30
    || !Array.isArray(drafts) || !drafts.length || drafts.length > 630) {
    throw new BadRequestError('Некорректный состав работы');
  }
  const used = new Set();
  let positions = 0;
  for (const [index, variant] of variants.entries()) {
    if (variant?.number !== index + 1 || !Array.isArray(variant.order)
      || variant.order.some((entry, i) => !validId(entry?.taskId) || entry.position !== i)) {
      throw new BadRequestError('Некорректный порядок задач');
    }
    positions += variant.order.length;
    variant.order.forEach(entry => used.add(entry.taskId));
  }
  if (positions > 630) throw new BadRequestError('Слишком много задач в работе');
  const draftIds = new Set();
  for (const draft of drafts) {
    if (!draft || !used.has(draft.id) || draftIds.has(draft.id) || !validId(draft.topic)
      || !Array.isArray(draft.subtopic) || draft.subtopic.length !== 1 || !validId(draft.subtopic[0])
      || typeof draft.statement_md !== 'string' || !draft.statement_md.trim()
      || typeof draft.answer !== 'string' || !draft.answer.trim()
      || typeof draft.source !== 'string' || !draft.source.startsWith('Генератор Lemma · ЕГЭ база · ')) {
      throw new BadRequestError('Некорректный черновик задачи');
    }
    draftIds.add(draft.id);
  }
  const { normalizeWorkClassMarker } = require(`${__hooks}/work_class_marker_lib.js`);
  const fields = {
    title: work.title,
    class: work.class,
    exam_level: work.exam_level,
    class_marker: normalizeWorkClassMarker(work.class_marker ?? null),
    time_limit: work.time_limit,
  };

  // Повтор запроса после потери ответа не создаёт второй комплект.
  const existing = app.findRecordsByFilter('works', 'id = {:id}', '', 1, 0, { id })[0];
  if (existing) {
    if (existing.getString('owner') !== auth.id) throw new ForbiddenError('Работа принадлежит другому учителю');
    const savedVariants = app.findRecordsByFilter('variants', 'work = {:id}', 'number', 30, 0, { id });
    const sameComposition = savedVariants.length === variants.length && savedVariants.every((row, i) => {
      const savedOrder = JSON.parse(row.getString('order') || '[]');
      return row.getInt('number') === variants[i].number && Array.isArray(savedOrder) && savedOrder.length === variants[i].order.length
        && variants[i].order.every((entry, j) => Object.keys(entry).length === Object.keys(savedOrder[j]).length
          && Object.keys(entry).every(key => entry[key] === savedOrder[j][key]));
    });
    const tasks = drafts.map(draft => app.findRecordById('tasks', draft.id));
    const sameTasks = tasks.every((task, i) => task.getString('statement_md') === drafts[i].statement_md
      && task.getString('answer') === drafts[i].answer);
    const marker = JSON.parse(existing.getString('class_marker') || 'null');
    const sameMarker = ['label', 'grade', 'color', 'groupId'].every(key => marker?.[key] === fields.class_marker?.[key]);
    if (!sameComposition || !sameTasks || !sameMarker || existing.getString('title') !== fields.title
      || existing.getString('exam_level') !== fields.exam_level || existing.getInt('class') !== fields.class
      || existing.getInt('time_limit') !== (fields.time_limit ?? 0)) {
      throw new BadRequestError('Работа уже сохранена. Откройте её из списка работ, чтобы внести изменения.');
    }
    return resultFor(existing, tasks);
  }

  const taskCollection = app.findCollectionByNameOrId('tasks');
  const tasks = drafts.map(draft => {
    const topic = app.findRecordById('topics', draft.topic);
    const subtopic = app.findRecordById('subtopics', draft.subtopic[0]);
    if (topic.getString('exam_type') !== 'ege_base' || subtopic.getString('topic') !== topic.id) {
      throw new BadRequestError('Черновик должен относиться к теме и подтеме базового ЕГЭ');
    }
    const task = new Record(taskCollection);
    task.load({
      id: draft.id,
      topic: draft.topic,
      subtopic: draft.subtopic,
      statement_md: draft.statement_md,
      answer: draft.answer,
      source: draft.source,
      difficulty: '2',
    });
    app.save(task);
    audit(app, auth, task, task.getString('code') || draft.statement_md);
    return task;
  });
  const record = new Record(app.findCollectionByNameOrId('works'));
  record.load({ ...fields, id, owner: auth.id });
  app.save(record);

  const variantCollection = app.findCollectionByNameOrId('variants');
  for (const { number, order } of variants) {
    const row = new Record(variantCollection);
    row.load({ work: id, number, tasks: order.map(entry => entry.taskId), order });
    app.save(row);
  }
  audit(app, auth, record, fields.title);
  return resultFor(record, tasks);
}

module.exports = { saveEgeBaseWork };
