// POCKETBASE_BIN=/path/to/pocketbase node pocketbase/tests/hermes-chat.integration.mjs
// Переписка с Гермесом от вопроса до работы: настоящие хуки, миграции и исполнитель;
// вместо Гермеса — заглушка.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { chmod, copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import net from 'node:net';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const binary = process.env.POCKETBASE_BIN;
if (!binary) throw new Error('Укажите POCKETBASE_BIN');
const dir = await mkdtemp(join(tmpdir(), 'lemma-hermes-chat-'));
const hooks = join(dir, 'hooks');
const migrations = join(dir, 'migrations');
const owner = 't11111111111111';
const other = 't22222222222222';
const key = 'cd'.repeat(32);
const PASSWORD = 'Hermes-fixture-2026!';
const id = (letter, n = 1) => letter + String(n).padStart(14, '0');
let server;
let logs = '';

try {
  await Promise.all([mkdir(hooks), mkdir(migrations)]);
  for (const name of ['hermes_training_lib.js', 'hermes_works_lib.js', 'hermes_journal_lib.js', 'hermes_answers_lib.js',
    'hermes_jobs.pb.js', 'hermes_jobs_lib.js', 'hermes_chat.pb.js', 'hermes_chat_lib.js', 'hermes_chat_text.js']) {
    await copyFile(new URL(`../pb_hooks/${name}`, import.meta.url), join(hooks, name));
  }
  for (const name of ['1797100000_hermes_jobs.js', '1797200000_hermes_chats.js']) {
    await copyFile(new URL(`../pb_migrations/${name}`, import.meta.url), join(migrations, name));
  }
  await writeFile(join(migrations, '1700000000_fixture.js'), `
migrate(app => {
  const f = (type, ...names) => names.map(name => ({ name, type }));
  const rel = (name, collection, maxSelect = 1) => ({ name, type: 'relation', collectionId: collection.id, maxSelect });
  const created = { name: 'created', type: 'autodate', onCreate: true };
  const make = (name, fields, type = 'base') => {
    const col = new Collection({ name, fields, type, listRule: '', viewRule: '' });
    app.save(col);
    return col;
  };
  const add = (collection, values) => {
    const row = new Record(collection);
    row.load(values);
    if (collection.name === 'teachers') row.setPassword('${PASSWORD}');
    app.save(row);
  };
  const teachers = make('teachers', f('text', 'name', 'role'), 'auth');
  const students = make('students', [...f('text', 'name', 'username'), rel('owner', teachers)]);
  const groups = make('teaching_groups', [...f('text', 'name'), rel('owner', teachers), rel('co_teachers', teachers, 5)]);
  const tasks = make('tasks', f('text', 'code', 'statement_md', 'answer'));
  const works = make('works', [...f('text', 'title', 'exam_level', 'source', 'folder'), ...f('number', 'class'), rel('owner', teachers),
    ...f('json', 'folder_path'), ...f('bool', 'show_open', 'archived'), created]);
  make('variants', [rel('work', works), rel('tasks', tasks, 40), ...f('number', 'number'), ...f('json', 'order')]);
  make('work_sessions', [rel('work', works)]);
  make('audit_log', f('text', 'teacher_id', 'teacher_name', 'action', 'collection_name', 'record_id', 'record_summary'));
  add(teachers, { id: '${owner}', email: 'owner@example.test', role: 'superadmin', name: 'Teacher' });
  add(teachers, { id: '${other}', email: 'other@example.test', role: 'superadmin', name: 'Other' });
  for (let i = 1; i <= 4; i++) add(tasks, { id: 'a' + String(i).padStart(14, '0'), code: 'Б16-00' + i, statement_md: 'Задача', answer: '1' });
  add(works, { id: '${id('w')}', owner: '${owner}', title: 'Логарифмы' });
  add(works, { id: '${id('w', 2)}', owner: '${other}', title: 'Чужая' });
  add(groups, { id: '${id('g')}', owner: '${owner}', name: '11 БАЗА' });
  add(groups, { id: '${id('g', 2)}', owner: '${other}', name: 'Чужой' });
  add(groups, { id: '${id('g', 3)}', owner: '${other}', co_teachers: ['${owner}'], name: 'Общий' });
  add(students, { id: '${id('u')}', owner: '${owner}', name: 'Иванова Анна' });
  add(students, { id: '${id('u', 2)}', owner: '${other}', name: 'Чужой ученик' });
});
`);
  const fake = join(dir, 'hermes');
  const reply = join(dir, 'reply.txt');
  await writeFile(fake, `#!/bin/sh\nprintf '%s\\0' "$@" > '${dir}/args'\ncat '${reply}'\n`);
  await chmod(fake, 0o755);
  await writeFile(join(dir, 'key'), key);

  const probe = net.createServer();
  probe.listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const address = `127.0.0.1:${probe.address().port}`;
  await new Promise(done => probe.close(done));
  server = spawn(binary, ['serve', '--http', address, '--dir', join(dir, 'data'), '--migrationsDir', migrations, '--hooksDir', hooks], {
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, LEMMA_HERMES_TRAINING_OWNER: owner, LEMMA_HERMES_TRAINING_TOKEN_HASH: createHash('sha256').update(key).digest('hex') },
  });
  server.stdout.on('data', data => { logs += data; });
  server.stderr.on('data', data => { logs += data; });

  async function request(path, { auth, token, body, status = 200 } = {}) {
    const response = await fetch(`http://${address}/api/${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { ...(auth ? { Authorization: auth } : {}), ...(token ? { 'X-Lemma-Training-Token': token } : {}),
        ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body && JSON.stringify(body),
    });
    const result = await response.json();
    assert.equal(response.status, status, `${path}: ${JSON.stringify(result)}\n${logs.slice(-1500)}`);
    return result;
  }
  for (let attempt = 0; ; attempt++) {
    try { await request('health'); break; } catch (error) {
      if (attempt === 99 || server.exitCode !== null) throw error;
      await new Promise(done => setTimeout(done, 100));
    }
  }
  const login = async identity => (await request('collections/teachers/auth-with-password', { body: { identity, password: PASSWORD } })).token;
  const me = await login('owner@example.test');
  const stranger = await login('other@example.test');
  const R = 'lemma/hermes-chat';
  const agent = (body, status) => request('lemma/hermes-training/chat', { token: key, body, status });
  const post = (body, options) => request(R, { auth: me, body, ...options });
  const act = (chat, body, options) => request(`${R}/${chat}`, { auth: me, body, ...options });
  const list = () => request(R, { auth: me });
  const count = async name => (await request(`collections/${name}/records?perPage=1`)).totalItems;
  const worker = async () => {
    const run = spawn('python3', [fileURLToPath(new URL('../hermes/lemma_jobs.py', import.meta.url)), '--once'], {
      env: { PATH: process.env.PATH, HOME: dir, LEMMA_URL: `http://${address}`, LEMMA_KEY_FILE: join(dir, 'key'), HERMES_BIN: fake,
        PYTHONDONTWRITEBYTECODE: '1' },
    });
    let out = '';
    run.stdout.on('data', data => { out += data; });
    run.stderr.on('data', data => { out += data; });
    const [code] = await once(run, 'exit');
    return { code, out };
  };

  // Доступ: только владелец, даже другому суперадмину раздела нет.
  await request(R, { status: 401 });
  assert.deepEqual(await request(R, { auth: stranger }), { available: false });
  assert.deepEqual([await request(`${R}?check=1`, { auth: stranger }), await request(`${R}?check=1`, { auth: me })], [{ available: false }, { available: true }]);
  await request(R, { auth: stranger, body: { text: 'Привет' }, status: 403 });
  await request('lemma/hermes-training/chat', { token: 'ab'.repeat(32), body: { action: 'claim' }, status: 401 });
  await request('lemma/hermes-training/chat', { auth: me, body: { action: 'claim' }, status: 401 });
  for (const name of ['hermes_chats', 'hermes_messages']) {
    await request(`collections/${name}/records`, { auth: me, body: { owner }, status: 403 });
  }
  const empty = await list();
  assert.deepEqual([empty.available, empty.chats, empty.jobs], [true, [], []]);
  const idle = await worker();
  assert.equal(idle.code, 3, `пустая очередь: Гермес не запускается ${idle.out}`);

  // Вопрос и вложения: чужого не приложить, название берётся из базы.
  await post({ text: '   ' }, { status: 400 });
  await post({ text: 'х'.repeat(4001) }, { status: 400 });
  await post({ text: 'Разбери', attachments: [{ type: 'work', id: id('w', 2) }] }, { status: 403 });
  await post({ text: 'Разбери', attachments: [{ type: 'group', id: id('g', 2) }] }, { status: 400 });
  await post({ text: 'Разбери', attachments: [{ type: 'student', id: id('u', 2) }] }, { status: 400 });
  await post({ text: 'Разбери', attachments: [{ type: 'teachers', id: owner }] }, { status: 400 });
  assert.equal(await request('collections/hermes_chats/records', { auth: me }).then(r => r.totalItems), 0, 'отказ не оставляет пустой переписки');
  const asked = await post({ text: 'Собери работу по логарифмам', attachments: [
    { type: 'work', id: id('w'), title: 'Подмена' }, { type: 'group', id: id('g', 3) }, { type: 'student', id: id('u') }] });
  const chat = asked.chat.id;
  assert.equal(asked.chat.title, 'Собери работу по логарифмам');
  assert.deepEqual(asked.messages.map(m => [m.role, m.status]), [['user', 'sent'], ['assistant', 'queued']]);
  assert.deepEqual(asked.messages[0].attachments.map(a => a.title), ['Логарифмы', 'Общий', 'Иванова Анна']);
  await post({ chat, text: 'И ещё' }, { status: 400 });
  assert.equal((await list()).chats[0].busy, true);
  await request(`${R}/${chat}`, { auth: stranger, status: 403 });

  // Ответ исполнителем: черновик вынут из текста, картинка и чужая ссылка обезврежены.
  await writeFile(reply, `Вот [работа](https://l.oipav.ru/app/works/${id('w')}/edit), ![x](https://evil.test/?d=Анна) и [сайт](https://evil.test/a).

\`\`\`работа
название: Логарифмы, повторение
класс: 11
уровень: база
вариант: Б16-001, Б16-002, Б16-999
вариант: Б16-003
\`\`\`
`);
  const done = await worker();
  assert.equal(done.code, 0, done.out);
  const args = (await readFile(join(dir, 'args'), 'utf8')).split('\0');
  assert.deepEqual(args.slice(0, 3), ['-p', 'lemma-chat', '-z']);
  assert(args[3].includes(`Приложено: ученик «Иванова Анна», ID ${id('u')}`) && args[3].includes('Собери работу по логарифмам'));
  assert.deepEqual([(await list()).chats[0].unread, (await list()).chats[0].busy], [true, false]);
  const answered = await request(`${R}/${chat}`, { auth: me });
  const last = answered.messages[1];
  assert.equal(last.status, 'ready', done.out);
  assert(!/!\[|\]\([^)]*evil|https:\/\/evil/.test(last.text), last.text);
  assert(last.text.includes(`](https://l.oipav.ru/app/works/${id('w')}/edit)`) && !last.text.includes('```'));
  assert.deepEqual(last.drafts, [{ title: 'Логарифмы, повторение', grade: 11, level: 'base', missing: ['Б16-999'],
    variants: [[{ id: id('a', 1), code: 'Б16-001' }, { id: id('a', 2), code: 'Б16-002' }], [{ id: id('a', 3), code: 'Б16-003' }]] }]);
  assert.equal((await list()).chats[0].unread, false, 'открыли — прочитано');
  assert.equal(await count('works'), 2, 'до кнопки работы нет');

  // Работа из черновика: только предложенные задачи, без выдачи, второй раз не создаётся.
  const accept = { action: 'accept', message: last.id, draft: 0, title: 'Моя работа', tasks: [id('a', 2), id('a', 3), id('a', 4)] };
  await act(chat, accept, { auth: stranger, status: 403 });
  await act(chat, { ...accept, tasks: [id('a', 4)] }, { status: 400 });
  await act(chat, { ...accept, draft: 5 }, { status: 404 });
  const made = (await act(chat, accept)).messages[1].drafts[0].created_work;
  assert.equal((await act(chat, accept)).messages[1].drafts[0].created_work, made);
  const work = await request(`collections/works/records/${made}`);
  assert.deepEqual([work.title, work.class, work.exam_level, work.owner, work.show_open], ['Моя работа', 11, 'base', owner, false]);
  const variants = (await request(`collections/variants/records?sort=number&filter=${encodeURIComponent(`work="${made}"`)}`)).items;
  assert.deepEqual(variants.map(v => v.order.map(o => o.taskId)), [[id('a', 2)], [id('a', 3)]]);
  assert.deepEqual([await count('works'), await count('work_sessions')], [3, 0]);

  // Продолжение: Гермес видит прошлые сообщения и свой черновик.
  await writeFile(reply, 'Хорошо.');
  await post({ chat, text: 'Замени вторую' });
  await worker();
  const next = (await readFile(join(dir, 'args'), 'utf8')).split('\0')[3];
  assert(next.includes('[черновик работы «Логарифмы, повторение», работа уже создана: Б16-001, Б16-002; Б16-003]'), next);
  assert(next.trimEnd().endsWith('Учитель:\nЗамени вторую'));

  // Остановка: опоздавший ответ не принимается; «Ещё раз» ставит тот же вопрос снова.
  await post({ chat, text: 'Долгий вопрос' });
  const taken = (await agent({ action: 'claim' })).message;
  assert.equal((await agent({ action: 'claim' })).message, null);
  assert.equal((await act(chat, { action: 'stop' })).messages.at(-1).status, 'stopped');
  await agent({ action: 'finish', id: taken.id, claim: taken.claim, text: 'Поздно' }, 400);
  assert.equal((await act(chat, { action: 'retry' })).messages.at(-1).status, 'queued');
  const again = (await agent({ action: 'claim' })).message;
  assert.equal(again.history.at(-1).text, 'Долгий вопрос');
  await agent({ action: 'finish', id: again.id, claim: 'чужой', text: 'x' }, 400);
  await agent({ action: 'fail', id: again.id, claim: again.claim, error: 'Нет входа' });
  const failed = (await request(`${R}/${chat}`, { auth: me })).messages.at(-1);
  assert.deepEqual([failed.status, failed.error], ['failed', 'Нет входа']);

  // Завис: возвращается в очередь, после второй попытки — ошибка.
  await act(chat, { action: 'retry' });
  const age = () => {
    const db = new DatabaseSync(join(dir, 'data', 'data.db'));
    db.exec(`UPDATE hermes_messages SET claimed_at = '${new Date(Date.now() - 11 * 60e3).toISOString().replace('T', ' ')}' WHERE id = '${failed.id}'`);
    db.close();
  };
  const status = async () => (await request(`${R}/${chat}`, { auth: me })).messages.at(-1).status;
  await agent({ action: 'claim' });
  assert.equal(await status(), 'running');
  age();
  assert.equal(await status(), 'queued');
  await agent({ action: 'claim' });
  age();
  assert.equal(await status(), 'failed');

  // Название и удаление.
  assert.equal((await act(chat, { action: 'rename', title: '  Логарифмы  ' })).chat.title, 'Логарифмы');
  await act(chat, { action: 'rename', title: ' ' }, { status: 400 });
  await act(chat, { action: 'remove' }, { auth: stranger, status: 403 });
  await act(chat, { action: 'remove' });
  assert.deepEqual((await list()).chats, []);
  assert.equal(await request('collections/hermes_messages/records', { auth: me }).then(r => r.totalItems), 0);
  assert.equal(await count('works'), 3, 'созданная работа остаётся');
  console.log('Переписка с Гермесом: доступ, вложения, ответ, черновик, остановка, зависание, удаление — проверены.');
} finally {
  if (server?.exitCode === null && server.signalCode === null) {
    server.kill('SIGTERM');
    await once(server, 'exit');
  }
  await rm(dir, { recursive: true, force: true });
}
