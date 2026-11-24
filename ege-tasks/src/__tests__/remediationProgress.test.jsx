import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import StudentProgressPage from '../components/student/StudentProgressPage';
import StudentResultPage from '../components/student/StudentResultPage';
import { buildGrid, collectOnline, indexMarks } from '../utils/classJournal';

const api = vi.hoisted(() => ({ getAuthStudent: vi.fn(), getAttemptsByStudentAllWithWorks: vi.fn(),
  getAttemptAnswers: vi.fn(), getVariant: vi.fn(), submitWorkRemediation: vi.fn() }));
vi.mock('../services/pocketbase', () => ({ api }));
vi.mock('../components/MathRenderer', () => ({ default: ({ text }) => <span>{text}</span> }));
const tasks = [{ id: 't1', statement_md: 'Первая задача' }, { id: 't2', statement_md: 'Исправляемая задача' }];
const session = { id: 's1', work: 'w1', is_open: true, allow_remediation: true, passing_score: 2,
  created: '2026-11-24T09:00:00Z', expand: { work: { id: 'w1', title: 'Векторы' } } };
const remediation = { applied: true, submitted_at: '2026-11-24T09:10:00Z', original_score: 1, total: 2, score: 2, fixed: 1,
  answers: { t2: { answer_raw: '60', is_correct: true } },
  original_answers: { t1: { answer_raw: '1', is_correct: true }, t2: { answer_raw: '90', is_correct: false } } };
const attempt = { id: 'a1', student: 'st1', variant: 'v1', session: 's1', created: '2026-11-24T09:00:00Z',
  submitted_at: '2026-11-24T09:05:00Z', status: 'submitted', score: 2, total: 2, remediation, expand: { session } };
const answers = tasks.map((task, i) => ({ id: 'ans' + i, task: task.id, answer_raw: i ? '60' : '1', is_correct: true, expand: { task } }));
beforeEach(() => {
  vi.clearAllMocks(); localStorage.clear();
  api.getAuthStudent.mockReturnValue({ id: 'st1' });
  api.getAttemptsByStudentAllWithWorks.mockResolvedValue([attempt]);
  api.getAttemptAnswers.mockResolvedValue(answers);
  api.getVariant.mockResolvedValue({ tasks: tasks.map(t => t.id), expand: { tasks } });
});
afterEach(cleanup);

describe('единый результат после РНО', () => {
  it('прогресс показывает исправленный ответ, статус и итог, исходный ответ отдельно', async () => {
    const { container } = render(<StudentProgressPage initialAttemptId="a1" />);
    await screen.findByText('Исправляемая задача');
    expect(screen.getByText('2/2')).toBeInTheDocument();
    expect(screen.getByText('2 верно')).toBeInTheDocument();
    expect(container.querySelectorAll('.sp-answer-item--correct')).toHaveLength(2);
    expect(screen.getByText('90').tagName).toBe('DEL');
    expect(screen.getByText('60').closest('del')).toBeNull();
  });
  it('пустой второй ответ остаётся текущей ошибкой', async () => {
    const failed = { ...attempt, score: 1, remediation: { ...remediation, score: 1, fixed: 0,
      answers: { t2: { answer_raw: '', is_correct: false } } } };
    api.getAttemptsByStudentAllWithWorks.mockResolvedValue([failed]);
    api.getAttemptAnswers.mockResolvedValue([answers[0], { ...answers[1], answer_raw: '', is_correct: false }]);
    const { container } = render(<StudentProgressPage initialAttemptId="a1" />);
    await screen.findByText('Исправляемая задача');
    expect(screen.getByText('1/2')).toBeInTheDocument();
    expect(screen.getByText('(пусто)').closest('.sp-answer-item')).toHaveClass('sp-answer-item--wrong');
    expect(container.querySelectorAll('del')).toHaveLength(1);
  });
  it('журнал учитывает новый процент, оценку, зачёт и историю; ручная отметка главнее', () => {
    const { columns, cells } = collectOnline([attempt]);
    const col = { ...columns.get('w:w1'), id: 'col1', online: true };
    const grid = buildGrid([{ id: 'st1' }], [col], indexMarks([]), cells, { mode: 'percent' });
    expect(grid.rows[0].cells[0]).toMatchObject({ text: '100%', grade: 5, status: { kind: 'passed', score: 2 } });
    expect(grid.rows[0].summary.avg).toBe(5);
    expect(grid.rows[0].cells[0].tip).toContain('первоначально 1 из 2; после РНО 2 из 2');
    const manual = buildGrid([{ id: 'st1' }], [col], indexMarks([{ col: 'col1', student: 'st1', value: '50' }]), cells, { mode: 'percent' });
    expect(manual.rows[0].cells[0]).toMatchObject({ kind: 'override', text: '50%' });
  });
  it('перепроверка учителем главнее снимка РНО в прогрессе', async () => {
    api.getAttemptsByStudentAllWithWorks.mockResolvedValue([{ ...attempt, score: 1 }]);
    api.getAttemptAnswers.mockResolvedValue([answers[0], { ...answers[1], answer_raw: 'проверено', is_correct: false }]);
    render(<StudentProgressPage initialAttemptId="a1" />);
    expect(await screen.findByText('проверено')).toBeInTheDocument();
    expect(screen.getByText('1/2')).toBeInTheDocument();
    expect(screen.queryByText('60')).toBeNull();
  });
  it('сразу после отправки обновляет балл, зачёт и карточку без перезагрузки', async () => {
    const original = { ...attempt, score: 1, remediation: null };
    const initial = [answers[0], { ...answers[1], answer_raw: '90', is_correct: false }];
    api.getAttemptAnswers.mockImplementation(async () => api.submitWorkRemediation.mock.calls.length ? answers : initial);
    api.submitWorkRemediation.mockResolvedValue({ score: 2, remediation });
    function Result() {
      const [current, setAttempt] = useState(original);
      return <StudentResultPage studentSession={{ attempt: current, setAttempt, session, tasks, passingScore: 2, bestAttempt: original }} />;
    }
    const { container } = render(<Result />);
    fireEvent.click(await screen.findByText('Начать работу над ошибками'));
    fireEvent.change(screen.getByLabelText('Новый ответ на задание 2'), { target: { value: '60' } });
    fireEvent.click(screen.getByText('Отправить РНО'));
    await screen.findByText('Работа над ошибками сдана');
    expect(screen.getByText('2 из 2')).toBeInTheDocument();
    expect(screen.getByText('Зачёт')).toBeInTheDocument();
    expect(await screen.findByText('60')).toBeInTheDocument();
    expect(container.querySelectorAll('.remediation-fixed')).toHaveLength(1);
    expect(screen.getByText('60').closest('del')).toBeNull();
  });
});
