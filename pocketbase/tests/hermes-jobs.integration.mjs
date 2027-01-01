// POCKETBASE_BIN=/path/to/pocketbase node pocketbase/tests/hermes-jobs.integration.mjs
// Поручение от кнопки до работы: настоящие хуки, миграция и исполнитель lemma_jobs.py;
// вместо векторного поиска и Гермеса — заглушки.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { chmod, copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import http from 'node:http';
import net from 'node:net';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const binary = process.env.POCKETBASE_BIN;
if (!binary) throw new Error('Укажите POCKETBASE_BIN');
const dir = await mkdtemp(join(tmpdir(), 'lemma-hermes-jobs-'));
const hooks = join(dir, 'hooks');
const migrations = join(dir, 'migrations');
const owner = 't11111111111111';
const other = 't22222222222222';
const topic = 'b11111111111111';
const key = 'cd'.repeat(32);
const bank = Array.from({ length: 12 }, (_, i) => 'a' + String(i).padStart(14, '0'));
const W = 'w11111111111111';
const CLEAN = 'w22222222222222';
const FOREIGN = 'w33333333333333';
const PASSWORD = 'Hermes-fixture-2026!';
let server;
let pdf;
let logs = '';

const freePort = async () => {
  const probe = net.createServer();
  probe.listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const { port } = probe.address();
  await new Promise(done => probe.close(done));
  return port;
};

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
  const fields = (type, ...names) => names.map(name => ({ name, type }));
  const text = (...names) => fields('text', ...names);
  const number = (...names) => fields('number', ...names);
  const json = (...names) => fields('json', ...names);
  const created = { name: 'created', type: 'autodate', onCreate: true };
  const rel = (name, collection, maxSelect = 1) => ({ name, type: 'relation', collectionId: collection.id, maxSelect });
  function collection(name, fields, type = 'base') {
    const col = new Collection({ name, fields, type, listRule: '', viewRule: '' });
    app.save(col);
    return col;
  }
  function record(collection, values) {
    const row = new Record(collection);
    row.load(values);
    if (collection.name === 'teachers') row.setPassword('${PASSWORD}');
    app.save(row);
  }
  const teachers = collection('teachers', [...text('name', 'role'), ...json('allowed_sections')], 'auth');
  const students = collection('students', text('name'));
  const topics = collection('topics', text('title', 'exam_type'));
  const tasks = collection('tasks', [...text('statement_md', 'answer', 'code'), ...number('difficulty'), rel('topic', topics)]);
  const works = collection('works', [
    ...text('title', 'exam_level', 'source', 'folder'), ...number('class', 'time_limit'), rel('owner', teachers), rel('topic', topics),
    created, ...json('folder_path'), ...fields('bool', 'show_open', 'archived'),
  ]);
  const variants = collection('variants', [rel('work', works), rel('tasks', tasks, 40), ...number('number'), ...json('order')]);
  const sessions = collection('work_sessions', [rel('owner', teachers), rel('work', works), ...fields('bool', 'is_open')]);
  const attempts = collection('attempts', [rel('session', sessions), rel('variant', variants), rel('student', students),
    ...text('status', 'student_name', 'submitted_at'), ...number('mc_variant'), ...json('drill_answers', 'remediation'), created]);
  const answers = collection('attempt_answers', [rel('attempt', attempts), rel('task', tasks), ...text('answer_raw'),
    ...fields('bool', 'is_correct'), created]);
  collection('audit_log', text('teacher_id', 'teacher_name', 'action', 'collection_name', 'record_id', 'record_summary'));
  record(teachers, { id: '${owner}', email: 'owner@example.test', role: 'superadmin', name: 'Teacher' });
  record(teachers, { id: '${other}', email: 'other@example.test', role: 'superadmin', name: 'Other' });
  record(topics, { id: '${topic}', title: 'Логарифмы', exam_type: 'ege_base' });
  const B = ${JSON.stringify(bank)};
  B.forEach((id, i) => record(tasks, { id, topic: '${topic}', code: 'Б16-' + i, answer: i === 9 ? '' : String(i),
    statement_md: 'Задача ' + i + ' ![чертёж](https://example.test/secret.png)' }));
  record(works, { id: '${W}', owner: '${owner}', title: 'Контрольная Ивановой', class: 11, exam_level: 'base', topic: '${topic}', folder: 'Подготовка' });
  record(works, { id: '${CLEAN}', owner: '${owner}', title: 'Без ошибок', class: 11 });
  record(works, { id: '${FOREIGN}', owner: '${other}', title: 'Чужая', class: 11 });
  record(variants, { id: 'v11111111111111', work: '${W}', number: 1, tasks: B.slice(0, 3),
    order: B.slice(0, 3).map((taskId, position) => ({ taskId, position })) });
  record(variants, { id: 'v22222222222222', work: '${CLEAN}', number: 1, tasks: [B[0]], order: [{ taskId: B[0], position: 0 }] });
  record(sessions, { id: 'e11111111111111', owner: '${owner}', work: '${W}' });
  record(sessions, { id: 'e22222222222222', owner: '${owner}', work: '${CLEAN}' });
  ['Иванова Анна', 'Петров Борис'].forEach((name, i) => record(students, { id: 'u' + (i + 1) + '0000000000000', name }));
  const answer = (attempt, task, answer_raw, is_correct) => record(answers, { attempt, task, answer_raw, is_correct });
  const attempt = values => record(attempts, { status: 'submitted', session: 'e11111111111111', variant: 'v11111111111111', ...values });
  // Анна: прежняя сдача не считается; №2 исправлен в работе над ошибками, но ошибка была.
  attempt({ id: 'p00000000000000', student: 'u10000000000000', student_name: 'Иванова Анна', submitted_at: '2026-12-01 10:00:00.000Z' });
  answer('p00000000000000', B[0], '77', false);
  attempt({ id: 'p11111111111111', student: 'u10000000000000', student_name: 'Иванова Анна', submitted_at: '2026-12-02 10:00:00.000Z',
    remediation: { submitted_at: '2026-12-03', applied: true, answers: { [B[1]]: { answer_raw: '1', is_correct: true } },
      original_answers: { [B[1]]: { answer_raw: '-1', is_correct: false } } } });
  answer('p11111111111111', B[0], '0', true);
  answer('p11111111111111', B[1], '1', true);
  answer('p11111111111111', B[2], '-2', false);
  attempt({ id: 'p22222222222222', student: 'u20000000000000', student_name: 'Петров Борис', submitted_at: '2026-12-02 10:00:00.000Z' });
  answer('p22222222222222', B[0], '0', true);
  answer('p22222222222222', B[1], '-1', false);
  // Тренировка и незаконченная попытка в подсчёт не идут.
  attempt({ id: 'p33333333333333', student_name: 'Гость', status: 'started' });
  answer('p33333333333333', B[0], '5', false);
  // В другой работе Борис уже решал задачу 11.
  attempt({ id: 'p44444444444444', session: 'e22222222222222', variant: 'v22222222222222', student: 'u20000000000000', student_name: 'Петров Борис' });
  answer('p44444444444444', B[0], '0', true);
  answer('p44444444444444', B[11], '11', true);
});
`);

  // Заглушка векторного поиска: к каждой ошибке — задачи 5, 6 и 9 (без ответа) / 7, 8.
  const asked = [];
  pdf = http.createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    const data = JSON.parse(body);
    asked.push(data);
    const picks = [[5, 6, 9], [7, 8]];
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ groups: data.failed_task_ids.map((id, i) => ({
      source: { task_id: id }, picks: (picks[i] || []).map(n => ({ task_id: bank[n] })),
    })) }));
  });
  pdf.listen(0, '127.0.0.1');
  await once(pdf, 'listening');

  // Заглушка Гермеса: запоминает аргументы и отвечает содержимым файла.
  const fake = join(dir, 'hermes');
  const reply = join(dir, 'reply.txt');
  await writeFile(fake, `#!/bin/sh\nprintf '%s\\0' "$@" > '${dir}/args'\ncat '${reply}'\n`);
  await chmod(fake, 0o755);
  await writeFile(join(dir, 'key'), key);

  const address = `127.0.0.1:${await freePort()}`;
  server = spawn(binary, ['serve', '--http', address, '--dir', join(dir, 'data'), '--migrationsDir', migrations, '--hooksDir', hooks], {
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, LEMMA_HERMES_TRAINING_OWNER: owner,
      LEMMA_HERMES_TRAINING_TOKEN_HASH: createHash('sha256').update(key).digest('hex') },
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
  const route = 'lemma/hermes-jobs';
  const agent = (body, status) => request('lemma/hermes-training/jobs', { token: key, body, status });
  const state = (auth = me, work = W) => request(`${route}?work=${work}`, { auth });
  const count = async name => (await request(`collections/${name}/records?perPage=1`)).totalItems;
  const worker = async () => {
    const run = spawn('python3', [fileURLToPath(new URL('../hermes/lemma_jobs.py', import.meta.url)), '--once'], {
      env: { PATH: process.env.PATH, HOME: dir, LEMMA_URL: `http://${address}`, LEMMA_PDF_URL: `http://127.0.0.1:${pdf.address().port}`,
        LEMMA_KEY_FILE: join(dir, 'key'), HERMES_BIN: fake },
    });
    let out = '';
    run.stdout.on('data', data => { out += data; });
    run.stderr.on('data', data => { out += data; });
    const [code] = await once(run, 'exit');
    return { code, out };
  };

  // Доступ.
  await request(`${route}?work=${W}`, { status: 401 });
  assert.deepEqual(await state(stranger), { available: false }, 'другому учителю кнопки нет даже у суперадмина');
  assert.deepEqual(await state(me, FOREIGN), { available: false });
  await request(route, { auth: stranger, body: { work: FOREIGN }, status: 403 });
  await request(route, { auth: me, body: { work: FOREIGN }, status: 403 });
  await request(route, { auth: me, body: { work: CLEAN, sessions: ['e22222222222222'] }, status: 400 });
  await request('lemma/hermes-training/jobs', { token: 'ab'.repeat(32), body: { action: 'claim' }, status: 401 });
  await request('collections/hermes_jobs/records', { auth: me, body: { owner, kind: 'remediation', work: W, status: 'ready' }, status: 403 });
  assert.deepEqual(await state(), { available: true, seen: null, job: null });
  assert.equal((await worker()).code, 3, 'пустая очередь: Гермес не запускается');
  assert((await state()).seen > 0);

  // Поручение: повторное нажатие не плодит второе.
  const job = await request(route, { auth: me, body: { work: W, sessions: ['e11111111111111'], wishes: 'Побольше простых' } });
  assert.equal(job.status, 'queued');
  assert.equal((await request(route, { auth: me, body: { work: W } })).id, job.id);

  // Что уходит агенту.
  const first = (await agent({ action: 'claim' })).job;
  assert.equal(first.id, job.id);
  assert.deepEqual((await agent({ action: 'claim' })).job, null, 'взятое поручение второму запуску не отдаётся');
  const sent = JSON.stringify(first.brief);
  for (const secret of ['Иванов', 'Петров', 'Анна', 'Борис', 'Контрольная', 'Подготовка', 'example.test', 'u10000000000000']) {
    assert(!sent.includes(secret), `в поручении не должно быть «${secret}»`);
  }
  assert.deepEqual(first.brief.sources.map(s => [s.id, s.wrong, s.of]), [[bank[1], 2, 2], [bank[2], 2, 2]]);
  assert.deepEqual(first.brief.sources[0].given, [{ answer: '-1', count: 2 }], 'ошибка до работы над ошибками');
  assert.deepEqual(first.brief.sources[1].given.map(g => g.answer).sort(), ['', '-2'], 'пропущенное задание — тоже ошибка');
  assert.equal(first.brief.wishes, 'Побольше простых');
  assert.deepEqual([...first.brief.exclude].sort(), [bank[0], bank[1], bank[2], bank[11]].sort());
  await agent({ action: 'finish', id: job.id, claim: 'чужой', result: {} }, 400);
  await agent({ action: 'fail', id: job.id, claim: first.claim, error: 'Проверка' });
  assert.deepEqual([(await state()).job.status, (await state()).job.error], ['failed', 'Проверка']);

  // Полный проход исполнителем; Гермес отвечает с лишним текстом, чужим номером и одиночными косыми.
  await request(route, { auth: me, body: { work: W, sessions: ['e11111111111111'] } });
  await writeFile(reply, String.raw`Готово:
{"title":"Логарифмы: знаки","summary":"Теряют знак, $\frac{1}{2}$.","groups":[
 {"source":"S1","mistake":"Потерян знак","tasks":[{"id":"S1-1","why":"тот же приём"},{"id":"S1-3","why":"нет такого"},{"id":"S1-1","why":"повтор"}]},
 {"source":"S2","mistake":"Не по ответам","tasks":[{"id":"S2-2","why":"проще"}]},{"source":"S9","tasks":[]}]}`);
  const done = await worker();
  assert.equal(done.code, 0, done.out);
  const args = (await readFile(join(dir, 'args'), 'utf8')).split('\0');
  assert.deepEqual(args.slice(0, 3), ['-p', 'lemma', '-z']);
  assert(!/Иванов|Петров|Контрольная/.test(args[3]));
  assert(!args[3].includes('Задача 9'), 'задачу без ответа Гермесу не предлагаем');
  assert(asked.at(-1).exclude_ids.includes(bank[11]));
  const ready = (await state()).job;
  assert.equal(ready.status, 'ready', done.out);
  assert.equal(ready.result.summary, String.raw`Теряют знак, $\frac{1}{2}$.`);
  assert.deepEqual(ready.result.groups.map(g => [g.source, g.tasks.map(t => t.id)]), [[bank[1], [bank[5]]], [bank[2], [bank[8]]]]);
  assert.equal(await count('works'), 3, 'до подтверждения работы нет');

  // Подтверждение: только предложенные задачи, без выдачи, повтор не создаёт вторую.
  await request(`${route}/${ready.id}`, { auth: stranger, body: { action: 'accept', title: 'x', tasks: [bank[5]] }, status: 403 });
  await request(`${route}/${ready.id}`, { auth: me, body: { action: 'accept', title: 'Ошибки', tasks: [bank[10]] }, status: 400 });
  const accept = { action: 'accept', title: 'Ошибки', tasks: [bank[8], bank[10], bank[5]] };
  const accepted = await request(`${route}/${ready.id}`, { auth: me, body: accept });
  assert.equal(accepted.status, 'accepted');
  assert.equal((await request(`${route}/${ready.id}`, { auth: me, body: accept })).created_work, accepted.created_work);
  const work = await request(`collections/works/records/${accepted.created_work}`);
  assert.deepEqual([work.title, work.class, work.folder, work.owner, work.show_open], ['Ошибки', 11, 'Подготовка', owner, false]);
  const [variant] = (await request(`collections/variants/records?filter=${encodeURIComponent(`work="${work.id}"`)}`)).items;
  assert.deepEqual(variant.order.map(o => o.taskId), [bank[5], bank[8]]);
  assert.equal(await count('work_sessions'), 2, 'ученикам ничего не выдано');
  assert(await count('audit_log') >= 3);

  // Ответ не по форме: после второй попытки — понятная ошибка.
  await request(route, { auth: me, body: { work: W } });
  await writeFile(reply, 'Не могу помочь');
  await worker();
  assert.match((await state()).job.error, /не по форме/);

  // Отмена, пока Гермес работает: его ответ уже не принимается.
  const late = await request(route, { auth: me, body: { work: W } });
  const taken = (await agent({ action: 'claim' })).job;
  await request(`${route}/${late.id}`, { auth: me, body: { action: 'dismiss' } });
  await agent({ action: 'finish', id: late.id, claim: taken.claim, result: ready.result }, 400);
  assert.notEqual((await state()).job?.id, late.id);

  // Завис: через 15 минут поручение возвращается в очередь, после второй попытки — ошибка.
  const stuck = await request(route, { auth: me, body: { work: W } });
  const age = () => {
    const db = new DatabaseSync(join(dir, 'data', 'data.db'));
    db.exec(`UPDATE hermes_jobs SET claimed_at = '${new Date(Date.now() - 16 * 60e3).toISOString().replace('T', ' ')}' WHERE id = '${stuck.id}'`);
    db.close();
  };
  await agent({ action: 'claim' });
  assert.equal((await state()).job.status, 'running', 'свежее поручение не отбирается');
  age();
  assert.equal((await state()).job.status, 'queued');
  await agent({ action: 'claim' });
  age();
  assert.equal((await state()).job.status, 'failed');
  console.log('Поручение Гермесу: доступ, обезличивание, подбор, черновик, подтверждение, отмена — проверены.');
} finally {
  pdf?.close();
  if (server?.exitCode === null && server.signalCode === null) {
    server.kill('SIGTERM');
    await once(server, 'exit');
  }
  await rm(dir, { recursive: true, force: true });
}
