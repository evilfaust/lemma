import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from 'antd';
import StudentResultPage from '../components/student/StudentResultPage';
import RemediationSetting from '../components/worksheet/RemediationSetting';
const api = vi.hoisted(() => ({ getAttemptAnswers: vi.fn(), submitWorkRemediation: vi.fn(), updateSession: vi.fn() }));
vi.mock('../services/pocketbase', () => ({ api }));
vi.mock('../components/MathRenderer', () => ({ default: ({ text }) => <span>{text}</span> }));
const tasks = [{ id: 't1', statement_md: 'Верное задание' }, { id: 't2', statement_md: 'Ошибка' }, { id: 't3', statement_md: 'Пропуск' }];
const answers = tasks.map((task, i) => ({ id: 'a' + i, task: task.id, answer_raw: i === 2 ? '' : '2', is_correct: i === 0, expand: { task } }));
function session(extra = {}) { return { session: { id: 's1', work: 'w1', is_open: true, allow_remediation: true, ...extra }, tasks,
  attempt: { id: 'attempt', status: 'submitted', score: 1, total: 3 }, setAttempt: vi.fn() }; }
beforeEach(() => { vi.clearAllMocks(); localStorage.clear(); api.getAttemptAnswers.mockResolvedValue(answers); });
afterEach(cleanup);
const show = s => render(<App><StudentResultPage studentSession={s} /></App>);
describe('ученическая РНО', () => {
  it('предлагает только ошибочные задания с исходными номерами и отправляет их один раз', async () => {
    const s = session(); show(s);
    fireEvent.click(await screen.findByText('Начать работу над ошибками'));
    expect(screen.queryByLabelText('Новый ответ на задание 1')).toBeNull();
    fireEvent.change(screen.getByLabelText('Новый ответ на задание 2'), { target: { value: '0,5' } });
    expect(screen.getByLabelText('Новый ответ на задание 3')).toHaveValue('');
    const remediation = { submitted_at: '2026-11-24', score: 2, total: 3, fixed: 1, answers: {} };
    api.submitWorkRemediation.mockResolvedValue({ remediation });
    fireEvent.click(screen.getByText('Отправить РНО'));
    await waitFor(() => expect(s.setAttempt).toHaveBeenCalled());
    expect(api.submitWorkRemediation).toHaveBeenCalledWith('attempt', { t2: '0,5', t3: '' });
    expect(s.setAttempt.mock.calls[0][0](s.attempt)).toEqual({ ...s.attempt, score: 2, remediation });
  });
  it.each([{ allow_remediation: false }, { is_open: false }, { results_hidden: true }, { strict_deadline: true, deadline: '2020-01-01' }, { mc_test: 'mc' }])('блокирует РНО: %j', async extra => {
    show(session(extra));
    await waitFor(() => expect(screen.queryByRole('progressbar')).toBeNull());
    expect(screen.queryByText('Начать работу над ошибками')).toBeNull();
  });
  it('оставляет черновик и показывает ошибку при неудачной отправке', async () => {
    show(session()); fireEvent.click(await screen.findByText('Начать работу над ошибками'));
    fireEvent.change(screen.getByLabelText('Новый ответ на задание 2'), { target: { value: '7' } });
    api.submitWorkRemediation.mockRejectedValue({ response: { message: 'Учитель закрыл приём' } });
    fireEvent.click(screen.getByText('Отправить РНО'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Учитель закрыл приём');
    expect(screen.getByLabelText('Новый ответ на задание 2')).toHaveValue('7');
    expect(JSON.parse(localStorage.getItem('ege_remediation_attempt')).t2).toBe('7');
  });
  it('показывает оба результата и больше не предлагает РНО', async () => {
    const s = session(); s.attempt.remediation = { submitted_at: '2026-11-24', original_score: 1, total: 3, score: 2, fixed: 1,
      answers: { t2: { answer_raw: '0,5', is_correct: true } }, original_answers: { t2: { answer_raw: '2', is_correct: false } } };
    show(s);
    expect(await screen.findByText('Работа над ошибками сдана')).toBeInTheDocument();
    expect(screen.getByText('0,5')).toBeInTheDocument();
    expect(screen.getByText('2 из 3')).toBeInTheDocument();
    expect(screen.getByText('0,5').closest('del')).toBeNull();
    expect(screen.getByText('0,5').closest('.error-task')).toHaveClass('remediation-fixed');
    expect(screen.queryByText('Начать работу над ошибками')).toBeNull();
  });
  it('переключатель сохраняет настройку выдачи', async () => {
    const s = session().session, saved = vi.fn(); api.updateSession.mockResolvedValue({ ...s, allow_remediation: false });
    render(<App><RemediationSetting sessions={[s]} onSaved={saved} /></App>);
    fireEvent.click(screen.getByRole('switch', { name: 'Разрешать работу над ошибками' }));
    await waitFor(() => expect(saved).toHaveBeenCalledWith([{ ...s, allow_remediation: false }]));
    expect(api.updateSession).toHaveBeenCalledWith('s1', { allow_remediation: false });
  });
});
