// @vitest-environment node
import { describe, it, expect, beforeEach } from 'vitest';
import { createRequire } from 'node:module';
import { DatabaseSync } from 'node:sqlite';

const { mergeGroup, schemaFrom, norm } = createRequire(import.meta.url)('../../../pocketbase/pb_hooks/task_merge_lib.js');

const NOW = '2026-12-15 12:00:00.000Z';
const W = 'winnerxxxxxxxx1';
const L = 'loserxxxxxxxxx1';
const L2 = 'loserxxxxxxxxx2';
const OTHER = 'otherxxxxxxxxx1';

const rel = (name, multi, cascade = false) => ({ name, type: 'relation', collectionId: 'pbc_tasks', maxSelect: multi ? 999 : 1, cascadeDelete: cascade });
const COLLECTIONS = [
  { id: 'pbc_tasks', name: 'tasks', type: 'base', fields: [{ name: 'tags', type: 'relation', collectionId: 'pbc_tags', maxSelect: 999 }, { name: 'subtopic', type: 'relation', collectionId: 'pbc_sub', maxSelect: 999 }, { name: 'old_codes', type: 'json' }, { name: 'updated', type: 'autodate' }] },
  { id: 'c1', name: 'variants', type: 'base', fields: [rel('tasks', true), { name: 'order', type: 'json' }, { name: 'updated', type: 'autodate' }] },
  { id: 'c2', name: 'attempt_answers', type: 'base', fields: [rel('task', false), { name: 'updated', type: 'autodate' }] },
  { id: 'c3', name: 'listok_items', type: 'base', fields: [rel('task', false, true)] },
  { id: 'c4', name: 'task_family_members', type: 'base', fields: [rel('task', false, true)] },
  { id: 'c5', name: 'task_images', type: 'base', fields: [rel('task', false, true), { name: 'updated', type: 'autodate' }] },
  { id: 'c6', name: 'daily_test_library', type: 'base', fields: [{ name: 'snapshot', type: 'json' }] },
  { id: 'c7', name: 'qr_worksheets', type: 'base', fields: [rel('tasks', true), { name: 'custom_answers', type: 'json' }] },
  { id: 'c8', name: 'task_merges', type: 'base', fields: [{ name: 'snapshot', type: 'json' }] },
  { id: 'c9', name: 'some_view', type: 'view', fields: [rel('task', false)] },
  { id: 'c10', name: '_superusers', type: 'auth', fields: [{ name: 'x', type: 'json' }] },
];

function makeDb() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(`
    CREATE TABLE _collections (id TEXT, name TEXT, type TEXT, fields TEXT);
    CREATE TABLE tasks (id TEXT PRIMARY KEY, code TEXT DEFAULT '', old_codes TEXT DEFAULT '[]', topic TEXT DEFAULT '',
      subtopic TEXT DEFAULT '[]', tags TEXT DEFAULT '[]', difficulty INTEGER DEFAULT 1, statement_md TEXT DEFAULT '',
      answer TEXT DEFAULT '', solution_md TEXT DEFAULT '', explanation_md TEXT DEFAULT '', criteria_md TEXT DEFAULT '',
      source TEXT DEFAULT '', year INTEGER DEFAULT 0, image TEXT DEFAULT '', sdamgia_id INTEGER DEFAULT 0,
      sdamgia_url TEXT DEFAULT '', exam_part INTEGER DEFAULT 0, max_score INTEGER DEFAULT 0, context TEXT DEFAULT '',
      created TEXT DEFAULT '', updated TEXT DEFAULT '');
    CREATE TABLE variants (id TEXT PRIMARY KEY, tasks TEXT, "order" TEXT, updated TEXT DEFAULT '');
    CREATE TABLE attempt_answers (id TEXT PRIMARY KEY, attempt TEXT, task TEXT, updated TEXT DEFAULT '');
    CREATE TABLE listok_items (id TEXT PRIMARY KEY, sheet TEXT, task TEXT);
    CREATE TABLE task_family_members (id TEXT PRIMARY KEY, family TEXT, task TEXT);
    CREATE TABLE task_images (id TEXT PRIMARY KEY, task TEXT, role TEXT, "order" INTEGER, file TEXT, updated TEXT DEFAULT '');
    CREATE TABLE daily_test_library (id TEXT PRIMARY KEY, snapshot TEXT);
    CREATE TABLE qr_worksheets (id TEXT PRIMARY KEY, tasks TEXT, custom_answers TEXT);
    CREATE TABLE task_merges (id TEXT PRIMARY KEY, snapshot TEXT);
  `);
  const ins = sqlite.prepare('INSERT INTO _collections VALUES (?, ?, ?, ?)');
  for (const c of COLLECTIONS) ins.run(c.id, c.name, c.type, JSON.stringify(c.fields));
  const toNode = (sql) => sql.replace(/\{:(\w+)\}/g, ':$1');
  const bind = (sql, params = {}) => Object.fromEntries(Object.entries(params).filter(([k]) => sql.includes(`{:${k}}`)));
  const db = {
    rows(sql, params) {
      const r = sqlite.prepare(toNode(sql)).get(bind(sql, params));
      return JSON.parse(r?.data || '[]');
    },
    run(sql, params) { sqlite.prepare(toNode(sql)).run(bind(sql, params)); },
  };
  const all = (sql) => sqlite.prepare(sql).all();
  const one = (sql) => sqlite.prepare(sql).get();
  const exec = (sql) => sqlite.exec(sql);
  return { sqlite, db, all, one, exec, schema: schemaFrom(all('SELECT * FROM _collections')) };
}

