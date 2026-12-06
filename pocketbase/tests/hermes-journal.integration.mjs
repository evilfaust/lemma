// POCKETBASE_BIN=/path/to/pocketbase node pocketbase/tests/hermes-journal.integration.mjs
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
const dir = await mkdtemp(join(tmpdir(), 'lemma-hermes-journal-'));
const hooks = join(dir, 'hooks');
const migrations = join(dir, 'migrations');
const key = '1'.repeat(64);
const owner = 't00000000000001';
let server;
let logs = '';

try {
  await Promise.all([mkdir(hooks), mkdir(migrations)]);
  await Promise.all(['hermes_training_lib.js', 'hermes_journal.pb.js', 'hermes_journal_lib.js'].map(name =>
    copyFile(new URL(`../pb_hooks/${name}`, import.meta.url), join(hooks, name))));
  await writeFile(join(migrations, '1700000000_fixture.js'), `
    migrate(app => {
      const field = (name, type = 'text') => ({ name, type });
      const relation = (name, to, maxSelect = 1) => ({ name, type: 'relation', maxSelect,
        collectionId: app.findCollectionByNameOrId(to).id });
      const create = (name, fields, type = 'base') => app.save(new Collection({ name, type, fields }));
      const day = '2026-11-18 12:00:00.000Z';
      const id = (prefix, i) => prefix + String(i).padStart(14, '0');
      const seed = (name, prefix, i, values) => {
        const row = new Record(app.findCollectionByNameOrId(name));
        row.load({ ...values, id: id(prefix, i) });
        if (name === 'teachers') row.setPassword('Syntheticfixture-26');
        app.save(row);
        return row.id;
      };
      create('teachers', [field('role'), field('allowed_sections', 'json')], 'auth');
      create('teaching_groups', ['name', 'owner', 'year', 'kind'].map(name => field(name))
        .concat([field('archived', 'bool'), field('completed', 'bool')]));
      create('students', ['name', 'username', 'status', 'teaching_group'].map(name => field(name)).concat(field('external', 'bool')));
      create('group_memberships', ['group', 'student', 'status'].map(name => field(name)));
      create('journal_blocks', ['group', 'kind', 'title'].map(name => field(name)));
      create('lessons', [field('group')]);
      create('journal_columns', ['block', 'group', 'source', 'work', 'session', 'title'].map(name => field(name))
        .concat([field('hidden', 'bool'), field('assigned', 'bool'), field('date', 'date'), field('created', 'date'), field('lesson')]));
      create('journal_marks', ['col', 'student', 'value'].map(name => field(name)));
      create('lesson_attendance', [relation('lesson', 'lessons'), field('student'), field('status')]);
      create('work_sessions', [relation('groups', 'teaching_groups', 10), field('owner'), field('work'),
        field('created', 'date'), field('is_open', 'bool'), field('strict_deadline', 'bool'), field('deadline', 'date'), field('max_attempts', 'number')]);
      create('attempts', [field('student'), field('session'), field('status'), field('created', 'date'),
        field('score', 'number'), field('total', 'number')]);
      create('study_programs', [field('owner'), field('student')]);
      create('study_program_items', [field('session'), field('program')]);
      const owner = seed('teachers', 't', 1, { role: 'editor', allowed_sections: ['workspace'], email: 'owner@example.test' });
      const outsider = seed('teachers', 't', 2, { role: 'editor', email: 'outsider@example.test' });
      const group = seed('teaching_groups', 'g', 1, { owner, year: '2026/27', name: '11 БАЗА' });
      const other = seed('teaching_groups', 'g', 2, { owner: outsider, year: '2026/2027', name: 'Другой класс' });
      const topic = seed('journal_blocks', 'b', 1, { group, kind: 'topic', title: 'Четырёхугольники' });
      seed('journal_blocks', 'b', 2, { group, kind: 'topic', title: 'Четырёхугольники и углы' });
      const pupils = Array.from({ length: 7 }, (_, i) => seed('students', 'p', i, { name: 'Ученик ' + i, teaching_group: group, external: i === 6 }));
      pupils.slice(0, 6).forEach((student, i) => seed('group_memberships', 'm', i,
        { group, student, status: i === 5 ? 'left' : 'active' }));
      const lesson = seed('lessons', 'l', 1, { group });
      const legacy = seed('work_sessions', 's', 1, { owner, work: 'geometry', is_open: true, created: day });
      const assigned = seed('work_sessions', 's', 2, { owner, groups: [group], is_open: true, created: day });
      const closed = seed('work_sessions', 's', 3, { owner, groups: [group], is_open: false, created: day });
      const hardDeadline = seed('work_sessions', 's', 4, { owner, groups: [group], is_open: true, created: day,
        strict_deadline: true, deadline: '2000-01-01 00:00:00.000Z' });
      const foreign = seed('work_sessions', 's', 5, { owner: outsider, groups: [other], work: 'geometry', is_open: true, created: day });
      const personal = seed('work_sessions', 's', 6, { owner, work: 'geometry', is_open: true, created: day });
      const program = seed('study_programs', 'u', 1, { owner, student: pupils[3] });
      seed('study_program_items', 'i', 1, { session: personal, program });
      const column = seed('journal_columns', 'c', 0, { block: topic, group, source: 'work', work: 'geometry', title: 'Ромб', lesson });
      for (const [i, session, title, hidden] of [[1, assigned, 'Устный счёт', false], [2, closed, 'Квадрат', false],
          [3, hardDeadline, 'Трапеция', false], [4, assigned, 'Скрытый тест', true]]) {
        seed('journal_columns', 'c', i, { block: topic, group, source: 'session', session, title, hidden });
      }
      seed('journal_marks', 'n', 1, { col: column, student: pupils[1], value: '—' });
      seed('journal_marks', 'n', 2, { col: column, student: pupils[2], value: '0' });
      seed('journal_marks', 'n', 3, { col: id('c', 1), student: pupils[0], value: '.3' });
      seed('journal_marks', 'n', 4, { col: id('c', 1), student: pupils[2], value: '65/75' });
      seed('lesson_attendance', 'e', 1, { lesson, student: pupils[2], status: 'absent' });
      seed('lesson_attendance', 'e', 2, { lesson, student: pupils[3], status: 'absent' });
      [[pupils[0], legacy, 'corrected', 6, 7], [pupils[0], legacy, 'submitted', 13, 20],
       [pupils[0], legacy, 'corrected', 12, 14, '2026-11-19 08:00:00.000Z'], [pupils[0], legacy, 'started', 7, 7],
       [pupils[1], legacy, 'started', 3, 7], [pupils[4], foreign, 'submitted', 10, 10],
       [pupils[4], legacy, 'submitted', 7, 7, '2025-11-18 00:00:00.000Z'], [pupils[0], assigned, 'submitted', 4, 7],
       [pupils[2], assigned, 'submitted', 8, 10], [pupils[4], assigned, 'started', 6, 7],
       [pupils[1], closed, 'submitted', 0, 8], [pupils[3], closed, 'submitted', 3, 0]]
        .forEach(([student, session, status, score, total, created = day], i) =>
          seed('attempts', 'a', i, { student, session, status, created, score, total }));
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
    const query = new URLSearchParams({ group: 'g00000000000001', ...params });
    const response = await fetch(`http://${address}/api/lemma/hermes-training/journal?${query}`,
      { headers: { 'X-Lemma-Training-Token': token } });
    const body = await response.json();
    assert.equal(response.status, status, JSON.stringify(body) + '\n' + logs.slice(-2000));
    if (response.ok) assert.equal(response.headers.get('cache-control'), 'no-store');
    return body;
  }
  await read({}, '', 401);
  await read({ group: 'g00000000000002' }, key, 404);
  assert.equal((await read({})).topics.length, 2);
  assert.equal((await read({ topic: 'угольники' })).error, 'ambiguous_topic');
  const report = await read({ topic: 'Четырехугольники' });
  const state = (result, pupil, test) => result.students.find(student => student.name === `Ученик ${pupil}`)
    .states[result.tests.findIndex(column => column.title === test)];
  assert.equal(report.students.length, 6);
  assert.equal(report.tests.length, 4);
  const best = state(report, 0, 'Ромб');
  assert.equal(best.status, 'submitted');
  assert.deepEqual(best.result, { source: 'attempt', score: 12, max_score: 14, percent: 12 / 14 * 100 });
  assert.equal(state(report, 1, 'Ромб').status, 'exempt');
  assert.deepEqual(state(report, 2, 'Ромб'), { status: 'submitted',
    result: { source: 'journal', score: null, max_score: null, percent: 0 } });
  assert.deepEqual(state(report, 3, 'Ромб'), { status: 'absent', url: 'https://student.oipav.ru/student/s00000000000006', deadline: '' });
  assert.equal(state(report, 4, 'Ромб').status, 'unconfirmed');
  assert.equal(state(report, 6, 'Ромб').status, 'no_account');
  assert.equal(state(report, 0, 'Устный счёт').unavailable, 'attempt_limit');
  assert.deepEqual(state(report, 0, 'Устный счёт').result, { source: 'journal', grade: '3' });
  assert.deepEqual(state(report, 2, 'Устный счёт').result, { source: 'journal', score: 7.5, max_score: 10, percent: 75 });
  assert.equal(state(report, 4, 'Устный счёт').status, 'in_progress');
  assert.equal(state(report, 4, 'Устный счёт').result, undefined);
  assert.equal(state(report, 4, 'Устный счёт').url, 'https://student.oipav.ru/student/s00000000000002');
  assert.equal(state(report, 4, 'Квадрат').unavailable, 'closed');
  assert.deepEqual(state(report, 1, 'Квадрат').result, { source: 'attempt', score: 0, max_score: 8, percent: 0 });
  assert.deepEqual(state(report, 3, 'Квадрат').result, { source: 'attempt', score: 3, max_score: null, percent: null });
  assert.equal(state(report, 4, 'Трапеция').unavailable, 'deadline');
  const all = await read({ topic: 'b00000000000001', work_filter: 'ромб', whole_group: '1' });
  assert.equal(all.tests.length, 1);
  assert.equal(state(all, 4, 'Ромб').url, 'https://student.oipav.ru/student/s00000000000001');
  console.log('Проверены доступ, статусы, ссылки, баллы и ручные отметки.');
} finally {
  if (server?.exitCode === null && server.signalCode === null) {
    server.kill('SIGTERM');
    await once(server, 'exit');
  }
  await rm(dir, { recursive: true, force: true });
}
