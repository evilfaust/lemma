// Только временный PocketBase на loopback и синтетические ученики.
// node pocketbase/tests/lesson-classmates.integration.mjs
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, copyFile, writeFile, rm } from 'node:fs/promises';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import net from 'node:net';
import { crc32, deflateSync } from 'node:zlib';

const dir = await mkdtemp(join(tmpdir(), 'lemma-classmates-'));
const migrations = join(dir, 'migrations');
const hooks = join(dir, 'hooks');
await mkdir(migrations);
await mkdir(hooks);
for (const name of ['1783500000_students_binding_rules.js', '1790200000_student_avatars.js']) {
  await copyFile(new URL('../pb_migrations/' + name, import.meta.url), join(migrations, name));
}
for (const name of ['student_avatars.pb.js', 'lesson_classmates.pb.js', 'lesson_classmates_lib.js']) {
  await copyFile(new URL('../pb_hooks/' + name, import.meta.url), join(hooks, name));
}
await writeFile(join(migrations, '1700000000_fixture.js'), `
migrate((app) => {
  const teacherRule = '@request.auth.collectionName = "teachers"';
  const rules = { listRule: teacherRule, viewRule: teacherRule, createRule: teacherRule, updateRule: teacherRule, deleteRule: teacherRule };
  const text = name => ({ name, type: 'text' });
  const bool = name => ({ name, type: 'bool' });
  const rel = (name, col) => ({ name, type: 'relation', collectionId: col.id, maxSelect: 1 });
  const teachers = new Collection({ name: 'teachers', type: 'auth', fields: [text('role')] });
  app.save(teachers);
  const groups = new Collection({ name: 'teaching_groups', type: 'base', ...rules,
    fields: [text('name'), text('kind'), bool('student_schedule'), bool('archived'), bool('completed'), rel('owner', teachers)] });
  app.save(groups);
  const students = new Collection({ name: 'students', type: 'auth', fields: [text('name'), text('status'),
    rel('owner', teachers), rel('teaching_group', groups), text('telegram_id'),
    { name: 'private_document', type: 'file', protected: true, maxSelect: 1 }] });
  app.save(students);
  const lessons = new Collection({ name: 'lessons', type: 'base', ...rules,
    fields: [rel('group', groups), text('title'), text('status'), bool('hidden_from_students'), rel('owner', teachers)] });
  app.save(lessons);
  const memberships = new Collection({ name: 'group_memberships', type: 'base', ...rules,
    fields: [rel('student', students), rel('group', groups), text('status'), text('year')] });
  app.save(memberships);
  const courseMembers = new Collection({ name: 'course_members', type: 'base', ...rules,
    fields: [rel('student', students), rel('course', groups), bool('active')] });
  app.save(courseMembers);
  const attendance = new Collection({ name: 'lesson_attendance', type: 'base', ...rules,
    fields: [rel('student', students), rel('lesson', lessons), text('status')] });
  app.save(attendance);
  const seed = (col, data, email) => {
    const record = new Record(col);
    for (const [key, value] of Object.entries(data)) record.set(key, value);
    if (email) { record.setEmail(email + '@example.com'); record.setPassword('testpass123'); }
    app.save(record);
    return record;
  };
  const teacher = seed(teachers, { role: 'editor' }, 'teacher');
  const group = seed(groups, { name: 'Наш класс', student_schedule: true, owner: teacher.id });
  const other = seed(groups, { name: 'Другой класс', student_schedule: true, owner: teacher.id });
  const course = seed(groups, { name: 'Курс', kind: 'course', owner: teacher.id });
  const student = seed(students, { name: 'Петров Иван', teaching_group: group.id, owner: teacher.id, telegram_id: 'secret' }, 'student');
  const peer = seed(students, { name: 'Иванова Анна', teaching_group: other.id, owner: teacher.id }, 'peer');
  const late = seed(students, { name: 'Сидоров Иван', teaching_group: group.id, owner: teacher.id }, 'late');
  seed(students, { name: 'Без аккаунта', teaching_group: group.id, owner: teacher.id }, 'manual');
  const outsider = seed(students, { name: 'Чужой ученик', teaching_group: other.id, owner: teacher.id }, 'outsider');
  const left = seed(students, { name: 'Выбывший ученик', teaching_group: group.id, owner: teacher.id }, 'left');
  const yearDate = new Date(Date.now() + 3 * 3600000);
  const y = yearDate.getUTCFullYear() - (yearDate.getUTCMonth() < 7 ? 1 : 0);
  for (const [person, status] of [[student, 'active'], [peer, 'active'], [late, 'active'], [left, 'left']]) {
    seed(memberships, { student: person.id, group: group.id, status, year: y + '/' + (y + 1) });
  }
  seed(courseMembers, { student: student.id, course: course.id, active: true });
  seed(courseMembers, { student: outsider.id, course: course.id, active: true });
  seed(courseMembers, { student: peer.id, course: course.id, active: false });
  seed(lessons, { title: 'Наш урок', group: group.id, status: 'planned', owner: teacher.id });
  seed(lessons, { title: 'Чужой урок', group: other.id, status: 'planned', owner: teacher.id });
  seed(lessons, { title: 'Урок курса', group: course.id, status: 'planned', owner: teacher.id });
});
`);

