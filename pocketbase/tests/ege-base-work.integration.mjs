// POCKETBASE_BIN=/path/to/pocketbase node pocketbase/tests/ege-base-work.integration.mjs
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { copyFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const binary = process.env.POCKETBASE_BIN;
if (!binary) throw new Error('Укажите POCKETBASE_BIN');
const dir = await mkdtemp(join(tmpdir(), 'lemma-ege-base-work-'));
const hooks = join(dir, 'hooks');
const migrations = join(dir, 'migrations');
const password = 'Ege-fixture-2026!';
const teacherId = 't11111111111111';
const topicId = 'b11111111111111';
const subtopicId = 's11111111111111';
const bankId = 'a11111111111111';
const draftId = 'd11111111111111';
const workId = 'w11111111111111';
let server;
let logs = '';

try {
  await Promise.all([mkdir(hooks), mkdir(migrations)]);
  for (const name of ['ege_base_work.pb.js', 'ege_base_work_lib.js', 'work_class_marker.pb.js', 'work_class_marker_lib.js', 'task_codes.pb.js', 'task_codes_lib.js']) {
    await copyFile(new URL(`../pb_hooks/${name}`, import.meta.url), join(hooks, name));
  }
  await writeFile(join(migrations, '1700000000_fixture.js'), `
migrate(app => {
  const text = name => ({ name, type: 'text' });
  const number = name => ({ name, type: 'number' });
  const rel = (name, collection, maxSelect = 1) => ({ name, type: 'relation', collectionId: collection.id, maxSelect, required: true });
  function collection(name, fields, type = 'base') {
    const col = new Collection({ name, fields, type, listRule: '', viewRule: '' });
    app.save(col);
    return col;
  }
  function record(collection, values, password) {
    const row = new Record(collection);
    row.load(values);
    if (password) row.setPassword(password);
    app.save(row);
  }
  const teachers = collection('teachers', ['name', 'role'].map(text), 'auth');
  const topics = collection('topics', ['title', 'exam_type', 'code_prefix'].map(text).concat(number('ege_number')));
  const subtopics = collection('subtopics', [rel('topic', topics), text('name')]);
  const tasks = collection('tasks', [
    ...['statement_md', 'answer', 'difficulty', 'source', 'code'].map(text),
    number('code_seq'), rel('topic', topics), rel('subtopic', subtopics, 10),
  ]);
  const works = collection('works', [
    text('title'), text('exam_level'), rel('owner', teachers), number('class'), number('time_limit'),
    { name: 'class_marker', type: 'json', hidden: true },
  ]);
  collection('variants', [rel('work', works), rel('tasks', tasks, 30), number('number'), { name: 'order', type: 'json' }]);
  collection('audit_log', ['teacher_id', 'teacher_name', 'action', 'collection_name', 'record_id', 'record_summary'].map(text));
  record(teachers, { id: '${teacherId}', email: 'editor@example.test', role: 'editor' }, '${password}');
  record(teachers, { email: 'other@example.test', role: 'editor' }, '${password}');
  record(teachers, { email: 'viewer@example.test', role: 'viewer' }, '${password}');
  record(topics, { id: '${topicId}', title: 'ЕГЭ база №1', exam_type: 'ege_base', ege_number: 1 });
  record(subtopics, { id: '${subtopicId}', name: 'Числа', topic: '${topicId}' });
  record(tasks, { id: '${bankId}', topic: '${topicId}', subtopic: ['${subtopicId}'], code: 'Б1-001' });
});
`);

  const probe = net.createServer();
  probe.listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const port = probe.address().port;
  await new Promise(done => probe.close(done));
  const address = `127.0.0.1:${port}`;
  server = spawn(resolve(binary), ['serve', '--http', address, '--dir', join(dir, 'data'),
    '--migrationsDir', migrations, '--hooksDir', hooks], { stdio: ['ignore', 'pipe', 'pipe'] });
  server.stdout.on('data', data => { logs += data; });
  server.stderr.on('data', data => { logs += data; });

  async function request(path, { token, body, status = 200 } = {}) {
    const response = await fetch(`http://${address}/api/${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { ...(token ? { Authorization: token } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body && JSON.stringify(body),
    });
    const result = await response.json();
    assert.equal(response.status, status, JSON.stringify(result));
    return result;
  }

  for (let i = 0; i < 100; i++) {
    try { await request('health'); break; } catch (error) {
      if (i === 99 || server.exitCode !== null) throw error;
      await new Promise(done => setTimeout(done, 100));
    }
  }
  const login = async name => (await request('collections/teachers/auth-with-password', {
    body: { identity: `${name}@example.test`, password },
  })).token;
  const token = await login('editor');
  const other = await login('other');
  const viewer = await login('viewer');
  const route = 'lemma/ege-base-work';
  const order = [{ taskId: bankId, position: 0 }, { taskId: draftId, position: 1, figurePlacement: 'below' }];
  const body = {
    id: workId,
    work: { title: 'Проверка', class: 11, exam_level: 'school', class_marker: { label: '11 А', grade: 11 } },
    drafts: [{ id: draftId, topic: topicId, subtopic: [subtopicId], statement_md: 'Условие', answer: '1', source: 'Генератор Lemma · ЕГЭ база · тест' }],
    variants: [{ number: 1, order }, { number: 2, order }],
  };
  const list = async name => (await request(`collections/${name}/records`)).items;
  await request(route, { body, status: 401 });
  await request(route, { token: viewer, body, status: 403 });
  await request(route, {
    token, status: 400,
    body: { ...body, variants: [...body.variants.slice(0, 1), { number: 2, order: [{ taskId: 'missing00000000', position: 0 }] }] },
  });
  assert.deepEqual((await list('tasks')).map(task => task.id), [bankId]);
  assert.deepEqual(await list('works'), []);
  assert.deepEqual(await list('variants'), []);
  assert.deepEqual(await list('audit_log'), []);

  const result = await request(route, { token, body });
  assert.equal(result.work.id, workId);
  assert.equal(result.work.owner, teacherId);
  assert.equal(result.work.class_marker.label, '11 А');
  assert.equal(result.tasks.length, 1);
  assert.equal(result.tasks[0].code, 'Б1-002');
  assert.deepEqual(await request(route, { token, body }), result);
  await request(route, { token, body: { ...body, work: { ...body.work, title: 'Другой заголовок' } }, status: 400 });
  await request(route, { token: other, body, status: 403 });
  assert.equal((await list('tasks')).length, 2);
  assert.equal((await list('works')).length, 1);
  const variants = await list('variants');
  assert.equal(variants.length, 2);
  for (const variant of variants) {
    assert.deepEqual(variant.tasks, [bankId, draftId]);
    assert.deepEqual(variant.order, order);
  }
  assert.equal((await list('audit_log')).length, 2);
  console.log('Сохранение, откат, повтор запроса и права проверены на временной БД.');
} catch (error) {
  console.error(logs);
  throw error;
} finally {
  if (server && server.exitCode === null) {
    const exited = once(server, 'exit');
    server.kill();
    await exited;
  }
  await rm(dir, { recursive: true, force: true });
}
