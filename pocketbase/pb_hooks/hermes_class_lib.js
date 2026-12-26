// Гермес: выдача своих работ классам, ручные отметки журнала, тренажёры.
// Каждая операция записи: save=false — проверка, повтор того же плана ничего
// не дублирует, правка в audit_log.
const { validId, audit } = require('./hermes_training_lib.js');
const { byIds, normalize, currentRoster } = require('./hermes_journal_lib.js');
const { ownedWork } = require('./hermes_works_lib.js');
const { matchStudents } = require('./hermes_digest_lib.js');

const STUDENT = 'https://student.oipav.ru/student/';
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const text = value => (typeof value === 'string' ? value.trim() : '');
const finished = attempt => ['submitted', 'corrected'].includes(attempt.getString('status'));
const hashId = (prefix, ...parts) => prefix + $security.sha256(parts.join('\n')).slice(0, 14);

function needSection(owner, section) {
  if (owner.getString('role') !== 'superadmin' && !owner.getStringSlice('allowed_sections').includes(section)) {
    throw new ForbiddenError('Нет доступа к разделу: ' + section + '.');
  }
}

function needSave(save) {
  if (typeof save !== 'boolean') throw new BadRequestError('Укажите save: true или false.');
}

function ownGroup(app, owner, id) {
  if (!validId(id)) throw new BadRequestError('Некорректный ID класса.');
  const group = app.findRecordsByFilter('teaching_groups',
    'id = {:id} && owner = {:owner} && archived = false && completed = false', '', 1, 0, { id, owner: owner.id })[0];
  if (!group) throw new NotFoundError('Действующий класс не найден в аккаунте учителя.');
  return group;
}

function activeRoster(app, group) {
  return currentRoster(app, group).filter(student => (student.getString('status') || 'active') === 'active');
}

const nameOf = student => student.getString('name') || student.getString('username');

// ─── Выдача ─────────────────────────────────────────────────────────────────

function parseDeadline(value) {
  if (value === undefined || value === null || value === '') return '';
  const match = typeof value === 'string' ? /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})$/.exec(value) : null;
  const ms = match ? Date.parse(value + ':00+03:00') : NaN;
  // Date.parse сдвигает несуществующие даты (31 февраля) — сверяем обратно.
  if (!Number.isFinite(ms) || new Date(ms + 3 * 3600000).toISOString().slice(0, 16) !== value) {
    throw new BadRequestError('Срок — московское время в формате ГГГГ-ММ-ДДTЧЧ:ММ.');
  }
  return new Date(ms).toISOString().replace('T', ' ');
}

const shownDeadline = value => (value ? new Date(Date.parse(value) + 3 * 3600000).toISOString().slice(0, 16) : null);

const SETTINGS = {
  deadline: parseDeadline,
  strict_deadline: value => flag('strict_deadline', value),
  allow_remediation: value => flag('allow_remediation', value),
  results_hidden: value => flag('results_hidden', value),
  is_open: value => flag('is_open', value),
  // В базе «одна попытка» хранится нулём.
  max_attempts: value => {
    if (!Number.isInteger(value) || value < 1 || value > 20) throw new BadRequestError('Число попыток — от 1 до 20.');
    return value === 1 ? 0 : value;
  },
};

function flag(name, value) {
  if (typeof value !== 'boolean') throw new BadRequestError(`${name}: нужно true или false.`);
  return value;
}

function settingsOf(session) {
  return {
    deadline: session.getString('deadline'), strict_deadline: session.getBool('strict_deadline'),
    allow_remediation: session.getBool('allow_remediation'), results_hidden: session.getBool('results_hidden'),
    is_open: session.getBool('is_open'), max_attempts: session.getInt('max_attempts') < 2 ? 0 : session.getInt('max_attempts'),
  };
}

function publicSettings(settings) {
  return { ...settings, deadline: shownDeadline(settings.deadline), max_attempts: settings.max_attempts || 1 };
}

function parseSettings(values, allowed) {
  if (!values || typeof values !== 'object' || Array.isArray(values)) throw new BadRequestError('Настройки выдачи — объект.');
  const result = {};
  for (const [name, value] of Object.entries(values)) {
    if (!allowed.includes(name)) throw new BadRequestError(`Настройка ${name} не поддерживается.`);
    result[name] = SETTINGS[name](value);
  }
  return result;
}

function checkSettings(settings) {
  if (settings.strict_deadline && !settings.deadline) throw new BadRequestError('Строгий срок требует даты.');
}

