import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from 'antd';
import { expect, it, vi } from 'vitest';
import TopicCoverageTab from '../components/bank/TopicCoverageTab';

const api = vi.hoisted(() => ({
  getTeachingGroups: vi.fn(),
  getGroupTestSessions: vi.fn(),
  getVariantsByWorks: vi.fn(),
  getTopicCoverage: vi.fn(),
  getTask: vi.fn(),
  getTaskImages: vi.fn(),
  getTaskImageUrl: vi.fn(),
}));

vi.mock('../services/pocketbase', () => ({ api }));
vi.mock('../components/TaskStatementRenderer', () => ({ default: ({ text }) => text }));
vi.mock('../components/task-basket/TaskBasketButton', () => ({
  default: ({ task }) => <button>В подборку {task.code}</button>,
}));

it('строит карту по уникальным задачам назначенных вариантов и открывает пример', async () => {
  api.getTeachingGroups.mockResolvedValue([
    { id: 'group', name: '10 класс', prev_group: 'previous' },
    { id: 'previous', name: '9 класс', archived: true },
  ]);
  api.getGroupTestSessions.mockResolvedValue([{ work: 'work' }, { work: 'work' }]);
  api.getVariantsByWorks.mockResolvedValue([
    { work: 'work', tasks: ['first', 'second'] },
    { work: 'work', tasks: ['first', 'third'] },
  ]);
  api.getTopicCoverage.mockResolvedValue({
    groups: [{
      id: 'family', assigned: 0, total: 3, assigned_examples: [],
      example_id: 'example', example_code: 'ТЗ-11', example_preview: 'Задача про бассейн',
    }],
    total_tasks: 10, indexed_tasks: 8, ungrouped_tasks: 5, assigned_tasks: 3,
    covered_families: 0, assigned_without_vector: 0,
  });
  api.getTask.mockResolvedValue({ id: 'example', code: 'ТЗ-11', statement_md: 'Полное условие' });
  api.getTaskImages.mockResolvedValue({ condition: [] });

  render(<App><TopicCoverageTab topics={[
    { id: 'topic', title: 'Текстовые задачи', exam_type: 'ege_base' },
    { id: 'oge', title: 'Текстовые задачи', exam_type: 'oge' },
    { id: 'other', title: 'Летнее ДЗ' },
  ]} canEdit /></App>);
  await waitFor(() => expect(screen.getByRole('combobox', { name: 'Группа' })).not.toBeDisabled());
  fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Группа' }));
  fireEvent.click(await screen.findByText('10 класс', { selector: '.ant-select-item-option-content' }));
  const topic = screen.getByRole('combobox', { name: 'Тема' });
  const context = screen.getByRole('combobox', { name: 'Контекст' });
  const build = screen.getByRole('button', { name: 'Построить карту' });
  expect(topic).toBeDisabled();
  fireEvent.mouseDown(context);
  fireEvent.click(await screen.findByText('ЕГЭ база', { selector: '.ant-select-item-option-content' }));
  fireEvent.mouseDown(topic);
  expect(await screen.findAllByRole('option', { name: 'Текстовые задачи' })).toHaveLength(1);
  fireEvent.click(await screen.findByText('Текстовые задачи', { selector: '.ant-select-item-option-content' }));
  fireEvent.click(build);

  expect(await screen.findByText('Не встречалось')).toBeInTheDocument();
  expect(api.getGroupTestSessions).toHaveBeenCalledWith(['group', 'previous'], { since: expect.any(String) });
  expect(api.getVariantsByWorks).toHaveBeenCalledWith(['work'], { fields: 'id,work,tasks', strict: true });
  expect(api.getTopicCoverage).toHaveBeenCalledWith('topic', ['first', 'second', 'third'], {
    signal: expect.any(AbortSignal),
  });
  fireEvent.click(screen.getByRole('button', { name: 'ТЗ-11' }));
  expect(await screen.findByText('Полное условие')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'В подборку ТЗ-11' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Close' }));
  fireEvent.mouseDown(context);
  fireEvent.click(await screen.findByText('Без контекста', { selector: '.ant-select-item-option-content' }));
  expect(build).toBeDisabled();
  expect(screen.queryByText('Не встречалось')).not.toBeInTheDocument();
  fireEvent.mouseDown(topic);
  expect(await screen.findByRole('option', { name: 'Летнее ДЗ' })).toBeInTheDocument();
});
