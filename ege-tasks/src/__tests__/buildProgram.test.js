/**
 * Пересборка каникулярной программы (v3.9.631): сначала новое, потом старое;
 * добавленное учителем остаётся; сбой ничего не стирает.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const log = [];
let n;
const api = {};
vi.mock('../shared/services/pocketbase', () => ({ api }));
const { assembleSummerProgram } = await import('../components/workspace/summer/buildProgram');

const config = {
  startDate: '2026-12-29', endDate: '2027-01-11',
  blocks: { algebra: { enabled: true, perTopic: 2, maxTopics: 6 }, geometry: { enabled: false } },
};
const profile = [{ topicId: 't1', section: 'Алгебра', status: 'red' }];
const oldItems = [
  { id: 'auto', order: 0, session: 'sa', params: { perTopic: 4, workId: 'wa' } },
  { id: 'manual', order: 1, session: 'sm', params: { workId: 'shared' } },
];
const run = (over = {}) => assembleSummerProgram({
  student: { id: 'st', name: 'Аня' }, profile, config, group: { id: 'g', grade: 11 }, year: 2026, campaignId: 'c', ...over,
});
const deletions = () => log.filter((x) => x.startsWith('delete'));

beforeEach(() => {
  log.length = 0; n = 0;
  const rec = (name, result) => vi.fn(async (...a) => { log.push(`${name} ${typeof a[0] === 'string' ? a[0] : ''}`.trim()); return result?.(...a) ?? true; });
  Object.assign(api, {
    getStudyProgramForCampaign: vi.fn(async () => ({ id: 'p', config: { weekFiles: { 1: ['f'] } } })),
    getProgramItems: vi.fn(async () => oldItems),
    getProgramRemovalContext: vi.fn(async () => ({
      sessions: [{ id: 'sa', work: 'wa' }], linked: [{ id: 'auto', session: 'sa' }],
    })),
    getRandomTasks: vi.fn(async () => [{ id: 'k1' }, { id: 'k2' }]),
    createWork: rec('createWork', () => ({ id: `new${++n}` })),
    createVariant: rec('createVariant', () => ({ id: 'v' })),
    createSession: rec('createSession', () => ({ id: `ns${n}` })),
    createStudyProgram: rec('createProgram', (d) => ({ id: 'np', ...d })),
    updateStudyProgram: rec('updateProgram', (id, d) => ({ id, ...d })),
    createProgramItem: rec('createItem', (d) => ({ id: `ni${n}`, ...d })),
    deleteProgramItem: rec('deleteItem'),
    deleteWork: rec('deleteWork'),
    deleteSession: rec('deleteSession'),
    deleteTask: rec('deleteTask'),
  });
});

describe('assembleSummerProgram', () => {
  it('заменяет собранное, ручное оставляет, старое удаляет последним', async () => {
    const { items, kept } = await run();
    expect(kept).toBeNull();
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ order: 2, params: { workId: 'new1', ownWork: true, perTopic: 2 } });
    expect(deletions()).toEqual(['deleteItem auto', 'deleteWork wa']);
    expect(log.indexOf('deleteItem auto')).toBeGreaterThan(log.indexOf('createItem'));
    // Файлы недель, которых нет в настройках сборки, не потерялись.
    expect(api.updateStudyProgram.mock.calls[0][1].config.weekFiles).toEqual({ 1: ['f'] });
  });

  it('раскладывает по указанным этапам, а не по неделям дат', async () => {
    const { items } = await run({
      profile: ['t1', 't2', 't3'].map((topicId) => ({ topicId, section: 'Алгебра', status: 'red' })),
      weekNumbers: [2, 5],
    });
    expect(items.map((it) => it.params.week)).toEqual([2, 2, 5]);
  });

  it('нет слабых тем — программа с работами не меняется', async () => {
    const res = await run({ profile: [] });
    expect(res).toMatchObject({ kept: 'nothing-to-build', items: [] });
    expect(log).toEqual([]);
  });

  it('в банке нет задач — старое на месте', async () => {
    api.getRandomTasks = vi.fn(async () => []);
    expect((await run()).kept).toBe('nothing-to-build');
    expect(log).toEqual([]);
  });

  it('сбой чтения программы или пунктов — ничего не создаёт и не удаляет', async () => {
    api.getProgramItems = vi.fn(async (id, opts) => { if (opts?.strict) throw new Error('сеть'); return []; });
    await expect(run()).rejects.toThrow('сеть');
    api.getStudyProgramForCampaign = vi.fn(async (s, c, opts) => { if (opts?.strict) throw new Error('сеть'); return null; });
    await expect(run()).rejects.toThrow('сеть');
    expect(log).toEqual([]);
  });

  it('обрыв посреди сборки — созданное убирается, старое цело', async () => {
    api.createSession = vi.fn(async () => { throw new Error('обрыв'); });
    await expect(run()).rejects.toThrow('обрыв');
    expect(deletions()).toEqual(['deleteWork new1']);
  });

  it('«Собрать всем» не трогает программу, где работы уже есть', async () => {
    expect((await run({ onlyIfEmpty: true })).kept).toBe('has-items');
    expect(log).toEqual([]);
  });

  it('первая сборка создаёт программу даже без слабых тем — ради общего задания', async () => {
    api.getStudyProgramForCampaign = vi.fn(async () => null);
    const { program, items } = await run({ profile: [] });
    expect(program.id).toBe('np');
    expect(items).toEqual([]);
    expect(deletions()).toEqual([]);
  });
});
