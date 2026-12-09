import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from 'antd';

const api = vi.hoisted(() => ({ getMyStoryReplies: vi.fn(), seeStoryReplies: vi.fn(), getStoryMedia: vi.fn(), submitStory: vi.fn() }));
vi.mock('../shared/services/pocketbase', () => ({ api }));
vi.mock('../student/pwa/useAppUpdate', () => ({ useBlockAppReload: vi.fn() }));
import { groupStoryReplies, recentStoryReplies, replyNextStep, storySubmissionSummary } from '../utils/storyReplies';
import { noticeHeading, noticeLine } from '../utils/storyArtifacts';
import StoryReplyCards from '../components/stories/StoryReplyCards';
import StoryRepliesPage from '../components/stories/StoryRepliesPage';
import StudentStoryViewer from '../components/stories/StudentStoryViewer';

const reply = (over = {}) => ({ id: 'reply0000000001', story: 'story0000000001', story_title: 'Найди x', teacher_name: 'Ольга Петровна', kind: 'solution', answer: '', photos_count: 2,
  status: 'clarify', feedback: 'Покажи второй шаг', attempts: 1, attempt_limit: 5, teacher_reviewed: true, attention: true, seen_at: '', open: true, ...over });
const story = { id: 'story0000000001', state: 'published', title: 'Найди x', caption: 'Ответь числом', teacher_name: 'Учитель', media: 'task.png', poster: '', media_kind: 'image',
  expires_at: '2099-01-01T00:00:00Z', answer_enabled: true, solution_enabled: true, scoring_mode: 'cumulative', answer_points: 10, solution_points: 20, submissions: [] };
beforeEach(() => {
  Object.values(api).forEach(fn => fn.mockReset());
  api.getMyStoryReplies.mockResolvedValue({ items: [], server_time: new Date().toISOString() });
  api.getStoryMedia.mockResolvedValue(new Blob(['image'], { type: 'image/png' }));
  vi.stubGlobal('URL', class extends URL { static createObjectURL = vi.fn(() => 'blob:story'); static revokeObjectURL = vi.fn(); });
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('правила «Моих ответов»', () => {
  it('карточка — только проверки учителя, требующие внимания, и сутки после просмотра', () => {
    const now = Date.parse('2026-12-10T12:00:00Z');
    const items = [reply(), reply({ id: 'b', attention: false, status: 'correct', feedback: '' }), reply({ id: 'c', seen_at: '2026-12-10 01:00:00.000Z' }), reply({ id: 'd', seen_at: '2026-12-08 01:00:00.000Z' })];
    expect(recentStoryReplies(items, now).map(i => i.id)).toEqual(['reply0000000001', 'c']);
  });
  it('подсказывает следующий шаг без верного ответа', () => {
    expect(replyNextStep(reply())).toBe('Можно дополнить в сторис · попыток: 4.');
    expect(replyNextStep(reply({ status: 'incorrect', open: false }))).toBe('Приём ответов по этой сторис завершён.');
    expect(replyNextStep(reply({ status: 'incorrect', attempts: 5 }))).toBe('Попытки закончились.');
    expect(replyNextStep(reply({ status: 'correct' }))).toBe('');
  });
  it('группирует по сторис: ответ раньше решения', () => {
    const [group] = groupStoryReplies([reply(), reply({ id: 'a', kind: 'answer' })]);
    expect(group.items.map(i => i.kind)).toEqual(['answer', 'solution']);
  });
  it('строка статуса в просмотре берёт свежий ответ отправки и не показывает комментарий к ожидающему', () => {
    const summary = storySubmissionSummary({ ...story, submissions: [{ kind: 'answer', status: 'incorrect', feedback: 'Знак' }] }, { 'story0000000001-solution': { kind: 'solution', status: 'pending', feedback: 'старый' } });
    expect(summary).toEqual([{ kind: 'answer', status: 'incorrect', text: 'Ответ: Неверно', feedback: 'Знак' }, { kind: 'solution', status: 'pending', text: 'Решение: На проверке', feedback: '' }]);
  });
  it('подпись начисления различает решение и засчитанный ответ', () => {
    expect(noticeHeading([{ kind: 'answer' }])).toBe('Ответ засчитан');
    expect(noticeHeading([{ kind: 'solution' }])).toBe('Решение принято');
    expect(noticeHeading([{ kind: 'answer' }, { kind: 'solution' }])).toBe('Баллы начислены');
    expect(noticeHeading([{}])).toBe('Баллы начислены');
    expect(noticeLine({ kind: 'answer', story_title: 'Найди x', points: 10 })).toBe('Ответ в сторис «Найди x» засчитан · +10 баллов');
  });
});

describe('карточка проверки на главной', () => {
  it('не показывается без проверок, требующих внимания', async () => {
    api.getMyStoryReplies.mockResolvedValue({ items: [reply({ attention: false, status: 'correct', feedback: '' })], server_time: new Date().toISOString() });
    const { container } = render(<App><StoryReplyCards studentId="student1" /></App>);
    await waitFor(() => expect(api.getMyStoryReplies).toHaveBeenCalled());
    expect(container.textContent).toBe('');
  });
  it('показывает просьбу уточнить, по нажатию открывает комментарий и отмечает просмотр', async () => {
    api.getMyStoryReplies.mockResolvedValue({ items: [reply()], server_time: new Date().toISOString() });
    api.seeStoryReplies.mockResolvedValue({ items: [reply({ seen_at: new Date().toISOString() })], server_time: new Date().toISOString() });
    const onOpenHistory = vi.fn();
    render(<App><StoryReplyCards studentId="student1" onOpenHistory={onOpenHistory} /></App>);
    expect(await screen.findByText('Учитель просит уточнить ответ')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Посмотреть/ }));
    expect(await screen.findByText('Покажи второй шаг')).toBeInTheDocument();
    expect(api.seeStoryReplies).toHaveBeenCalledWith(['reply0000000001']);
    fireEvent.click(screen.getByRole('button', { name: 'Все мои ответы' }));
    expect(onOpenHistory).toHaveBeenCalled();
  });
});

