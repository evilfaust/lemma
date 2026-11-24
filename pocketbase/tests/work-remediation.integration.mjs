// Только синтетическая БД во временном каталоге, без запросов к production.
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, copyFile, writeFile, rm } from 'node:fs/promises';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import net from 'node:net';
const dir = await mkdtemp(join(tmpdir(), 'lemma-rno-'));
const migrations = join(dir, 'migrations'), hooks = join(dir, 'hooks');
await mkdir(migrations); await mkdir(hooks);
await copyFile(new URL('../pb_migrations/1791900000_work_remediation.js', import.meta.url), join(migrations, '1791900000_work_remediation.js'));
for (const name of ['work_remediation.pb.js', 'work_remediation_lib.js', 'work_answer_check_lib.js', 'session_deadline_lib.js', 'session_deadline.pb.js']) {
  await copyFile(new URL('../pb_hooks/' + name, import.meta.url), join(hooks, name));
}
await writeFile(join(migrations, '1700000000_fixture.js'), `
migrate(app => {
  const text = name => ({ name, type: 'text' });
  const num = name => ({ name, type: 'number' });
  const bool = name => ({ name, type: 'bool' });
  const rel = (name, col) => ({ name, type: 'relation', collectionId: col.id, maxSelect: 1 });
  const teacher = '@request.auth.collectionName = "teachers"';
  const rules = { listRule: '', viewRule: '', createRule: '', updateRule: '', deleteRule: teacher };
  const teachers = new Collection({ name: 'teachers', type: 'auth' }); app.save(teachers);
  const students = new Collection({ name: 'students', type: 'auth' }); app.save(students);
  const tasks = new Collection({ name: 'tasks', type: 'base', ...rules, fields: [text('answer')] }); app.save(tasks);
  const sessions = new Collection({ name: 'work_sessions', type: 'base', ...rules, fields: [text('work'), text('mc_test'), text('trig_mc_test'), bool('is_open'), bool('results_hidden'), bool('strict_deadline'), text('deadline')] }); app.save(sessions);
  const attempts = new Collection({ name: 'attempts', type: 'base', ...rules, fields: [rel('session', sessions), rel('student', students), text('device_id'), text('status'), num('score'), num('total'), text('started_at'), text('submitted_at'), num('duration_seconds')] }); app.save(attempts);
  app.save(new Collection({ name: 'attempt_answers', type: 'base', ...rules, fields: [rel('attempt', attempts), rel('task', tasks), text('answer_raw'), bool('is_correct')] }));
  for (const [col, name] of [[teachers, 'teacher'], [students, 'student'], [students, 'outsider']]) {
    const r = new Record(col); r.setEmail(name + '@example.com'); r.setPassword('testpass123'); app.save(r);
  }
});
`);
const listener = net.createServer(); listener.listen(0, '127.0.0.1'); await once(listener, 'listening');
const host = '127.0.0.1:' + listener.address().port; await new Promise(resolve => listener.close(resolve));
const server = spawn(process.env.POCKETBASE_BIN || 'pocketbase', ['serve', '--http', host, '--dir', join(dir, 'data'), '--migrationsDir', migrations, '--hooksDir', hooks], { stdio: ['ignore', 'pipe', 'pipe'] });
let logs = '', startError; server.on('error', e => { startError = e; });
server.stdout.on('data', x => { logs += x; }); server.stderr.on('data', x => { logs += x; });
const base = 'http://' + host; let checks = 0;
async function req(path, token, method = 'GET', body, status = 200) {
  const res = await fetch(base + path, { method, headers: { ...(token ? { Authorization: 'Bearer ' + token } : {}), 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  const out = await res.json(); assert.equal(res.status, status, method + ' ' + path + ': ' + JSON.stringify(out)); checks++; return out;
}
const col = name => '/api/collections/' + name + '/records';
const auth = (name, who) => req('/api/collections/' + name + '/auth-with-password', null, 'POST', { identity: who + '@example.com', password: 'testpass123' });
try {
  let ready = false;
  for (let i = 0; i < 100; i++) {
    if (startError) throw startError;
    if (server.exitCode !== null) throw new Error('PocketBase не запустился');
    try { ready = (await fetch(base + '/api/health')).ok; } catch { /* запуск */ }
    if (ready) break; await new Promise(resolve => setTimeout(resolve, 100));
  }
  assert(ready);
  const [teacher, student, outsider] = await Promise.all([auth('teachers', 'teacher'), auth('students', 'student'), auth('students', 'outsider')]);
  const create = (name, body) => req(col(name), teacher.token, 'POST', body);
  const patch = (name, id, body) => req(col(name) + '/' + id, teacher.token, 'PATCH', body);
  const tasks = await Promise.all(['3', '$\\frac{1}{2}$', '7'].map(answer => create('tasks', { answer })));
  async function fixture(options = {}) {
    const session = await create('work_sessions', { work: 'work1', is_open: true, allow_remediation: true });
    const attempt = await create('attempts', { session: session.id, student: student.record.id, device_id: 'own-device', status: 'submitted', score: 1, total: 3, submitted_at: '2026-11-24T09:00:00Z' });
    const answers = await Promise.all(tasks.map((task, i) => create('attempt_answers', { attempt: attempt.id, task: task.id, answer_raw: i === 2 ? '' : '3', is_correct: i === 0 })));
    if (Object.keys(options).length) await patch('work_sessions', session.id, options);
    const path = '/api/lemma/attempts/' + attempt.id + '/remediation';
    return { session, attempt, answers, path, body: { answers: { [tasks[1].id]: '0,5', [tasks[2].id]: '8' } } };
  }
  const f = await fixture();
  await req(f.path, outsider.token, 'POST', f.body, 403);
  await req(f.path, null, 'POST', f.body, 403);
  await req(f.path, student.token, 'POST', { answers: { ...f.body.answers, [tasks[0].id]: '9' } }, 400);
  await req(f.path, student.token, 'POST', { answers: { [tasks[1].id]: '0,5' } }, 400);
  await req(f.path, student.token, 'POST', { answers: { ...f.body.answers, [tasks[1].id]: 'x'.repeat(501) } }, 400);
  await req(f.path, student.token, 'POST', { answers: { ...f.body.answers, [tasks[1].id]: { score: 3 } } }, 400);
  const result = (await req(f.path, student.token, 'POST', { ...f.body, score: 999, fixed: 999 })).remediation;
  assert.equal(result.original_score, 1); assert.equal(result.score, 2); assert.equal(result.fixed, 1);
  assert.equal(result.answers[tasks[1].id].is_correct, true); assert.equal(result.answers[tasks[2].id].is_correct, false);
  const after = await req(col('attempts') + '/' + f.attempt.id, teacher.token);
  for (const key of ['score', 'total', 'status', 'submitted_at']) assert.equal(after[key], f.attempt[key]);
  for (const a of f.answers) assert.deepEqual(await req(col('attempt_answers') + '/' + a.id, teacher.token), a);
  await req(f.path, student.token, 'POST', f.body, 400);
  await req(col('attempts') + '/' + f.attempt.id, student.token, 'PATCH', { remediation: null }, 403);
  await req(col('attempts') + '/' + f.attempt.id, teacher.token, 'PATCH', { remediation: { score: 999 } }, 403);
  await req(col('attempts'), student.token, 'POST', { session: f.session.id, status: 'started', remediation: { score: 999 } }, 403);
  // Обычные операции старого клиента продолжают работать при пустом поле.
  const fresh = await req(col('attempts'), student.token, 'POST', { session: f.session.id, status: 'started' });
  await req(col('attempts') + '/' + fresh.id, student.token, 'PATCH', { score: 0 });
  for (const options of [{ allow_remediation: false }, { results_hidden: true }, { is_open: false }, { strict_deadline: true, deadline: '2020-01-01' }]) {
    const next = await fixture(options); await req(next.path, student.token, 'POST', next.body, 403);
  }
  const mc = await fixture({ mc_test: 'mc1' }); await req(mc.path, student.token, 'POST', mc.body, 400);
  const incomplete = await fixture(); await patch('attempts', incomplete.attempt.id, { total: 4 });
  await req(incomplete.path, student.token, 'POST', incomplete.body, 400);
  const started = await fixture(); await patch('attempts', started.attempt.id, { status: 'started' });
  await req(started.path, student.token, 'POST', started.body, 400);
  const perfect = await fixture(); await Promise.all(perfect.answers.map(a => patch('attempt_answers', a.id, { is_correct: true })));
  await req(perfect.path, student.token, 'POST', { answers: {} }, 400);
  const guest = await fixture(); await patch('attempts', guest.attempt.id, { student: '' });
  const guestResult = (await req(guest.path + '?device=own-device', null, 'POST', { answers: { [tasks[1].id]: '', [tasks[2].id]: '7' } })).remediation;
  assert.equal(guestResult.score, 2); assert.equal(guestResult.answers[tasks[1].id].answer_raw, '');
  // Два одновременных запроса: фиксируется только один результат.
  const race = await fixture();
  const responses = await Promise.all([1, 2].map(() => fetch(base + race.path, { method: 'POST', headers: { Authorization: 'Bearer ' + student.token, 'Content-Type': 'application/json' }, body: JSON.stringify(race.body) })));
  assert.deepEqual(responses.map(r => r.status).sort(), [200, 400]); checks += 2;
  console.log('РНО: ' + checks + ' HTTP-проверок пройдено; исходные ответы и баллы сохранены.');
} catch (error) {
  console.error(logs.split('\n').filter(line => !line.includes('/#/pbinstal/')).slice(-30).join('\n')); throw error;
} finally {
  if (server.pid && server.exitCode === null) { server.kill(); await once(server, 'exit'); }
  await rm(dir, { recursive: true, force: true });
}
