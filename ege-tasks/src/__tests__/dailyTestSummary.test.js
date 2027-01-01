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

describe('контракт результатов класса', () => {
  it('не принимает чужой или усечённый ответ за достоверные результаты', async () => {
    send.mockResolvedValue({ series: { id: 'other' }, tests: [], assignments: [], students: [] });
    await expect(dailyTestsApi.getDailyTestResults('series')).rejects.toThrow('результаты класса');
    send.mockResolvedValue({ series: { id: 'series' }, tests: [] });
    await expect(dailyTestsApi.getDailyTestResults('series')).rejects.toThrow('результаты класса');
  });
});
