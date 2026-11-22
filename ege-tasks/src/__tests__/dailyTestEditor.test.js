import { describe, expect, it } from 'vitest';
import { dailyEditorPayload, dailyEditorVariants, dailyLocalTask } from '../utils/dailyTestEditor';

describe('редактируемый снимок ЕДТ', () => {
  it('сохраняет источник, ведущие нули, разметку и снимки рисунков при открытии и сохранении', () => {
    const snapshot = { variants: [{ number: 1, tasks: [{ key: '7', number: 7, source_task: 'bank', topic: 'topic', subtopics: ['sub'],
      statement_md: '$\\frac{1}{2}$ ![a](/api/files/assets/row/image.png)', answer: '0123', image: '/api/files/assets/row/image.png', show_image: true }] }] };
    const variants = dailyEditorVariants(snapshot, 'private-token');
    expect(variants[0].tasks[0].image_url).toContain('token=private-token');
    const payload = dailyEditorPayload(variants);
    expect(JSON.stringify(payload)).not.toContain('private-token');
    expect(payload[0].tasks[0]).toMatchObject({ source_task: 'bank', answer: '0123', subtopics: ['sub'], show_image: true });
    expect(payload[0].tasks[0].statement_md).toContain('$\\frac{1}{2}$');
    expect(snapshot.variants[0].tasks[0].statement_md).not.toContain('token=');
  });
  it('преобразует новую задачу в снимок без выдуманного ID карточки банка', () => {
    const result = dailyEditorPayload([{ number: 4, tasks: [{ id: 'temporary', isDraft: true, answer: 0, statement_md: 'Новое условие', topic: 'topic' }] }]);
    expect(result[0]).toMatchObject({ number: 1, tasks: [{ source_task: '', answer: '0' }] });
  });
  it('сохраняет файловое изображение внутри снимка и позволяет удалить его', async () => {
    const original = { id: 'bank', image_url: '/old.png', has_image: true };
    const next = await dailyLocalTask(original, { image: new File(['image'], 'drawing.png', { type: 'image/png' }), has_image: true });
    expect(next.image_url).toMatch(/^data:image\/png;base64,/);
    const removed = await dailyLocalTask(next, { image: null });
    expect(removed.image_url).toBe(''); expect(removed.has_image).toBe(false);
    expect(original.image_url).toBe('/old.png');
  });
  it('сохраняет полную ссылку банковского файла при обычной замене задачи', () => {
    const variants = [{ number: 1, tasks: [{ id: 'replacement', image: 'file.png', has_image: true }] }];
    expect(dailyEditorPayload(variants, task => '/api/files/tasks/' + task.id + '/' + task.image)[0].tasks[0].image).toBe('/api/files/tasks/replacement/file.png');
  });
});
