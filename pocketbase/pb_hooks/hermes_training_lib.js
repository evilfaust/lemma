const SOURCE = 'Гермес · тренировочная работа';
const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня',
  'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
const LEVELS = {
  ege_base: ['БАЗА', 'base'], ege_profile: ['ПРОФИЛЬ', 'profile'], oge: ['ОГЭ', 'school'],
};

function validId(id) {
  return typeof id === 'string' && /^[a-z0-9]{15}$/.test(id);
}

function getOwner(e) {
  const hash = $os.getenv('LEMMA_HERMES_TRAINING_TOKEN_HASH');
  const ownerId = $os.getenv('LEMMA_HERMES_TRAINING_OWNER');
  const token = e.request.header.get('X-Lemma-Training-Token');
  if (!/^[0-9a-f]{64}$/.test(hash) || !validId(ownerId) ||
      !/^[0-9a-f]{64}$/.test(token) || !$security.equal(hash, $security.sha256(token))) {
    throw new UnauthorizedError('Требуется ключ Гермеса для тренировочных работ.');
  }
  const owner = e.app.findRecordById('teachers', ownerId);
  if (!['editor', 'superadmin'].includes(owner.getString('role'))) {
    throw new ForbiddenError('Учитель должен иметь права редактора.');
  }
  return owner;
}

function textField(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function statementKey(value) {
  return value.normalize('NFC').replace(/ё/gi, 'е').replace(/\s+/g, '').toLowerCase();
}

function titleDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return '';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) return '';
  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]}`;
}

function audit(app, teacher, record, summary, action = 'create') {
  const row = new Record(app.findCollectionByNameOrId('audit_log'));
  row.load({
    teacher_id: teacher.id,
    teacher_name: teacher.getString('name') || teacher.getString('username'),
    action,
    collection_name: record.collection().name,
    record_id: record.id,
    record_summary: summary.slice(0, 500),
  });
  app.save(row);
}

function correctTask(app, owner, { id, code, changes, save }) {
  if (!validId(id) || !textField(code) || typeof save !== 'boolean' ||
      !changes || typeof changes !== 'object' || Array.isArray(changes)) {
    throw new BadRequestError('Укажите id, код и согласуемые изменения карточки.');
  }
  const task = app.findRecordById('tasks', id);
  if (task.getString('code') !== code) throw new BadRequestError('Код карточки изменился.');
  const fields = Object.keys(changes);
  if (!fields.length || fields.some(field => !['statement_md', 'answer', 'solution_md', 'explanation_md'].includes(field))) {
    throw new BadRequestError('Можно исправить только условие, ответ, решение или пояснение.');
  }
  const current = {};
  const next = {};
  for (const field of fields) {
    const { before, after } = changes[field] || {};
    if (typeof before !== 'string' || typeof after !== 'string' || before === after ||
        (field === 'statement_md' && !after.trim())) {
      throw new BadRequestError(`Проверьте исходное и новое значение поля ${field}.`);
    }
    current[field] = task.getString(field);
    next[field] = after;
  }
  const applied = fields.every(field => current[field] === next[field]);
  if (!applied && fields.some(field => current[field] !== changes[field].before)) {
    throw new BadRequestError('Карточка изменилась после просмотра. Проверьте её заново.');
  }
  if (save && !applied) {
    task.load(next);
    app.save(task);
    audit(app, owner, task, `${code}: ${fields.join(', ')}`, 'update');
  }
  return { id, code, applied: save || applied, changes };
}

function publicPlan(plan) {
  return {
    owner: plan.owner,
    id: plan.id,
    link: `https://l.oipav.ru/app/works/${plan.id}/edit`,
    title: plan.title,
    board: plan.board,
    items: plan.items.map(item => ({ id: item.id, code: item.code || '', new: item.new === true })),
  };
}

