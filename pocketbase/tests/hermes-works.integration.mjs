// POCKETBASE_BIN=/path/to/pocketbase node pocketbase/tests/hermes-works.integration.mjs
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { copyFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const binary = process.env.POCKETBASE_BIN;
if (!binary) throw new Error('Укажите POCKETBASE_BIN');
const dir = await mkdtemp(join(tmpdir(), 'lemma-hermes-works-'));
const hooks = join(dir, 'hooks');
const migrations = join(dir, 'migrations');
const owner = 't11111111111111';
const foreignOwner = 't22222222222222';
const topic = 'b11111111111111';
const subtopic = 's11111111111111';
const key = 'cd'.repeat(32);
const bank = Array.from({ length: 12 }, (_, index) => 'a' + index.toString().padStart(14, '0'));
const W1 = 'w11111111111111';
const W2 = 'w22222222222222';
const WF = 'w33333333333333';
let server;
let logs = '';

try {
  await Promise.all([mkdir(hooks), mkdir(migrations)]);
  for (const name of [
    'hermes_training.pb.js', 'hermes_training_lib.js', 'hermes_workspace_lib.js', 'lessons_feed_lib.js',
    'hermes_works.pb.js', 'hermes_works_lib.js',
    'task_codes.pb.js', 'task_codes_lib.js', 'work_folder_path.pb.js', 'work_folders.pb.js',
  ]) {
    await copyFile(new URL(`../pb_hooks/${name}`, import.meta.url), join(hooks, name));
  }
  for (const name of ['1790500000_work_folder_path.js', '1790600000_work_folders.js']) {
    await copyFile(new URL(`../pb_migrations/${name}`, import.meta.url), join(migrations, name));
  }
  await writeFile(join(migrations, '1700000000_fixture.js'), `
migrate(app => {
  const fields = (type, ...names) => names.map(name => ({ name, type }));
  const text = (...names) => fields('text', ...names);
  const number = (...names) => fields('number', ...names);
  const json = (...names) => fields('json', ...names);
  const rel = (name, collection, maxSelect = 1) => ({ name, type: 'relation', collectionId: collection.id, maxSelect });
  function collection(name, fields, type = 'base') {
    const col = new Collection({ name, fields, type, listRule: '', viewRule: '' });
    app.save(col);
    return col;
  }
  function record(collection, values) {
    const row = new Record(collection);
    row.load(values);
    if (collection.name === 'teachers') row.setPassword('Hermes-fixture-2026!');
    app.save(row);
  }
  const teachers = collection('teachers', [...text('name', 'role'), ...json('allowed_sections')], 'auth');
  const topics = collection('topics', [...text('title', 'exam_type', 'code_prefix'), ...number('ege_number')]);
  const subtopics = collection('subtopics', [rel('topic', topics), ...text('name')]);
  const tasks = collection('tasks', [
    ...text('statement_md', 'answer', 'solution_md', 'source', 'code'), ...number('code_seq', 'difficulty'),
    rel('topic', topics), rel('subtopic', subtopics, 10),
  ]);
  const works = collection('works', [
    { name: 'title', type: 'text', max: 250 }, ...text('exam_level', 'source', 'folder'), ...number('class', 'time_limit'),
    rel('owner', teachers), rel('topic', topics), { name: 'created', type: 'autodate', onCreate: true },
    ...json('import_meta', 'show_groups', 'class_marker'), ...fields('bool', 'show_open', 'archived'),
  ]);
  const variants = collection('variants', [rel('work', works), rel('tasks', tasks, 40), ...number('number'), ...json('order')]);
  const sessions = collection('work_sessions', [rel('owner', teachers), rel('work', works), ...fields('bool', 'is_open'), ...text('student_title')]);
  const attempts = collection('attempts', [rel('session', sessions), rel('variant', variants), ...text('status')]);
  collection('teaching_groups', [rel('owner', teachers), ...text('name', 'year'), ...fields('bool', 'archived', 'completed')]);
  collection('audit_log', text('teacher_id', 'teacher_name', 'action', 'collection_name', 'record_id', 'record_summary'));
  record(teachers, { id: '${owner}', email: 'editor@example.test', role: 'editor', name: 'Teacher', allowed_sections: ['works'] });
  record(teachers, { id: '${foreignOwner}', email: 'other@example.test', role: 'editor', name: 'Other', allowed_sections: ['works'] });
  record(topics, { id: '${topic}', title: 'ЕГЭ-База. №12 Планиметрия', exam_type: 'ege_base', ege_number: 12 });
  record(subtopics, { id: '${subtopic}', name: 'Четырёхугольники', topic: '${topic}' });
  ${JSON.stringify(bank)}.forEach((id, i) => record(tasks, {
    id, topic: '${topic}', subtopic: ['${subtopic}'], statement_md: 'Задача ' + i, answer: String(i),
  }));
  const B = ${JSON.stringify(bank)};
  const order = ids => ids.map((taskId, position) => ({ taskId, position }));
  record(works, { id: '${W1}', owner: '${owner}', title: 'Ромб', class: 11, exam_level: 'base', topic: '${topic}',
    folder: 'Подготовка', time_limit: 40, class_marker: { label: '11У' },
    import_meta: { instructions: 'Первые 2 — у доски.', hermes_training: { board_count: 2, fingerprint: 'x' } } });
  record(variants, { id: 'v11111111111111', work: '${W1}', number: 1, tasks: B.slice(0, 4),
    order: [{ taskId: B[0], position: 0 }, { taskId: B[1], position: 1, imageSize: 'large', solutionSpace: 3 },
      { taskId: B[2], position: 2 }, { taskId: B[3], position: 3 }] });
  record(works, { id: '${W2}', owner: '${owner}', title: 'Выданная', class: 11, topic: '${topic}' });
  record(variants, { id: 'v22222222222222', work: '${W2}', number: 1, tasks: B.slice(4, 7), order: order(B.slice(4, 7)) });
  record(sessions, { id: 'e22222222222222', owner: '${owner}', work: '${W2}', is_open: true });
  record(attempts, { id: 'p22222222222222', session: 'e22222222222222', variant: 'v22222222222222', status: 'submitted' });
  record(works, { id: '${WF}', owner: '${foreignOwner}', title: 'Чужая', class: 11 });
  record(variants, { id: 'v33333333333333', work: '${WF}', number: 1, tasks: [B[0]], order: order([B[0]]) });
});
`);
  const probe = net.createServer();
  probe.listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const address = `127.0.0.1:${probe.address().port}`;
  await new Promise(done => probe.close(done));
  server = spawn(binary, ['serve', '--http', address, '--dir', join(dir, 'data'),
    '--migrationsDir', migrations, '--hooksDir', hooks], {
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, LEMMA_HERMES_TRAINING_OWNER: owner,
      LEMMA_HERMES_TRAINING_TOKEN_HASH: createHash('sha256').update(key).digest('hex') },
  });
  server.stdout.on('data', data => { logs += data; });
  server.stderr.on('data', data => { logs += data; });

  async function request(path, { token, body, status = 200 } = {}) {
    const response = await fetch(`http://${address}/api/${path}`, {
      method: body ? 'POST' : 'GET',
      headers: {
        ...(token ? { 'X-Lemma-Training-Token': token } : {}),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body && JSON.stringify(body),
    });
    const result = await response.json();
    assert.equal(response.status, status, JSON.stringify(result) + '\n' + logs.slice(-1500));
    return result;
  }
  for (let attempt = 0; ; attempt++) {
    try { await request('health'); break; } catch (error) {
      if (attempt === 99 || server.exitCode !== null) throw error;
      await new Promise(done => setTimeout(done, 100));
    }
  }
  const route = 'lemma/hermes-training/works';
  const post = (body, status) => request(route, { token: key, body, status });
  const list = async (name, filter = '') =>
    (await request(`collections/${name}/records?perPage=200&sort=${name === 'variants' ? 'number,id' : 'id'}${filter ? '&filter=' + encodeURIComponent(filter) : ''}`)).items;
  const ids = variant => variant.order.slice().sort((a, b) => a.position - b.position).map(e => e.taskId);

  await request(route, { body: { action: 'archive', save: false, works: [] }, status: 401 });
  await post({ action: 'drop', save: true }, 400);

  // add-variant: проверка, конфликты, сохранение, повтор.
  const draft = { statement_md: 'Новая задача про ромб', answer: '7', solution_md: '3 + 4 = 7', subtopic };
  const plan = { action: 'add-variant', work: W1, expected_variants: [1], items: [bank[4], bank[5], bank[6], bank[7], draft] };
  const preview = await post({ ...plan, save: false });
  assert.equal(preview.applied, false);
  assert.equal(preview.variant.number, 2);
  assert.deepEqual(preview.variant.items.map(i => i.new), [false, false, false, false, true]);
  assert(preview.warnings.some(w => w.includes('4 задач')), JSON.stringify(preview.warnings));
  assert.equal((await list('variants', `work = "${W1}"`)).length, 1);
  await post({ ...plan, save: true, expected_variants: [] }, 400);
  await post({ ...plan, save: false, items: [bank[4], bank[4]] }, 400);
  await post({ ...plan, save: false, items: [{ ...draft, statement_md: ' задача  3 ' }] }, 400);
  await post({ ...plan, save: false, items: [{ ...draft, subtopic: undefined }] }, 400);
  await post({ ...plan, save: false, work: WF }, 403);

  const saved = await post({ ...plan, save: true });
  assert.equal(saved.applied, true);
  const newTask = saved.variant.items[4];
  assert.match(newTask.code, /\S/);
  const w1Variants = await list('variants', `work = "${W1}"`);
  assert.deepEqual(w1Variants.map(v => v.number), [1, 2]);
  assert.deepEqual(ids(w1Variants[1]), [...bank.slice(4, 8), newTask.id]);
  const created = (await list('tasks', `id = "${newTask.id}"`))[0];
  assert.equal(created.statement_md, draft.statement_md);
  assert.equal(created.source, 'Гермес · вариант работы');
  const again = await post({ ...plan, save: true });
  assert.equal(again.applied, true);
  assert.equal((await list('variants', `work = "${W1}"`)).length, 2);
  assert.equal((await list('tasks')).length, bank.length + 1);

  // Выданная работа: предупреждение и учёт попыток.
  const issued = await post({ action: 'add-variant', work: W2, expected_variants: [1], items: [bank[8], bank[9], bank[10]], save: false });
  assert.equal(issued.usage.open_sessions, 1);
  assert.deepEqual(issued.usage.attempts_by_variant, { 1: 1 });
  assert(issued.warnings.some(w => w.includes('выдана')));

  // replace-task.
  const swap = { action: 'replace-task', work: W1, variant: 1, position: 2, before: bank[1], after: bank[8] };
  await post({ ...swap, work: W2, before: bank[5], save: true }, 403);
  await post({ ...swap, after: bank[2], save: false }, 400);
  await post({ ...swap, before: bank[2], save: false }, 400);
  assert.equal((await post({ ...swap, save: false })).applied, false);
  assert.equal((await list('variants', `work = "${W1}" && number = 1`))[0].tasks.includes(bank[1]), true);
  const replaced = await post({ ...swap, save: true });
  assert.equal(replaced.after.id, bank[8]);
  const v1 = (await list('variants', `work = "${W1}" && number = 1`))[0];
  assert.deepEqual(ids(v1), [bank[0], bank[8], bank[2], bank[3]]);
  assert.deepEqual(v1.order.find(e => e.taskId === bank[8]), { taskId: bank[8], position: 1, solutionSpace: 3 });
  assert(!v1.tasks.includes(bank[1]) && v1.tasks.includes(bank[8]));
  assert.equal((await post({ ...swap, save: true })).applied, true);

  // clone.
  const clone = { action: 'clone', work: W1, title: 'Ромб · 10 класс', class: 10 };
  await post({ ...clone, title: 'Выданная', save: false }, 400);
  await post({ ...clone, folder: ['Нет такой'], save: false }, 400);
  const clonePreview = await post({ ...clone, save: false });
  assert.equal(clonePreview.applied, false);
  assert.deepEqual(clonePreview.work.folder, ['Подготовка']);
  const cloned = await post({ ...clone, save: true });
  const copy = (await list('works', `id = "${cloned.work.id}"`))[0];
  assert.equal(copy.owner, owner);
  assert.equal(copy.class, 10);
  assert.equal(copy.folder, 'Подготовка');
  assert.equal(copy.time_limit, 40);
  assert.equal(copy.class_marker, null, 'метка класса не переносится при смене класса');
  assert.equal(copy.import_meta.hermes_training.board_count, 2);
  assert.equal(copy.show_open, false);
  const copyVariants = await list('variants', `work = "${cloned.work.id}"`);
  assert.deepEqual(copyVariants.map(v => [v.number, ids(v)]), w1Variants.map((v, i) => [v.number, ids(i ? v : v1)]));
  assert.equal((await post({ ...clone, save: true })).applied, true);
  assert.equal((await list('works', 'title = "Ромб · 10 класс"')).length, 1);
  await post({ ...clone, work: WF, save: false }, 403);

  // archive.
  const archive = { action: 'archive', works: [{ id: W1, archived: true }, { id: W2, archived: true }] };
  const archivePreview = await post({ ...archive, save: false });
  assert.deepEqual(archivePreview.works.map(w => [w.changed, w.open_sessions]), [[true, 0], [true, 1]]);
  assert.equal((await list('works', `id = "${W1}"`))[0].archived, false);
  await post({ ...archive, save: true });
  assert.deepEqual((await list('works', `id = "${W1}" || id = "${W2}"`)).map(w => w.archived), [true, true]);
  assert.deepEqual((await post({ ...archive, save: true })).works.map(w => w.changed), [false, false]);
  await post({ action: 'archive', works: [{ id: WF, archived: true }], save: false }, 403);
  await post({ action: 'archive', works: [{ id: W1, archived: 'yes' }], save: false }, 400);

  const audit = await list('audit_log');
  assert(audit.length >= 6, 'каждая запись попадает в журнал аудита');
  console.log('Проверены add-variant, replace-task, clone, archive: доступ, проверки, конфликты, повтор и аудит.');
} finally {
  if (server?.exitCode === null && server.signalCode === null) {
    server.kill('SIGTERM');
    await once(server, 'exit');
  }
  await rm(dir, { recursive: true, force: true });
}
