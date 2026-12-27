import { beforeEach, describe, expect, it, vi } from 'vitest';

const lib = vi.hoisted(() => ({
  types: [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
  generatorsForTopic: vi.fn(() => lib.types),
  pickRandomGenerator: vi.fn((pool, current) => (pool.find(item => item.id !== current) || pool[0])?.id ?? null),
  generateEgeBaseTask: vi.fn(),
}));
vi.mock('../utils/egeBaseGeneratedTasks', () => lib);
import { generateOneTask, generatePlanTasks } from '../components/workspace/daily-tests/weekGeneration';

const topics = [{ id: 't5', ege_number: 5 }];
const build = more => generatePlanTasks({ plan: { 5: { generator: 'any' } }, topics, subtopics: [], tests: 3, ...more });
beforeEach(() => {
  vi.clearAllMocks();
  lib.types = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  lib.generateEgeBaseTask.mockImplementation(async ({ generatorId }) => ({ type: generatorId }));
});

describe('задачи генераторов для недели', () => {
  it('«Любой» тип: в тестах недели разный, у вариантов одного теста — общий', async () => {
    const { 5: list } = await build({ variants: 2 });
    const types = list.map(item => item.type);
    expect(list).toHaveLength(6);
    expect([types[0] === types[1], types[2] === types[3], types[4] === types[5]]).toEqual([true, true, true]);
    expect(new Set(types).size).toBe(3);
  });

  it('без разнообразия вся неделя идёт одним типом', async () => {
    const { 5: list } = await build({ varied: false });
    expect(new Set(list.map(item => item.type)).size).toBe(1);
  });

  it('исчерпанный тип заменяется другим, а не роняет сборку', async () => {
    lib.generateEgeBaseTask.mockImplementation(async ({ generatorId }) => { if (generatorId === 'a') throw new Error('сюжеты кончились'); return { type: generatorId }; });
    const { 5: list } = await build({ tests: 4 });
    expect(list).toHaveLength(4);
    expect(list.some(item => item.type === 'a')).toBe(false);
  });

  it('заданный тип не подменяется: причина с номером задания', async () => {
    lib.generateEgeBaseTask.mockRejectedValue(new Error('сюжеты кончились'));
    await expect(build({ plan: { 5: { generator: 'a' } } })).rejects.toThrow('№5: сюжеты кончились');
    expect(new Set(lib.generateEgeBaseTask.mock.calls.map(([args]) => args.generatorId))).toEqual(new Set(['a']));
  });

  it('нет плана — генераторы не нужны; нет типов для тем — понятная ошибка', async () => {
    expect(await generatePlanTasks({ plan: {}, topics, subtopics: [], tests: 3 })).toEqual({});
    lib.types = [];
    await expect(build()).rejects.toThrow('№5: генератора для этих тем нет');
  });

  it('замена одной задачи: «любой» берёт другой тип, условия теста не повторяются', async () => {
    const made = await generateOneTask({ topic: topics[0], subtopics: [], generatorId: 'any', currentId: 'a', avoid: ['Было'] });
    expect(made.type).toBe('b');
    expect([...lib.generateEgeBaseTask.mock.calls[0][0].used]).toEqual(['Было']);
  });
});
