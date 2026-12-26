import { describe, expect, it } from 'vitest';
import {
  collapseQueue, dayPhase, deskQueue, dueTodos, freshSubmissions, gapText, hardestTask, journalGaps, plural, unclosedLessons,
} from '../utils/todayDesk';

const at = (h, m = 0, day = 14) => new Date(2026, 11, day, h, m);
const lesson = (id, h, m, extra = {}) => ({
  id, title: id, owner: 'me', status: 'planned', date_plan: at(h, m, extra.day).toISOString(), ...extra,
});
// 1-я пара 10:15–11:45, 2-я 12:00–13:45, 3-я 14:05–15:40
const day = [lesson('l1', 10, 15), lesson('l2', 12, 0), lesson('l3', 14, 5), lesson('next', 10, 15, { day: 16 })];
const phase = (lessons, now) => { const p = dayPhase(lessons, now, 'me'); return [p.phase, p.lesson?.id]; };

describe('главная карточка дня', () => {
  it('меняется по ходу дня', () => {
    expect(phase(day, at(8))).toEqual(['next', 'l1']);
    expect(phase(day, at(10, 30))).toEqual(['live', 'l1']);
    expect(phase(day, at(11, 47))).toEqual(['close', 'l1']);
    // За десять минут до урока важнее уже он.
    expect(phase(day, at(11, 52))).toEqual(['next', 'l2']);
    expect(phase(day, at(16))).toEqual(['close', 'l3']);
  });
  it('закрытый последний урок уступает место следующему учебному дню', () => {
    const done = day.map((l) => (l.id === 'next' ? l : { ...l, status: 'done' }));
    expect(phase(done, at(16))).toEqual(['upcoming', 'next']);
    expect(phase(done.slice(0, 3), at(16))).toEqual(['free', undefined]);
  });
  it('отменённый урок и чужой прошедший не предлагает', () => {
    expect(phase([lesson('x', 10, 15, { status: 'cancelled' })], at(10, 30))).toEqual(['free', undefined]);
    expect(phase([lesson('x', 10, 15, { owner: 'other' })], at(12))).toEqual(['free', undefined]);
  });
});

