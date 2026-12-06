// POCKETBASE_BIN=/path/to/pocketbase node pocketbase/tests/hermes-training.integration.mjs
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
const dir = await mkdtemp(join(tmpdir(), 'lemma-hermes-training-'));
const hooks = join(dir, 'hooks');
const migrations = join(dir, 'migrations');
const owner = 't11111111111111';
const foreignOwner = 't22222222222222';
const foreignWork = 'w22222222222222';
const topic = 'b11111111111111';
const subtopic = 's11111111111111';
const key = 'ae'.repeat(32);
const bankIds = Array.from({ length: 14 }, (_, index) => 'a' + index.toString().padStart(14, '0'));
let server;
let logs = '';

try {
  await Promise.all([mkdir(hooks), mkdir(migrations)]);
  for (const name of [
    'hermes_training.pb.js', 'hermes_training_lib.js', 'hermes_workspace_lib.js', 'lessons_feed_lib.js',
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
    { name: 'title', type: 'text', max: 250 }, ...text('exam_level', 'source', 'folder'), ...number('class'), rel('owner', teachers),
    rel('topic', topics), { name: 'created', type: 'autodate', onCreate: true }, ...json('import_meta', 'show_groups'),
    ...fields('bool', 'show_open', 'archived'),
  ]);
  works.updateRule = 'owner = @request.auth.id';
  app.save(works);
  const sessions = collection('work_sessions', [rel('owner', teachers), ...text('work', 'student_title')]);
  const groups = collection('teaching_groups', [
    rel('owner', teachers), ...text('name', 'year'), ...fields('bool', 'archived', 'completed', 'student_schedule'),
  ]);
  const lessons = collection('lessons', [
    rel('owner', teachers), rel('group', groups), ...text('title', 'status', 'note_md', 'time_slot'),
    ...fields('date', 'date_plan', 'date_fact'), ...fields('bool', 'hidden_from_students'), ...json('materials'),
    { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
  ]);
  const programs = collection('study_programs', [rel('owner', teachers)]);
  const items = collection('study_program_items', [rel('program', programs), ...text('title'), ...json('params')]);
  collection('variants', [rel('work', works), rel('tasks', tasks, 30), ...number('number'), ...json('order')]);
  collection('audit_log', text('teacher_id', 'teacher_name', 'action', 'collection_name', 'record_id', 'record_summary'));
  record(teachers, { id: '${owner}', email: 'editor@example.test', role: 'editor', name: 'Teacher', allowed_sections: ['works'] });
  record(teachers, { id: '${foreignOwner}', email: 'other@example.test', role: 'editor', name: 'Other', allowed_sections: ['works'] });
  record(teachers, { email: 'viewer@example.test', role: 'viewer', allowed_sections: ['works'] });
  record(teachers, { email: 'restricted@example.test', role: 'editor', allowed_sections: ['workspace'] });
  record(works, { id: '${foreignWork}', owner: '${foreignOwner}', title: 'Чужая работа', folder: 'Чужая папка' });
  record(groups, { id: 'g11111111111111', owner: '${owner}', name: '11 БАЗА', student_schedule: true });
  record(groups, { id: 'g22222222222222', owner: '${foreignOwner}', name: 'Чужая группа' });
  record(lessons, {
    id: 'l11111111111111', owner: '${owner}', group: 'g11111111111111',
    title: 'Математика 11', date_plan: '2026-11-16 07:15:00.000Z', status: 'planned',
    materials: [{ type: 'material', id: 'fixture', title: 'Файл учителя', visible: false }],
  });
  record(lessons, {
    id: 'l22222222222222', owner: '${foreignOwner}', group: 'g22222222222222',
    title: 'Чужой урок', date_plan: '2026-11-16 07:15:00.000Z', status: 'planned',
  });
  record(topics, { id: '${topic}', title: 'ЕГЭ-База. №12 Планиметрия', exam_type: 'ege_base', ege_number: 12 });
  record(subtopics, { id: '${subtopic}', name: 'Четырёхугольники и их элементы', topic: '${topic}' });
  ${JSON.stringify(bankIds)}.forEach((id, i) => record(tasks, {
    id, topic: '${topic}', subtopic: ['${subtopic}'], statement_md: 'Задача ' + i,
  }));

  const title = '16 ноября 11 БАЗА · №12 Планиметрия · Четырёхугольники и их элементы · Площадь ромба';
  const work = 'w' + $security.sha256('${owner}\\n' + title).slice(0, 14);
  const program = 'p11111111111111';
  const foreignProgram = 'p22222222222222';
  record(programs, { id: program, owner: '${owner}' });
  record(programs, { id: foreignProgram, owner: '${foreignOwner}' });
  for (const [id, owner, student_title] of [
    ['d11111111111111', '${owner}', title], ['d22222222222222', '${owner}', 'Своя метка'],
    ['d33333333333333', '${foreignOwner}', title],
  ]) record(sessions, { id, work, owner, student_title });
  for (const [id, programId, itemTitle, workId] of [
    ['i11111111111111', program, title, work], ['i22222222222222', program, 'Своя метка', work],
    ['i33333333333333', foreignProgram, title, work], ['i44444444444444', program, title, '${foreignWork}'],
  ]) record(items, { id, program: programId, title: itemTitle, params: { workId } });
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

  async function request(path, { token, auth, body, status = 200, method = body ? 'POST' : 'GET' } = {}) {
    const response = await fetch(`http://${address}/api/${path}`, {
      method,
      headers: {
        ...(token ? { 'X-Lemma-Training-Token': token } : {}),
        ...(auth ? { Authorization: auth } : {}),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body && JSON.stringify(body),
    });
    const result = await response.json();
    assert.equal(response.status, status, JSON.stringify(result));
    return result;
  }
  for (let attempt = 0; ; attempt++) {
    try { await request('health'); break; } catch (error) {
      if (attempt === 99 || server.exitCode !== null) throw error;
      await new Promise(done => setTimeout(done, 100));
    }
  }
  const route = 'lemma/hermes-training';
  const list = async name => (await request(`collections/${name}/records`)).items;
  const draft = { statement_md: 'Новая задача', answer: '12', solution_md: '3 × 4 = 12' };
  const first = { type: 'Площадь ромба', board: 2, items: [...bankIds.slice(0, 6), draft] };
  const second = { type: 'Средняя линия трапеции', board: 1, items: bankIds.slice(7) };
  const body = { date: '2026-11-16', class: 11, topic, subtopic, save: true, works: [first, second] };
  const post = (plan, status) => request(route, { token: key, body: plan, status });
  await request(route, { status: 401 });
  await request(route, { token: 'ab'.repeat(32), body, status: 401 });
  assert.deepEqual(await request(route, { token: key }), { owner });
  const preview = await post({ ...body, save: false });
  assert.equal(preview.works[0].title, '16 ноября 11 БАЗА · №12 Планиметрия · Четырёхугольники и их элементы · Площадь ромба');
  const copy = { ...draft, statement_md: ' ЗАДАЧА  6 ' };
  await post({ ...body, works: [{ ...first, items: [...first.items.slice(0, 6), copy] }, second] }, 400);
  await post({ ...body, works: [first, { ...second, items: [...second.items.slice(0, 6), first.items[0]] }] }, 400);
  // The second work fails during persistence, after the first has been written inside the transaction.
  const tooLong = 'с'.repeat(6000);
  await post({ ...body, works: [first, { ...second, type: tooLong }] }, 400);
  assert.equal((await list('tasks')).length, bankIds.length);
  assert.deepEqual((await list('works')).map(row => row.id), [foreignWork]);
  for (const name of ['variants', 'audit_log']) assert.deepEqual(await list(name), []);

  const saved = await post(body);
  assert.equal(saved.works[0].id, preview.works[0].id);
  assert.equal(saved.works[0].items.at(-1).code, 'Б12-015');
  assert.deepEqual(await post(body), saved);
  await post({ ...body, works: [{ ...first, board: 1 }, second] }, 400);
  const works = await list('works');
  const variants = await list('variants');
  assert.equal(works.length, 3);
  const own = await request(`${route}?mode=works&title=${encodeURIComponent(first.type)}`, { token: key });
  assert.deepEqual(own.items.map(({ id }) => id), [saved.works[0].id]);
  for (const plan of saved.works) {
    const work = works.find(record => record.id === plan.id);
    assert.equal(work.owner, owner);
    assert.equal(work.exam_level, 'base');
    assert.equal(work.import_meta.hermes_training.board_count, plan.board);
    const variant = variants.find(record => record.work === work.id);
    assert.deepEqual(variant.order, plan.items.map(({ id }, position) => ({ taskId: id, position })));
  }
  assert.equal((await list('tasks')).length, bankIds.length + 1);
  assert.equal((await list('audit_log')).length, 3);

  const target = (await list('tasks')).find(task => task.id === bankIds[0]);
  const correction = { id: target.id, code: target.code, changes: { answer: { before: '', after: '4' } } };
  const patch = (body, status, token = key) => request(route, { token, body, status, method: 'PATCH' });
  await patch({ ...correction, save: true }, 401, 'ab'.repeat(32));
  assert.equal((await patch({ ...correction, save: false })).applied, false);
  assert.equal((await list('tasks')).find(task => task.id === target.id).answer, '');
  await patch({ ...correction, save: true, changes: { topic: { before: topic, after: '' } } }, 400);
  await patch({ ...correction, save: true, changes: { answer: { before: '2', after: '4' } } }, 400);
  assert.equal((await patch({ ...correction, save: true })).applied, true);
  assert.equal((await patch({ ...correction, save: true })).applied, true);
  assert.equal((await list('tasks')).find(task => task.id === target.id).answer, '4');
  const updates = (await list('audit_log')).filter(record => record.action === 'update');
  assert.equal(updates.length, 1);
  assert.equal(updates[0].record_id, target.id);
  assert.equal(updates[0].teacher_id, owner);

  const renameRoute = `${route}/rename-works`;
  const [change, secondChange] = saved.works.map(({ id, title }) => ({
    id, before: title, after: title.replace('16 ноября ', ''),
  }));
  const rename = (works, save, status, token = key) => request(renameRoute, { token, body: { works, save }, status });
  await rename([change], true, 401, 'ab'.repeat(32));
  await rename([change, { id: foreignWork, before: 'Чужая работа', after: 'Переименована' }], true, 403);
  await rename([change, { ...secondChange, before: 'Устаревшее название' }], true, 400);
  await rename([change, change], true, 400);
  await rename([{ ...change, after: tooLong }], false, 400);
  const checked = await rename([change, secondChange], false);
  assert.deepEqual(checked, { owner, saved: false, works: [change, secondChange].map(row => ({ ...row, applied: false })) });
  assert.deepEqual(await list('works'), works);
  const renamed = await rename([change, secondChange], true);
  assert.deepEqual(renamed, { owner, saved: true, works: [change, secondChange].map(row => ({ ...row, applied: true })) });
  assert.deepEqual(await rename([change, secondChange], true), renamed);
  assert.deepEqual(await list('variants'), variants);
  const titles = new Map((await list('works')).map(row => [row.id, row.title]));
  assert.equal(titles.get(change.id), change.after);
  assert.equal(titles.get(secondChange.id), secondChange.after);
  assert.equal(titles.get(foreignWork), 'Чужая работа');
  const sessions = new Map((await list('work_sessions')).map(row => [row.id, row.student_title]));
  assert.deepEqual([...sessions.keys()].sort().map(id => sessions.get(id)), [change.after, 'Своя метка', change.before]);
  const items = new Map((await list('study_program_items')).map(row => [row.id, row.title]));
  assert.deepEqual([...items.keys()].sort().map(id => items.get(id)), [change.after, 'Своя метка', change.before, change.before]);
  assert.equal((await list('audit_log')).filter(row => row.action === 'update' && row.collection_name === 'works').length, 2);
  const repeated = await post(body);
  assert.deepEqual(repeated.works.map(row => row.title), [change.after, secondChange.after]);
  assert.equal((await list('works')).length, 3);

  const foldersRoute = `${route}/folders`;
  const createFolder = (path, status, token = key) => request(foldersRoute, { token, body: { path }, status });
  await request(foldersRoute, { status: 401 });
  await createFolder(['Папка'], 401, 'ab'.repeat(32));
  await createFolder('Папка', 400);
  await createFolder(['Папка', ''], 400);
  const parent = ['11 БАЗА 26/27 подготовка'];
  const path = [...parent, '№12 Планиметрия'];
  const concurrent = await Promise.all([createFolder(path), createFolder(path)]);
  assert.deepEqual(concurrent.map(row => row.created).sort(), [false, true]);
  assert.ok(concurrent.every(row => JSON.stringify(row.path) === JSON.stringify(path)));
  assert.deepEqual((await request(foldersRoute, { token: key })).folders, [parent, path]);
  assert.deepEqual(await createFolder(parent), { path: parent, created: true });
  assert.deepEqual((await request(foldersRoute, { token: key })).folders, [parent, path]);
  assert.deepEqual(await list('work_folders'), []);
  assert.equal((await list('audit_log')).filter(row => row.collection_name === 'work_folders').length, 2);
  assert.equal((await list('works')).length, 3);

  const login = async identity => (await request('collections/teachers/auth-with-password', {
    body: { identity, password: 'Hermes-fixture-2026!' },
  })).token;
  const auth = await login('editor@example.test');
  const otherAuth = await login('other@example.test');
  const collectionRoute = 'collections/work_folders/records';
  assert.equal((await request(collectionRoute, { auth })).items.length, 2);
  assert.deepEqual((await request(collectionRoute, { auth: otherAuth })).items, []);
  const legacy = ['10 класс / Сечения'];
  const nested = ['Геометрия', 'Многогранники'];
  const move = (id, parts) => request(`collections/works/records/${id}`, {
    auth, method: 'PATCH', body: { folder: parts[0], folderPath: parts.length > 1 ? parts : null },
  });
  await move(change.id, legacy);
  await move(secondChange.id, nested);
  const available = (await request(foldersRoute, { token: key })).folders;
  assert.deepEqual(available.map(JSON.stringify).sort(),
    [parent, path, legacy, [nested[0]], nested].map(JSON.stringify).sort());

  const workspaceRoute = `${route}/workspace`;
  const readWorkspace = (query, status) => request(`${workspaceRoute}?${query}`, { token: key, status });
  const writeWorkspace = (action, plan, status) => request(workspaceRoute, { token: key, body: { action, ...plan }, status });
  const movePlan = { to: path, works: [{ id: change.id, before: legacy }, { id: secondChange.id, before: nested }] };
  await request(workspaceRoute, { body: { action: 'move-works', ...movePlan, save: true }, status: 401 });
  await writeWorkspace('move-works', { ...movePlan, save: true, works: [
    movePlan.works[0], { id: foreignWork, before: ['Чужая папка'] },
  ] }, 403);
  await writeWorkspace('move-works', { ...movePlan, save: false });
  const folderOf = async id => (await readWorkspace('mode=works&ids=' + id)).items[0].folder;
  assert.deepEqual(await folderOf(change.id), legacy);
  const wrong = { ...movePlan, save: true, works: [movePlan.works[0], { id: secondChange.id, before: [] }] };
  await writeWorkspace('move-works', wrong, 400);
  assert.deepEqual(await folderOf(change.id), legacy);
  await writeWorkspace('move-works', { ...movePlan, save: true });
  assert.deepEqual(await folderOf(change.id), path);
  assert.deepEqual(await folderOf(secondChange.id), path);
  await writeWorkspace('move-works', { ...movePlan, save: true });

  const newRoot = ['Подготовка 11'];
  const newPath = [...newRoot, path.at(-1)];
  await createFolder([...path, 'Пустая']);
  await writeWorkspace('move-folder', { from: parent, to: path, save: true }, 400);
  const renameFolderPlan = { from: parent, to: newRoot };
  assert.equal((await writeWorkspace('move-folder', { ...renameFolderPlan, save: false })).works.length, 2);
  assert.deepEqual(await folderOf(change.id), path);
  await writeWorkspace('move-folder', { ...renameFolderPlan, save: true });
  assert.deepEqual(await folderOf(secondChange.id), newPath);
  assert.deepEqual((await request(foldersRoute, { token: key })).folders, [newRoot, newPath, [...newPath, 'Пустая']]);

  const candidates = await request(`${route}?mode=works&title=${encodeURIComponent('ЧЕТЫРЕХУГОЛЬНИКИ')}&class=11&level=base`, { token: key });
  assert.equal(candidates.items.length, 2);
  assert.deepEqual(candidates.items[0].folder, newPath);

  const group = 'g11111111111111';
  const lesson = 'l11111111111111';
  assert.deepEqual((await readWorkspace('mode=groups')).items.map(row => row.id), [group]);
  assert.deepEqual((await readWorkspace('mode=lessons&day=2026-11-16&group=' + group)).items.map(row => row.id), [lesson]);
  assert.deepEqual((await readWorkspace('mode=lessons&day=2026-11-15')).items, []);
  await readWorkspace('mode=lessons&day=2026-02-30', 400);
  await readWorkspace('mode=lessons&id=l22222222222222', 403);
  const original = (await readWorkspace('mode=lessons&id=' + lesson)).items;
  const edit = { id: lesson, expected_updated: original.updated, works: [
    { id: change.id, mode: 'show' }, { id: secondChange.id, mode: 'private' },
  ] };
  await writeWorkspace('lesson', { ...edit, expected_updated: 'stale', save: true }, 400);
  await writeWorkspace('lesson', { ...edit, works: [...edit.works, { id: foreignWork, mode: 'private' }], save: true }, 403);
  const prepared = await writeWorkspace('lesson', { ...edit, save: false });
  assert.equal(prepared.lesson.materials[1].deliver, 'show');
  assert.deepEqual((await readWorkspace('mode=lessons&id=' + lesson)).items, original);
  const updated = await writeWorkspace('lesson', { ...edit, save: true });
  assert.deepEqual((await readWorkspace('mode=lessons&id=' + lesson)).items, updated.lesson);
  const { projectItems } = await import('../pb_hooks/lessons_feed_lib.js').then(module => module.default);
  assert.deepEqual(projectItems(updated.lesson.materials, false).map(({ kind, work_id }) => [kind, work_id]),
    [['show', change.id]]);
  assert.deepEqual(updated.lesson.materials[0], original.materials[0]);
  assert.deepEqual(updated.works.map(({ show_open }) => show_open), [true, false]);

  const create = { changes: { title: 'Планиметрия', date_plan: '2026-11-17T13:20:00+03:00', group } };
  await writeWorkspace('lesson', { ...create, save: false });
  const added = await writeWorkspace('lesson', { ...create, save: true });
  assert.equal(added.created, true);
  assert.equal(added.lesson.date_plan, '2026-11-17 10:20:00.000Z');
  const retried = await writeWorkspace('lesson', { ...create, save: true });
  assert.equal(retried.created, false);
  assert.equal(retried.lesson.id, added.lesson.id);
  await writeWorkspace('lesson', { ...create, save: true, changes: { ...create.changes, group: 'g22222222222222' } }, 403);

  const manageFolders = (body, status, teacherAuth = auth) => request('lemma/work-folders', { auth: teacherAuth, body, status });
  const createEmpty = { action: 'create', path: ['Новый каталог'] };
  await manageFolders(createEmpty, 401, '');
  await manageFolders(createEmpty, 403, await login('viewer@example.test'));
  await manageFolders(createEmpty, 403, await login('restricted@example.test'));
  await manageFolders({ action: 'delete', from: newRoot }, 400, otherAuth);
  await manageFolders({ action: 'create', path: ['Отсутствующая папка', 'Подпапка'] }, 400);
  assert.deepEqual((await manageFolders(createEmpty)).path, createEmpty.path);
  const emptyChild = [...createEmpty.path, 'Пустая'];
  assert.deepEqual((await manageFolders({ action: 'create', path: emptyChild })).path, emptyChild);
  assert.equal((await manageFolders(createEmpty)).created, false);

  // Папки работают и для архивных записей, скрытых в основном списке.
  await request(`collections/works/records/${secondChange.id}`, { auth, method: 'PATCH', body: { archived: true } });
  const folderTarget = [...createEmpty.path, 'Геометрия'];
  await manageFolders({ action: 'move', from: newRoot, path: emptyChild }, 400);
  await manageFolders({ action: 'move', from: newRoot, path: folderTarget });
  assert.deepEqual(await folderOf(secondChange.id), [...folderTarget, newPath.at(-1)]);
  assert.deepEqual((await manageFolders({ action: 'delete', from: folderTarget })).to, createEmpty.path);
  assert.deepEqual(await folderOf(change.id), createEmpty.path);
  assert.deepEqual(await folderOf(secondChange.id), createEmpty.path);
  await manageFolders({ action: 'delete', from: createEmpty.path });
  assert.deepEqual(await folderOf(change.id), []);
  assert.deepEqual(await folderOf(secondChange.id), []);
  const retainedWorks = await list('works');
  assert.equal(retainedWorks.length, 3);
  assert.equal(retainedWorks.find(row => row.id === secondChange.id).archived, true);
  assert.deepEqual((await request(collectionRoute, { auth })).items, []);
  assert.equal((await list('works')).find(row => row.id === foreignWork).folder, 'Чужая папка');
  console.log('Hermes training integration passed');
} catch (error) {
  console.error(logs);
  throw error;
} finally {
  if (server && server.exitCode === null) {
    server.kill();
    await once(server, 'exit');
  }
  await rm(dir, { recursive: true, force: true });
}
