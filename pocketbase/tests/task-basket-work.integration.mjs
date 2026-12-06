// POCKETBASE_BIN=/path/to/pocketbase node pocketbase/tests/task-basket-work.integration.mjs
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { copyFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const binary = process.env.POCKETBASE_BIN;
if (!binary) throw new Error('Укажите POCKETBASE_BIN');
const dir = await mkdtemp(join(tmpdir(), 'lemma-task-basket-'));
const hooks = join(dir, 'hooks');
const migrations = join(dir, 'migrations');
const password = 'Basket-fixture-2026!';
const taskIds = ['a11111111111111', 'a22222222222222', 'a33333333333333'];
const workId = 'w11111111111111';
let server;
let logs = '';

try {
  await Promise.all([mkdir(hooks), mkdir(migrations)]);
  await copyFile(new URL('../pb_hooks/task_basket_work.pb.js', import.meta.url), join(hooks, 'task_basket_work.pb.js'));
  await writeFile(join(migrations, '1700000000_fixture.js'), `
migrate(app => {
  const text = name => ({ name, type: 'text' });
  const number = name => ({ name, type: 'number' });
  const relation = (name, collection, maxSelect = 1) => ({ name, type: 'relation', collectionId: collection.id, maxSelect });
  function collection(name, fields, type = 'base') {
    const col = new Collection({ name, fields, type, listRule: '', viewRule: '' });
    app.save(col);
    return col;
  }
  const teachers = collection('teachers', [text('name'), text('role')], 'auth');
  const topics = collection('topics', [text('title')]);
  const tasks = collection('tasks', [text('statement_md')]);
  const works = collection('works', [text('title'), relation('owner', teachers), relation('topic', topics), number('time_limit')]);
  collection('variants', [relation('work', works), relation('tasks', tasks, 30), number('number'), { name: 'order', type: 'json' }]);
  collection('audit_log', ['teacher_id', 'teacher_name', 'action', 'collection_name', 'record_id', 'record_summary'].map(text));
  for (const [name, role] of [['editor', 'editor'], ['other', 'editor'], ['viewer', 'viewer']]) {
    const teacher = new Record(teachers);
    teacher.load({ name, email: name + '@example.test', role });
    teacher.setPassword('${password}');
    app.save(teacher);
  }
  for (const id of ${JSON.stringify(taskIds)}) {
    const task = new Record(tasks);
    task.load({ id, statement_md: id });
    app.save(task);
  }
});
`);

  const probe = net.createServer();
  probe.listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const address = `127.0.0.1:${probe.address().port}`;
  await new Promise(done => probe.close(done));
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
  const login = async name => request('collections/teachers/auth-with-password', {
    body: { identity: `${name}@example.test`, password },
  });
  const { token, record } = await login('editor');
  const { token: other } = await login('other');
  const { token: viewer } = await login('viewer');
  const route = 'lemma/task-basket-work';
  const body = {
    id: workId,
    work: { title: ' Самостоятельная ', topic: '', time_limit: 30 },
    variants: [
      { number: 1, order: [{ taskId: taskIds[2], position: 0 }, { taskId: taskIds[0], position: 1 }] },
      { number: 2, order: [{ taskId: taskIds[1], position: 0 }] },
    ],
  };
  const list = async name => (await request(`collections/${name}/records`)).items;
  await request(route, { body, status: 401 });
  await request(route, { token: viewer, body, status: 403 });
  await request(route, {
    token, status: 400,
    body: { ...body, variants: [body.variants[0], { number: 2, order: [{ taskId: 'missing00000000', position: 0 }] }] },
  });
  assert.deepEqual(await list('works'), []);
  assert.deepEqual(await list('variants'), []);
  assert.deepEqual(await list('audit_log'), []);

  const requests = await Promise.all([request(route, { token, body }), request(route, { token, body })]);
  assert.deepEqual(requests, [{ id: workId }, { id: workId }]);
  await request(route, { token: other, body, status: 403 });
  await request(route, { token, body: { ...body, work: { ...body.work, title: 'Другая' } }, status: 400 });
  const works = await list('works');
  assert.equal(works.length, 1);
  assert.equal(works[0].owner, record.id);
  assert.equal(works[0].title, 'Самостоятельная');
  const variants = (await list('variants')).sort((a, b) => a.number - b.number);
  assert.deepEqual(variants.map(({ number, order }) => ({ number, order })), body.variants);
  assert.deepEqual(variants.map(({ tasks }) => tasks), [[taskIds[2], taskIds[0]], [taskIds[1]]]);
  assert.equal((await list('audit_log')).length, 1);
  console.log('Права, откат, повтор запроса и порядок задач проверены на временной БД.');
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
