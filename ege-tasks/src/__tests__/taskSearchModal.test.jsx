import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import TaskSearchModal from '../components/bank/TaskSearchModal';
import TaskBasketButton from '../components/task-basket/TaskBasketButton';
import { api } from '../services/pocketbase';
import { searchTasksByText } from '../utils/taskTextSearch';

vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ teacher: { id: 'search-teacher' } }) }));
vi.mock('../components/MathRenderer', () => ({ default: ({ text }) => <span>{text}</span> }));
vi.mock('../services/pocketbase', () => ({
  api: { getTask: vi.fn(), getTaskImages: vi.fn(), getTaskImageUrl: vi.fn(), getTaskImageRecordUrl: vi.fn() },
}));
vi.mock('../utils/taskTextSearch', () => ({ searchTasksByText: vi.fn() }));

const task = { id: 'a', code: 'П15-649', statement_md: 'Полное условие', answer: 'Ответ задачи', solution_md: 'Решение задачи' };

async function findTask(mode = 'condition') {
  searchTasksByText.mockResolvedValue({ items: [{ task_id: task.id, code: task.code, statement: 'Условие в выдаче' }] });
  const search = within(screen.getByRole('dialog', { name: 'Поиск по банку задач' }));
  if (mode === 'method') fireEvent.click(search.getByText('По методу'));
  fireEvent.change(search.getByRole('searchbox'), { target: { value: 'параллельная плоскость' } });
  fireEvent.click(search.getByRole('button', { name: 'Найти' }));
  await search.findByText('Условие в выдаче');
  expect(searchTasksByText).toHaveBeenLastCalledWith('параллельная плоскость', expect.objectContaining({ mode }));
  return search;
}

it('сохраняет выдачу при просмотре и меняет общую подборку из обоих окон', async () => {
  const onEditTask = vi.fn();
  api.getTask.mockResolvedValue(task);
  api.getTaskImages.mockResolvedValue({ condition: [], solution: [] });
  const { container } = render(<><TaskBasketButton task={task} /><TaskSearchModal allowBasket onEditTask={onEditTask} /></>);
  const search = await findTask();
  fireEvent.click(search.getByRole('button', { name: 'В подборку: П15-649' }));
  expect(within(container).getByRole('button', { name: 'В подборке' })).toHaveAttribute('aria-pressed', 'true');
  expect(api.getTask).not.toHaveBeenCalled();

  fireEvent.click(search.getByRole('button', { name: 'Открыть' }));
  const dialog = (await screen.findByText('Задача в Лемме · П15-649')).closest('[role="dialog"]');
  const preview = within(dialog);
  expect(preview.getByText(task.statement_md)).toBeInTheDocument();
  expect(preview.getByText(task.answer)).toBeInTheDocument();
  expect(preview.getByText(task.solution_md)).toBeInTheDocument();
  fireEvent.click(preview.getByRole('button', { name: 'В подборке: П15-649' }));
  expect(preview.getByRole('button', { name: 'В подборку: П15-649' })).toBeInTheDocument();
  fireEvent.click(preview.getByRole('button', { name: 'Редактировать' }));
  expect(onEditTask).toHaveBeenCalledWith(task);
  fireEvent.click(preview.getByRole('button', { name: 'Close' }));
  await waitFor(() => expect(dialog).not.toBeVisible());
  expect(search.getByRole('searchbox')).toHaveValue('параллельная плоскость');
  expect(search.getByRole('button', { name: 'В подборку: П15-649' })).toBeInTheDocument();
  expect(within(container).getByRole('button', { name: 'В подборку' })).toHaveAttribute('aria-pressed', 'false');
});

it('открывает результат поиска по методу с правами просмотра и без блока для пустого решения', async () => {
  api.getTask.mockResolvedValue({ ...task, solution_md: ' ' });
  render(<TaskSearchModal />);
  const search = await findTask('method');
  expect(search.queryByRole('button', { name: /В подборку/ })).not.toBeInTheDocument();
  fireEvent.click(search.getByRole('button', { name: 'Открыть' }));
  const preview = within((await screen.findByText('Задача в Лемме · П15-649')).closest('[role="dialog"]'));
  expect(preview.getByText(task.statement_md)).toBeInTheDocument();
  expect(preview.queryByText('Решение')).not.toBeInTheDocument();
  expect(preview.queryByRole('button', { name: /В подборку|Редактировать/ })).not.toBeInTheDocument();
});
