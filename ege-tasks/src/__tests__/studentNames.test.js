// Аудит 02.01.2027: имена учеников не уходят в названиях работ без входа
// учителя. Имена выдуманные. Второй блок — настоящий PocketBase с этим хуком
// (нужен локальный pocketbase 0.36.x в PATH).
import { execFileSync, spawn } from 'node:child_process';
import { mkdtemp, mkdir, copyFile, writeFile, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const HOOKS = resolve(process.cwd(), '../pocketbase/pb_hooks');
const { buildIndex, redactNames } = createRequire(import.meta.url)(join(HOOKS, 'student_names_lib.js'));

const NAMES = ['Тестова Анна', 'Примеров Пётр Ильич', 'Образцова-Белая Софья (2)', 'Макет'];
const index = buildIndex(NAMES);

describe('redactNames', () => {
  it.each([
    ['Личная работа · Тестова Анна · Этап 2', 'Этап 2'],
    ['Личная работа · Кто-то Другой', 'Личная работа'],
    ['11 БАЗА. Каникулярное ДЗ — Тестова Анна', '11 БАЗА. Каникулярное ДЗ'],
    ['11 БАЗА. Каникулярное ДЗ — Анна Тестова', '11 БАЗА. Каникулярное ДЗ'],
    ['11 БАЗА. Каникулярное ДЗ — Тестова Мария', '11 БАЗА. Каникулярное ДЗ'],
    ['Работа над ошибками · Примеров Петр Ильич · №7', 'Работа над ошибками · №7'],
    ['Вариант ЕГЭ 7 апреля (Примеров Пётр)', 'Вариант ЕГЭ 7 апреля'],
    ['ВН-1 занятие 1 (Макет)', 'ВН-1 занятие 1'],
    ['Тестова и Примеров 11 марта призма', '11 марта призма'],
    ['Тестова и Полина 11 марта призма', '11 марта призма'],
    ['14 мая Образцова-Белая', '14 мая'],
    ['Тестова', 'Работа'],
  ])('%s → %s', (title, expected) => {
    expect(redactNames(title, index)).toBe(expected);
  });

  it.each([
    'Самостоятельная работа №3 — Логарифмы',
    'макет, макетный и макеты',
    'Теорема Виета · 10 класс',
    'Софья Ковалевская',
    '27 ноября Устный счёт от Примеров: степени',
    '',
  ])('«%s» не меняется', (title) => {
    expect(redactNames(title, index)).toBe(title);
  });
});

let available = false;
try { available = /0\.36\./.test(execFileSync('pocketbase', ['--version'], { encoding: 'utf8' })); } catch { /* необязательная зависимость */ }

describe.skipIf(!available)('хук student_names на настоящем PocketBase', () => {
  const PASS = 'Test-only-pass-123';
  const SECRET = 'Личная работа · Тестова Анна · Этап 2';
  let directory;
  let server;
  let base;
  let logs = '';

  const get = async (path, token) => {
    const response = await fetch(`${base}/api/collections/${path}`, { headers: token ? { Authorization: token } : {} });
    return response.json();
  };
  const login = async (collection, email) => (await (await fetch(`${base}/api/collections/${collection}/auth-with-password`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ identity: email, password: PASS }),
  })).json()).token;

  beforeAll(async () => {
    directory = await mkdtemp(join(tmpdir(), 'lemma-student-names-'));
    await mkdir(join(directory, 'migrations'));
    await mkdir(join(directory, 'hooks'));
    for (const name of ['student_names.pb.js', 'student_names_lib.js']) {
      await copyFile(join(HOOKS, name), join(directory, 'hooks', name));
    }
    await writeFile(join(directory, 'migrations', '1700000000_fixture.js'), `
migrate((app) => {
  const T = '@request.auth.collectionName = "teachers"';
  const text = (name) => ({ name, type: 'text' });
  const make = (name, type, fields, listRule, viewRule) => {
    const c = new Collection({ name, type, fields, listRule, viewRule });
    if (name === 'works') c.updateRule = T;
    app.save(c);
    return c;
  };
  const row = (c, values, password) => {
    const r = new Record(c);
    r.load(values);
    if (password) r.setPassword(password);
    app.save(r);
    return r;
  };
  const teachers = make('teachers', 'auth', [text('name')], T, T);
  const students = make('students', 'auth', [text('name')], T, T);
  const works = make('works', 'base', [text('title'), text('source')], T, '');
  const one = (name, c) => ({ name, type: 'relation', collectionId: c.id, maxSelect: 1 });
  const variants = make('variants', 'base', [one('work', works)], '', '');
  const sessions = make('work_sessions', 'base', [text('student_title'), one('work', works)], T, '');
  row(teachers, { email: 't@example.test', name: 'Учитель' }, '${PASS}');
  row(students, { email: 's@example.test', name: 'Тестова Анна' }, '${PASS}');
  const work = row(works, { id: 'work00000000001', title: '${SECRET}' });
  row(variants, { work: work.id });
  row(sessions, { work: work.id, student_title: 'ДЗ — Тестова Анна' });
});`);
    const port = await new Promise((done) => {
      const probe = createServer().listen(0, '127.0.0.1', () => { const { port: p } = probe.address(); probe.close(() => done(p)); });
    });
    base = `http://127.0.0.1:${port}`;
    server = spawn('pocketbase', ['serve', `--http=127.0.0.1:${port}`, `--dir=${join(directory, 'data')}`,
      `--migrationsDir=${join(directory, 'migrations')}`, `--hooksDir=${join(directory, 'hooks')}`]);
    server.stdout.on('data', (d) => { logs += d; });
    server.stderr.on('data', (d) => { logs += d; });
    for (let i = 0; i < 100; i += 1) {
      try { if ((await fetch(`${base}/api/health`)).ok) return; } catch { /* ещё поднимается */ }
      await new Promise((r) => { setTimeout(r, 100); });
    }
    throw new Error(`PocketBase не поднялся: ${logs}`);
  }, 30000);

  afterAll(async () => {
    server?.kill();
    if (directory) await rm(directory, { recursive: true, force: true });
  });

  const EXPAND = 'variants/records?expand=work,work.work_sessions_via_work';
  const read = async (token) => {
    const list = await get(EXPAND, token);
    const work = list.items[0].expand.work;
    return { work: work.title, session: work.expand.work_sessions_via_work[0].student_title };
  };

  it('гость и ученик видят название без имени — и списком, и по id', async () => {
    const student = await login('students', 's@example.test');
    for (const token of [undefined, student]) {
      expect(await read(token)).toEqual({ work: 'Этап 2', session: 'ДЗ' });
      expect((await get('works/records/work00000000001', token)).title).toBe('Этап 2');
    }
  });

  it('учитель видит полное название, правка и чужое чтение его не портят', async () => {
    const teacher = await login('teachers', 't@example.test');
    expect(await read(teacher)).toEqual({ work: SECRET, session: 'ДЗ — Тестова Анна' });
    const response = await fetch(`${base}/api/collections/works/records/work00000000001`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: teacher }, body: '{"source":"x"}',
    });
    expect((await response.json()).title).toBe(SECRET);
    await read();
    expect((await get('works/records/work00000000001', teacher)).title).toBe(SECRET);
  });
});
