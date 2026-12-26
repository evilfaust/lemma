// POCKETBASE_BIN=/path/to/pocketbase node pocketbase/tests/works-list.integration.mjs
//
// Список работ одним запросом (v3.9.620): те же записи и поля, что у обычного
// списка коллекции с открытыми владельцу скрытыми полями; чужое, гостю и
// ученику не отдаётся. В конце — время обоих способов на 500 работах.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { copyFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const binary = process.env.POCKETBASE_BIN;
if (!binary) throw new Error('Укажите POCKETBASE_BIN');
const dir = await mkdtemp(join(tmpdir(), 'lemma-works-list-'));
const hooks = join(dir, 'hooks');
const migrations = join(dir, 'migrations');
const password = 'Works-fixture-2026!';
let server;
let logs = '';

try {
  await Promise.all([mkdir(hooks), mkdir(migrations)]);
  for (const name of ['works_list.pb.js', 'works_list_lib.js', 'work_class_marker.pb.js',
    'work_class_marker_lib.js', 'work_folder_path.pb.js']) {
    await copyFile(new URL(`../pb_hooks/${name}`, import.meta.url), join(hooks, name));
  }
  await writeFile(join(migrations, '1700000000_fixture.js'), `
migrate(app => {
  const text = name => ({ name, type: 'text' });
  const number = name => ({ name, type: 'number' });
  const bool = name => ({ name, type: 'bool' });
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
  const topics = collection('topics', [...['title', 'section', 'exam_type', 'code_prefix'].map(text),
    number('ege_number'), number('order'), number('exam_part'), bool('archived')]);
  const works = collection('works', [
    ...['title', 'folder', 'visibility', 'source', 'exam_level'].map(text),
    number('class'), number('time_limit'), ...['archived', 'is_pinned', 'show_open'].map(bool),
    { name: 'topic', type: 'relation', collectionId: topics.id, maxSelect: 1 },
    { name: 'owner', type: 'relation', collectionId: teachers.id, maxSelect: 1 },
    { name: 'created', type: 'autodate', onCreate: true },
    { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
    { name: 'import_meta', type: 'json' }, { name: 'show_groups', type: 'json' },
    { name: 'class_marker', type: 'json', hidden: true }, { name: 'folder_path', type: 'json', hidden: true },
  ]);
  const boss = record(teachers, { email: 'boss@example.test', role: 'superadmin' }, '${password}');
  const editor = record(teachers, { email: 'editor@example.test', role: 'editor' }, '${password}');
  record(students, { email: 'student@example.test', name: 'Ученик' }, '${password}');
  const topicIds = ['Логарифмы', 'Векторы "в кавычках"'].map((title, i) => (
    record(topics, { title, ege_number: 7 + i, exam_type: 'ege_profile', order: i }).id));
  for (let i = 0; i < 500; i++) {
    record(works, {
      title: 'Работа ' + i, class: i % 3 ? 11 : 0, topic: i % 2 ? topicIds[i % 4 === 1 ? 0 : 1] : '',
      owner: i % 10 ? boss.id : (i % 20 ? editor.id : ''), archived: i % 25 === 0, is_pinned: i === 7,
      folder: i % 4 ? 'Папка' : '', folder_path: i % 4 === 1 ? ['Папка', 'Подпапка'] : null,
      class_marker: i % 3 ? { groupId: 'g' + i, label: '11 ЕГЭ' } : null,
      show_open: i % 9 === 0, show_groups: i % 9 === 0 ? ['g1'] : [], import_meta: { note: 'x'.repeat(200) },
    });
  }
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
  await request('lemma/works', { status: 401 });
  await request('lemma/works', { token: await login('students', 'student'), status: 403 });

  const listPath = filter => `collections/works/records?perPage=1000&skipTotal=1&sort=-created&expand=topic${filter}`;
  const compare = async (token, filter) => {
    const answer = await request('lemma/works', { token });
    const topics = new Map(answer.topics.map(row => [row[0], Object.fromEntries(answer.topicFields.map((f, i) => [f, row[i]]))]));
    const mine = answer.rows.map(row => Object.fromEntries(answer.fields.map((f, i) => [f, row[i]])));
    const old = new Map((await request(listPath(filter), { token })).items.map(work => [work.id, work]));
    assert.equal(mine.length, old.size);
    for (const work of mine) {
      const expected = old.get(work.id);
      for (const field of answer.fields) {
        const value = ['archived', 'is_pinned', 'show_open'].includes(field) ? Boolean(work[field]) : work[field];
        assert.deepEqual(value, expected[field], `${work.title}: ${field}`);
      }
      if (work.topic) {
        for (const field of ['id', 'title', 'ege_number', 'exam_type', 'code_prefix']) {
          assert.deepEqual(topics.get(work.topic)[field], expected.expand.topic[field], field);
        }
      }
    }
    const created = mine.map(work => work.created);
    assert.deepEqual(created, [...created].sort().reverse());
    return mine;
  };
  assert.equal((await compare(boss, '')).length, 500);
  const editorId = JSON.parse(Buffer.from(editor.split('.')[1], 'base64url')).id;
  const own = await compare(editor, `&filter=${encodeURIComponent(`owner = "${editorId}"`)}`);
  assert.equal(own.length, 25);

  const time = async (path) => {
    const times = [];
    for (let i = 0; i < 15; i++) {
      const start = performance.now();
      await request(path, { token: boss });
      times.push(performance.now() - start);
    }
    return times.sort((a, b) => a - b)[7].toFixed(0);
  };
  console.log(`Список коллекции: ${await time(listPath(''))} мс, один запрос: ${await time('lemma/works')} мс (500 работ)`);
  console.log('Список работ: проверки пройдены');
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
