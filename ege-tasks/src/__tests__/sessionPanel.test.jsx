// Панель выдачи (v3.9.620): просмотр выдачу не создаёт, сбой чтения — тоже.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from 'antd';

const { api, auth } = vi.hoisted(() => ({
  api: Object.fromEntries(['getSessionByWork', 'getSessionsByWork', 'getSessionsByMCTest', 'getWork',
    'createSession', 'createMCTestSession', 'updateSession'].map(key => [key, vi.fn()])),
  auth: { canEdit: true },
}));
vi.mock('../services/pocketbase', () => ({ api }));
vi.mock('../contexts/AuthContext', () => ({ useOptionalAuth: () => auth }));
vi.mock('../components/results/ResultWorkspace', () => ({ default: () => null }));
vi.mock('../components/worksheet/SessionGroupsSelect', () => ({ default: () => null }));
vi.mock('../components/worksheet/AttemptsSetting', () => ({ default: () => null }));
vi.mock('../components/worksheet/RemediationSetting', () => ({ default: () => null }));

const { default: SessionPanel } = await import('../components/worksheet/SessionPanel');
const panel = props => <App><SessionPanel {...props} /></App>;

beforeEach(() => {
  vi.resetAllMocks();
  auth.canEdit = true;
  api.getSessionByWork.mockResolvedValue(null);
  api.getSessionsByWork.mockResolvedValue([]);
  api.getSessionsByMCTest.mockResolvedValue([]);
  api.getWork.mockResolvedValue({ id: 'w1', title: 'Логарифмы' });
  api.createSession.mockResolvedValue({ id: 's1', work: 'w1', is_open: true, student_title: 'Логарифмы' });
});
afterEach(cleanup);

describe('SessionPanel', () => {
  it('открытие панели выдачу не создаёт, создаёт — кнопка', async () => {
    const onSessionChange = vi.fn();
    render(panel({ workId: 'w1', onSessionChange }));
    expect(await screen.findByText('Работа ещё не выдана')).toBeTruthy();
    expect(api.createSession).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /Открыть приём/ }));
    expect(await screen.findByDisplayValue(/\/s1$/)).toBeTruthy();
    expect(api.createSession).toHaveBeenCalledTimes(1);
    expect(api.createSession).toHaveBeenCalledWith({ work: 'w1', is_open: true, student_title: 'Логарифмы' });
    expect(onSessionChange).toHaveBeenCalledWith(expect.objectContaining({ id: 's1', is_open: true }));
  });

  it('сбой чтения — ошибка с повтором, а не «не выдана»', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    api.getSessionByWork.mockRejectedValueOnce(new Error('нет связи'));
    render(panel({ workId: 'w1' }));
    expect(await screen.findByText('Не удалось загрузить выдачу')).toBeTruthy();
    expect(screen.queryByText('Работа ещё не выдана')).toBeNull();

    api.getSessionByWork.mockResolvedValue({ id: 's7', is_open: true, student_title: 'СР' });
    fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));
    expect(await screen.findByDisplayValue(/\/s7$/)).toBeTruthy();
    expect(api.createSession).not.toHaveBeenCalled();
  });

  it('перечитывает выдачу, когда её открыли рядом (прикрепили к уроку)', async () => {
    const { rerender } = render(panel({ mcTestId: 't1', version: 0 }));
    expect(await screen.findByText('Тест ещё не выдан')).toBeTruthy();
    api.getSessionsByMCTest.mockResolvedValue([{ id: 's2', is_open: true }]);
    rerender(panel({ mcTestId: 't1', version: 1 }));
    expect(await screen.findByDisplayValue(/\/s2$/)).toBeTruthy();
  });

  it('без права правки кнопки нет', async () => {
    auth.canEdit = false;
    render(panel({ workId: 'w1' }));
    await waitFor(() => expect(screen.getByText('Работа ещё не выдана')).toBeTruthy());
    expect(screen.queryByRole('button', { name: /Открыть приём/ })).toBeNull();
  });
});
