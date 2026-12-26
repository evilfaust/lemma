// «Мои работы» (v3.9.620): фильтры на месте и их память, ошибка загрузки,
// возврат к работе, поиск по коду задачи, раскрытие карточки без выдачи.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from 'antd';
import { MemoryRouter } from 'react-router-dom';

const { api, auth, topics } = vi.hoisted(() => ({
  api: Object.fromEntries([
    'getWorks', 'getWorkFolders', 'getWorkStats', 'getSessionsByWork', 'getSessionByWork', 'getVariantsByWork',
    'findWorksByTaskCode', 'getMCTests', 'getSessionsByMCTests', 'archiveWork', 'createSession', 'getLessonsByMaterialId',
  ].map(key => [key, vi.fn()])),
  auth: { canEdit: true, teacher: { id: 't1' } },
  topics: [],
}));
vi.mock('../services/pocketbase', () => ({ api }));
vi.mock('../contexts/ReferenceDataContext', () => ({ useReferenceData: () => ({ topics }) }));
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => auth, useOptionalAuth: () => auth }));
vi.mock('../hooks/useWorkClassGroups', () => ({ default: () => [] }));
vi.mock('../components/worksheet/GeneratorSheetsTab', () => ({ default: () => null }));
vi.mock('../components/results/ResultWorkspace', () => ({ default: () => null }));
vi.mock('../components/worksheet/SessionGroupsSelect', () => ({ default: () => null }));

const WORKS = [
  { id: 'w1', title: 'Логарифмы', created: '2026-12-03', archived: false, owner: 't1' },
  { id: 'w2', title: 'Векторы', created: '2026-12-02', archived: false, owner: 't1' },
  { id: 'w3', title: 'Старая СР', created: '2026-01-01', archived: true, owner: 't1' },
];
let WorkManager;
const open = (props = {}) => render(<MemoryRouter><App><WorkManager {...props} /></App></MemoryRouter>);
const search = text => fireEvent.change(screen.getByLabelText('Поиск по своим работам'), { target: { value: text } });
const card = title => screen.getByText(title).closest('.wm-work-card');

beforeEach(async () => {
  vi.resetAllMocks();
  vi.resetModules(); // память списка живёт в модуле
  sessionStorage.clear();
  api.getWorks.mockResolvedValue(WORKS);
  api.getWorkFolders.mockResolvedValue([]);
  api.getWorkStats.mockResolvedValue({});
  api.getSessionsByWork.mockResolvedValue([]);
  api.getSessionByWork.mockResolvedValue(null);
  api.getLessonsByMaterialId.mockResolvedValue([]);
  api.getMCTests.mockResolvedValue([]);
  api.getSessionsByMCTests.mockResolvedValue([]);
  api.findWorksByTaskCode.mockResolvedValue(null);
  ({ default: WorkManager } = await import('../components/WorkManager'));
});
afterEach(cleanup);

describe('«Мои работы»: список', () => {
  it('архив отбирается на месте; «В архив» убирает карточку без перезагрузки списка', async () => {
    api.archiveWork.mockResolvedValue({});
    open();
    await screen.findByText('Логарифмы');
    expect(screen.queryByText('Старая СР')).toBeNull();
    expect(api.getWorks).toHaveBeenCalledWith({ includeArchived: true, strict: true });

    fireEvent.click(card('Векторы').querySelector('.anticon-inbox').closest('button'));
    await waitFor(() => expect(screen.queryByText('Векторы')).toBeNull());
    expect(api.archiveWork).toHaveBeenCalledWith('w2');
    expect(api.getWorks).toHaveBeenCalledTimes(1);
  });

  it('сбой загрузки — ошибка с повтором, а не «Нет работ»', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    api.getWorks.mockRejectedValueOnce(new Error('нет связи'));
    open();
    expect(await screen.findByText('Не удалось загрузить работы')).toBeTruthy();
    expect(screen.queryByText('Нет работ')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));
    expect(await screen.findByText('Логарифмы')).toBeTruthy();
    expect(screen.queryByText('Не удалось загрузить работы')).toBeNull();
  });

  it('после редактора: прежний список сразу, к той же работе, поиск на месте', async () => {
    const onEditWork = vi.fn();
    const scrolled = vi.fn();
    Element.prototype.scrollIntoView = function scrollIntoView() { scrolled(this.id); };
    const { unmount } = open({ onEditWork });
    await screen.findByText('Логарифмы');
    search('вект');
    await waitFor(() => expect(screen.queryByText('Логарифмы')).toBeNull());
    fireEvent.click(card('Векторы').querySelector('.anticon-edit').closest('button'));
    expect(onEditWork).toHaveBeenCalledWith('w2');
    unmount();

    api.getWorks.mockReturnValue(new Promise(() => {})); // свежий список ещё в пути
    open({ onEditWork });
    expect(screen.getByText('Векторы')).toBeTruthy();
    expect(screen.getByLabelText('Поиск по своим работам').value).toBe('вект');
    expect(scrolled).toHaveBeenCalledWith('work-w2');

    fireEvent.click(screen.getByRole('button', { name: 'Сбросить фильтры' }));
    expect(await screen.findByText('Логарифмы')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Сбросить фильтры' })).toBeNull();
  });

  it('находит работу по коду задачи', async () => {
    api.findWorksByTaskCode.mockImplementation(async query => (query === 'П12-034' ? { taskIds: ['k1'], workIds: ['w2'] } : null));
    open();
    await screen.findByText('Логарифмы');
    search('П12-034');
    await waitFor(() => expect(screen.queryByText('Логарифмы')).toBeNull());
    expect(await screen.findByText('Векторы')).toBeTruthy();
  });

  it('поиск не рисует список заново и читает тесты один раз', async () => {
    open();
    await screen.findByText('Логарифмы');
    const before = card('Логарифмы');
    search('лог');
    await screen.findByRole('heading', { name: 'Тесты с выбором' });
    expect(card('Логарифмы')).toBe(before);
    search('');
    await screen.findByText('Векторы');
    search('век');
    await waitFor(() => expect(screen.queryByText('Логарифмы')).toBeNull());
    expect(api.getMCTests).toHaveBeenCalledTimes(1);
  });
});

it('запомненная вкладка, к которой закрыли доступ, не оставляет страницу пустой', async () => {
  sessionStorage.setItem('wm.view', JSON.stringify({ teacherId: 't1', at: Date.now(), view: { tab: 'daily' } }));
  open();
  expect(await screen.findByText('Логарифмы')).toBeVisible();
});

describe('«Мои работы»: карточка', () => {
  it('раскрытие не создаёт выдачу; кнопка открывает приём и обновляет бейдж', async () => {
    open();
    fireEvent.click(await screen.findByText('Логарифмы'));
    const button = await screen.findByRole('button', { name: /Открыть приём/ }, { timeout: 5000 });
    expect(api.createSession).not.toHaveBeenCalled();
    expect(api.getVariantsByWork).not.toHaveBeenCalled(); // варианты — по открытию вкладки

    const session = { id: 's1', work: 'w1', is_open: true, student_title: 'Логарифмы' };
    api.createSession.mockResolvedValue(session);
    api.getWorkStats.mockResolvedValue({ w1: { sessions: 1, attempts: 0, avgScore: null, session } });
    fireEvent.click(button);
    await waitFor(() => expect(api.createSession).toHaveBeenCalledWith({ work: 'w1', is_open: true, student_title: 'Логарифмы' }));
    await waitFor(() => expect(card('Логарифмы').querySelector('.wm-status-badge--open')).toBeTruthy());
    expect(api.getWorkStats).toHaveBeenLastCalledWith(['w1']);
  });
});
