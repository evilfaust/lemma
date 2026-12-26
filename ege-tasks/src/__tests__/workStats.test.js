// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import { fateFromRows, statsFromRecords, statsFromRows } from '../utils/workStats';

const require = createRequire(import.meta.url);
const lib = require('../../../pocketbase/pb_hooks/work_stats_lib.js');
const { DatabaseSync } = require('node:sqlite');

const ID = (n) => `w${String(n).padStart(14, '0')}`;
const SID = (n) => `s${String(n).padStart(14, '0')}`;

// Тот же набор данных для SQL хука и для запасного пути клиента.
const WORKS = [
  { id: ID(1), owner: 't1' },
  { id: ID(2), owner: 't1' },
  { id: ID(3), owner: 't2' }, // чужая
  { id: ID(4), owner: '' }, // ничья (легаси)
  { id: ID(5), owner: 't1' }, // без выдач
];
const SESSIONS = [
  { id: SID(1), work: ID(1), created: '2026-12-01 10:00:00.000Z', is_open: 0 },
  { id: SID(2), work: ID(1), created: '2026-12-05 10:00:00.000Z', is_open: 1 },
  { id: SID(3), work: ID(2), created: '2026-11-01 10:00:00.000Z', is_open: 0 },
  { id: SID(4), work: ID(3), created: '2026-11-01 10:00:00.000Z', is_open: 1 },
  { id: SID(5), work: ID(4), created: '2026-11-02 10:00:00.000Z', is_open: 0 },
];
const ATTEMPTS = [
  { id: 'a1', session: SID(1), score: 3, total: 5 },
  { id: 'a2', session: SID(2), score: 5, total: 5 },
  { id: 'a3', session: SID(2), score: 0, total: 5 },
  { id: 'a4', session: SID(4), score: 1, total: 1 },
  { id: 'a5', session: SID(5), score: 2, total: 4 },
];

