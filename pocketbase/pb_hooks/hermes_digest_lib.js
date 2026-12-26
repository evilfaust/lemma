// Сводки дня и карточка ученика для Гермеса. Только чтение.
// Сутки — по Москве. Вечернее окно — от 20:00 прошлого дня до 20:00 выбранного:
// соседние сводки не пропускают и не повторяют сдачи.
const { byIds, normalize, currentRoster } = require('./hermes_journal_lib.js');
const { variantPositions, firstTry, pick, latestRows, mcVariant, mcPositions, parse, percent } = require('./hermes_answers_lib.js');

const HOUR = 3600000;
const DAY = 24 * HOUR;
const EVENING_HOUR = 20;
const MIN_ANSWERS = 5;
const GENERIC = /^(самостоятельная работа|самостоятельная|работа|тест|тест с выбором ответа|контрольная работа|проверочная работа)$/;

const pbDate = ms => new Date(ms).toISOString().replace('T', ' ');
const moscow = ms => new Date(ms + 3 * HOUR).toISOString();
const moscowDay = ms => moscow(ms).slice(0, 10);
const finished = attempt => ['submitted', 'corrected'].includes(attempt.getString('status'));
const when = attempt => attempt.getString('submitted_at') || attempt.getString('created');
const share = attempt => (attempt.getFloat('total') > 0 ? attempt.getFloat('score') / attempt.getFloat('total') * 100 : null);
const mean = values => (values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) : null);
const byName = (a, b) => a.localeCompare(b, 'ru');

function dayStart(day) {
  const start = /^\d{4}-\d{2}-\d{2}$/.test(day || '') ? Date.parse(day + 'T00:00:00+03:00') : NaN;
  if (!Number.isFinite(start) || moscowDay(start) !== day) {
    throw new BadRequestError('Укажите дату по Москве в формате ГГГГ-ММ-ДД.');
  }
  return start;
}

function needWorkspace(owner) {
  if (owner.getString('role') !== 'superadmin' && !owner.getStringSlice('allowed_sections').includes('workspace')) {
    throw new ForbiddenError('Нужен доступ к рабочему пространству учителя.');
  }
}

// Действующие классы владельца с составом; обычные классы раньше курсов —
// ученика, который есть и там и там, относим к классу.
function loadClasses(app, owner) {
  const groups = app.findRecordsByFilter('teaching_groups',
    'owner = {:owner} && archived = false && completed = false', 'name,id', 0, 0, { owner: owner.id });
  groups.sort((a, b) => (a.getString('kind') === 'course') - (b.getString('kind') === 'course'));
  const classes = groups.map(group => ({
    id: group.id, name: group.getString('name'),
    students: currentRoster(app, group).filter(student => (student.getString('status') || 'active') === 'active'),
  }));
  const people = new Map();
  for (const entry of classes) {
    for (const student of entry.students) {
      if (!people.has(student.id)) {
        people.set(student.id, { name: student.getString('name') || student.getString('username'), className: entry.name });
      }
    }
  }
  return { classes, people };
}

// Названия работ и тестов у выдач: сама работа, иначе заголовок выдачи.
function sessionTitles(app, sessions) {
  const ids = field => [...new Set(sessions.map(session => session.getString(field)).filter(Boolean))];
  const titles = new Map(byIds(app, 'works', 'id', ids('work')).concat(byIds(app, 'mc_tests', 'id', ids('mc_test')))
    .map(row => [row.id, row.getString('title').trim()]));
  return session => {
    const shown = session.getString('student_title').trim();
    return titles.get(session.getString('work')) || titles.get(session.getString('mc_test'))
      || (GENERIC.test(normalize(shown)) ? '' : shown) || 'Тест без названия';
  };
}