function issueCard(app, session) {
  const attempts = app.findRecordsByFilter('attempts', 'session = {:s}', '', 0, 0, { s: session.id });
  return {
    id: session.id, title: session.getString('student_title'), link: STUDENT + session.id,
    groups: byIds(app, 'teaching_groups', 'id', session.getStringSlice('groups'))
      .map(group => ({ id: group.id, name: group.getString('name') })),
    ...publicSettings(settingsOf(session)), updated: session.getString('updated'), created: session.getString('created'),
    submitted: attempts.filter(finished).length, in_progress: attempts.filter(attempt => !finished(attempt)).length,
  };
}

function listIssues(app, owner, { work: workId }) {
  needSection(owner, 'works');
  const work = ownedWork(app, owner, workId);
  return { work: { id: work.id, title: work.getString('title') },
    issues: app.findRecordsByFilter('work_sessions', 'work = {:work} && owner = {:owner}', '-created,id', 0, 0,
      { work: work.id, owner: owner.id }).map(session => issueCard(app, session)) };
}

function issueWork(app, owner, { save, work: workId, groups: groupIds, title: rawTitle, settings: raw = {} }) {
  needSection(owner, 'works');
  needSave(save);
  const work = ownedWork(app, owner, workId);
  if (work.getBool('archived')) throw new BadRequestError('Работа в архиве. Сначала верните её.');
  if (!Array.isArray(groupIds) || !groupIds.length || groupIds.length > 10 || new Set(groupIds).size !== groupIds.length) {
    throw new BadRequestError('Укажите от 1 до 10 разных классов.');
  }
  const groups = groupIds.map(id => ownGroup(app, owner, id));
  const title = rawTitle === undefined ? work.getString('title').trim() : text(rawTitle);
  if (!title || /[\r\n]/.test(title) || Array.from(title).length > 250) throw new BadRequestError('Проверьте название для учеников.');
  const variants = app.findRecordsByFilter('variants', 'work = {:work}', 'number', 0, 0, { work: work.id });
  if (!variants.length || variants.some(variant => !variant.getStringSlice('tasks').length)) {
    throw new BadRequestError('В работе нет вариантов или есть пустой вариант.');
  }
  const settings = { deadline: '', strict_deadline: false, allow_remediation: false, results_hidden: false, max_attempts: 0,
    ...parseSettings(raw, ['deadline', 'strict_deadline', 'allow_remediation', 'results_hidden', 'max_attempts']), is_open: true };
  checkSettings(settings);

  const sorted = groupIds.slice().sort();
  const id = hashId('s', owner.id, work.id, 'issue', ...sorted);
  const others = app.findRecordsByFilter('work_sessions', 'work = {:work} && owner = {:owner}', '-created,id', 0, 0,
    { work: work.id, owner: owner.id });
  const existing = others.find(session => session.id === id);
  const applied = !!existing && same(existing.getStringSlice('groups').slice().sort(), sorted)
    && existing.getString('student_title') === title && same(settingsOf(existing), { ...settingsOf(existing), ...settings });
  if (!applied) {
    const busy = others.find(session => session.id === id || session.getStringSlice('groups').some(group => sorted.includes(group)));
    if (busy) {
      throw new BadRequestError(`Работа уже выдана этому классу: выдача ${busy.id}. Измените её через update-issue.`);
    }
    if (settings.deadline && Date.parse(settings.deadline) <= Date.now()) throw new BadRequestError('Срок сдачи уже прошёл.');
  }

  const rosters = groups.map(group => ({ group, students: activeRoster(app, group) }));
  const pupils = new Set(rosters.flatMap(entry => entry.students.map(student => student.id)));
  const warnings = [];
  const passed = new Set();
  for (const session of others) {
    if (session.id === id) continue;
    for (const attempt of app.findRecordsByFilter('attempts', 'session = {:s}', '', 0, 0, { s: session.id })) {
      if (finished(attempt) && pupils.has(attempt.getString('student'))) passed.add(attempt.getString('student'));
    }
  }
  if (passed.size) warnings.push(`По другой ссылке эту работу уже сдали ${passed.size} из ${pupils.size} учеников: им она снова придёт как новая.`);
  const accountless = rosters.flatMap(entry => entry.students).filter(student => student.getBool('external'));
  if (accountless.length) warnings.push(`Без аккаунта в Лемме: ${accountless.map(nameOf).join(', ')}.`);
  if (!pupils.size) throw new BadRequestError('В выбранных классах нет действующих учеников.');

  let session = existing;
  if (save && !applied) {
    session = new Record(app.findCollectionByNameOrId('work_sessions'));
    session.load({ id, owner: owner.id, work: work.id, groups: groupIds, student_title: title, achievements_enabled: true, ...settings });
    app.save(session);
    audit(app, owner, session, `Выдача «${title}»: ${groups.map(group => group.getString('name')).join(', ')}`);
  }
  return {
    saved: save, applied: applied || save, owner: owner.id, work: { id: work.id, title: work.getString('title') },
    issue: session ? issueCard(app, session) : { id, title, link: STUDENT + id, ...publicSettings(settings),
      groups: groups.map(group => ({ id: group.id, name: group.getString('name') })) },
    variants: variants.map(variant => ({ number: variant.getInt('number'), tasks: variant.getStringSlice('tasks').length })),
    students: rosters.map(({ group, students }) => ({ class: group.getString('name'), count: students.length })), warnings,
  };
}

