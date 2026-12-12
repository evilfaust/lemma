// Только синтетическая БД, никакого соединения с VPS.
// POCKETBASE_BIN=/opt/homebrew/bin/pocketbase node pocketbase/tests/hermes-homework.integration.mjs
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { copyFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout } from 'node:timers/promises';

const binary = process.env.POCKETBASE_BIN;
assert(binary, 'Укажите POCKETBASE_BIN');
const root = fileURLToPath(new URL('..', import.meta.url));
const dir = await mkdtemp(join(tmpdir(), 'lemma-hermes-homework-'));
const hooks = join(dir, 'hooks');
const migrations = join(dir, 'migrations');
const key = '3'.repeat(64);
const owner = 't11111111111111';
let server;
let logs = '';

try {
  await Promise.all([mkdir(hooks), mkdir(migrations)]);
  for (const name of ['1790900000_daily_tests.js', '1791000000_daily_test_journal.js', '1791100000_daily_test_recipients.js',
    '1791200000_daily_tests_extended.js', '1791400000_daily_test_attempt_history.js', '1791500000_daily_test_library.js',
    '1791600000_daily_result_tool_settings.js', '1796000000_daily_test_remediation.js']) {
    await copyFile(join(root, 'pb_migrations', name), join(migrations, name));
  }
  for (const name of ['hermes_training_lib.js', 'hermes_journal.pb.js', 'hermes_journal_lib.js', 'hermes_answers_lib.js',
    'hermes_homework_lib.js', 'daily_tests_lib.js', 'daily_tests_analytics_lib.js', 'daily_tests_extended_lib.js',
    'daily_test_tools_lib.js', 'daily_test_history_lib.js', 'work_results_lib.js', 'daily_test_credit_lib.js']) {
    await copyFile(join(root, 'pb_hooks', name), join(hooks, name));
  }
  await writeFile(join(migrations, '1700000000_fixture.js'), `
    migrate(app => {
      const text = name => ({ name, type: 'text' });
      const bool = name => ({ name, type: 'bool' });
      const number = name => ({ name, type: 'number' });
      const relation = (name, collection, maxSelect = 1) => ({ name, type: 'relation', collectionId: app.findCollectionByNameOrId(collection).id, maxSelect });
      const collection = (name, fields = [], type = 'base') => app.save(new Collection({ name, type, fields }));
      collection('teachers', [text('name'), text('role'), { name: 'allowed_sections', type: 'json' }], 'auth');
      collection('teaching_groups', [text('name'), text('kind'), text('year'), relation('owner', 'teachers'), relation('co_teachers', 'teachers', 20), bool('archived')]);
      collection('students', [text('name'), text('status'), bool('external'), relation('teaching_group', 'teaching_groups')], 'auth');
      collection('group_memberships', [relation('student', 'students'), relation('group', 'teaching_groups'), text('status'), text('year')]);
      collection('topics', [text('title'), text('exam_type'), number('ege_number'), bool('archived')]);
      collection('subtopics', [text('name'), relation('topic', 'topics')]);
      collection('tasks', [text('answer'), relation('topic', 'topics'), { name: 'subtopic', type: 'json' }]);
      collection('works', [text('title'), relation('owner', 'teachers')]);
      collection('audit_log', ['teacher_id', 'teacher_name', 'action', 'collection_name', 'record_id', 'record_summary'].map(text));
      collection('journal_columns', [text('title'), text('source'), relation('group', 'teaching_groups'), text('session'), { name: 'ref', type: 'json' }]);
    });
  `);
  await writeFile(join(migrations, '1799000000_seed.js'), `
    migrate(app => {
      const seed = (name, id, fields = {}, password) => {
        const row = new Record(app.findCollectionByNameOrId(name));
        row.load({ ...fields, id });
        if (password) row.setPassword(password);
        app.save(row);
      };
      const password = 'Synthetic-Homework-26';
      seed('teachers', 't11111111111111', { name: 'Учитель', role: 'editor', allowed_sections: ['workspace'], email: 'owner@example.test' }, password);
      seed('teachers', 't44444444444444', { name: 'Чужой', role: 'editor', allowed_sections: ['workspace'], email: 'other@example.test' }, password);
      seed('teaching_groups', 'g11111111111111', { name: '11 А', kind: 'school', owner: 't11111111111111' });
      seed('teaching_groups', 'g22222222222222', { name: 'Чужой класс', kind: 'school', owner: 't44444444444444' });
      ['Анна Петрова', 'Борис Петров', 'Вера Смирнова', 'Чужой Ученик'].forEach((name, i) => {
        const id = 'p' + String(i + 1).repeat(14);
        const group = i < 3 ? 'g11111111111111' : 'g22222222222222';
        seed('students', id, { name, status: 'active', teaching_group: group, email: 'p' + i + '@example.test' }, password);
        seed('group_memberships', 'm' + String(i + 1).repeat(14), { student: id, group, status: 'active' });
      });
      seed('topics', 'b00000000000001', { title: 'ЕГЭ-База. №1 Простейшие задачи', exam_type: 'ege_base', ege_number: 1 });
      seed('topics', 'b00000000000002', { title: 'ЕГЭ-База. №2 Величины', exam_type: 'ege_base', ege_number: 2 });
      seed('subtopics', 'u00000000000001', { name: 'Округление', topic: 'b00000000000001' });
      seed('subtopics', 'u00000000000002', { name: 'Проценты', topic: 'b00000000000001' });
      seed('subtopics', 'u00000000000003', { name: 'Единицы измерения', topic: 'b00000000000002' });
      seed('daily_test_series', 'd11111111111111', { owner: 't11111111111111', group: 'g11111111111111', title: 'База 11 А', exam_type: 'base', state: 'active' });
      seed('daily_test_series', 'd22222222222222', { owner: 't44444444444444', group: 'g22222222222222', title: 'Чужая серия', exam_type: 'base', state: 'active' });
      const snapshot = { variants: [{ number: 1, tasks: [{ topic: 'b00000000000001', subtopics: ['u00000000000001'], number: 1 }] }] };
      const test = (id, sequence, state, opens_at, deadline, title) => seed('daily_tests', id, { series: 'd11111111111111',
        title, sequence, state, opens_at, deadline, snapshot });
      test('x11111111111111', 1, 'published', '2026-11-01 06:00:00.000Z', '2026-11-03 18:00:00.000Z', 'Тест 1. Округление');
      test('x22222222222222', 2, 'published', '2026-11-10 06:00:00.000Z', '2099-01-01 00:00:00.000Z', 'Тест 2. Проценты');
      test('x33333333333333', 3, 'published', '2099-02-01 06:00:00.000Z', '2099-02-03 00:00:00.000Z', 'Тест 3. Будущий');
      test('x44444444444444', 4, 'draft', '2026-11-11 06:00:00.000Z', '2026-11-12 00:00:00.000Z', 'Черновик');
      const assign = (id, testId, n, values) => seed('daily_test_assignments', id, { test: testId, student: 'p' + String(n).repeat(14),
        student_name: ['Анна Петрова', 'Борис Петров', 'Вера Смирнова'][n - 1], variant: 1, grading_state: 'pending', ...values });
      assign('y11111111111111', 'x11111111111111', 1, { state: 'submitted', grading_state: 'graded', score: 1, max_score: 1,
        submitted_at: '2026-11-02 10:00:00.000Z', timeliness: 'on_time',
        results: [{ number: 1, key: 'k1', score: 1, max_score: 1, topic: 'b00000000000001', subtopics: ['u00000000000001'] }] });
      assign('y22222222222222', 'x11111111111111', 2, { state: 'assigned' });
      assign('y33333333333333', 'x11111111111111', 3, { state: 'assigned', exempt: true, reason: 'Болел' });
      assign('y44444444444444', 'x22222222222222', 1, { state: 'started' });
      assign('y55555555555555', 'x22222222222222', 2, { state: 'submitted', grading_state: 'awaiting_review', submitted_at: '2026-11-11 10:00:00.000Z' });
      assign('y66666666666666', 'x22222222222222', 3, { state: 'assigned' });
      assign('y77777777777777', 'x33333333333333', 1, { state: 'assigned' });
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
  for (let tries = 0; tries < 100 && server.exitCode === null && !ready; tries++) {
    ready = await fetch(`http://${address}/api/health`).then(response => response.ok, () => false);
    if (!ready) await setTimeout(50);
  }
  assert(ready, logs);
  async function read(params, token = key, status = 200) {
    const response = await fetch(`http://${address}/api/lemma/hermes-training/homework?${new URLSearchParams(params)}`,
      { headers: { 'X-Lemma-Training-Token': token } });
    const body = await response.json();
    assert.equal(response.status, status, JSON.stringify(body) + '\n' + logs.slice(-2000));
    if (response.ok) assert.equal(response.headers.get('cache-control'), 'no-store');
    return body;
  }
  const series = 'd11111111111111';

  await read({ mode: 'series' }, '', 401);
  await read({ mode: 'unknown' }, key, 400);
  await read({ mode: 'status', series: 'd22222222222222' }, key, 403);
  assert.deepEqual((await read({ mode: 'series' })).items.map(item => [item.id, item.group_name]), [[series, '11 А']]);

  const status = await read({ mode: 'status', series });
  assert.equal(status.opened_tests, 2);
  assert.equal(status.scheduled_tests, 1);
  assert.deepEqual(status.tests.map(test => test.title), ['Тест 1. Округление', 'Тест 2. Проценты']);
  const [first, second] = status.tests;
  assert.deepEqual([first.graded, first.overdue, first.exempt, first.average_percent], [1, 1, 1, 100]);
  assert.deepEqual(first.students.find(row => row.name === 'Борис Петров'),
    { name: 'Борис Петров', status: 'overdue', deadline: '2026-11-03 18:00:00.000Z', url: 'https://student.oipav.ru/student/?v=daily-tests&assignment=y22222222222222' });
  assert.equal(first.students.find(row => row.name === 'Вера Смирнова').reason, 'Болел');
  assert.deepEqual([second.started, second.awaiting_review, second.pending], [1, 1, 1]);
  assert.deepEqual(status.debts.map(row => [row.name, row.count]), [['Анна Петрова', 1], ['Борис Петров', 1], ['Вера Смирнова', 1]]);
  assert(!JSON.stringify(status).includes('Чужой'), 'Чужие ученики не попадают в отчёт');
  assert.equal((await read({ mode: 'status', series, test: 'процент' })).tests.length, 1);
  assert.deepEqual((await read({ mode: 'status', series, last: '1' })).tests.map(test => test.title), ['Тест 2. Проценты']);
  await read({ mode: 'status', series, last: '0' }, key, 400);

  const analytics = await read({ mode: 'analytics', series });
  assert.equal(analytics.scope, 'class');
  assert.equal(analytics.summary.graded, 1);
  assert.deepEqual(analytics.questions.map(row => [row.number, row.title, row.checked, row.correct]), [[1, 'ЕГЭ-База. №1 Простейшие задачи', 1, 1]]);
  assert.equal(analytics.students.length, 3);
  assert.equal((await read({ mode: 'analytics', series, student: 'Петров' })).error, 'ambiguous_student');
  const anna = await read({ mode: 'analytics', series, student: 'Анна Петрова' });
  assert.equal(anna.scope, 'Анна Петрова');
  assert(!('students' in anna));
  await read({ mode: 'analytics', series, from: '2026-13-01' }, key, 400);

  const coverage = await read({ mode: 'coverage', series });
  // Как в Лемме: покрытие учитывает и черновики, и запланированные тесты.
  assert.equal(coverage.tests, 4);
  assert.deepEqual(coverage.covered.map(row => [row.number, row.subtopic, row.tests]), [[1, 'Округление', 4]]);
  assert.deepEqual(coverage.uncovered, [
    { number: 1, topic: 'ЕГЭ-База. №1 Простейшие задачи', subtopics: ['Проценты'] },
    { number: 2, topic: 'ЕГЭ-База. №2 Величины', subtopics: ['Единицы измерения'] }]);
  await read({ mode: 'coverage', series, to: 'вчера' }, key, 400);
  console.log('Проверены доступ, серии, статусы и долги, аналитика, ученик и покрытие подтем.');
} finally {
  if (server?.exitCode === null && server.signalCode === null) {
    server.kill('SIGTERM');
    await once(server, 'exit');
  }
  await rm(dir, { recursive: true, force: true });
}