describe('за мной', () => {
  it('незакрытые уроки: только мои, прошедшие, свежие сверху', () => {
    const list = [...day, lesson('old', 10, 15, { day: 3 }), lesson('foreign', 10, 15, { day: 4, owner: 'other' }),
      lesson('off', 10, 15, { day: 5, status: 'cancelled' })];
    expect(unclosedLessons(list, at(13), 'me').map((l) => l.id)).toEqual(['l1', 'old']);
  });

  const columns = [
    { id: 'c1', group: 'g', date: '2026-12-14 12:00:00.000Z', title: 'Часть 1' },
    { id: 'c2', group: 'g', date: '2026-12-14 12:00:00.000Z', title: 'Часть 2' },
    { id: 'c3', group: 'g', date: '2026-12-08 12:00:00.000Z', lesson: 'L', title: 'С/р' },
    { id: 'c4', group: 'g', date: '2026-12-30 12:00:00.000Z', title: 'Будущая' },
    { id: 'c5', group: 'g', date: '2026-12-10 12:00:00.000Z', title: 'Скрытая', hidden: true },
    { id: 'c6', group: 'unknown', date: '2026-12-10 12:00:00.000Z', title: 'Без состава' },
  ];
  const rosters = new Map([['g', [{ id: 'a' }, { id: 'b' }]]]);
  it('пробелы журнала: один день класса — одна строка', () => {
    const gaps = journalGaps({
      columns, rosters, today: '2026-12-26',
      marks: [{ col: 'c1', student: 'a', value: '5' }, { col: 'c2', student: 'a', value: '—' }, { col: 'c2', student: 'b', value: '' }, { col: 'c3', student: 'a', value: '4' }],
      attendance: [{ lesson: 'L', student: 'b', status: 'absent' }],
    });
    expect(gaps).toHaveLength(1);
    expect(gaps[0]).toMatchObject({ group: 'g', day: '2026-12-14', block: null, students: [{ id: 'b' }], everyone: false });
    expect(gaps[0].columns.map((c) => c.id)).toEqual(['c1', 'c2']);
  });
  it('опоздавший без отметки — пробел, отсутствовавший — нет', () => {
    const gap = (status) => journalGaps({ columns: [columns[2]], rosters, today: '2026-12-26', marks: [{ col: 'c3', student: 'a', value: '4' }], attendance: [{ lesson: 'L', student: 'b', status }] });
    expect(gap('late')).toHaveLength(1);
    expect(gap('excused')).toHaveLength(0);
  });

  // Живой случай 26.12.2026: у пятерых пустые части при выставленном итоге.
  const block = { id: 'B', kind: 'exam', title: 'Зимний экзамен по геометрии' };
  const part = (id, title, extra = {}) => ({
    id, title, group: 'g', block: 'B', role: 'work', date: '2026-12-25 12:00:00.000Z', expand: { block }, ...extra,
  });
  const exam = [part('p1', 'Углы'), part('p2', 'Сечение'), part('tot', 'Итог', { role: 'total' })];
  const examGaps = (marks, cols = exam) => journalGaps({ columns: cols, marks, rosters, today: '2026-12-26' });
  it('«Итог» закрывает части экзамена, даже «н» и в скрытой колонке', () => {
    const marks = [{ col: 'tot', student: 'a', value: '4' }, { col: 'tot', student: 'b', value: 'н' }];
    expect(examGaps(marks)).toEqual([]);
    expect(examGaps(marks, exam.map((c) => (c.id === 'tot' ? { ...c, hidden: true } : c)))).toEqual([]);
    // Итога у «b» нет — его пустые части и сам итог остаются долгом.
    const [gap] = examGaps(marks.slice(0, 1));
    expect(gap.columns.map((c) => c.id)).toEqual(['p1', 'p2', 'tot']);
    expect(gap.students).toEqual([{ id: 'b' }]);
    // Части стоят, а итога нет — просим итог.
    const filled = ['p1', 'p2'].flatMap((col) => ['a', 'b'].map((student) => ({ col, student, value: '5' })));
    expect(examGaps(filled)[0].columns.map((c) => c.id)).toEqual(['tot']);
  });
  it('экзамен и обычная колонка того же дня — разные строки; тема своей строки не даёт', () => {
    const topic = { block: 'T', expand: { block: { id: 'T', kind: 'topic', title: 'Углы' } } };
    const rows = examGaps([], [...exam, part('x', 'Опрос', { block: '', expand: {} }), part('y', 'С/р', topic)]);
    expect(rows.map((r) => [r.block?.id, r.columns.length])).toEqual([['B', 3], [undefined, 2]]);
    expect(new Set(deskQueue({ gaps: rows }).map((x) => x.key)).size).toBe(2);
  });
  it('строка называет работу и учеников, а не число колонок', () => {
    const people = ['Алексеева Мария', 'Борисов Илья', 'Васильев Пётр'].map((name) => ({ id: name, name }));
    const text = (over) => Object.values(gapText({ block, columns: exam, students: people, everyone: false, ...over }));
    expect(text()).toEqual(['Зимний экзамен по геометрии', 'нет отметок: Алексеева Мария и ещё 2']);
    expect(text({ columns: [exam[0]], students: people.slice(0, 1) }))
      .toEqual(['Зимний экзамен по геометрии', '«Углы» — нет отметки: Алексеева Мария']);
    expect(text({ block: { id: 'Z', kind: 'credit', title: 'Параллелограмм' }, everyone: true }))
      .toEqual(['Зачёт «Параллелограмм»', 'нет отметок у всего класса']);
    expect(text({ block: null, columns: [{ title: 'Устный счёт' }, { title: 'Опрос' }], students: people.slice(0, 2) }))
      .toEqual(['Устный счёт, Опрос', 'нет отметок: Алексеева Мария, Борисов Илья']);
  });

  it('дела: просроченные и сегодняшние, без срока и сделанные — нет', () => {
    const todo = (id, due_date, done = false) => ({ id, due_date, done });
    const list = [todo('today', at(0).toISOString()), todo('late', at(0, 0, 10).toISOString()), todo('free', ''),
      todo('tomorrow', at(0, 0, 15).toISOString()), todo('done', at(0).toISOString(), true)];
    expect(dueTodos(list, at(9)).map((t) => t.id)).toEqual(['late', 'today']);
  });

  it('свёрнутая очередь: много уроков не прячут журнал', () => {
    const q = deskQueue({ lessons: Array.from({ length: 11 }, (_, i) => ({ id: i })), gaps: [{ group: 'g', day: 'd' }] });
    expect(collapseQueue(q).map((x) => x.kind)).toEqual(['lesson', 'lesson', 'lesson', 'journal']);
  });

  it('порядок очереди и пустая очередь', () => {
    expect(deskQueue({})).toEqual([]);
    const q = deskQueue({ gaps: [{ group: 'g', day: 'd' }], attention: [{ id: 's' }], stories: 2, todos: [{ id: 't' }], lessons: [{ id: 'l' }] });
    expect(q.map((x) => x.kind)).toEqual(['lesson', 'todo', 'stories', 'session', 'journal']);
  });
});

