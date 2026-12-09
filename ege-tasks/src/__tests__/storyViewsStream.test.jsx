import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const api = vi.hoisted(() => ({ getMyStories: vi.fn(), getStoryMedia: vi.fn(), getStoryStreamUrl: vi.fn(), recordStoryView: vi.fn(), submitStory: vi.fn() }));
vi.mock('../shared/services/pocketbase', () => ({ api }));
vi.mock('../student/pwa/useAppUpdate', () => ({ useBlockAppReload: vi.fn() }));
import StudentStoryLauncher from '../components/stories/StudentStoryLauncher';
import StudentStoryViewer from '../components/stories/StudentStoryViewer';
import { compressStoryPhoto } from '../utils/stories';

const base = { state: 'published', caption: '', teacher_name: 'Учитель', poster: '', media_kind: 'image', expires_at: '2099-01-01T00:00:00Z', answer_enabled: true, solution_enabled: false, submissions: [] };
const one = { ...base, id: 'story0000000001', title: 'Первая', media: 'a.png', viewed: true };
const two = { ...base, id: 'story0000000002', title: 'Вторая', media: 'b.png', viewed: false };
beforeEach(() => {
  Object.values(api).forEach(fn => fn.mockReset());
  api.getStoryMedia.mockResolvedValue(new Blob(['x'], { type: 'image/png' }));
  api.recordStoryView.mockResolvedValue({ viewed: true });
  vi.stubGlobal('URL', class extends URL { static createObjectURL = vi.fn(() => 'blob:story'); static revokeObjectURL = vi.fn(); });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('просмотры сторис', () => {
  it('значок считает только новые и открывает первую непросмотренную', async () => {
    api.getMyStories.mockResolvedValue({ items: [one, two], server_time: new Date().toISOString() });
    render(<StudentStoryLauncher studentId="student1" />);
    const ring = await screen.findByRole('button', { name: 'Сторис учителя: 2' });
    expect(ring).toHaveTextContent('1');
    fireEvent.click(ring);
    expect(await screen.findByRole('img', { name: 'Вторая' })).toBeInTheDocument();
    await waitFor(() => expect(api.recordStoryView).toHaveBeenCalledWith('story0000000002'));
    expect(api.recordStoryView).toHaveBeenCalledTimes(1);
  });
  it('все просмотренные — серый значок без счётчика, повторной отметки нет', async () => {
    api.getMyStories.mockResolvedValue({ items: [one], server_time: new Date().toISOString() });
    render(<StudentStoryLauncher studentId="student1" />);
    const ring = await screen.findByRole('button', { name: 'Сторис учителя: 1, все просмотрены' });
    expect(ring.className).toContain('student-stories-ring--seen');
    fireEvent.click(ring); await screen.findByRole('img', { name: 'Первая' });
    expect(api.recordStoryView).not.toHaveBeenCalled();
  });
});
describe('видео потоком', () => {
  it('берёт ссылку с токеном, а не скачивает файл целиком', async () => {
    api.getStoryStreamUrl.mockResolvedValue('https://pb/api/lemma/stories/stream/v/media/v.mp4?token=t1');
    const video = { ...base, id: 'story0000000003', title: 'Видео', media: 'v.mp4', media_kind: 'video', viewed: true };
    render(<StudentStoryViewer stories={[video]} onClose={vi.fn()} onRefresh={vi.fn()} />);
    await waitFor(() => expect(document.querySelector('video')?.getAttribute('src')).toBe('https://pb/api/lemma/stories/stream/v/media/v.mp4?token=t1'));
    expect(api.getStoryMedia).not.toHaveBeenCalled();
    api.getStoryStreamUrl.mockResolvedValue('https://pb/api/lemma/stories/stream/v/media/v.mp4?token=t2');
    fireEvent.error(document.querySelector('video'));
    await waitFor(() => expect(document.querySelector('video')?.getAttribute('src')).toContain('token=t2'));
    expect(screen.queryByText(/не удалось/i)).not.toBeInTheDocument();
  });
});
describe('сжатие фото решения', () => {
  it('без поддержки браузера отдаёт файл как есть', async () => {
    const file = new File(['x'], 'p.heic', { type: 'image/heic' });
    expect(await compressStoryPhoto(file)).toBe(file);
    vi.stubGlobal('createImageBitmap', vi.fn(() => Promise.reject(new Error('нет'))));
    const jpg = new File(['x'], 'p.jpg', { type: 'image/jpeg' });
    expect(await compressStoryPhoto(jpg)).toBe(jpg);
  });
  it('маленькое фото не пережимает', async () => {
    const close = vi.fn();
    vi.stubGlobal('createImageBitmap', vi.fn(async () => ({ width: 1200, height: 900, close })));
    const jpg = new File(['x'], 'p.jpg', { type: 'image/jpeg' });
    expect(await compressStoryPhoto(jpg)).toBe(jpg);
    expect(close).toHaveBeenCalled();
  });
});
