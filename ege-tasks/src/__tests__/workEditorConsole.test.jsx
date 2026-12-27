import { afterEach, describe, expect, it, vi } from 'vitest';
import { StrictMode } from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { App } from 'antd';
import { MemoryRouter } from 'react-router-dom';
import WorkEditorPage from '../components/WorkEditorPage';
import TaskEditModal from '../components/TaskEditModal';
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
  vi.spyOn(api, 'getTaskImages').mockResolvedValue({ condition: [], solution: [], criteria: [] });
}

const consoleWarnings = (spy) => spy.mock.calls.map(args => args.join(' '))
  .filter(text => /Warning: \[antd:|Instance created by `useForm`|value.*should be array/.test(text));

// Используем настоящие Ant Design и окна редактора: предупреждения возникают
// при ленивом монтировании формы, поэтому заглушки Modal/Form их скрыли бы.
describe('консоль редактора работ', () => {
  it.each([
    { source: '', saved: '' }, { source: 'Сборник', saved: 'Сборник' }, { source: ['Сборник', 'Экзамен'], saved: 'Сборник, Экзамен' },
  ])('показывает источник $source без предупреждения Select и сохраняет его строкой', async ({ source, saved }) => {
    mockWork(0);
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const onSave = vi.fn().mockResolvedValue({});
    render(<App><TaskEditModal visible localOnly task={{ ...task, source }}
      allTopics={referenceData.topics} allTags={[]} allSubtopics={[]} allYears={[]} allSources={[]}
      onClose={() => {}} onSave={onSave} /></App>);
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: /Сохранить$/ }));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith(task.id, expect.objectContaining({ source: saved })));
    expect(consoleWarnings(errors)).toEqual([]);
  });

  it('открывает состав, тему, правку и печать без предупреждений об API и неподключённой форме', async () => {
    mockWork(0);
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<StrictMode><App><MemoryRouter><WorkEditorPage initialWorkId="work1" /></MemoryRouter></App></StrictMode>);
    await screen.findByRole('button', { name: 'Изменить задачу 1' });
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 50)); });
    expect(consoleWarnings(errors)).toEqual([]);

    expect(screen.getByLabelText('Название работы')).toHaveValue('Контрольная');
    fireEvent.click(screen.getByRole('button', { name: 'Ещё действия с работой' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: /Основная тема/ }));
    fireEvent.mouseDown(await screen.findByRole('combobox', { name: 'Основная тема' }));
    expect(document.querySelector('.topic-select-popup')).not.toBeNull();
    fireEvent.click(await screen.findByText('Арифметика'));
    fireEvent.click(screen.getByRole('button', { name: 'Готово' }));
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'Сохранить' })[0]).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Изменить задачу 1' }));
    const dialog = await screen.findByRole('dialog', { name: /Редактирование задачи/ });
    expect(within(dialog).getByPlaceholderText('Введите ответ...')).toHaveValue('5');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Отмена' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: 'Печать' }));
    await waitFor(() => expect(document.querySelector('.ps-root')).not.toBeNull());
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 50)); });
    expect(consoleWarnings(errors)).toEqual([]);
  });
});
