import { describe, expect, it, vi } from 'vitest';
import {
  hasTaskChanges, imagePatch, pickSource, saveErrorText, sourceText, taskFormValues, taskNav, taskPatch, variantTaskList, withCreated,
} from '../utils/taskEditor';

const task = {
  id: 't1', topic: 'top', subtopic: ['s1'], difficulty: '2', statement_md: 'Было', answer: '5', solution_md: '',
  source: 'Сборник', year: 2024, tags: ['a', 'b'], image: '', image_url: '', has_image: true, criteria_md: 'К', max_score: 2,
};
const values = (patch) => ({ ...taskFormValues(task), ...patch });

describe('источник', () => {
  it('всегда строка, новый выбор заменяет прежний', () => {
    expect(sourceText(['Старый', ' Новый '])).toBe('Старый, Новый');
    expect(sourceText(null)).toBe('');
    expect(pickSource(['Старый', 'Новый'])).toBe('Новый');
    expect(pickSource([])).toBe('');
    expect(taskPatch(task, { values: values({ source: ['Новый'] }) }).source).toBe('Новый');
  });
});

describe('рисунок', () => {
  const withFile = { ...task, image: 'a.png' };
  const withLink = { ...task, image_url: 'https://x/a.png' };

  it('не трогали — о рисунке не говорим ничего', () => {
    for (const item of [task, withFile, withLink]) {
      expect(imagePatch(item, {})).toEqual({});
      expect(taskPatch(item, { values: taskFormValues(item) })).not.toHaveProperty('has_image');
    }
  });
  it('ссылку ввели, вернули или стёрли', () => {
    expect(imagePatch(withFile, { kind: 'url', url: ' https://x/b.png ' })).toEqual({ image_url: 'https://x/b.png', has_image: true });
    expect(imagePatch(withLink, { kind: 'url', url: 'https://x/a.png' })).toEqual({});
    expect(imagePatch(withLink, { kind: 'url', url: '' })).toEqual({ image_url: '', has_image: false });
    expect(imagePatch({ ...withLink, image: 'a.png' }, { kind: 'url', url: '' })).toEqual({ image_url: '', has_image: true });
  });
  it('файл заменяет, удаление убирает только то, что было', () => {
    expect(imagePatch(withLink, { kind: 'file', file: 'F' })).toEqual({ image: 'F', image_url: '', has_image: true });
    expect(imagePatch(withFile, { kind: 'removed' })).toEqual({ image: null, image_url: '', has_image: false });
    expect(imagePatch(task, { kind: 'removed' })).toEqual({});
  });
});

describe('есть ли правки', () => {
  const changed = (patch, more) => hasTaskChanges(task, { values: values(patch), ...more });

  it('разная запись одного и того же — не правка', () => {
    expect(changed({})).toBe(false);
    expect(changed({ subtopic: 's1', year: '2024', tags: ['b', 'a'], solution_md: undefined })).toBe(false);
    expect(changed({ criteria_md: 'К', max_score: '2', review: false })).toBe(false);
  });
  it.each([
    [{ statement_md: 'Было ' }], [{ answer: '' }], [{ subtopic: undefined }], [{ tags: ['a'] }], [{ source: '' }], [{ topic: 'other' }],
  ])('правка поля %o', (patch) => expect(changed(patch)).toBe(true));
  it('критерии, балл, метка LaTeX и рисунок — тоже правки', () => {
    expect(changed({ criteria_md: 'Новые' })).toBe(true);
    expect(changed({ max_score: 3 })).toBe(true);
    expect(changed({ review: true })).toBe(true);
    expect(changed({}, { picture: { kind: 'file' } })).toBe(true);
  });
  it('у новой задачи выбор темы ещё не правка, а текст — да', () => {
    expect(hasTaskChanges(null, { values: { topic: 'top', difficulty: '1' } })).toBe(false);
    expect(hasTaskChanges(null, { values: { statement_md: 'Найдите x' } })).toBe(true);
  });
});

