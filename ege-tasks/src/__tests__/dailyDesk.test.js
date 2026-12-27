import { describe, expect, it } from 'vitest';
import {
  ANY, addDays, audience, cleanPlan, defaultWhen, deskRows, deskSections, freeDay, generatorPlan, groupsProblem, holidayOn, isAutoTitle, lastGroups,
  mondayOf, nextWeek, packItems, phaseOf, planCounts, planText, publishBlock, publishLabel, rowNote, samePlan, shownTitle, slotsOf, takenDays, testTitle,
  usualOf, whenOf, whenProblem, whenWarnings,
} from '../utils/dailyDesk';

// Воскресенье, 27 декабря 2026, 15:00 по Москве.
const NOW = Date.parse('2026-12-27T15:00:00+03:00');
const people = (prefix, n) => Array.from({ length: n }, (_, i) => ({ id: `${prefix}${i}`, name: `Ученик ${i}` }));
const CLASSES = [
  { id: 'b11', name: '11 БАЗА', open: true, students: people('a', 11), series: [], last: null },
  { id: 'b10', name: '10 БАЗА', open: true, students: people('b', 11), series: [], last: null },
  { id: 'old', name: '9 А', open: false, students: [], series: [], last: null },
];
const test = (id, group, day, more = {}) => ({
  id, pack: '', group, title: `Тест ${day}`, state: 'published', opens_at: `${day}T08:00:00+03:00`, deadline: `${addDays(day, 1)}T22:00:00+03:00`,
  strict_deadline: false, intake_closed: false, purpose: 'regular', recipients: null, revision: 0, variants: 1, tasks: 21,
  assigned: 11, exempt: 0, started: 0, submitted: 0, review: 0, score: 0, max: 0, student: '', losses: [], ...more,
});
const only = tests => deskRows({ classes: CLASSES, tests }, NOW)[0];

describe('строки списка', () => {
  it('один набор двух классов — одна строка, пока состав и даты совпадают', () => {
    const pair = [test('t2', 'b10', '2027-01-11', { pack: 'p' }), test('t1', 'b11', '2027-01-11', { pack: 'p' })];
    const [row, ...rest] = deskRows({ classes: CLASSES, tests: pair }, NOW);
    expect(rest).toEqual([]);
    expect(row.ids).toEqual(['t1', 't2']);
    expect(row.classes.map(item => item.name)).toEqual(['11 БАЗА', '10 БАЗА']);
    const moved = deskRows({ classes: CLASSES, tests: [pair[0], { ...pair[1], deadline: '2027-01-14T22:00:00+03:00' }] }, NOW);
    expect(moved).toHaveLength(2);
  });

  it('разделяет по тому, что с тестом происходит', () => {
    const phase = (day, more) => phaseOf(test('t', 'b11', day, more), NOW);
    expect(phase('2026-12-21', { state: 'draft' })).toBe('late');
    expect(phase('2026-12-27', { state: 'draft' })).toBe('draft');
    expect(phase('2027-01-11', { state: 'draft' })).toBe('draft');
    expect(phase('2027-01-11')).toBe('plan');
    expect(phase('2026-12-27')).toBe('live');
    expect(phase('2026-12-21')).toBe('past');
    expect(phase('2027-01-11', { state: 'cancelled' })).toBe('cancelled');
  });

  it('будущее — по порядку, прошедшее — от последнего; отбор по классу', () => {
    const rows = deskRows({ classes: CLASSES, tests: [test('a', 'b11', '2026-12-14'), test('b', 'b11', '2026-12-21'), test('c', 'b10', '2027-01-13'), test('d', 'b11', '2027-01-11')] }, NOW);
    expect(deskSections(rows).map(section => [section.phase, section.rows.map(row => row.ids[0])])).toEqual([['plan', ['d', 'c']], ['past', ['b', 'a']]]);
    expect(deskSections(rows, 'b10').map(section => section.phase)).toEqual(['plan']);
  });

  it('складывает сданное по классам, а непроверенное и освобождённых в среднее не берёт', () => {
    const row = only([
      test('a', 'b11', '2026-12-21', { pack: 'p', assigned: 11, exempt: 1, submitted: 3, review: 1, score: 30, max: 42, losses: [[8, 2, 2], [3, 1, 4]] }),
      test('b', 'b10', '2026-12-21', { pack: 'p', assigned: 11, submitted: 1, score: 15, max: 21, losses: [[8, 1, 1], [21, 1, 2]] }),
    ]);
    expect(row).toMatchObject({ assigned: 21, submitted: 4, review: 1, average: 15, out_of: 21, hardest: [8, 21] });
    expect(rowNote(row, NOW)).toBe('Средний результат 15 из 21. Труднее всего: №8, №21');
  });

  it('подпись говорит, что с тестом', () => {
    const note = (day, more) => rowNote(only([test('t', 'b11', day, more)]), NOW);
    expect(note('2026-12-21', { state: 'draft' })).toContain('Ученики его не увидели');
    expect(note('2027-01-11')).toBe('Откроется в 08:00, сдать до 12 января, 22:00');
    expect(note('2026-12-27', { state: 'draft' })).toContain('Откроется сразу после публикации');
    expect(note('2026-12-27')).toBe('Сдать до 28 декабря, 22:00');
    expect(note('2026-12-27', { intake_closed: true })).toBe('Приём закрыт');
    expect(note('2026-12-21')).toBe('Никто не сдал');
    expect(note('2026-12-21', { submitted: 2, review: 2 })).toBe('Сданное ждёт проверки');
    expect(note('2027-01-11', { state: 'draft', tasks: 0 })).toContain('Задач ещё нет');
    expect(note('2026-12-21', { state: 'cancelled', submitted: 1 })).toBe('Отменён. Результаты 1 ученика сохранены');
  });

  it('автоматическое название идёт за датой, своё остаётся', () => {
    const day = '2027-01-18T08:00:00+03:00';
    expect(testTitle(day)).toBe('Тест 18 января');
    expect(isAutoTitle('ЕДТ · 21.12', day)).toBe(true);
    expect(shownTitle({ title: 'ЕДТ · 21.12', opens_at: day })).toBe('Тест 18 января');
    expect(shownTitle({ title: 'Пробный тест', opens_at: day })).toBe('Пробный тест');
  });
});

