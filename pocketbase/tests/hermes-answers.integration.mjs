// POCKETBASE_BIN=/path/to/pocketbase node pocketbase/tests/hermes-answers.integration.mjs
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
const dir = await mkdtemp(join(tmpdir(), 'lemma-hermes-answers-'));
const hooks = join(dir, 'hooks');
const migrations = join(dir, 'migrations');
const key = '2'.repeat(64);
const owner = 't00000000000001';
let server;
let logs = '';

try {
  await Promise.all([mkdir(hooks), mkdir(migrations)]);
  await Promise.all(['hermes_training_lib.js', 'hermes_journal.pb.js', 'hermes_journal_lib.js', 'hermes_answers_lib.js']
    .map(name => copyFile(new URL(`../pb_hooks/${name}`, import.meta.url), join(hooks, name))));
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
      create('work_sessions', [relation('groups', 'teaching_groups', 10), field('owner'), field('work'), field('mc_test'),
        field('created', 'date'), field('is_open', 'bool'), field('strict_deadline', 'bool'), field('deadline', 'date'), field('max_attempts', 'number')]);
      create('attempts', [field('student'), field('session'), field('status'), field('created', 'date'), field('submitted_at', 'date'),
        field('score', 'number'), field('total', 'number'), field('variant'), field('mc_variant'),
        field('remediation', 'json'), field('drill_answers', 'json')]);
      create('study_programs', [field('owner'), field('student')]);
      create('study_program_items', [field('session'), field('program')]);
      create('topics', [field('title')]);
      create('subtopics', [field('name'), field('topic')]);
      create('tasks', [field('code'), field('answer'), relation('topic', 'topics'), relation('subtopic', 'subtopics', 5)]);
      create('variants', [field('work'), field('number', 'number'), relation('tasks', 'tasks', 30), field('order', 'json')]);
      create('mc_tests', [field('variants', 'json')]);
      create('attempt_answers', [field('attempt'), field('task'), field('answer_raw'), field('is_correct', 'bool')]);

      const teacher = seed('teachers', 't', 1, { role: 'editor', allowed_sections: ['workspace'], email: 'owner@example.test' });
      const group = seed('teaching_groups', 'g', 1, { owner: teacher, year: '2026/27', name: '11 БАЗА' });
      const block = seed('journal_blocks', 'b', 1, { group, kind: 'topic', title: 'Четырёхугольники' });
      const pupils = ['Анна Петрова', 'Борис Петров', 'Вера Смирнова', 'Глеб Орлов'].map((name, i) =>
        seed('students', 'p', i, { name, teaching_group: group }));
      pupils.forEach((student, i) => seed('group_memberships', 'm', i, { group, student, status: 'active' }));
      const stranger = seed('students', 'p', 9, { name: 'Чужой Ученик' });
      const topic = seed('topics', 'o', 1, { title: 'Планиметрия' });
      const rhombus = seed('subtopics', 'u', 1, { name: 'Ромб', topic });
      const area = seed('subtopics', 'u', 2, { name: 'Площадь', topic });
      const t1 = seed('tasks', 'k', 1, { code: 'A1', answer: '4', topic, subtopic: [rhombus] });
      const t2 = seed('tasks', 'k', 2, { code: 'A2', answer: '12', topic, subtopic: [rhombus] });
      const t3 = seed('tasks', 'k', 3, { code: 'A3', answer: '0,5', topic, subtopic: [area] });
      const variant = seed('variants', 'v', 1, { work: 'w00000000000001', number: 1, tasks: [t1, t2, t3],
        order: [{ taskId: t2, position: 0 }, { taskId: t1, position: 1 }, { taskId: t3, position: 2 }] });
      const mc = seed('mc_tests', 'q', 1, { variants: [{ number: 1, tasks: [{ task_id: t1,
        options: [{ text: '4', is_correct: true }, { text: '5', is_correct: false }] }] }] });
      const work = seed('work_sessions', 's', 1, { owner: teacher, groups: [group], work: 'w00000000000001', is_open: true, created: day });
      const quiz = seed('work_sessions', 's', 2, { owner: teacher, groups: [group], mc_test: mc, is_open: true, created: day });
      seed('journal_columns', 'c', 1, { block, group, source: 'work', work: 'w00000000000001', title: 'Ромб' });
      seed('journal_columns', 'c', 2, { block, group, source: 'session', session: quiz, title: 'Тест по ромбу' });

      const attempt = (i, student, session, score, total, submitted, extra = {}) => seed('attempts', 'a', i,
        { student, session, status: 'submitted', created: submitted, submitted_at: submitted, score, total, ...extra });
      const answer = (i, attemptId, task, answer_raw, is_correct) => seed('attempt_answers', 'r', i,
        { attempt: attemptId, task, answer_raw, is_correct });
      // Анна: первая попытка 1/3, лучшая и последняя 2/3 (пропуск №3).
      const a0 = attempt(0, pupils[0], work, 0, 3, '2026-11-18 10:00:00.000Z', { variant });
      answer(0, a0, t2, '7', false); answer(1, a0, t1, '5', false); answer(2, a0, t3, '1', false);
      const a1 = attempt(1, pupils[0], work, 2, 3, '2026-11-19 10:00:00.000Z', { variant });
      answer(3, a1, t2, '12', true); answer(4, a1, t1, '5', false); answer(5, a1, t3, '', false);
      // Борис: РНО применена, №2 исправлен; разбор берёт первую сдачу.
      const a2 = attempt(2, pupils[1], work, 3, 3, '2026-11-18 11:00:00.000Z', { variant, remediation: {
        submitted_at: '2026-11-20T10:00:00Z', applied: true, original_score: 2, score: 3, total: 3, fixed: 1,
        answers: { [t1]: { answer_raw: '4', is_correct: true } },
        original_answers: { [t1]: { answer_raw: '5', is_correct: false }, [t2]: { answer_raw: '12', is_correct: true },
          [t3]: { answer_raw: '0,5', is_correct: true } } } });
      answer(6, a2, t2, '12', true); answer(7, a2, t1, '4', true); answer(8, a2, t3, '0,5', true);
      // Вера: только тренажёр; Глеб: начал и не сдал; чужой ученик не входит в класс.
      attempt(3, pupils[2], work, 1, 1, day, { drill_answers: [{ key: 'x', correct: true }] });
      seed('attempts', 'a', 4, { student: pupils[3], session: work, status: 'started', created: day, variant });
      const a5 = attempt(5, stranger, work, 0, 3, day, { variant });
      answer(9, a5, t1, '9', false);
      // Тест с выбором ответа: индекс варианта превращается в текст.
      const a6 = attempt(6, pupils[0], quiz, 0, 1, day, { mc_variant: '1' });
      answer(10, a6, t1, '1', false);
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
    const query = new URLSearchParams({ group: 'g00000000000001', topic: 'Четырехугольники', ...params });
    const response = await fetch(`http://${address}/api/lemma/hermes-training/answers?${query}`,
      { headers: { 'X-Lemma-Training-Token': token } });
    const body = await response.json();
    assert.equal(response.status, status, JSON.stringify(body) + '\n' + logs.slice(-2000));
    if (response.ok) assert.equal(response.headers.get('cache-control'), 'no-store');
    return body;
  }
  const position = (test, n) => test.positions.find(item => item.position === n);

  await read({}, '', 401);
  await read({ mode: 'all' }, key, 400);
  assert.equal((await read({ topic: '' })).topics.length, 1);

  const best = await read({});
  assert.equal(best.mode, 'best');
  const rhombus = best.tests.find(test => test.title === 'Ромб');
  assert.equal(rhombus.students, 2);
  assert.equal(rhombus.drill_only, 1);
  assert.deepEqual(rhombus.positions.map(item => item.position), [1, 2, 3]);
  assert.deepEqual([position(rhombus, 1).correct, position(rhombus, 1).total], [2, 2]);
  const second = position(rhombus, 2);
  assert.equal(second.percent, 0);
  assert.equal(second.tasks[0].code, 'A1');
  assert.equal(second.tasks[0].fixed_in_remediation, 1);
  assert.deepEqual(second.tasks[0].wrong, [{ answer: '5', count: 2, students: ['Анна Петрова', 'Борис Петров'] }]);
  const third = position(rhombus, 3);
  assert.deepEqual([third.correct, third.skipped, third.tasks[0].skipped], [1, 1, ['Анна Петрова']]);
  assert(!JSON.stringify(best).includes('Чужой'), 'Ученик вне класса не входит в разбор');

  const quiz = best.tests.find(test => test.title === 'Тест по ромбу');
  assert.deepEqual(position(quiz, 1).tasks[0].wrong, [{ answer: '5', count: 1, students: ['Анна Петрова'] }]);
  assert.equal(position(quiz, 1).tasks[0].expected, '4');
  assert.deepEqual(best.by_topic.map(row => [row.subtopic, row.correct, row.total]), [['Ромб', 2, 5], ['Площадь', 1, 2]]);

  const first = await read({ mode: 'first', work_filter: 'ромб' });
  assert.equal(first.tests.length, 2);
  assert.deepEqual(position(first.tests[0], 1).tasks[0].wrong, [{ answer: '7', count: 1, students: ['Анна Петрова'] }]);

  assert.equal((await read({ student: 'Петров' })).error, 'ambiguous_student');
  assert.equal((await read({ student: 'Нет Такого' })).error, 'student_not_found');
  const boris = await read({ student: 'Борис Петров', work_filter: 'Ромб' });
  assert.equal(boris.student, 'Борис Петров');
  const borisWork = boris.tests.find(test => test.title === 'Ромб');
  assert.equal(borisWork.attempts[0].remediation, true);
  assert.deepEqual(borisWork.attempts[0].answers.map(row => [row.position, row.given, row.correct, row.fixed_in_remediation]),
    [[1, '12', true, false], [2, '5', false, true], [3, '0,5', true, false]]);
  console.log('Проверены доступ, позиции, первая сдача до РНО, тест с выбором, тренажёр и ученик.');
} finally {
  if (server?.exitCode === null && server.signalCode === null) {
    server.kill('SIGTERM');
    await once(server, 'exit');
  }
  await rm(dir, { recursive: true, force: true });
}