// Кому назначена выдача: личная программа → один ученик, классы → их состав,
// общая ссылка без назначения → null (неизвестно).
function expectedStudents(app, owner, sessions, classes) {
  const items = byIds(app, 'study_program_items', 'session', sessions.map(session => session.id));
  const programs = new Map(byIds(app, 'study_programs', 'id',
    [...new Set(items.map(item => item.getString('program')).filter(Boolean))], 'owner = {:owner}', { owner: owner.id })
    .map(row => [row.id, row.getString('student')]));
  const personal = new Map();
  for (const item of items) {
    const student = programs.get(item.getString('program'));
    if (student) personal.set(item.getString('session'), student);
  }
  const rosters = new Map(classes.map(entry => [entry.id, entry.students.map(student => student.id)]));
  return session => {
    if (personal.has(session.id)) return [personal.get(session.id)];
    const groups = session.getStringSlice('groups');
    return groups.length ? [...new Set(groups.flatMap(id => rosters.get(id) || []))] : null;
  };
}

// Выдачи со сроком в окне [from, to): кто сдал к моменту `asOf`, кто нет.
function deadlines(app, owner, context, from, to, asOf) {
  const sessions = app.findRecordsByFilter('work_sessions',
    'owner = {:owner} && is_open = true && deadline >= {:from} && deadline < {:to}', 'deadline,id', 0, 0,
    { owner: owner.id, from: pbDate(from), to: pbDate(to) });
  if (!sessions.length) return [];
  const titleOf = sessionTitles(app, sessions);
  const expectedOf = expectedStudents(app, owner, sessions, context.classes);
  const attempts = byIds(app, 'attempts', 'session', sessions.map(session => session.id));
  const rows = new Map();
  for (const session of sessions) {
    const deadline = Date.parse(session.getString('deadline'));
    const title = titleOf(session);
    const key = title + '|' + deadline;
    const row = rows.get(key) || { title, deadline: moscow(deadline).slice(0, 16), strict: false,
      submitted: new Set(), expected: new Set(), started: new Set(), unknown: false };
    rows.set(key, row);
    row.strict = row.strict || session.getBool('strict_deadline');
    const expected = expectedOf(session);
    if (expected) expected.forEach(id => row.expected.add(id)); else row.unknown = true;
    for (const attempt of attempts) {
      if (attempt.getString('session') !== session.id) continue;
      const student = attempt.getString('student') || 'guest:' + attempt.id;
      if (finished(attempt)) {
        if (Date.parse(when(attempt)) < asOf) row.submitted.add(student);
      } else row.started.add(student);
    }
  }
  return [...rows.values()].map(row => {
    const missing = [...row.expected].filter(id => !row.submitted.has(id) && context.people.has(id));
    return { title: row.title, deadline: row.deadline, strict: row.strict, submitted: row.submitted.size,
      started: [...row.started].filter(id => !row.submitted.has(id)).length,
      // Общая ссылка: полного списка нет, пустой missing не значит «сдали все».
      expected_known: !row.unknown, expected: row.unknown ? null : row.expected.size,
      missing: missing.map(id => context.people.get(id).name).sort(byName) };
  });
}

function lessonsOf(app, owner, start, context) {
  const { lessonTimes, slotLabel } = require('./calendar_feed_lib.js');
  const names = new Map(context.classes.map(entry => [entry.id, entry.name]));
  return app.findRecordsByFilter('lessons',
    '(owner = {:owner} || group.co_teachers.id ?= {:owner} || shared_with.id ?= {:owner})'
      + ' && status != "cancelled" && date_plan >= {:from} && date_plan < {:to}', 'date_plan,id', 0, 0,
    { owner: owner.id, from: pbDate(start), to: pbDate(start + DAY) }).map(row => {
    const times = lessonTimes({ date_plan: row.getString('date_plan'), time_slot: row.getString('time_slot') });
    const groupId = row.getString('group');
    let className = names.get(groupId) || '';
    if (!className && groupId) {
      const group = app.findRecordsByFilter('teaching_groups', 'id = {:id}', '', 1, 0, { id: groupId })[0];
      className = group ? group.getString('name') : '';
    }
    const materials = parse(row, 'materials');
    return { id: row.id, title: row.getString('title'), class: className, slot: slotLabel(row.getString('time_slot')),
      start: times ? moscow(times.start).slice(11, 16) : '', end: times ? moscow(times.end).slice(11, 16) : '',
      materials: Array.isArray(materials) ? materials.length : 0, start_ms: times ? times.start : 0 };
  }).sort((a, b) => a.start_ms - b.start_ms).map(({ start_ms: _, ...lesson }) => lesson);
}

