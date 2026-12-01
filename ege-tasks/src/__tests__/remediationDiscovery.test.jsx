import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import StudentHome from '../components/student/StudentHome';
import StudentRemediationOffers from '../components/student/StudentRemediationOffers';
import StudentProgressPage from '../components/student/StudentProgressPage';
import RemediationSetting from '../components/worksheet/RemediationSetting';
import { useRemediationOffers } from '../hooks/useRemediationOffers';
import { App } from 'antd';
const api = vi.hoisted(() => ({
  getMyRemediationAttempts: vi.fn(), getMyDailyTestSummary: vi.fn(), getMyLessons: vi.fn(), getRecentStudentAttempts: vi.fn(),
  getAuthStudent: vi.fn(), getAttemptsByStudentAllWithWorks: vi.fn(), getAttemptsByDeviceAllWithWorks: vi.fn(),
  getAttemptAnswers: vi.fn(), getVariant: vi.fn(), updateSession: vi.fn(),
}));
vi.mock('../shared/services/pocketbase', () => ({ api, default: {} }));
vi.mock('../services/pocketbase', () => ({ api, default: {} }));
vi.mock('../components/student/StudentStereoFeed', () => ({
  useStereoFeed: () => ({ feed: {} }), LiveRoomCards: () => null, TeacherMaterials: () => null, hasTeacherMaterials: () => false,
}));
vi.mock('../student/pwa/InstallApp', () => ({ InstallAppCard: () => null, useInstallAction: () => ({}) }));
vi.mock('../components/lab/interval/StudentIntervalFeed', () => ({ default: () => null }));
vi.mock('../components/student/LessonClassmates', () => ({ default: () => null }));
vi.mock('../components/stories/StudentStoryLauncher', () => ({ default: () => null }));
vi.mock('../components/stories/StoryRewardCards', () => ({ default: () => null }));
vi.mock('../components/MathRenderer', () => ({ default: ({ text }) => <span>{text}</span> }));
const session = { id: 's1', work: 'w1', allow_remediation: true, is_open: true, student_title: 'Уравнения' };
const offer = (id = 'a1') => ({ id, session: 's1', status: 'submitted', score: 0, total: 1, created: '2025-01-01', expand: { session } });
beforeEach(() => {
  vi.clearAllMocks(); localStorage.clear();
  api.getMyRemediationAttempts.mockResolvedValue([]);
  api.getMyDailyTestSummary.mockResolvedValue({});
  api.getMyLessons.mockResolvedValue({ lessons: [], groups: [] });
  api.getRecentStudentAttempts.mockResolvedValue([]);
  api.getAuthStudent.mockReturnValue({ id: 'st1' });
  api.getAttemptsByStudentAllWithWorks.mockResolvedValue([offer()]);
  api.getAttemptsByDeviceAllWithWorks.mockResolvedValue([]);
  api.getAttemptAnswers.mockResolvedValue([{ id: 'ans', task: 't1', is_correct: false }]);
  api.getVariant.mockResolvedValue(null);
});
afterEach(() => { cleanup(); vi.useRealTimers(); });
const home = () => render(<StudentHome student={{ id: 'st1', name: 'Ученик' }} go={vi.fn()} />);
describe('входы в работу над ошибками', () => {
  it('показывает блок в самом низу главной после последних результатов', async () => {
    api.getMyRemediationAttempts.mockResolvedValue([offer()]); api.getRecentStudentAttempts.mockResolvedValue([offer()]);
    const { container } = home();
    await screen.findByRole('heading', { name: 'Работа над ошибками · 1' });
    const sections = [...container.querySelectorAll('.sh-section')];
    expect(sections.at(-1)).toHaveClass('remediation-offers');
    expect(sections.at(-2)).toHaveTextContent('Последние результаты');
    expect(screen.getByRole('link', { name: 'Исправить ошибки: Уравнения' })).toHaveAttribute('href', '/student/s1?remediation=a1#work-remediation');
    expect(screen.queryByText('Пока здесь пусто')).toBeNull();
  });
  it('скрывает пустой блок', async () => {
    home(); await screen.findByText('Пока здесь пусто');
    expect(screen.queryByRole('heading', { name: /Работа над ошибками/ })).toBeNull();
  });
  it('показывает первые три карточки и раскрывает все', () => {
    render(<StudentRemediationOffers attempts={['a1', 'a2', 'a3', 'a4'].map(offer)} />);
    expect(screen.getAllByRole('link')).toHaveLength(3);
    fireEvent.click(screen.getByRole('button', { name: 'Все работы над ошибками · 4' }));
    expect(screen.getAllByRole('link')).toHaveLength(4);
    expect(screen.getByRole('button', { name: 'Свернуть список' })).toHaveAttribute('aria-expanded', 'true');
  });
  it('сообщает об ошибке загрузки и позволяет повторить запрос', async () => {
    api.getMyRemediationAttempts.mockRejectedValueOnce(new Error('offline')).mockResolvedValue([offer()]); home();
    await screen.findByText('Не удалось проверить доступность работы над ошибками.');
    fireEvent.click(screen.getByRole('button', { name: 'Повторить загрузку' }));
    expect(await screen.findByRole('link', { name: /Исправить ошибки/ })).toBeInTheDocument();
  });
  it('подхватывает позднее включение при возвращении и не убирает карточку после просмотра', async () => {
    const { result } = renderHook(() => useRemediationOffers('st1'));
    await waitFor(() => expect(result.current.loading).toBe(false)); expect(result.current.attempts).toEqual([]);
    api.getMyRemediationAttempts.mockResolvedValue([offer()]); fireEvent.focus(window);
    await waitFor(() => expect(result.current.attempts).toHaveLength(1)); fireEvent.focus(window);
    await waitFor(() => expect(api.getMyRemediationAttempts).toHaveBeenCalledTimes(3));
    expect(result.current.attempts).toHaveLength(1);
    api.getMyRemediationAttempts.mockResolvedValue([]); fireEvent.focus(window);
    await waitFor(() => expect(result.current.attempts).toHaveLength(0));
  });
  it('обновляет доступность раз в 30 секунд и убирает таймер при уходе', async () => {
    vi.useFakeTimers(); const { result, unmount } = renderHook(() => useRemediationOffers('st1'));
    await act(async () => {}); api.getMyRemediationAttempts.mockResolvedValue([offer()]);
    await act(async () => { vi.advanceTimersByTime(30000); }); expect(result.current.attempts).toHaveLength(1);
    unmount(); await act(async () => { vi.advanceTimersByTime(60000); });
    expect(api.getMyRemediationAttempts).toHaveBeenCalledTimes(2);
  });
  it('при смене ученика не показывает предложения предыдущего аккаунта', async () => {
    api.getMyRemediationAttempts.mockResolvedValueOnce([offer()]).mockImplementation(() => new Promise(() => {}));
    const { result, rerender } = renderHook(({ id }) => useRemediationOffers(id), { initialProps: { id: 'st1' } });
    await waitFor(() => expect(result.current.attempts).toHaveLength(1)); rerender({ id: 'st2' });
    expect(result.current.attempts).toEqual([]);
  });
  it('добавляет метку и кнопку в историю прогресса и детальный просмотр', async () => {
    api.getMyRemediationAttempts.mockResolvedValue([offer()]); render(<StudentProgressPage initialAttemptId="a1" />);
    expect(await screen.findByRole('link', { name: 'Исправить ошибки' })).toHaveAttribute('href', '/student/s1?remediation=a1#work-remediation');
    fireEvent.click(screen.getByRole('button', { name: /Назад/ }));
    expect(screen.getByText('Доступна работа над ошибками')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Исправить ошибки' })).toBeInTheDocument();
  });
  it('у сданной РНО показывает отметку вместо повторного приглашения', async () => {
    api.getAttemptsByStudentAllWithWorks.mockResolvedValue([{ ...offer(), remediation: { submitted_at: '2026-12-01', answers: {} } }]);
    render(<StudentProgressPage />); expect(await screen.findByText('РНО сдана')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Исправить ошибки' })).toBeNull();
  });
  it.each([
    [{ is_open: false }, 'Приём ответов закрыт.'], [{ results_hidden: true }, 'Результаты скрыты от учеников.'],
    [{ strict_deadline: true, deadline: '2020-01-01' }, 'Истёк строгий срок сдачи.'],
  ])('объясняет учителю причину недоступности: %j', (extra, reason) => {
    render(<App><RemediationSetting sessions={[{ ...session, ...extra }]} /></App>);
    expect(screen.getByRole('status')).toHaveTextContent(reason); expect(screen.getByRole('switch')).toBeChecked();
    expect(api.updateSession).not.toHaveBeenCalled();
  });
});