function updateIssue(app, owner, { save, issue: id, expected_updated: expected, changes }) {
  needSection(owner, 'works');
  needSave(save);
  if (!validId(id)) throw new BadRequestError('Некорректный ID выдачи.');
  const session = app.findRecordsByFilter('work_sessions', 'id = {:id} && owner = {:owner}', '', 1, 0, { id, owner: owner.id })[0];
  if (!session) throw new NotFoundError('Выдача не найдена в аккаунте учителя.');
  const patch = parseSettings(changes, Object.keys(SETTINGS));
  if (!Object.keys(patch).length) throw new BadRequestError('Укажите, что изменить в выдаче.');
  const before = settingsOf(session);
  const after = { ...before, ...patch };
  checkSettings(after);
  if (patch.allow_remediation && !session.getString('work')) throw new BadRequestError('РНО есть только у обычных работ.');
  const applied = same(before, after);
  if (!applied && session.getString('updated') !== expected) {
    throw new BadRequestError('Выдача изменилась после просмотра. Перечитайте issues.');
  }
  const warnings = [];
  const started = app.findRecordsByFilter('attempts', 'session = {:s} && status = "started"', '', 0, 0, { s: id }).length;
  const blocks = settings => !settings.is_open || (settings.strict_deadline && Date.parse(settings.deadline) <= Date.now());
  if (started && blocks(after) && !blocks(before)) {
    warnings.push(`Начали и не сдали: ${started}. После правки отправить ответы они не смогут.`);
  }
  if (save && !applied) {
    session.load(patch);
    app.save(session);
    audit(app, owner, session, `Выдача «${session.getString('student_title')}»: ${Object.keys(patch).join(', ')}`, 'update');
  }
  return { saved: save, applied: applied || save, owner: owner.id, before: publicSettings(before), after: publicSettings(after),
    issue: issueCard(app, session), warnings };
}

// ─── Журнал ─────────────────────────────────────────────────────────────────

const SCALES = ['points', 'grade', 'pass', 'percent'];
const canon = value => String(Math.round(value * 100) / 100);

// Одна отметка по шкале колонки → хранимый текст. Правила — как parseCellInput
// в ege-tasks/src/utils/classJournal.js; пересдачи через «/» здесь не вводятся.
function parseMark(raw, scale, max) {
  const value = String(raw ?? '').trim().toLowerCase().replace(/[−–]/g, '-').replace(',', '.');
  if (['н', 'нб', 'н/б'].includes(value)) return 'н';
  if (['w', 'вейтинг'].includes(value)) return 'w';
  if (value === '—' || ['осв', 'не писал', 'нп'].includes(value)) return '—';
  if (scale === 'grade') {
    const grade = /^(\.?)\s*([1-5])\s*([+\-=]?)$/.exec(value);
    return grade ? grade[1] + grade[2] + grade[3] : null;
  }
  if (scale === 'pass') {
    if (['+', 'з', 'зачет', 'зачёт', '1'].includes(value)) return '1';
    return ['-', 'нз', 'незачет', 'незачёт', '0'].includes(value) ? '0' : null;
  }
  const number = /^\d+(\.\d+)?$/.test(scale === 'percent' ? value.replace(/%$/, '') : value) ? parseFloat(value) : NaN;
  const limit = scale === 'percent' ? 100 : max;
  return Number.isFinite(number) && (!limit || number <= limit) ? canon(number) : null;
}

function columnCard(column) {
  return { id: column.id, title: column.getString('title'), date: column.getString('date').slice(0, 10),
    category: column.getString('category'), scale: column.getString('scale') || 'points', max_score: column.getFloat('max_score') || null };
}