describe('новое у учеников', () => {
  const g = { id: 'g', name: '11 А' };
  const attempt = (id, student, session, score, extra = {}) => ({
    id, student, session, score, total: 10, submitted_at: '2026-12-18 10:00:00.000Z',
    expand: { session: { id: session, work: 'w', expand: { work: { title: 'Логарифмы' } } }, student: { id: student, expand: { teaching_group: g } } },
    ...extra,
  });
  it('личные выдачи одной работы — одна строка, ученик — по лучшей попытке', () => {
    const [row, ...rest] = freshSubmissions([
      attempt('1', 'a', 's1', 4), attempt('2', 'a', 's1', 8, { submitted_at: '2026-12-19 10:00:00.000Z' }), attempt('3', 'b', 's2', 6),
    ]);
    expect(rest).toEqual([]);
    expect(row).toMatchObject({ title: 'Логарифмы', students: 2, avg: 70, sessionIds: ['s1', 's2'], groups: [g] });
    expect(row.last).toBe('2026-12-19 10:00:00.000Z');
  });
  it('без максимума баллов среднего нет', () => {
    expect(freshSubmissions([attempt('1', 'a', 's1', 4, { total: 0 })])[0].avg).toBeNull();
  });
  it('трудное задание: из ответов работы и из тренировки, случайное — молчим', () => {
    const [row] = freshSubmissions(['a', 'b', 'c'].map((s, i) => attempt(String(i), s, `s${i}`, 5)));
    const ans = (task, oks) => oks.map((is_correct, i) => ({ attempt: String(i), task, is_correct, expand: { task: { code: task } } }));
    expect(hardestTask(row, [...ans('П12-1', [true, true, false]), ...ans('П12-2', [false, false, true])]))
      .toEqual({ label: 'П12-2', correct: 1, total: 3 });
    expect(hardestTask(row, ans('П12-2', [false, false]))).toBeNull();
    expect(hardestTask(row, [])).toBeNull();
    const drill = { attempts: [1, 2, 3].map((v) => ({ id: `d${v}`, drill_answers: [{ key: `v${v}-q1`, correct: true }, { key: `v${v}-q7`, correct: false }] })) };
    expect(hardestTask(drill)).toEqual({ label: '№7', correct: 0, total: 3 });
  });
  it('склонение', () => {
    expect([1, 2, 5, 11, 21, 112].map((n) => plural(n, 'урок', 'урока', 'уроков'))).toEqual(['урок', 'урока', 'уроков', 'уроков', 'урок', 'уроков']);
  });
});
