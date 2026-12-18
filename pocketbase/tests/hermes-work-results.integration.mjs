// POCKETBASE_BIN=/path/to/pocketbase node pocketbase/tests/hermes-work-results.integration.mjs
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { copyFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout } from 'node:timers/promises';

const binary = process.env.POCKETBASE_BIN;
assert(binary, 'Укажите POCKETBASE_BIN');
const dir = await mkdtemp(join(tmpdir(), 'lemma-hermes-work-results-'));
const hooks = join(dir, 'hooks');
const migrations = join(dir, 'migrations');
const key = '3'.repeat(64);
const owner = 't00000000000001';
let server;
let logs = '';

try {
  await Promise.all([mkdir(hooks), mkdir(migrations)]);
  await Promise.all(['hermes_training_lib.js', 'hermes_journal_lib.js', 'hermes_answers_lib.js', 'hermes_work_results.pb.js']
    .map(name => copyFile(new URL(`../pb_hooks/${name}`, import.meta.url), join(hooks, name))));
  await writeFile(join(migrations, '1700000000_fixture.js'), `
    migrate(app => {
      const field = (name, type = 'text') => ({ name, type });
      const relation = (name, to, maxSelect = 1) => ({ name, type: 'relation', maxSelect,
        collectionId: app.findCollectionByNameOrId(to).id });
      const auto = [{ name: 'created', type: 'autodate', onCreate: true }, { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true }];
      const create = (name, fields, type = 'base') => app.save(new Collection({ name, type, fields: type === 'auth' ? fields : fields.concat(auto) }));
      const id = (prefix, i) => prefix + String(i).padStart(14, '0');
      const seed = (name, prefix, i, values) => {
        const row = new Record(app.findCollectionByNameOrId(name));
        row.load({ ...values, id: id(prefix, i) });
        if (name === 'teachers') row.setPassword('Syntheticfixture-26');
        app.save(row);
        return row.id;
      };
      create('teachers', [field('role'), field('allowed_sections', 'json')], 'auth');
      create('works', [field('owner'), field('title')]);
      create('tasks', [field('code'), field('answer')]);
      create('variants', [field('work'), field('number', 'number'), relation('tasks', 'tasks', 30), field('order', 'json')]);
      create('work_sessions', [field('owner'), field('work')]);
      create('attempts', [field('student'), field('student_name'), field('session'), field('status'), field('submitted_at'),
        field('score', 'number'), field('total', 'number'), field('variant'), field('duration_seconds', 'number'),
        field('remediation', 'json'), field('drill_answers', 'json')]);
      create('attempt_answers', [field('attempt'), field('task'), field('answer_raw'), field('is_correct', 'bool')]);

      const teacher = seed('teachers', 't', 1, { role: 'editor', allowed_sections: ['works'], email: 'owner@example.test' });
      seed('teachers', 't', 2, { role: 'editor', allowed_sections: [], email: 'other@example.test' });
      const work = seed('works', 'w', 1, { owner: teacher, title: 'Ромб' });
      const foreign = seed('works', 'w', 2, { owner: 't00000000000002', title: 'Чужая' });
      const t1 = seed('tasks', 'k', 1, { code: 'A1', answer: '4' });
      const t2 = seed('tasks', 'k', 2, { code: 'A2', answer: '12' });
      // Вариант 1: order объектами; задача k…9 удалена из банка.
      const v1 = seed('variants', 'v', 1, { work, number: 1, tasks: [t1, t2],
        order: [{ taskId: t2, position: 0 }, { taskId: t1, position: 1 }, { taskId: 'k00000000000009', position: 2 }] });
      // Вариант 2: пустой order — номера из tasks.
      const v2 = seed('variants', 'v', 2, { work, number: 2, tasks: [t1, t2], order: [] });
      const s1 = seed('work_sessions', 's', 1, { owner: teacher, work });
      const s2 = seed('work_sessions', 's', 2, { owner: 't00000000000002', work });
      const s3 = seed('work_sessions', 's', 3, { owner: 't00000000000002', work: foreign });
      const attempt = (i, values) => seed('attempts', 'a', i, { student: 'p' + i, student_name: 'Ученик ' + i,
        status: 'submitted', submitted_at: '2026-12-1' + i + ' 10:00:00.000Z', score: 1, total: 3, ...values });
      const answer = (i, a, task, answer_raw, is_correct) => seed('attempt_answers', 'r', i, { attempt: a, task, answer_raw, is_correct });
      const a1 = attempt(1, { session: s1, variant: v1, duration_seconds: 40 });
      answer(1, a1, t2, '12', true); answer(2, a1, t1, '5', false);
      // РНО применена: сейчас верно, первая сдача — неверно.
      const a2 = attempt(2, { session: s1, variant: v1, status: 'corrected', score: 2, remediation: {
        submitted_at: '2026-12-15T10:00:00Z', applied: true, original_score: 1,
        answers: { [t1]: { answer_raw: '4', is_correct: true } },
        original_answers: { [t1]: { answer_raw: '7', is_correct: false }, [t2]: { answer_raw: '12', is_correct: true } } } });
      answer(3, a2, t2, '12', true); answer(4, a2, t1, '4', true);
      const a3 = attempt(3, { session: s2, variant: v2 });
      answer(5, a3, t1, '4', true);
      attempt(4, { session: s1, variant: v1, status: 'started' });
      attempt(5, { session: s1, drill_answers: [{ key: 'x', correct: true }] });
      const a6 = attempt(6, { session: s3, variant: v1 });
      answer(6, a6, t1, '1', false);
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
    const response = await fetch(`http://${address}/api/lemma/hermes-training/work-results?${new URLSearchParams(params)}`,
      { headers: { 'X-Lemma-Training-Token': token } });
    const body = await response.json();
    assert.equal(response.status, status, JSON.stringify(body) + '\n' + logs.slice(-2000));
    if (response.ok) assert.equal(response.headers.get('cache-control'), 'private, no-store');
    return body;
  }

  await read({ work: 'w00000000000001' }, '', 401);
  await read({ work: 'w00000000000001' }, '4'.repeat(64), 401);
  await read({ work: 'bad' }, key, 400);
  await read({ work: 'w00000000000001', session: 'x' }, key, 400);
  await read({ work: 'w00000000000002' }, key, 404);
  await read({ work: 'w00000000000001', session: 's00000000000003' }, key, 404);

  const all = await read({ work: 'w00000000000001' });
  assert.equal(all.title, 'Ромб');
  assert.deepEqual(all.sessions.sort(), ['s00000000000001', 's00000000000002']);
  assert.equal(all.excluded, 2, 'начатая и тренажёрная попытки не входят');
  assert.deepEqual(all.attempts.map(a => a.id).sort(), ['a00000000000001', 'a00000000000002', 'a00000000000003']);
  assert(!JSON.stringify(all).includes('a00000000000006'), 'попытка чужой работы не входит');
  const byId = Object.fromEntries(all.attempts.map(a => [a.id, a]));

  const first = byId.a00000000000001;
  assert.equal(first.variant, 1);
  assert.equal(first.duration_seconds, 40);
  assert.equal(first.remediation, false);
  assert.deepEqual(first.answers.map(a => [a.number, a.code, a.expected, a.answer, a.correct]),
    [[1, 'A2', '12', '12', true], [2, 'A1', '4', '5', false], [3, '', null, '', null]]);

  const fixed = byId.a00000000000002;
  assert.equal(fixed.score, 2);
  assert.equal(fixed.original_score, 1);
  assert.equal(fixed.remediation, true);
  assert.deepEqual(fixed.answers.slice(0, 2).map(a => [a.number, a.answer, a.correct, a.fixed_in_remediation]),
    [[1, '12', true, false], [2, '7', false, true]]);

  const fallback = byId.a00000000000003;
  assert.equal(fallback.variant, 2);
  assert.deepEqual(fallback.answers.map(a => [a.number, a.code, a.answer, a.correct]),
    [[1, 'A1', '4', true], [2, 'A2', '', null]]);

  const one = await read({ work: 'w00000000000001', session: 's00000000000002' });
  assert.deepEqual(one.sessions, ['s00000000000002']);
  assert.deepEqual(one.attempts.map(a => a.id), ['a00000000000003']);
  console.log('Проверены доступ, удалённая задача, order/tasks, РНО, статус corrected, тренажёр и выдача.');
} finally {
  if (server?.exitCode === null && server.signalCode === null) {
    server.kill('SIGTERM');
    await once(server, 'exit');
  }
  await rm(dir, { recursive: true, force: true });
}
