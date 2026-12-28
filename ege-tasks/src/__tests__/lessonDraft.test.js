import { describe, expect, it } from 'vitest';
import { isLessonDirty, lessonFields, mergeLesson, mergeMaterials } from '../utils/lessonDraft';
import { lessonStartEnd, movedLesson } from '../components/workspace/lessonTime';

const at = (d, h, m) => new Date(2026, 11, d, h, m).toISOString();
const lesson = { title: 'Логарифмы', group: 'g', date_plan: at(14, 10, 15), time_slot: '1', status: 'planned', materials: [] };
const W = (id, extra) => ({ type: 'work', id, title: id, ...extra });

describe('правка урока поверх свежей записи', () => {
  const base = lessonFields(lesson, [W('a'), W('b')]);

  it('открыли и ничего не меняли — правок нет, порядок ключей материала не важен', () => {
    expect(isLessonDirty(base, { ...base, materials: [{ title: 'a', id: 'a', type: 'work', session: undefined }, W('b')] })).toBe(false);
    expect(isLessonDirty(base, { ...base, title: 'Новая' })).toBe(true);
    expect(isLessonDirty(base, { ...base, materials: [W('b'), W('a')] })).toBe(true);
  });

  it('старый урок без пары: подобранная по времени пара — не правка', () => {
    expect(lessonFields({ ...lesson, time_slot: '' }).time_slot).toBe('1');
  });

  it('пишется только своё: чужие тема и статус остаются', () => {
    const fresh = { ...base, title: 'Тема от коллеги', status: 'done' };
    expect(mergeLesson(base, { ...base, conference_url: 'https://z' }, fresh)).toEqual({ patch: { conference_url: 'https://z' }, conflicts: [] });
  });

  it('одно поле поменяли оба — спросить; поменяли одинаково — нечего писать', () => {
    const mine = { ...base, title: 'Моя' };
    expect(mergeLesson(base, mine, { ...base, title: 'Чужая' })).toEqual({ patch: { title: 'Моя' }, conflicts: ['тема'] });
    expect(mergeLesson(base, mine, mine)).toEqual({ patch: {}, conflicts: [] });
  });

  it('время и пара уходят вместе', () => {
    const mine = { ...base, date_plan: at(14, 12, 0), time_slot: '2' };
    expect(mergeLesson(base, mine, base).patch).toEqual({ date_plan: at(14, 12, 0), time_slot: '2' });
  });

  it('материалы: моё добавление и удаление, чужое добавление и удаление', () => {
    const was = [W('a'), W('b'), W('c')];
    const mine = [W('a', { deliver: 'show' }), W('c'), W('new')]; // правил a, убрал b, добавил new
    const now = [W('a'), W('b'), W('other')];                      // добавили other, убрали c
    expect(mergeMaterials(was, mine, now)).toEqual([W('a', { deliver: 'show' }), W('other'), W('new')]);
  });
});

describe('перенос урока мышью', () => {
  it('«Месяц»: другой день, время и пара прежние', () => {
    expect(movedLesson(lesson, new Date(2026, 11, 16, 0, 0), { keepTime: true })).toEqual({ date_plan: at(16, 10, 15), time_slot: '1' });
  });

  it('«День»: урок садится на ближайшую пару, конец не раньше начала', () => {
    const moved = { ...lesson, ...movedLesson(lesson, new Date(2026, 11, 14, 14, 0)) };
    expect(moved).toMatchObject({ date_plan: at(14, 14, 5), time_slot: '3' });
    const { start, end } = lessonStartEnd(moved);
    expect(+end).toBeGreaterThan(+start);
  });

  it('интенсив сохраняет длину, половина — половину, своё время едет как есть', () => {
    expect(movedLesson({ ...lesson, time_slot: '1-2' }, new Date(2026, 11, 14, 12, 0)).time_slot).toBe('2-3');
    expect(movedLesson({ ...lesson, time_slot: '1a' }, new Date(2026, 11, 14, 12, 0)).time_slot).toMatch(/^2a$/);
    expect(movedLesson({ ...lesson, time_slot: '' }, new Date(2026, 11, 14, 12, 30))).toEqual({ date_plan: at(14, 12, 30), time_slot: '' });
  });
});
