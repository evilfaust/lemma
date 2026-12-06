// POCKETBASE_BIN=/path/to/pocketbase node pocketbase/tests/journal-topics.integration.mjs
// Работает с синтетической БД во временном каталоге.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { copyFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const binary = process.env.POCKETBASE_BIN;
if (!binary) throw new Error('Укажите POCKETBASE_BIN');
const root = fileURLToPath(new URL('..', import.meta.url));
const dir = await mkdtemp(join(tmpdir(), 'lemma-journal-topics-'));
const migrations = join(dir, 'migrations');
const hooks = join(dir, 'hooks');
await mkdir(migrations);
await mkdir(hooks);
for (const name of [
  '1786500000_create_class_journal.js', '1786600000_journal_intensives.js',
  '1788600000_journal_exams.js', '1789400000_journal_attestation.js', '1790800000_journal_topics.js',
]) {
  await copyFile(join(root, 'pb_migrations', name), join(migrations, name));
}
await copyFile(join(root, 'pb_hooks/journal_topics.pb.js'), join(hooks, 'journal_topics.pb.js'));

const password = 'Synthetic-Topic-2026';
await writeFile(join(migrations, '1700000000_fixture.js'), `
migrate(app => {
  const relation = (name, collectionName, maxSelect = 1) => ({
    name, type: 'relation', collectionId: app.findCollectionByNameOrId(collectionName).id, maxSelect,
  });
  const collection = (name, type, fields = []) => app.save(new Collection({ name, type, fields, viewRule: '' }));
  collection('teachers', 'auth', [{ name: 'role', type: 'text' }, { name: 'allowed_sections', type: 'json' }]);
  collection('students', 'base');
  collection('teaching_groups', 'base', [relation('owner', 'teachers'), relation('co_teachers', 'teachers', 20)]);
  collection('works', 'base');
  collection('work_sessions', 'base', [relation('work', 'works')]);
  collection('lessons', 'base');
  const seed = (name, id, fields = {}, password) => {
    const record = new Record(app.findCollectionByNameOrId(name));
    record.set('id', id);
    for (const [field, value] of Object.entries(fields)) record.set(field, value);
    if (password) record.setPassword(password);
    app.save(record);
  };
  for (const [n, role, allowed] of [[1,'editor',true],[2,'editor',true],[3,'viewer',true],[4,'editor',true],[5,'editor',false]]) {
    seed('teachers', 't' + String(n).repeat(14), { role, allowed_sections: allowed ? ['workspace'] : [], email: 'teacher' + n + '@example.test' }, ${JSON.stringify(password)});
  }
  seed('teaching_groups', 'g11111111111111', { owner: 't11111111111111', co_teachers: ['t22222222222222', 't33333333333333', 't55555555555555'] });
  seed('teaching_groups', 'g22222222222222', { owner: 't44444444444444' });
  seed('students', 'p11111111111111');
  seed('works', 'w11111111111111');
  seed('work_sessions', 's11111111111111', { work: 'w11111111111111' });
  seed('work_sessions', 's22222222222222');
});
`);

const socket = net.createServer().listen(0, '127.0.0.1');
await once(socket, 'listening');
const { port } = socket.address();
await new Promise((resolve) => socket.close(resolve));
const base = `http://127.0.0.1:${port}`;
const server = spawn(binary, ['serve', '--http', `127.0.0.1:${port}`, '--dir', join(dir, 'data'),
  '--migrationsDir', migrations, '--hooksDir', hooks], { stdio: ['ignore', 'pipe', 'pipe'] });
let logs = '';
server.stdout.on('data', (buffer) => { logs += buffer; });
server.stderr.on('data', (buffer) => { logs += buffer; });