function task(env, id, extra = {}) {
  const t = { statement_md: 'Найдите  $x$,\nесли $2x = 4$.', answer: '2', topic: 'topicA', code: '', ...extra };
  const cols = ['id', ...Object.keys(t)];
  env.sqlite.prepare(`INSERT INTO tasks (${cols.map((c) => `"${c}"`).join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`)
    .run(id, ...Object.values(t).map((v) => (typeof v === 'object' ? JSON.stringify(v) : v)));
}

let env;
beforeEach(() => {
  env = makeDb();
  task(env, W, { code: 'Б15-001', tags: ['tag1'], subtopic: ['sub1'], old_codes: ['A15-001'] });
  task(env, L, { code: 'Б15-152', statement_md: 'найдите $x$, если   $2x = 4$.', tags: ['tag2'], subtopic: ['sub2'],
    solution_md: 'Решение ![](https://task-ege.oipav.ru/api/files/task_images/imgsolutionxxx1/s.svg)' });
  task(env, OTHER, { code: 'Б15-200', statement_md: 'Другая задача' });
});

describe('схема ссылок на задачи', () => {
  it('находит relation на tasks и json-поля, пропуская view, системные и сами tasks', () => {
    const s = env.schema;
    expect(s.relations.map((r) => `${r.collection}.${r.field}:${r.multi ? 'm' : 's'}`).sort()).toEqual([
      'attempt_answers.task:s', 'listok_items.task:s', 'qr_worksheets.tasks:m', 'task_family_members.task:s', 'task_images.task:s', 'variants.tasks:m',
    ]);
    expect(s.json.map((j) => `${j.collection}.${j.field}`).sort()).toEqual(['daily_test_library.snapshot', 'qr_worksheets.custom_answers', 'variants.order']);
    expect(s.taskMulti).toEqual({ tags: true, subtopic: true });
  });
  it('нормализация текста как в отчёте', () => {
    expect(norm('Най­дите  $x$\n')).toBe('найдите $x$');
  });
});

