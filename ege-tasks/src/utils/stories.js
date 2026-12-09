export const STORY_STATUS = { pending: 'На проверке', correct: 'Верно', incorrect: 'Неверно', clarify: 'Нужно уточнение' };
export function storyDate(value) {
  const raw = String(value || '').replace(' ', 'T');
  return Date.parse(raw && !/(Z|[+-]\d\d:\d\d)$/.test(raw) ? raw + 'Z' : raw);
}
export function storyIsOpen(story, now = Date.now()) { return story?.state === 'published' && storyDate(story.expires_at) > now; }
export function storyRemaining(story, now = Date.now()) {
  const ms = storyDate(story.expires_at) - now;
  if (!Number.isFinite(ms) || ms <= 0) return 'Приём завершён';
  if (ms < 60000) return 'Осталось меньше минуты';
  if (ms < 3600000) return `Осталось ${Math.ceil(ms / 60000)} мин`;
  return `Осталось ${Math.ceil(ms / 3600000)} ч`;
}
export function storyError(error) { return error?.response?.message || error?.message || 'Не удалось выполнить действие'; }
// Фото решения с телефона весит 4–12 МБ: уменьшаем до 2000 px по длинной
// стороне (JPEG 0,85) — текст читается, загрузка в классе по мобильной сети быстрее.
export async function compressStoryPhoto(file, { maxSide = 2000, quality = 0.85 } = {}) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file?.type)) return file;
  let bitmap;
  try { bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { return file; }
  try {
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    if (scale === 1 && file.size <= 1.5 * 1024 * 1024) return file;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale); canvas.height = Math.round(bitmap.height * scale);
    const context = canvas.getContext('2d'); if (!context) return file;
    context.fillStyle = '#fff'; context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.[^.]*$/, '') + '.jpg', { type: 'image/jpeg', lastModified: file.lastModified });
  } finally { bitmap.close?.(); }
}
export function validateStoryPhotos(files) {
  if (!files.length || files.length > 3) return 'Выберите от 1 до 3 фотографий';
  if (files.some(f => !['image/jpeg', 'image/png', 'image/webp'].includes(f.type) || f.size > 8 * 1024 * 1024)) return 'Фотографии — JPG, PNG или WebP, до 8 МБ каждая';
  return '';
}
export function storyCanResubmit(submission, automatic = false) {
  return submission?.status !== 'correct' && (submission?.attempts || 0) < (automatic ? 2 : 5);
}
export function moscowInput(value) {
  const date = value ? storyDate(value) : Date.now() + 86400000;
  return new Date(date + 3 * 3600000).toISOString().slice(0, 16);
}

// Только локальный файл: без внешнего URL и загрузки на сервер до сохранения.
export async function prepareStoryMedia(file) {
  const video = ['video/mp4', 'video/webm'].includes(file.type);
  if (!video && !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new Error('Фото — JPG, PNG, WebP; видео — MP4 или WebM');
  if (file.size > 20 * 1024 * 1024) throw new Error('Медиафайл должен быть не больше 20 МБ');
  const url = URL.createObjectURL(file);
  try {
    const source = video ? document.createElement('video') : new Image();
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Не удалось прочитать медиафайл')), 15000);
      const finish = fn => () => { clearTimeout(timeout); fn(); };
      source.onerror = finish(() => reject(new Error('Файл не поддерживается браузером')));
      if (video) {
        source.muted = true; source.playsInline = true; source.preload = 'auto';
        source.onloadedmetadata = () => {
          if (!Number.isFinite(source.duration) || source.duration <= 0 || source.duration > 60) { clearTimeout(timeout); reject(new Error('Видео должно длиться не больше 60 секунд')); return; }
          source.currentTime = Math.min(0.1, source.duration / 2);
        };
        source.onseeked = finish(resolve);
      } else source.onload = finish(resolve);
      source.src = url;
    });
    const width = video ? source.videoWidth : source.naturalWidth, height = video ? source.videoHeight : source.naturalHeight;
    if (!width || !height) throw new Error('Не удалось прочитать размеры медиа');
    const scale = Math.min(1, 480 / Math.max(width, height));
    const canvas = document.createElement('canvas'); canvas.width = Math.max(1, Math.round(width * scale)); canvas.height = Math.max(1, Math.round(height * scale));
    const context = canvas.getContext('2d'); if (!context) throw new Error('Не удалось создать обложку');
    context.drawImage(source, 0, 0, canvas.width, canvas.height);
    const poster = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.8));
    if (!poster) throw new Error('Не удалось создать обложку');
    return { file, poster: new File([poster], 'story-cover.jpg', { type: 'image/jpeg' }), duration: video ? source.duration : 0, media_kind: video ? 'video' : 'image' };
  } finally { URL.revokeObjectURL(url); }
}

// Одна геометрия кадра для редактора и ученического просмотра.
export function storyMediaStyle(layout = {}) {
  const fit = layout?.fit === 'contain' ? 'contain' : 'cover';
  const bounded = (value, fallback, min, max) => Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
  const x = bounded(layout?.x, 50, 0, 100), y = bounded(layout?.y, 50, 0, 100);
  return { objectFit: fit, objectPosition: `${x}% ${y}%`, transform: `scale(${bounded(layout?.scale, 1, 1, 2)})`, transformOrigin: `${x}% ${y}%` };
}
