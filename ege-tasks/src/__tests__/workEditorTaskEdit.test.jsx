import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { App } from 'antd';
import { MemoryRouter } from 'react-router-dom';
import WorkEditorPage from '../components/WorkEditorPage';
import { api } from '../services/pocketbase';

const { referenceData } = vi.hoisted(() => ({
  referenceData: {
    topics: [{ id: 'topic1', title: 'Арифметика' }],
    tags: [], subtopics: [], years: [], sources: [],
  },
}));

vi.mock('../contexts/ReferenceDataContext', () => ({ useReferenceData: () => referenceData }));
vi.mock('../contexts/AuthContext', async (importOriginal) => ({
  ...await importOriginal(),
  useAuth: () => ({ aiEnabled: false, canEdit: true }),
}));
vi.mock('../utils/similarService', () => ({ postSimilar: async () => ({ pairs: [] }), similarVariant: vi.fn() }));

afterEach(() => vi.restoreAllMocks());

const task = {
  id: 'task1', code: 'Б1-001', topic: 'topic1', difficulty: '1',
  statement_md: 'Старое условие', answer: '5',
};

function mockWork(attemptCount) {
  vi.spyOn(api, 'getWork').mockResolvedValue({ id: 'work1', title: 'Контрольная' });
  vi.spyOn(api, 'getVariantsByWork').mockResolvedValue([1, 2].map(number => ({
    number,
    expand: { tasks: [task] },
    order: [{ taskId: task.id, position: 0, imageSize: 'l' }],
  })));
  vi.spyOn(api, 'getAttemptsCountByWork').mockResolvedValue(attemptCount);
  vi.spyOn(api, 'getSessionsByWork').mockResolvedValue([]);
  vi.spyOn(api, 'getLessonsByMaterialId').mockResolvedValue([]);
  vi.spyOn(api, 'getTeachingGroups').mockResolvedValue([]);
  vi.spyOn(api, 'getVariantsContainingTasks').mockResolvedValue([]);
  vi.spyOn(api, 'getWorkStats').mockResolvedValue({ work1: { fate: { done: 8 } } });
  vi.spyOn(api, 'getTaskImages').mockResolvedValue({ condition: [], solution: [], criteria: [] });
}

describe('правка задачи из состава работы', () => {
  it('сохраняет условие, ответ и решение через полный редактор в работе с попытками', async () => {
    mockWork(10);
    const updateTask = vi.spyOn(api, 'updateTask')
      .mockRejectedValueOnce(new Error('Сеть недоступна'))
      .mockImplementation(async (id, patch) => ({
        ...task, ...patch, updated: '2026-11-16 13:30:00.000Z',
      }));
    const createWork = vi.spyOn(api, 'createWork').mockResolvedValue({});
    const updateVariant = vi.spyOn(api, 'updateVariant').mockResolvedValue({});

    render(<App><MemoryRouter><WorkEditorPage initialWorkId="work1" /></MemoryRouter></App>);

    expect(await screen.findByRole('button', { name: 'сдали 8' })).toBeVisible();
    fireEvent.click(await screen.findByRole('button', { name: 'Изменить задачу 1' }));
    const dialog = await screen.findByRole('dialog', { name: /Редактирование задачи Б1-001/ });
    const editor = within(dialog);
    const input = editor.getByPlaceholderText('Введите текст задания...');
    const save = editor.getByRole('button', { name: /Сохранить$/ });
    expect(editor.getByText(/баллы в сохранённых попытках/i)).toBeVisible();
    expect(editor.queryByRole('button', { name: 'Удалить' })).not.toBeInTheDocument();

    const statement = 'Уточнённое условие $x^2$';
    fireEvent.change(input, { target: { value: statement } });
    fireEvent.change(editor.getByPlaceholderText('Введите ответ...'), { target: { value: '9' } });
    fireEvent.change(editor.getByPlaceholderText('Введите решение задачи...'), { target: { value: 'Подставим число 3.' } });
    expect(dialog.querySelector('.katex')).toBeInTheDocument();
    fireEvent.click(save);
    expect(await screen.findByText('Ошибка при сохранении задачи')).toBeVisible();
    expect(input).toHaveValue(statement);
    expect(save).toBeEnabled();
    fireEvent.click(save);

    await waitFor(() => expect(updateTask).toHaveBeenCalledTimes(2));
    expect(updateTask).toHaveBeenLastCalledWith(task.id, expect.objectContaining({
      statement_md: statement, answer: '9', solution_md: 'Подставим число 3.',
    }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(within(screen.getByRole('region', { name: 'Вариант 1' })).getByText(/Уточнённое условие/)).toBeVisible();

    fireEvent.click(screen.getByRole('button', { name: /^Вариант 2/ }));
    expect(within(screen.getByRole('region', { name: 'Вариант 2' })).getByText(/Уточнённое условие/)).toBeVisible();
    // Правка самой задачи — не правка состава: сохранять в работе нечего.
    expect(screen.getAllByRole('button', { name: 'Сохранено' })[0]).toBeDisabled();
    expect(createWork).not.toHaveBeenCalled();
    expect(updateVariant).not.toHaveBeenCalled();
  });

  it('выдача — только по кнопке; полный редактор доступен сразу после неё', async () => {
    mockWork(0);
    const session = { id: 'session1', work: 'work1', is_open: true, groups: [] };
    vi.spyOn(api, 'getSessionsByWork').mockResolvedValue([]);
    const createSession = vi.spyOn(api, 'createSession').mockImplementation(async () => {
      api.getSessionsByWork.mockResolvedValue([session]);
      return session;
    });
    vi.spyOn(api, 'getSessionByWork').mockImplementation(async () => (createSession.mock.calls.length ? session : null));

    render(<App><MemoryRouter><WorkEditorPage initialWorkId="work1" /></MemoryRouter></App>);
    fireEvent.click(await screen.findByRole('button', { name: 'Выдать' }));
    expect(createSession).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole('menuitem', { name: /Ссылкой ученикам/ }));
    expect(await screen.findByText('Приём открыт')).toBeVisible();
    expect(createSession).toHaveBeenCalledWith(expect.objectContaining({ work: 'work1' }));

    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    fireEvent.click(screen.getByRole('button', { name: 'Изменить задачу 1' }));
    const dialog = await screen.findByRole('dialog', { name: /Редактирование задачи Б1-001/ });
    expect(within(dialog).getByPlaceholderText('Введите ответ...')).toBeVisible();
  });
});