describe('слияние', () => {
  it('переводит все ссылки и ответы на остающуюся, дополняет её поля', () => {
    env.exec(`
      INSERT INTO variants VALUES ('v1', '["${OTHER}","${L}"]', '[{"taskId":"${OTHER}","position":0},{"taskId":"${L}","position":1}]', '');
      INSERT INTO variants VALUES ('v2', '["${W}"]', '[{"taskId":"${W}","position":0}]', 'old');
      INSERT INTO attempt_answers VALUES ('a1', 'att1', '${L}', ''), ('a2', 'att2', '${W}', ''), ('a3', 'att3', '${OTHER}', '');
      INSERT INTO listok_items VALUES ('li1', 'sheet1', '${L}');
      INSERT INTO task_family_members VALUES ('f1', 'fam1', '${L}'), ('f2', 'fam1', '${W}'), ('f3', 'fam2', '${L}');
      INSERT INTO task_images VALUES ('imgcondwinner1', '${W}', 'condition', 0, 'c.svg', ''), ('imgcondloser01', '${L}', 'condition', 0, 'c2.svg', ''),
        ('imgsolutionxxx1', '${L}', 'solution', 0, 's.svg', '');
      INSERT INTO daily_test_library VALUES ('d1', '{"tasks":[{"id":"${L}","statement":"…"}]}');
      INSERT INTO qr_worksheets VALUES ('q1', '["${L}"]', '{"${L}":"42"}');
    `);
    const res = mergeGroup(env.db, { winner: W, losers: [L], schema: env.schema, now: NOW });

    expect(env.one(`SELECT tasks, "order", updated FROM variants WHERE id = 'v1'`)).toEqual({
      tasks: `["${OTHER}","${W}"]`, order: `[{"taskId":"${OTHER}","position":0},{"taskId":"${W}","position":1}]`, updated: NOW,
    });
    expect(env.one(`SELECT updated FROM variants WHERE id = 'v2'`).updated).toBe('old');
    expect(env.all(`SELECT id, task FROM attempt_answers ORDER BY id`)).toEqual([
      { id: 'a1', task: W }, { id: 'a2', task: W }, { id: 'a3', task: OTHER },
    ]);
    expect(env.one(`SELECT task FROM listok_items`).task).toBe(W);
    // Дубль членства в семействе снят, второе семейство переехало.
    expect(env.all(`SELECT id, family, task FROM task_family_members ORDER BY id`)).toEqual([
      { id: 'f2', family: 'fam1', task: W }, { id: 'f3', family: 'fam2', task: W },
    ]);
    expect(env.one(`SELECT snapshot FROM daily_test_library`).snapshot).toContain(W);
    expect(env.one(`SELECT tasks, custom_answers FROM qr_worksheets`)).toEqual({ tasks: `["${W}"]`, custom_answers: `{"${W}":"42"}` });

    const w = env.one(`SELECT * FROM tasks WHERE id = '${W}'`);
    expect(JSON.parse(w.old_codes)).toEqual(['A15-001', 'Б15-152']);
    expect(JSON.parse(w.tags)).toEqual(['tag1', 'tag2']);
    expect(JSON.parse(w.subtopic)).toEqual(['sub1', 'sub2']);
    expect(w.solution_md).toContain('imgsolutionxxx1');
    expect(w.updated).toBe(NOW);
    // Картинка решения ушла вместе с решением, картинка условия копии — нет.
    expect(env.all(`SELECT id, task FROM task_images ORDER BY id`)).toEqual([
      { id: 'imgcondloser01', task: L }, { id: 'imgcondwinner1', task: W }, { id: 'imgsolutionxxx1', task: W },
    ]);

    expect(res.filled).toEqual(['solution_md']);
    expect(res.movedImages).toEqual(['imgsolutionxxx1']);
    expect(res.moved).toMatchObject({ 'variants.tasks': 1, 'variants.order': 1, 'attempt_answers.task': 1, 'listok_items.task': 1,
      'task_family_members.task': 1, 'task_family_members.task:dropped': 1, 'daily_test_library.snapshot': 1, 'qr_worksheets.tasks': 1, 'qr_worksheets.custom_answers': 1 });
    expect(res.journal).toHaveLength(1);
    expect(res.journal[0]).toMatchObject({ winner: W, loser: L, loser_code: 'Б15-152' });
    expect(res.journal[0].snapshot.task.solution_md).toContain('Решение');
    expect(res.journal[0].snapshot.images.map((i) => i.id).sort()).toEqual(['imgcondloser01', 'imgsolutionxxx1']);
  });

  it('несколько копий за раз, решение остающейся не затирается', () => {
    env.exec(`UPDATE tasks SET solution_md = 'своё' WHERE id = '${W}'`);
    task(env, L2, { code: 'Б15-435', criteria_md: 'критерии' });
    env.exec(`INSERT INTO attempt_answers VALUES ('a1', 'att1', '${L}', ''), ('a2', 'att2', '${L2}', '')`);
    const res = mergeGroup(env.db, { winner: W, losers: [L, L2], schema: env.schema, now: NOW });
    const w = env.one(`SELECT * FROM tasks WHERE id = '${W}'`);
    expect(w.solution_md).toBe('своё');
    expect(w.criteria_md).toBe('критерии');
    expect(JSON.parse(w.old_codes)).toEqual(['A15-001', 'Б15-152', 'Б15-435']);
    expect(env.all(`SELECT DISTINCT task FROM attempt_answers`)).toEqual([{ task: W }]);
    expect(res.loserCodes).toEqual(['Б15-152', 'Б15-435']);
  });

  it('остающейся без картинки условия достаётся картинка копии', () => {
    env.exec(`INSERT INTO task_images VALUES ('imgcondloser01', '${L}', 'condition', 0, 'c.svg', '')`);
    const res = mergeGroup(env.db, { winner: W, losers: [L], schema: env.schema, now: NOW });
    expect(res.movedImages).toContain('imgcondloser01');
    expect(env.one(`SELECT task FROM task_images WHERE id = 'imgcondloser01'`).task).toBe(W);
  });

  it('одиночное поле связи пишется строкой', () => {
    const schema = { ...env.schema, taskMulti: { tags: true, subtopic: false } };
    mergeGroup(env.db, { winner: W, losers: [L], schema, now: NOW });
    expect(env.one(`SELECT subtopic FROM tasks WHERE id = '${W}'`).subtopic).toBe('sub1');
  });
});

