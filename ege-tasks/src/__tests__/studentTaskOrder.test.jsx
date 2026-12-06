import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import StudentProgressPage from '../components/student/StudentProgressPage';
import StudentResultPage from '../components/student/StudentResultPage';

const api = vi.hoisted(() => ({
  getAuthStudent: vi.fn(),
  getAttemptsByStudentAllWithWorks: vi.fn(),
  getAttemptAnswers: vi.fn(),
  getVariant: vi.fn(),
}));
vi.mock('../services/pocketbase', () => ({ api }));
vi.mock('../components/MathRenderer', () => ({ default: ({ text }) => <span>{text}</span> }));

const tasks = [
  { id: 't3', statement_md: 'Условие первой задачи' },
  { id: 't1', statement_md: 'Условие второй задачи' },
  { id: 't2', statement_md: 'Условие третьей задачи' },
];
const attempt = { id: 'a1', variant: 'v1', status: 'submitted', created: '2026-11-11T09:00:00Z', total: 3, score: 0 };
const variant = {
  tasks: ['t1', 't2', 't3'],
  order: [{ taskId: 't2', position: 2 }, { taskId: 't3', position: 0 }, { taskId: 't1', position: 1 }],
  expand: { tasks: [tasks[1], tasks[2], tasks[0]] },
};
const answer = task => ({ id: `a-${task.id}`, task: task.id, is_correct: false, expand: { task } });

beforeEach(() => {
  localStorage.clear();
  api.getAuthStudent.mockReturnValue({ id: 'student' });
  api.getAttemptsByStudentAllWithWorks.mockResolvedValue([attempt]);
  api.getAttemptAnswers.mockResolvedValue([answer(tasks[2]), answer(tasks[0])]);
  api.getVariant.mockResolvedValue(variant);
});
afterEach(cleanup);

describe('порядок задач в ученическом разборе', () => {
  it.each([
    ['позиции в варианте', variant.order],
    ['старый список ID', ['t3', 't1', 't2']],
  ])('«Прогресс» учитывает %s и сохраняет номера при пропуске ответа', async (_, order) => {
    api.getVariant.mockResolvedValue({ ...variant, order });
    // Условие обычной работы подгружается из варианта, если ответ вернулся без expand.
    api.getAttemptAnswers.mockResolvedValue([{ id: 'a-t2', task: 't2' }, { id: 'a-t3', task: 't3' }]);
    const { container } = render(<StudentProgressPage initialAttemptId={attempt.id} />);
    await screen.findByText(tasks[0].statement_md);
    const rows = [...container.querySelectorAll('.sp-answer-item')];
    expect(rows.map(row => row.querySelector('.sp-answer-badge').textContent)).toEqual(['1', '3']);
    expect(rows.map(row => row.querySelector('.sp-answer-statement').textContent))
      .toEqual([tasks[0].statement_md, tasks[2].statement_md]);
  });

  it('«Прогресс» для теста с выбором использует порядок именно выданного варианта', async () => {
    const mcTest = { variants: [
      { number: 1, tasks: [{ task_id: 't2' }, { task_id: 't3' }] },
      { number: 2, tasks: tasks.map(task => ({ task_id: task.id })) },
    ] };
    api.getAttemptsByStudentAllWithWorks.mockResolvedValue([{
      ...attempt, variant: '', mc_variant: 2, expand: { session: { expand: { mc_test: mcTest } } },
    }]);
    const { container } = render(<StudentProgressPage initialAttemptId={attempt.id} />);
    await screen.findByText(tasks[0].statement_md);
    const rows = [...container.querySelectorAll('.sp-answer-item')];
    expect(rows.map(row => row.querySelector('.sp-answer-badge').textContent)).toEqual(['1', '3']);
    expect(rows[0]).toHaveTextContent(tasks[0].statement_md);
  });

  it('экран после сдачи показывает ошибки по возрастанию номера задачи', async () => {
    const { container } = render(<StudentResultPage studentSession={{ attempt, tasks, session: {} }} />);
    await waitFor(() => {
      const labels = [...container.querySelectorAll('.error-task .task-number')];
      expect(labels.map(label => label.textContent)).toEqual(['Задача 1', 'Задача 3']);
    });
  });
});
