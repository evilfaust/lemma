import { fireEvent, render, screen } from '@testing-library/react';
import { App } from 'antd';
import { expect, it, vi } from 'vitest';
import RepeatedErrorsModal from '../components/worksheet/RepeatedErrorsModal';

const api = vi.hoisted(() => ({
  getTeachingGroups: vi.fn(),
  getStudentsByGroup: vi.fn(),
  getSessionsByWorks: vi.fn(),
  getAttemptsForHeatmap: vi.fn(),
  getAnswersForHeatmap: vi.fn(),
  getRepeatedErrors: vi.fn(),
}));
vi.mock('../services/pocketbase', () => ({ api }));
vi.mock('../components/task-basket/TaskBasketButton', () => ({ default: () => null }));

async function select(field, option) {
  fireEvent.mouseDown(screen.getByRole('combobox', { name: field }));
  fireEvent.click(await screen.findByText(option, { selector: '.ant-select-item-option-content' }));
}

it('ограничивает выборку составом группы и фильтрует попытки до агрегации', async () => {
  api.getTeachingGroups.mockResolvedValue([{ id: 'g', name: '10 класс' }]);
  api.getStudentsByGroup.mockResolvedValue([{ id: 'ours' }]);
  api.getSessionsByWorks.mockResolvedValue([{ id: 's1', work: 'w1' }, { id: 's2', work: 'w2' }]);
  const recent = new Date(Date.now() - 86400000).toISOString();
  const old = new Date(Date.now() - 45 * 86400000).toISOString();
  api.getAttemptsForHeatmap.mockResolvedValue([
    { id: 'latest1', session: 's1', status: 'submitted', student: 'ours', submitted_at: recent },
    { id: 'latest2', session: 's2', status: 'corrected', student: 'ours', submitted_at: recent },
    { id: 'outside', session: 's2', status: 'submitted', student: 'other', submitted_at: recent },
    { id: 'old', session: 's1', status: 'submitted', student: 'ours', submitted_at: old },
  ]);
  api.getAnswersForHeatmap.mockResolvedValue([
    { attempt: 'latest1', task: 't1', is_correct: false },
    { attempt: 'latest2', task: 't2', is_correct: true },
  ]);
  api.getRepeatedErrors.mockResolvedValue([]);

  render(<App><RepeatedErrorsModal works={[{ id: 'w1', title: 'Первая работа' }, { id: 'w2', title: 'Вторая работа' }]}
    topics={[{ id: 'topic', title: 'Параметры' }]} /></App>);
  fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Работы для анализа' }));
  fireEvent.click(await screen.findByText('Первая работа', { selector: '.ant-select-item-option-content' }));
  fireEvent.click(await screen.findByText('Вторая работа', { selector: '.ant-select-item-option-content' }));
  await select('Ученики', '10 класс');
  await select('Дата сдачи', 'Последние 30 дней');
  await select('Какие попытки взять', 'Все завершённые');
  await select('Тема задач', 'Параметры');
  await select('Ответов с ошибкой', 'От 3');
  fireEvent.click(screen.getByRole('button', { name: 'Найти ошибки' }));

  expect(await screen.findByText('Повторяющихся ошибок в известных семействах не найдено')).toBeInTheDocument();
  expect(api.getStudentsByGroup).toHaveBeenCalledWith('g', { strict: true });
  expect(api.getAnswersForHeatmap).toHaveBeenCalledWith(['latest1', 'latest2']);
  expect(api.getRepeatedErrors).toHaveBeenCalledWith([
    { task_id: 't1', wrong: 1, total: 1, work_indexes: [0] },
    { task_id: 't2', wrong: 0, total: 1, work_indexes: [] },
  ], expect.objectContaining({ topicId: 'topic', minWrong: 3 }));
});
