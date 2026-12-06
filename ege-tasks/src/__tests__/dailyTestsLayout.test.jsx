import { beforeEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { App, ConfigProvider } from 'antd';
import { hybridTheme } from '../theme/hybrid';
const api = vi.hoisted(() => ({ getDailyTests: vi.fn(), getTeachingGroups: vi.fn(), getWorks: vi.fn(),
  manageDailyTests: vi.fn(), getDailyHistoryPlan: vi.fn(), getRelatedResults: vi.fn() }));
const auth = vi.hoisted(() => ({ canEdit: true }));
vi.mock('../shared/services/pocketbase', () => ({ api }));
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('../components/MathRenderer', () => ({ default: () => null }));
vi.mock('../components/results/RelatedResultsTable', () => ({ default: () => <div>Результаты всех назначений</div> }));
import DailyTestsPage from '../components/workspace/daily-tests/DailyTestsPage';
import DailySeriesMenu from '../components/workspace/daily-tests/DailySeriesMenu';
const series = { id: 's', title: 'ЕДТ · Математика, база', group: 'g', group_name: '12У', year: '2026/2027', state: 'active', exam_type: 'base', tools_enabled: true, save_to_library: false };
const mount = node => render(<ConfigProvider theme={hybridTheme}><App>{node}</App></ConfigProvider>);
async function menu() {
  fireEvent.click(await screen.findByRole('button', { name: 'Настройки серии' }));
  return within(await screen.findByRole('menu'));
}
beforeEach(() => {
  vi.clearAllMocks(); auth.canEdit = true;
  api.getDailyTests.mockResolvedValue({ series: [series], tests: [], students: [], assignments: [], server_now: '2026-11-22T19:00:00Z' });
  api.getTeachingGroups.mockResolvedValue([]); api.getWorks.mockResolvedValue([]);
  api.getRelatedResults.mockResolvedValue({ results: [] });
  api.getDailyHistoryPlan.mockResolvedValue({ summary: { ready: 0, captured: 0, none: 0, conflict: 0 }, items: [] });
});
it('показывает контекст, пять вкладок и основное действие без изменения настроек при открытии', async () => {
  mount(<DailyTestsPage />);
  await screen.findByText('В серии пока нет тестов');
  expect(screen.getByLabelText('Выбор серии')).toHaveTextContent('12У');
  expect(screen.getByLabelText('Статистика назначений')).toHaveTextContent('0 / 0');
  expect(screen.getAllByRole('tab').map(tab => tab.textContent)).toEqual(['Неделя', 'Выполнение', 'Аналитика']);
  expect(screen.getByRole('button', { name: 'Собрать неделю' })).toHaveClass('ant-btn-primary');
  expect(screen.getByRole('button', { name: 'Из сохранённой работы' })).not.toHaveClass('ant-btn-primary');
  expect(screen.getByRole('button', { name: 'Создать серию' })).not.toHaveClass('ant-btn-primary');
  const actions = await menu();
  expect(actions.getByRole('menuitem', { name: 'Настроить инструменты результатов' })).toBeInTheDocument();
  expect(actions.getByRole('menuitem', { name: 'Выключить инструменты результатов' })).toBeInTheDocument();
  expect(api.manageDailyTests).not.toHaveBeenCalled();
  expect(api.getDailyHistoryPlan).not.toHaveBeenCalled();
});
it('открывает прежние настройки и сохраняет защиту от устаревшей версии', async () => {
  mount(<DailyTestsPage />);
  fireEvent.click((await menu()).getByRole('menuitem', { name: 'Настроить инструменты результатов' }));
  const dialog = await screen.findByRole('dialog', { name: 'Инструменты результатов серии' });
  fireEvent.click(within(dialog).getByRole('checkbox', { name: 'Зачёт другой работы' }));
  api.manageDailyTests.mockResolvedValue({});
  fireEvent.click(within(dialog).getByRole('button', { name: 'Сохранить настройки' }));
  await waitFor(() => expect(api.manageDailyTests).toHaveBeenCalledWith('series_tool_settings', {
    id: 's', settings: { manual: true, attempts: true, credits: false }, expected_settings: { manual: true, attempts: true, credits: true },
  }));
});
it('сохраняет общий фильтр периода при переключении вкладки и открывает результаты отдельно', async () => {
  mount(<DailyTestsPage />); await screen.findByText('В серии пока нет тестов');
  fireEvent.click(screen.getByRole('tab', { name: 'Выполнение' }));
  expect(screen.getByPlaceholderText('Открытие с')).toBeVisible();
  expect(screen.getByPlaceholderText('Открытие по')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Результаты серии' }));
  expect(await screen.findByText('Результаты всех назначений')).toBeInTheDocument();
  expect(api.getRelatedResults).toHaveBeenCalledWith('daily_series', 's');
  expect(api.manageDailyTests).not.toHaveBeenCalled();
});
it('viewer сохраняет чтение истории и результатов без команд записи в меню', async () => {
  auth.canEdit = false; mount(<DailyTestsPage />);
  const actions = await menu();
  expect(actions.getAllByRole('menuitem')).toHaveLength(1);
  fireEvent.click(actions.getByRole('menuitem', { name: 'Проверить историю прежних попыток' }));
  await screen.findByText('Предварительная проверка ничего не меняет');
  expect(api.getDailyHistoryPlan).toHaveBeenCalledWith('s');
  expect(screen.queryByRole('button', { name: 'Собрать неделю' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Из сохранённой работы' })).not.toBeInTheDocument();
  expect(api.manageDailyTests).not.toHaveBeenCalled();
});
it.each([
  ['Сохранять опубликованные в мои работы', 'series_library', true],
  ['Выключить инструменты результатов', 'series_tools', false],
])('меню вызывает прежний контракт: %s', async (label, action, enabled) => {
  const mutate = vi.fn(); mount(<DailySeriesMenu series={series} canEdit show={vi.fn()} mutate={mutate} />);
  fireEvent.click((await menu()).getByRole('menuitem', { name: label }));
  expect(mutate).toHaveBeenCalledExactlyOnceWith(action, { id: 's', enabled });
});
it('восстановление архивной серии требует подтверждения; отмена не меняет данные', async () => {
  const mutate = vi.fn(); mount(<DailySeriesMenu series={{ ...series, state: 'archived' }} canEdit show={vi.fn()} mutate={mutate} />);
  fireEvent.click((await menu()).getByRole('menuitem', { name: 'Восстановить серию' }));
  let dialog = await screen.findByRole('dialog'); expect(mutate).not.toHaveBeenCalled();
  fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  fireEvent.click((await menu()).getByRole('menuitem', { name: 'Восстановить серию' }));
  dialog = await screen.findByRole('dialog');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Восстановить' }));
  expect(mutate).toHaveBeenCalledWith('series_state', { id: 's', state: 'active' }, expect.any(Function));
});
