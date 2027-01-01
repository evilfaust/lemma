// Только синтетическая БД, никакого соединения с VPS.
// POCKETBASE_BIN=/opt/homebrew/bin/pocketbase node pocketbase/tests/daily-tests.integration.mjs
import assert from 'node:assert/strict';
import { workResultsCases } from './work-results-cases.mjs';
import { dailyDeleteCases } from './daily-delete-cases.mjs';
import { dailyResultsCases } from './daily-results-cases.mjs';
import { dailyRemediationCases } from './daily-remediation-cases.mjs';
import { dailyWorkCases } from './daily-work-cases.mjs';
import { dailyPackCases } from './daily-pack-cases.mjs';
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
const dir = await mkdtemp(join(tmpdir(), 'lemma-daily-tests-'));
const migrations = join(dir, 'migrations'), hooks = join(dir, 'hooks');
await mkdir(migrations);
await mkdir(hooks);
await copyFile(join(root, 'pb_migrations/1790900000_daily_tests.js'), join(migrations, '1790900000_daily_tests.js'));
await copyFile(join(root, 'pb_migrations/1791000000_daily_test_journal.js'), join(migrations, '1791000000_daily_test_journal.js'));
await copyFile(join(root, 'pb_migrations/1791100000_daily_test_recipients.js'), join(migrations, '1791100000_daily_test_recipients.js'));
await copyFile(join(root, 'pb_migrations/1791200000_daily_tests_extended.js'), join(migrations, '1791200000_daily_tests_extended.js'));
await copyFile(join(root, 'pb_migrations/1791300000_daily_test_svg_assets.js'), join(migrations, '1791300000_daily_test_svg_assets.js'));
await copyFile(join(root, 'pb_migrations/1791400000_daily_test_attempt_history.js'), join(migrations, '1791400000_daily_test_attempt_history.js'));
await copyFile(join(root, 'pb_migrations/1791500000_daily_test_library.js'), join(migrations, '1791500000_daily_test_library.js'));
await copyFile(join(root, 'pb_migrations/1791600000_daily_result_tool_settings.js'), join(migrations, '1791600000_daily_result_tool_settings.js'));
await copyFile(join(root, 'pb_migrations/1796000000_daily_test_remediation.js'), join(migrations, '1796000000_daily_test_remediation.js'));
await copyFile(join(root, 'pb_migrations/1796800000_daily_test_pack.js'), join(migrations, '1796800000_daily_test_pack.js'));
for (const name of ['daily_tests_pack_lib.js', 'daily_tests_overview_lib.js', 'daily_tests_delete_lib.js', 'work_results.pb.js', 'work_results_lib.js', 'daily_test_tools_lib.js', 'daily_test_backfill_lib.js', 'daily_test_results_lib.js', 'daily_test_credits.pb.js', 'daily_test_credit_lib.js', 'daily_test_library_lib.js', 'daily_test_history_lib.js', 'daily_tests_merge_lib.js', 'daily_tests_extended_lib.js', 'daily_tests_media.pb.js', 'daily_tests_media_lib.js', 'daily_tests.pb.js', 'daily_tests_lib.js', 'daily_tests_table_lib.js', 'daily_test_answer_lib.js', 'work_answer_check_lib.js', 'daily_tests_generation_lib.js', 'daily_tests_replace_lib.js', 'daily_tests_analytics_lib.js', 'daily_tests_editor_lib.js', 'daily_tests_journal.pb.js', 'daily_tests_journal_lib.js', 'daily_test_remediation_lib.js', 'daily_test_work_lib.js', 'merge_students.pb.js', 'story_merge_lib.js', 'students_admin.pb.js']) {
  await copyFile(join(root, 'pb_hooks', name), join(hooks, name));
}
const password = 'Synthetic-Edt-2026';
await writeFile(join(migrations, '1700000000_fixture.js'), `
migrate(app => {
  const text = name => ({ name, type: 'text' });
  const bool = name => ({ name, type: 'bool' });
  const number = name => ({ name, type: 'number' });
  const relation = (name, collection, maxSelect = 1) => ({ name, type: 'relation', collectionId: app.findCollectionByNameOrId(collection).id, maxSelect });
  const collection = (name, fields = [], type = 'base') => app.save(new Collection({ name, type, fields }));
  const seed = (name, id, fields = {}, password) => {
    const row = new Record(app.findCollectionByNameOrId(name));
    row.load({ ...fields, id });
    if (password) row.setPassword(password);
    app.save(row);
  };
  collection('teachers', [text('name'), text('role'), { name: 'allowed_sections', type: 'json' }], 'auth');
  collection('teaching_groups', [text('name'), text('kind'), text('year'), text('prev_group'), relation('owner', 'teachers'), relation('co_teachers', 'teachers', 20), bool('archived'), number('sort_order'), number('grade'), text('color'), { name: 'created', type: 'autodate', onCreate: true }]);
  collection('students', [text('name'), text('status'), bool('external'), relation('teaching_group', 'teaching_groups')], 'auth');
  collection('group_memberships', [relation('student', 'students'), relation('group', 'teaching_groups'), text('status'), text('year')]);
  collection('topics', [text('exam_type'), number('ege_number')]);
  collection('subtopics', [text('name'), relation('topic', 'topics')]);
  collection('tasks', [text('statement_md'), text('solution_md'), text('criteria_md'), text('answer'), text('difficulty'), { name: 'image', type: 'file', maxSelect: 1, maxSize: 10485760 }, text('image_url'), bool('has_image'), relation('topic', 'topics'), { name: 'subtopic', type: 'json' }, text('source')]);
  collection('works', [text('title'), text('exam_level'), relation('owner', 'teachers'), text('folder'), text('source'), { name: 'import_meta', type: 'json' }]);
  collection('mc_tests', [text('title'), relation('owner', 'teachers'), { name: 'variants', type: 'json' }, text('answer_mode')]);
  collection('trig_mc_tests', [text('title'), relation('owner', 'teachers'), { name: 'variants', type: 'json' }]);
  collection('work_sessions', [relation('work', 'works'), relation('mc_test', 'mc_tests'), relation('trig_mc_test', 'trig_mc_tests'), relation('groups', 'teaching_groups', 50), bool('results_hidden'), text('student_title')]);
  collection('attempts', [relation('student', 'students'), relation('session', 'work_sessions'), text('status'), number('score'), number('total'), text('submitted_at'), text('mc_variant'), { name: 'drill_answers', type: 'json' }, text('source'), text('blank_photo')]);
  collection('attempt_answers', [relation('attempt', 'attempts'), text('answer')]);
  collection('variants', [relation('work', 'works'), relation('tasks', 'tasks', 30), number('number'), { name: 'order', type: 'json' }]);
  collection('audit_log', ['teacher_id', 'teacher_name', 'action', 'collection_name', 'record_id', 'record_summary'].map(text));
  const journal = new Collection({ name: 'journal_columns', type: 'base', fields: [text('title'), text('source'), relation('owner', 'teachers'),
    relation('group', 'teaching_groups'), relation('work', 'works'), text('session'), { name: 'ref', type: 'json' }],
    createRule: '@request.auth.collectionName = "teachers" && @request.auth.role != "viewer"',
    updateRule: '@request.auth.collectionName = "teachers" && @request.auth.role != "viewer"',
    listRule: '@request.auth.collectionName = "teachers"', viewRule: '@request.auth.collectionName = "teachers"' });
  app.save(journal);
  collection('journal_marks', [relation('col', 'journal_columns'), relation('student', 'students'), text('value')]);
  for (const [n, role, allowed] of [[1,'editor',true],[2,'editor',true],[3,'viewer',true],[4,'editor',true],[5,'editor',false],[6,'superadmin',true]]) {
    seed('teachers', 't' + String(n).repeat(14), { name: 'Учитель ' + n, role, allowed_sections: allowed ? ['workspace','works','trig'] : [], email: 'teacher' + n + '@example.test' }, '${password}');
  }
  seed('teaching_groups', 'g11111111111111', { name: '11 А', kind: 'school', prev_group: 'g33333333333333', owner: 't11111111111111', co_teachers: ['t22222222222222','t33333333333333','t55555555555555'] });
  seed('teaching_groups', 'g22222222222222', { name: 'Чужой класс', owner: 't44444444444444' });
  seed('teaching_groups', 'g33333333333333', { name: '10 А прошлого года', year: '2025/2026', owner: 't11111111111111' });
  seed('teaching_groups', 'g44444444444444', { name: '10 Б', kind: 'school', owner: 't11111111111111' });
  for (const n of [6, 7]) seed('students', 'p' + String(n).repeat(14), { email: 'student' + n + '@example.test', name: 'Ученик ' + n, status: 'active', teaching_group: 'g44444444444444' }, '${password}');
  for (let n = 1; n <= 5; n++) seed('students', 'p' + String(n).repeat(14), {
    email: 'student' + n + '@example.test', name: 'Ученик ' + n, status: 'active',
    teaching_group: n <= 2 ? 'g11111111111111' : 'g22222222222222', external: n === 4,
  }, '${password}');
  seed('group_memberships', 'm11111111111111', { group: 'g11111111111111', student: 'p11111111111111', status: 'active' });
  seed('group_memberships', 'm44444444444444', { group: 'g11111111111111', student: 'p44444444444444', status: 'active' });
  seed('group_memberships', 'm33333333333333', { group: 'g33333333333333', student: 'p11111111111111', status: 'transferred', year: '2025/2026' });
  seed('works', 'w11111111111111', { title: 'Полная база', exam_level: 'base', owner: 't11111111111111' });
  seed('works', 'w22222222222222', { title: 'Пустая работа', owner: 't11111111111111' });
  seed('work_sessions', 's50600000000001', { work: 'w11111111111111' });
  seed('attempts', 'o50600000000001', { session: 's50600000000001', student: 'p11111111111111', status: 'submitted', score: 7, total: 21, submitted_at: '2026-11-20T09:00:00Z' });
  for (let n=1;n<=5;n++) {
    const kind=n===3?'trig_mc_tests':'mc_tests', id='c5070000000000'+n;
    seed(kind,id,{title:'Источник '+n,owner:n===4?'t44444444444444':n===5?'t33333333333333':'t11111111111111',answer_mode:n===2?'input':'choice',variants:[{number:1,tasks:[n===2?{key:'drill1',question:'1+0',answer:'1',options:[]}:{id:'a00000000000001',options:[{text:'0',is_correct:false},{text:'1',is_correct:true}]}]}]});
    seed('work_sessions','s5070000000000'+n,{[n===3?'trig_mc_test':'mc_test']:id,groups:['g11111111111111'],results_hidden:true});
    seed('attempts','o5070000000000'+n,{session:'s5070000000000'+n,student:'p11111111111111',status:'submitted',score:1,total:1,mc_variant:'1',drill_answers:n===2?[{key:'drill1',given:'1',correct:true}]:null});
  }
  const ids = [];
  for (let n = 1; n <= 21; n++) {
    const suffix = String(n).padStart(14, '0');
    seed('topics', 'b' + suffix, { exam_type: 'ege_base', ege_number: n });
    seed('tasks', 'a' + suffix, { topic: 'b' + suffix, statement_md: 'Условие ' + n, answer: n === 7 ? '0123' : String(n), subtopic: [] });
    seed('tasks', 'g' + suffix, { topic: 'b' + suffix, statement_md: n === 1 ? '  Изменённое   условие  ' : '  Условие   ' + n + '  ', answer: String(n), subtopic: [] });
    for (let k = 1; k <= 7; k++) seed('tasks', 'f' + String(n * 100 + k).padStart(14, '0'), {
      topic: 'b' + suffix, statement_md: 'Свежая задача №' + n + ', сюжет ' + k, answer: n === 7 ? '0123' : String(n), subtopic: [],
    });
    ids.push('a' + suffix);
  }
  seed('variants', 'v11111111111111', { work: 'w11111111111111', number: 1, tasks: ids, order: ids.map((id, i) => ({ taskId: id, position: 20-i })) });
  seed('variants', 'v22222222222222', { work: 'w11111111111111', number: 2, tasks: ids });
  seed('subtopics', 'u11111111111111', { name: 'Числа и величины', topic: 'b00000000000001' });
  seed('subtopics', 'u22222222222222', { name: 'Ещё не изучали', topic: 'b00000000000001' });
  seed('works', 'w44444444444444', { title: 'Профиль 2027', owner: 't11111111111111', exam_level: 'profile' });
  const profile = [];
  for (let n = 1; n <= 20; n++) {
    const suffix = String(n).padStart(14, '0');
    seed('topics', 'q' + suffix, { exam_type: 'ege_profile', ege_number: n });
    seed('tasks', 'r' + suffix, { topic: 'q' + suffix, statement_md: 'Профиль №' + n, answer: String(n), solution_md: 'Закрытое решение ' + n, criteria_md: 'Критерии ' + n });
    profile.push('r' + suffix);
  }
  seed('variants', 'v44444444444444', { work: 'w44444444444444', number: 1, tasks: profile });
  seed('works', 'w33333333333333', { title: 'Прошлогодняя выдача', exam_level: 'base', owner: 't11111111111111' });
  seed('variants', 'v33333333333333', { work: 'w33333333333333', number: 1, tasks: Array.from({ length: 21 }, (_, i) => 'f' + String((i + 1) * 100 + 1).padStart(14, '0')) });
});
`);
// Изменение исходного банка и состава ПОСЛЕ публикации для проверки снимков.
await writeFile(join(hooks, 'fixture.pb.js'), `
routerAdd('POST','/api/fixture/completion-bench',e=>{const lib=require(\"${hooks}/daily_tests_lib.js\");for(let n=0;n<500;n++)lib.create(e.app,'attempts',{session:'s50700000000001',student:'p11111111111111',student_name:'Проверка скорости',status:'submitted',score:0,total:1,mc_variant:'1'});return e.json(200,{count:500});},$apis.requireAuth('teachers'));
routerAdd('POST','/api/fixture/completion-source',e=>{const b=e.requestInfo().body;if(b.answer){const r=new Record(e.app.findCollectionByNameOrId('attempt_answers'));r.load({attempt:b.id,answer:'Изменено'});e.app.save(r);}else if(b.assignment){const a=e.app.findRecordById('daily_test_assignments',b.assignment);a.set('score',a.getFloat('score')+1);e.app.save(a);}else{const a=e.app.findRecordById('attempts',b.id);a.set('drill_answers',[{key:'drill1',given:'2',correct:true,manual:true}]);e.app.save(a);}return e.json(200,{});},$apis.requireAuth('teachers'));
routerAdd('GET','/api/fixture/completion-counts',e=>{const lib=require(\"${hooks}/daily_tests_lib.js\");const out={};for(const n of ['attempts','attempt_answers','daily_test_attempts','daily_test_events','daily_test_assignments','tasks'])out[n]=lib.rows(e.app,n).length;return e.json(200,out);},$apis.requireAuth('teachers'));
// Даты уже выданного теста: сервер не публикует тест с прошедшим сроком.
routerAdd('POST', '/api/fixture/test-dates', e => { const b = e.requestInfo().body, t = e.app.findRecordById('daily_tests', b.id); t.set('opens_at', b.opens_at); t.set('deadline', b.deadline); e.app.save(t); return e.json(200, {}); });
routerAdd('POST', '/api/fixture/legacy-assignment', e => {
  const a = e.app.findRecordById('daily_test_assignments', e.requestInfo().body.id);
  a.set('current_attempt', ''); a.set('attempt_epoch', 0); if(e.requestInfo().body.assigned)a.set('state','assigned'); e.app.save(a);
  for (const f of e.app.findRecordsByFilter('daily_test_uploads', 'assignment = {:id}', '', 1000, 0, { id: a.id })) { f.set('attempt', ''); e.app.save(f); }
  for (const p of e.app.findRecordsByFilter('daily_test_attempts', 'assignment = {:id}', '', 1000, 0, { id: a.id })) e.app.delete(p);
  return e.json(200, {});
}, $apis.requireAuth('teachers'));
routerAdd('POST', '/api/fixture/ordinary-result', e => { const a = e.app.findRecordById('attempts', 'o50600000000001'); if (e.requestInfo().body.answer) { const ans = new Record(e.app.findCollectionByNameOrId('attempt_answers')); ans.load({ attempt: a.id, answer: 'Исправленный ответ' }); e.app.save(ans); } else if (e.requestInfo().body.remove) e.app.delete(a); else { a.set('score', e.requestInfo().body.score); e.app.save(a); } return e.json(200, {}); }, $apis.requireAuth('teachers'));
routerAdd('POST', '/api/fixture/change-source', e => {
  const task = e.app.findRecordById('tasks', 'a00000000000001');
  task.set('answer', '999'); task.set('statement_md', 'Изменённое условие'); e.app.save(task);
  const student = e.app.findRecordById('students', 'p33333333333333');
  student.set('teaching_group', 'g11111111111111'); e.app.save(student);
  return e.json(200, {});
}, $apis.requireAuth('teachers'));
routerAdd('POST', '/api/fixture/personal-bank', e => {
  for (let n = 1; n <= 2; n++) {
    const row = new Record(e.app.findCollectionByNameOrId('tasks'));
    row.load({ id: 'j' + String(n).repeat(14), topic: 'b' + String(n).padStart(14, '0'), statement_md: n === 1 ? 'Новый личный сюжет с монетами' : 'Новый личный сюжет с билетами', answer: '5' }); e.app.save(row);
  }
  return e.json(200, {});
}, $apis.requireAuth('teachers'));
routerAdd('POST', '/api/fixture/image', e => {
  const task = e.app.findRecordById('tasks', 'r00000000000014');
  task.set('image', $filesystem.fileFromBytes([137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82,0,0,0,1,0,0,0,1,8,4,0,0,0,181,28,12,2,0,0,0,11,73,68,65,84,120,218,99,252,255,31,0,3,3,2,0,239,164,137,139,0,0,0,0,73,69,78,68,174,66,96,130], 'drawing.png'));
  task.set('has_image', true); e.app.save(task);
  const url = '/api/files/' + task.collection().id + '/' + task.id + '/' + task.getString('image');
  task.set('statement_md', 'Профиль 14: ![Рисунок](' + url + ')');
  task.set('solution_md', 'Секрет ![Решение](' + url + ')'); e.app.save(task);
  return e.json(200, { url });
}, $apis.requireAuth('teachers'));
routerAdd('POST', '/api/fixture/remove-image', e => {
  const task = e.app.findRecordById('tasks', 'r00000000000014');
  task.set('image', ''); e.app.save(task); return e.json(200, {});
}, $apis.requireAuth('teachers'));
routerAdd('POST', '/api/fixture/base-image', e => {
  const format = e.requestInfo().body.format;
  const task = e.app.findRecordById('tasks', 'a00000000000003');
  const content = format === 'text' ? 'This is not an image' : '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10" fill="red"/></svg>';
  task.set('image', $filesystem.fileFromBytes(Array.from(content, c => c.charCodeAt(0)), format === 'svg' ? 'drawing.svg' : 'drawing.png'));
  task.set('has_image', true); e.app.save(task); return e.json(200, {});
}, $apis.requireAuth('teachers'));
routerAdd('POST', '/api/fixture/svg-policy', e => {
  const c = e.app.findCollectionByNameOrId('daily_test_assets');
  const f = c.fields.getByName('file');
  f.mimeTypes = f.mimeTypes.filter(x => x !== 'image/svg+xml');
  if (e.requestInfo().body.allow) f.mimeTypes = [...f.mimeTypes, 'image/svg+xml'];
  e.app.save(c);
  return e.json(200, { assets: e.app.findRecordsByFilter('daily_test_assets', '', '', 10000, 0).length,
    student_svg: e.app.findCollectionByNameOrId('daily_test_uploads').fields.getByName('file').mimeTypes.includes('image/svg+xml') });
}, $apis.requireAuth('teachers'));
onRecordDelete(e => {
  if (e.record.getString('title') === 'Синтетический сбой удаления') throw new BadRequestError('Проверка отката удаления');
  return e.next();
}, 'daily_tests');
routerAdd('POST', '/api/fixture/delete-state', e => {
  const lib = require("${hooks}/daily_tests_lib.js"), b = e.requestInfo().body;
  const ids = new Set(b.assignments || []), out = {};
  for (const name of ['daily_test_uploads', 'daily_test_events', 'daily_test_attempts']) out[name] = lib.rows(e.app, name).filter(r => ids.has(r.getString('assignment'))).length;
  out.assignments = lib.rows(e.app, 'daily_test_assignments').filter(r => ids.has(r.id)).length;
  out.reads = lib.rows(e.app, 'daily_test_reads').filter(r => ids.has(r.getString('event_key').split(':')[1])).length;
  out.assets = lib.rows(e.app, 'daily_test_assets', 'test = {:t}', { t: b.test }).length;
  out.columns = lib.rows(e.app, 'journal_columns', 'daily_test = {:t}', { t: b.test }).length;
  out.marks = lib.rows(e.app, 'journal_marks', 'col = {:c}', { c: b.col || '' }).length;
  out.audit = lib.rows(e.app, 'audit_log', 'record_id = {:t} && action = "delete"', { t: b.test }).length;
  out.works = lib.rows(e.app, 'works').length;
  return e.json(200, out);
}, $apis.requireAuth('teachers'));
routerAdd('POST', '/api/fixture/delete-mark', e => {
  const lib = require("${hooks}/daily_tests_lib.js"), b = e.requestInfo().body;
  lib.create(e.app, 'journal_marks', { col: b.col, student: 'p11111111111111', value: '5' });
  return e.json(200, {});
}, $apis.requireAuth('teachers'));
routerAdd('GET', '/api/fixture/task', e => {
  const t = e.app.findRecordById('tasks', e.requestInfo().query.id);
  return e.json(200, { id: t.id, statement_md: t.getString('statement_md'), answer: t.getString('answer'), source: t.getString('source') });
}, $apis.requireAuth('teachers'));
routerAdd('GET', '/api/fixture/saved-work', e => {
  const lib = require("${hooks}/daily_tests_lib.js"), id = e.requestInfo().query.id;
  const work = e.app.findRecordById('works', id);
  const variants = lib.rows(e.app, 'variants', 'work = {:w}', { w: id }, 'number').map(v => ({ number: v.getInt('number'), tasks: v.getStringSlice('tasks'), order: lib.json(v, 'order', []) }));
  const ids = [...new Set(variants.flatMap(v => v.tasks))];
  const tasks = ids.map(t => e.app.findRecordById('tasks', t)).map(t => ({ id: t.id, topic: t.getString('topic'), source: t.getString('source'), statement_md: t.getString('statement_md'), answer: t.getString('answer'), image: t.getString('image'), has_image: t.getBool('has_image') }));
  return e.json(200, { title: work.getString('title'), folder: work.getString('folder'), exam_level: work.getString('exam_level'), owner: work.getString('owner'), import_meta: lib.json(work, 'import_meta', {}), variants, tasks });
}, $apis.requireAuth('teachers'));
routerAdd('POST', '/api/fixture/leave-group', e => {
  const student = e.app.findRecordById('students', 'p33333333333333');
  student.set('teaching_group', 'g22222222222222'); e.app.save(student);
  return e.json(200, {});
}, $apis.requireAuth('teachers'));
`);

