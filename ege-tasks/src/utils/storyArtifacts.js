import { storyDate } from './stories.js';

export function recentStoryRewards(collections, now = Date.now()) {
  const recent = seen => !seen || storyDate(seen) + 86400000 > now;
  return collections.map(collection => {
    const artifacts = collection.artifacts.filter(a => a.unlocked && a.unlock_id && recent(a.seen_at));
    const notices = (collection.notices || []).filter(n => recent(n.seen_at));
    return { collection, artifacts, notices, points: notices.reduce((sum, n) => sum + n.points, 0),
      unseen: artifacts.some(a => !a.seen_at) || notices.some(n => !n.seen_at) };
  }).filter(card => card.artifacts.length || card.notices.length);
}

// Подпись начисления: учитель принял решение или вручную засчитал короткий
// ответ. Старый сервер kind не присылает — тогда нейтральная формулировка.
export function noticeHeading(notices = []) {
  const kinds = new Set(notices.map(n => n.kind || ''));
  if (kinds.size === 1 && kinds.has('solution')) return 'Решение принято';
  if (kinds.size === 1 && kinds.has('answer')) return 'Ответ засчитан';
  return 'Баллы начислены';
}
export function noticeLine(notice) {
  const what = notice.kind === 'solution' ? 'Решение в сторис «' + notice.story_title + '» принято'
    : notice.kind === 'answer' ? 'Ответ в сторис «' + notice.story_title + '» засчитан' : 'Сторис «' + notice.story_title + '»';
  return `${what} · +${notice.points} баллов`;
}

// Индексы в двух равномерных атласах. Названия, легенды и пороги приходят с сервера.
export const ARTIFACT_ART = {
  dawn_seed: ['first', 0], impossible_compass: ['first', 1], infinity_knot: ['first', 2],
  depths_lantern: ['first', 3], horizon_key: ['first', 4], supernova_heart: ['first', 5],
  insight_feather: ['second', 0], echo_shell: ['second', 1], twilight_prism: ['second', 2],
  worlds_mirror: ['second', 3], eternal_sands: ['second', 4], harmony_scales: ['second', 5],
  origin_coffer: ['second', 6], constellation_sphere: ['second', 7], final_crown: ['second', 8],
};
export function artifactProgress(collection) {
  const next = collection.artifacts.find(artifact => !artifact.unlocked && artifact.active && artifact.manual_state !== 'revoked');
  const previous = Math.max(0, ...collection.artifacts.filter(a => a.unlocked).map(a => a.earned_threshold ?? a.threshold).filter(threshold => threshold <= collection.points));
  return { next, remaining: next ? Math.max(0, next.threshold - collection.points) : 0,
    percent: next ? Math.min(100, Math.max(0, (collection.points - previous) / Math.max(1, next.threshold - previous) * 100)) : 100 };
}
export function validateArtifactImage(file) {
  return !['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 4 * 1024 * 1024 ? 'Изображение — JPG, PNG или WebP, до 4 МБ' : '';
}