function morning(app, owner, day) {
  const start = dayStart(day);
  const context = loadClasses(app, owner);
  const events = app.findRecordsByFilter('school_events',
    'date_start < {:to} && ((date_end = "" && date_start >= {:from}) || date_end >= {:from})', 'date_start,id', 0, 0,
    { from: pbDate(start), to: pbDate(start + DAY) }).map(row => ({
    title: row.getString('title'), kind: row.getString('kind'),
    time: row.getBool('all_day') ? '' : moscow(Date.parse(row.getString('date_start'))).slice(11, 16),
  }));
  const todos = app.findRecordsByFilter('teacher_todos',
    'owner = {:owner} && done != true && due_date != "" && due_date < {:to}', 'due_date,id', 50, 0,
    { owner: owner.id, to: pbDate(start + DAY) }).map(row => {
    const due = moscowDay(Date.parse(row.getString('due_date')));
    return { title: row.getString('title'), due, overdue: due < day };
  });
  const lessons = lessonsOf(app, owner, start, context);
  const due = deadlines(app, owner, context, start, start + DAY, start + DAY);
  const holiday = events.some(event => event.kind === 'holiday');
  // В каникулы план и дела подождут, но свой урок или срок сдачи покажем.
  const empty = holiday ? !lessons.length && !due.length : !lessons.length && !events.length && !todos.length && !due.length;
  return { mode: 'morning', day, holiday, empty, lessons, events, todos, deadlines: due };
}

// Ответы попыток с первой сдачи: [{ attempt, number, task, correct, fixed }].
function firstAnswers(app, attempts, sessions) {
  const result = [];
  const plain = [];
  for (const attempt of attempts) {
    const drill = parse(attempt, 'drill_answers');
    if (!Array.isArray(drill) || !drill.length) { plain.push(attempt); continue; }
    drill.forEach((answer, index) => {
      const number = /q(\d+)$/.exec(String(answer?.key || ''));
      result.push({ attempt, number: number ? Number(number[1]) : index + 1, task: '', correct: !!answer?.correct, fixed: false });
    });
  }
  const rows = latestRows(byIds(app, 'attempt_answers', 'attempt', plain.map(attempt => attempt.id)));
  const variants = new Map(byIds(app, 'variants', 'id',
    [...new Set(plain.map(attempt => attempt.getString('variant')).filter(Boolean))]).map(row => [row.id, variantPositions(row)]));
  const tests = new Map(byIds(app, 'mc_tests', 'id',
    [...new Set(plain.map(attempt => sessions.get(attempt.getString('session'))?.getString('mc_test')).filter(Boolean))])
    .map(row => [row.id, row]));
  const attemptsById = new Map(plain.map(attempt => {
    const test = tests.get(sessions.get(attempt.getString('session'))?.getString('mc_test'));
    const where = test ? mcPositions(mcVariant(test, attempt)) : variants.get(attempt.getString('variant')) || {};
    return [attempt.id, { attempt, where }];
  }));
  for (const row of rows) {
    const { attempt, where } = attemptsById.get(row.getString('attempt'));
    const { first, fixed } = firstTry(attempt, row);
    const task = row.getString('task');
    result.push({ attempt, number: where[task] || null, task, correct: !!first.is_correct, fixed });
  }
  return result;
}