function listWorks(app, owner, query) {
  const page = Number(query.page || '1');
  if (!Number.isSafeInteger(page) || page < 1) throw new BadRequestError('Некорректный номер страницы.');
  const normalizeTitle = value => value.toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ');
  const title = normalizeTitle(textField(query.title));
  const filters = ['owner = {:owner}'];
  const params = { owner };
  if (query.class) {
    const grade = Number(query.class);
    if (!Number.isInteger(grade) || grade < 1 || grade > 11) throw new BadRequestError('Некорректный класс.');
    filters.push('class = {:grade}');
    params.grade = grade;
  }
  if (query.level) {
    filters.push('exam_level = {:level}');
    params.level = query.level;
  }
  if (query.topic) {
    if (!validId(query.topic)) throw new BadRequestError('Некорректный ID темы.');
    filters.push('topic = {:topic}');
    params.topic = query.topic;
  }
  const limit = 100;
  const offset = (page - 1) * limit;
  let rows = app.findRecordsByFilter('works', filters.join(' && '), '-created,id',
    title ? 0 : limit + 1, title ? 0 : offset, params);
  if (title) rows = rows.filter(row => normalizeTitle(row.getString('title')).includes(title)).slice(offset, offset + limit + 1);
  return {
    more: rows.length > limit,
    items: rows.slice(0, limit).map(row => ({
      id: row.id, title: row.getString('title'), class: row.getInt('class'),
      exam_level: row.getString('exam_level'), topic: row.getString('topic'),
      folder: workFolderPath(row), archived: row.getBool('archived'), show_open: row.getBool('show_open'),
    })),
  };
}

function workFolderPath(work) {
  const name = work.getString('folder');
  if (!name) return [];
  const parts = JSON.parse(work.getString('folder_path') || 'null');
  return Array.isArray(parts) && parts[0] === name && parts.every(textField) ? parts : [name];
}

function listFolders(app, owner, includeUnowned = true) {
  const paths = new Map();
  function add(path) {
    for (let depth = 1; depth <= path.length; depth++) {
      const branch = path.slice(0, depth);
      paths.set(JSON.stringify(branch), branch);
    }
  }
  const owned = 'owner = {:owner}';
  for (const folder of app.findRecordsByFilter('work_folders', owned, 'path', 0, 0, { owner })) {
    add(JSON.parse(folder.getString('path')));
  }
  const scope = includeUnowned ? `(${owned} || owner = '')` : owned;
  const filter = `${scope} && folder != ''`;
  for (const work of app.findRecordsByFilter('works', filter, 'id', 0, 0, { owner })) {
    add(workFolderPath(work));
  }
  return [...paths.values()];
}

function checkFolderPath(parts, allowRoot = false) {
  if (!Array.isArray(parts) || (!allowRoot && !parts.length) || parts.length > 20 || parts.some(part =>
    !textField(part) || Array.from(part).length > 100 || /[\x00-\x1f\x7f]/.test(part)
  )) {
    throw new BadRequestError('Укажите от 1 до 20 названий папок длиной до 100 символов без управляющих символов.');
  }
}

function createFolder(app, owner, parts) {
  checkFolderPath(parts);
  const path = JSON.stringify(parts);
  const existing = app.findRecordsByFilter('work_folders', 'owner = {:owner} && path = {:path}', '', 1, 0,
    { owner: owner.id, path });
  if (existing.length) return { path: parts, created: false };

  const folder = new Record(app.findCollectionByNameOrId('work_folders'));
  folder.load({ owner: owner.id, path });
  app.save(folder);
  audit(app, owner, folder, parts.join(' › '));
  return { path: parts, created: true };
}

function syncTitleSnapshots(app, owner, work, before, after) {
  // Синхронизируем копии заголовка, как при переименовании из интерфейса Леммы.
  const params = { owner, work, before };
  const sessions = app.findRecordsByFilter('work_sessions',
    'owner = {:owner} && work = {:work} && student_title = {:before}', '', 0, 0, params);
  for (const session of sessions) {
    session.set('student_title', after);
    app.save(session);
  }
  const items = app.findRecordsByFilter('study_program_items',
    'program.owner = {:owner} && params.workId = {:work} && title = {:before}', '', 0, 0, params);
  for (const item of items) {
    item.set('title', after);
    app.save(item);
  }
}

