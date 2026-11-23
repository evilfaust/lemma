import { afterEach, describe, expect, it, vi } from 'vitest';
import { moscowInput, prepareStoryMedia, storyCanResubmit, storyDate, storyIsOpen, storyRemaining, validateStoryPhotos } from '../utils/stories';

afterEach(() => vi.restoreAllMocks());
describe('сроки и файлы сторис', () => {
  const now = Date.parse('2026-11-23T18:00:00Z');
  it('закрывает приём ровно в срок, включая даты PocketBase и московский ввод', () => {
    const story = { state: 'published', expires_at: '2026-11-23 19:00:00.000Z' };
    expect(storyIsOpen(story, now)).toBe(true);
    expect(storyRemaining(story, now)).toBe('Осталось 1 ч');
    expect(storyIsOpen(story, now + 3600000)).toBe(false);
    expect(storyIsOpen({ ...story, state: 'closed' }, now)).toBe(false);
    expect(storyIsOpen({ ...story, state: 'draft' }, now)).toBe(false);
    expect(storyIsOpen({ ...story, expires_at: '' }, now)).toBe(false);
    expect(moscowInput(story.expires_at)).toBe('2026-11-23T22:00');
    expect(storyDate('2026-11-23T22:00:00+03:00')).toBe(now + 3600000);
  });
  it('принимает только до трёх фотографий разрешённых форматов', () => {
    const file = { type: 'image/jpeg', size: 8 * 1024 * 1024 };
    expect(validateStoryPhotos([file, file, file])).toBe('');
    expect(validateStoryPhotos([])).not.toBe('');
    expect(validateStoryPhotos([file, file, file, file])).not.toBe('');
    expect(validateStoryPhotos([{ ...file, type: 'image/svg+xml' }])).not.toBe('');
    expect(validateStoryPhotos([{ ...file, size: file.size + 1 }])).not.toBe('');
  });
  it('отклоняет неподходящее медиа до создания обложки или загрузки', async () => {
    await expect(prepareStoryMedia({ type: 'text/html', size: 1 })).rejects.toThrow(/Фото/);
    await expect(prepareStoryMedia({ type: 'video/mp4', size: 20 * 1024 * 1024 + 1 })).rejects.toThrow(/20 МБ/);
  });
  it('не предлагает менять верный результат и учитывает предел попыток', () => {
    expect(storyCanResubmit({ status: 'correct', attempts: 1 })).toBe(false);
    expect(storyCanResubmit({ status: 'incorrect', attempts: 2 }, true)).toBe(false);
    expect(storyCanResubmit({ status: 'clarify', attempts: 1 })).toBe(true);
    expect(storyCanResubmit({ status: 'pending', attempts: 5 })).toBe(false);
  });
});