const listener = net.createServer();
listener.listen(0, '127.0.0.1');
await once(listener, 'listening');
const host = '127.0.0.1:' + listener.address().port;
await new Promise(resolve => listener.close(resolve));
const server = spawn(process.env.POCKETBASE_BIN || 'pocketbase', ['serve', '--http', host,
  '--dir', join(dir, 'data'), '--migrationsDir', migrations, '--hooksDir', hooks], { stdio: ['ignore', 'pipe', 'pipe'] });
let logs = '';
let startError;
server.on('error', error => { startError = error; });
server.stdout.on('data', chunk => { logs += chunk; });
server.stderr.on('data', chunk => { logs += chunk; });
const base = 'http://' + host;
let checks = 0;
async function req(path, token, method = 'GET', body, status = 200) {
  const headers = token ? { Authorization: 'Bearer ' + token } : {};
  if (body && !(body instanceof FormData)) { headers['Content-Type'] = 'application/json'; body = JSON.stringify(body); }
  const res = await fetch(base + path, { headers, method, body });
  const out = res.headers.get('content-type')?.includes('application/json') ? await res.json() : Buffer.from(await res.arrayBuffer());
  assert.equal(res.status, status, method + ' ' + path + ': ' + JSON.stringify(out));
  checks++;
  return { out, headers: res.headers };
}
const json = async (...args) => (await req(...args)).out;
const auth = (col, name) => json('/api/collections/' + col + '/auth-with-password', null, 'POST', {
  identity: name + '@example.com', password: 'testpass123',
});
const chunk = (type, data) => {
  const payload = Buffer.concat([Buffer.from(type), data]);
  const size = Buffer.alloc(4); size.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(payload));
  return Buffer.concat([size, payload, crc]);
};
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(320, 0); ihdr.writeUInt32BE(240, 4); ihdr[8] = 8; ihdr[9] = 6;
const pixels = Buffer.alloc((320 * 4 + 1) * 240, 255);
for (let row = 0; row < 240; row++) pixels[row * (320 * 4 + 1)] = 0;
const png = new Blob([Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', ihdr),
  chunk('IDAT', deflateSync(pixels)), chunk('IEND', Buffer.alloc(0))])], { type: 'image/png' });
const image = (field, values = {}) => {
  const form = new FormData(); form.append(field, png, 'photo.png');
  for (const [key, value] of Object.entries(values)) form.append(key, value);
  return form;
};