function renameWorks(app, owner, { save, works }) {
  if (typeof save !== 'boolean' || !Array.isArray(works) || !works.length || works.length > 100) {
    throw new BadRequestError('Укажите от 1 до 100 работ для переименования.');
  }
  const ids = new Set();
  const result = [];
  for (const entry of works) {
    const { id, before } = entry || {};
    const after = textField(entry?.after);
    if (!validId(id) || ids.has(id) || typeof before !== 'string' || !after || after === before || /[\r\n]/.test(after)) {
      throw new BadRequestError('Проверьте идентификаторы, прежние и новые названия работ.');
    }
    ids.add(id);
    const work = app.findRecordById('works', id);
    if (work.getString('owner') !== owner.id) throw new ForbiddenError('Работа принадлежит другому учителю.');
    const current = work.getString('title');
    if (current !== after && current !== before) {
      throw new BadRequestError(`Название работы ${id} уже изменилось. Обновите список работ.`);
    }
    if (current !== after) {
      work.set('title', after);
      if (save) {
        app.save(work);
        if (before) syncTitleSnapshots(app, owner.id, id, before, after);
        audit(app, owner, work, `${before} → ${after}`, 'update');
      } else {
        app.validate(work);
      }
    }
    result.push({ id, before, after, applied: save || current === after });
  }
  return { saved: save, owner: owner.id, works: result };
}

