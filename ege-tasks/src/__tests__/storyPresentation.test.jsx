import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from 'antd';
import { readFileSync } from 'node:fs';
import { storyMediaStyle } from '../utils/stories';
const api = vi.hoisted(() => ({ getStoryRanking: vi.fn(), getAuthStudent: vi.fn(), getMyStoryAwards: vi.fn(), getAchievements: vi.fn(), getAttemptsByStudentAll: vi.fn(), getAttemptsByDeviceAll: vi.fn(), getStoryMedia: vi.fn(), saveStoryParticipant: vi.fn(), saveStory: vi.fn() }));
vi.mock('../shared/services/pocketbase', () => ({ api }));
vi.mock('../services/pocketbase', () => ({ api }));
vi.mock('../student/pwa/useAppUpdate', () => ({ useBlockAppReload: vi.fn() }));
import StoryRanking from '../components/stories/StoryRanking';
import StoryParticipants from '../components/workspace/stories/StoryParticipants';
import StoryEditor from '../components/workspace/stories/StoryEditor';
import StudentStoryViewer from '../components/stories/StudentStoryViewer';
import AchievementGallery from '../components/student/AchievementGallery';
const artifact = { id: 'artifact', key: 'dawn_seed', builtin_key: 'dawn_seed', title: 'Семя рассвета', threshold: 30, active: true };
const person = { id: 'student', name: 'Саша', groups: [{ id: 'group', name: '11 А' }], points: 45, automatic_points: 30, adjustment: 15, revision: 2, artifacts: [artifact], artifact_overrides: {} };
const publication = { id: 'story', title: 'Задача', caption: 'Найди x', state: 'published', revision: 2, expires_at: '2099-01-01T00:00:00Z', media: 'a.png', media_kind: 'image', groups: [], media_layout: { fit: 'contain', scale: 1.25, x: 30, y: 70 } };
beforeEach(() => {
  vi.resetAllMocks();
  api.getAuthStudent.mockReturnValue({ id: 'student' });
  api.getStoryRanking.mockResolvedValue({ collections: [{ owner: 'teacher', teacher_name: 'Мария', items: [{ ...person, rank: 1 }] }] });
  api.getStoryMedia.mockResolvedValue(new Blob(['image']));
  api.getAchievements.mockResolvedValue([]); api.getAttemptsByStudentAll.mockResolvedValue([]); api.getAttemptsByDeviceAll.mockResolvedValue([]);
  api.getMyStoryAwards.mockResolvedValue({ collections: [{ owner: 'teacher', teacher_name: 'Мария', points: 45, artifacts: [{ ...artifact, unlocked: true }] }] });
  vi.stubGlobal('URL', class extends URL { static createObjectURL = vi.fn(() => 'blob:story'); static revokeObjectURL = vi.fn(); });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
describe('кадрирование сторис', () => {
  it('заполняет весь экран под управлением и применяет сохранённый кадр к фото и видео', async () => {
    const { rerender } = render(<StudentStoryViewer stories={[publication]} onClose={vi.fn()} onRefresh={vi.fn()} />);
    const image = await screen.findByRole('img', { name: 'Найди x' });
    expect(image).toHaveStyle({ objectFit: 'contain', objectPosition: '30% 70%', transform: 'scale(1.25)' });
    expect(screen.queryByRole('button', { name: 'Доска почёта' })).not.toBeInTheDocument();
    const css = readFileSync('src/components/stories/studentStories.css', 'utf8');
    expect(css).toMatch(/\.ssv-media\s*\{[^}]*inset:0;/);
    expect(css).toContain('env(safe-area-inset-bottom)');
    expect(css).toContain('prefers-reduced-motion');
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(); vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
    rerender(<StudentStoryViewer stories={[{ ...publication, media_kind: 'video' }]} onClose={vi.fn()} onRefresh={vi.fn()} />);
    await waitFor(() => expect(document.querySelector('video')).toHaveStyle({ objectFit: 'contain', transform: 'scale(1.25)' }));
  });
  it('сохраняет размер и положение опубликованной сторис без изменения правил баллов', async () => {
    api.saveStory.mockResolvedValue(publication);
    render(<App><StoryEditor initial={publication} groups={[]} settings={{ enabled: false, groups: [] }} onClose={vi.fn()} onSaved={vi.fn()} /></App>);
    fireEvent.keyDown(screen.getByRole('slider', { name: 'Масштаб медиа' }), { key: 'ArrowRight', code: 'ArrowRight', keyCode: 39, which: 39 });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить изменения' }));
    await waitFor(() => expect(api.saveStory).toHaveBeenCalledWith(expect.objectContaining({ media_layout: { ...publication.media_layout, scale: 1.26 }, revision: 2 }), undefined, undefined));
    expect(api.saveStory.mock.calls[0][0]).not.toHaveProperty('answer_points');
  });
  it('ограничивает повреждённый клиентский масштаб безопасным диапазоном', () => {
    expect(storyMediaStyle({ fit: 'broken', scale: 99, x: -10, y: NaN })).toMatchObject({ objectFit: 'cover', transform: 'scale(2)', objectPosition: '0% 50%' });
    expect(storyMediaStyle(null).objectFit).toBe('cover');
  });
});
describe('рейтинг в достижениях', () => {
  it('показывает полученные артефакты, своё место и возвращает в достижения', async () => {
    const back = vi.fn(); render(<StoryRanking onBack={back} />);
    expect(await screen.findByText('Саша · ты')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Семя рассвета' })).toBeInTheDocument();
    expect(screen.getByText('Артефактов: 1')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'К достижениям' })); expect(back).toHaveBeenCalledOnce();
  });
  it('открывается рядом с артефактами без активной публикации и возвращается назад', async () => {
    render(<AchievementGallery studentSession={{ attempt: null }} />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Рейтинг участников' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Рейтинг участников' }));
    expect(await screen.findByText('Саша · ты')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'К достижениям' }));
    expect(await screen.findByRole('heading', { name: 'Достижения' })).toBeInTheDocument();
  });
  it('обрабатывает закрытый доступ и ошибку с повтором', async () => {
    api.getStoryRanking.mockRejectedValueOnce(new Error('Нет сети')).mockResolvedValue({ collections: [] });
    render(<StoryRanking onBack={vi.fn()} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Повторить' }));
    expect(await screen.findByText(/Рейтинг пока недоступен/)).toBeInTheDocument();
  });
});
describe('ручное управление наградами', () => {
  it('требует причину и отправляет итоговые баллы с ревизией и исходным итогом', async () => {
    const saved = vi.fn(); api.saveStoryParticipant.mockResolvedValue(person);
    render(<App><StoryParticipants participants={[{ ...person, rank: 1 }]} artifacts={[artifact]} onSaved={saved} /></App>);
    fireEvent.click(screen.getByRole('button', { name: 'Управлять' }));
    expect(screen.getByRole('button', { name: 'Сохранить награды' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Всего баллов'), { target: { value: '70' } });
    fireEvent.change(screen.getByLabelText('Причина изменения'), { target: { value: 'За помощь группе' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить награды' }));
    await waitFor(() => expect(api.saveStoryParticipant).toHaveBeenCalledWith({ student: 'student', revision: 2, expected_points: 45, points: 70, artifact_overrides: {}, note: 'За помощь группе' }));
    expect(saved).toHaveBeenCalledOnce();
  });
  it('при конфликте оставляет введённые баллы и причину', async () => {
    api.saveStoryParticipant.mockRejectedValue(new Error('Баллы изменились. Обновите список участников.'));
    render(<App><StoryParticipants participants={[{ ...person, rank: 1 }]} artifacts={[]} onSaved={vi.fn()} /></App>);
    fireEvent.click(screen.getByRole('button', { name: 'Управлять' }));
    fireEvent.change(screen.getByLabelText('Всего баллов'), { target: { value: '0' } });
    fireEvent.change(screen.getByLabelText('Причина изменения'), { target: { value: 'Исправление' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить награды' }));
    expect(await screen.findByText('Баллы изменились. Обновите список участников.')).toBeInTheDocument();
    expect(screen.getByLabelText('Всего баллов')).toHaveValue('0');
    expect(screen.getByLabelText('Причина изменения')).toHaveValue('Исправление');
  });
});
