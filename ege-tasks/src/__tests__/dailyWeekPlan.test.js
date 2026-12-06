import { describe, expect, it } from 'vitest';
import dayjs from 'dayjs';
import {
  WEEK_MAX_TESTS, addWeekDay, generatorNumbers, nextMonday, planPayload, planSummary, shiftWeek, weekDrafts, weekProblem, weekRequest, weekTitle,
} from '../utils/dailyWeekPlan';
import { dailyMoscow } from '../utils/dailyTests';

describe('«Собрать неделю»: даты', () => {
  it('следующий понедельник — всегда в будущем, в том числе из понедельника и воскресенья', () => {
    expect(nextMonday(dailyMoscow('2026-12-06T12:00:00+03:00'))).toBe('2026-12-07'); // воскресенье
    expect(nextMonday(dailyMoscow('2026-12-07T09:00:00+03:00'))).toBe('2026-12-14'); // понедельник
    expect(nextMonday(dailyMoscow('2026-12-09T23:30:00+03:00'))).toBe('2026-12-14'); // среда
  });
  it('по умолчанию Пн/Ср/Пт с уникальными id и названием по дате', () => {
    const drafts = weekDrafts('2026-12-07');
    expect(drafts.map(item => item.title)).toEqual(['ЕДТ · 07.12', 'ЕДТ · 09.12', 'ЕДТ · 11.12']);
    expect(new Set(drafts.map(item => item.id)).size).toBe(3);
    expect(drafts[0]).toMatchObject({ opens_at: '2026-12-07T08:00:00+03:00', deadline: '2026-12-08T22:00:00+03:00' });
    expect(weekDrafts('2026-12-07', { weekdays: [2, 4] }).map(item => item.title)).toEqual(['ЕДТ · 08.12', 'ЕДТ · 10.12']);
  });
  it('сдвиг недели переносит даты, сохраняет id и ручные названия', () => {
    const drafts = weekDrafts('2026-12-07');
    drafts[1] = { ...drafts[1], title: 'Перед контрольной' };
    const moved = shiftWeek(drafts, '2026-12-07', '2026-12-14');
    expect(moved.map(item => item.id)).toEqual(drafts.map(item => item.id));
    expect(moved.map(item => item.title)).toEqual(['ЕДТ · 14.12', 'Перед контрольной', 'ЕДТ · 18.12']);
    moved.forEach((item, i) => {
      expect(Date.parse(item.opens_at) - Date.parse(drafts[i].opens_at)).toBe(7 * 86400000);
      expect(Date.parse(item.deadline) - Date.parse(drafts[i].deadline)).toBe(7 * 86400000);
    });
  });
  it('добавляет тест через день после последнего и не больше предела', () => {
    let drafts = weekDrafts('2026-12-07');
    drafts = addWeekDay(drafts);
    expect(drafts.at(-1)).toMatchObject({ title: 'ЕДТ · 12.12', opens_at: '2026-12-12T08:00:00+03:00', deadline: '2026-12-13T22:00:00+03:00' });
    while (drafts.length < WEEK_MAX_TESTS) drafts = addWeekDay(drafts);
    expect(addWeekDay(drafts)).toBe(drafts);
    expect(weekTitle('2026-12-12T05:00:00Z')).toBe('ЕДТ · 12.12');
  });
  it('проверяет неделю до запроса', () => {
    const drafts = weekDrafts('2026-12-07');
    expect(weekProblem(drafts, null)).toBe('');
    expect(weekProblem([], null)).toMatch(/хотя бы один тест/);
    expect(weekProblem(drafts, [])).toMatch(/одного ученика/);
    expect(weekProblem([{ ...drafts[0], title: ' ' }], null)).toMatch(/название/);
    expect(weekProblem([{ ...drafts[0], deadline: drafts[0].opens_at }], null)).toMatch(/позже открытия/);
    expect(weekProblem(Array.from({ length: 7 }, () => drafts[0]), null)).toMatch(/до 6/);
  });
});

describe('«Собрать неделю»: план номеров', () => {
  const plan = { 1: { subtopics: ['b', 'a', 'a'] }, 2: { subtopics: [] }, 7: { subtopics: ['c'], generator: 'gen.7' }, 9: { generator: '' } };
  it('на сервер уходят только суженные номера, подтемы без повторов и по порядку', () => {
    expect(planPayload(plan)).toEqual({ 1: { subtopics: ['a', 'b'] }, 7: { subtopics: ['c'], generator: 'gen.7' } });
    expect(planPayload(undefined)).toEqual({});
    expect(generatorNumbers({ 12: { generator: 'x' }, 3: { generator: 'y' }, 5: {} })).toEqual([3, 12]);
  });
  it('сводка считает весь номер, подтемы и генераторы', () => {
    expect(planSummary({})).toBe('весь номер — 21');
    expect(planSummary(plan)).toBe('весь номер — 19, подтемы — 1, генератор — 1');
  });
  it('тело generate_week: план, получатели и строгий срок на каждом тесте', () => {
    const drafts = weekDrafts('2026-12-07').map(item => ({ ...item, title: ` ${item.title} ` }));
    const body = weekRequest({ series: 's', drafts, plan, recipients: ['u1'], strictDeadline: true, avoidDays: 14, avoidModels: true,
      generated: { 7: [{ statement_md: 'x' }] } });
    expect(body).toMatchObject({ series: 's', avoid_days: 14, avoid_models: true, plan: planPayload(plan), generated: { 7: [{ statement_md: 'x' }] } });
    expect(body.items).toHaveLength(3);
    expect(body.items[0]).toEqual({ id: drafts[0].id, title: 'ЕДТ · 07.12', opens_at: drafts[0].opens_at, deadline: drafts[0].deadline,
      strict_deadline: true, recipients: ['u1'] });
    const plain = weekRequest({ series: 's', drafts, plan: {}, recipients: null, strictDeadline: false, avoidDays: 28, avoidModels: false, generated: {} });
    expect(plain).not.toHaveProperty('avoid_models');
    expect(plain).not.toHaveProperty('generated');
    expect(plain.items.every(item => item.recipients === null && item.strict_deadline === false)).toBe(true);
    expect(dayjs(plain.items[0].opens_at).isValid()).toBe(true);
  });
});
