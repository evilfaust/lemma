import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from 'antd';

const api = vi.hoisted(() => ({ getMyStories: vi.fn(), getStoryMedia: vi.fn(), submitStory: vi.fn(), getAuthStudent: vi.fn(), getMyStoryAwards: vi.fn(), getStoryBoard: vi.fn() }));
vi.mock('../shared/services/pocketbase', () => ({ api }));
vi.mock('../student/pwa/useAppUpdate', () => ({ useBlockAppReload: vi.fn() }));
import StudentStoryLauncher from '../components/stories/StudentStoryLauncher';
import StudentStoryViewer from '../components/stories/StudentStoryViewer';
import StoryAwardCollection from '../components/stories/StoryAwardCollection';

const story = { id: 'story0000000001', state: 'published', title: 'Найди x', caption: 'Ответь числом', teacher_name: 'Учитель', media: 'task.png', poster: '', media_kind: 'image',
  expires_at: '2099-01-01T00:00:00Z', answer_enabled: true, solution_enabled: true, reward_key: 'orbit', points: 10, award_mode: 'either', submissions: [] };
beforeEach(() => {
  Object.values(api).forEach(fn => fn.mockReset());
  api.getMyStories.mockResolvedValue({ items: [], server_time: new Date().toISOString() });
  api.getStoryMedia.mockResolvedValue(new Blob(['image'], { type: 'image/png' }));
  api.getAuthStudent.mockReturnValue({ id: 'student1' });
  api.getMyStoryAwards.mockResolvedValue({ items: [] });
  vi.stubGlobal('URL', class extends URL { static createObjectURL = vi.fn(() => 'blob:story'); static revokeObjectURL = vi.fn(); });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('сторис выключены до явного разрешения группы', () => {
  it('не показывает кружок или заглушку при пустом серверном списке', async () => {
    const { container } = render(<StudentStoryLauncher studentId="student1" />);
    await waitFor(() => expect(api.getMyStories).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement(); expect(api.getStoryMedia).not.toHaveBeenCalled();
  });
  it('открывает полноэкранный просмотр и оставляет его открытым после опроса', async () => {
    api.getMyStories.mockResolvedValue({ items: [story], server_time: new Date().toISOString() });
    render(<StudentStoryLauncher studentId="student1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Сторис учителя: 1' }));
    expect(await screen.findByRole('dialog', { name: 'Сторис учителя' })).toBeInTheDocument();
    await act(async () => { window.dispatchEvent(new Event('focus')); });
    expect(screen.getByRole('dialog', { name: 'Сторис учителя' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Закрыть сторис' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
  it('убирает просмотр и кружок, когда доступ отозван на сервере', async () => {
    api.getMyStories.mockResolvedValueOnce({ items: [story], server_time: new Date().toISOString() }).mockResolvedValue({ items: [], server_time: new Date().toISOString() });
    render(<StudentStoryLauncher studentId="student1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Сторис учителя: 1' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.queryByRole('button', { name: 'Сторис учителя: 1' })).not.toBeInTheDocument();
  });
});
describe('ответ и решение в ученическом просмотре', () => {
  const setup = () => { const onClose = vi.fn(), onRefresh = vi.fn().mockResolvedValue(undefined); render(<StudentStoryViewer stories={[story]} studentId="student1" onClose={onClose} onRefresh={onRefresh} />); return { onClose, onRefresh }; };
  it('отправляет короткий ответ с серверной ревизией, без баллов и награды в запросе', async () => {
    api.submitStory.mockResolvedValue({ id: 'reply', status: 'correct', revision: 1, attempts: 1 });
    const { onRefresh } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Отправить ответ' }));
    fireEvent.change(screen.getByLabelText('Ответ'), { target: { value: '6,25' } });
    fireEvent.click(screen.getByRole('button', { name: 'Отправить ответ' }));
    await waitFor(() => expect(api.submitStory).toHaveBeenCalledWith({ story: story.id, kind: 'answer', answer: '6,25', comment: '', photos: [], revision: 0 }));
    expect(await screen.findByText(/Верно!.*баллов/)).toBeInTheDocument(); expect(onRefresh).toHaveBeenCalled();
  });
  it('Лем благодарит за принятый ответ и молчит за неверный (v3.9.587)', async () => {
    api.submitStory.mockResolvedValue({ id: 'reply', status: 'correct', revision: 1, attempts: 1 });
    const first = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Отправить ответ' }));
    fireEvent.change(screen.getByLabelText('Ответ'), { target: { value: '6,25' } });
    fireEvent.click(screen.getByRole('button', { name: 'Отправить ответ' }));
    const notice = (await screen.findByText(/Верно!.*баллов/)).closest('.ssv-notice');
    expect(notice.querySelector('img.lem-mascot')?.dataset.pose).toBe('gratitude');
    expect(first.onRefresh).toHaveBeenCalled();
  });
  it('за неверный ответ Лема в уведомлении нет', async () => {
    api.submitStory.mockResolvedValue({ id: 'reply', status: 'incorrect', revision: 1, attempts: 1 });
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'Отправить ответ' }));
    fireEvent.change(screen.getByLabelText('Ответ'), { target: { value: '7' } });
    fireEvent.click(screen.getByRole('button', { name: 'Отправить ответ' }));
    const notice = (await screen.findByText(/Пока неверно/)).closest('.ssv-notice');
    expect(notice.querySelector('img.lem-mascot')).toBeNull();
  });
  it('сохраняет введённый ответ при ошибке отправки', async () => {
    api.submitStory.mockRejectedValue(new Error('Нет связи')); setup();
    fireEvent.click(screen.getByRole('button', { name: 'Отправить ответ' }));
    fireEvent.change(screen.getByLabelText('Ответ'), { target: { value: '24' } });
    fireEvent.click(screen.getByRole('button', { name: 'Отправить ответ' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Нет связи');
    expect(screen.getByLabelText('Ответ')).toHaveValue('24');
  });
  it('проверяет количество и формат фотографий до отправки', async () => {
    setup(); fireEvent.click(screen.getByRole('button', { name: 'Отправить решение' }));
    fireEvent.click(screen.getByRole('button', { name: 'Отправить решение' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('от 1 до 3'); expect(api.submitStory).not.toHaveBeenCalled();
  });
  it('отправляет фото и комментарий одним запросом', async () => {
    api.submitStory.mockResolvedValue({ id: 'reply', status: 'pending', revision: 1 }); setup();
    fireEvent.click(screen.getByRole('button', { name: 'Отправить решение' }));
    const file = new File(['photo'], 'solution.jpg', { type: 'image/jpeg' });
    fireEvent.change(screen.getByLabelText(/Фотографии решения/), { target: { files: [file] } });
    fireEvent.change(screen.getByLabelText('Комментарий'), { target: { value: 'По теореме Пифагора' } });
    fireEvent.click(screen.getByRole('button', { name: 'Отправить решение' }));
    await waitFor(() => expect(api.submitStory).toHaveBeenCalledWith(expect.objectContaining({ photos: [file], comment: 'По теореме Пифагора', kind: 'solution' })));
  });
  it('показывает видео без звука и даёт явно включить аудио', async () => {
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(); vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
    render(<StudentStoryViewer stories={[{ ...story, media_kind: 'video', media: 'task.mp4', sound_enabled: true }]} studentId="student1" onClose={vi.fn()} onRefresh={vi.fn()} />);
    await waitFor(() => expect(document.querySelector('video')).toBeInTheDocument());
    expect(document.querySelector('video').muted).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Включить звук' }));
    expect(document.querySelector('video').muted).toBe(false);
  });
  it('не предлагает третью автоматическую попытку и переводит фокус внутрь формы', () => {
    render(<StudentStoryViewer stories={[{ ...story, answer_attempt_limit: 2, submissions: [{ kind: 'answer', status: 'incorrect', attempts: 2, revision: 2 }] }]} studentId="student1" onClose={vi.fn()} onRefresh={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Отправить ответ' }));
    expect(screen.getByText('Попытки закончились.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Закрыть отправку' })).toHaveFocus();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument(); expect(api.submitStory).not.toHaveBeenCalled();
  });
});
describe('постоянная отдельная коллекция', () => {
  it('не показывает пустой раздел наград', async () => {
    const { container } = render(<App><StoryAwardCollection /></App>);
    await waitFor(() => expect(api.getMyStoryAwards).toHaveBeenCalled());
    expect(container.textContent).not.toContain('Награды за сторис');
  });
  it('не возвращает старые значки, даже если их прислал прежний API', async () => {
    api.getMyStoryAwards.mockResolvedValue({ items: [{ id: 'award', key: 'eureka', special: true, story_title: 'Найди x', note: 'Красивое доказательство', points: 0, story: story.id }] });
    render(<App><StoryAwardCollection /></App>);
    await waitFor(() => expect(api.getMyStoryAwards).toHaveBeenCalled());
    expect(screen.queryByText('Эврика')).not.toBeInTheDocument();
    expect(screen.queryByText('Награды за сторис')).not.toBeInTheDocument();
    expect(api.getMyStories).not.toHaveBeenCalled();
  });
});
