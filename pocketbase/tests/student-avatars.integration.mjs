// Запуск из корня: node pocketbase/tests/student-avatars.integration.mjs
// PocketBase работает только на loopback с временной синтетической БД.
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, copyFile, writeFile, rm } from 'node:fs/promises';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import net from 'node:net';

const dir = await mkdtemp(join(tmpdir(), 'lemma-avatar-'));
const migrations = join(dir, 'migrations');
const hooks = join(dir, 'hooks');
await mkdir(migrations);
await mkdir(hooks);
for (const name of ['1783500000_students_binding_rules.js', '1790200000_student_avatars.js']) {
  await copyFile(new URL('../pb_migrations/' + name, import.meta.url), join(migrations, name));
}
await copyFile(new URL('../pb_hooks/student_avatars.pb.js', import.meta.url), join(hooks, 'student_avatars.pb.js'));
await writeFile(join(migrations, '1700000000_fixture.js'), `
migrate((app) => {
  const teachers = new Collection({
    name: 'teachers', type: 'auth', fields: [{ name: 'role', type: 'text' }],
  });
  app.save(teachers);
  const students = new Collection({
    name: 'students',
    type: 'auth',
    createRule: '',
    fields: [
      { name: 'owner', type: 'relation', collectionId: teachers.id, maxSelect: 1 },
      { name: 'must_change_password', type: 'bool' },
    ],
  });
  app.save(students);
  function seed(col, name, data) {
    const record = new Record(col);
    record.set('email', name + '@example.com');
    for (const [key, value] of Object.entries(data)) record.set(key, value);
    record.setPassword('testpass123');
    app.save(record);
    return record;
  }
  const teacher = seed(teachers, 'editor', { role: 'editor' });
  seed(teachers, 'other', { role: 'editor' });
  seed(teachers, 'viewer', { role: 'viewer' });
  seed(teachers, 'admin', { role: 'superadmin' });
  seed(students, 'student', { owner: teacher.id });
  seed(students, 'peer', { owner: teacher.id });
});
`);
const listener = net.createServer();
listener.listen(0, '127.0.0.1');
await once(listener, 'listening');
const host = '127.0.0.1:' + listener.address().port;
await new Promise(resolve => listener.close(resolve));
const args = ['--dir', join(dir, 'data'), '--migrationsDir', migrations, '--hooksDir', hooks];
const server = spawn(process.env.POCKETBASE_BIN || 'pocketbase', ['serve', '--http', host, ...args], {
  stdio: ['ignore', 'pipe', 'pipe'],
});
let logs = '';
let startError;
server.on('error', error => { startError = error; });
server.stdout.on('data', chunk => { logs += chunk; });
server.stderr.on('data', chunk => { logs += chunk; });
const base = 'http://' + host;
let checks = 0;
async function req(path, auth, method = 'GET', body, status = 200) {
  const headers = {};
  if (auth) headers.Authorization = auth;
  if (body && !(body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(body);
  }
  const res = await fetch(base + path, { method, body, headers });
  const out = res.headers.get('content-type')?.includes('application/json')
    ? await res.json()
    : await res.arrayBuffer();
  assert.equal(res.status, status, `${method} ${path.split('?')[0]} ${JSON.stringify(out)}`);
  checks++;
  return out;
}
const auth = (collection, name) => req(`/api/collections/${collection}/auth-with-password`, null, 'POST', {
  identity: name + '@example.com',
  password: 'testpass123',
});
const png = new Blob([
  Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aYrQAAAAASUVORK5CYII=', 'base64'),
], { type: 'image/png' });
const form = (field, values = {}, file = png, filename = 'photo.png') => {
  const body = new FormData();
  body.append(field, file, filename);
  for (const [key, value] of Object.entries(values)) body.append(key, value);
  return body;
};
const filePath = (record, filename) => `/api/files/${record.collectionId}/${record.id}/${filename}`;
const fileToken = async who => (await req('/api/files/token', who.token, 'POST')).token;

try {
  let ready = false;
  for (let i = 0; i < 100; i++) {
    if (startError) throw startError;
    if (server.exitCode !== null) throw new Error('PocketBase не запустился');
    try { ready = (await fetch(base + '/api/health')).ok; } catch { /* Сервер ещё запускается. */ }
    if (ready) break;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  assert(ready, 'PocketBase не ответил на /api/health');
  const [editor, other, viewer, admin, student, peer] = await Promise.all([
    auth('teachers', 'editor'), auth('teachers', 'other'), auth('teachers', 'viewer'), auth('teachers', 'admin'),
    auth('students', 'student'), auth('students', 'peer'),
  ]);
  const col = '/api/collections/students/records';
  const row = col + '/' + student.record.id;
  const patch = (who, body, status) => req(row, who.token, 'PATCH', body, status);
  const signup = { email: 'new@example.com', password: 'testpass123', passwordConfirm: 'testpass123' };
  const crown = { avatar_badge: 'crown', avatar_badge_image: '' };
  const clearBadge = { avatar_badge: '', avatar_badge_image: '' };

  await req(col, null, 'POST', { ...signup, avatar_badge: 'crown' }, 403);
  await req(col, null, 'POST', form('avatar_badge_image', signup), 403);
  await req(col, null, 'POST', form('avatar', signup), 403);
  assert.equal((await req(col, null, 'POST', signup)).avatar_badge, '');
  await patch(peer, form('avatar'), 404);
  await patch(student, crown, 403);
  await patch(student, form('avatar_badge_image'), 403);
  await patch(student, form('avatar_badge_image+'), 403);
  await patch(other, crown, 404);
  await patch(viewer, crown, 404);
  await patch(editor, { avatar_badge: 'madeup' }, 400);
  assert.equal((await patch(editor, crown)).avatar_badge, 'crown');
  await patch(student, clearBadge, 403);

  await patch(student, form('avatar', {}, new Blob(['not an image']), 'fake.png'), 400);
  const oversized = new Blob([png, new Uint8Array(2 * 1024 * 1024)], { type: 'image/png' });
  await patch(student, form('avatar', {}, oversized), 400);
  const withPhoto = await patch(student, form('avatar'));
  assert.equal(withPhoto.avatar_badge, 'crown');
  assert.match(withPhoto.avatar, /\.png$/);
  const photoFile = filePath(withPhoto, withPhoto.avatar);
  await req(photoFile, null, 'GET', undefined, 404);
  await req(photoFile + '?token=' + await fileToken(peer), null, 'GET', undefined, 404);
  await req(photoFile + '?token=' + await fileToken(other), null, 'GET', undefined, 404);
  await req(photoFile + '?thumb=192x192&token=' + await fileToken(student));
  await req(photoFile + '?token=' + await fileToken(editor));

  await patch(other, form('avatar'), 404);
  await patch(viewer, { avatar: '' }, 404);
  const teacherPhoto = await patch(editor, form('avatar'));
  assert.notEqual(teacherPhoto.avatar, withPhoto.avatar);
  assert.equal(teacherPhoto.avatar_badge, 'crown');
  const teacherPhotoFile = filePath(teacherPhoto, teacherPhoto.avatar) + '?token=' + await fileToken(student);
  await req(teacherPhotoFile);
  const removedPhoto = await patch(editor, { avatar: '' });
  assert.equal(removedPhoto.avatar, '');
  assert.equal(removedPhoto.avatar_badge, 'crown');
  await req(teacherPhotoFile, null, 'GET', undefined, 404);

  await patch(editor, form('avatar_badge_image'), 400);
  const twoImages = form('avatar_badge_image', { avatar_badge: '' });
  twoImages.append('avatar', png, 'avatar.png');
  const withImage = await patch(editor, twoImages);
  assert.equal(withImage.avatar_badge, '');
  assert.match(withImage.avatar, /^avatar_.*\.png$/);
  assert.match(withImage.avatar_badge_image, /\.png$/);
  await req(filePath(withImage, withImage.avatar_badge_image) + '?token=' + await fileToken(student));
  await patch(student, { avatar_badge_image: '' }, 403);
  await patch(student, form('avatar_badge_image'), 403);
  await patch(student, { 'avatar_badge_image-': withImage.avatar_badge_image }, 403);
  const replacement = await patch(student, form('avatar'));
  assert.notEqual(replacement.avatar, withImage.avatar);
  assert.equal(replacement.avatar_badge_image, withImage.avatar_badge_image);
  assert.equal((await patch(student, { avatar: '' })).avatar, '');
  assert.equal((await patch(admin, crown)).avatar_badge, 'crown');
  assert.equal((await patch(editor, clearBadge)).avatar_badge, '');

  const studentFileToken = await fileToken(student);
  for (let i = 0; i < 10; i++) {
    await patch(editor, clearBadge);
    await patch(student, { avatar: '' });
    const [photo, badge] = await Promise.all([
      patch(student, form('avatar')),
      patch(editor, crown),
    ]);
    const final = await req(row, student.token);
    assert.equal(final.avatar, photo.avatar, 'Фотография потеряна при назначении короны');
    assert.equal(final.avatar_badge, badge.avatar_badge, 'Корона потеряна при смене фотографии');
    await req(filePath(final, final.avatar) + '?token=' + studentFileToken);
  }

  await patch(student, {
    oldPassword: 'testpass123', password: 'testpass456', passwordConfirm: 'testpass456', must_change_password: false,
  });
  console.log(`PocketBase: ${checks} HTTP-проверок пройдено`);
} catch (e) {
  console.error(logs.split('\n').filter(line => !line.includes('/#/pbinstal/')).slice(-25).join('\n'));
  throw e;
} finally {
  if (server.pid && server.exitCode === null) {
    server.kill();
    await once(server, 'exit');
  }
  await rm(dir, { recursive: true, force: true });
}
