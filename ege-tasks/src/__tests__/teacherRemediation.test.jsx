import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from 'antd';
import TeacherResultsDashboard from '../components/worksheet/TeacherResultsDashboard';
const api = vi.hoisted(() => ({ getAttemptsBySession: vi.fn(), getSession: vi.fn(), getSessionsByIds: vi.fn(),
  getAnswersForHeatmap: vi.fn(), getLessonsByMaterialId: vi.fn(async () => []), getResultTasks: vi.fn(async () => []), getShownTaskImages: vi.fn(async () => []), getTaskImageUrl: vi.fn(() => null), getAchievements: vi.fn(), updateSession: vi.fn() }));
vi.mock('../services/pocketbase', () => ({ api }));
vi.mock('../components/MathRenderer', () => ({ default: ({ text }) => <span>{text}</span> }));
vi.mock('../components/worksheet/ClassRemediationModal', () => ({ default: () => null }));
const session = { id: 's1', work: 'w1', is_open: true, allow_remediation: false };
beforeEach(() => { vi.clearAllMocks(); api.getAchievements.mockResolvedValue([]); api.getSession.mockResolvedValue(session); api.getSessionsByIds.mockResolvedValue([session]); });
afterEach(cleanup);
describe('учитель: РНО в результатах', () => {
  it('показывает оба балла и оба ответа, включая пустой ответ РНО', async () => {
    api.getAttemptsBySession.mockResolvedValue([{ id: 'a1', session: 's1', student_name: 'Ученик', status: 'submitted', score: 1, total: 2,
      remediation: { applied: true, submitted_at: '2026-11-24', original_score: 0, score: 1,
        original_answers: { t1: { answer_raw: '3', is_correct: false }, t2: { answer_raw: '4', is_correct: false } },
        answers: { t1: { answer_raw: '5', is_correct: true }, t2: { answer_raw: '', is_correct: false } } },
      expand: { variant: { tasks: ['t1', 't2'], number: 1 } } }]);
    api.getAnswersForHeatmap.mockResolvedValue([{ id: 'ans1', attempt: 'a1', task: 't1', answer_raw: '5', is_correct: true }, { id: 'ans2', attempt: 'a1', task: 't2', answer_raw: '', is_correct: false }]);
    render(<App><TeacherResultsDashboard sessionId="s1" /></App>);
    fireEvent.click(await screen.findByRole('button', { name: 'Ученик' }));
    expect(await screen.findByText(/^0 \/ 1 из 2/)).toBeInTheDocument();
    expect(await screen.findByText('3 / 5')).toBeInTheDocument();
    expect(screen.getByText('4 / (пусто)')).toBeInTheDocument();
    expect(screen.getAllByText('· после работы над ошибками')).toHaveLength(2);
  });
  const people = [
    { id: 'a1', session: 's1', student: 'x', student_name: 'Белова Анна', status: 'submitted', score: 1, total: 2,
      remediation: { applied: true, submitted_at: '2026-11-24', original_score: 0, score: 1, original_answers: {}, answers: {} } },
    { id: 'a2', session: 's1', student: 'y', student_name: 'Волков Борис', status: 'submitted', score: 1, total: 2 },
    { id: 'a3', session: 's1', student: '', device_id: 'paper-scan', student_name: 'Громова Вера', status: 'submitted', score: 0, total: 2 },
    { id: 'a4', session: 's1', student: 'z', student_name: 'Дымов Глеб', status: 'submitted', score: 2, total: 2 },
  ];
  // Сервер помнит выдачу: иначе повторное чтение вернуло бы прежнюю.
  const setup = async (extra, attempts = people) => {
    let stored = { ...session, ...extra };
    api.getSessionsByIds.mockImplementation(async () => [stored]);
    api.getAnswersForHeatmap.mockResolvedValue([]);
    api.updateSession.mockImplementation(async (id, patch) => { stored = { ...stored, ...patch }; return stored; });
    api.getAttemptsBySession.mockResolvedValue(attempts);
    render(<App><TeacherResultsDashboard sessionId="s1" /></App>);
    return screen.findByRole('button', { name: /^Работа над ошибками/ });
  };

  it('кнопка на экране: открывает режим вместе с приёмом и результатами, показывает, кто сделал', async () => {
    const button = await setup({ is_open: false, results_hidden: true });
    fireEvent.click(button);
    expect(await screen.findByText(/откроется приём ответов/)).toBeInTheDocument();
    expect(screen.getByText(/увидят свои результаты/)).toBeInTheDocument();
    expect(screen.queryByText(/строгий срок/)).toBeNull();
    expect(screen.getByText('С ошибками сдали 3 из 4.')).toBeInTheDocument();
    expect(screen.getByText(/онлайн исправить не смогут: Громова Вера/)).toBeInTheDocument();
    expect(api.updateSession).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Открыть ученикам' }));
    expect(await screen.findByText('Открыта ученикам. Сделали 1 из 2')).toBeInTheDocument();
    expect(api.updateSession.mock.calls).toEqual([['s1', { allow_remediation: true, is_open: true, results_hidden: false }]]);
    expect(screen.getByText('Ещё не сделали:').parentElement).toHaveTextContent(/: Волков Борис$/);
    expect(button).toHaveTextContent('Работа над ошибками: 1 из 2');
    fireEvent.click(screen.getByRole('button', { name: 'Закрыть работу над ошибками' }));
    await waitFor(() => expect(button).toHaveTextContent(/^Работа над ошибками$/));
    expect(api.updateSession).toHaveBeenLastCalledWith('s1', { allow_remediation: false });
  });

  it('включена, но срок истёк — сказано, что недоступна, и чинится той же кнопкой', async () => {
    fireEvent.click(await setup({ allow_remediation: true, strict_deadline: true, deadline: '2026-01-01 00:00:00.000Z' }));
    expect(await screen.findByText(/ученикам сейчас недоступна/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Открыть ученикам' }));
    await waitFor(() => expect(api.updateSession).toHaveBeenCalledWith('s1', { strict_deadline: false }));
    expect(await screen.findByText(/Открыта ученикам/)).toBeInTheDocument();
  });

  it('сбой записи — режим не выглядит открытым', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    fireEvent.click(await setup({}));
    api.updateSession.mockRejectedValue(new Error('x'));
    fireEvent.click(await screen.findByRole('button', { name: 'Открыть ученикам' }));
    expect(await screen.findByText(/Не удалось сохранить/)).toBeInTheDocument();
    expect(screen.queryByText(/Открыта ученикам\./)).toBeNull();
    log.mockRestore();
  });

  it('у теста режима нет — и кнопки нет', async () => {
    api.getSessionsByIds.mockResolvedValue([{ ...session, work: '', mc_test: 'm' }]);
    api.getAttemptsBySession.mockResolvedValue(people);
    render(<App><TeacherResultsDashboard sessionId="s1" /></App>);
    expect(await screen.findByRole('button', { name: 'Действия' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Работа над ошибками/ })).toBeNull();
  });
});