const probe = net.createServer().listen(0, '127.0.0.1');
await once(probe, 'listening');
const { port } = probe.address();
await new Promise(resolve => probe.close(resolve));
const base = `http://127.0.0.1:${port}`;
const server = spawn(binary, ['serve', '--http', `127.0.0.1:${port}`, '--dir', join(dir, 'data'),
  '--migrationsDir', migrations, '--hooksDir', hooks, '--dev'], { stdio: ['ignore', 'pipe', 'pipe'] });
let logs = '';
server.stdout.on('data', data => { logs += data; });
server.stderr.on('data', data => { logs += data; });
let checks = 0;
const request = async (path, token, body, expected = 200, method = body ? 'POST' : 'GET') => {
  const response = await fetch(base + path, { method,
    headers: { ...(token ? { Authorization: token } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body && JSON.stringify(body),
  });
  const result = response.status === 204 ? null : await response.json();
  assert.equal(response.status, expected, `${method} ${path}: ${JSON.stringify(result)}\n${logs.slice(-3000)}`);
  checks++;
  return result;
};
const managePath = '/api/lemma/daily-tests/manage', myPath = '/api/lemma/daily-tests/my', attemptPath = '/api/lemma/daily-tests/attempt';
const relative = ms => new Date(Date.now() + ms).toISOString();
try {
  let ready = false;
  for (let n = 0; n < 100 && !ready && server.exitCode === null; n++) {
    ready = await fetch(base + '/api/health').then(r => r.ok, () => false);
    if (!ready) await new Promise(resolve => setTimeout(resolve, 70));
  }
  assert(ready, logs.slice(-6000));
  const login = async (collection, n) => (await request(`/api/collections/${collection}/auth-with-password`, null,
    { identity: `${collection === 'teachers' ? 'teacher' : 'student'}${n}@example.test`, password })).token;
  const [owner, coTeacher, viewer, outsider, limited] = await Promise.all([1,2,3,4,5].map(n => login('teachers', n)));
  const [alice, bob, unassigned] = await Promise.all([1,2,3].map(n => login('students', n)));
  const seriesBody = { action: 'create_series', title: 'ЕДТ база', group: 'g11111111111111', exam_type: 'base' };
  for (const token of [viewer, outsider, limited]) await request(managePath, token, seriesBody, 403);
  await request(managePath, null, seriesBody, 401);
  const { series } = await request(managePath, owner, seriesBody);
  const prepare = { action: 'prepare', series: series.id, items: [{ id: 'd11111111111111', work: 'w11111111111111', title: 'ЕДТ №1', opens_at: relative(-3600000), deadline: relative(3600000) }] };
  await request(managePath, owner, { ...prepare, items: [...prepare.items, { ...prepare.items[0], id: 'd22222222222222', work: 'w22222222222222' }] }, 400);
  assert.equal((await request('/api/lemma/daily-tests?series=' + series.id, owner)).tests.length, 0, 'Пакет атомарен');
  const { tests } = await request(managePath, owner, prepare);
  assert.deepEqual((await request(managePath, owner, prepare)).tests, tests, 'Повтор подготовки идемпотентен');
  assert.equal((await request(myPath, alice)).items.length, 0, 'Черновики ученику не видны');
  assert.equal((await request(myPath + '?summary=1', alice)).has_tests, false);
  const preview = await request('/api/lemma/daily-tests/preview?test=' + tests[0].id, coTeacher);
  assert.equal(preview.snapshot.variants[0].tasks[0].number, 1, 'Номера ЕГЭ сохраняют порядок');
  await request('/api/lemma/daily-tests/preview?test=' + tests[0].id, alice, undefined, 403);
  await request('/api/lemma/daily-tests?series=' + series.id, outsider, undefined, 403);
  const publish = { action: 'publish', ids: [tests[0].id] };
  await request(managePath, coTeacher, publish);
  await request(managePath, owner, publish);
  const teacherView = await request('/api/lemma/daily-tests?series=' + series.id, viewer);
  assert.equal(teacherView.assignments.length, 2, 'Учитывается указатель без членства, внешние исключены');
  const [a] = (await request(myPath, alice)).items;
  const [b] = (await request(myPath, bob)).items;
  assert.equal((await request(myPath + '?summary=1', alice)).has_tests, true);
  assert.equal((await request(myPath + '?summary=1', unassigned)).has_tests, false);
  assert.notEqual(a.variant, b.variant, 'Варианты закреплены до старта');
  assert.equal((await request(myPath, unassigned)).items.length, 0);
  await request(myPath + '?assignment=' + a.id, bob, undefined, 404);
  await request('/api/collections/daily_test_assignments/records/' + a.id, alice, { score: 21, state: 'submitted' }, 403, 'PATCH');
  await request('/api/collections/daily_tests/records', alice, undefined, 403);
  await request('/api/fixture/change-source', owner, {});
  assert.equal((await request(myPath, unassigned)).items.length, 0, 'Новый ученик не получает старый долг');
  const first = (await request(attemptPath, alice, { action: 'start', id: a.id })).item;
  assert.equal(first.tasks[0].statement_md, 'Условие 1', 'Снимок не меняется вместе с банком');
  assert(!JSON.stringify(first).includes('source_task'));
  assert(first.tasks.every(task => !('answer' in task)));
  const saved = (await request(attemptPath, alice, { action: 'save', id: a.id, revision: first.revision, responses: { 1: '1' } })).item;
  assert.equal((await request(myPath + '?assignment=' + a.id, alice)).item.responses['1'], '1');
  await request(attemptPath, alice, { action: 'save', id: a.id, revision: first.revision, responses: { 1: '2' } }, 409);
  const responses = Object.fromEntries(Array.from({ length: 21 }, (_, i) => [String(i + 1), i + 1 === 7 ? '0123' : String(i + 1)]));
  responses[2] = '2xyz';
  const submit = { action: 'submit', id: a.id, revision: saved.revision, responses, score: 999 };
  const result = (await request(attemptPath, alice, submit)).item;
  assert.equal(result.score, 20, 'Баллы считает сервер, мусор после числа не засчитывается');
  assert.equal(result.grading_state, 'graded');
  const analyticsPath = '/api/lemma/daily-tests/analytics?series=' + series.id;
  const analytics = await request(analyticsPath, owner);
  assert.equal(analytics.summary.average_percent, 95.2);
  assert.equal(analytics.summary.graded, 1);
  assert.equal(analytics.summary.required, 2);
  assert.equal(analytics.questions.length, 21);
  assert.equal(analytics.questions.find(question => question.number === 2).wrong, 1);
  assert(!/"(?:answer|answer_raw|responses|statement_md|source_task)"/.test(JSON.stringify(analytics)), 'В аналитике нет условий и ответов');
  assert.equal((await request(analyticsPath + '&student=p22222222222222', owner)).summary.average_percent, null, 'Несданный тест не равен нулю');
  await request(analyticsPath, viewer);
  await request(analyticsPath, coTeacher);
  await request(analyticsPath, outsider, undefined, 403);
  await request(analyticsPath, limited, undefined, 403);
  await request(analyticsPath, alice, undefined, 403);
  await request(analyticsPath, null, undefined, 401);
  await request(analyticsPath + '&student=p33333333333333', owner, undefined, 404);
  await request(analyticsPath + '&from=2026-02-30', owner, undefined, 400);
  await request(analyticsPath + '&from=2026-11-20&to=2026-11-19', owner, undefined, 400);
  assert.equal((await request(attemptPath, alice, submit)).item.submitted_at, result.submitted_at);
  await request(attemptPath, alice, { action: 'save', id: a.id, revision: result.revision, responses: {} }, 400);
  const review = await request('/api/lemma/daily-tests/review?assignment=' + a.id, owner);
  assert.equal(review.assignment.score, 20);
  assert.equal(review.tasks[0].answer, '1');
  await request('/api/lemma/daily-tests/review?assignment=' + a.id, outsider, undefined, 403);
  await request(managePath, owner, { action: 'edit_draft', ...prepare.items[0], id: tests[0].id }, 400);
  const futureBody = { ...prepare, items: [{ ...prepare.items[0], id: 'd33333333333333', title: 'Будущий', opens_at: relative(3600000), deadline: relative(7200000) }] };
  const future = (await request(managePath, owner, futureBody)).tests[0];
  await request(managePath, owner, { action: 'edit_draft', ...futureBody.items[0], title: 'Обновлённый будущий тест', id: future.id });
  await request(managePath, owner, { action: 'publish', ids: [future.id] });
  const futureA = (await request(myPath, alice)).items.find(item => item.test === future.id);
  assert.equal(futureA.availability, 'scheduled');
  assert(!('tasks' in (await request(myPath + '?assignment=' + futureA.id, alice)).item));
  await request(attemptPath, alice, { action: 'start', id: futureA.id }, 403);
  // Черновик с прошедшим сроком не публикуется; проверкам нужен уже выданный —
  // публикуем с будущим сроком и сдвигаем даты.
  const publishPast = async test => {
    assert.match((await request(managePath, owner, { action: 'publish', ids: [test.id] }, 400)).message, /срок сдачи уже прошёл/);
    await request('/api/fixture/test-dates', owner, { id: test.id, opens_at: test.opens_at, deadline: relative(3600000) });
    await request(managePath, owner, { action: 'publish', ids: [test.id] });
    await request('/api/fixture/test-dates', owner, { id: test.id, opens_at: test.opens_at, deadline: test.deadline });
  };
  const late = (await request(managePath, owner, { ...prepare, items: [{ ...prepare.items[0], id: 'd44444444444444', title: 'Поздний', opens_at: relative(-7200000), deadline: relative(-3600000) }] })).tests[0];
  await publishPast(late);
  const lateA = (await request(myPath, bob)).items.find(item => item.test === late.id);
  assert.equal(lateA.availability, 'open', 'Мягкий срок не закрывает сдачу');
  await request(attemptPath, bob, { action: 'start', id: lateA.id });
  await request(managePath, owner, { action: 'intake', id: late.id, closed: true });
  await request(attemptPath, bob, { action: 'start', id: lateA.id }, 403);
  await request(managePath, owner, { action: 'participant', id: b.id, exempt: true, reason: 'Болезнь' });
  await request(attemptPath, bob, { action: 'start', id: b.id }, 403);
  await request(managePath, owner, { action: 'participant', id: b.id, exempt: false, deadline: relative(7200000), reason: 'Срок продлён' });
  assert.equal((await request(myPath + '?assignment=' + b.id, bob)).item.availability, 'open');
  await request(managePath, owner, { action: 'cancel', id: tests[0].id });
  assert.equal((await request(myPath + '?assignment=' + a.id, alice)).item.score, 20, 'Отмена сохраняет результат');
  const strict = (await request(managePath, owner, { ...prepare, items: [{ ...prepare.items[0], id: 'd55555555555555', title: 'Строгий', opens_at: relative(-7200000), deadline: relative(-3600000), strict_deadline: true }] })).tests[0];
  await publishPast(strict);
  const strictA = (await request(myPath, alice)).items.find(item => item.test === strict.id);
  await request(attemptPath, alice, { action: 'start', id: strictA.id }, 403);
  await request(managePath, owner, { action: 'participant', id: strictA.id, deadline: relative(7200000), reason: 'Продление' });
  await request(attemptPath, alice, { action: 'start', id: strictA.id });
  const oldSeries = (await request(managePath, owner, { ...seriesBody, group: 'g33333333333333', title: 'История предшественника класса' })).series;
  const oldTest = (await request(managePath, owner, { action: 'prepare', series: oldSeries.id, items: [{ id: 'o11111111111111', work: 'w33333333333333',
    title: 'Недавно назначено в старом классе', opens_at: relative(-6 * 86400000), deadline: relative(-5 * 86400000) }] })).tests[0];
  await publishPast(oldTest);
  const generation = { action: 'generate_week', series: series.id, template: 'w11111111111111', variants_count: 2, avoid_days: 28, same_difficulty: true,
    items: [1,2].map(n => ({ id: 'z' + String(n).repeat(14), title: 'Собранный ' + n, opens_at: relative(86400000 * (n + 1)), deadline: relative(86400000 * (n + 2)) })) };
  const beforeGeneration = (await request('/api/lemma/daily-tests?series=' + series.id, owner)).tests.length;
  await request(managePath, owner, { ...generation, variants_count: 10 }, 400);
  assert.equal((await request('/api/lemma/daily-tests?series=' + series.id, owner)).tests.length, beforeGeneration, 'Нехватка задач не сохраняет часть пакета');
  const generated = await request(managePath, owner, generation);
  assert.equal(generated.tests.length, 2);
  assert.equal(generated.generation.tasks, 84);
  assert.deepEqual((await request(managePath, owner, generation)).tests, generated.tests, 'Повтор генерации не создаёт дубликаты');
  const snapshots = await Promise.all(generated.tests.map(test => request('/api/lemma/daily-tests/preview?test=' + test.id, owner)));
  const selectedTasks = snapshots.flatMap(value => value.snapshot.variants.flatMap(variant => variant.tasks));
  assert.equal(new Set(selectedTasks.map(task => task.source_task)).size, 84);
  assert(selectedTasks.every(task => task.source_task.startsWith('f')), 'Недавние задачи всех серий исключены');
  assert(selectedTasks.every(task => !task.source_task.endsWith('01')), 'История предыдущей группы prev_group исключена');
  const generatedEdit = generated.tests[0];
  await request(managePath, owner, { action: 'edit_draft', id: generatedEdit.id, work: 'w11111111111111', title: 'Новое название', opens_at: generatedEdit.opens_at, deadline: generatedEdit.deadline });
  assert.deepEqual((await request('/api/lemma/daily-tests/preview?test=' + generatedEdit.id, owner)).snapshot.variants, snapshots[0].snapshot.variants, 'Изменение даты/названия сохраняет собранный вариант');
  const otherSeries = (await request(managePath, owner, { ...seriesBody, title: 'Другая серия того же класса' })).series;
  const secondPack = { ...generation, series: otherSeries.id, items: [{ ...generation.items[0], id: 'z33333333333333' }] };
  const second = (await request(managePath, owner, secondPack)).tests[0];
  const secondSnapshot = (await request('/api/lemma/daily-tests/preview?test=' + second.id, owner)).snapshot;
  const firstIds = new Set(selectedTasks.map(task => task.source_task));
  assert(secondSnapshot.variants.flatMap(v => v.tasks).every(task => !firstIds.has(task.source_task)), 'Повторы учитываются между сериями класса');
  const exhausted = { ...secondPack, items: [{ ...secondPack.items[0], id: 'z44444444444444' }] };
  await request(managePath, owner, exhausted, 400);
  await request(managePath, owner, { ...exhausted, avoid_days: 0 });
  const journalView = await request('/api/lemma/daily-tests/journal?group=g11111111111111', owner);
  assert(journalView.tests.length >= 4 && journalView.assignments.some(row => row.id === a.id));
  assert(journalView.tests.every(test => test.state !== 'draft'));
  await request('/api/lemma/daily-tests/journal?group=g11111111111111', outsider, undefined, 403);
  await request('/api/lemma/daily-tests/journal?group=g11111111111111', alice, undefined, 403);
  const journalColumn = { title: 'ЕДТ', source: 'manual', owner: 't11111111111111', group: 'g11111111111111', ref: { type: 'daily_test', id: late.id } };
  const materialized = await request('/api/collections/journal_columns/records', owner, journalColumn);
  await request('/api/collections/journal_columns/records', owner, journalColumn, 400);
  await request('/api/collections/journal_columns/records', owner, { ...journalColumn, group: 'g22222222222222' }, 400);
  await request('/api/collections/journal_columns/records/' + materialized.id, owner, { ref: { type: 'daily_test', id: strict.id } }, 400, 'PATCH');
  // Персональная нагрузка: один получает 1 тест, второй — 3, третий — 4.
  const personalSeries = (await request(managePath, owner, { ...seriesBody, title: 'Разная нагрузка' })).series;
  const personalPath = '/api/lemma/daily-tests?series=' + personalSeries.id;
  const personalRoster = (await request(personalPath, owner)).students;
  assert.deepEqual(personalRoster.map(student => student.id).sort(), ['p11111111111111', 'p22222222222222', 'p33333333333333']);
  const personalItems = [null, ['p22222222222222', 'p33333333333333'], ['p22222222222222', 'p33333333333333'], ['p33333333333333']]
    .map((recipients, i) => ({ ...prepare.items[0], id: 'x' + String(i + 1).repeat(14), title: 'Личный ' + i, recipients }));
  const personalBody = { action: 'prepare', series: personalSeries.id, items: personalItems };
  for (const recipients of [[], ['p44444444444444'], ['p55555555555555'], 'all']) {
    await request(managePath, owner, { ...personalBody, items: [{ ...personalItems[0], recipients }] }, 400);
  }
  assert.equal((await request(personalPath, owner)).tests.length, 0);
  await request(managePath, owner, personalBody);
  const personalSnapshot = (await request('/api/lemma/daily-tests/preview?test=' + personalItems[1].id, owner)).snapshot;
  await request(managePath, coTeacher, { action: 'edit_draft', ...personalItems[1], recipients: ['p33333333333333', 'p22222222222222', 'p22222222222222'] });
  assert.deepEqual((await request('/api/lemma/daily-tests/preview?test=' + personalItems[1].id, owner)).snapshot, personalSnapshot, 'Изменение получателей не переснимает исходную работу');
  await request(managePath, owner, personalBody); // нормализация порядка и дублей
  const personalIds = personalItems.map(test => test.id);
  await request('/api/fixture/leave-group', owner, {});
  await request(managePath, owner, { action: 'publish', ids: personalIds }, 400);
  assert.equal((await request(personalPath, owner)).assignments.length, 0, 'Изменение состава отклоняет публикацию всего пакета');
  await request('/api/fixture/change-source', owner, {});
  await request(managePath, owner, { action: 'publish', ids: personalIds });
  await request(managePath, owner, { action: 'publish', ids: personalIds });
  const personalData = await request(personalPath, owner);
  for (const [student, count] of [['p11111111111111', 1], ['p22222222222222', 3], ['p33333333333333', 4]]) {
    assert.equal(personalData.assignments.filter(a => a.student === student).length, count);
    const stats = await request('/api/lemma/daily-tests/analytics?series=' + personalSeries.id + '&student=' + student, owner);
    assert.equal(stats.summary.required, count, 'Аналитика считает персональное число обязательств');
  }
  const addBody = { action: 'add_participants', id: personalItems[3].id, students: ['p22222222222222'], deadline: relative(86400000) };
  for (const token of [viewer, outsider, limited, alice]) await request(managePath, token, addBody, 403);
  await request(managePath, owner, { ...addBody, students: ['p44444444444444'] }, 400);
  await request(managePath, owner, { ...addBody, students: null }, 400);
  await request(managePath, owner, { ...addBody, deadline: relative(-86400000) }, 400);
  await request(managePath, coTeacher, addBody);
  const afterAdd = await request(personalPath, owner);
  const added = afterAdd.assignments.find(a => a.test === addBody.id && a.student === addBody.students[0]);
  assert.equal(Date.parse(added.deadline), Date.parse(addBody.deadline));
  await request(managePath, owner, { ...addBody, deadline: relative(2 * 86400000) });
  assert.deepEqual((await request(personalPath, owner)).assignments, afterAdd.assignments, 'Повтор добавления не меняет варианты, сроки или попытки');
  await request(managePath, owner, { action: 'delete', ids: [personalIds[0]] }, 400);
  const started = afterAdd.assignments.find(a => a.test === personalIds[0] && a.student === 'p11111111111111');
  await request(attemptPath, alice, { action: 'start', id: started.id });
  await request(managePath, owner, { action: 'cancel', id: personalIds[0] });
  await request(managePath, owner, { action: 'delete', ids: [personalIds[0]] }, 400);
  assert.equal((await request(personalPath, owner)).tests.find(t => t.id === personalIds[0]).can_delete, true);
  await request(managePath, owner, { action: 'cancel', id: late.id });
  await request(managePath, owner, { action: 'delete', ids: [late.id] }, 400, 'POST'); // без явного подтверждения даже после отмены
  const journalOnly = { ...journalColumn, ref: { type: 'daily_test', id: personalIds[2] } };
  await request('/api/collections/journal_columns/records', owner, journalOnly);
  await request(managePath, owner, { action: 'cancel', id: personalIds[2] });
  await request(managePath, owner, { action: 'delete', ids: [personalIds[2]] }, 400);
  const deleting = personalIds[1];
  await request(managePath, owner, { action: 'cancel', id: deleting });
  assert.equal((await request(personalPath, owner)).tests.find(t => t.id === deleting).can_delete, true);
  for (const token of [viewer, outsider, limited]) await request(managePath, token, { action: 'delete', ids: [deleting], confirmed: true }, 403);
  await request(managePath, owner, { action: 'delete', ids: [deleting, 'invalid'], confirmed: true }, 400);
  assert((await request(personalPath, owner)).assignments.some(a => a.test === deleting), 'Удаление пакета атомарно');
  const deleteDraft = { ...personalItems[0], id: 'x55555555555555' };
  await request(managePath, owner, { ...personalBody, items: [deleteDraft] });
  await request(managePath, owner, { action: 'add_participants', id: deleteDraft.id, students: ['p22222222222222'] }, 400);
  const deleted = await request(managePath, coTeacher, { action: 'delete', ids: [deleting, deleteDraft.id], confirmed: true });
  assert.deepEqual(deleted.deleted, [deleting, deleteDraft.id]);
  const afterDelete = await request(personalPath, owner);
  assert(!afterDelete.tests.some(t => deleted.deleted.includes(t.id)));
  assert(!afterDelete.assignments.some(a => deleted.deleted.includes(a.test)));
  assert(!(await request(myPath, bob)).items.some(a => a.test === deleting));
  assert(afterDelete.assignments.some(a => a.id === started.id), 'Удаление других тестов сохраняет начатую попытку');
  // Получатели сохраняются и при автоматическом подборе из банка.
  const personalGeneration = { ...generation, series: personalSeries.id, avoid_days: 0, variants_count: 1,
    items: [{ ...generation.items[0], id: 'x66666666666666', recipients: ['p33333333333333'] }] };
  const personalGenerated = await request(managePath, owner, personalGeneration);
  assert.deepEqual(personalGenerated.tests[0].recipients, ['p33333333333333']);
  await request(managePath, owner, personalGeneration);
  await request(managePath, owner, { ...personalGeneration, items: [{ ...personalGeneration.items[0], recipients: ['p22222222222222'] }] }, 400);
  await request(managePath, owner, { action: 'publish', ids: ['x66666666666666'] });
  assert.equal((await request(personalPath, owner)).assignments.filter(a => a.test === 'x66666666666666').length, 1);
  // Дополнительные этапы: серия, повторение, генераторы, профиль и файлы.
  const extended = (await request(managePath, owner, { ...seriesBody, title: 'Полный цикл' })).series;
  const extendedPath = '/api/lemma/daily-tests?series=' + extended.id;
  const regular = { ...prepare.items[0], id: 'h11111111111111', title: 'Исходный', recipients: ['p11111111111111'] };
  await request(managePath, owner, { action: 'prepare', series: extended.id, items: [regular] });
  await request(managePath, owner, { action: 'publish', ids: [regular.id] });
  const regularA = (await request(extendedPath, owner)).assignments[0];
  const regularStart = (await request(attemptPath, alice, { action: 'start', id: regularA.id })).item;
  const regularSubmit = (await request(attemptPath, alice, { action: 'submit', id: regularA.id, revision: regularStart.revision, responses })).item;
  const follow = { action: 'retake', id: 'h22222222222222', assignment: regularA.id, opens_at: relative(-1000), deadline: relative(86400000) };
  for (const token of [viewer, outsider, limited, alice]) await request(managePath, token, follow, 403);
  const retake = (await request(managePath, owner, follow)).test;
  assert.equal(retake.purpose, 'retake'); assert.equal(retake.parent_test, regular.id);
  assert.deepEqual((await request(managePath, owner, follow)).test, retake);
  await request(managePath, owner, { ...follow, deadline: relative(2 * 86400000) }, 400);
  await request('/api/fixture/personal-bank', owner, {});
  const practice = (await request(managePath, owner, { ...follow, action: 'practice', id: 'h33333333333333' })).test;
  const practicePreview = await request('/api/lemma/daily-tests/preview?test=' + practice.id, owner);
  assert(practicePreview.snapshot.variants[0].tasks.length > 0 && practicePreview.snapshot.variants[0].tasks.length < 21);
  assert(practicePreview.snapshot.variants[0].tasks.every(task => task.source_task.startsWith('j')));
  await request(managePath, owner, { action: 'publish', ids: [retake.id, practice.id] });
  const followData = await request(extendedPath, owner);
  assert(followData.assignments.every(a => a.student === 'p11111111111111'));
  assert.deepEqual((await request(myPath + '?assignment=' + regularA.id, alice)).item.responses, regularSubmit.responses);
  assert.equal((await request('/api/lemma/daily-tests/analytics?series=' + extended.id, owner)).summary.required, 1, 'Пересдачи не меняют исходный знаменатель');
  const coverage = await request('/api/lemma/daily-tests/coverage?series=' + extended.id, owner);
  assert(coverage.items.some(row => row.tasks === 0));
  await request('/api/lemma/daily-tests/coverage?series=' + extended.id, outsider, undefined, 403);
  const templateSpec = await request('/api/lemma/daily-tests/template?work=w11111111111111', owner);
  assert.equal(templateSpec.topics.length, 21);
  const mixed = { ...generation, series: extended.id, variants_count: 1, avoid_days: 0,
    items: [{ ...generation.items[0], id: 'h44444444444444' }],
    generated: { 1: [{ statement_md: 'Генерированная величина 987', answer: '987', source: 'Генератор Lemma · ЕГЭ база · everyday:test', subtopic: ['u11111111111111'] }] } };
  const mixedTest = (await request(managePath, owner, mixed)).tests[0];
  await request(managePath, owner, mixed);
  assert.equal((await request('/api/lemma/daily-tests/preview?test=' + mixedTest.id, owner)).snapshot.variants[0].tasks[0].source_task, '');
  await request(managePath, owner, { ...mixed, generated: { 1: [] }, items: [{ ...mixed.items[0], id: 'h55555555555555' }] }, 400);
  await request(managePath, owner, { ...generation, series: extended.id, variants_count: 2, avoid_days: 0, avoid_models: true,
    items: [{ ...generation.items[0], id: 'h55555555555555' }] }, 400); // числовые вариации одной модели
  const coverageAfter = await request('/api/lemma/daily-tests/coverage?series=' + extended.id, owner);
  assert.equal(coverageAfter.items.find(row => row.id === 'u11111111111111').tasks, 1);
  await request(managePath, owner, { action: 'series_state', id: extended.id, state: 'archived' });
  await request(managePath, owner, { action: 'prepare', series: extended.id, items: [{ ...regular, id: 'h55555555555555' }] }, 400);
  await request(managePath, owner, { action: 'publish', ids: [mixedTest.id] }, 400);
  assert((await request(myPath, alice)).items.some(item => item.test === regular.id), 'Архив не стирает историю');
  await request(managePath, owner, { action: 'series_state', id: extended.id, state: 'active' });
  // Этап 2: «Собрать неделю» по плану номеров, быстрая замена, публикация пакетом.
  const weekItems = [1, 2, 3].map(n => ({ id: 'k' + String(n).repeat(14), title: 'Неделя ' + n, opens_at: relative(86400000 * (n + 10)), deadline: relative(86400000 * (n + 11)) }));
  const week = { action: 'generate_week', series: extended.id, plan: {}, avoid_days: 0, items: weekItems };
  await request(managePath, owner, { ...week, plan: { 1: { subtopics: ['u11111111111111'] } } }, 400); // в подтеме нет задач
  await request(managePath, owner, { ...week, plan: { 2: { subtopics: ['u11111111111111'] } } }, 400); // подтема другого номера
  await request(managePath, owner, { ...week, plan: { 22: {} } }, 400);
  await request(managePath, owner, { ...week, template: 'w11111111111111' }, 400);
  await request(managePath, viewer, week, 403);
  const built = await request(managePath, owner, week);
  assert.equal(built.tests.length, 3);
  assert.equal(built.generation.tasks, 63);
  assert.equal(built.generation.mode, 'plan');
  assert.deepEqual((await request(managePath, owner, week)).tests, built.tests, 'Повтор сборки недели не создаёт дубликаты');
  const weekPreviews = await Promise.all(built.tests.map(test => request('/api/lemma/daily-tests/preview?test=' + test.id, owner)));
  const weekTasks = weekPreviews.flatMap(value => value.snapshot.variants.flatMap(variant => variant.tasks));
  assert(weekPreviews.every(value => value.snapshot.variants.length === 1 && value.snapshot.variants[0].tasks.length === 21), 'Один вариант на всех, 21 задание');
  assert.equal(new Set(weekTasks.map(task => task.source_task)).size, 63, 'Без повторов внутри недели');
  assert.equal(built.tests[0].content_origin, 'bank');
  assert.equal(built.tests[0].source_work, '');
  const t0 = built.tests[0].id, swap = { action: 'replace_task', id: t0 };
  const fifth = weekPreviews[0].snapshot.variants[0].tasks[4];
  await request(managePath, owner, { ...swap, number: 5, mode: 'another', expected_revision: 1 }, 400); // устаревшая ревизия
  await request(managePath, outsider, { ...swap, number: 5, mode: 'another', expected_revision: 0 }, 403);
  await request(managePath, owner, { ...swap, number: 5, mode: 'unknown', expected_revision: 0 }, 400);
  const another = await request(managePath, owner, { ...swap, number: 5, mode: 'another', expected_revision: 0 });
  assert.equal(another.content_revision, 1);
  assert.notEqual(another.task.source_task, fifth.source_task);
  assert(!weekTasks.some(task => task.source_task === another.task.source_task), 'Замена не берёт задачи других тестов недели');
  await request(managePath, owner, { ...swap, number: 6, mode: 'task', task_id: 'a00000000000005', expected_revision: 1 }, 400); // другой номер
  const sixth = weekPreviews[1].snapshot.variants[0].tasks[5].source_task;
  const picked = await request(managePath, owner, { ...swap, number: 6, mode: 'task', task_id: sixth, expected_revision: 1 });
  assert.equal(picked.task.source_task, sixth);
  assert.equal(picked.task.number, 6);
  await request(managePath, owner, { ...swap, number: 7, mode: 'task', task_id: sixth, expected_revision: 2 }, 400);
  const genTask = { statement_md: 'Генерированная замена 555', answer: '555', source: 'Генератор Lemma · ЕГЭ база · everyday:test', subtopic: ['u11111111111111'] };
  await request(managePath, owner, { ...swap, number: 1, mode: 'generated', task: { ...genTask, source: 'Чужой источник' }, expected_revision: 2 }, 400);
  const generatedSwap = await request(managePath, owner, { ...swap, number: 1, mode: 'generated', task: genTask, expected_revision: 2 });
  assert.equal(generatedSwap.task.source_task, '');
  assert.equal(generatedSwap.task.answer, '555');
  const edited = await request(managePath, owner, { ...swap, number: 2, mode: 'edit', statement_md: 'Исправленное условие', answer: '42', expected_revision: 3 });
  assert.equal(edited.task.answer, '42');
  assert.equal(edited.content_revision, 4);
  await request(managePath, owner, { ...swap, number: 2, mode: 'edit', statement_md: '   ', answer: '1', expected_revision: 4 }, 400);
  // «Исправить и в банке»: карточка банка исправлена, снимок взял её же (08.12.2026).
  const third = weekPreviews[0].snapshot.variants[0].tasks[2];
  const thirdBefore = await request('/api/fixture/task?id=' + third.source_task, owner);
  await request(managePath, viewer, { ...swap, number: 3, mode: 'edit', statement_md: 'Чинит наблюдатель', answer: '1', fix_bank: true, expected_revision: 4 }, 403);
  const fixed = await request(managePath, owner, { ...swap, number: 3, mode: 'edit', statement_md: 'Исправленная карточка банка', answer: '77', fix_bank: true, expected_revision: 4 });
  assert.equal(fixed.task.source_task, third.source_task); assert.equal(fixed.task.bank_fixed, true); assert.equal(fixed.task.edited, true);
  const thirdAfter = await request('/api/fixture/task?id=' + third.source_task, owner);
  assert.equal(thirdAfter.statement_md, 'Исправленная карточка банка'); assert.equal(thirdAfter.answer, '77');
  assert.notEqual(thirdBefore.statement_md, thirdAfter.statement_md);
  const secondBank = await request('/api/fixture/task?id=' + weekPreviews[0].snapshot.variants[0].tasks[1].source_task, owner);
  assert.notEqual(secondBank.statement_md, 'Исправленное условие', 'Правка без галочки банк не трогает');
  // «Сохранить как работу»: правка только в тесте → новая карточка, исправленная в банке → сама карточка.
  const weekWork = await request(managePath, owner, { action: 'work_preview', id: t0 });
  assert.equal(weekWork.cards, 2); assert.equal(weekWork.edited, 1);
  await request(managePath, owner, { action: 'save_work', id: t0, work_id: 'k55555555555555', title: 'Неделя', with_cards: true });
  const weekSaved = await request('/api/fixture/saved-work?id=k55555555555555', owner);
  const savedTasks = weekSaved.variants[0].tasks.map(id => weekSaved.tasks.find(task => task.id === id));
  assert.equal(savedTasks[1].statement_md, 'Исправленное условие'); assert.equal(savedTasks[1].answer, '42');
  assert.notEqual(savedTasks[1].id, secondBank.id); assert.match(savedTasks[1].source, /^Правка из ЕДТ/);
  assert.equal(savedTasks[2].id, third.source_task, 'Исправленная в банке задача — та же карточка');
  assert.equal(savedTasks[0].statement_md, 'Генерированная замена 555');
  const afterSwaps = (await request('/api/lemma/daily-tests/preview?test=' + t0, owner)).snapshot;
  assert.equal(afterSwaps.variants[0].tasks[1].statement_md, 'Исправленное условие');
  assert.equal(afterSwaps.variants[0].tasks[0].source_task, '');
  assert.deepEqual(afterSwaps.generation.request.plan, {}, 'План сохраняется при замене');
  const genWeek = { ...week, items: [{ ...weekItems[0], id: 'k44444444444444' }], plan: { 1: { subtopics: ['u11111111111111'], generator: 'everyday:test' } },
    generated: { 1: [{ ...genTask, statement_md: 'Генерированная неделя 321', answer: '321' }] } };
  const genBuilt = await request(managePath, owner, genWeek);
  assert.equal(genBuilt.generation.generated_tasks, 1);
  const genSnapshot = (await request('/api/lemma/daily-tests/preview?test=' + genBuilt.tests[0].id, owner)).snapshot;
  assert.equal(genSnapshot.variants[0].tasks[0].answer, '321');
  assert.equal(genSnapshot.generation.request.plan[1].generator, 'everyday:test');
  await request(managePath, owner, { action: 'delete', ids: [genBuilt.tests[0].id], confirmed: true });
  await request(managePath, owner, { action: 'publish', ids: built.tests.map(test => test.id) });
  const publishedWeek = (await request('/api/lemma/daily-tests?series=' + extended.id, owner)).tests.filter(test => built.tests.some(item => item.id === test.id));
  assert(publishedWeek.length === 3 && publishedWeek.every(test => test.state === 'published'), 'Неделя публикуется одним пакетом');
  await request(managePath, owner, { ...swap, number: 3, mode: 'another', expected_revision: 5 }, 400); // выданный тест не меняется
  await request(managePath, owner, { action: 'delete', ids: built.tests.map(test => test.id), confirmed: true });
  // Реальный file storage, закрытый просмотр и ручные баллы по профилю 2027.
  await request('/api/fixture/image', owner, {});
  const profSeries = (await request(managePath, owner, { ...seriesBody, exam_type: 'profile', title: 'Профиль' })).series;
  const prof = { ...regular, id: 'h66666666666666', work: 'w44444444444444' };
  await request(managePath, owner, { action: 'prepare', series: profSeries.id, items: [prof] });
  await request(managePath, owner, { action: 'publish', ids: [prof.id] });
  const profilePreview = await request('/api/lemma/daily-tests/preview?test=' + prof.id, owner);
  const profTasks = profilePreview.snapshot.variants[0].tasks;
  assert.equal(profTasks.length, 20); assert.equal(profTasks.reduce((s, t) => s + t.max_score, 0), 33);
  assert.equal(profTasks.filter(t => t.grading_mode === 'manual').length, 7);
  const profA = (await request('/api/lemma/daily-tests?series=' + profSeries.id, owner)).assignments[0];
  const profStart = (await request(attemptPath, alice, { action: 'start', id: profA.id })).item;
  assert(!JSON.stringify(profStart).includes('Секрет')); assert(!JSON.stringify(profStart).includes('Критерии'));
  const image = profStart.tasks.find(t => t.number === 14).image;
  const assertFile = async (url, expected) => { const response = await fetch(base + url); assert.equal(response.status, expected, url.split('?')[0] + ' ' + (response.status === expected ? '' : await response.clone().text()) + (response.status === expected ? '' : logs.slice(-1800))); checks++; return response; };
  await assertFile(image, 404);
  const aliceFileToken = profStart.file_token;
  await assertFile(image + '?token=' + aliceFileToken, 200);
  const bobFileToken = (await request('/api/files/token', bob, {})).token;
  await assertFile(image + '?token=' + bobFileToken, 404);
  const secretImage = profTasks.find(t => t.number === 14).solution_md.match(/\(([^)]+)\)/)[1];
  await assertFile(secretImage + '?token=' + aliceFileToken, 404);
  await assertFile(secretImage + '?token=' + profilePreview.file_token, 200);
  await request('/api/fixture/remove-image', owner, {});
  await assertFile(image + '?token=' + aliceFileToken, 200, 'Архив не зависит от исходного файла');
  const form = new FormData(); form.set('assignment', profA.id); form.set('key', '14');
  form.set('file', new Blob(['%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\n%%EOF'], { type: 'application/pdf' }), 'solution.pdf');
  const sendForm = async (token, expected = 200) => { const res = await fetch(base + '/api/lemma/daily-tests/upload', { method: 'POST', headers: { Authorization: token }, body: form }); const data = await res.json(); assert.equal(res.status, expected, JSON.stringify(data)); checks++; return data; };
  await sendForm(bob, 404);
  const uploaded = (await sendForm(alice)).file;
  await assertFile(uploaded.url + '?token=' + bobFileToken, 404);
  await assertFile(uploaded.url + '?token=' + profilePreview.file_token, 200);
  const profileSubmission = (await request(attemptPath, alice, { action: 'submit', id: profA.id, revision: profStart.revision,
    responses: { ...Object.fromEntries(Object.entries(responses).filter(([key]) => Number(key) <= 20)), 7: '7', 14: 'Письменное доказательство '.repeat(100) } })).item;
  assert.equal(profileSubmission.grading_state, 'awaiting_review'); assert.equal(profileSubmission.files.length, 1);
  await sendForm(alice, 403);
  await request('/api/lemma/daily-tests/remove-upload', alice, { id: uploaded.id }, 403);
  const marks = profTasks.filter(t => t.grading_mode === 'manual').map(t => ({ key: t.key, score: t.max_score, comment: 'Хорошее решение' }));
  const gradeBody = { action: 'grade', id: profA.id, revision: profileSubmission.revision, marks };
  for (const token of [viewer, outsider, limited, alice]) await request(managePath, token, gradeBody, 403);
  await request(managePath, owner, { ...gradeBody, marks: [] }, 400);
  await request(managePath, owner, { ...gradeBody, marks: marks.map(m => ({ ...m, score: 999 })) }, 400);
  await request(managePath, coTeacher, gradeBody);
  await request(managePath, owner, gradeBody, 409);
  const profGraded = (await request(myPath + '?assignment=' + profA.id, alice)).item;
  assert.equal(profGraded.grading_state, 'graded'); assert.equal(profGraded.feedback['14'], 'Хорошее решение');
  assert.equal(profGraded.score, 32); // неверный краткий ответ №2
  const futureRetake = (await request(managePath, owner, { action: 'retake', id: 'h77777777777777', assignment: profA.id, opens_at: relative(86400000), deadline: relative(2 * 86400000) })).test;
  await request(managePath, owner, { action: 'publish', ids: [futureRetake.id] });
  const futurePreview = await request('/api/lemma/daily-tests/preview?test=' + futureRetake.id, owner);
  const futureImage = futurePreview.snapshot.variants[0].tasks.find(t => t.number === 14).image;
  await assertFile(futureImage + '?token=' + aliceFileToken, 404, 'До открытия картинки не доступны даже своему ученику');
  await assertFile(futureImage + '?token=' + futurePreview.file_token, 200);
  const limitedFileToken = (await request('/api/files/token', limited, {})).token;
  await assertFile(image + '?token=' + limitedFileToken, 403);
  const imageRecord = image.split('/')[4];
  await request('/api/collections/daily_test_assets/records/' + imageRecord, limited, undefined, 403);
  await request('/api/collections/daily_test_assets/records/' + imageRecord, owner);
  await request(managePath, owner, { ...gradeBody, revision: profGraded.revision, marks: marks.map(() => null) }, 400);
  // Файлы второй конфликтной попытки тоже переживают объединение.
  await request(managePath, owner, { action: 'add_participants', id: prof.id, students: ['p22222222222222'] });
  const bobProfile = (await request('/api/lemma/daily-tests?series=' + profSeries.id, owner)).assignments.find(a => a.student === 'p22222222222222' && a.test === prof.id);
  await request(attemptPath, bob, { action: 'start', id: bobProfile.id });
  form.set('assignment', bobProfile.id);
  const bobUpload = (await sendForm(bob)).file;
  form.set('assignment', profA.id);
  const notificationPath = '/api/lemma/daily-tests/notifications';
  const notices = await request(notificationPath, alice);
  assert(notices.items.some(n => n.key.startsWith('grade:' + profA.id)));
  await request(notificationPath, alice, { keys: ['Чужое уведомление'] }, 400);
  await request(notificationPath, alice, { keys: notices.items.map(n => n.key) });
  assert.equal((await request(notificationPath, alice)).unread, 0);
  assert.equal((await request(myPath + '?summary=1', alice)).unread, 0);
  await request(notificationPath, owner, undefined, 403);
  const admin = await login('teachers', 6);
  await request('/api/students/delete', admin, { studentId: 'p22222222222222' }, 409);
  const mergeBody = { fromStudentId: 'p22222222222222', toStudentId: 'p11111111111111' };
  await request('/api/students/merge', owner, mergeBody, 409);
  assert((await request(myPath, bob)).items.some(item => item.id === b.id), 'Неудачное слияние не теряет назначения');
  const merge = await request('/api/students/merge', owner, { ...mergeBody, toStudentId: 'p55555555555555' });
  assert(merge.movedByCollection.daily_test_assignments > 0);
  const mergedToken = await login('students', 5);
  assert((await request(myPath, mergedToken)).items.some(item => item.id === b.id), 'Назначения следуют за аккаунтом после слияния');
  const mergedItems = (await request(myPath, mergedToken)).items;
  const aliceBeforeMerge = (await request(myPath, alice)).items;
  const conflictBody = { fromStudentId: 'p55555555555555', toStudentId: 'p11111111111111' };
  const previewMerge = await request('/api/students/merge', owner, { ...conflictBody, dryRun: true });
  assert(previewMerge.dailyTestConflicts.length > 0);
  await request('/api/students/merge', viewer, { ...conflictBody, dryRun: true }, 403);
  await request('/api/students/merge', owner, { ...conflictBody, dailyTestChoices: {} }, 409);
  const choices = Object.fromEntries(previewMerge.dailyTestConflicts.map((c, i) => [c.test, i % 2 ? c.from.id : c.to.id]));
  await request('/api/students/merge', owner, { ...conflictBody, dailyTestChoices: choices });
  const mergedAll = (await request(myPath, alice)).items;
  assert.equal(mergedAll.length, mergedItems.length + aliceBeforeMerge.length, 'Конфликтные попытки сохранены обе');
  assert(mergedAll.some(item => item.id === b.id));
  assert.deepEqual(new Set(mergedAll.map(item => item.id)), new Set([...mergedItems, ...aliceBeforeMerge].map(item => item.id)));
  const preservedBob = (await request(myPath + '?assignment=' + bobProfile.id, alice)).item;
  assert.equal(preservedBob.files[0].id, bobUpload.id);
  await assertFile(bobUpload.url + '?token=' + preservedBob.file_token, 200);
  assert(mergedAll.filter(item => !aliceBeforeMerge.some(a => a.id === item.id)).every(item => item.availability === 'cancelled' || !previewMerge.dailyTestConflicts.some(c => c.from.id === item.id) || Object.values(choices).includes(item.id)), 'Дубли не создают новый долг');

  // Черновик из редактора: без записи задач в банк и без изменения выданных снимков.
  const editorSeries = (await request(managePath, owner, { ...seriesBody, title: 'Редактор базы' })).series;
  const editorPrepare = { action: 'prepare_editor', series: editorSeries.id, items: [{ id: 'e11111111111111', title: 'Понедельник редактора', opens_at: relative(-3600000), deadline: relative(3600000) }] };
  const emptyEditor = (await request(managePath, owner, editorPrepare)).tests[0];
  assert.equal(emptyEditor.requested_variants, 1); assert.equal(emptyEditor.variants_count, 0);
  assert.deepEqual((await request(managePath, owner, editorPrepare)).tests[0], emptyEditor);
  await request(managePath, owner, { ...editorPrepare, variants_count: 0 }, 400);
  await request(managePath, owner, { ...editorPrepare, variants_count: 31 }, 400);
  await request(managePath, owner, { action: 'publish', ids: [emptyEditor.id] }, 400);
  const editedVariants = structuredClone(preview.snapshot.variants.slice(0, 1));
  editedVariants[0].tasks[0].statement_md = 'Исправленная формула $\\frac{1}{2}$';
  editedVariants[0].tasks[0].answer = '0,5';
  // Правка задачи банка в редакторе ЕДТ (без исправления карточки) — с новой картинкой.
  editedVariants[0].tasks[0].edited = true;
  editedVariants[0].tasks[0].image = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  editedVariants[0].tasks[0].show_image = true;
  const editorSave = { action: 'save_draft_content', id: emptyEditor.id, expected_revision: 0, variants: editedVariants };
  for (const token of [viewer, outsider, limited, alice]) await request(managePath, token, editorSave, 403);
  await request(managePath, null, editorSave, 401);
  await request(managePath, owner, { ...editorSave, variants: [] }, 400);
  const invalidEditor = structuredClone(editorSave); invalidEditor.variants[0].tasks.pop();
  await request(managePath, owner, invalidEditor, 400);
  const wrongNumber = structuredClone(editorSave); wrongNumber.variants[0].tasks[0].topic = wrongNumber.variants[0].tasks[1].topic;
  await request(managePath, owner, wrongNumber, 400);
  const blankAnswer = structuredClone(editorSave); blankAnswer.variants[0].tasks[0].answer = '';
  await request(managePath, owner, blankAnswer, 400);
  const bankBefore = (await request('/api/lemma/daily-tests/template?work=w11111111111111', owner)).snapshot;
  const editorSaved = (await request(managePath, coTeacher, editorSave)).test;
  assert.equal(editorSaved.variants_count, 1); assert.equal(editorSaved.content_origin, 'editor');
  const editorSnapshot = (await request('/api/lemma/daily-tests/preview?test=' + emptyEditor.id, owner)).snapshot;
  assert.equal(editorSnapshot.content_revision, 1); assert.equal(editorSnapshot.variants[0].tasks[0].answer, '0,5');
  assert.deepEqual((await request('/api/lemma/daily-tests/template?work=w11111111111111', owner)).snapshot, bankBefore, 'Редактор не пишет в банк');
  await request(managePath, owner, editorSave, 400);
  await request(managePath, owner, { action: 'edit_draft', ...editorPrepare.items[0], work: '', id: emptyEditor.id, title: 'Другой день редактора' });
  assert.deepEqual((await request('/api/lemma/daily-tests/preview?test=' + emptyEditor.id, owner)).snapshot, editorSnapshot, 'Смена дат не теряет состав');
  const changed = structuredClone(editorSave); changed.expected_revision = 1; changed.variants[0].tasks[1].source_task = ''; changed.variants[0].tasks[1].statement_md = 'Новая задача без карточки банка';
  await request(managePath, owner, changed);
  await request(managePath, owner, { action: 'publish', ids: [emptyEditor.id] });
  const legacyEditor = (await request(managePath, owner, { action: 'prepare', series: editorSeries.id, items: [{ ...editorPrepare.items[0], id: 'e22222222222222', work: 'w11111111111111' }] })).tests[0];
  const legacyContent = (await request('/api/lemma/daily-tests/preview?test=' + legacyEditor.id, coTeacher)).snapshot;
  await request(managePath, coTeacher, { action: 'save_draft_content', id: legacyEditor.id, expected_revision: 0, variants: legacyContent.variants });
  assert.equal((await request('/api/lemma/daily-tests/preview?test=' + legacyEditor.id, owner)).snapshot.content_revision, 1, 'Со-учитель редактирует разрешённый снимок без правки исходной работы');
  const publishedEditor = (await request('/api/lemma/daily-tests/preview?test=' + emptyEditor.id, owner)).snapshot;
  const editorA = (await request(myPath, alice)).items.find(item => item.test === emptyEditor.id);
  assert.equal(editorA.variant, 1);
  const editorStarted = (await request(attemptPath, alice, { action: 'start', id: editorA.id })).item;
  assert.equal(editorStarted.tasks[0].statement_md, editorSave.variants[0].tasks[0].statement_md);
  await request(managePath, owner, { ...editorSave, expected_revision: 2 }, 400);
  assert.deepEqual((await request('/api/lemma/daily-tests/preview?test=' + emptyEditor.id, owner)).snapshot, publishedEditor, 'Выданный вариант неизменяем');

  // Публикация чертежей: SVG с правильным расширением и SVG внутри .png.
  const svgSeries = (await request(managePath, owner, { ...seriesBody, title: 'SVG archive regression' })).series;
  const svgItem = { id: 's50311111111111', title: 'SVG in PNG', work: 'w11111111111111', opens_at: relative(-3600000), deadline: relative(3600000) };
  await request('/api/fixture/base-image', owner, { format: 'svg_png' });
  await request(managePath, owner, { action: 'prepare', series: svgSeries.id, items: [svgItem] });
  const svgBefore = (await request('/api/lemma/daily-tests/preview?test=' + svgItem.id, owner)).snapshot;
  const policyBefore = await request('/api/fixture/svg-policy', owner, { allow: false });
  const originalFailure = await request(managePath, owner, { action: 'publish', ids: [svgItem.id] }, 400);
  assert.match(originalFailure.message, /№3.*вариант 1/);
  const failedSvg = await request('/api/lemma/daily-tests/preview?test=' + svgItem.id, owner);
  assert.equal(failedSvg.test.state, 'draft'); assert.deepEqual(failedSvg.snapshot, svgBefore);
  assert.equal((await request('/api/lemma/daily-tests?series=' + svgSeries.id, owner)).assignments.length, 0);
  const restoredPolicy = await request('/api/fixture/svg-policy', owner, { allow: true });
  assert.equal(restoredPolicy.assets, policyBefore.assets, 'Неудачная публикация не оставляет архивных записей');
  assert.equal(restoredPolicy.student_svg, false, 'Типы ученических вложений не расширяются');
  await request(managePath, owner, { action: 'publish', ids: [svgItem.id] });
  const svgAssigned = (await request(myPath, alice)).items.find(item => item.test === svgItem.id);
  const svgStarted = (await request(attemptPath, alice, { action: 'start', id: svgAssigned.id })).item;
  const svgUrl = svgStarted.tasks.find(task => task.number === 3).image;
  assert(svgUrl.startsWith('/api/files/'), 'Рисунок перенесён в независимый архив');
  const svgResponse = await assertFile(svgUrl + '?token=' + svgStarted.file_token, 200);
  assert.match(svgResponse.headers.get('content-type'), /image\/svg\+xml/); assert((await svgResponse.text()).includes('<svg'));
  await assertFile(svgUrl, 404);
  await request('/api/fixture/base-image', owner, { format: 'svg' });
  const trueSvg = { ...svgItem, id: 's50322222222222', title: 'SVG file' };
  await request(managePath, owner, { action: 'prepare', series: svgSeries.id, items: [trueSvg] });
  await request(managePath, owner, { action: 'publish', ids: [trueSvg.id] });
  const trueSvgPreview = await request('/api/lemma/daily-tests/preview?test=' + trueSvg.id, owner);
  const trueSvgUrl = trueSvgPreview.snapshot.variants[0].tasks.find(task => task.number === 3).image;
  await assertFile(trueSvgUrl + '?token=' + trueSvgPreview.file_token, 200);
  // После замены исходного SVG недопустимым файлом первый архив всё ещё доступен.
  await request('/api/fixture/base-image', owner, { format: 'text' });
  await assertFile(svgUrl + '?token=' + svgStarted.file_token, 200);
  const invalidImage = { ...svgItem, id: 's50333333333333', title: 'Not an image' };
  await request(managePath, owner, { action: 'prepare', series: svgSeries.id, items: [invalidImage] });
  const rejectedImage = await request(managePath, owner, { action: 'publish', ids: [invalidImage.id] }, 400);
  assert.match(rejectedImage.message, /№3.*вариант 1/);
  assert.equal((await request('/api/lemma/daily-tests/preview?test=' + invalidImage.id, owner)).test.state, 'draft');

  const completionContext = await dailyResultsCases({ request, owner, coTeacher, viewer, outsider, alice, bob, relative, assertFile });
  // Файлы удалённой попытки доступны в учительской истории, но не в новой сдаче.
  await request('/api/fixture/image', owner, {});
  const fileSeries = (await request(managePath, owner, { action: 'create_series', group: 'g11111111111111', title: 'История файлов', exam_type: 'profile' })).series;
  await request(managePath, owner, { action: 'series_tools', id: fileSeries.id, enabled: true });
  await request(managePath, owner, { action: 'prepare', series: fileSeries.id, items: [{ id: 'z50600000000005', work: 'w44444444444444', title: 'Архив фото', opens_at: relative(-1000), deadline: relative(7200000) }] });
  await request(managePath, owner, { action: 'publish', ids: ['z50600000000005'] });
  const fileA = (await request(myPath, alice)).items.find(a => a.test === 'z50600000000005');
  await request(attemptPath, alice, { action: 'start', id: fileA.id, epoch: 0 });
  form.set('assignment', fileA.id); form.set('epoch', '0'); const archivedFile = (await sendForm(alice)).file;
  await request('/api/fixture/legacy-assignment', owner, { id: fileA.id });
  const beforeVoid = await request('/api/lemma/daily-tests/review?assignment=' + fileA.id, owner);
  assert.equal(beforeVoid.attempts.length, 0, 'Чтение legacy-назначения не создаёт историю');
  const historyOperation = { id: fileA.id, revision: beforeVoid.assignment.revision, action: 'void_attempt', kind: 'deleted', reason: 'Ошибочно начата', request_id: 'z50600000000006' };
  await request(managePath, owner, historyOperation);
  const afterVoid = await request('/api/lemma/daily-tests/review?assignment=' + fileA.id, owner);
  assert.equal(afterVoid.attempts[0].files[0].id, archivedFile.id); assert.equal(afterVoid.files.length, 0);
  await assertFile(archivedFile.url + '?token=' + afterVoid.file_token, 200);
  await assertFile(archivedFile.url + '?token=' + aliceFileToken, 403);
  await request(managePath, owner, { ...historyOperation, revision: afterVoid.assignment.revision, action: 'restore_attempt', attempt: afterVoid.attempts[0].id, request_id: 'z50600000000007' });
  assert.equal((await request(myPath + '?assignment=' + fileA.id, alice)).item.files.length, 1);
  await assertFile(archivedFile.url + '?token=' + aliceFileToken, 200);

  await workResultsCases({ request, owner, coTeacher, viewer, outsider, limited, alice, context: completionContext, fileAssignment: fileA.id });
  await dailyDeleteCases({ request, owner, coTeacher, viewer, outsider, limited, alice, relative, assertFile, fileA, archivedFile });
  await dailyRemediationCases({ request, owner, viewer, alice, login, relative });
  await dailyWorkCases({ request, owner, viewer, outsider, alice });
  await dailyPackCases({ request, owner, coTeacher, viewer, outsider, limited, alice, login, relative, assertFile });
  console.log(`ЕДТ: ${checks} HTTP-проверок; права, публикация, снимки, сроки, серверная проверка, черновики и повторы запросов — OK`);
} finally {
  if (server.exitCode === null) { server.kill(); await once(server, 'exit'); }
  await rm(dir, { recursive: true, force: true });
}
