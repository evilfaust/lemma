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
  it('обновляет выключатель РНО на месте после сохранения', async () => {
    api.getAttemptsBySession.mockResolvedValue([]); api.updateSession.mockResolvedValue({ ...session, allow_remediation: true });
    render(<App><TeacherResultsDashboard sessionId="s1" /></App>);
    fireEvent.click(await screen.findByRole('button', { name: 'Действия' }));
    const toggle = await screen.findByRole('switch', { name: 'Разрешать работу над ошибками' });
    expect(toggle).not.toBeChecked(); fireEvent.click(toggle);
    await waitFor(() => expect(toggle).toBeChecked());
    expect(api.updateSession).toHaveBeenCalledWith('s1', { allow_remediation: true });
  });
});
