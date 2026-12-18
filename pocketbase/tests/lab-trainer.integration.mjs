// Тренажёры лаборатории (каркас 3.9.576): проверка хуков на настоящем
// PocketBase — перенос данных «Метода интервалов» миграцией, старые адреса
// /api/lab-interval/* и новые /api/lab-trainer/* для нескольких тренажёров.
// Только синтетическая БД во временном каталоге. Никаких обращений к VPS.
// POCKETBASE_BIN=/path/to/pocketbase node pocketbase/tests/lab-trainer.integration.mjs
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, copyFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import net from 'node:net';

const binary = process.env.POCKETBASE_BIN;
if (!binary) throw new Error('Укажи POCKETBASE_BIN. Скрипт создаёт только временную синтетическую БД.');
const root = fileURLToPath(new URL('..', import.meta.url));
const dir = await mkdtemp(join(tmpdir(), 'lemma-trainer-check-'));
const migrations = join(dir, 'migrations'), hooks = join(dir, 'hooks');
await mkdir(migrations); await mkdir(hooks);
for (const name of ['1796500000_lab_interval_trainer.js', '1796600000_lab_trainers.js']) await copyFile(join(root, 'pb_migrations', name), join(migrations, name));
for (const name of ['lab_interval.pb.js', 'lab_trainer.pb.js', 'lab_trainer_lib.js']) await copyFile(join(root, 'pb_hooks', name), join(hooks, name));
// Данные пилота 3.9.573 до переноса: класс 9А включён у учителя 2, прогресс ученика 2.
await writeFile(join(migrations, '1796550000_old_data.js'), `
migrate(app => {
  const c = new Record(app.findCollectionByNameOrId('lab_interval_classes'));
  c.set('group', 'g22222222222222'); c.set('owner', 't22222222222222'); c.set('enabled', true); app.save(c);
  const p = new Record(app.findCollectionByNameOrId('lab_interval_progress'));
  p.set('student', 's22222222222222');
  p.set('state', { v: 1, best: { 1: { stars: 2, score: 500, passes: 1 } }, run: {}, steps: {}, tasks: 5, clean: 3, failed: 0, log: [] });
  app.save(p);
});
`);
await writeFile(join(migrations, '1700000000_fixture.js'), `
migrate(app => {
  const dates = () => [{ name: 'created', type: 'autodate', onCreate: true }, { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true }];
  const rel = (name, col, max = 1) => ({ name, type: 'relation', collectionId: app.findCollectionByNameOrId(col).id, maxSelect: max });
  const col = (name, type, fields) => { const c = new Collection({ name, type, fields: fields.concat(dates()) }); app.save(c); return c; };
  col('teachers', 'auth', [{ name: 'role', type: 'text' }, { name: 'name', type: 'text' }, { name: 'allowed_sections', type: 'json' }]);
  const groups = col('teaching_groups', 'base', [{ name: 'name', type: 'text' }, { name: 'kind', type: 'text' }, { name: 'year', type: 'text' }, rel('owner', 'teachers'), rel('co_teachers', 'teachers', 50)]);
  groups.fields.add(new RelationField({ name: 'prev_group', collectionId: groups.id, maxSelect: 1 }));
  app.save(groups);
  col('students', 'auth', [{ name: 'name', type: 'text' }, rel('teaching_group', 'teaching_groups')]);
  col('group_memberships', 'base', [rel('student', 'students'), rel('group', 'teaching_groups'), { name: 'status', type: 'text' }]);
  col('audit_log', 'base', ['teacher_id','teacher_name','action','collection_name','record_id','record_summary'].map(name => ({ name, type: 'text' })));
  function seed(name, id, values, password) { const r = new Record(app.findCollectionByNameOrId(name)); r.set('id', id); Object.keys(values).forEach(k => r.set(k, values[k])); if (password) r.setPassword(password); app.save(r); }
  const pw = 'Experiment-Test-2026';
  [['t11111111111111','editor',['lab']],['t22222222222222','editor',['lab']],['t33333333333333','viewer',['lab']],['t44444444444444','editor',[]],['t55555555555555','editor',['lab']]].forEach((t,i) => seed('teachers',t[0],{email:'teacher'+(i+1)+'@lab.invalid',name:'Учитель '+i,role:t[1],allowed_sections:t[2]},pw));
  seed('teaching_groups','g11111111111111',{name:'9А',year:'2025/2026',owner:'t11111111111111',co_teachers:['t55555555555555']});
  seed('teaching_groups','g22222222222222',{name:'Другая группа',owner:'t22222222222222'});
  seed('teaching_groups','g33333333333333',{name:'10А',year:'2026/2027',owner:'t11111111111111',prev_group:'g11111111111111'});
  seed('teaching_groups','g44444444444444',{name:'Курс',kind:'course',owner:'t11111111111111'});
  seed('students','s11111111111111',{email:'student1@lab.invalid',name:'Ученик 1',teaching_group:'g11111111111111'},pw);
  seed('students','s22222222222222',{email:'student2@lab.invalid',name:'Ученик 2',teaching_group:'g22222222222222'},pw);
  seed('students','s33333333333333',{email:'student3@lab.invalid',name:'Ученик 3',teaching_group:'g33333333333333'},pw);
  seed('students','s44444444444444',{email:'student4@lab.invalid',name:'Ушедший',teaching_group:''},pw);
  seed('group_memberships','m11111111111111',{student:'s33333333333333',group:'g33333333333333',status:'active'});
  seed('group_memberships','m22222222222222',{student:'s44444444444444',group:'g11111111111111',status:'left'});
});
`);
const probe = net.createServer(); probe.listen(0, '127.0.0.1'); await once(probe, 'listening');
const port = probe.address().port; await new Promise(r => probe.close(r));
const base = `http://127.0.0.1:${port}`;
let logs = '', server, checks = 0;
const eq = (actual, expected, message) => { assert.deepEqual(actual, expected, message); checks++; };
async function request(path, token, method = 'GET', body, expected = 200) {
  const response = await fetch(base + path, { method, headers: { ...(token ? { Authorization: token } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const data = await response.json();
  eq(response.status, expected, `${method} ${path}: ${JSON.stringify(data)}`);
  return data;
}
const api = '/api/lab-interval';
const task = (taskNo, errors = {}, level = 3) => ({ level, taskNo, tex: '(x+1)(x-2) > 0', errors, shown: [], steps: ['order', 'fill', 'signs', 'roofs', 'answer'] });
try {
  server = spawn(resolve(binary), ['serve', '--http', `127.0.0.1:${port}`, '--dir', join(dir, 'data'), '--migrationsDir', migrations, '--hooksDir', hooks], { stdio: ['ignore', 'pipe', 'pipe'] });
  server.stdout.on('data', b => { logs += b; }); server.stderr.on('data', b => { logs += b; });
  let ready = false;
  for (let i = 0; i < 100; i++) {
    if (server.exitCode !== null) throw new Error(logs);
    try { if ((await fetch(base + '/api/health')).ok) { ready = true; break; } } catch { /* сервер ещё стартует */ }
    await new Promise(r => setTimeout(r, 100));
  }
  assert(ready, logs);
  const login = async (col, who) => (await request(`/api/collections/${col}/auth-with-password`, null, 'POST', { identity: `${who}@lab.invalid`, password: 'Experiment-Test-2026' })).token;
  const t1 = await login('teachers', 'teacher1'), t2 = await login('teachers', 'teacher2');
  const viewer = await login('teachers', 'teacher3'), limited = await login('teachers', 'teacher4'), co = await login('teachers', 'teacher5');
  const s1 = await login('students', 'student1'), s2 = await login('students', 'student2'), s3 = await login('students', 'student3');

  // Права учителя
  await request(api + '/teacher', null, 'GET', undefined, 401);
  await request(api + '/teacher', limited, 'GET', undefined, 403);
  await request(api + '/teacher', s1, 'GET', undefined, 401);
  await request(api + '/teacher/class', viewer, 'POST', { group: 'g11111111111111', enabled: true }, 403);
  await request(api + '/teacher/class', t2, 'POST', { group: 'g11111111111111', enabled: true }, 403);
  await request(api + '/teacher/class', t1, 'POST', { group: 'g44444444444444', enabled: true }, 400);
  await request(api + '/teacher/class', t1, 'POST', { group: 'nope', enabled: true }, 404);

  // До включения ученик тренажёра не видит и записать ничего не может
  eq(await request(api + '/my', s1), { enabled: false, progress: null });
  await request(api + '/my/task', s1, 'POST', task(0), 403);
  await request(api + '/my', null, 'GET', undefined, 401);
  await request(api + '/my', t1, 'GET', undefined, 401);

  await request(api + '/teacher/class', t1, 'POST', { group: 'g11111111111111', enabled: true });
  await request(api + '/teacher/class', t1, 'POST', { group: 'g11111111111111', enabled: true }); // повтор — без дубля
  eq((await request(api + '/teacher', t1)).classes.map(c => c.group), ['g11111111111111']);
  eq((await request(api + '/teacher', co)).classes.map(c => c.group), ['g11111111111111']);
  eq((await request(api + '/teacher', t2)).classes.map(c => [c.group, c.trainer]), [['g22222222222222', 'interval']]);

  eq((await request(api + '/my', s1)).enabled, true);
  // Перенесённый пилот: класс включён, прогресс на месте
  eq((await request(api + '/my', s2)).progress.best['1'].score, 500);
  // Новый год: класс 10А — наследник 9А по prev_group
  eq((await request(api + '/my', s3)).enabled, true);

  // Прогресс: пять заданий закрывают уровень
  let out = await request(api + '/my/task', s1, 'POST', task(0));
  eq(out.outcome.points, 100);
  await request(api + '/my/task', s1, 'POST', task(0), 409).then(r => eq(r.progress.run['3'].taskNo, 1));
  await request(api + '/my/task', s1, 'POST', { ...task(1), level: 11 }, 400);
  await request(api + '/my/task', s1, 'POST', { ...task(1), errors: { hack: 1 } }, 400);
  await request(api + '/my/task', s1, 'POST', { ...task(1), errors: { signs: -2 } }, 400);
  await request(api + '/my/task', s1, 'POST', { ...task(1), tex: '' }, 400);
  out = await request(api + '/my/task', s1, 'POST', task(1, { signs: 1 }));
  eq(out.outcome.points, 70);
  for (const n of [2, 3]) await request(api + '/my/task', s1, 'POST', task(n));
  out = await request(api + '/my/task', s1, 'POST', task(4));
  eq(out.outcome.levelDone.stars, 3);
  eq(out.progress.best['3'].score, 100 + 70 + 100 + 110 + 120);
  eq(out.progress.run['3'], undefined);
  eq(out.progress.steps.signs, { tasks: 5, errors: 1, shown: 0 });

  // Начатый уровень можно начать заново
  await request(api + '/my/task', s1, 'POST', task(0, {}, 4));
  out = await request(api + '/my/restart', s1, 'POST', { level: 4 });
  eq(out.progress.run['4'], undefined);
  eq(out.progress.best['3'].stars, 3);
  eq((await request(api + '/my', s1)).progress.tasks, 6);

  // Учитель видит прогресс своего класса, чужой — нет
  const prog = await request(api + '/teacher/progress/g11111111111111', t1);
  eq(prog.students.map(s => s.id), ['s11111111111111']);
  eq(prog.students[0].progress.tasks, 6);
  eq((await request(api + '/teacher/progress/g11111111111111', co)).students.length, 1);
  await request(api + '/teacher/progress/g11111111111111', t2, 'GET', undefined, 404);
  await request(api + '/teacher/progress/g11111111111111', s1, 'GET', undefined, 401);

  // Записи закрыты для Records API
  await request('/api/collections/lab_trainer_progress/records', s1, 'GET', undefined, 403);
  await request('/api/collections/lab_trainer_classes/records', t1, 'GET', undefined, 403);

  // Выключение закрывает тренажёр, прогресс остаётся
  await request(api + '/teacher/class', t1, 'POST', { group: 'g11111111111111', enabled: false });
  eq(await request(api + '/my', s1), { enabled: false, progress: null });
  eq((await request(api + '/my', s3)).enabled, false);
  eq((await request(api + '/teacher/progress/g11111111111111', t1)).students[0].progress.tasks, 6);

  // ─── Новые адреса: несколько тренажёров ───────────────────────────────────
  const tr = '/api/lab-trainer';
  const ext = (taskNo, errors = {}) => ({ level: 2, taskNo, tex: 'y = x^3 - 3x', errors, shown: [], steps: ['zeros', 'signs', 'extrema'] });
  await request(tr + '/teacher/class', t1, 'POST', { group: 'g11111111111111', trainer: 'nope', enabled: true }, 404);
  await request(tr + '/teacher/class', t1, 'POST', { group: 'g11111111111111', enabled: true }, 404);
  await request(tr + '/teacher/class', t1, 'POST', { group: 'g11111111111111', trainer: 'extremum', enabled: true });
  eq((await request(tr + '/teacher', t1)).classes.map(c => [c.group, c.trainer]), [['g11111111111111', 'extremum']]);
  // Старый адрес видит только «Метод интервалов»
  eq((await request(api + '/teacher', t1)).classes, []);
  let my = await request(tr + '/my', s1);
  eq(Object.keys(my.trainers).sort(), ['base18', 'extremum', 'interval', 'roots']);
  eq(my.trainers.base18, { enabled: false, progress: null });
  eq(my.trainers.interval, { enabled: false, progress: null });
  eq(my.trainers.extremum.enabled, true);
  eq(my.trainers.extremum.progress.tasks, 0);
  eq((await request(tr + '/my', s3)).trainers.extremum.enabled, true);
  await request(tr + '/my/interval/task', s1, 'POST', task(0), 403);
  await request(tr + '/my/nope', s1, 'GET', undefined, 404);
  // Шаги чужого тренажёра не принимаются
  await request(tr + '/my/extremum/task', s1, 'POST', { ...ext(0), errors: { roofs: 1 } }, 400);
  await request(tr + '/my/extremum/task', s1, 'POST', { ...ext(0), level: 10 }, 400);
  out = await request(tr + '/my/extremum/task', s1, 'POST', ext(0, { signs: 2 }));
  eq(out.outcome.points, 40);
  eq(out.progress.steps.signs, { tasks: 1, errors: 2, shown: 0 });
  eq((await request(tr + '/my/extremum', s1)).progress.run['2'].taskNo, 1);
  out = await request(tr + '/my/extremum/restart', s1, 'POST', { level: 2 });
  eq(out.progress.run['2'], undefined);
  await request(tr + '/my/extremum/restart', s1, 'POST', { level: 10 }, 400);
  // Прогресс тренажёров раздельный
  await request(tr + '/teacher/class', t1, 'POST', { group: 'g11111111111111', trainer: 'interval', enabled: true });
  my = await request(tr + '/my', s1);
  eq([my.trainers.interval.progress.tasks, my.trainers.extremum.progress.tasks], [6, 1]);
  eq((await request(tr + '/teacher/progress/extremum/g11111111111111', t1)).students.map(s => s.progress.tasks), [1]);
  eq((await request(tr + '/teacher/progress/interval/g11111111111111', co)).students.map(s => s.progress.tasks), [6]);
  await request(tr + '/teacher/progress/extremum/g11111111111111', t2, 'GET', undefined, 404);
  await request(tr + '/teacher/progress/nope/g11111111111111', t1, 'GET', undefined, 404);
  console.log(`lab-trainer: ${checks} проверок прошли`);
} catch (e) {
  console.error(logs.slice(-4000));
  throw e;
} finally {
  server?.kill();
  await rm(dir, { recursive: true, force: true });
}