function listColumns(app, owner, { group: groupId }) {
  needSection(owner, 'workspace');
  const group = ownGroup(app, owner, groupId);
  return { group: { id: group.id, name: group.getString('name'), year: group.getString('year') },
    columns: app.findRecordsByFilter('journal_columns', 'group = {:g} && source = "manual"', '-date,-created', 40, 0, { g: group.id })
      .map(column => ({ ...columnCard(column),
        marks: app.findRecordsByFilter('journal_marks', 'col = {:c} && value != ""', '', 0, 0, { c: column.id }).length })),
    students: activeRoster(app, group).map(nameOf).sort((a, b) => a.localeCompare(b, 'ru')) };
}

function resolveColumn(app, owner, group, plan) {
  if (!plan || typeof plan !== 'object') throw new BadRequestError('Укажите колонку журнала.');
  if (plan.id !== undefined) {
    if (!validId(plan.id)) throw new BadRequestError('Некорректный ID колонки.');
    const column = app.findRecordsByFilter('journal_columns', 'id = {:id} && group = {:g}', '', 1, 0, { id: plan.id, g: group.id })[0];
    if (!column) throw new NotFoundError('Колонка не найдена в журнале этого класса.');
    if ((column.getString('source') || 'manual') !== 'manual') {
      throw new BadRequestError('Это колонка онлайн-работы: её баллы ставит Лемма, правка — в журнале.');
    }
    return { column, card: columnCard(column), isNew: false };
  }
  const title = text(plan.title);
  const day = text(plan.date);
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(day) ? Date.parse(day + 'T12:00:00Z') : NaN;
  if (!title || Array.from(title).length > 200 || !SCALES.includes(plan.scale)
      || !Number.isFinite(parsed) || new Date(parsed).toISOString().slice(0, 10) !== day) {
    throw new BadRequestError('Для новой колонки нужны название, дата ГГГГ-ММ-ДД и шкала points, grade, pass или percent.');
  }
  const max = plan.scale === 'points' ? plan.max_score : 0;
  if (plan.scale === 'points' && !(typeof max === 'number' && max > 0 && max <= 1000)) {
    throw new BadRequestError('Для баллов укажите максимум max_score.');
  }
  const id = hashId('c', group.id, 'marks', day, normalize(title));
  const twin = app.findRecordsByFilter('journal_columns', 'group = {:g} && date >= {:from} && date <= {:to}', '', 0, 0,
    { g: group.id, from: day + ' 00:00:00.000Z', to: day + ' 23:59:59.999Z' }).find(column => normalize(column.getString('title')) === normalize(title));
  if (twin) {
    const card = columnCard(twin);
    if (twin.id !== id || card.scale !== plan.scale || (card.max_score || 0) !== max) {
      throw new BadRequestError(`Такая колонка уже есть (ID ${twin.id}). Чтобы дописать отметки, укажите её ID.`);
    }
    return { column: twin, card, isNew: false };
  }
  const category = text(plan.category).slice(0, 100);
  const column = new Record(app.findCollectionByNameOrId('journal_columns'));
  // Полдень UTC — как toStoredDate в журнале: день не сдвигается в часовых поясах.
  column.load({ id, owner: owner.id, group: group.id, title, date: day + ' 12:00:00.000Z', category, scale: plan.scale,
    max_score: max, source: 'manual' });
  return { column, card: { id, title, date: day, category, scale: plan.scale, max_score: max || null }, isNew: true };
}

