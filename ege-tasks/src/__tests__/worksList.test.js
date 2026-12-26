// @vitest-environment node
// Список работ одним SQL (v3.9.620): хук works_list_lib.js, разбор ответа и
// запасной путь клиента, поиск работ по коду задачи.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRequire } from 'node:module';
import { worksApi, worksFromRows } from '../shared/services/pb/works.js';
import { pb } from '../shared/services/pb/client.js';

const require = createRequire(import.meta.url);
const lib = require('../../../pocketbase/pb_hooks/works_list_lib.js');
const { DatabaseSync } = require('node:sqlite');

const WORKS = [
  { id: 'w1', title: 'Логарифмы', owner: 't1', topic: 'a', created: '2026-12-01 10:00:00.000Z', archived: 0, is_pinned: 1, class: 11, folder: 'ЕГЭ', folder_path: '["ЕГЭ","СР"]', class_marker: '{"groupId":"g1","label":"11 Б"}', show_open: 1, show_groups: '["g1"]' },
  { id: 'w2', title: 'Векторы', owner: 't1', topic: '', created: '2026-12-03 10:00:00.000Z', archived: 1, folder_path: '', class_marker: null, show_groups: '' },
  { id: 'w3', title: 'Чужая', owner: 't2', topic: 'b', created: '2026-12-02 10:00:00.000Z', archived: 0, folder_path: 'null', class_marker: '{"label":"тайная"}', show_groups: '[]' },
  { id: 'w4', title: 'Ничья', owner: '', topic: '', created: '2026-11-01 10:00:00.000Z', archived: 0, folder_path: null, class_marker: null, show_groups: '[]' },
];
const TOPICS = [
  { id: 'a', title: 'Логарифмы', ege_number: 7, archived: 0, order: 1, exam_type: 'ege_profile' },
  { id: 'b', title: 'Тема чужой работы', ege_number: 0, archived: 0, order: 2, exam_type: '' },
];

function hookAnswer(auth) {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE works (${lib.FIELDS.map(f => `"${f}"`).join(',')}, import_meta, original_files);
    CREATE TABLE topics (${lib.TOPIC_FIELDS.map(f => `"${f}"`).join(',')});`);
  const insert = (table, rows) => rows.forEach((row) => {
    const keys = Object.keys(row);
    db.prepare(`INSERT INTO ${table} (${keys.map(k => `"${k}"`).join(',')}) VALUES (${keys.map(() => '?').join(',')})`)
      .run(...Object.values(row));
  });
  insert('works', WORKS);
  insert('topics', TOPICS);
  // Заглушка PocketBase: {:name} → :name, .one(row) кладёт колонку data.
  globalThis.DynamicModel = function DynamicModel(shape) { Object.assign(this, shape); };
  const app = {
    db: () => ({
      newQuery: sql => ({
        bind: params => ({
          one: (row) => { row.data = db.prepare(sql.replace(/\{:(\w+)\}/g, ':$1')).get(params).data; },
        }),
      }),
    }),
  };
  return JSON.parse(lib.list(app, { id: auth.id, getString: () => auth.role }));
}

afterEach(() => { vi.restoreAllMocks(); delete globalThis.DynamicModel; });

describe('хук /api/lemma/works', () => {
  it('учителю — только свои работы, новые сверху, в виде записей коллекции', () => {
    const works = worksFromRows(hookAnswer({ id: 't1', role: 'editor' }));
    expect(works.map(w => w.id)).toEqual(['w2', 'w1']);
    expect(works[1]).toMatchObject({
      title: 'Логарифмы', class: 11, archived: false, is_pinned: true, show_open: true,
      folder_path: ['ЕГЭ', 'СР'], class_marker: { groupId: 'g1', label: '11 Б' }, show_groups: ['g1'],
      expand: { topic: { id: 'a', title: 'Логарифмы', ege_number: 7, archived: false } },
    });
    expect(works[0]).toMatchObject({ archived: true, folder_path: null, class_marker: null, show_groups: [] });
    expect(works[0].expand).toBeUndefined();
  });

  it('темы и личные метки чужих работ учителю не уходят, суперадмину — всё', () => {
    expect(JSON.stringify(hookAnswer({ id: 't1', role: 'editor' }))).not.toMatch(/чужой|тайная|Ничья/);
    expect(worksFromRows(hookAnswer({ id: 'x', role: 'superadmin' })).map(w => w.id)).toEqual(['w2', 'w3', 'w1', 'w4']);
  });

  it('ответ неожиданного вида не принимается за пустой список', () => {
    expect(worksFromRows(null)).toBeNull();
    expect(worksFromRows({ fields: ['title'], rows: [] })).toBeNull();
    expect(worksFromRows({ fields: ['id'], rows: [] })).toEqual([]);
  });
});

describe('api.getWorks', () => {
  const answer = {
    fields: ['id', 'title', 'topic', 'created', 'archived'],
    rows: [['w1', 'Логарифмы', 'a', '2', 0], ['w2', 'Векторы', '', '1', 1]],
  };

  it('отбирает по архиву, теме и названию без нового запроса коллекции', async () => {
    vi.spyOn(pb, 'send').mockResolvedValue(answer);
    const collection = vi.spyOn(pb, 'collection');
    const ids = async options => (await worksApi.getWorks(options)).map(w => w.id);
    expect(await ids()).toEqual(['w1']);
    expect(await ids({ archived: true })).toEqual(['w2']);
    expect(await ids({ includeArchived: true })).toEqual(['w1', 'w2']);
    expect(await ids({ includeArchived: true, search: 'вект' })).toEqual(['w2']);
    expect(await ids({ topic: 'a' })).toEqual(['w1']);
    expect(collection).not.toHaveBeenCalled();
  });

  it('без хука читает коллекцию, при сбое связи и потере входа — ошибка, а не пустой список', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const getFullList = vi.fn().mockResolvedValue([{ id: 'old' }]);
    vi.spyOn(pb, 'collection').mockReturnValue({ getFullList });
    const send = vi.spyOn(pb, 'send');
    send.mockRejectedValue(Object.assign(new Error('нет ручки'), { status: 404 }));
    expect(await worksApi.getWorks({ strict: true })).toEqual([{ id: 'old' }]);
    for (const status of [0, 401]) {
      send.mockRejectedValue(Object.assign(new Error('сбой'), { status }));
      await expect(worksApi.getWorks({ strict: true })).rejects.toThrow('сбой');
    }
    expect(await worksApi.getWorks()).toEqual([]);
    expect(getFullList).toHaveBeenCalledTimes(1);
  });
});

describe('api.findWorksByTaskCode', () => {
  it('ищет по коду и прежнему коду, похожие номера не путает', async () => {
    const lists = {
      tasks: vi.fn().mockResolvedValue([
        { id: 'k1', code: 'П12-100', old_codes: [] },
        { id: 'k2', code: 'Б5-001', old_codes: ['П12-1000'] },
      ]),
      variants: vi.fn().mockResolvedValue([{ work: 'w1' }, { work: 'w1' }, { work: 'w2' }]),
    };
    vi.spyOn(pb, 'collection').mockImplementation(name => ({ getFullList: lists[name] }));
    expect(await worksApi.findWorksByTaskCode('п12 100')).toEqual({ taskIds: ['k1'], workIds: ['w1', 'w2'] });
    expect(lists.variants.mock.calls[0][0].filter).toBe('tasks ~ "k1"');
    for (const text of ['Логарифмы', 'п12', '11 класс', '']) {
      expect(await worksApi.findWorksByTaskCode(text)).toBeNull();
    }
  });
});
