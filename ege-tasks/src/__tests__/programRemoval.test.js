/**
 * Что удаляется вместе с пунктами каникулярной программы (v3.9.631): общая
 * работа и чужие результаты остаются, не уверены — работу не трогаем.
 */
import { describe, it, expect, vi } from 'vitest';
import { isOwnWork, loadRemovalPlan, removalPlan, runRemoval } from '../components/workspace/summer/programRemoval';

const item = (id, workId, session, params = {}) => ({ id, session, params: { workId, ...params } });

describe('isOwnWork', () => {
  it('новый признак главнее, у старых пунктов — следы сборки', () => {
    expect(isOwnWork({ params: { ownWork: true } })).toBe(true);
    expect(isOwnWork({ params: { ownWork: false, perTopic: 4 } })).toBe(false);
    expect(isOwnWork({ params: { perTopic: 4 } })).toBe(true);
    expect(isOwnWork({ params: { genTaskIds: ['t'] } })).toBe(true);
    expect(isOwnWork({ params: { workId: 'w' } })).toBe(false);
    expect(isOwnWork({})).toBe(false);
  });
});

describe('removalPlan', () => {
  it('работа, собранная для ученика, уходит целиком', () => {
    const plan = removalPlan([item('i1', 'w1', 's1', { perTopic: 4, genTaskIds: ['t1'] })], {
      sessions: [{ id: 's1', work: 'w1' }], linked: [{ id: 'i1', session: 's1' }],
    });
    expect(plan).toEqual({ workIds: ['w1'], sessionIds: [], taskIds: ['t1'], keptWorkIds: [] });
  });

  it('общая работа остаётся, удаляется только выдача этого ученика', () => {
    const plan = removalPlan([item('i1', 'shared', 's1', { ownWork: false })], {
      sessions: [{ id: 's1', work: 'shared' }, { id: 's2', work: 'shared' }],
      linked: [{ id: 'i1', session: 's1' }],
    });
    expect(plan).toEqual({ workIds: [], sessionIds: ['s1'], taskIds: [], keptWorkIds: ['shared'] });
  });

  it('работа учителя с единственной выдачей тоже остаётся', () => {
    const plan = removalPlan([item('i1', 'w', 's1')], { sessions: [{ id: 's1', work: 'w' }] });
    expect(plan.workIds).toEqual([]);
    expect(plan.sessionIds).toEqual(['s1']);
  });

  it('собранную работу выдали ещё кому-то — остаётся вместе с задачами', () => {
    const plan = removalPlan([item('i1', 'w1', 's1', { perTopic: 4, genTaskIds: ['t1'] })], {
      sessions: [{ id: 's1', work: 'w1' }, { id: 'lesson', work: 'w1' }],
    });
    expect(plan).toEqual({ workIds: [], sessionIds: ['s1'], taskIds: [], keptWorkIds: ['w1'] });
  });

  it('выдачу классу или общую с другим пунктом не удаляет', () => {
    const plan = removalPlan([item('i1', 'a', 's1', { perTopic: 4 }), item('i2', 'b', 's2', { perTopic: 4 })], {
      sessions: [{ id: 's1', work: 'a', groups: ['g1'] }, { id: 's2', work: 'b' }],
      linked: [{ id: 'i2', session: 's2' }, { id: 'чужой', session: 's2' }],
    });
    expect(plan).toEqual({ workIds: [], sessionIds: [], taskIds: [], keptWorkIds: ['a', 'b'] });
  });
});

describe('loadRemovalPlan / runRemoval', () => {
  it('сбой проверки пробрасывается', async () => {
    const api = { getProgramRemovalContext: vi.fn(async () => { throw new Error('сеть'); }) };
    await expect(loadRemovalPlan(api, [item('i1', 'w', 's')])).rejects.toThrow('сеть');
  });

  it('удаляет по плану, сбой одной записи не останавливает', async () => {
    const api = {
      deleteWork: vi.fn(async () => { throw new Error('403'); }),
      deleteSession: vi.fn(async () => true),
      deleteTask: vi.fn(async () => true),
    };
    await runRemoval(api, { workIds: ['w'], sessionIds: ['s'], taskIds: ['t'] });
    expect(api.deleteSession).toHaveBeenCalledWith('s');
    expect(api.deleteTask).toHaveBeenCalledWith('t');
  });
});
