// POCKETBASE_BIN=/path/to/pocketbase node pocketbase/tests/hermes-class.integration.mjs
// Гермес: сводки дня, карточка ученика, выдача работ, отметки журнала, тренажёры.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { copyFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout } from 'node:timers/promises';

const binary = process.env.POCKETBASE_BIN;
assert(binary, 'Укажите POCKETBASE_BIN');
const dir = await mkdtemp(join(tmpdir(), 'lemma-hermes-class-'));
const hooks = join(dir, 'hooks');
const migrations = join(dir, 'migrations');
const key = '7'.repeat(64);
const id = (prefix, i) => prefix + String(i).padStart(14, '0');
const owner = id('t', 1);
let server;
let logs = '';

try {
  await Promise.all([mkdir(hooks), mkdir(migrations)]);
  for (const name of ['1790900000_daily_tests.js', '1791000000_daily_test_journal.js', '1791100000_daily_test_recipients.js',
    '1791200000_daily_tests_extended.js', '1791400000_daily_test_attempt_history.js', '1791500000_daily_test_library.js',
    '1791600000_daily_result_tool_settings.js', '1796000000_daily_test_remediation.js']) {
    await copyFile(new URL(`../pb_migrations/${name}`, import.meta.url), join(migrations, name));
  }
  for (const name of ['hermes_training_lib.js', 'hermes_journal_lib.js', 'hermes_answers_lib.js', 'hermes_works_lib.js',
    'hermes_homework_lib.js', 'hermes_digest.pb.js', 'hermes_digest_lib.js', 'hermes_class.pb.js', 'hermes_class_lib.js',
    'calendar_feed_lib.js', 'lab_trainer_lib.js', 'daily_tests_lib.js', 'daily_tests_analytics_lib.js', 'daily_tests_extended_lib.js',
    'daily_test_tools_lib.js', 'daily_test_history_lib.js', 'work_results_lib.js', 'daily_test_credit_lib.js']) {
    await copyFile(new URL(`../pb_hooks/${name}`, import.meta.url), join(hooks, name));
  }
  await writeFile(join(migrations, '1700000000_fixture.js'), `
    migrate(app => {
      const f = (type, ...names) => names.map(name => ({ name, type }));
      const text = (...names) => f('text', ...names);
      const bool = (...names) => f('bool', ...names);
      const number = (...names) => f('number', ...names);
      const date = (...names) => f('date', ...names);
      const json = (...names) => f('json', ...names);
      const rel = (name, to, maxSelect = 1) => ({ name, type: 'relation', maxSelect, collectionId: app.findCollectionByNameOrId(to).id });
      const stamps = [{ name: 'created', type: 'autodate', onCreate: true }, { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true }];
      const create = (name, fields, type = 'base') => app.save(new Collection({ name, type, fields }));
      create('teachers', [...text('name', 'role'), ...json('allowed_sections')], 'auth');
      create('teaching_groups', [...text('name', 'year', 'kind'), rel('owner', 'teachers'), rel('co_teachers', 'teachers', 10), ...bool('archived', 'completed')]);
      create('students', [...text('name', 'status'), ...bool('external'), rel('teaching_group', 'teaching_groups')], 'auth');
      create('group_memberships', [rel('group', 'teaching_groups'), rel('student', 'students'), ...text('status', 'year')]);
      create('course_members', [rel('course', 'teaching_groups'), rel('student', 'students'), ...bool('active')]);
      create('topics', [...text('title', 'exam_type'), ...number('ege_number'), ...bool('archived')]);
      create('subtopics', [...text('name'), rel('topic', 'topics')]);
      create('tasks', [...text('code', 'answer'), rel('topic', 'topics'), rel('subtopic', 'subtopics', 10)]);
      create('works', [...text('title'), rel('owner', 'teachers'), ...bool('archived')]);
      create('variants', [rel('work', 'works'), rel('tasks', 'tasks', 40), ...number('number'), ...json('order')]);
      create('mc_tests', [...text('title'), ...json('variants')]);
      create('lessons', [...text('title', 'time_slot', 'status'), rel('owner', 'teachers'), rel('group', 'teaching_groups'),
        rel('shared_with', 'teachers', 10), ...date('date_plan'), ...json('materials')]);
      create('lesson_attendance', [rel('lesson', 'lessons'), rel('student', 'students'), ...text('status')]);
      create('school_events', [...text('title', 'kind'), ...date('date_start', 'date_end'), ...bool('all_day')]);
      create('teacher_todos', [...text('title'), rel('owner', 'teachers'), ...bool('done'), ...date('due_date')]);
      create('work_sessions', [rel('owner', 'teachers'), rel('work', 'works'), rel('mc_test', 'mc_tests'), rel('groups', 'teaching_groups', 50),
        ...text('student_title'), ...bool('is_open', 'strict_deadline', 'allow_remediation', 'results_hidden', 'achievements_enabled'),
        ...date('deadline'), ...number('max_attempts'), ...stamps]);
      create('attempts', [rel('session', 'work_sessions'), rel('student', 'students'), rel('variant', 'variants'), ...text('status', 'mc_variant'),
        ...number('score', 'total'), ...date('submitted_at'), ...json('drill_answers', 'remediation'), ...stamps]);
      create('attempt_answers', [rel('attempt', 'attempts'), rel('task', 'tasks'), ...text('answer_raw'), ...bool('is_correct'), ...stamps]);
      create('study_programs', [rel('owner', 'teachers'), rel('student', 'students')]);
      create('study_program_items', [rel('program', 'study_programs'), rel('session', 'work_sessions')]);
      create('journal_blocks', [rel('group', 'teaching_groups'), ...text('kind', 'title')]);
      create('journal_columns', [rel('owner', 'teachers'), rel('group', 'teaching_groups'), ...text('title', 'category', 'scale', 'source'),
        ...date('date'), ...number('max_score'), ...json('ref'), rel('work', 'works'), rel('session', 'work_sessions'), ...stamps]);
      create('journal_marks', [rel('owner', 'teachers'), rel('col', 'journal_columns'), rel('student', 'students'), ...text('value', 'comment'), ...stamps]);
      create('lab_trainer_classes', [rel('owner', 'teachers'), rel('group', 'teaching_groups'), ...text('trainer'), ...bool('enabled')]);
      create('audit_log', text('teacher_id', 'teacher_name', 'action', 'collection_name', 'record_id', 'record_summary'));
    });
  `);
  await writeFile(join(migrations, '1799000000_seed.js'), `
    migrate(app => {
      const id = (prefix, i) => prefix + String(i).padStart(14, '0');
      const seed = (name, rowId, values) => {
        const row = new Record(app.findCollectionByNameOrId(name));
        row.load({ ...values, id: rowId });
        if (['teachers', 'students'].includes(name)) { row.set('email', rowId + '@example.test'); row.setPassword('Syntheticfixture-26'); }
        app.save(row);
        return rowId;
      };
      const owner = seed('teachers', id('t', 1), { name: 'Учитель', role: 'editor', allowed_sections: ['workspace', 'works', 'lab', 'daily-tests'] });
      const alien = seed('teachers', id('t', 2), { name: 'Коллега', role: 'editor' });
      const group = seed('teaching_groups', id('g', 1), { owner, name: '10 А', year: '2026/2027', kind: 'class' });
      const other = seed('teaching_groups', id('g', 2), { owner: alien, name: 'Чужой', year: '2026/2027', kind: 'class' });
      const names = ['Иванов Пётр', 'Иванова Анна', 'Петров Олег', 'Сидоренко Яна', 'Орлов Илья', 'Белова Нина'];
      const pupils = names.map((name, i) => seed('students', id('p', i), { name, teaching_group: group, external: i === 5 }));
      pupils.forEach((student, i) => seed('group_memberships', id('m', i), { group, student, status: 'active' }));
      const stranger = seed('students', id('p', 9), { name: 'Чужой Ученик', teaching_group: other });
      const topic = seed('topics', id('b', 1), { title: 'Логарифмы', exam_type: 'ege_profile', ege_number: 7 });
      const sub = seed('subtopics', id('u', 1), { name: 'Свойства', topic });
      const tasks = [1, 2].map(i => seed('tasks', id('a', i), { code: '7-00' + i, answer: '1', topic, subtopic: [sub] }));
      const work = seed('works', id('w', 1), { title: 'Логарифмы 1', owner });
      const fresh = seed('works', id('w', 2), { title: 'Логарифмы 2', owner });
      const foreignWork = seed('works', id('w', 3), { title: 'Чужая работа', owner: alien });
      const empty = seed('works', id('w', 4), { title: 'Пустая', owner });
      const order = tasks.map((taskId, position) => ({ taskId, position }));
      const variant = seed('variants', id('v', 1), { work, tasks, number: 1, order });
      seed('variants', id('v', 2), { work: fresh, tasks, number: 1, order });
      // Старая ссылка без классов; срок — 10 декабря 18:00 МСК; у коллеги — такая же.
      const session = seed('work_sessions', id('s', 1), { owner, work: fresh, is_open: true, student_title: 'Самостоятельная работа' });
      const assigned = seed('work_sessions', id('s', 2), { owner, work, groups: [group], is_open: true, deadline: '2026-12-10 15:00:00.000Z' });
      const foreign = seed('work_sessions', id('s', 3), { owner: alien, work: foreignWork, groups: [other], is_open: true, deadline: '2026-12-10 15:00:00.000Z' });
      const personal = seed('work_sessions', id('s', 4), { owner, work: fresh, is_open: true, deadline: '2026-12-10 15:00:00.000Z', student_title: 'Каникулы' });
      const program = seed('study_programs', id('z', 1), { owner, student: pupils[3] });
      seed('study_program_items', id('y', 1), { program, session: personal });
      let n = 0;
      const attempt = (session, student, submitted_at, right, extra = {}) => {
        const attemptId = seed('attempts', id('e', ++n), { session, student, status: 'submitted', submitted_at, score: right.filter(Boolean).length,
          total: 2, variant, ...extra });
        if (!extra.drill_answers) right.forEach((is_correct, i) => seed('attempt_answers', id('r', n * 10 + i),
          { attempt: attemptId, task: tasks[i], is_correct, answer_raw: is_correct ? '1' : '5' }));
        return attemptId;
      };
      // Окно 10 декабря: 9-го 20:00 — 10-го 20:00 МСК (17:00Z). Граница начала входит, конца — нет.
      attempt(assigned, pupils[0], '2026-12-09 17:00:00.000Z', [true, false]);
      attempt(assigned, pupils[1], '2026-12-10 10:00:00.000Z', [true, false]);
      attempt(assigned, pupils[2], '2026-12-10 10:00:00.000Z', [true, true], { score: 2, remediation: {
        submitted_at: '2026-12-10 11:00:00.000Z', applied: true, original_score: 1, answers: { [tasks[1]]: { is_correct: true } },
        original_answers: { [tasks[1]]: { answer_raw: '5', is_correct: false } } } });
      attempt(assigned, pupils[4], '2026-12-10 10:00:00.000Z', [false, false]);
      attempt(assigned, pupils[4], '2026-12-10 12:00:00.000Z', [true, false]);
      attempt(assigned, pupils[5], '2026-12-10 12:00:00.000Z', [true, false]);
      attempt(assigned, pupils[0], '2026-12-10 17:00:00.000Z', [true, true]);
      attempt(foreign, stranger, '2026-12-10 10:00:00.000Z', [true, true]);
      attempt(session, pupils[0], '2026-12-12 10:00:00.000Z', [], { score: 1, total: 2,
        drill_answers: [{ key: 'v1-q1', given: '1', correct: true }, { key: 'v1-q2', given: null, correct: false }] });
      seed('attempts', id('e', 90), { session: assigned, student: pupils[3], status: 'started', variant, score: 0, total: 2 });
      const lesson = seed('lessons', id('l', 1), { owner, group, title: 'Логарифм', time_slot: '2', status: 'planned',
        date_plan: '2026-12-10 09:00:00.000Z', materials: [{ type: 'work', id: work }] });
      seed('lessons', id('l', 2), { owner, group, title: 'Поздно вечером накануне', status: 'planned', date_plan: '2026-12-09 20:59:00.000Z' });
      seed('lessons', id('l', 3), { owner, group, title: 'Отменён', status: 'cancelled', date_plan: '2026-12-10 07:15:00.000Z' });
      seed('lessons', id('l', 4), { owner: alien, group: other, title: 'Чужой урок', status: 'planned', date_plan: '2026-12-10 07:15:00.000Z' });
      seed('lesson_attendance', id('q', 1), { lesson, student: pupils[0], status: 'late' });
      seed('teacher_todos', id('d', 1), { owner, title: 'Старое дело', due_date: '2026-12-08 12:00:00.000Z' });
      seed('teacher_todos', id('d', 2), { owner, title: 'Сделано', done: true, due_date: '2026-12-10 12:00:00.000Z' });
      seed('teacher_todos', id('d', 3), { owner: alien, title: 'Чужое дело', due_date: '2026-12-10 12:00:00.000Z' });
      seed('school_events', id('h', 1), { title: 'Зимние каникулы', kind: 'holiday', all_day: true,
        date_start: '2026-12-28 12:00:00.000Z', date_end: '2027-01-10 12:00:00.000Z' });
      const series = seed('daily_test_series', id('f', 1), { owner, group, title: 'ДТ 10 А', exam_type: 'base', state: 'active' });
      const daily = seed('daily_tests', id('x', 1), { series, title: 'ДТ 1', sequence: 1, state: 'published',
        opens_at: '2026-12-08 06:00:00.000Z', deadline: '2026-12-10 16:00:00.000Z', snapshot: { variants: [{ number: 1, tasks: [{ number: 1 }] }] } });
      [{ state: 'submitted', grading_state: 'graded', score: 3, max_score: 4, submitted_at: '2026-12-10 09:00:00.000Z', timeliness: 'on_time' },
       { state: 'submitted', grading_state: 'awaiting_review', submitted_at: '2026-12-10 09:30:00.000Z' }, { state: 'assigned', grading_state: 'pending' }]
        .forEach((values, i) => seed('daily_test_assignments', id('k', i), { test: daily, student: pupils[i], student_name: names[i], variant: 1, ...values }));
      const column = seed('journal_columns', id('c', 1), { owner, group, title: 'Опрос', source: 'manual', scale: 'grade', date: '2026-12-10 12:00:00.000Z' });
      seed('journal_columns', id('c', 2), { owner, group, title: 'Логарифмы 1', source: 'work', work, date: '2026-12-10 12:00:00.000Z' });
      seed('journal_columns', id('c', 3), { owner: alien, group: other, title: 'Чужая', source: 'manual', scale: 'grade', date: '2026-12-10 12:00:00.000Z' });
      seed('journal_marks', id('n', 1), { owner, col: column, student: pupils[0], value: '4-', comment: 'у доски' });
    });
  `);
  const probe = net.createServer().listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const address = `127.0.0.1:${probe.address().port}`;
  await new Promise(resolve => probe.close(resolve));
  server = spawn(binary, ['serve', '--http', address, '--dir', join(dir, 'data'), '--migrationsDir', migrations, '--hooksDir', hooks], {
    env: { ...process.env, LEMMA_HERMES_TRAINING_OWNER: owner,
      LEMMA_HERMES_TRAINING_TOKEN_HASH: createHash('sha256').update(key).digest('hex') },
  });
  for (const stream of [server.stdout, server.stderr]) stream.on('data', data => { logs += data; });
  let ready = false;
  for (let tries = 0; tries < 200 && server.exitCode === null && !ready; tries++) {
    ready = await fetch(`http://${address}/api/health`).then(response => response.ok, () => false);
    if (!ready) await setTimeout(50);
  }
  assert(ready, logs);
  const call = async (path, { params = {}, body, token = key, status = 200 } = {}) => {
    const response = await fetch(`http://${address}/api/lemma/hermes-training/${path}?${new URLSearchParams(params)}`, {
      method: body ? 'POST' : 'GET', headers: { 'X-Lemma-Training-Token': token, 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
    });
    const result = await response.json();
    assert.equal(response.status, status, JSON.stringify(result) + '\n' + logs.slice(-2500));
    return result;
  };
  const read = (path, params, options) => call(path, { params, ...options });
  const write = (action, plan, options) => call('class', { body: { action, ...plan }, ...options });

  // ─── Сводки ───
  await read('digest', { mode: 'morning' }, { token: '', status: 401 });
  await read('digest', { mode: 'morning', day: '2026-02-31' }, { status: 400 });
  await read('digest', { mode: 'noon' }, { status: 400 });
  const morning = await read('digest', { mode: 'morning', day: '2026-12-10' });
  assert.equal(morning.empty, false);
  assert.deepEqual(morning.lessons.map(({ id: _, ...lesson }) => lesson),
    [{ title: 'Логарифм', class: '10 А', slot: '2-я пара', start: '12:00', end: '13:45', materials: 1 }]);
  assert.deepEqual(morning.todos, [{ title: 'Старое дело', due: '2026-12-08', overdue: true }]);
  const due = Object.fromEntries(morning.deadlines.map(row => [row.title, row]));
  assert.deepEqual(Object.keys(due).sort(), ['Логарифмы 1', 'Логарифмы 2']);
  assert.deepEqual(due['Логарифмы 1'].missing, ['Сидоренко Яна']);
  assert.equal(due['Логарифмы 1'].started, 1);
  assert.equal(due['Логарифмы 1'].deadline, '2026-12-10T18:00');
  assert.deepEqual(due['Логарифмы 2'].missing, ['Сидоренко Яна']);
  assert.equal(due['Логарифмы 2'].expected, 1);
  const holiday = await read('digest', { mode: 'morning', day: '2026-12-30' });
  assert.deepEqual([holiday.holiday, holiday.empty], [true, true]);

  const evening = await read('digest', { mode: 'evening', day: '2026-12-10' });
  assert.equal(evening.works.length, 1);
  const [row] = evening.works;
  assert.deepEqual([row.title, row.class, row.students, row.attempts], ['Логарифмы 1', '10 А', 5, 6]);
  // Лучшие попытки окна: 50, 50, 100 (после РНО), 50, 50.
  assert.equal(row.average_percent, 60);
  // №2 не решил никто: исправленное в РНО первой сдачей не считается.
  assert.deepEqual(row.weak, [{ number: 2, total: 5, wrong: 5 }]);
  assert.equal(evening.deadlines.length, 2);
  assert.deepEqual(evening.homework, [{ title: 'ДТ 1', class: '10 А', submitted: 2, average_percent: 75, awaiting_review: 1,
    deadline_passed: true, missing: ['Петров Олег'] }]);
  const next = await read('digest', { mode: 'evening', day: '2026-12-11' });
  assert.deepEqual(next.works.map(item => [item.students, item.average_percent]), [[1, 100]]);
  // Непроверенная сдача напоминает о себе и в тихий день.
  const quiet = await read('digest', { mode: 'evening', day: '2026-12-20' });
  assert.deepEqual([quiet.works, quiet.deadlines, quiet.homework.map(item => [item.submitted, item.awaiting_review])], [[], [], [[0, 1]]]);

  // ─── Карточка ученика ───
  const period = { from: '2026-12-01', to: '2026-12-31' };
  assert.equal((await read('student', { name: 'Никто', ...period })).error, 'student_not_found');
  assert.equal((await read('student', { name: 'Чужой', ...period })).error, 'student_not_found');
  await read('student', { name: '' }, { status: 400 });
  const card = await read('student', { name: 'иванов', ...period });
  assert.deepEqual(card.student, { name: 'Иванов Пётр', classes: ['10 А'] });
  assert.deepEqual(card.works.map(item => [item.title, item.date, item.percent]),
    [['Логарифмы 1', '2026-12-09', 50], ['Логарифмы 1', '2026-12-10', 100], ['Логарифмы 2', '2026-12-12', 50]]);
  assert.equal(card.summary.trend, null);
  assert.deepEqual(card.by_topic, [{ topic: 'Логарифмы', subtopic: 'Свойства', total: 2, correct: 1, fixed_in_remediation: 0, percent: 50, few_answers: true }]);
  assert.equal(card.answers_without_topic, 2);
  assert.deepEqual(card.marks.map(mark => [mark.title, mark.value, mark.comment]), [['Опрос', '4-', 'у доски']]);
  assert.equal(card.attendance.late, 1);
  assert.equal(card.not_submitted.length, 0);
  const debtor = await read('student', { name: 'Сидоренко', ...period });
  assert.deepEqual(debtor.not_submitted.map(item => [item.title, item.started]).sort(), [['Логарифмы 1', true], ['Логарифмы 2', false]]);
  assert.equal((await read('student', { name: 'Петров', ...period })).by_topic[0].fixed_in_remediation, 1);

  // ─── Выдача ───
  const plan = { work: id('w', 2), groups: [id('g', 1)], settings: { deadline: '2099-01-15T18:00', strict_deadline: true, max_attempts: 2, allow_remediation: true } };
  await write('issue', plan, { status: 400 });
  await write('issue', { ...plan, save: false, work: id('w', 3) }, { status: 403 });
  await write('issue', { ...plan, save: false, work: id('w', 4) }, { status: 400 });
  await write('issue', { ...plan, save: false, groups: [id('g', 2)] }, { status: 404 });
  await write('issue', { ...plan, save: false, settings: { deadline: '2020-01-01T10:00' } }, { status: 400 });
  await write('issue', { ...plan, save: false, settings: { deadline: '2099-02-31T10:00' } }, { status: 400 });
  await write('issue', { ...plan, save: false, settings: { strict_deadline: true } }, { status: 400 });
  await write('issue', { ...plan, save: false, settings: { owner: 'x' } }, { status: 400 });
  await write('issue', { save: false, work: id('w', 1), groups: [id('g', 1)] }, { status: 400 });
  const issues = async () => (await read('class', { mode: 'issues', work: id('w', 2) })).issues;
  const dry = await write('issue', { ...plan, save: false });
  assert.deepEqual([dry.saved, dry.applied, dry.issue.deadline, dry.issue.max_attempts, dry.students[0].count], [false, false, '2099-01-15T18:00', 2, 6]);
  assert.equal(dry.warnings.length, 2);
  assert.equal((await issues()).length, 2);
  const saved = await write('issue', { ...plan, save: true });
  const again = await write('issue', { ...plan, save: true });
  assert.equal(again.issue.id, saved.issue.id);
  assert.equal(again.issue.updated, saved.issue.updated);
  assert.equal((await issues()).length, 3);
  assert.deepEqual(saved.issue.groups, [{ id: id('g', 1), name: '10 А' }]);
  assert.equal(saved.issue.is_open, true);
  await write('issue', { ...plan, save: true, settings: {} }, { status: 400 });

  const change = { issue: saved.issue.id, expected_updated: saved.issue.updated, changes: { deadline: '2099-02-01T20:00', max_attempts: 1 } };
  await write('update-issue', { ...change, save: true, expected_updated: 'x' }, { status: 400 });
  await write('update-issue', { ...change, save: true, issue: id('s', 3) }, { status: 404 });
  await write('update-issue', { ...change, save: true, changes: { deadline: null } }, { status: 400 });
  assert.equal((await write('update-issue', { ...change, save: false })).applied, false);
  const updated = await write('update-issue', { ...change, save: true });
  assert.deepEqual([updated.before.deadline, updated.issue.deadline, updated.issue.max_attempts, updated.issue.strict_deadline],
    ['2099-01-15T18:00', '2099-02-01T20:00', 1, true]);
  assert.equal((await write('update-issue', { ...change, save: true })).applied, true);
  const [old] = (await read('class', { mode: 'issues', work: id('w', 1) })).issues;
  assert.deepEqual([old.submitted, old.in_progress], [7, 1]);
  const closing = await write('update-issue', { save: false, issue: old.id, expected_updated: old.updated, changes: { is_open: false } });
  assert.equal(closing.warnings.length, 1);

  // ─── Журнал ───
  await read('class', { mode: 'columns', group: id('g', 2) }, { status: 404 });
  const columns = async () => read('class', { mode: 'columns', group: id('g', 1) });
  assert.deepEqual((await columns()).columns.map(column => [column.title, column.marks]), [['Опрос', 1]]);
  const marks = { group: id('g', 1), column: { title: 'Устный счёт', date: '2026-12-14', scale: 'grade' },
    marks: [{ student: 'Иванов', value: '5' }, { student: 'Иванова', value: '4−' }, { student: 'Петров', value: 'н' }, { student: 'сидоренко яна', value: '.3' }] };
  const draft = await write('marks', { ...marks, save: false });
  assert.deepEqual(draft.marks.map(mark => mark.value), ['5', '4-', 'н', '.3']);
  assert.deepEqual([draft.column.new, draft.problems, draft.without_mark], [true, [], ['Белова Нина', 'Орлов Илья']]);
  assert.equal((await columns()).columns.length, 1);
  const written = await write('marks', { ...marks, save: true });
  const repeat = await write('marks', { ...marks, save: true });
  assert.deepEqual([written.marks.every(mark => mark.changed), repeat.marks.some(mark => mark.changed), repeat.column.new], [true, false, false]);
  assert.equal((await columns()).columns[0].marks, 4);
  const bad = { group: id('g', 1), column: { id: id('c', 1) }, marks: [
    { student: 'Иванов', value: '5' }, { student: 'Кузнецов', value: '5' }, { student: 'Петров', value: '6' },
    { student: 'Орлов', value: '4' }, { student: 'Орлов Илья', value: '5' }] };
  assert.deepEqual((await write('marks', { ...bad, save: false })).problems.map(item => item.error),
    ['mark_exists', 'student_not_found', 'bad_value', 'duplicate_student']);
  await write('marks', { ...bad, save: true }, { status: 400 });
  assert.equal((await columns()).columns.find(column => column.title === 'Опрос').marks, 1);
  const replaced = await write('marks', { ...bad, save: true, marks: [{ student: 'Иванов', value: '5', before: '4-' }] });
  assert.deepEqual(replaced.marks, [{ student: 'Иванов Пётр', before: '4-', value: '5', comment: 'у доски', changed: true }]);
  await write('marks', { ...bad, save: false, column: { id: id('c', 2) } }, { status: 400 });
  await write('marks', { ...bad, save: false, column: { id: id('c', 3) } }, { status: 404 });
  await write('marks', { ...marks, save: false, column: { ...marks.column, scale: 'points' } }, { status: 400 });
  await write('marks', { ...marks, save: false, column: { title: 'Опрос', date: '2026-12-10', scale: 'grade' } }, { status: 400 });
  const points = await write('marks', { group: id('g', 1), save: false, column: { title: 'Баллы', date: '2026-12-15', scale: 'points', max_score: 10 },
    marks: [{ student: 'Петров', value: '7,5' }, { student: 'Орлов', value: '11' }] });
  assert.deepEqual([points.marks[0].value, points.problems[0].error], ['7.5', 'bad_value']);

  // ─── Тренажёры ───
  const toggle = { group: id('g', 1), trainer: 'logeq', enabled: true };
  assert.equal((await write('trainer', { ...toggle, save: false })).changed, true);
  const enabled = async () => (await read('class', { mode: 'trainers', group: id('g', 1) })).trainers.filter(item => item.enabled).map(item => item.key);
  assert.deepEqual(await enabled(), []);
  await write('trainer', { ...toggle, save: true });
  assert.equal((await write('trainer', { ...toggle, save: true })).changed, false);
  assert.deepEqual(await enabled(), ['logeq']);
  await write('trainer', { ...toggle, save: true, trainer: 'constructor' }, { status: 400 });
  await write('delete', {}, { status: 400 });
  console.log('Проверены сводки, карточка ученика, выдача, отметки и тренажёры.');
} finally {
  if (server?.exitCode === null && server.signalCode === null) {
    server.kill('SIGTERM');
    await once(server, 'exit');
  }
  await rm(dir, { recursive: true, force: true });
}