describe('отказы — до любой записи', () => {
  const snapshot = () => env.all(`SELECT * FROM tasks ORDER BY id`).concat(env.all('SELECT * FROM variants'), env.all('SELECT * FROM attempt_answers'));
  const expectCode = (fn, code) => {
    let err;
    try { fn(); } catch (e) { err = e; }
    expect(err?.mergeCode).toBe(code);
    return err;
  };

  it('обе копии в одном варианте', () => {
    env.exec(`INSERT INTO variants VALUES ('v1', '["${W}","${L}"]', '[]', '')`);
    const before = snapshot();
    const err = expectCode(() => mergeGroup(env.db, { winner: W, losers: [L], schema: env.schema, now: NOW }), 'conflict');
    expect(err.details.records).toEqual([{ collection: 'variants', field: 'tasks', id: 'v1' }]);
    expect(snapshot()).toEqual(before);
  });

  it('ученик ответил на обе копии в одной попытке', () => {
    env.exec(`INSERT INTO attempt_answers VALUES ('a1', 'att1', '${L}', ''), ('a2', 'att1', '${W}', '')`);
    const err = expectCode(() => mergeGroup(env.db, { winner: W, losers: [L], schema: env.schema, now: NOW }), 'conflict');
    expect(err.details.records).toEqual([{ collection: 'attempt_answers', field: 'attempt', id: 'att1' }]);
  });

  it('текст или ответ отличается — только с force', () => {
    env.exec(`UPDATE tasks SET answer = '3' WHERE id = '${L}'`);
    expectCode(() => mergeGroup(env.db, { winner: W, losers: [L], schema: env.schema, now: NOW }), 'mismatch');
    expect(() => mergeGroup(env.db, { winner: W, losers: [L], schema: env.schema, now: NOW, force: true })).not.toThrow();
  });

  it('другая тема', () => {
    env.exec(`UPDATE tasks SET topic = 'topicB' WHERE id = '${L}'`);
    expectCode(() => mergeGroup(env.db, { winner: W, losers: [L], schema: env.schema, now: NOW }), 'topic');
  });

  it('нет задачи, повтор id, пустая группа', () => {
    expectCode(() => mergeGroup(env.db, { winner: W, losers: ['nonexistentxxx1'], schema: env.schema, now: NOW }), 'not_found');
    expectCode(() => mergeGroup(env.db, { winner: W, losers: [W], schema: env.schema, now: NOW }), 'bad_request');
    expectCode(() => mergeGroup(env.db, { winner: W, losers: [], schema: env.schema, now: NOW }), 'bad_request');
    expectCode(() => mergeGroup(env.db, { winner: W, losers: ["x' OR 1=1 --"], schema: env.schema, now: NOW }), 'bad_request');
  });

  it('картинка копии упомянута в снимке теста — группа откладывается', () => {
    env.exec(`INSERT INTO task_images VALUES ('imgcondwinner1', '${W}', 'condition', 0, 'c.svg', ''), ('imgcondloser01', '${L}', 'condition', 0, 'c2.svg', '');
      INSERT INTO daily_test_library VALUES ('d1', '{"img":"/api/files/task_images/imgcondloser01/c2.svg"}')`);
    const err = expectCode(() => mergeGroup(env.db, { winner: W, losers: [L], schema: env.schema, now: NOW }), 'image_ref');
    expect(err.details.refs).toEqual([{ collection: 'daily_test_library', field: 'snapshot', rows: 1 }]);
  });

  it('картинка условия только в записи копии — откладываем', () => {
    env.exec(`UPDATE tasks SET image = 'pic.svg' WHERE id = '${L}'`);
    expectCode(() => mergeGroup(env.db, { winner: W, losers: [L], schema: env.schema, now: NOW }), 'image_lost');
    env.exec(`UPDATE tasks SET image = 'own.svg' WHERE id = '${W}'`);
    expect(() => mergeGroup(env.db, { winner: W, losers: [L], schema: env.schema, now: NOW })).not.toThrow();
  });

  it('картинка копии упомянута в тексте другой задачи', () => {
    env.exec(`INSERT INTO task_images VALUES ('imgcondwinner1', '${W}', 'condition', 0, 'c.svg', ''), ('imgcondloser01', '${L}', 'condition', 0, 'c2.svg', '');
      UPDATE tasks SET statement_md = 'см. task_images/imgcondloser01/c2.svg' WHERE id = '${OTHER}'`);
    expectCode(() => mergeGroup(env.db, { winner: W, losers: [L], schema: env.schema, now: NOW }), 'image_ref');
  });
});
