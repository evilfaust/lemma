// @vitest-environment node
// Аудит 17.12.2026 (миграция 1796400000): настоящие правила PocketBase на
// синтетической БД в temp. Атаки получают отказ, а запросы, которые шлёт фронт,
// проходят. Для запуска нужен локальный pocketbase 0.36.x в PATH.
import { execFileSync, spawn } from 'node:child_process';
import { mkdtemp, mkdir, copyFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { DatabaseSync } from 'node:sqlite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

let available = false;
try { available = /0\.36\./.test(execFileSync('pocketbase', ['--version'], { encoding: 'utf8' })); } catch { /* optional integration dependency */ }

const PASS = 'Test-only-pass-123';

describe.skipIf(!available)('аудит 17.12.2026: правила teachers, students, attempts', () => {
  let directory;
  let server;
  let base;
  let logs = '';
  const t = {};
  const s = {};
  const g = {};
  let session;
  let otherSession;

  async function request(path, method = 'GET', data, token) {
    const response = await fetch(`${base}/api/${path}`, {
      method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: token } : {}) },
      ...(data ? { body: JSON.stringify(data) } : {}),
    });
    return { status: response.status, body: response.status === 204 ? null : await response.json() };
  }
  const login = (collection, email) => request(`collections/${collection}/auth-with-password`, 'POST', { identity: email, password: PASS });
  const createAttempt = (data, token) => request('collections/attempts/records', 'POST', data, token);
  const patchAttempt = (id, data, token, device) => request(`collections/attempts/records/${id}${device ? `?device=${device}` : ''}`, 'PATCH', data, token);

  beforeAll(async () => {
    directory = await mkdtemp(join(tmpdir(), 'lemma-rules-hardening-'));
    const migrations = join(directory, 'migrations');
    await mkdir(migrations);
    await mkdir(join(directory, 'hooks'));
    // Схема и правила — как на проде 17.12.2026 до миграции (только нужные поля).
    await writeFile(join(migrations, '1700000000_fixture.js'), `
migrate((app) => {
  const T = '@request.auth.collectionName = "teachers"';
  const teachers = new Collection({ name: 'teachers', type: 'auth', fields: [
    { name: 'name', type: 'text' },
    { name: 'role', type: 'select', values: ['editor', 'viewer', 'superadmin'], maxSelect: 1 },
    { name: 'allowed_sections', type: 'json' },
    { name: 'ai_enabled', type: 'bool' },
    { name: 'feedback_examples', type: 'text' },
    { name: 'last_login', type: 'date' },
    { name: 'calendar_token', type: 'text', hidden: true },
  ] });
  teachers.listRule = T; teachers.viewRule = T;
  teachers.createRule = T + ' && @request.auth.role = "superadmin"';
  teachers.updateRule = T + ' && (id = @request.auth.id || @request.auth.role = "superadmin")';
  teachers.deleteRule = T + ' && @request.auth.role = "superadmin"';
  app.save(teachers);

  const groups = new Collection({ name: 'teaching_groups', type: 'base', fields: [{ name: 'name', type: 'text' }] });
  groups.listRule = T; groups.viewRule = T;
  app.save(groups);

  const students = new Collection({ name: 'students', type: 'auth', fields: [
    { name: 'name', type: 'text' },
    { name: 'short_name', type: 'text' },
    { name: 'teaching_group', type: 'relation', collectionId: groups.id, maxSelect: 1 },
    { name: 'owner', type: 'relation', collectionId: teachers.id, maxSelect: 1 },
    { name: 'status', type: 'text' },
    { name: 'external', type: 'bool' },
    { name: 'must_change_password', type: 'bool' },
  ] });
  const SOWN = '(owner = @request.auth.id || owner = "" || @request.auth.role = "superadmin")';
  students.listRule = T + ' && ' + SOWN;
  students.viewRule = '(' + T + ' && ' + SOWN + ') || id = @request.auth.id';
  students.createRule = '';
  students.updateRule = '(' + T + ' && @request.auth.role != "viewer" && ' + SOWN + ') || id = @request.auth.id';
  students.deleteRule = null;
  app.save(students);

  const sessions = new Collection({ name: 'work_sessions', type: 'base', fields: [{ name: 'title', type: 'text' }] });
  sessions.listRule = T; sessions.viewRule = '';
  app.save(sessions);

  const attempts = new Collection({ name: 'attempts', type: 'base', fields: [
    { name: 'session', type: 'relation', collectionId: sessions.id, maxSelect: 1 },
    { name: 'student', type: 'relation', collectionId: students.id, maxSelect: 1 },
    { name: 'student_name', type: 'text' },
    { name: 'device_id', type: 'text' },
    { name: 'status', type: 'text' },
    { name: 'score', type: 'number' },
    { name: 'total', type: 'number' },
  ] });
  const READ = T + ' || (student != "" && student = @request.auth.id) || (device_id != "" && device_id != "paper-scan" && device_id = @request.query.device)';
  attempts.listRule = READ; attempts.viewRule = READ; attempts.updateRule = READ;
  attempts.createRule = '';
  attempts.deleteRule = T + ' && @request.auth.role != "viewer"';
  app.save(attempts);

  for (const [name, role] of [['editor', 'editor'], ['other', 'editor'], ['viewer', 'viewer'], ['admin', 'superadmin']]) {
    const r = new Record(teachers);
    r.set('email', name + '@example.test'); r.set('password', '${PASS}'); r.set('role', role);
    r.set('allowed_sections', ['works']); r.set('ai_enabled', false);
    app.save(r);
  }
  for (const name of ['10А', '11Б']) { const r = new Record(groups); r.set('name', name); app.save(r); }
  for (const name of ['main', 'other']) { const r = new Record(sessions); r.set('title', name); app.save(r); }
}, () => {});
`);
    await copyFile(new URL('../../../pocketbase/pb_migrations/1796400000_rules_hardening.js', import.meta.url), join(migrations, '1796400000_rules_hardening.js'));
    const probe = createServer();
    await new Promise((resolve) => probe.listen(0, '127.0.0.1', resolve));
    const port = probe.address().port;
    await new Promise((resolve) => probe.close(resolve));
    base = `http://127.0.0.1:${port}`;
    server = spawn('pocketbase', ['serve', `--http=127.0.0.1:${port}`, `--dir=${join(directory, 'data')}`,
      `--migrationsDir=${migrations}`, `--hooksDir=${join(directory, 'hooks')}`, `--publicDir=${join(directory, 'public')}`], { stdio: ['ignore', 'pipe', 'pipe'] });
    server.stdout.on('data', (chunk) => { logs += chunk; });
    server.stderr.on('data', (chunk) => { logs += chunk; });
    let ready = false;
    for (let i = 0; i < 80; i += 1) {
      try { if ((await fetch(`${base}/api/health`)).ok) { ready = true; break; } } catch { /* startup */ }
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    if (!ready) throw new Error(`PocketBase fixture did not start: ${logs}`);

    for (const name of ['editor', 'other', 'viewer', 'admin']) {
      const result = await login('teachers', `${name}@example.test`);
      expect(result.status).toBe(200);
      t[name] = { id: result.body.record.id, token: result.body.token };
    }
    const groupList = await request('collections/teaching_groups/records?sort=name', 'GET', null, t.admin.token);
    [g.a, g.b] = groupList.body.items.map((r) => r.id);
    const sessionList = await request('collections/work_sessions/records?sort=title', 'GET', null, t.admin.token);
    [session, otherSession] = sessionList.body.items.map((r) => r.id);

    // Учеников заводит учитель — как createStudentAccount на фронте.
    for (const name of ['pupil', 'victim']) {
      const created = await request('collections/students/records', 'POST', {
        email: `${name}@example.test`, password: PASS, passwordConfirm: PASS,
        name, teaching_group: g.a, owner: t.editor.id,
      }, t.editor.token);
      expect(created.status, JSON.stringify(created.body)).toBe(200);
      const result = await login('students', `${name}@example.test`);
      s[name] = { id: result.body.record.id, token: result.body.token };
    }
  }, 20000);

  afterAll(async () => {
    if (server && server.exitCode === null) {
      await new Promise((resolve) => { server.once('exit', resolve); server.kill('SIGTERM'); });
    }
    if (directory) await rm(directory, { recursive: true, force: true });
  });

  describe('teachers', () => {
    it('viewer и editor не меняют себе роль, разделы, ИИ и логин', async () => {
      for (const who of ['viewer', 'editor']) {
        const path = `collections/teachers/records/${t[who].id}`;
        for (const data of [{ role: 'superadmin' }, { allowed_sections: ['tasks', 'works', 'admin'] },
          { ai_enabled: true }, { email: 'x@example.test' }, { name: 'Я', role: 'superadmin' }]) {
          expect((await request(path, 'PATCH', data, t[who].token)).status, `${who} ${JSON.stringify(data)}`).toBe(404);
        }
      }
      const check = await request(`collections/teachers/records/${t.viewer.id}`, 'GET', null, t.admin.token);
      expect(check.body.role).toBe('viewer');
      expect(check.body.ai_enabled).toBe(false);
    });

    it('скрытый calendar_token учитель сам не записывает (PocketBase игнорирует поле)', async () => {
      const path = `collections/teachers/records/${t.viewer.id}`;
      await request(path, 'PATCH', { calendar_token: 'chosenbyme' }, t.viewer.token);
      const db = new DatabaseSync(join(directory, 'data', 'data.db'), { readOnly: true });
      try {
        expect(db.prepare('SELECT calendar_token FROM teachers WHERE id = ?').get(t.viewer.id).calendar_token).toBe('');
      } finally { db.close(); }
    });

    it('учитель правит о себе имя, образцы отзывов, last_login и пароль', async () => {
      const path = `collections/teachers/records/${t.editor.id}`;
      expect((await request(path, 'PATCH', { name: 'Новое имя' }, t.editor.token)).status).toBe(200);
      expect((await request(path, 'PATCH', { feedback_examples: 'Образец' }, t.editor.token)).status).toBe(200);
      expect((await request(path, 'PATCH', { last_login: new Date().toISOString() }, t.editor.token)).status).toBe(200);
      const pass = await request(path, 'PATCH', { oldPassword: PASS, password: PASS, passwordConfirm: PASS }, t.editor.token);
      expect(pass.status, JSON.stringify(pass.body)).toBe(200);
      t.editor.token = (await login('teachers', 'editor@example.test')).body.token;
    });

    it('чужую запись учитель не правит, superadmin правит роль и разделы', async () => {
      expect((await request(`collections/teachers/records/${t.other.id}`, 'PATCH', { name: 'x' }, t.editor.token)).status).toBe(404);
      const result = await request(`collections/teachers/records/${t.other.id}`, 'PATCH', { role: 'viewer', allowed_sections: ['works'], ai_enabled: true }, t.admin.token);
      expect(result.status).toBe(200);
      expect(result.body.role).toBe('viewer');
    });
  });

  describe('students', () => {
    it('аноним, ученик и viewer не создают учеников', async () => {
      const data = { email: 'spam@example.test', password: PASS, passwordConfirm: PASS, teaching_group: g.a };
      for (const token of [undefined, s.pupil.token, t.viewer.token]) {
        expect((await request('collections/students/records', 'POST', data, token)).status).toBe(400);
      }
    });

    it('ученик не переводит себя в другой класс и не меняет владельца, статус, имя', async () => {
      const path = `collections/students/records/${s.pupil.id}`;
      for (const data of [{ teaching_group: g.b }, { owner: '' }, { owner: t.other.id }, { status: 'active' },
        { external: true }, { name: 'Другой' }, { short_name: 'x' }]) {
        expect((await request(path, 'PATCH', data, s.pupil.token)).status, JSON.stringify(data)).toBe(404);
      }
      const check = await request(path, 'GET', null, t.editor.token);
      expect(check.body.teaching_group).toBe(g.a);
      expect(check.body.owner).toBe(t.editor.id);
    });

    it('ученик меняет свой пароль со снятием флага; чужую запись не правит', async () => {
      const path = `collections/students/records/${s.pupil.id}`;
      const result = await request(path, 'PATCH', { oldPassword: PASS, password: PASS, passwordConfirm: PASS, must_change_password: false }, s.pupil.token);
      expect(result.status, JSON.stringify(result.body)).toBe(200);
      s.pupil.token = (await login('students', 'pupil@example.test')).body.token;
      expect((await request(`collections/students/records/${s.victim.id}`, 'PATCH', { must_change_password: false }, s.pupil.token)).status).toBe(404);
    });

    it('учитель-владелец по-прежнему правит класс и профиль ученика', async () => {
      const result = await request(`collections/students/records/${s.victim.id}`, 'PATCH', { teaching_group: g.b, name: 'Жертва', status: 'active' }, t.editor.token);
      expect(result.status).toBe(200);
      expect(result.body.teaching_group).toBe(g.b);
    });
  });

  describe('attempts', () => {
    let guest;

    it('гость не создаёт попытку от имени ученика, с меткой бланка или сразу сданную', async () => {
      const base0 = { session, student_name: 'Гость', device_id: 'dev-1', status: 'started', score: 0, total: 5 };
      expect((await createAttempt({ ...base0, student: s.victim.id })).status).toBe(400);
      expect((await createAttempt({ ...base0, device_id: 'paper-scan' })).status).toBe(400);
      expect((await createAttempt({ ...base0, status: 'submitted', score: 5 })).status).toBe(400);
      expect((await createAttempt({ ...base0, student: s.victim.id }, s.pupil.token)).status).toBe(400);
    });

    it('гость и ученик начинают попытку, как это делает фронт', async () => {
      const g1 = await createAttempt({ session, student_name: 'Гость', device_id: 'dev-1', status: 'started', score: 0, total: 5 });
      expect(g1.status, JSON.stringify(g1.body)).toBe(200);
      guest = g1.body;
      const own = await createAttempt({ session, student_name: 'pupil', device_id: 'dev-2', student: s.pupil.id, status: 'started', score: 0, total: 5 }, s.pupil.token);
      expect(own.status, JSON.stringify(own.body)).toBe(200);
    });

    it('учитель создаёт попытку с бланка за любого ученика', async () => {
      const result = await createAttempt({ session, student: s.victim.id, device_id: 'paper-scan', status: 'submitted', score: 4, total: 5 }, t.viewer.token);
      expect(result.status).toBe(200);
    });

    it('свою попытку нельзя перевесить на другого ученика, выдачу или устройство', async () => {
      expect((await patchAttempt(guest.id, { student: s.victim.id }, undefined, 'dev-1')).status).toBe(404);
      expect((await patchAttempt(guest.id, { student: s.victim.id }, s.pupil.token, 'dev-1')).status).toBe(404);
      expect((await patchAttempt(guest.id, { session: otherSession }, undefined, 'dev-1')).status).toBe(404);
      expect((await patchAttempt(guest.id, { device_id: 'dev-9' }, undefined, 'dev-1')).status).toBe(404);
    });

    it('гость сдаёт свою попытку, вошедший ученик привязывает её к себе', async () => {
      const submit = await patchAttempt(guest.id, { status: 'submitted', score: 3, total: 5, submitted_at: '' }, undefined, 'dev-1');
      expect(submit.status, JSON.stringify(submit.body)).toBe(200);
      const adopt = await patchAttempt(guest.id, { student: s.pupil.id, student_name: 'Гость' }, s.pupil.token, 'dev-1');
      expect(adopt.status, JSON.stringify(adopt.body)).toBe(200);
      expect(adopt.body.student).toBe(s.pupil.id);
      // Привязанную — уже не отдать другому, даже с того же устройства.
      expect((await patchAttempt(guest.id, { student: s.victim.id }, s.victim.token, 'dev-1')).status).toBe(404);
    });

    it('учитель правит балл и привязку любой попытки', async () => {
      const result = await patchAttempt(guest.id, { score: 4, student: s.victim.id }, t.editor.token);
      expect(result.status).toBe(200);
    });
  });
});