describe('страница «Мои ответы»', () => {
  it('показывает и завершённые сторис и отмечает новые проверки увиденными один раз', async () => {
    api.getMyStoryReplies.mockResolvedValue({ items: [reply({ open: false, status: 'incorrect' })], server_time: new Date().toISOString() });
    api.seeStoryReplies.mockResolvedValue({ items: [reply({ open: false, status: 'incorrect', seen_at: new Date().toISOString() })], server_time: new Date().toISOString() });
    render(<App><StoryRepliesPage studentId="student1" onBack={vi.fn()} /></App>);
    expect(await screen.findByText('Решение: Неверно')).toBeInTheDocument();
    expect(screen.getByText(/завершена/)).toBeInTheDocument();
    await waitFor(() => expect(api.seeStoryReplies).toHaveBeenCalledTimes(1));
    expect(screen.queryByText(/верный ответ/i)).not.toBeInTheDocument();
  });
});

describe('просмотр сторис без автолистания', () => {
  it('фото с заданием не перелистывается и не закрывается само', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const onClose = vi.fn();
    render(<StudentStoryViewer stories={[story, { ...story, id: 'story0000000002', title: 'Вторая' }]} studentId="student1" onClose={onClose} onRefresh={vi.fn()} />);
    const img = await screen.findByRole('img');
    fireEvent.load(img);
    await act(async () => { vi.advanceTimersByTime(45000); });
    expect(screen.getByRole('img')).toHaveAttribute('alt', 'Ответь числом');
    expect(screen.getByLabelText('История 1 из 2')).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Пауза' })).not.toBeInTheDocument();
  });
  it('показывает статус своей отправки и комментарий учителя без открытия формы', () => {
    render(<StudentStoryViewer stories={[{ ...story, submissions: [{ kind: 'solution', status: 'clarify', feedback: 'Покажи второй шаг', attempts: 1, revision: 2 }] }]} studentId="student1" onClose={vi.fn()} onRefresh={vi.fn()} />);
    expect(screen.getByText('Решение: Нужно уточнение')).toBeInTheDocument();
    expect(screen.getByText('Учитель: Покажи второй шаг')).toBeInTheDocument();
  });
  it('видео в конце останавливается, а не уходит дальше', async () => {
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(); vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
    const onClose = vi.fn();
    render(<StudentStoryViewer stories={[{ ...story, media_kind: 'video', media: 'task.mp4' }]} studentId="student1" onClose={onClose} onRefresh={vi.fn()} />);
    await waitFor(() => expect(document.querySelector('video')).toBeInTheDocument());
    fireEvent.ended(document.querySelector('video'));
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Продолжить сторис' })).toBeInTheDocument();
  });
});
