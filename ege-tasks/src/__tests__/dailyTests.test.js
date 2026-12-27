import { describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';
import { dailyDate, dailyStatus, dailySummary, dailyWeekSlots } from '../utils/dailyTests';
import { selectRosterMemberships, withPointerMembers } from '../utils/yearRollover';

const require = createRequire(import.meta.url);
const { check, gradable } = require('../../../pocketbase/pb_hooks/daily_test_answer_lib.js');
const { roster } = require('../../../pocketbase/pb_hooks/daily_tests_lib.js');
const now = Date.parse('2026-11-19T12:00:00Z');
const test = { id: 'test', state: 'published', opens_at: '2026-11-18T05:00:00Z', deadline: '2026-11-19T19:00:00Z' };

describe('ЕДТ: доступность, выполнение и проверка', () => {
  it('различает будущий, начатый и просроченный тест, мягкий срок не закрывает приём', () => {
    expect(dailyStatus(test, { state: 'assigned' }, now)).toBe('available');
    expect(dailyStatus(test, { state: 'started' }, now)).toBe('started');
    expect(dailyStatus({ ...test, opens_at: '2026-11-20T05:00:00Z' }, {}, now)).toBe('scheduled');
    expect(dailyStatus({ ...test, deadline: '2026-11-19T10:00:00Z' }, {}, now)).toBe('overdue');
    expect(dailyStatus({ ...test, deadline: '2026-11-19T10:00:00Z', strict_deadline: true }, {}, now)).toBe('closed');
  });
  it('индивидуальный срок определяет просрочку и доступность при строгом сроке', () => {
    const strict = { ...test, strict_deadline: true, deadline: '2026-11-19T10:00:00Z' };
    expect(dailyStatus(strict, { state: 'started', deadline: '2026-11-20T10:00:00Z' }, now)).toBe('started');
    expect(dailyStatus(test, { state: 'submitted', submitted_at: '2026-11-19T20:00:00Z', deadline: '2026-11-20T10:00:00Z' }, now)).toBe('submitted');
  });
  it('не превращает сданную работу в долг после закрытия, ноль — законный результат', () => {
    expect(dailyStatus({ ...test, intake_closed: true }, { state: 'submitted', score: 0, submitted_at: '2026-11-19T11:00:00Z' }, now)).toBe('submitted');
    expect(dailyStatus(test, { state: 'submitted', grading_state: 'awaiting_review' }, now)).toBe('awaiting_review');
    expect(dailyStatus(test, { exempt: true }, now)).toBe('exempt');
    expect(dailyStatus({ ...test, state: 'cancelled' }, { state: 'submitted' }, now)).toBe('cancelled');
  });
});

describe('ЕДТ: статистика обязательств', () => {
  it('не включает будущие/отменённые/освобождения, считает ноль, не подменяет отсутствие сдачи нулём', () => {
    const due = { ...test, deadline: '2026-11-19T10:00:00Z' };
    const future = { ...test, id: 'future', opens_at: '2026-11-20T05:00:00Z' };
    const cancelled = { ...test, id: 'cancelled', state: 'cancelled' };
    const rows = [
      { test: 'test', state: 'submitted', grading_state: 'graded', score: 0, max_score: 21, submitted_at: '2026-11-19T09:00:00Z' },
      { test: 'test', state: 'submitted', grading_state: 'graded', score: 21, max_score: 21, submitted_at: '2026-11-19T11:00:00Z' },
      { test: 'test', state: 'started' }, { test: 'test', exempt: true },
      { test: 'future', state: 'assigned' }, { test: 'cancelled', state: 'assigned' },
    ];
    expect(dailySummary([due, future, cancelled], rows, now)).toEqual({ required: 3, submitted: 2, overdue: 1, scheduled: 1, due: 3, onTime: 1, average: 50 });
  });
  it('ожидание ручной проверки закрывает факт сдачи, но не даёт ноль в среднем', () => {
    expect(dailySummary([test], [{ test: 'test', state: 'submitted', grading_state: 'awaiting_review', score: 0, max_score: 10 }], now))
      .toMatchObject({ required: 1, submitted: 1, average: null });
  });
});

describe('ЕДТ: московское расписание', () => {
  it('формирует Пн/Ср/Пт и следующий вечер без зависимости от часового пояса компьютера', () => {
    const slots = dailyWeekSlots('2026-11-23');
    expect(slots.map(slot => slot.opens_at)).toEqual(['2026-11-23T08:00:00+03:00', '2026-11-25T08:00:00+03:00', '2026-11-27T08:00:00+03:00']);
    expect(slots[2].deadline).toBe('2026-11-28T22:00:00+03:00');
    expect(dailyDate('2026-11-23T05:00:00Z')).toBe('23.11 08:00');
    expect(() => dailyWeekSlots('2026-11-24')).toThrow('понедельник');
  });
});

describe('ЕДТ: строгая серверная проверка краткого ответа', () => {
  it.each([
    ['1,5', '$\\frac{3}{2}$', true], ['-0.25', '$-\\dfrac{1}{4}$', true],
    ['3/2', '1.5', true], ['2xyz', '2', false], ['2 3', '2', false], ['', '0', false],
    ['0', '0', true], ['1/0', '0', false], ['NaN', '1', false], ['Infinity', '1', false],
    ['3', '2|3', true], ['12', '012', false], ['012', '012', true],
    ['10.25', '$10\\dfrac{1}{4}$', true], ['--3/2', '1.5', false],
  ])('%s ↔ %s = %s', (answer, expected, result) => expect(check(answer, { answer: expected, statement_md: 'Найдите значение.' })).toBe(result));
  it('задача с обрывком вместо ответа в тест не идёт', () => {
    for (const answer of ['', '  ', 'ствует высота в 2 км', 'запишем меньший из корней', '5 см', '10; 15']) expect(gradable(answer), answer).toBe(false);
    for (const answer of ['0', '20,8', '3241.', '$-\\dfrac{1}{4}$', '2431|2131', 'мусор|7']) expect(gradable(answer), answer).toBe(true);
  });
  it('вид ответа берёт из условия, а не из старой пометки снимка', () => {
    // В прежних черновиках у всего №11 стояло answer_kind: 'sequence', и «20.8» не засчитывалось.
    expect(check('20.8', { number: 11, answer: '20,8', answer_kind: 'sequence', statement_md: 'Найдите высоту.' })).toBe(true);
    expect(check('2 4 3 1', { answer: '2431', answer_kind: 'numeric', statement_md: 'В таблице под каждой буквой укажите номер.' })).toBe(true);
  });
});

describe('ЕДТ: серверный состав совпадает с общим ростером Lemma', () => {
  const rec = value => ({ id: value.id, getString: key => value[key] || '', getBool: key => !!value[key] });
  it.each([
    [{ student: 'a', status: 'active', year: '2026/2027' }, { student: 'b', status: 'transferred', year: '2025/2026' }, { student: 'c', status: 'left', year: '2026/2027' }],
    [{ student: 'a', status: 'transferred', year: '2025/2026' }, { student: 'b', status: 'left', year: '2025/2026' }],
    [],
  ])('ростер %# сохраняет историю и указатели', (...membershipArgs) => {
    // it.each разворачивает строку-массив в аргументы.
    const sid = id => 'p' + id.padEnd(14, '0');
    const memberships = membershipArgs.filter(value => value && typeof value === 'object' && 'student' in value).map(value => ({ ...value, student: sid(value.student) }));
    const students = ['a', 'b', 'c', 'pointer', 'external'].map(id => ({ id: sid(id), name: id, status: 'active', external: id === 'external', teaching_group: 'group' }));
    const pointed = students.filter(student => ['pointer', 'external'].includes(student.name));
    const expected = selectRosterMemberships(withPointerMembers(memberships, pointed, 'group'), { currentYear: '2026/2027' })
      .map(m => m.student).filter(id => id !== sid('external')).sort();
    const app = { findRecordsByFilter: collection => (collection === 'group_memberships' ? memberships : pointed).map(rec),
      findRecordById: (_, id) => rec(students.find(student => student.id === id)) };
    expect(roster(app, { id: 'group' }, now).map(student => student.id).sort()).toEqual(expected);
  });
  it('в августе использует новый учебный год, как academicYear.js', () => {
    const memberships = [
      { student: 'p11111111111111', status: 'active', year: '2026/2027' },
      { student: 'p22222222222222', status: 'left', year: '2025/2026' },
    ];
    const app = { findRecordsByFilter: collection => collection === 'group_memberships' ? memberships.map(rec) : [],
      findRecordById: (_, id) => rec({ id, status: 'active' }) };
    expect(roster(app, { id: 'group' }, Date.parse('2026-08-15T12:00:00Z')).map(row => row.id)).toEqual(['p11111111111111','p22222222222222']);
  });
});
