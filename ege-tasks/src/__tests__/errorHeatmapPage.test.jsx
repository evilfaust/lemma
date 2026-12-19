import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { App } from 'antd';
import ErrorHeatmap from '../components/ErrorHeatmap';
import HeatmapReport from '../components/heatmap/HeatmapReport';

const api = vi.hoisted(() => ({
  getWorks: vi.fn(),
  getSessionsByWorks: vi.fn(),
  getAttemptsForHeatmap: vi.fn(),
  getAnswersForHeatmap: vi.fn(),
  getTask: vi.fn(),
  createWork: vi.fn(),
  createVariant: vi.fn(),
  createSession: vi.fn(),
}));
vi.mock('../services/pocketbase', () => ({ api }));
vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({ canEdit: true }),
  useOptionalAuth: () => ({ canEdit: true }),
}));
vi.mock('../contexts/ReferenceDataContext', () => ({
  useReferenceData: () => ({ topics: [{ id: 'topic1', title: 'Дроби' }] }),
}));

describe('общая тепловая карта', () => {
  it('строит карту по темам выбранных работ и показывает ошибки в сводке', async () => {
    api.getWorks.mockResolvedValue([{ id: 'work1', title: 'Контрольная по дробям' }]);
    api.getSessionsByWorks.mockResolvedValue([{ id: 'session1', work: 'work1' }]);
    api.getAttemptsForHeatmap.mockResolvedValue([
      { id: 'a1', session: 'session1', student: 'student1', student_name: 'Иванов Иван', status: 'submitted', score: 0, total: 1 },
    ]);
    api.getAnswersForHeatmap.mockResolvedValue([
      { id: 'x1', attempt: 'a1', task: 't1', answer_raw: '12', is_correct: false, expand: { task: { topic: 'topic1', answer: '18' } } },
      { id: 'x2', attempt: 'a1', task: 't2', answer_raw: '', is_correct: false, expand: { task: { topic: 'topic1' } } },
      { id: 'x3', attempt: 'a1', task: 't3', answer_raw: '24', is_correct: true, expand: { task: { topic: 'topic1' } } },
    ]);
    api.getTask.mockResolvedValue({ id: 't1', statement_md: 'Найдите значение дроби.', answer: '18' });

    render(<ErrorHeatmap />);
    const input = screen.getByRole('combobox', { name: 'Работы для анализа' });
    fireEvent.mouseDown(input);
    fireEvent.click(await screen.findByText('Контрольная по дробям'));
    expect(api.getAttemptsForHeatmap).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /Построить карту/ }));
    const summary = await screen.findByRole('button', { name: /Сводка по столбцу «Дроби»/ });
    expect(summary).toHaveTextContent('33%');
    expect(within(summary).getByText('1/3')).toBeVisible();
    expect(summary).toHaveAccessibleName(/Учеников с данными: 1/);
    expect(api.getSessionsByWorks).toHaveBeenCalledWith(['work1'], { strict: true });
    expect(api.getAnswersForHeatmap).toHaveBeenCalledWith(['a1'], { byTopic: true });
    fireEvent.click(summary);
    expect((await screen.findByText('12')).closest('.eh-answer-value')).toHaveClass('eh-answer-value--error');
    const wrongBucket = screen.getByText('12').closest('details');
    expect(within(wrongBucket).getByText('Иванов Иван')).not.toBeVisible();
    fireEvent.click(within(wrongBucket).getByText('1 уч.'));
    expect(within(wrongBucket).getByText('Иванов Иван')).toBeVisible();
    expect(screen.getByText('Ответ пропущен')).toHaveClass('eh-answer-value--skipped');
    expect(screen.getByText('Верный ответ')).toBeVisible();
    expect(screen.getByText('18').closest('.eh-answer-value')).toHaveClass('eh-answer-value--expected');
    expect(screen.queryByText('Найдите значение дроби.')).not.toBeInTheDocument();
    expect(api.getTask).not.toHaveBeenCalled();
    fireEvent.click(screen.getAllByRole('button', { name: 'Открыть задачу' })[0]);
    expect(await screen.findByText('Найдите значение дроби.')).toBeVisible();
    expect(screen.getAllByText('Верный ответ')).toHaveLength(1);
    fireEvent.click(screen.getByRole('switch', { name: 'Ошибки и пропуски' }));
    expect(screen.getByText('24').closest('.eh-answer-value')).toHaveClass('eh-answer-value--correct');
  });

  it('разделяет задачи разных вариантов и переносит выбранных учеников и их задачи в окно отработки', async () => {
    const attempts = ['Анна', 'Борис', 'Вера'].map((name, index) => ({
      id: `a${index}`, student: `s${index}`, student_name: name, status: 'submitted',
      expand: { variant: { number: index === 2 ? 2 : 1, tasks: [index === 2 ? 't2' : 't1'] } },
    }));
    const answers = attempts.map((attempt, index) => ({
      id: `x${index}`, attempt: attempt.id, task: attempt.expand.variant.tasks[0],
      is_correct: false, answer_raw: '9', expand: { task: { code: index === 2 ? 'Б9-002' : 'Б9-001' } },
    }));
    api.createWork.mockResolvedValue({ id: 'work2', title: 'Работа над ошибками' });
    api.createVariant.mockResolvedValue({ id: 'variant2' });
    api.createSession.mockRejectedValueOnce(new Error('Сеть недоступна')).mockResolvedValue({ id: 'session2' });

    render(<App><HeatmapReport data={{ attempts, answers }} /></App>);
    fireEvent.click(screen.getByRole('button', { name: /Сводка по столбцу/ }));
    expect(within(screen.getByRole('region', { name: 'Задача Б9-001' })).getByText('2 уч.')).toBeVisible();
    expect(within(screen.getByRole('region', { name: 'Задача Б9-002' })).getByText('1 уч.')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Собрать работу над ошибками' }));
    const form = within((await screen.findByText('Работа над ошибками', { selector: '.ant-modal-title' })).closest('[role="dialog"]'));
    expect(form.getByRole('checkbox', { name: 'Анна' })).toBeChecked();
    expect(form.getByRole('checkbox', { name: 'Борис' })).toBeChecked();
    expect(form.getByRole('checkbox', { name: 'Вера' })).toBeChecked();
    expect(form.getByRole('checkbox', { name: 'Б9-001' })).toBeChecked();
    expect(form.getByRole('checkbox', { name: 'Б9-002' })).toBeChecked();
    expect(api.createWork).not.toHaveBeenCalled();

    fireEvent.click(form.getByRole('checkbox', { name: 'Вера' }));
    expect(form.queryByRole('checkbox', { name: 'Б9-002' })).not.toBeInTheDocument();
    fireEvent.click(form.getByRole('button', { name: 'Создать и получить ссылку (1)' }));
    expect(await form.findByText('Работа уже создана. Повторите получение ссылки.')).toBeVisible();
    fireEvent.click(form.getByRole('button', { name: 'Повторить получение ссылки (1)' }));
    expect(await form.findByText('Работа создана. Передайте ссылку выбранным ученикам.')).toBeVisible();
    expect(form.getByText('Анна, Борис')).toBeVisible();
    expect(api.createVariant).toHaveBeenCalledWith(expect.objectContaining({ work: 'work2', tasks: ['t1'] }));
    expect(api.createWork).toHaveBeenCalledOnce();
    expect(api.createVariant).toHaveBeenCalledOnce();
  });

  it('на узкой карте листает задания и учеников, сохраняя сводку по всем ученикам', () => {
    const width = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(230);
    const attempts = Array.from({ length: 15 }, (_, index) => ({
      id: `a${index}`, student: `s${index}`, student_name: `Ученик ${index + 1}`, status: 'submitted',
      expand: { variant: { number: 1, tasks: ['t1', 't2', 't3'] } },
    }));
    const answers = [{ id: 'x', attempt: 'a14', task: 't3', is_correct: false, answer_raw: '7' }];

    try {
      render(<HeatmapReport data={{ attempts, answers }} />);
      const table = within(screen.getByRole('table'));
      expect(table.getByRole('columnheader', { name: '№2' })).toBeVisible();
      expect(table.queryByRole('columnheader', { name: '№3' })).not.toBeInTheDocument();
      expect(table.queryByRole('rowheader', { name: 'Ученик 15' })).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Задания: следующая страница' }));
      expect(table.getByRole('columnheader', { name: '№3' })).toBeVisible();
      expect(table.getByRole('button', { name: /Сводка.*№3.*Верно 0 из 1/ })).toBeVisible();
      fireEvent.click(screen.getByRole('button', { name: 'Ученики: следующая страница' }));
      expect(table.getByRole('rowheader', { name: 'Ученик 15' })).toBeVisible();
    } finally {
      width.mockRestore();
    }
  });
  it('карта класса: работы выбраны заранее, строится сама и только по ученикам класса (v3.9.582)', async () => {
    vi.clearAllMocks();
    api.getWorks.mockResolvedValue([{ id: 'work1', title: 'Контрольная по дробям' }]);
    api.getSessionsByWorks.mockResolvedValue([{ id: 'session1', work: 'work1' }]);
    api.getAttemptsForHeatmap.mockResolvedValue([
      { id: 'a1', session: 'session1', student: 'mine', student_name: 'Свой Ученик', status: 'submitted' },
      { id: 'a2', session: 'session1', student: 'other', student_name: 'Чужой Ученик', status: 'submitted' },
    ]);
    api.getAnswersForHeatmap.mockResolvedValue([
      { id: 'x1', attempt: 'a1', task: 't1', answer_raw: '1', is_correct: false, expand: { task: { topic: 'topic1' } } },
    ]);
    render(<ErrorHeatmap embedded autoBuild initialWorkIds={['work1']} studentIds={['mine']} />);
    await waitFor(() => expect(api.getAnswersForHeatmap).toHaveBeenCalledWith(['a1'], { byTopic: true }));
    expect(api.getSessionsByWorks).toHaveBeenCalledWith(['work1'], { strict: true });
    expect(screen.queryByRole('heading', { name: 'Тепловая карта ошибок' })).not.toBeInTheDocument();
    expect(await screen.findByRole('button', { name: /Сводка по столбцу «Дроби»/ })).toHaveAccessibleName(/Учеников с данными: 1/);
  });
});
