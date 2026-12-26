import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_WORKS_VIEW, loadWorksView, saveWorksView } from '../utils/worksView';

const HOUR = 60 * 60 * 1000;

describe('память вида «Моих работ»', () => {
  beforeEach(() => sessionStorage.clear());

  it('возвращает сохранённое тому же учителю и в тот же день', () => {
    const view = { ...DEFAULT_WORKS_VIEW, tab: 'mc', search: 'сечения', place: '["10 класс"]', sort: 'weak' };
    saveWorksView('t1', view, 1000);
    expect(loadWorksView('t1', 1000 + HOUR)).toEqual(view);
    expect(loadWorksView('t2', 1000 + HOUR)).toEqual(DEFAULT_WORKS_VIEW);
    expect(loadWorksView('t1', 1000 + 9 * HOUR)).toEqual(DEFAULT_WORKS_VIEW);
  });

  it('испорченная запись и битая папка страницу не роняют', () => {
    sessionStorage.setItem('wm.view', '{oops');
    expect(loadWorksView('t1')).toEqual(DEFAULT_WORKS_VIEW);
    // Папка битая, порядка «по попыткам» больше нет (вид сохранила прежняя версия).
    for (const place of ['не путь', '[', '[1]', '[]', 'toString']) {
      saveWorksView('t1', { ...DEFAULT_WORKS_VIEW, tab: 'mc', place, sort: 'attempts' });
      expect(loadWorksView('t1')).toEqual({ ...DEFAULT_WORKS_VIEW, tab: 'mc' });
    }
  });
});