function submissions(app, owner, context, from, to) {
  const attempts = app.findRecordsByFilter('attempts',
    'session.owner = {:owner} && submitted_at >= {:from} && submitted_at < {:to} && (status = "submitted" || status = "corrected")',
    'submitted_at,id', 3000, 0, { owner: owner.id, from: pbDate(from), to: pbDate(to) });
  const sessions = new Map(byIds(app, 'work_sessions', 'id',
    [...new Set(attempts.map(attempt => attempt.getString('session')))]).map(row => [row.id, row]));
  const titleOf = sessionTitles(app, [...sessions.values()]);
  const rows = new Map();
  for (const attempt of attempts) {
    const session = sessions.get(attempt.getString('session'));
    const person = context.people.get(attempt.getString('student'));
    const className = person ? person.className : '';
    const key = (session.getString('work') || session.getString('mc_test') || session.id) + '|' + className;
    const row = rows.get(key) || { title: titleOf(session), class: className, attempts: 0, people: new Map() };
    rows.set(key, row);
    row.attempts++;
    const student = attempt.getString('student') || 'guest:' + attempt.id;
    row.people.set(student, (row.people.get(student) || []).concat(attempt));
  }
  const chosen = [...rows.values()].map(row => [...row.people.values()].map(list => pick(list, 'best')));
  const rowOf = new Map();
  chosen.forEach((list, index) => list.forEach(attempt => rowOf.set(attempt.id, index)));
  const cells = chosen.map(() => new Map());
  for (const answer of firstAnswers(app, chosen.flat(), sessions)) {
    if (!answer.number) continue;
    const cell = cells[rowOf.get(answer.attempt.id)];
    const item = cell.get(answer.number) || { number: answer.number, total: 0, wrong: 0 };
    item.total++;
    if (!answer.correct) item.wrong++;
    cell.set(answer.number, item);
  }
  return [...rows.values()].map((row, index) => ({
    title: row.title, class: row.class, students: row.people.size, attempts: row.attempts,
    average_percent: mean(chosen[index].map(share).filter(value => value !== null)),
    weak: [...cells[index].values()].filter(item => item.total >= MIN_ANSWERS && item.wrong * 2 > item.total)
      .sort((a, b) => b.wrong / b.total - a.wrong / a.total || a.number - b.number).slice(0, 5),
  })).sort((a, b) => byName(a.class || 'яяя', b.class || 'яяя') || byName(a.title, b.title));
}

function homeworkEvening(app, owner, from, to) {
  const { readHomework } = require('./hermes_homework_lib.js');
  const result = [];
  for (const series of readHomework(app, owner, { mode: 'series' }).items) {
    for (const test of readHomework(app, owner, { mode: 'status', series: series.id, last: '15' }).tests) {
      const inWindow = value => { const ms = Date.parse(value); return ms >= from && ms < to; };
      const submitted = test.students.filter(student => student.submitted_at && inWindow(student.submitted_at));
      const closed = inWindow(test.deadline);
      if (!submitted.length && !closed && !test.awaiting_review) continue;
      const percents = submitted.map(student => student.percent).filter(value => typeof value === 'number');
      result.push({ title: test.title, class: series.group_name, submitted: submitted.length, average_percent: mean(percents),
        awaiting_review: test.awaiting_review, deadline_passed: closed,
        missing: closed ? test.students.filter(student => ['started', 'pending', 'overdue'].includes(student.status))
          .map(student => student.name) : [] });
    }
  }
  return result;
}

function evening(app, owner, day) {
  const to = dayStart(day) + EVENING_HOUR * HOUR;
  const from = to - DAY;
  const context = loadClasses(app, owner);
  const works = submissions(app, owner, context, from, to);
  const passed = deadlines(app, owner, context, from, to, to);
  const homework = homeworkEvening(app, owner, from, to);
  return { mode: 'evening', day, from: moscow(from).slice(0, 16), to: moscow(to).slice(0, 16),
    empty: !works.length && !passed.length && !homework.length, works, deadlines: passed, homework };
}

function readDigest(app, owner, query) {
  needWorkspace(owner);
  const day = query.day || moscowDay(Date.now());
  if (query.mode === 'morning') return morning(app, owner, day);
  if (query.mode === 'evening') return evening(app, owner, day);
  throw new BadRequestError('Режим сводки: morning или evening.');
}

