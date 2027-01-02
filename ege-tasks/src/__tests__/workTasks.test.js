/** Правка работы каникул на месте (3.9.660): чью работу меняем и что остаётся при сбое. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const api = {};
vi.mock('../shared/services/pocketbase', () => ({ api }));
vi.mock('../services/pocketbase', () => ({ api }));
const { editMode, saveComposition, saveItemTexts } = await import('../components/workspace/summer/workTasks');

const item = (params = {}) => ({ id: 'i', session: 's', params: { workId: 'w', week: 2, ...params } });
const variants = [{ number: 1, tasks: [{ id: 't1' }] }];
const work = { id: 'w', title: 'Исходная', class: 11 };
const run = (target) => saveComposition(target, { work, variants, title: 'Отработка', student: { name: 'Иванов Иван' }, campaign: null });

beforeEach(() => {
  Object.keys(api).forEach((k) => delete api[k]);
  Object.assign(api, {
    getAttemptsCountByWork: vi.fn(async () => 0),
    getSessionsByWork: vi.fn(async () => [{ id: 's' }]),
    getAttemptsBySessions: vi.fn(async () => []),
    getVariantsByWorks: vi.fn(async () => [{ id: 'v1', number: 1 }]),
    updateVariant: vi.fn(async () => ({})), createVariant: vi.fn(async () => ({})), deleteVariant: vi.fn(),
    createWork: vi.fn(async () => ({ id: 'copy' })), deleteWork: vi.fn(async () => true),
    updateSession: vi.fn(async () => ({})), updateProgramItem: vi.fn(async () => ({})),
  });
});

describe('editMode', () => {
  it('начатую не трогаем, чужую и выбранную учителем — копией, свою — на месте', () => {
    expect(editMode({ item: item() }, { started: true })).toBe('locked');
    expect(editMode({ item: item() }, { sessions: [{ id: 's' }, { id: 'x' }] })).toBe('copy');
    expect(editMode({ item: item({ ownWork: false }) }, { sessions: [{ id: 's' }] })).toBe('copy');
    expect(editMode({ item: item() }, { sessions: [{ id: 's' }] })).toBe('here');
    expect(editMode({ block: { session_id: 's', work_id: 'w' } }, { sessions: [{ id: 's' }] })).toBe('here');
  });
});

describe('saveComposition', () => {
  it('своя работа правится на месте', async () => {
    expect(await run({ item: item() })).toBe('w');
    expect(api.updateVariant).toHaveBeenCalledWith('v1', expect.objectContaining({ tasks: ['t1'] }));
    expect(api.createWork).not.toHaveBeenCalled();
  });

  it('работа ещё у кого-то — личная копия с именем, исходная цела', async () => {
    api.getSessionsByWork = vi.fn(async () => [{ id: 's' }, { id: 'other' }]);
    expect(await run({ item: item() })).toBe('copy');
    expect(api.createWork.mock.calls[0][0].title).toBe('Личная работа · Иванов Иван · Отработка');
    expect(api.updateSession).toHaveBeenCalledWith('s', { work: 'copy' });
    expect(api.updateProgramItem).toHaveBeenCalledWith('i', { params: { workId: 'copy', ownWork: true, week: 2 } });
    expect(api.updateVariant).not.toHaveBeenCalled();
  });

  it('начали решать, пока правили, — ничего не пишем', async () => {
    api.getAttemptsBySessions = vi.fn(async () => [{ id: 'a', session: 's' }]);
    expect(await run({ item: item() })).toBe('locked');
    expect(api.updateVariant).not.toHaveBeenCalled();
  });

  it('сбой посреди копии: выдача возвращается, копия убирается', async () => {
    api.updateProgramItem = vi.fn(async () => { throw new Error('обрыв'); });
    await expect(run({ item: item({ ownWork: false }) })).rejects.toThrow('обрыв');
    expect(api.updateSession).toHaveBeenLastCalledWith('s', { work: 'w' });
    expect(api.deleteWork).toHaveBeenCalledWith('copy');
  });

  it('выдачу вернуть не удалось — копию не удаляем: с ней ушла бы выдача', async () => {
    api.updateProgramItem = vi.fn(async () => { throw new Error('обрыв'); });
    api.updateSession = vi.fn(async (id, { work: to }) => { if (to === 'w') throw new Error('нет связи'); });
    await expect(run({ item: item({ ownWork: false }) })).rejects.toThrow('обрыв');
    expect(api.deleteWork).not.toHaveBeenCalled();
  });
});

it('название ученику пишется и в пункт, и в выдачу; после копии пункт смотрит на неё', async () => {
  await saveItemTexts(item(), { title: 'Новое', description: 'Сначала №1', workId: 'copy' });
  expect(api.updateProgramItem).toHaveBeenCalledWith('i', { title: 'Новое', params: { workId: 'copy', ownWork: true, week: 2, description: 'Сначала №1' } });
  expect(api.updateSession).toHaveBeenCalledWith('s', { student_title: 'Новое' });
});
