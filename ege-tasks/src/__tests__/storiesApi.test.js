import { afterEach, describe, expect, it, vi } from 'vitest';
const pb = vi.hoisted(() => ({ authStore: { token: 'synthetic-token' }, send: vi.fn() }));
vi.mock('../shared/services/pb/client', () => ({ pb }));
import { storiesApi } from '../shared/services/pb/stories';
afterEach(() => { vi.unstubAllGlobals(); pb.send.mockReset(); });
describe('защищённый API сторис', () => {
  it('сохраняет артефакт и картинку одним запросом и скачивает её с авторизацией', async () => {
    const image=new File(['photo'],'artifact.png',{type:'image/png'});
    storiesApi.saveStoryArtifact({id:'artifact',revision:2,title:'Новая легенда',threshold:60,active:true},image);
    const [path,{body}]=pb.send.mock.calls[0]; expect(path).toMatch(/\/artifact$/);
    expect(JSON.parse(body.get('metadata'))).toMatchObject({revision:2,threshold:60}); expect(body.get('image')).toBe(image);
    const fetchMock=vi.fn().mockResolvedValue({ok:true,blob:async()=>image}); vi.stubGlobal('fetch',fetchMock);
    await storiesApi.getStoryArtifactImage({id:'artifact',image:'a b.png'});
    expect(fetchMock.mock.calls[0][0]).toContain('/artifact-file/artifact/a%20b.png');
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe('synthetic-token');
  });
  it('скачивает файл с Authorization и без токена в URL', async () => {
    const blob = new Blob(['photo'], { type: 'image/png' });
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, blob: async () => blob }); vi.stubGlobal('fetch', fetchMock);
    const controller = new AbortController();
    expect(await storiesApi.getStoryMedia({ id: 'story', media: 'a b.png' }, 'media', { signal: controller.signal })).toBe(blob);
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toContain('/api/lemma/stories/file/story/media/a%20b.png'); expect(url).not.toContain('synthetic-token');
    expect(options.headers).toEqual({ Authorization: 'synthetic-token' }); expect(options.cache).toBe('no-store'); expect(options.signal).toBe(controller.signal);
  });
  it('сохраняет просмотр через ученический API без времени и суммы от клиента', () => {
    storiesApi.seeStoryAwards(['unlock'], ['notice']);
    expect(pb.send).toHaveBeenCalledWith('/api/lemma/stories/awards/seen', {
      method:'POST', body:{unlock_ids:['unlock'],notice_ids:['notice']},
    });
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