function saveMarks(app, owner, { save, group: groupId, column: columnPlan, marks }) {
  needSection(owner, 'workspace');
  needSave(save);
  const group = ownGroup(app, owner, groupId);
  if (!Array.isArray(marks) || !marks.length || marks.length > 100) throw new BadRequestError('Укажите от 1 до 100 отметок.');
  const { column, card, isNew } = resolveColumn(app, owner, group, columnPlan);
  const roster = activeRoster(app, group);
  const current = new Map(isNew ? [] : app.findRecordsByFilter('journal_marks', 'col = {:c}', '', 0, 0, { c: column.id })
    .map(mark => [mark.getString('student'), mark]));
  const problems = [];
  const rows = [];
  const used = new Set();
  for (const entry of marks) {
    const name = text(entry?.student);
    const found = matchStudents(roster, name);
    if (found.length !== 1) {
      problems.push({ student: name, error: found.length ? 'ambiguous_student' : 'student_not_found', candidates: found.map(nameOf) });
      continue;
    }
    const student = found[0];
    const full = nameOf(student);
    if (used.has(student.id)) { problems.push({ student: full, error: 'duplicate_student' }); continue; }
    used.add(student.id);
    const value = parseMark(entry.value, card.scale, card.max_score);
    if (value === null) { problems.push({ student: full, error: 'bad_value', value: String(entry.value ?? '') }); continue; }
    if (entry.comment !== undefined && (typeof entry.comment !== 'string' || entry.comment.length > 500)) {
      problems.push({ student: full, error: 'bad_comment' }); continue;
    }
    const mark = current.get(student.id);
    const before = mark ? mark.getString('value') : '';
    const oldComment = mark ? mark.getString('comment') : '';
    const comment = entry.comment === undefined ? oldComment : entry.comment.trim();
    const changed = before !== value || oldComment !== comment;
    // Чужую отметку молча не затираем: прежнее значение нужно назвать в before.
    if (before && before !== value && entry.before !== before) {
      problems.push({ student: full, error: 'mark_exists', before, value }); continue;
    }
    rows.push({ id: student.id, student: full, before, value, comment, changed, mark });
  }
  if (save && problems.length) {
    throw new BadRequestError('Отметки не записаны, нужна правка плана: '
      + problems.map(item => `${item.student || 'без имени'} — ${item.error}`).join('; '));
  }
  if (save) {
    if (isNew) {
      app.save(column);
      audit(app, owner, column, `Колонка журнала «${card.title}»`);
    }
    for (const row of rows.filter(item => item.changed)) {
      const mark = row.mark || new Record(app.findCollectionByNameOrId('journal_marks'));
      if (!row.mark) mark.load({ owner: owner.id, col: column.id, student: row.id });
      mark.load({ value: row.value, comment: row.comment });
      app.save(mark);
    }
    if (rows.some(item => item.changed)) {
      audit(app, owner, column, `Отметки «${card.title}»: ${rows.filter(item => item.changed).length}`, 'update');
    }
  }
  return {
    saved: save, group: { id: group.id, name: group.getString('name') }, column: { ...card, new: isNew },
    marks: rows.map(({ student, before, value, comment, changed }) => ({ student, before, value, comment, changed })), problems,
    without_mark: roster.filter(student => !used.has(student.id) && !current.get(student.id)?.getString('value')).map(nameOf)
      .sort((a, b) => a.localeCompare(b, 'ru')),
  };
}

// ─── Тренажёры ──────────────────────────────────────────────────────────────

function trainerRow(app, group, trainer) {
  return app.findRecordsByFilter('lab_trainer_classes', 'group = {:g} && trainer = {:t}', '', 1, 0, { g: group.id, t: trainer })[0];
}

function listTrainers(app, owner, { group: groupId }) {
  needSection(owner, 'lab');
  const { TRAINERS } = require('./lab_trainer_lib.js');
  const group = ownGroup(app, owner, groupId);
  return { group: { id: group.id, name: group.getString('name') },
    trainers: Object.keys(TRAINERS).map(key => ({ key, title: TRAINERS[key].title, levels: TRAINERS[key].levels,
      enabled: !!trainerRow(app, group, key)?.getBool('enabled') })) };
}

function setTrainer(app, owner, { save, group: groupId, trainer, enabled }) {
  needSection(owner, 'lab');
  needSave(save);
  const { TRAINERS } = require('./lab_trainer_lib.js');
  const group = ownGroup(app, owner, groupId);
  if (group.getString('kind') === 'course') throw new BadRequestError('Тренажёр включается для классов, а не для курсов.');
  if (!Object.keys(TRAINERS).includes(trainer) || typeof enabled !== 'boolean') {
    throw new BadRequestError('Укажите ключ тренажёра и enabled: true или false.');
  }
  const row = trainerRow(app, group, trainer);
  const before = !!row?.getBool('enabled');
  if (save && before !== enabled) {
    const record = row || new Record(app.findCollectionByNameOrId('lab_trainer_classes'));
    record.load({ group: group.id, trainer, owner: owner.id, enabled });
    app.save(record);
    audit(app, owner, record, `Тренажёр «${TRAINERS[trainer].title}» ${enabled ? 'включён' : 'выключен'}: ${group.getString('name')}`, 'update');
  }
  return { saved: save, group: { id: group.id, name: group.getString('name') }, trainer, title: TRAINERS[trainer].title,
    before, enabled, changed: before !== enabled };
}

module.exports = { listIssues, issueWork, updateIssue, listColumns, saveMarks, listTrainers, setTrainer, parseMark };
