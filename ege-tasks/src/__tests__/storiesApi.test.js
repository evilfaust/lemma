import { afterEach, describe, expect, it, vi } from 'vitest';
const pb = vi.hoisted(() => ({ authStore: { token: 'synthetic-token' }, send: vi.fn() }));
vi.mock('../shared/services/pb/client', () => ({ pb }));
import { storiesApi } from '../shared/services/pb/stories';
afterEach(() => { vi.unstubAllGlobals(); pb.send.mockReset(); });
describe('защищённый API сторис', () => {
  it('скачивает файл с Authorization и без токена в URL', async () => {
    const blob = new Blob(['photo'], { type: 'image/png' });
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, blob: async () => blob }); vi.stubGlobal('fetch', fetchMock);
    const controller = new AbortController();
    expect(await storiesApi.getStoryMedia({ id: 'story', media: 'a b.png' }, 'media', { signal: controller.signal })).toBe(blob);
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toContain('/api/lemma/stories/file/story/media/a%20b.png'); expect(url).not.toContain('synthetic-token');
    expect(options.headers).toEqual({ Authorization: 'synthetic-token' }); expect(options.cache).toBe('no-store'); expect(options.signal).toBe(controller.signal);
  });
  it('сохраняет HTTP-статус отзыва доступа для удаления картинки', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 404 }));
    await expect(storiesApi.getStorySolution({ id: 'submission' }, 'a.png')).rejects.toMatchObject({ status: 404 });
  });
  it('отправляет ответ и фотографии одним запросом с ревизией, без баллов', () => {
    const photo = new File(['photo'], 'a.png', { type: 'image/png' });
    storiesApi.submitStory({ story: 'story', kind: 'solution', comment: 'Доказательство', photos: [photo], revision: 2 });
    const [path, { body }] = pb.send.mock.calls[0]; expect(path).toMatch(/\/submit$/);
    expect(body.get('revision')).toBe('2'); expect(body.get('comment')).toBe('Доказательство'); expect(body.getAll('photos')).toHaveLength(1);
    expect(body.has('points')).toBe(false); expect(body.has('student')).toBe(false); expect(body.has('status')).toBe(false);
  });
});