describe('даты', () => {
  const holidays = [{ kind: 'holiday', title: 'Зимние каникулы', date_start: '2026-12-28 00:00:00', date_end: '2027-01-10 00:00:00' },
    { kind: 'event', title: 'Линейка', date_start: '2027-01-11', date_end: '2027-01-11' }];
  const usual = { ...usualOf([]) };

  it('неделя начинается со следующего понедельника, каникулы пропускаются', () => {
    expect(nextWeek(NOW)).toBe('2026-12-28');
    expect(nextWeek(Date.parse('2026-12-28T09:00:00+03:00'))).toBe('2027-01-04');
    expect(mondayOf('2027-01-17')).toBe('2027-01-11');
    const when = defaultWhen(NOW, usual, holidays);
    expect(when).toMatchObject({ mode: 'week', monday: '2027-01-11', day: '2027-01-11', due: '2027-01-12' });
    expect(slotsOf(when, holidays)).toEqual([
      { opens_at: '2027-01-11T08:00:00+03:00', deadline: '2027-01-12T22:00:00+03:00', title: 'Тест 11 января' },
      { opens_at: '2027-01-13T08:00:00+03:00', deadline: '2027-01-14T22:00:00+03:00', title: 'Тест 13 января' },
      { opens_at: '2027-01-15T08:00:00+03:00', deadline: '2027-01-16T22:00:00+03:00', title: 'Тест 15 января' },
    ]);
    expect(slotsOf({ ...when, monday: '2027-01-04', weekdays: [1, 3, 5] }, [{ ...holidays[0], date_end: '2027-01-06' }]).map(slot => slot.title)).toEqual(['Тест 8 января']);
    expect(holidayOn(holidays, '2027-01-10')).toBe('Зимние каникулы');
    expect(holidayOn(holidays, '2027-01-11')).toBe('');
  });

  it('занятые дни не предлагаются второй раз', () => {
    const tests = ['2027-01-11', '2027-01-13', '2027-01-15'].map((day, i) => test(`t${i}`, 'b11', day, { state: 'draft' }));
    const taken = takenDays(tests, ['b11']);
    expect(defaultWhen(NOW, usual, holidays, { taken })).toMatchObject({ monday: '2027-01-18', day: '2027-01-18' });
    expect(defaultWhen(NOW, usual, holidays, { mode: 'one', taken: takenDays(tests, ['b11'], ['t0']) })).toMatchObject({ mode: 'one', day: '2027-01-11' });
    expect(defaultWhen(NOW, usual, holidays, { taken: takenDays(tests, ['b10']) }).monday).toBe('2027-01-11');
    // Один тест можно поставить и на этой неделе, не дожидаясь понедельника.
    expect(freeDay(Date.parse('2027-01-19T09:00:00+03:00'), usual, [])).toBe('2027-01-20');
  });

  it('время по умолчанию берётся из настроек класса', () => {
    const schedule = { weekdays: [2, 4], opens_time: '15:00', deadline_time: '21:00', deadline_days: 2, strict: true, timezone: 'Europe/Moscow' };
    const value = usualOf([CLASSES[1], { ...CLASSES[0], series: [{ exam_type: 'base', state: 'archived', schedule: {} }, { exam_type: 'base', state: 'active', schedule }] }]);
    expect(value).toEqual({ weekdays: [2, 4], opens_time: '15:00', deadline_time: '21:00', deadline_days: 2, strict: true });
  });

  it('готовый тест возвращается в поля формы без сдвига', () => {
    const source = { opens_at: '2027-01-18 10:31:00.000Z', deadline: '2027-01-24 19:00:00.000Z', strict_deadline: true };
    const when = whenOf(source);
    expect(when).toMatchObject({ day: '2027-01-18', opens_time: '13:31', due: '2027-01-24', deadline_time: '22:00', strict: true });
    const [slot] = slotsOf(when, holidays);
    expect([Date.parse(slot.opens_at), Date.parse(slot.deadline)]).toEqual([Date.parse(source.opens_at), Date.parse(source.deadline)]);
  });

  it('ошибки: нет дня, прошедшая дата, срок раньше открытия, пустое поле', () => {
    const one = more => slotsOf({ mode: 'one', day: '2027-01-11', due: '2027-01-12', opens_time: '08:00', deadline_time: '22:00', ...more });
    expect(whenProblem([], NOW)).toBe('Выберите хотя бы один день');
    expect(whenProblem(one(), NOW)).toBe('');
    expect(whenProblem(one({ day: '2026-12-21' }), NOW)).toContain('Дата уже прошла');
    expect(whenProblem(one({ due: '2027-01-10' }), NOW)).toBe('Срок сдачи должен быть позже открытия');
    expect(whenProblem(one({ opens_time: '' }), NOW)).toBe('Укажите дату и время');
    expect(whenProblem(one({ day: '2026-12-27', due: '2026-12-27', deadline_time: '14:00' }), NOW)).toBe('Срок сдачи уже прошёл');
    // Сегодня раньше текущего часа — можно, но с предупреждением.
    expect(whenProblem(one({ day: '2026-12-27' }), NOW)).toBe('');
  });

  it('предупреждает о каникулах, занятом дне и немедленном открытии', () => {
    const slots = slotsOf({ mode: 'one', day: '2026-12-28', due: '2026-12-29', opens_time: '08:00', deadline_time: '22:00' });
    const options = { now: NOW, events: holidays, tests: [test('t', 'b11', '2026-12-28', { state: 'draft' })], classes: CLASSES.slice(0, 2) };
    expect(whenWarnings(slots, options)).toEqual(['28 декабря — Зимние каникулы', '28 декабря у 11 БАЗА уже есть тест']);
    expect(whenWarnings(slots, { ...options, skip: ['t'] })).toEqual(['28 декабря — Зимние каникулы']);
    const today = slotsOf({ mode: 'one', day: '2026-12-27', due: '2026-12-28', opens_time: '08:00', deadline_time: '22:00' });
    expect(whenWarnings(today, { now: NOW, events: [] })[0]).toContain('откроется сразу');
  });
});

