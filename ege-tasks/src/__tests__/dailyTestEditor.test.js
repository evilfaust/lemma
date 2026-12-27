import { describe, expect, it } from 'vitest';
import { dailyBankPatch, dailyEditorPayload, dailyEditorVariants, dailyLocalTask, dailyTaskFromBank } from '../utils/dailyTestEditor';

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
  it('правка задачи банка помечается в снимке и доживает до повторного открытия', async () => {
    const snapshot = { variants: [{ number: 1, tasks: [{ key: '1', number: 1, source_task: 'bank', topic: 't', statement_md: 'Было', answer: '1', edited: true }] }] };
    const variants = dailyEditorVariants(snapshot, 'tok');
    expect(variants[0].tasks[0].daily_edited).toBe(true);
    expect(dailyEditorPayload(variants)[0].tasks[0].edited).toBe(true);
    const fresh = dailyEditorVariants({ variants: [{ number: 1, tasks: [{ ...snapshot.variants[0].tasks[0], edited: undefined }] }] }, 'tok');
    expect(dailyEditorPayload(fresh)[0].tasks[0]).not.toHaveProperty('edited');
    const local = await dailyLocalTask(fresh[0].tasks[0], { statement_md: 'Стало' });
    expect(dailyEditorPayload([{ number: 1, tasks: [local] }])[0].tasks[0].edited).toBe(true);
  });
  it('исправление карточки банка: текст без токенов, картинка — только если её поменяли', () => {
    const task = { statement_md: '![a](/api/files/c/r/x.png?token=tok)', answer: '1', solution_md: 'Р', image_url: '/api/files/tasks/bank/x.png?token=tok' };
    expect(dailyBankPatch(task, { statement_md: '![a](/api/files/c/r/x.png?token=tok) новое', answer: '2', solution_md: 'Р', image_url: task.image_url }))
      .toEqual({ statement_md: '![a](/api/files/c/r/x.png) новое', answer: '2', solution_md: 'Р' });
    const file = new File(['img'], 'a.png', { type: 'image/png' });
    expect(dailyBankPatch(task, { image: file })).toMatchObject({ image: file, image_url: '', has_image: true });
    expect(dailyBankPatch(task, { image: null })).toMatchObject({ image: null, image_url: '', has_image: false });
    expect(dailyBankPatch(task, { image_url: 'https://example.test/b.png' })).toMatchObject({ image_url: 'https://example.test/b.png', has_image: true });
    // Критерии: в банк — только правленые и без токена, в окне — с токеном.
    expect(dailyBankPatch(task, { criteria_md: '![a](/api/files/c/r/x.png?token=tok) К' }).criteria_md).toBe('![a](/api/files/c/r/x.png) К');
    expect(dailyTaskFromBank({ id: 'bank', criteria_md: 'old' }, { criteria_md: '' }, '')).toMatchObject({ criteria_md: '' });
    expect(dailyTaskFromBank({ id: 'bank', criteria_md: 'old' }, {}, '')).toMatchObject({ criteria_md: 'old' });
    const fixed = dailyTaskFromBank({ id: 'bank', daily_source_task: 'bank', statement_md: 'old' }, { statement_md: 'new', answer: '5', solution_md: '', has_image: true }, '/img.png');
    expect(fixed).toMatchObject({ statement_md: 'new', answer: '5', image_url: '/img.png', has_image: true, daily_edited: true, daily_source_task: 'bank' });
  });
});
