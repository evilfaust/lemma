import { describe, expect, it } from 'vitest';
import {
  attendanceStats, homeworkFrom, homeworkTo, journalWaits, previousTitle, searchLessons, splitLessons,
  studentsToWatch, usualSlot,
} from '../utils/groupDesk';

// Карточка класса: вкладки «Сейчас» и «Уроки», заготовка нового урока (v3.9.617).

const at = (d, h, m = 0) => new Date(2026, 11, d, h, m).toISOString();
const L = (id, d, h, x = {}) => ({ id, title: id, group: 'g', owner: 't', status: 'planned', date_plan: at(d, h), ...x });
const NOW = new Date(2026, 11, 16, 12, 30);

describe('уроки класса относительно сейчас', () => {
  it('идущий урок — ещё «следующий», отменённые не выбираются, свежие прошедшие сверху', () => {
    const s = splitLessons([
      L('next-off', 17, 12, { status: 'cancelled' }), L('later', 18, 12), L('live', 16, 12, { time_slot: '2' }),
      L('old', 9, 12, { status: 'done' }), L('off', 15, 12, { status: 'cancelled' }), L('last', 14, 12),
    ], NOW);
    expect(s.next.id).toBe('live');
    expect(s.last.id).toBe('last');
    expect(s.upcoming.map((l) => l.id)).toEqual(['live', 'next-off', 'later']);
    expect(s.past.map((l) => l.id)).toEqual(['off', 'last', 'old']);
  });

  it('урок, закрытый до звонка, — прошедший; пустой список не падает', () => {
    const s = splitLessons([L('a', 16, 12, { time_slot: '2', status: 'done' })], NOW);
    expect([s.next, s.last.id]).toEqual([null, 'a']);
    expect(splitLessons(undefined, NOW)).toMatchObject({ next: null, last: null });
  });

  it('ДЗ к уроку: заданное на прошлом «к следующему» и своё', () => {
    const next = { type: 'text', text: '§ 5', role: 'homework', due: 'next' };
    const own = { type: 'text', text: 'повторить', role: 'homework' };
    const a = L('a', 14, 12, { materials: [next, { type: 'work', title: 'К/р' }] });
    const b = L('b', 18, 12, { materials: [own] });
    expect(homeworkTo(b, [a, b])).toEqual([next, own]);
    expect(homeworkFrom(a)).toEqual([next]);
    expect(homeworkTo(null, [a])).toEqual([]);
  });

  it('поиск — по теме и материалам, без учёта регистра', () => {
    const list = [L('Логарифмы', 1, 12), L('Тест', 2, 12, { materials: [{ title: 'логарифмы, вариант 2' }] }), L('Дроби', 3, 12)];
    expect(searchLessons(list, ' ЛОГ ').map((l) => l.id)).toEqual(['Логарифмы', 'Тест']);
    expect(searchLessons(list, '')).toBe(list);
  });
});

describe('посещаемость и внимание', () => {
  it('отменённый урок не считается, опоздавший — был', () => {
    const s = attendanceStats([L('a', 1, 12), L('b', 2, 12), L('off', 3, 12, { status: 'cancelled' })], [
      { lesson: 'a', student: 'x', status: 'late' }, { lesson: 'b', student: 'x', status: 'absent' },
      { lesson: 'b', student: 'y', status: 'excused' }, { lesson: 'off', student: 'x', status: 'absent' },
      { lesson: 'чужой', student: 'x', status: 'absent' },
    ]);
    expect(s.byStudent.get('x')).toEqual({ marked: 2, present: 1, late: 1, absent: 1, excused: 0 });
    expect(s.byLesson.get('b')).toEqual({ marked: 2, missing: ['x', 'y'] });
    expect(s.byLesson.has('off')).toBe(false);
  });

  it('в журнале ждут «w» и дозачёт; «н», оценка и скрытая колонка — нет', () => {
    const w = journalWaits([{ id: 'c' }, { id: 'h', hidden: true }], [
      { col: 'c', student: 'x', value: 'w' }, { col: 'c', student: 'y', value: '.4-' },
      { col: 'c', student: 'z', value: 'н' }, { col: 'c', student: 'q', value: '5' }, { col: 'h', student: 'x', value: 'w' },
    ]);
    expect([...w]).toEqual([['x', 1], ['y', 1]]);
  });

  it('причины с числами; редкие пропуски, уважительные и одна слабая работа — не повод', () => {
    const students = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id, name: id }));
    const rows = studentsToWatch(students, {
      attendance: new Map([
        ['a', { marked: 10, absent: 4 }], ['b', { marked: 40, absent: 4 }],
        ['c', { marked: 10, absent: 0, excused: 6 }], ['d', { marked: 2, absent: 2 }],
      ]),
      performance: new Map([['a', { finished: 3, avgPercent: 40 }], ['d', { finished: 1, avgPercent: 0 }], ['e', { finished: 2, avgPercent: 49 }]]),
      waits: new Map(),
    });
    expect(rows.map((r) => [r.student.id, r.reasons.map((x) => x.text)])).toEqual([
      ['a', ['пропуски: 4 из 10', 'средний 40%']],
      ['e', ['средний 49%']],
    ]);
  });
});

describe('заготовка нового урока', () => {
  // 2 и 9 декабря 2026 — среды, 4-е — пятница.
  const list = [
    L('Старая', 2, 12, { time_slot: '2' }), L('Пятница', 4, 16, { time_slot: '4' }), L('Ещё пятница', 5, 16, { time_slot: '4' }),
    L('Прошлая', 9, 12, { time_slot: '2' }), L('Отменена', 10, 12, { time_slot: '1', status: 'cancelled' }), L('Будущая', 20, 12, { time_slot: '3' }),
  ];

  it('тема — последнего урока не позже выбранного дня', () => {
    expect(previousTitle(list, '2026-12-16')).toBe('Прошлая');
    expect(previousTitle(list, '2026-12-03')).toBe('Старая');
    expect(previousTitle(list, '2026-11-01')).toBe('');
  });

  it('пара — обычная для дня недели, иначе самая частая; нет истории — пусто', () => {
    expect(usualSlot(list, '2026-12-16')).toBe('2');
    expect(usualSlot(list, '2026-12-11')).toBe('4');
    expect(usualSlot(list.slice(0, 1), '2026-12-14')).toBe('2');
    expect(usualSlot([], '2026-12-14')).toBe('');
  });
});
