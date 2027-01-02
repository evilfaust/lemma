/**
 * Пересборка каникулярной программы (v3.9.631): сначала новое, потом старое;
 * добавленное учителем остаётся; сбой ничего не стирает.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const log = [];
let n;
const api = {};
const postSimilar = vi.fn(async () => ({ groups: [] }));
vi.mock('../shared/services/pocketbase', () => ({ api }));
vi.mock('../utils/similarService', () => ({ postSimilar: (...a) => postSimilar(...a) }));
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
    getVariantsByWorks: vi.fn(async () => []),
    getTasks: vi.fn(async ({ topic }) => [1, 2, 3].map((k) => ({ id: `${topic}-${k}`, answer: String(k), statement_md: `Задача ${topic} ${k}` }))),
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
    api.getTasks = vi.fn(async () => []);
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

  it('личная работа: фамилия и папка — у учителя, у ученика их нет', async () => {
    await run({ folder: ['11 БАЗА (зима)', 'Север'] });
    expect(api.createWork.mock.calls[0][0]).toMatchObject({
      title: 'Личная работа · Аня · Алгебра · тема', folder: '11 БАЗА (зима)', folder_path: ['11 БАЗА (зима)', 'Север'],
    });
    expect(api.createSession.mock.calls[0][0].student_title).toBe('тема');
    expect(api.createProgramItem.mock.calls[0][0].title).toBe('тема');
  });

  it('одна работа на этап собирает задачи всех тем', async () => {
    const { items } = await run({
      config: { ...config, single: true }, weekNumbers: [2], periodNames: new Map([[2, 'Личная часть']]),
      profile: ['t1', 't2'].map((topicId) => ({ topicId, section: 'Алгебра', status: 'red' })),
    });
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ title: 'Личная работа', params: { week: 2, perTopic: 4 } });
    expect(api.createWork.mock.calls[0][0].title).toBe('Личная работа · Аня · Личная часть');
  });

  it('решённое и задачи общей работы второй раз не берёт', async () => {
    api.getVariantsByWorks = vi.fn(async () => [{ tasks: ['t1-2'] }]);
    await run({ history: { seen: new Set(['t1-1']), mistakes: new Map() }, commonBlocks: [{ work_id: 'common' }] });
    expect(api.createVariant.mock.calls[0][0].tasks).toEqual(['t1-3']);
  });
});
