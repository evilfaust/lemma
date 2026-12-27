import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from 'antd';
import VectorDuplicatesTab from '../components/catalog/VectorDuplicatesTab';

const api = vi.hoisted(() => ({
  getDuplicateClusters: vi.fn(), getTasksUsage: vi.fn(), deleteTask: vi.fn(), forceDeleteTask: vi.fn(), getTask: vi.fn(), updateTask: vi.fn(),
}));
vi.mock('../services/pocketbase', () => ({ api }));
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ canEdit: true, canDelete: true }) }));
vi.mock('../contexts/ReferenceDataContext', () => ({ useReferenceData: () => ({}) }));
vi.mock('../components/MathRenderer', () => ({ default: ({ text, content }) => text || content || null }));
const editor = vi.hoisted(() => ({ props: null }));
vi.mock('../components/TaskEditModal', () => ({ default: (props) => { editor.props = props; return null; } }));

const member = (id, ref_count = 0) => ({ id, code: id, statement: `Задача ${id}`, answer: '1', ref_count, works: [] });

beforeEach(() => {
  vi.resetAllMocks();
  api.getDuplicateClusters.mockResolvedValue({ items: [{ members: [member('a'), member('b'), member('c')], size: 3 }], total: 1, totalPages: 1, reviewed_count: 0 });
  api.deleteTask.mockResolvedValue(true);
});
afterEach(cleanup);

const open = async () => {
  render(<App><VectorDuplicatesTab /></App>);
  await screen.findByText('3 задач');
};

const deleteSelected = async () => {
  fireEvent.click(screen.getByRole('button', { name: /Выбрать всех/ }));
  fireEvent.click(await screen.findByRole('button', { name: /Удалить выбранные/ }));
  fireEvent.click(await waitFor(() => document.querySelector('.ant-popconfirm .ant-btn-dangerous') || Promise.reject(new Error('нет'))));
};

it('пакетное удаление пропускает задачи, которые где-то стоят', async () => {
  api.getTasksUsage.mockResolvedValue(new Map([['b', ['листки']]]));
  await open();
  await deleteSelected();
  expect(await screen.findByText('Удалено: 2, используются и оставлены: 1')).toBeVisible();
  expect(api.deleteTask.mock.calls.map(([id]) => id)).toEqual(['a', 'c']);
});

it('не узнали, где стоят задачи, — ничего не удаляем', async () => {
  api.getTasksUsage.mockRejectedValue(new Error('сеть'));
  await open();
  await deleteSelected();
  expect(await screen.findByText(/Ничего не удалено, попробуйте ещё раз/)).toBeVisible();
  expect(api.deleteTask).not.toHaveBeenCalled();
});

it('сбой сохранения доходит до окна правки, иначе оно закроется с потерей правок', async () => {
  await open();
  api.updateTask.mockRejectedValue(new Error('сеть'));
  await expect(editor.props.onSave('a', {})).rejects.toThrow('сеть');
});