function database() {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE works (id TEXT PRIMARY KEY, owner TEXT DEFAULT '' NOT NULL);
    CREATE TABLE work_sessions (id TEXT PRIMARY KEY, work TEXT DEFAULT '' NOT NULL,
      created TEXT DEFAULT '' NOT NULL, is_open BOOLEAN DEFAULT FALSE NOT NULL);
    CREATE TABLE attempts (id TEXT PRIMARY KEY, session TEXT DEFAULT '' NOT NULL,
      score NUMERIC DEFAULT 0 NOT NULL, total NUMERIC DEFAULT 0 NOT NULL);
    CREATE INDEX idx_work_sessions_work ON work_sessions (work);
    CREATE INDEX idx_attempts_session ON attempts (session);
  `);
  const insert = (table, rows) => {
    for (const row of rows) {
      const keys = Object.keys(row);
      db.prepare(`INSERT INTO ${table} (${keys.join(',')}) VALUES (${keys.map(k => ':' + k).join(',')})`).run(row);
    }
  };
  insert('works', WORKS);
  insert('work_sessions', SESSIONS);
  insert('attempts', ATTEMPTS);
  return db;
}

// Плейсхолдеры PocketBase {:name} → :name для node:sqlite.
function runHookSql(db, params) {
  const sql = lib.STATS_SQL.replace(/\{:(\w+)\}/g, ':$1');
  const { data } = db.prepare(sql).get(params);
  return JSON.parse(data);
}

describe('SQL хука work-stats', () => {
  const allIds = JSON.stringify(WORKS.map(w => w.id));

  it('считает выдачи, последнюю выдачу и попытки по работе', () => {
    const rows = runHookSql(database(), { ids: allIds, me: 't1', all: 0 });
    const stats = statsFromRows(rows);
    expect(stats[ID(1)]).toEqual({
      sessions: 2, attempts: 3, totalScore: 8, totalMax: 15, avgScore: 53,
      session: { id: SID(2), is_open: true },
    });
    expect(stats[ID(2)]).toEqual({
      sessions: 1, attempts: 0, totalScore: 0, totalMax: 0, avgScore: null,
      session: { id: SID(3), is_open: false },
    });
    expect(stats[ID(5)]).toBeUndefined(); // выдач нет — строки нет
  });

  it('учителю — свои и ничьи работы, чужие не видны', () => {
    const stats = statsFromRows(runHookSql(database(), { ids: allIds, me: 't1', all: 0 }));
    expect(Object.keys(stats).sort()).toEqual([ID(1), ID(2), ID(4)]);
  });

  it('суперадмину — все работы', () => {
    const stats = statsFromRows(runHookSql(database(), { ids: allIds, me: 'admin', all: 1 }));
    expect(Object.keys(stats).sort()).toEqual([ID(1), ID(2), ID(3), ID(4)]);
  });

  it('только запрошенные работы, повторы id не задваивают счёт', () => {
    const ids = JSON.stringify([ID(1), ID(1)]);
    const stats = statsFromRows(runHookSql(database(), { ids, me: 't1', all: 0 }));
    expect(Object.keys(stats)).toEqual([ID(1)]);
    expect(stats[ID(1)].attempts).toBe(3);
  });

  it('пустой список — пустой массив', () => {
    expect(runHookSql(database(), { ids: '[]', me: 't1', all: 0 })).toEqual([]);
  });

  it('совпадает с запасным путём клиента', () => {
    const fromSql = statsFromRows(runHookSql(database(), { ids: allIds, me: 'admin', all: 1 }));
    const fromRecords = statsFromRecords(
      SESSIONS.map(s => ({ ...s, is_open: Boolean(s.is_open) })),
      ATTEMPTS,
    );
    expect(fromSql).toEqual(fromRecords);
  });
});

describe('cleanIds хука', () => {
  it('отбрасывает мусор и повторы', () => {
    expect(lib.cleanIds([ID(1), 'bad"; drop', ID(1), 42, ID(2)])).toEqual([ID(1), ID(2)]);
  });
});

describe('utils/workStats', () => {
  it('statsFromRecords: последняя выдача — по дате создания, не по порядку', () => {
    const stats = statsFromRecords([
      { id: 'b', work: 'w', created: '2026-12-05', is_open: false },
      { id: 'a', work: 'w', created: '2026-12-01', is_open: true },
    ], []);
    expect(stats.w.session).toEqual({ id: 'b', is_open: false });
    expect(stats.w.sessions).toBe(2);
  });

  it('statsFromRecords: попытки чужих выдач и пустые баллы', () => {
    const stats = statsFromRecords(
      [{ id: 's', work: 'w', created: '1', is_open: true }],
      [{ session: 's', score: null, total: 4 }, { session: 'x', score: 5, total: 5 }],
    );
    expect(stats.w).toMatchObject({ attempts: 1, totalScore: 0, totalMax: 4, avgScore: 0 });
  });
});

// «Судьба» работы (v3.9.621): уроки, сдавшие, программы, варианты.
function fateDatabase() {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE works (id TEXT PRIMARY KEY, owner TEXT DEFAULT '');
    CREATE TABLE variants (id TEXT PRIMARY KEY, work TEXT, tasks JSON);
    CREATE TABLE work_sessions (id TEXT PRIMARY KEY, work TEXT DEFAULT '');
    CREATE TABLE attempts (id TEXT PRIMARY KEY, session TEXT, student TEXT DEFAULT '', student_name TEXT DEFAULT '',
      status TEXT, score NUMERIC DEFAULT 0, total NUMERIC DEFAULT 0);
    CREATE TABLE teaching_groups (id TEXT PRIMARY KEY, name TEXT, co_teachers JSON);
    CREATE TABLE lessons (id TEXT PRIMARY KEY, owner TEXT DEFAULT '', "group" TEXT DEFAULT '', status TEXT DEFAULT 'planned',
      date_plan TEXT DEFAULT '', date_fact TEXT DEFAULT '', materials JSON, shared_with JSON);
    CREATE TABLE study_programs (id TEXT PRIMARY KEY, student TEXT DEFAULT '');
    CREATE TABLE study_program_items (id TEXT PRIMARY KEY, program TEXT, session TEXT DEFAULT '', params JSON);
  `);
  const add = (table, rows) => rows.forEach((row) => {
    const keys = Object.keys(row);
    db.prepare(`INSERT INTO ${table} (${keys.map(k => `"${k}"`).join(',')}) VALUES (${keys.map(() => '?').join(',')})`)
      .run(...Object.values(row).map(v => (v && typeof v === 'object' ? JSON.stringify(v) : v)));
  });
  add('works', WORKS);
  add('work_sessions', SESSIONS.map(({ id, work }) => ({ id, work })));
  add('variants', [
    { id: 'v1', work: ID(1), tasks: ['a', 'b', 'c'] }, { id: 'v2', work: ID(1), tasks: ['a', 'b'] },
    { id: 'v3', work: ID(5), tasks: 'не json' },
  ]);
  add('attempts', [
    // Аня сдала дважды — это один сдавший ученик, Боря только начал, гость сдал.
    { id: 'a1', session: SID(1), student: 'anya', status: 'submitted', score: 2, total: 5 },
    { id: 'a2', session: SID(2), student: 'anya', status: 'submitted', score: 4, total: 5 },
    { id: 'a3', session: SID(2), student: 'borya', status: 'started', total: 5 },
    { id: 'a4', session: SID(2), student_name: 'Гость', status: 'submitted', score: 5, total: 5 },
  ]);
  add('teaching_groups', [{ id: 'g1', name: '10 БАЗА', co_teachers: ['t9'] }, { id: 'g2', name: '11 БАЗА', co_teachers: [] }]);
  const material = (id, extra) => ({ type: 'work', id, ...extra });
  add('lessons', [
    { id: 'l1', owner: 't1', group: 'g1', date_plan: '2026-12-01', materials: [material(ID(1), { deliver: 'online' })] },
    // Перенесли: важен фактический день. Работа стоит в уроке дважды — урок один.
    { id: 'l2', owner: 't1', group: 'g2', date_plan: '2026-12-02', date_fact: '2026-12-09', materials: [material(ID(1), { deliver: 'paper' }), { type: 'work_view', id: ID(1) }] },
    { id: 'l3', owner: 't1', group: 'g2', date_plan: '2026-12-20', status: 'cancelled', materials: [material(ID(1), {})] },
    // Старый урок хранит выдачу; чужие и битые материалы.
    { id: 'l4', owner: 't1', date_plan: '2026-11-05', materials: [{ type: 'session', id: SID(3) }, 'мусор', { type: 'work' }] },
    { id: 'l5', owner: 't2', group: 'g1', date_plan: '2026-12-15', materials: [material(ID(5), { deliver: 'show' })] },
    { id: 'l6', owner: 't1', date_plan: '2026-12-16', materials: '{oops' },
  ]);
  add('study_programs', [{ id: 'p1', student: 'anya' }, { id: 'p2', student: 'borya' }]);
  add('study_program_items', [
    { id: 'i1', program: 'p1', session: SID(5), params: {} },
    { id: 'i2', program: 'p1', params: { workId: ID(2) } },
    { id: 'i3', program: 'p2', params: { workId: ID(2) } },
    { id: 'i4', program: 'p2', params: '' },
  ]);
  return db;
}

