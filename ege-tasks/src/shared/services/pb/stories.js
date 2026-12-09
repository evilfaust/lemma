import { pb } from './client';
import { PB_BASE_URL } from '../pocketbaseUrl';

const root = '/api/lemma/stories';
async function blob(path, { signal } = {}) {
  const response = await fetch(PB_BASE_URL + path, { signal, headers: { Authorization: pb.authStore.token }, cache: 'no-store', credentials: 'omit' });
  if (!response.ok) {
    const error = new Error(response.status === 404 ? 'Сторис или файл больше недоступны' : 'Не удалось загрузить файл');
    error.status = response.status; throw error;
  }
  return response.blob();
}
export const storiesApi = {
  getStoryManagement(story = '', { allGroups = false } = {}) {
    const query = { ...(story ? { story } : {}), ...(allGroups ? { all_groups: '1' } : {}) };
    return pb.send(`${root}/manage`, { method: 'GET', query, cache: 'no-store' });
  },
  saveStorySettings(data) { return pb.send(`${root}/settings`, { method: 'POST', body: data }); },
  saveStory(data, media, poster) {
    const body = new FormData(); body.append('metadata', JSON.stringify(data));
    if (media) body.append('media', media); if (poster) body.append('poster', poster);
    return pb.send(`${root}/story`, { method: 'POST', body });
  },
  manageStory(action, story, extra = {}) { return pb.send(`${root}/manage`, { method: 'POST', body: { ...extra, action, id: story.id, revision: story.revision } }); },
  getStoryRanking() { return pb.send(`${root}/ranking`, { method: 'GET', cache: 'no-store' }); },
  saveStoryParticipant(data) { return pb.send(`${root}/participant`, { method: 'POST', body: data }); },
  getMyStories() { return pb.send(`${root}/my`, { method: 'GET', cache: 'no-store' }); },
  recordStoryView(id) { return pb.send(`${root}/view`, { method: 'POST', body: { id } }); },
  getStoryAudience(id) { return pb.send(`${root}/audience/${encodeURIComponent(id)}`, { method: 'GET', cache: 'no-store' }); },
  // Видео идёт потоком (Range) по короткому файловому токену: тег <video> не шлёт Authorization.
  async getStoryStreamUrl(story, field = 'media') {
    if (!['media', 'poster'].includes(field) || !story?.[field]) throw new Error('Медиафайл отсутствует');
    const token = await pb.files.getToken();
    return `${PB_BASE_URL}${root}/stream/${encodeURIComponent(story.id)}/${field}/${encodeURIComponent(story[field])}?token=${encodeURIComponent(token)}`;
  },
  submitStory({ story, kind, answer = '', comment = '', photos = [], revision = 0 }) {
    const body = new FormData();
    for (const [key, value] of Object.entries({ story, kind, answer, comment, revision })) body.append(key, String(value));
    for (const photo of photos) body.append('photos', photo);
    return pb.send(`${root}/submit`, { method: 'POST', body });
  },
  reviewStorySubmission(submission, status, feedback = '') { return pb.send(`${root}/review`, { method: 'POST', body: { id: submission.id, revision: submission.revision, status, feedback } }); },
  saveStoryArtifact(data, image) {
    const body = new FormData(); body.append('metadata', JSON.stringify(data));
    if (image) body.append('image', image);
    return pb.send(`${root}/artifact`, { method: 'POST', body });
  },
  getStoryArtifactImage(artifact, options) {
    if (!artifact?.image) return Promise.reject(new Error('Изображение артефакта отсутствует'));
    return blob(`${root}/artifact-file/${encodeURIComponent(artifact.id)}/${encodeURIComponent(artifact.image)}`, options);
  },
  getMyStoryAwards() { return pb.send(`${root}/awards`, { method: 'GET', cache: 'no-store' }); },
  seeStoryAwards(unlock_ids = [], notice_ids = []) { return pb.send(`${root}/awards/seen`, { method: 'POST', body: { unlock_ids, notice_ids } }); },
  getMyStoryReplies() { return pb.send(`${root}/replies`, { method: 'GET', cache: 'no-store' }); },
  seeStoryReplies(ids = []) { return pb.send(`${root}/replies/seen`, { method: 'POST', body: { ids } }); },
  getStoryBoard(id, season = '') { return pb.send(`${root}/board/${encodeURIComponent(id)}`, { method: 'GET', query: season ? { season } : {}, cache: 'no-store' }); },
  getStoryMedia(story, field = 'media', options) {
    if (!['media', 'poster'].includes(field) || !story[field]) return Promise.reject(new Error('Медиафайл отсутствует'));
    return blob(`${root}/file/${encodeURIComponent(story.id)}/${field}/${encodeURIComponent(story[field])}`, options);
  },
  getStorySolution(submission, filename, options) {
    return blob(`${root}/solution/${encodeURIComponent(submission.id)}/${encodeURIComponent(filename)}`, options);
  },
};