const request = async (path, token, method = 'GET', body, status = 200) => {
  const response = await fetch(base + path, {
    method,
    headers: { ...(token ? { Authorization: token } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body && JSON.stringify(body),
  });
  const data = response.status === 204 ? null : await response.json();
  assert.equal(response.status, status, `${method} ${path} ${JSON.stringify(data)}\n${logs.slice(-3000)}`);
  return data;
};
const records = (name) => `/api/collections/${name}/records`;
try {
  let ready = false;
  for (let i = 0; i < 100 && !ready && server.exitCode === null; i += 1) {
    ready = await fetch(base + '/api/health').then((response) => response.ok, () => false);
    if (!ready) await new Promise((resolve) => setTimeout(resolve, 60));
  }
  assert(ready, logs);
  const login = async (n) => (await request('/api/collections/teachers/auth-with-password', null, 'POST',
    { identity: `teacher${n}@example.test`, password })).token;
  const [owner, coTeacher, viewer, outsider, limited] = await Promise.all([1, 2, 3, 4, 5].map(login));
  const group = 'g11111111111111';
  const makeColumn = (token, teacher, extra = {}) => request(records('journal_columns'), token, 'POST', {
    owner: teacher, group, title: 'Бумажная работа', source: 'manual', scale: 'grade', ...extra,
  });
  const manual = await makeColumn(owner, 't11111111111111');
  const foreign = await makeColumn(outsider, 't44444444444444', { group: 'g22222222222222' });
  const mark = await request(records('journal_marks'), owner, 'POST', {
    owner: 't11111111111111', student: 'p11111111111111', col: manual.id, value: '4', comment: 'Ручная оценка',
  });
  const work = { session: 's11111111111111', title: 'Работа из попыток', date: '2026-11-01 12:00:00.000Z' };
  const session = { session: 's22222222222222', title: 'Тест из попыток', date: '2026-11-02 12:00:00.000Z' };
  const body = { group, action: 'save', title: 'Четырёхугольники', members: [{ id: manual.id }, work, session, work] };
  const topicPath = '/api/lemma/journal-topics';
  for (const token of [coTeacher, viewer, outsider, limited]) await request(topicPath, token, 'POST', body, 403);
  await request(topicPath, owner, 'POST', { ...body, members: [work, { id: foreign.id }] }, 400);
  assert.equal((await request(records('journal_columns'), owner)).totalItems, 1);
  assert.equal((await request(records('journal_blocks'), owner)).totalItems, 0);

  const created = await request(topicPath, owner, 'POST', body);
  assert.equal(created.topic.kind, 'topic');
  assert.equal(created.columns.length, 3);
  assert(created.columns.every((column) => column.block === created.topic.id && !column.assigned));
  assert.equal(created.columns.find((column) => column.source === 'work').work, 'w11111111111111');
  assert.equal(created.columns.find((column) => column.source === 'session').session, session.session);
  await request(topicPath, owner, 'POST', body, 409);
  const blockRecords = records('journal_blocks');
  const intensive = await request(blockRecords, owner, 'POST', { owner: 't11111111111111', group, title: 'Интенсив', kind: 'intensive' });
  const newColumn = await makeColumn(owner, 't11111111111111', { block: intensive.id, role: 'work' });
  await request(`${records('journal_columns')}/${newColumn.id}`, owner, 'PATCH', { block: '' });
  await request(`${records('journal_columns')}/${newColumn.id}`, owner, 'PATCH', { block: created.topic.id }, 404);
  await request(`${records('journal_columns')}/${manual.id}`, owner, 'PATCH', { title: 'Новое название работы' });
  await request(`${records('journal_columns')}/${manual.id}`, owner, 'PATCH', { block: '' }, 404);
  const edit = { ...body, id: created.topic.id, updated: created.topic.updated, members: [session] };
  const edited = await request(topicPath, owner, 'POST', edit);
  assert.equal(edited.columns.find((column) => column.id === manual.id).block, '');
  assert.equal(edited.columns.find((column) => column.id === manual.id).title, 'Новое название работы');
  await request(topicPath, owner, 'POST', edit, 409);

  const result = await request(topicPath, owner, 'POST', { action: 'dissolve', group, id: edited.topic.id, updated: edited.topic.updated });
  assert.equal(result.topic, null);
  assert.equal(result.columns[0].block, '');
  assert.equal((await request(records('journal_blocks'), owner)).totalItems, 1);
  assert.equal((await request(records('journal_columns'), owner)).totalItems, 4);
  assert.equal((await request(`${records('journal_marks')}/${mark.id}`, owner)).value, '4');
  console.log('Темы журнала: права, атомарное сохранение, онлайн-колонки, изменение состава и сохранность отметок проверены');
} finally {
  if (server.exitCode === null) {
    server.kill();
    await once(server, 'exit');
  }
  await rm(dir, { recursive: true, force: true });
}