try {
  let ready = false;
  for (let i = 0; i < 100; i++) {
    if (startError) throw startError;
    if (server.exitCode !== null) throw new Error('PocketBase не запустился');
    try { ready = (await fetch(base + '/api/health')).ok; } catch { /* запуск */ }
    if (ready) break;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  assert(ready, 'PocketBase не ответил');
  const [teacher, student, peer, late, outsider, left] = await Promise.all([
    auth('teachers', 'teacher'), ...['student', 'peer', 'late', 'outsider', 'left'].map(name => auth('students', name)),
  ]);
  const collection = name => '/api/collections/' + name + '/records';
  const all = async name => (await json(collection(name) + '?perPage=100', teacher.token)).items;
  const lessons = await all('lessons');
  const lesson = lessons.find(row => row.title === 'Наш урок');
  const foreign = lessons.find(row => row.title === 'Чужой урок');
  const course = lessons.find(row => row.title === 'Урок курса');
  const path = '/api/lessons/' + lesson.id + '/classmates';
  const coursePath = '/api/lessons/' + course.id + '/classmates';
  const patch = (col, id, body) => json(collection(col) + '/' + id, teacher.token, 'PATCH', body);
  const mark = (who, status) => json(collection('lesson_attendance'), teacher.token, 'POST', { lesson: lesson.id, student: who.record.id, status });

  await json(path, null, 'GET', undefined, 401);
  await json(path, teacher.token, 'GET', undefined, 401);
  await json(path, outsider.token, 'GET', undefined, 404);
  await json(path, left.token, 'GET', undefined, 404); // закрытая запись + оставшийся указатель
  await json('/api/lessons/' + foreign.id + '/classmates', student.token, 'GET', undefined, 404);
  await json('/api/lessons/not-an-id/classmates', student.token, 'GET', undefined, 404);
  const first = await req(path, student.token);
  assert.match(first.headers.get('cache-control'), /no-store/);
  assert.equal(first.out.attendance_started, false);
  assert.equal(first.out.students.length, 4); // членство во второй группе и старый указатель без строки
  assert(first.out.students.some(row => row.id === peer.record.id));
  assert(!first.out.students.some(row => row.id === left.record.id));
  assert(first.out.students.every(row => Object.keys(row).sort().join() === 'avatar,avatar_badge,avatar_badge_image,id,name,present'));
  await json(path, peer.token); // дополнительная группа через membership

  const present = await mark(student, 'present');
  await mark(late, 'late');
  await mark(peer, 'excused');
  await mark(outsider, 'present'); // ошибочная отметка другого класса не добавляет его в ростер
  const marked = await json(path, student.token);
  assert.equal(marked.attendance_started, true);
  assert.deepEqual(marked.students.filter(row => row.present).map(row => row.id).sort(), [student.record.id, late.record.id].sort());
  assert(!JSON.stringify(marked).includes('excused'));
  await patch('lesson_attendance', present.id, { status: 'absent' });
  assert.equal((await json(path, student.token)).students.find(row => row.id === student.record.id).present, false);

  const peerRow = collection('students') + '/' + peer.record.id;
  let photo = await json(peerRow, peer.token, 'PATCH', image('avatar'));
  await patch('students', peer.record.id, { avatar_badge: 'crown' });
  assert.equal((await json(path, student.token)).students.find(row => row.id === peer.record.id).avatar_badge, 'crown');
  const photoPath = path + '/' + peer.record.id + '/avatar/' + photo.avatar;
  const served = await req(photoPath, student.token);
  assert.match(served.headers.get('content-type'), /^image\//);
  assert.match(served.headers.get('cache-control'), /no-store/);
  assert(served.out.length > 0);
  assert.equal(served.out.readUInt32BE(16), 192, 'Должна отдаваться миниатюра, а не оригинал');
  const full = await req(photoPath + '?original=1', student.token);
  assert.match(full.headers.get('content-type'), /^image\//);
  assert.match(full.headers.get('cache-control'), /no-store/);
  assert.equal(full.out.readUInt32BE(16), 320, 'Оригинал должен сохранять исходную ширину');
  assert.equal(full.out.readUInt32BE(20), 240, 'Оригинал не должен обрезаться в квадрат');
  await json(photoPath + '?original=1', null, 'GET', undefined, 401);
  await json(photoPath + '?original=1', outsider.token, 'GET', undefined, 404);
  await json(photoPath + '?original=1', teacher.token, 'GET', undefined, 401);
  await json(photoPath, peer.token); // повторно из миниатюрного кэша
  await json(photoPath, null, 'GET', undefined, 401);
  await json(photoPath, outsider.token, 'GET', undefined, 404);
  await json(path + '/' + outsider.record.id + '/avatar/' + photo.avatar, student.token, 'GET', undefined, 404);
  await json(path + '/' + peer.record.id + '/private_document/' + photo.avatar, student.token, 'GET', undefined, 404);
  await json(path + '/' + peer.record.id + '/avatar/not-current.png', student.token, 'GET', undefined, 404);
  await json(peerRow, student.token, 'GET', undefined, 404);
  const fileToken = (await json('/api/files/token', student.token, 'POST')).token;
  await json('/api/files/' + photo.collectionId + '/' + photo.id + '/' + photo.avatar + '?token=' + fileToken, null, 'GET', undefined, 404);
  photo = await patch('students', peer.record.id, image('avatar_badge_image', { avatar_badge: '' }));
  const badge = await req(path + '/' + peer.record.id + '/avatar_badge_image/' + photo.avatar_badge_image, student.token);
  assert.equal(badge.out.readUInt32BE(16), 96);
  await json(peerRow, peer.token, 'PATCH', { avatar: '' });
  await json(photoPath, student.token, 'GET', undefined, 404); // старый файл не доступен даже из кэша
  await json(photoPath + '?original=1', student.token, 'GET', undefined, 404);

  await patch('lessons', lesson.id, { hidden_from_students: true });
  await json(path, student.token, 'GET', undefined, 404);
  await json(photoPath, student.token, 'GET', undefined, 404);
  await json(photoPath + '?original=1', student.token, 'GET', undefined, 404);
  await patch('lessons', lesson.id, { hidden_from_students: false, status: 'cancelled' });
  await json(path, student.token, 'GET', undefined, 404);
  await patch('lessons', lesson.id, { status: 'planned' });
  await patch('teaching_groups', lesson.group, { student_schedule: false });
  await json(path, student.token, 'GET', undefined, 404);
  await patch('teaching_groups', lesson.group, { student_schedule: true, archived: true });
  await json(path, student.token, 'GET', undefined, 404);
  await patch('teaching_groups', lesson.group, { archived: false });

  assert.equal((await json(coursePath, student.token)).students.length, 2);
  await json(coursePath, outsider.token);
  await json(coursePath, peer.token, 'GET', undefined, 404);
  const courseMembership = (await all('course_members')).find(row => row.student === student.record.id);
  await patch('course_members', courseMembership.id, { active: false });
  await json(coursePath, student.token, 'GET', undefined, 404);
  await patch('teaching_groups', course.group, { completed: true });
  await json(coursePath, outsider.token, 'GET', undefined, 404);

  const membership = (await all('group_memberships')).find(row => row.group === lesson.group && row.student === peer.record.id);
  await patch('group_memberships', membership.id, { status: 'left' });
  await json(path, peer.token, 'GET', undefined, 404);
  assert(!(await json(path, student.token)).students.some(row => row.id === peer.record.id));
  console.log('Одноклассники: ' + checks + ' HTTP-проверок пройдено');
} catch (error) {
  console.error(logs.split('\n').filter(line => !line.includes('/#/pbinstal/')).slice(-25).join('\n'));
  throw error;
} finally {
  if (server.pid && server.exitCode === null) { server.kill(); await once(server, 'exit'); }
  await rm(dir, { recursive: true, force: true });
}