describe('кому и что внутри', () => {
  it('новый тест начинается с классов последнего', () => {
    const tests = [test('a', 'b11', '2027-01-11', { pack: 'p' }), test('b', 'b10', '2027-01-11', { pack: 'p' }), test('c', 'b10', '2026-12-21'), test('d', 'old', '2027-02-01')];
    expect(lastGroups({ classes: CLASSES, tests }).sort()).toEqual(['b10', 'b11']);
    expect(lastGroups({ classes: CLASSES, tests: [] })).toEqual([]);
    expect(lastGroups({ classes: [CLASSES[0], CLASSES[2]], tests: [] })).toEqual(['b11']);
    expect(groupsProblem(CLASSES, [])).toBe('Выберите хотя бы один класс');
    expect(groupsProblem(CLASSES, [{ id: 'b10', recipients: [] }])).toBe('10 БАЗА: не выбран ни один ученик');
    expect(groupsProblem(CLASSES, [{ id: 'b10', recipients: null }])).toBe('');
  });

  it('считает источники и сравнивает планы без оглядки на порядок и пустые записи', () => {
    const plan = { 7: { subtopics: ['y', 'x'], generator: '' }, 3: { subtopics: [], generator: 'percent:a' }, 5: { subtopics: [], generator: '' } };
    expect(planCounts(plan)).toEqual({ generated: 1, bank: 20 });
    expect(planText(plan)).toBe('1 номер из генератора, 20 из банка');
    expect(planText({})).toBe('Все номера из банка');
    expect(samePlan(plan, { 3: { generator: 'percent:a' }, 7: { subtopics: ['x', 'y'] } })).toBe(true);
    expect(samePlan(plan, {})).toBe(false);
    expect(planText(generatorPlan([1, 2]))).toBe('2 номера из генератора, 19 из банка');
  });

  it('прошлый состав чистится от исчезнувших тем и генераторов', () => {
    const numbers = [{ number: 3, topic: { id: 't3' }, subtopics: [{ id: 's1' }] }, { number: 4, topic: { id: 't4' }, subtopics: [] }, { number: 5, topic: null, subtopics: [] }];
    const generators = row => (row.number === 3 ? [{ id: 'live' }] : []);
    expect(cleanPlan({ 3: { subtopics: ['s1', 'gone'], generator: 'gone' }, 4: { generator: 'gone' }, 5: { subtopics: ['s1'] } }, numbers, generators))
      .toEqual({ 3: { subtopics: ['s1'], generator: ANY } });
    expect(cleanPlan({ 3: { generator: 'live' }, 4: { subtopics: ['gone'] } }, numbers, generators)).toEqual({ 3: { subtopics: [], generator: 'live' } });
  });

  it('тесты формы получают свои идентификаторы', () => {
    const items = packItems([{ title: 'А', opens_at: 'x', deadline: 'y' }, { title: 'Б', opens_at: 'x', deadline: 'y' }], true);
    expect(items[0].id).toMatch(/^[a-z0-9]{15}$/);
    expect(items[0].id).not.toBe(items[1].id);
    expect(items[1]).toMatchObject({ title: 'Б', strict_deadline: true });
  });
});

describe('публикация', () => {
  it('мешают пустой тест и прошедшая дата', () => {
    const row = (day, more) => only([test('t', 'b11', day, { state: 'draft', ...more })]);
    expect(publishBlock([row('2027-01-11')], NOW)).toBe('');
    expect(publishBlock([row('2027-01-11'), row('2026-12-21')], NOW)).toBe('date');
    expect(publishBlock([row('2026-12-21'), row('2027-01-11', { tasks: 0 })], NOW)).toBe('empty');
    expect([1, 2, 3].map(publishLabel)).toEqual(['Опубликовать', 'Опубликовать оба', 'Опубликовать все 3']);
  });
  it('называет, кто увидит', () => {
    const row = only([test('a', 'b11', '2027-01-11', { state: 'draft', pack: 'p', assigned: 0 }), test('b', 'b10', '2027-01-11', { state: 'draft', pack: 'p', assigned: 0, recipients: ['b1', 'b2'] })]);
    expect(audience(row)).toEqual({ total: 13, text: '11 БАЗА и 10 БАЗА — 2 из 11' });
  });
});
