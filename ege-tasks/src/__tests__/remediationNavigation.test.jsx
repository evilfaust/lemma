import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, renderHook, waitFor, render, screen } from '@testing-library/react';
import { useStudentSession } from '../hooks/useStudentSession';
import StudentRemediation from '../components/student/StudentRemediation';
const api = vi.hoisted(() => ({ getSession: vi.fn(), getAttemptsByStudent: vi.fn(), getAttemptsByDevice: vi.fn(), getVariant: vi.fn(), updateAttempt: vi.fn() }));
vi.mock('../services/pocketbase', () => ({ api }));
vi.mock('../components/MathRenderer', () => ({ default: ({ text }) => <span>{text}</span> }));
const old = { id: 'old', student: 'student', session: 's1', variant: 'v1', status: 'submitted', score: 0, total: 1, created: '2025-01-01' };
const latest = { id: 'latest', student: 'student', session: 's1', variant: 'v2', status: 'started', created: '2026-12-01' };
const session = { id: 's1', work: 'w1', is_open: true, allow_remediation: true };
beforeEach(() => {
  vi.clearAllMocks(); window.history.replaceState({}, '', '/student/s1');
  api.getSession.mockResolvedValue(session);
  api.getAttemptsByStudent.mockResolvedValue([latest, old]);
  api.getAttemptsByDevice.mockResolvedValue([]);
  api.getVariant.mockImplementation(async id => ({ id, tasks: ['t1'], expand: { tasks: [{ id: 't1', statement_md: 'Задание' }] } }));
});
afterEach(() => { cleanup(); window.history.replaceState({}, '', '/'); });
describe('прямой вход в РНО', () => {
  it('открывает указанную старую попытку и её вариант вместо новой начатой', async () => {
    const { result } = renderHook(() => useStudentSession('s1', 'device', 'student', 'old'));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.attempt.id).toBe('old');
    expect(result.current.variant.id).toBe('v1');
    expect(api.updateAttempt).not.toHaveBeenCalled();
  });
  it.each([' чужая ', 'latest'])('не подменяет недоступную/несданную попытку последней: %s', async id => {
    const { result } = renderHook(() => useStudentSession('s1', 'device', 'student', id));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.attempt).toBeNull();
    expect(result.current.error).toContain('сданную попытку');
    expect(api.getVariant).not.toHaveBeenCalled();
  });
  it('без специальной ссылки сохраняет обычный выбор последней попытки', async () => {
    const { result } = renderHook(() => useStudentSession('s1', 'device', 'student'));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.attempt.id).toBe('latest');
  });
  it('по ссылке сразу показывает поля РНО с сохранённым черновиком', async () => {
    window.history.replaceState({}, '', '/student/s1?remediation=old#work-remediation');
    localStorage.setItem('ege_remediation_old', JSON.stringify({ t1: '42' }));
    render(<StudentRemediation studentSession={{ attempt: old, session, tasks: [{ id: 't1', statement_md: 'Ошибка' }], setAttempt: vi.fn() }}
      wrongAnswers={[{ id: 'ans', task: 't1', is_correct: false }]} />);
    expect(await screen.findByLabelText('Новый ответ на задание 1')).toHaveValue('42');
    expect(screen.queryByText('Начать работу над ошибками')).toBeNull();
    expect(screen.getByRole('region', { name: 'Работа над ошибками' })).toHaveFocus();
    localStorage.removeItem('ege_remediation_old');
  });
});