describe('SQL судьбы работ', () => {
  const read = (me, all = 0) => {
    const sql = lib.FATE_SQL.replace(/\{:(\w+)\}/g, ':$1');
    const { data } = fateDatabase().prepare(sql).get({ ids: JSON.stringify(WORKS.map(w => w.id)), me, all });
    return fateFromRows(lib.FATE_FIELDS, JSON.parse(data));
  };

  it('уроки, сдавшие ученики, варианты; отменённый урок не считается', () => {
    expect(read('t1')[ID(1)]).toEqual({
      work: ID(1), variants: 2, tasks_min: 2, tasks_max: 3,
      done: 2, started: 1, score: 11, max: 15,
      lessons: 2, last_at: '2026-12-09', last_group: '11 БАЗА', last_deliver: 'show', show: 1,
      programs: 0, students: 0,
    });
  });

  it('старый урок с выдачей, каникулярные программы — по выдаче и по работе', () => {
    const fate = read('t1');
    expect(fate[ID(2)]).toMatchObject({ lessons: 1, last_at: '2026-11-05', last_deliver: 'online', programs: 2, students: 2 });
    expect(fate[ID(4)]).toMatchObject({ lessons: 0, programs: 1, students: 1 });
  });

  it('строка есть и у работы, которую никому не давали; битый JSON не роняет запрос', () => {
    expect(read('t1')[ID(5)]).toMatchObject({ variants: 1, tasks_max: 0, lessons: 0, done: 0, started: 0, programs: 0 });
  });

  it('чужие работы и уроки не видны; второй учитель класса видит урок', () => {
    expect(Object.keys(read('t1')).sort()).toEqual([ID(1), ID(2), ID(4), ID(5)]);
    expect(read('t2')[ID(3)]).toBeTruthy();
    expect(read('admin', 1)[ID(5)]).toMatchObject({ lessons: 1, last_deliver: 'show', show: 1 });
    expect(read('t9')[ID(4)]).toMatchObject({ lessons: 0 });
  });
});
