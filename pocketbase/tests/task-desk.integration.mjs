// POCKETBASE_BIN=/path/to/pocketbase node pocketbase/tests/task-desk.integration.mjs
//
// Новая страница задач (v3.9.659): список банка, поиск по словам, ответы класса —
// на настоящем PocketBase и 30 тысячах задач. В конце — время ответов.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { copyFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const binary = process.env.POCKETBASE_BIN;
if (!binary) throw new Error('Укажите POCKETBASE_BIN');
const dir = await mkdtemp(join(tmpdir(), 'lemma-task-desk-'));
const hooks = join(dir, 'hooks');
const migrations = join(dir, 'migrations');
const password = 'Desk-fixture-2026!';
let server;
let logs = '';

try {
  await Promise.all([mkdir(hooks), mkdir(migrations)]);
  for (const name of ['task_desk.pb.js', 'task_desk_lib.js']) {
    await copyFile(new URL(`../pb_hooks/${name}`, import.meta.url), join(hooks, name));
  }
  await writeFile(join(migrations, '1700000000_fixture.js'), `
migrate(app => {
  const text = name => ({ name, type: 'text', max: 100000 });
  const number = name => ({ name, type: 'number' });
  const bool = name => ({ name, type: 'bool' });
  const json = name => ({ name, type: 'json' });
  const dates = [{ name: 'created', type: 'autodate', onCreate: true }, { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true }];
  const collection = (name, fields, type = 'base') => {
    const col = new Collection({ name, fields, type, listRule: '', viewRule: '' });
    app.save(col);
    return col;
  };
  const record = (col, values, password) => {
    const row = new Record(col);
    row.load(values);
    if (password) row.setPassword(password);
    app.save(row);
    return row;
  };
  const teachers = collection('teachers', [text('role')], 'auth');
  const students = collection('students', [text('name')], 'auth');
  const tasks = collection('tasks', [
    ...['code', 'topic', 'difficulty', 'source', 'sdamgia_id', 'statement_md', 'solution_md', 'answer'].map(text),
    number('year'), bool('has_image'), bool('latex_needs_review'), ...['subtopic', 'tags', 'old_codes'].map(json), ...dates,
  ]);
  const variants = collection('variants', [text('work'), number('number'), json('tasks'), ...dates]);
  const attempts = collection('attempts', [text('student'), text('status'), ...dates]);
  const answers = collection('attempt_answers', [text('attempt'), text('task'), bool('is_correct'), ...dates]);
  record(teachers, { email: 'boss@example.test', role: 'editor' }, '${password}');
  record(students, { email: 'student@example.test', name: 'Ученик' }, '${password}');
  const id = n => 'task' + String(n).padStart(11, '0');
  record(tasks, { id: id(1), code: 'Б13-001', topic: 'a', subtopic: ['s1'], tags: [], difficulty: '2', source: 'Решу', year: 2025,
    has_image: true, answer: '5', solution_md: 'Решение', sdamgia_id: '311151', old_codes: ['13-001'], statement_md: 'Объём конуса равен 5.' });
  record(tasks, { id: id(2), code: 'Б13-002', statement_md: 'Конуса и цилиндра нет, найдите объем.' });
  record(tasks, { id: id(3), code: 'Б13-003', statement_md: 'Найдите объем.', solution_md: 'Из конуса.' });
  record(tasks, { id: id(4), code: 'Т1-001', source: 'trig_generator', statement_md: 'Объем конуса' });
  record(tasks, { id: id(5), code: 'П1-005', statement_md: 'Скидка 20% на товар_а' });
  const filler = 'Найдите значение выражения при заданных условиях, если сторона равна двенадцати. '.repeat(7);
  app.db().newQuery("INSERT INTO tasks (id, code, statement_md, solution_md, answer, subtopic, tags, created, updated) WITH RECURSIVE n(i) AS (SELECT 100 UNION ALL SELECT i + 1 FROM n WHERE i < 29100) SELECT printf('task%011d', i), 'П9-' || i, {:filler}, {:filler}, '1', '[]', '[]', '2026-01-01 00:00:00.000Z', '2026-01-01 00:00:00.000Z' FROM n").bind({ filler }).execute();
  record(variants, { work: 'w1', number: 1, tasks: [id(1), id(2)] });
  record(variants, { work: 'w1', number: 2, tasks: [id(1)] });
  record(variants, { work: 'w2', number: 1, tasks: [id(1)] });
  const solve = (student, status, rows) => {
    const attempt = record(attempts, { student, status });
    rows.forEach(([task, ok]) => record(answers, { attempt: attempt.id, task: id(task), is_correct: ok }));
  };
  solve('u1', 'submitted', [[1, false], [2, true]]);
  solve('u1', 'submitted', [[1, true]]);
  solve('u2', 'submitted', [[1, false]]);
  solve('u2', 'started', [[2, true]]);
  solve('u3', 'submitted', [[1, true]]);
});
`);

  const probe = net.createServer();
  probe.listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const { port } = probe.address();
  await new Promise(done => probe.close(done));
  const address = `127.0.0.1:${port}`;
  server = spawn(resolve(binary), ['serve', '--http', address, '--dir', join(dir, 'data'),
    '--migrationsDir', migrations, '--hooksDir', hooks], { stdio: ['ignore', 'pipe', 'pipe'] });
  server.stdout.on('data', data => { logs += data; });
  server.stderr.on('data', data => { logs += data; });

  const request = async (path, { token, body, status = 200 } = {}) => {
    const response = await fetch(`http://${address}/api/${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { ...(token && { Authorization: token }), ...(body && { 'Content-Type': 'application/json' }) },
      body: body && JSON.stringify(body),
    });
    const data = await response.json();
    assert.equal(response.status, status, `${path}: ${JSON.stringify(data)}`);
    return data;
  };
  const login = async (collection, name) => (await request(`collections/${collection}/auth-with-password`, {
    body: { identity: `${name}@example.test`, password },
  })).token;
  for (let i = 0; ; i++) {
    try { await request('health'); break; } catch (error) {
      if (i > 100) throw error;
      await new Promise(done => setTimeout(done, 100));
    }
  }

  const token = await login('teachers', 'boss');
  const student = await login('students', 'student');
  const post = (path, body, options) => request(`lemma/task-desk${path}`, { token, body, ...options });
  await request('lemma/task-desk', { status: 401 });
  await request('lemma/task-desk', { token: student, status: 403 });
  await post('/answers', { students: ['u1'] }, { token: student, status: 403 });

  const id = n => `task${String(n).padStart(11, '0')}`;
  const index = async () => {
    const { fields, rows } = await request('lemma/task-desk', { token });
    return new Map(rows.map(row => [row[0], Object.fromEntries(fields.map((f, i) => [f, row[i]]))]));
  };
  const bank = await index();
  assert.equal(bank.size, 29005);
  assert.ok(!bank.has(id(4)));
  const { created, ...first } = bank.get(id(1));
  assert.match(created, /^\d{4}-\d\d-\d\d \d\d:\d\d$/);
  assert.deepEqual(first, {
    id: id(1), code: 'Б13-001', topic: 'a', subtopic: ['s1'], tags: [], difficulty: '2', source: 'Решу', year: 2025,
    flags: 7, works: 2, solved: 4, correct: 2,
  });
  assert.deepEqual([bank.get(id(5)).works, bank.get(id(5)).flags, bank.get(id(5)).subtopic], [0, 0, []]);

  const find = async body => Object.fromEntries((await post('/search', body)).rows.map(([task, hit]) => [Number(task.slice(4)), hit]));
  const cone = [['объем', 'Объем', 'объём', 'Объём'], ['конуса', 'Конуса']];
  assert.deepEqual(await find({ words: cone }), { 1: 1, 2: 1, 3: 0 });
  assert.deepEqual(await find({ words: [['20%', '20%']] }), { 5: 1 });
  assert.deepEqual(await find({ words: [['товар_а']] }), { 5: 1 });
  assert.deepEqual(await find({ words: [['товар%а']] }), {});
  assert.deepEqual(await find({ code: 'Б13-00' }), { 1: 1, 2: 1, 3: 1 });
  assert.deepEqual(await find({ old: '13-001', words: [['13-001']] }), { 1: 1 });
  assert.deepEqual(await find({ sdamgia: '311151' }), { 1: 1 });
  assert.deepEqual(await find({}), {});

  const solved = await post('/answers', { students: ['u1', 'u2'] });
  const today = new Date().toISOString().slice(0, 10);
  assert.deepEqual(solved.rows.sort(), [[id(1), 2, 1, today], [id(2), 1, 1, today]]);
  assert.deepEqual((await post('/answers', { students: [] })).rows, []);

  const time = async (run) => { const start = performance.now(); await run(); return (performance.now() - start).toFixed(0); };
  console.log(`Список из кэша: ${await time(index)} мс, поиск двух слов: ${await time(() => find({ words: cone }))} мс, частого слова: ${await time(() => find({ words: [['найдите', 'Найдите']] }))} мс`);
  console.log('Новая страница задач: проверки пройдены');
} catch (error) {
  console.error(logs);
  throw error;
} finally {
  if (server && server.exitCode === null) {
    server.kill('SIGTERM');
    await once(server, 'exit');
  }
  await rm(dir, { recursive: true, force: true });
}
