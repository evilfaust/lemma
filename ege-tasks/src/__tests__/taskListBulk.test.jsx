import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from 'antd';

// «Все задачи»: изменение для отмеченных на разных страницах. Раньше менялись
// только задачи текущей страницы, а экран писал «Готово».

const api = vi.hoisted(() => ({ getTasksPage: vi.fn(), updateTask: vi.fn() }));
vi.mock('../services/pocketbase', () => ({ api }));
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ canEdit: true, canDelete: true, hasSection: () => false, aiEnabled: false }) }));
vi.mock('../contexts/ReferenceDataContext', () => ({
  useReferenceData: () => ({ topics: [], subtopics: [], years: [], sources: [], tags: [{ id: 'tag1', title: 'Повторить' }], loading: false }),
}));
vi.mock('../hooks/useTaskBasket', () => ({ default: () => ({ add: null }) }));
vi.mock('../components/task-basket/TaskBasketBar', () => ({ default: () => null }));
vi.mock('../components/TaskFilters', () => ({ default: () => null }));
vi.mock('../components/TaskEditModal', () => ({ default: () => null }));
vi.mock('../components/bank/TaskSearchModal', () => ({ default: () => null }));
vi.mock('../components/geometry/BulkToGeometry', () => ({ default: () => null }));
vi.mock('../components/TaskCard', () => ({
  default: ({ task, selected, onSelect }) => (
    <label><input type="checkbox" checked={selected} onChange={(e) => onSelect(task.id, e.target.checked)} />{task.code}</label>
  ),
}));

// eslint-disable-next-line import/first
import TaskList from '../components/TaskList';

const PAGES = { 1: [{ id: 't1', code: 'Б1-001' }], 2: [{ id: 't2', code: 'Б1-002' }] };

async function pickOnBothPages() {
  render(<App><TaskList /></App>);
  fireEvent.click(await screen.findByLabelText('Б1-001'));
  fireEvent.click(screen.getByTitle('2'));
  fireEvent.click(await screen.findByLabelText('Б1-002'));
  expect(screen.getByText('Выбрано: 2')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: /Изменить атрибуты/ }));
}

async function addTag() {
  const placeholder = await screen.findByText('Выберите теги…');
  fireEvent.mouseDown(placeholder.closest('.ant-select').querySelector('.ant-select-selector'));
  fireEvent.click(await screen.findByText('Повторить', { selector: '.ant-select-item-option-content' }));
  fireEvent.click(screen.getByRole('button', { name: 'Добавить теги' }));
}

beforeEach(() => {
  vi.resetAllMocks();
  api.getTasksPage.mockImplementation(async ({ page }) => ({ items: PAGES[page], totalItems: 40, page, perPage: 20 }));
});
afterEach(cleanup);

describe('«Все задачи»: массовые изменения', () => {
  it('меняет отмеченные на всех страницах, теги дописывает к прежним', async () => {
    api.updateTask.mockResolvedValue({});
    await pickOnBothPages();
    await addTag();
    expect(await screen.findByText('Изменено задач: 2')).toBeTruthy();
    expect(api.updateTask.mock.calls).toEqual([['t1', { 'tags+': ['tag1'] }], ['t2', { 'tags+': ['tag1'] }]]);
    await waitFor(() => expect(screen.queryByText('Выбрано: 2')).toBeNull());
  });

  it('не получилось у части — говорит об этом, и они остаются отмеченными', async () => {
    api.updateTask.mockRejectedValueOnce(new Error('Нет связи')).mockResolvedValue({});
    await pickOnBothPages();
    await addTag();
    expect(await screen.findByText(/Изменено 1 из 2/)).toBeTruthy();
    expect(await screen.findByText('Выбрано: 1')).toBeVisible();
    fireEvent.click(screen.getByTitle('1'));
    expect(await screen.findByLabelText('Б1-001')).toBeChecked();
  });
});
