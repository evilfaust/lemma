import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, configure, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { App } from 'antd';
import TaskList from '../components/TaskList';
import { api } from '../services/pocketbase';

// «Все задачи» вместе с настоящим окном правки: переход к соседней задаче.
const topics = [{ id: 'topic1', title: 'Числа', exam_type: 'ege_base', ege_number: 1 }];
vi.mock('../contexts/AuthContext', async original => ({ ...await original(), useAuth: () => ({ canEdit: true, canDelete: true, hasSection: () => false, aiEnabled: false }) }));
vi.mock('../contexts/ReferenceDataContext', () => ({ useReferenceData: () => ({ topics, subtopics: [], years: [], sources: [], tags: [], loading: false }) }));
vi.mock('../hooks/useTaskBasket', () => ({ default: () => ({ add: null }) }));
vi.mock('../components/task-basket/TaskBasketBar', () => ({ default: () => null }));
vi.mock('../components/task-basket/TaskBasketButton', () => ({ default: () => null }));
vi.mock('../components/SimilarTasksPanel', () => ({ default: () => null }));
vi.mock('../components/TaskFilters', () => ({ default: () => null }));

// Список и окно рисуются целиком: при полном прогоне сообщение появляется
// через 1,5–2 с, обычной секунды ожидания мало.
configure({ asyncUtilTimeout: 8000 });
vi.setConfig({ testTimeout: 30000 });
afterAll(() => configure({ asyncUtilTimeout: 1000 }));

const make = (n) => ({
  id: `t${n}`, code: `Б1-0${n}`, topic: 'topic1', subtopic: [], difficulty: '1', statement_md: `Условие ${n}`, answer: '5',
  solution_md: '', source: '', tags: [], image: '', image_url: '', has_image: false, collectionId: 'tasks', collectionName: 'tasks',
});
let bank;
const statement = () => screen.getByPlaceholderText('Введите текст задания...');
const further = () => screen.getByRole('button', { name: 'Сохранить и дальше' });
const type = (text) => fireEvent.change(statement(), { target: { value: text } });
const openTask = async (n) => {
  render(<App><TaskList /></App>);
  await screen.findByText(`Б1-0${n}`);
  fireEvent.click(screen.getAllByTitle('Редактировать задачу')[n - 10]);
  await waitFor(() => expect(statement()).toHaveValue(`Условие ${n}`));
};
const shows = (n) => waitFor(() => expect(statement()).toHaveValue(`Условие ${n}`));

beforeEach(() => {
  bank = Array.from({ length: 22 }, (_, i) => make(i + 10)); // Б1-010 … Б1-031, на странице 20
  vi.spyOn(api, 'getTaskImages').mockResolvedValue({ condition: [], solution: [], criteria: [] });
  vi.spyOn(api, 'getTaskStanding').mockResolvedValue({ works: [], hidden: 0, own: { c: 0, n: 0 }, reshu: { c: 0, n: 0 } });
  vi.spyOn(api, 'getTasksPage').mockImplementation(async ({ page, perPage }) => ({
    items: bank.slice((page - 1) * perPage, page * perPage), totalItems: bank.length, page, perPage,
  }));
  vi.spyOn(api, 'updateTask').mockImplementation(async (id, patch) => {
    bank = bank.map((task) => (task.id === id ? { ...task, ...patch } : task));
    return bank.find((task) => task.id === id);
  });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('«Все задачи»: окно правки', () => {
  it('листает по списку, на первой назад нельзя', async () => {
    await openTask(10);
    expect(screen.getByText('1 из 22')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Предыдущая задача' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Следующая задача' }));
    await shows(11);
    expect(screen.getByText('2 из 22')).toBeVisible();
  });

  it('с последней на странице — на следующую страницу и обратно', async () => {
    await openTask(29);
    fireEvent.click(screen.getByRole('button', { name: 'Следующая задача' }));
    await shows(30);
    expect(screen.getByText('21 из 22')).toBeVisible();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Предыдущая задача' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Предыдущая задача' }));
    await shows(29);
  });

  it('«Сохранить и дальше» сохраняет и открывает следующую', async () => {
    await openTask(12);
    type('Стало');
    fireEvent.click(further());
    await shows(13);
    expect(api.updateTask).toHaveBeenCalledWith('t12', expect.objectContaining({ statement_md: 'Стало' }));
    expect(screen.queryByText('Есть несохранённые правки')).toBeNull();
  });

  it('правка убрала задачу из отбора — следующая всё равно следующая', async () => {
    api.updateTask.mockImplementation(async (id) => { bank = bank.filter((task) => task.id !== id); return {}; });
    await openTask(12);
    type('Стало');
    fireEvent.click(further());
    await shows(13);
    expect(screen.getByText('3 из 21')).toBeVisible();
  });

  it('страница не прочиталась — об этом сказано, список на месте', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await openTask(29);
    api.getTasksPage.mockRejectedValueOnce(new Error('x'));
    fireEvent.click(screen.getByRole('button', { name: 'Следующая задача' }));
    expect(await screen.findByText('Ошибка при загрузке задач')).toBeTruthy();
    expect(await screen.findByText('Б1-010')).toBeTruthy();
    expect(screen.queryByText('Задачи не найдены')).toBeNull();
  });

  it('сбой сохранения виден один раз, окно открыто', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    api.updateTask.mockRejectedValue(Object.assign(new Error('x'), { status: 0 }));
    await openTask(10);
    type('Стало');
    fireEvent.click(screen.getByRole('button', { name: /Сохранить$/ }));
    expect(await screen.findAllByText(/Нет связи с сервером/)).toHaveLength(1);
    expect(statement()).toHaveValue('Стало');
  });

  it('удаление сначала смотрит, где задача стоит', async () => {
    vi.spyOn(api, 'getTasksUsage').mockResolvedValue(new Map([['t10', ['работы']]]));
    const remove = vi.spyOn(api, 'deleteTask').mockResolvedValue(true);
    const force = vi.spyOn(api, 'forceDeleteTask').mockResolvedValue(true);
    await openTask(10);
    fireEvent.click(within(document.querySelector('.task-editor-footer')).getByRole('button', { name: /Удалить/ }));
    const confirm = await waitFor(() => document.querySelector('.ant-popconfirm .ant-btn-dangerous') || Promise.reject(new Error('нет')));
    fireEvent.click(confirm);
    await screen.findByRole('button', { name: 'Удалить отовсюду' });
    expect(document.querySelectorAll('.ant-modal-confirm')).toHaveLength(1); // вопрос один
    expect(remove).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Удалить отовсюду' }));
    await waitFor(() => expect(api.getTasksPage).toHaveBeenCalledTimes(2));
    expect(force.mock.calls).toEqual([['t10']]);
  });

  it('дубликат карточки переносит всё, вместе с рисунком', async () => {
    const copy = vi.spyOn(api, 'copyTask').mockResolvedValue({ task: { id: 'x', code: 'Б1-099' }, lost: 1 });
    render(<App><TaskList /></App>);
    fireEvent.click((await screen.findAllByTitle('Создать дубликат'))[0]);
    expect(await screen.findByText(/Дубликат Б1-099 создан, но рисунков не перенеслось: 1/)).toBeTruthy();
    expect(copy).toHaveBeenCalledWith(bank[0]);
  });
});