function processPlan(app, owner, { save, date, class: grade, topic, subtopic, works }) {
  const when = titleDate(date);
  if (typeof save !== 'boolean' || !when || !Number.isInteger(grade) || grade < 1 || grade > 11 ||
      !validId(topic) || !validId(subtopic) || !Array.isArray(works) || !works.length || works.length > 30) {
    throw new BadRequestError('Проверьте дату, класс, тему, подтему и перечень работ (до 30).');
  }
  const topicRecord = app.findRecordById('topics', topic);
  const subtopicRecord = app.findRecordById('subtopics', subtopic);
  if (subtopicRecord.getString('topic') !== topic) throw new BadRequestError('Подтема относится к другой теме.');

  const [levelLabel, examLevel] = LEVELS[topicRecord.getString('exam_type')] || ['ШКОЛА', 'school'];
  const topicTitle = topicRecord.getString('title').replace(/^(?:ЕГЭ[^.]*|ОГЭ)\.\s*/i, '');
  const prefix = `${when} ${grade} ${levelLabel} · ${topicTitle} · ${subtopicRecord.getString('name')} · `;
  const ids = new Set();
  const statements = new Set();
  const titles = new Set();
  const plans = works.map(entry => {
    const type = textField(entry?.type);
    const board = entry?.board;
    const rows = entry?.items;
    if (!type || /[\r\n]/.test(type) || ![1, 2].includes(board) ||
        !Array.isArray(rows) || rows.length < 7 || rows.length > 10) {
      throw new BadRequestError('Укажите тип, 7–10 задач и 1–2 задачи для разбора для каждой работы.');
    }
    const title = prefix + type;
    if (titles.has(title)) throw new BadRequestError(`Повторяется название «${title}».`);
    titles.add(title);
    const id = 'w' + $security.sha256(owner.id + '\n' + title).slice(0, 14);
    const items = rows.map((row, index) => {
      let item;
      if (validId(row)) {
        const record = app.findRecordById('tasks', row);
        if (record.getString('topic') !== topic || !record.getStringSlice('subtopic').includes(subtopic)) {
          throw new BadRequestError(`Задача ${record.getString('code') || row} относится к другой подтеме.`);
        }
        item = { id: row, code: record.getString('code'), key: statementKey(record.getString('statement_md')) };
      } else {
        const statement = textField(row?.statement_md);
        const answer = textField(row?.answer);
        const solution = textField(row?.solution_md);
        if (!statement || !answer || !solution) {
          throw new BadRequestError('Для новой задачи нужны условие, ответ и решение.');
        }
        item = {
          id: 't' + $security.sha256(id + ':' + index).slice(0, 14),
          new: true, statement, answer, solution, key: statementKey(statement),
        };
      }
      if (ids.has(item.id) || (item.key && statements.has(item.key))) {
        throw new BadRequestError(`Повтор задачи в плане «${type}», позиция ${index + 1}.`);
      }
      ids.add(item.id);
      if (item.key) statements.add(item.key);
      return item;
    });
    const fingerprint = $security.sha256(JSON.stringify({
      date, grade, topic, subtopic, board,
      items: items.map(item => item.new ? [item.statement, item.answer, item.solution] : item.id),
    }));
    // Сохраняем идемпотентность первоначального запроса после переименования.
    const saved = app.findRecordsByFilter('works', 'id = {:id}', '', 1, 0, { id })[0] ||
      app.findRecordsByFilter('works', 'owner = {:owner} && title = {:title}', '', 1, 0, { owner: owner.id, title })[0];
    if (saved && saved.getString('owner') !== owner.id) throw new ForbiddenError('Работа принадлежит другому учителю.');
    if (saved && (saved.id !== id || JSON.parse(saved.getString('import_meta') || 'null')?.hermes_training?.fingerprint !== fingerprint)) {
      throw new BadRequestError(`Уже есть работа «${title}» с другим составом или способом создания.`);
    }
    return { owner: owner.id, id, title: saved ? saved.getString('title') : title, board, items, fingerprint, saved };
  });

  const drafts = plans.filter(plan => !plan.saved).flatMap(plan => plan.items.filter(item => item.new));
  if (drafts.length) {
    const bank = new Map();
    for (const record of app.findRecordsByFilter('tasks', 'topic = {:topic}', '', 0, 0, { topic })) {
      bank.set(statementKey(record.getString('statement_md')), record.getString('code') || record.id);
    }
    for (const draft of drafts) {
      if (bank.has(draft.key)) throw new BadRequestError(`Новое условие уже есть в банке (${bank.get(draft.key)}).`);
    }
  }

  for (const plan of plans) {
    if (plan.saved) {
      for (const item of plan.items.filter(item => item.new)) {
        item.code = app.findRecordById('tasks', item.id).getString('code');
      }
      continue;
    }
    if (!save) continue;

    for (const item of plan.items.filter(item => item.new)) {
      const task = new Record(app.findCollectionByNameOrId('tasks'));
      task.load({
        id: item.id, topic, subtopic: [subtopic], statement_md: item.statement, answer: item.answer,
        solution_md: item.solution, source: SOURCE, difficulty: 2,
      });
      app.save(task);
      item.code = task.getString('code');
      if (!item.code) throw new BadRequestError('Новой карточке не присвоен код банка.');
      audit(app, owner, task, item.code);
    }

    const work = new Record(app.findCollectionByNameOrId('works'));
    work.load({
      id: plan.id, owner: owner.id, title: plan.title, class: grade, exam_level: examLevel, topic, source: SOURCE,
      import_meta: {
        instructions: `Первые ${plan.board} — разбор у доски. Остальные — самостоятельная работа.`,
        hermes_training: { board_count: plan.board, fingerprint: plan.fingerprint },
      },
    });
    app.save(work);
    const variant = new Record(app.findCollectionByNameOrId('variants'));
    variant.load({
      work: work.id, number: 1,
      tasks: plan.items.map(item => item.id),
      order: plan.items.map((item, position) => ({ taskId: item.id, position })),
    });
    app.save(variant);
    audit(app, owner, work, plan.title);
  }
  return { saved: save, class: grade, exam_level: examLevel, topic, subtopic, works: plans.map(publicPlan) };
}

module.exports = {
  getOwner, validId, audit, listWorks, processPlan, correctTask, renameWorks,
  listFolders, createFolder, checkFolderPath, workFolderPath,
};
