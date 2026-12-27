import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../services/pocketbase';
import { pb } from '../shared/services/pb/client';

// Копия задачи и «где стоит»: на подставленном PocketBase, без сети.
const task = {
  id: 't1', code: 'П13-001', topic: 'top', subtopic: ['s'], tags: [], difficulty: '3', answer: 'б) 5', solution_md: '',
  statement_md: 'Рисунок ![image](https://srv/api/files/task_images/i1/a.png)', criteria_md: 'К', max_score: 2, exam_part: 2,
  sdamgia_id: '77', sdamgia_url: 'https://ege.sdamgia.ru/problem?id=77', context: 'c1', image: 'p.png', has_image: true,
  collectionId: 'tasks', collectionName: 'tasks',
};
let db;
const stub = (name) => (db[name] ||= {
  getFullList: vi.fn(async () => []), getList: vi.fn(async () => ({ totalItems: 0 })),
  create: vi.fn(async (data) => ({ id: 'new', code: 'П13-002', ...data })), update: vi.fn(async (id, data) => ({ id, code: 'П13-002', ...data })),
});

beforeEach(() => {
  db = {};
  vi.spyOn(pb, 'collection').mockImplementation(stub);
  stub('task_images').getFullList.mockResolvedValue([{ id: 'i1', role: 'condition', order: 1, file: 'a.png', sdamgia_file_id: '9', collectionId: 'task_images', collectionName: 'task_images' }]);
  stub('task_images').create.mockResolvedValue({ id: 'i2', file: 'b.png' });
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, blob: async () => new Blob(['x'], { type: 'image/png' }) })));
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });
const created = () => db.tasks.create.mock.calls[0][0];

describe('copyTask', () => {
  it('переносит содержимое и рисунки, а код, номер «Решу» и сюжет — нет', async () => {
    const { task: copy, lost } = await api.copyTask(task, { answer: '7' });
    expect(created()).toMatchObject({ answer: '7', criteria_md: 'К', max_score: 2, exam_part: 2, has_image: true, image: expect.any(File) });
    for (const key of ['id', 'code', 'sdamgia_id', 'sdamgia_url', 'context']) expect(created()).not.toHaveProperty(key);
    expect(lost).toBe(0);
    expect(db.task_images.create.mock.calls[0][0].get('task')).toBe('new');
    // Ссылка в тексте ведёт на свой файл: прежнюю задачу можно удалить.
    expect(copy.statement_md).toBe('Рисунок ![image](https://srv/api/files/task_images/i2/b.png)');
  });

  it('рисунок убрали или заменили — прежний файл не тянет', async () => {
    await api.copyTask(task, { image: null, image_url: '', has_image: false });
    expect(created()).not.toHaveProperty('image');
    expect(created().has_image).toBe(false);
    expect(fetch).toHaveBeenCalledTimes(1); // только task_images
  });

  it('рисунки не скачались — задача не создаётся', async () => {
    fetch.mockResolvedValue({ ok: false, status: 502 });
    await expect(api.copyTask(task)).rejects.toMatchObject({ userText: expect.stringMatching(/копия не создана/) });
    expect(db.tasks?.create).toBeUndefined();
  });

  it('задача создана, а рисунок не лёг — говорит об этом, а не падает', async () => {
    db.task_images.create.mockRejectedValue(new Error('x'));
    expect(await api.copyTask(task)).toMatchObject({ lost: 1, task: { id: 'new' } });
  });
});

describe('getTaskStanding', () => {
  it('работы с вариантами, чужие — числом, решаемость двумя счётами', async () => {
    stub('variants').getFullList.mockResolvedValue([{ work: 'w1', number: 2 }, { work: 'w1', number: 1 }, { work: 'w2', number: 1 }, { work: 'hid', number: 1 }]);
    stub('works').getFullList.mockResolvedValue([{ id: 'w1', title: 'Старая', created: '2026-01-01' }, { id: 'w2', title: 'Новая', created: '2026-02-01' }]);
    stub('attempt_answers').getList.mockImplementation(async (_, __, { filter }) => ({ totalItems: filter.includes('is_correct') ? 6 : 10 }));
    stub('ext_journal_task_results').getList.mockImplementation(async (_, __, { filter }) => ({ totalItems: filter.includes('is_correct') ? 1 : 4 }));
    const standing = await api.getTaskStanding(task);
    expect(standing.works.map(({ id, variants }) => [id, variants])).toEqual([['w2', [1]], ['w1', [1, 2]]]);
    expect(standing).toMatchObject({ hidden: 1, own: { c: 6, n: 10 }, reshu: { c: 1, n: 4 } });
  });

  it('сбой чтения — ошибка, а не «нигде»', async () => {
    stub('variants').getFullList.mockRejectedValue(new Error('x'));
    await expect(api.getTaskStanding(task)).rejects.toThrow();
  });
});
