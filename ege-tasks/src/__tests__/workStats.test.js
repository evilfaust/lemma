// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import { statsFromRecords, statsFromRows, summarizeWorkStats, emptyWorkStats } from '../utils/workStats';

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

  it('summarizeWorkStats — по видимым работам', () => {
    const works = [{ id: 'a' }, { id: 'b', archived: true }, { id: 'c' }];
    const stats = {
      a: { ...emptyWorkStats(), attempts: 2, totalScore: 3, totalMax: 4 },
      z: { ...emptyWorkStats(), attempts: 9, totalScore: 9, totalMax: 9 },
    };
    expect(summarizeWorkStats(works, stats)).toEqual({
      totalWorks: 3, activeWorks: 2, totalAttempts: 2, avgScore: 75,
    });
  });
});