// Все слова запроса — слова имени; полное совпадение важнее частичного.
function matchStudents(students, wanted) {
  const query = normalize(wanted);
  if (!query) return [];
  const nameOf = student => normalize(student.getString('name') || student.getString('username'));
  const exact = students.filter(student => nameOf(student) === query);
  if (exact.length) return exact;
  const words = query.split(' ');
  return students.filter(student => { const own = nameOf(student).split(' '); return words.every(word => own.includes(word)); });
}

function readStudent(app, owner, query) {
  needWorkspace(owner);
  if (!normalize(query.name) || query.name.length > 200) throw new BadRequestError('Укажите имя или фамилию ученика.');
  const today = moscowDay(Date.now());
  const to = dayStart(query.to || today) + DAY;
  const from = query.from ? dayStart(query.from) : to - 60 * DAY;
  if (from >= to || to - from > 400 * DAY) throw new BadRequestError('Период — от одного до 400 дней.');
  const { classes, people } = loadClasses(app, owner);
  const all = [...new Map(classes.flatMap(entry => entry.students).map(student => [student.id, student])).values()];
  const found = matchStudents(all, query.name);
  if (found.length !== 1) {
    return { error: found.length ? 'ambiguous_student' : 'student_not_found',
      students: found.map(student => ({ name: people.get(student.id).name, class: people.get(student.id).className })) };
  }
  const student = found[0];
  const own = classes.filter(entry => entry.students.some(item => item.id === student.id));
  const range = { s: student.id, owner: owner.id, from: pbDate(from), to: pbDate(to) };

  const every = app.findRecordsByFilter('attempts', 'student = {:s} && session.owner = {:owner}', 'created,id', 0, 0,
    { s: student.id, owner: owner.id });
  const done = every.filter(attempt => finished(attempt) && Date.parse(when(attempt)) >= from && Date.parse(when(attempt)) < to)
    .sort((a, b) => Date.parse(when(a)) - Date.parse(when(b)));
  const sessions = new Map(byIds(app, 'work_sessions', 'id',
    [...new Set(every.map(attempt => attempt.getString('session')))]).map(row => [row.id, row]));
  const finishedSessions = new Set(every.filter(finished).map(attempt => attempt.getString('session')));
  const startedSessions = new Set(every.filter(attempt => !finished(attempt)).map(attempt => attempt.getString('session')));
  // Долги: открытые выдачи, назначенные классу ученика или ему лично, и начатые.
  const assigned = own.flatMap(entry => app.findRecordsByFilter('work_sessions',
    'owner = {:owner} && is_open = true && groups.id ?= {:group}', 'created,id', 0, 0, { owner: owner.id, group: entry.id }));
  const programs = app.findRecordsByFilter('study_programs', 'student = {:s} && owner = {:owner}', '', 0, 0,
    { s: student.id, owner: owner.id });
  const personal = byIds(app, 'work_sessions', 'id', [...new Set(byIds(app, 'study_program_items', 'program', programs.map(row => row.id))
    .map(item => item.getString('session')).filter(Boolean))], 'owner = {:owner}', { owner: owner.id });
  const open = [...new Map(assigned.concat(personal, [...startedSessions].map(id => sessions.get(id)))
    .filter(session => session && session.getBool('is_open') && !finishedSessions.has(session.id))
    .map(session => [session.id, session])).values()];
  const titleOf = sessionTitles(app, [...sessions.values()].concat(open));

  const works = done.map(attempt => {
    const remediation = parse(attempt, 'remediation');
    const value = share(attempt);
    return { title: titleOf(sessions.get(attempt.getString('session'))), date: moscowDay(Date.parse(when(attempt))),
      score: attempt.getFloat('score'), max_score: attempt.getFloat('total') || null,
      percent: value === null ? null : Math.round(value), remediation: !!remediation?.submitted_at };
  });
  const half = Math.floor(works.length / 2);
  const values = list => list.map(item => item.percent).filter(value => value !== null);

  // Темы — по первой сдаче каждой выдачи, до работы над ошибками.
  const firstBySession = new Map();
  for (const attempt of done) if (!firstBySession.has(attempt.getString('session'))) firstBySession.set(attempt.getString('session'), attempt);
  const answers = firstAnswers(app, [...firstBySession.values()], sessions);
  const tasks = new Map(byIds(app, 'tasks', 'id', [...new Set(answers.map(item => item.task).filter(Boolean))]).map(row => [row.id, row]));
  const topics = new Map(byIds(app, 'topics', 'id', [...new Set([...tasks.values()].map(row => row.getString('topic')).filter(Boolean))])
    .map(row => [row.id, row.getString('title')]));
  const subtopics = new Map(byIds(app, 'subtopics', 'id', [...new Set([...tasks.values()].flatMap(row => row.getStringSlice('subtopic')))])
    .map(row => [row.id, row.getString('name')]));
  const byTopic = new Map();
  let untagged = 0;
  for (const answer of answers) {
    const task = tasks.get(answer.task);
    const topic = task ? topics.get(task.getString('topic')) : '';
    if (!topic) { untagged++; continue; }
    const subtopic = task.getStringSlice('subtopic').map(id => subtopics.get(id)).filter(Boolean).join(', ');
    const key = topic + '|' + subtopic;
    const row = byTopic.get(key) || { topic, subtopic, total: 0, correct: 0, fixed_in_remediation: 0 };
    row.total++;
    if (answer.correct) row.correct++;
    if (answer.fixed) row.fixed_in_remediation++;
    byTopic.set(key, row);
  }

  const marks = app.findRecordsByFilter('journal_marks',
    'student = {:s} && col.group.owner = {:owner} && col.date >= {:from} && col.date < {:to}', 'id', 0, 0, range);
  const columns = new Map(byIds(app, 'journal_columns', 'id', marks.map(mark => mark.getString('col'))).map(row => [row.id, row]));
  const attendance = { present: 0, late: 0, absent: 0, excused: 0 };
  for (const row of app.findRecordsByFilter('lesson_attendance',
    'student = {:s} && lesson.owner = {:owner} && lesson.date_plan >= {:from} && lesson.date_plan < {:to}', '', 0, 0, range)) {
    const status = row.getString('status');
    if (attendance[status] !== undefined) attendance[status]++;
  }
  return {
    student: { name: people.get(student.id).name, classes: own.map(entry => entry.name) },
    period: { from: moscowDay(from), to: moscowDay(to - DAY) },
    summary: { submitted: works.length, average_percent: mean(values(works)),
      // Меньше четырёх работ — динамика не показательна.
      trend: works.length >= 4 ? { earlier: mean(values(works.slice(0, half))), later: mean(values(works.slice(half))) } : null },
    works,
    by_topic: [...byTopic.values()].map(row => ({ ...row, percent: percent(row.correct, row.total), few_answers: row.total < 3 }))
      .sort((a, b) => a.percent - b.percent || b.total - a.total),
    answers_without_topic: untagged,
    not_submitted: open.map(session => ({ title: titleOf(session), started: startedSessions.has(session.id),
      deadline: session.getString('deadline') ? moscow(Date.parse(session.getString('deadline'))).slice(0, 16) : '',
      url: `https://student.oipav.ru/student/${session.id}` })),
    marks: marks.map(mark => {
      const column = columns.get(mark.getString('col'));
      return { title: column.getString('title'), date: column.getString('date').slice(0, 10), category: column.getString('category'),
        scale: ['work', 'session'].includes(column.getString('source')) ? 'percent' : column.getString('scale') || 'points',
        max_score: column.getFloat('max_score') || null, value: mark.getString('value'), comment: mark.getString('comment') };
    }).sort((a, b) => a.date.localeCompare(b.date)),
    attendance,
    policy: { answers: 'first_try_before_remediation', creates_records: false },
  };
}

module.exports = { readDigest, readStudent, matchStudents, loadClasses };