describe('что уходит на сервер', () => {
  it('метку «Проверить LaTeX» снимает правка текста, но не правка тегов', () => {
    const marked = { ...task, latex_needs_review: true };
    expect(taskPatch(marked, { values: values({ statement_md: 'Стало' }) }).latex_needs_review).toBe(false);
    expect(taskPatch(marked, { values: values({ criteria_md: 'Новые' }) })).toMatchObject({ criteria_md: 'Новые', latex_needs_review: false });
    expect(taskPatch(marked, { values: values({ tags: [] }) })).not.toHaveProperty('latex_needs_review');
    expect(taskPatch(marked, { values: values({ statement_md: 'Стало', review: true }) })).not.toHaveProperty('latex_needs_review');
  });
  it('критерии и балл — только когда их меняли; стёртый балл — ноль', () => {
    const same = taskPatch(task, { values: values({ statement_md: 'Стало' }) });
    expect(same).not.toHaveProperty('criteria_md');
    expect(same).not.toHaveProperty('max_score');
    expect(same).not.toHaveProperty('review');
    expect(taskPatch(task, { values: values({ criteria_md: '', max_score: null }) })).toMatchObject({ criteria_md: '', max_score: 0 });
  });
  it('часть экзамена ставится новой задаче, а у готовой не меняется', () => {
    expect(taskPatch(null, { values: { topic: 'top' }, part: 2 }).exam_part).toBe(2);
    expect(taskPatch(task, { values: values({}), part: 2 })).not.toHaveProperty('exam_part');
  });
  it('пустые поля — пустые значения, а не undefined', () => {
    expect(taskPatch(null, { values: { topic: 'top', difficulty: '1', statement_md: 'Найдите' } })).toEqual({
      topic: 'top', difficulty: '1', statement_md: 'Найдите', subtopic: null, answer: '', solution_md: '', source: '', year: null, tags: [],
    });
  });
});

describe('соседние задачи', () => {
  const variants = [{ number: 1, tasks: [{ id: 'a' }, { id: 'b' }] }, { number: 2, tasks: [{ id: 'b' }, { id: 'c' }] }];

  it('варианты подряд, повторы один раз, место — в своём варианте', () => {
    expect(variantTaskList(variants).map(({ id, place }) => [id, place])).toEqual([
      ['a', 'Вариант 1 · 1 из 2'], ['b', 'Вариант 1 · 2 из 2'], ['c', 'Вариант 2 · 2 из 2'],
    ]);
    expect(variantTaskList(variants.slice(0, 1))[1].place).toBe('2 из 2');
  });
  it('у крайних соседа нет, у чужой задачи и списка из одной — никого', () => {
    const open = vi.fn();
    const list = variantTaskList(variants);
    expect(taskNav(list, 'a', open)).toMatchObject({ label: '1 из 3', prev: null });
    expect(taskNav(list, 'c', open).next).toBeNull();
    taskNav(list, 'b', open).next();
    expect(open).toHaveBeenCalledWith(list[2]);
    expect(taskNav(list, 'x', open)).toBeUndefined();
    expect(taskNav(list.slice(0, 1), 'a', open)).toBeUndefined();
  });
});

it('созданное в окне не пропадает при обновлении справочника и не двоится', () => {
  const list = [{ id: 1 }];
  expect(withCreated(list, [])).toBe(list);
  expect(withCreated(list, [{ id: 2 }])).toEqual([{ id: 1 }, { id: 2 }]);
  expect(withCreated([{ id: 1 }, { id: 2, fresh: true }], [{ id: 2 }])).toEqual([{ id: 1 }, { id: 2, fresh: true }]);
});

it('причина сбоя — словами', () => {
  expect(saveErrorText({ status: 0 })).toMatch(/Нет связи/);
  expect(saveErrorText({ status: 400, response: { data: { image_url: {}, tags: {} } } })).toBe('Сервер не принял: ссылка на рисунок, теги.');
  expect(saveErrorText({ userText: 'Своё', status: 0 })).toBe('Своё');
  expect(saveErrorText(new Error('x'))).toBeTruthy();
});
