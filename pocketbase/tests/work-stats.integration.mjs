// POCKETBASE_BIN=/path/to/pocketbase node pocketbase/tests/work-stats.integration.mjs
//
// Сводка «Моих работ» на настоящем PocketBase: выдачи и «судьба» работы
// (v3.9.621) — уроки, сдавшие, варианты, программы; чужое не видно; без таблиц
// «судьбы» сводка выдач всё равно приходит. SQL по случаям — workStats.test.js.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { copyFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const binary = process.env.POCKETBASE_BIN;
if (!binary) throw new Error('Укажите POCKETBASE_BIN');
const dir = await mkdtemp(join(tmpdir(), 'lemma-work-stats-'));
const hooks = join(dir, 'hooks');
const migrations = join(dir, 'migrations');
const password = 'Works-fixture-2026!';
let server;
let logs = '';

try {
  await Promise.all([mkdir(hooks), mkdir(migrations)]);
  for (const name of ['work_stats.pb.js', 'work_stats_lib.js']) {
    await copyFile(new URL(`../pb_hooks/${name}`, import.meta.url), join(hooks, name));
  }
  await writeFile(join(hooks, 'fixture.pb.js'), `
routerAdd('POST', '/api/fixture/drop-programs', e => {
  for (const name of ['study_program_items', 'study_programs']) e.app.delete(e.app.findCollectionByNameOrId(name));
  return e.json(200, {});
});
`);
  await writeFile(join(migrations, '1700000000_fixture.js'), `
migrate(app => {
  const field = type => name => ({ name, type });
  const text = field('text'); const number = field('number'); const json = field('json');
  const collection = (name, fields, type = 'base') => {
    const col = new Collection({ name, fields, type });
    app.save(col);
    return col;
  };
  const record = (col, values, password) => {
    const row = new Record(col);
    row.load(values);
    if (password) row.setPassword(password);
    app.save(row);
    return row.id;
  };
  const created = { name: 'created', type: 'autodate', onCreate: true };
  const link = (name, col, maxSelect = 1) => ({ name, type: 'relation', collectionId: col.id, maxSelect });
  const teachers = collection('teachers', [text('role')], 'auth');
  const students = collection('students', [text('name')], 'auth');
  const works = collection('works', [text('title'), link('owner', teachers), created]);
  const variants = collection('variants', [link('work', works), json('tasks')]);
  const sessions = collection('work_sessions', [link('work', works), field('bool')('is_open'), created]);
  const attempts = collection('attempts', [link('session', sessions), link('student', students), text('student_name'),
    text('status'), number('score'), number('total')]);
  const groups = collection('teaching_groups', [text('name'), link('co_teachers', teachers, 5)]);
  const lessons = collection('lessons', [link('owner', teachers), link('group', groups), text('status'),
    field('date')('date_plan'), field('date')('date_fact'), json('materials'), link('shared_with', teachers, 5)]);
  const programs = collection('study_programs', [link('student', students)]);
  const items = collection('study_program_items', [link('program', programs), link('session', sessions), json('params')]);

  const boss = record(teachers, { email: 'boss@example.test', role: 'superadmin' }, '${password}');
  record(teachers, { email: 'editor@example.test', role: 'editor' }, '${password}');
  const anya = record(students, { email: 'student@example.test', name: 'Аня' }, '${password}');
  const group = record(groups, { name: '10 "БАЗА"', co_teachers: [boss] });
  const given = record(works, { title: 'Выданная', owner: boss });
  record(works, { title: 'Новая', owner: boss });
  const own = record(works, { title: 'Каникулы' });
  record(variants, { work: given, tasks: ['a', 'b', 'c'] });
  record(variants, { work: given, tasks: ['d', 'e', 'f'] });
  const first = record(sessions, { work: given });
  const last = record(sessions, { work: given, is_open: true });
  record(attempts, { session: first, student: anya, status: 'submitted', score: 1, total: 4 });
  record(attempts, { session: last, student: anya, status: 'submitted', score: 3, total: 4 });
  record(attempts, { session: last, student_name: 'Гость', status: 'started', total: 4 });
  record(lessons, { owner: boss, group, status: 'done', date_plan: '2026-12-09 09:00:00.000Z',
    materials: [{ type: 'work', id: given, deliver: 'paper' }] });
  record(lessons, { owner: boss, status: 'cancelled', date_plan: '2026-12-20 09:00:00.000Z',
    materials: [{ type: 'work', id: given, deliver: 'online' }] });
  record(items, { program: record(programs, { student: anya }), params: { workId: own } });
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

  const boss = await login('teachers', 'boss');
  const editor = await login('teachers', 'editor');
  await request('lemma/work-stats', { body: { ids: [] }, status: 401 });
  await request('lemma/work-stats', { body: { ids: [] }, token: await login('students', 'student'), status: 403 });
  await request('lemma/work-stats', { body: {}, token: boss, status: 400 });
  assert.deepEqual(await request('lemma/work-stats', { body: { ids: [] }, token: boss }), {
    items: [], fateFields: ['work', 'variants', 'tasks_min', 'tasks_max', 'done', 'started', 'score', 'max',
      'lessons', 'last_at', 'last_group', 'last_deliver', 'show', 'programs', 'students'], fate: [],
  });

  // Правила коллекций закрыты — id работ берём суперпользователем стенда.
  const superuser = spawn(resolve(binary), ['superuser', 'upsert', 'root@example.test', password,
    '--dir', join(dir, 'data'), '--migrationsDir', migrations, '--hooksDir', hooks]);
  await once(superuser, 'exit');
  const root = await login('_superusers', 'root');
  const works = (await request('collections/works/records?sort=title', { token: root })).items;
  const id = title => works.find(work => work.title === title).id;
  const ids = works.map(work => work.id);

  const read = async (token) => {
    const answer = await request('lemma/work-stats', { body: { ids }, token });
    return {
      items: new Map(answer.items.map(row => [row[0], row])),
      fate: answer.fate && new Map(answer.fate.map(row => [
        row[0], Object.fromEntries(answer.fateFields.map((name, i) => [name, row[i]])),
      ])),
    };
  };
  const mine = await read(boss);
  assert.deepEqual(mine.items.get(id('Выданная')).filter((_, i) => i !== 2), [id('Выданная'), 2, 1, 3, 4, 12]);
  assert.deepEqual(mine.fate.get(id('Выданная')), {
    work: id('Выданная'), variants: 2, tasks_min: 3, tasks_max: 3, done: 1, started: 1, score: 4, max: 8,
    lessons: 1, last_at: '2026-12-09 09:00:00.000Z', last_group: '10 "БАЗА"', last_deliver: 'paper', show: 0,
    programs: 0, students: 0,
  });
  assert.equal(mine.fate.get(id('Новая')).variants, 0);
  assert.deepEqual([mine.fate.get(id('Каникулы')).programs, mine.fate.get(id('Каникулы')).students], [1, 1]);

  const other = await read(editor);
  assert.deepEqual([...other.fate.keys()], [id('Каникулы')]); // чужие работы не видны, ничья — да
  assert.equal(other.items.size, 0);

  await request('fixture/drop-programs', { body: {} });
  const broken = await read(boss);
  assert.equal(broken.fate, undefined);
  assert.equal(broken.items.size, 1);
  console.log('Сводка работ: проверки пройдены');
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
