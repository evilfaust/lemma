// «Мои работы» (v3.9.554): список не ждёт сводки попыток, сводка — одним
// вызовом getWorkStats, у getWorkStats есть запасной путь без хука.
import { act, render, screen } from '@testing-library/react';
import { App } from 'antd';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

const { api, topics } = vi.hoisted(() => ({
  api: {
    getWorks: vi.fn(),
    getWorkFolders: vi.fn().mockResolvedValue([]),
    getWorkStats: vi.fn(),
    getSessionsByWork: vi.fn().mockResolvedValue([]),
  },
  topics: [],
}));

vi.mock('../services/pocketbase', () => ({ api }));
vi.mock('../contexts/ReferenceDataContext', () => ({ useReferenceData: () => ({ topics }) }));
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ canEdit: true }) }));
vi.mock('../hooks/useWorkClassGroups', () => ({ default: () => [] }));
vi.mock('../components/worksheet/GeneratorSheetsTab', () => ({ default: () => null }));
vi.mock('../components/worksheet/RelatedWorksModal', () => ({ default: () => null }));
vi.mock('../components/worksheet/RepeatedErrorsModal', () => ({ default: () => null }));

const { default: WorkManager } = await import('../components/WorkManager');

const WORKS = [
  { id: 'w1', title: 'Контрольная по логарифмам', created: '2026-12-01 10:00:00.000Z' },
  { id: 'w2', title: 'Самостоятельная по векторам', created: '2026-12-02 10:00:00.000Z' },
];

describe('WorkManager: сводка попыток', () => {
  it('показывает работы до ответа сводки и дорисовывает цифры потом', async () => {
    api.getWorks.mockResolvedValue(WORKS);
    let resolveStats;
    api.getWorkStats.mockReturnValue(new Promise((resolve) => { resolveStats = resolve; }));

    render(<MemoryRouter><App><WorkManager /></App></MemoryRouter>);

    expect(await screen.findByText('Контрольная по логарифмам')).toBeTruthy();
    expect(screen.getByText('Самостоятельная по векторам')).toBeTruthy();
    expect(api.getWorkStats).toHaveBeenCalledTimes(1);
    expect(api.getWorkStats).toHaveBeenCalledWith(['w1', 'w2']);

    await act(async () => {
      resolveStats({
        w1: {
          sessions: 1, attempts: 7, totalScore: 7, totalMax: 10, avgScore: 70,
          session: { id: 's1', is_open: true },
        },
      });
    });
    // Хук ещё прежний, «судьбы» нет: показываем известное и не пишем «ещё не выдавали».
    expect(await screen.findByText('7 попыток')).toBeTruthy();
    expect(screen.getByText('70%')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Результаты' })).toBeTruthy();
    expect(screen.queryByText(/не выдавали/i)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Выдать' })).toBeNull();
  });
});

describe('api.getWorkStats', () => {
  it('ответ хука: сводка выдач и судьба работы, средний — по сданным', async () => {
    vi.resetModules();
    vi.doUnmock('../services/pocketbase');
    const { worksApi } = await import('../shared/services/pb/works.js');
    const { pb } = await import('../shared/services/pb/client.js');
    const send = vi.spyOn(pb, 'send').mockResolvedValue({
      items: [['w1', 1, 's1', 1, 3, 5, 30]],
      fateFields: ['work', 'variants', 'done', 'started', 'score', 'max'],
      fate: [['w1', 2, 1, 2, 5, 10], ['w2', 1, 0, 0, 0, 0]],
    });
    const stats = await worksApi.getWorkStats(['w1', 'w2']);
    expect(stats.w1).toMatchObject({ attempts: 3, avgScore: 50, session: { id: 's1', is_open: true }, fate: { variants: 2, done: 1, started: 2 } });
    expect(stats.w2).toMatchObject({ attempts: 0, avgScore: null, session: null, fate: { variants: 1 } });
    send.mockRestore();
  });

  it('без хука (404) считает по выдачам и попыткам', async () => {
    vi.resetModules();
    vi.doUnmock('../services/pocketbase');
    const { worksApi } = await import('../shared/services/pb/works.js');
    const { pb } = await import('../shared/services/pb/client.js');
    const send = vi.spyOn(pb, 'send').mockRejectedValue(Object.assign(new Error('nf'), { status: 404 }));
    const self = {
      ...worksApi,
      getSessionsByWorks: vi.fn().mockResolvedValue([
        { id: 's1', work: 'w1', created: '2026-12-01', is_open: false },
        { id: 's2', work: 'w1', created: '2026-12-03', is_open: true },
      ]),
      getAttemptsBySessions: vi.fn().mockResolvedValue([
        { session: 's1', score: 1, total: 2 },
        { session: 's2', score: 2, total: 2 },
      ]),
    };
    const stats = await worksApi.getWorkStats.call(self, ['w1', 'w1', '']);
    expect(send).toHaveBeenCalledWith('/api/lemma/work-stats', expect.objectContaining({
      method: 'POST', body: { ids: ['w1'] },
    }));
    expect(stats.w1).toEqual({
      sessions: 2, attempts: 2, totalScore: 3, totalMax: 4, avgScore: 75,
      session: { id: 's2', is_open: true },
    });
    send.mockRestore();
  });
});
