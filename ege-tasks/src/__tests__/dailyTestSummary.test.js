import { beforeEach, describe, expect, it, vi } from 'vitest';
const send = vi.hoisted(() => vi.fn());
vi.mock('../shared/services/pb/client', () => ({ pb: { send } }));
import { dailyTestsApi } from '../shared/services/pb/dailyTests';
beforeEach(() => { send.mockReset(); });
describe('наличие домашних тестов для главной', () => {
  it('запрашивает короткую сводку без списка результатов', async () => {
    send.mockResolvedValue({ has_tests: true });
    expect(await dailyTestsApi.getMyDailyTestSummary()).toEqual({ has_tests: true });
    expect(send).toHaveBeenCalledWith('/api/lemma/daily-tests/my', { method: 'GET', query: { summary: '1' } });
  });
  it.each([
    [[], false], [[{ id: 'a', availability: 'cancelled' }], false],
    [[{ id: 'a', state: 'submitted', availability: 'closed' }], true],
    [[{ id: 'a', availability: 'scheduled' }], true],
  ])('совместим с предыдущей версией API %#', async (items, expected) => {
    send.mockResolvedValue({ items });
    expect((await dailyTestsApi.getMyDailyTestSummary()).has_tests).toBe(expected);
  });
  it('одновременные вызовы главной делят один запрос, следующий идёт заново', async () => {
    send.mockResolvedValue({ has_tests: true, due: [] });
    const [a, b] = await Promise.all([dailyTestsApi.getMyDailyTestSummary(), dailyTestsApi.getMyDailyTestSummary()]);
    expect(a).toBe(b);
    expect(send).toHaveBeenCalledTimes(1);
    await dailyTestsApi.getMyDailyTestSummary();
    expect(send).toHaveBeenCalledTimes(2);
  });
  it('не подменяет ошибку сервера отсутствием назначений', async () => {
    send.mockRejectedValue(new Error('Нет связи'));
    await expect(dailyTestsApi.getMyDailyTestSummary()).rejects.toThrow('Нет связи');
  });
});

describe('контракт аналитического API', () => {
  it('передаёт фильтры и принимает полный ответ выбранной серии', async () => {
    const report = { series: { id: 'series' }, scope: 'alice', summary: {}, students: [], timeline: [], questions: [], subtopics: [], repeated: [] };
    send.mockResolvedValue(report);
    expect(await dailyTestsApi.getDailyTestAnalytics('series', { from: '2026-11-01', to: '2026-11-30', student: 'alice' })).toEqual(report);
    expect(send).toHaveBeenCalledWith('/api/lemma/daily-tests/analytics', { method: 'GET', query: { series: 'series', from: '2026-11-01', to: '2026-11-30', student: 'alice' } });
  });
  it('не принимает чужую серию или усечённый ответ за достоверные результаты', async () => {
    send.mockResolvedValue({ series: { id: 'other' }, scope: 'class', summary: {} });
    await expect(dailyTestsApi.getDailyTestAnalytics('series')).rejects.toThrow('полную аналитику');
  });
});
