import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { App as AntApp } from 'antd';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';

// Карточка ученика по журналу (v3.9.647): расчёт, вкладка на странице ученика.

const api = vi.hoisted(() => Object.fromEntries([
  'getTeachingGroups', 'getStudentJournalGroupIds', 'getStudentsByGroup', 'getCourseMembers', 'getJournalColumns',
  'getJournalMarks', 'getJournalLessons', 'getJournalBlocks', 'getDailyTestJournal', 'getGroupVacationJournal',
  'getJournalStudentsByIds', 'getJournalAttempts', 'getJournalWorkDeadlines', 'getSessionsByIds', 'getJournalAttendance',
].map((name) => [name, vi.fn()])));
vi.mock('../shared/services/pocketbase', () => ({ api }));

const { default: StudentJournalTab } = await import('../components/workspace/journal/StudentJournalTab');
const { buildGrid, indexAttendance, indexMarks, lastReachedColumn, listDebts, mergeColumns, nextSort, orderRows, rowOrder } = await import('../utils/classJournal');
const { journalStudentReport, studentJournalGroups, studentReport } = await import('../utils/journalStudent');

const student = { id: 's1', name: 'Алексеева Мария' };
const blocks = [{ id: 'z', kind: 'credit', title: 'Логарифмы', date_from: '2026-10-10' }];
const rec = (id, title, date, extra = {}) => ({ id, title, date, source: 'manual', scale: 'grade', created: id, ...extra });
const stored = [
  rec('c1', 'Устный счёт', '2026-09-09', { scale: 'points', max_score: 20, note: '' }),
  rec('c2', 'Опрос', '2026-09-23'),
  rec('c3', 'Самостоятельная', '2026-10-02'),
  rec('p1', 'Билет', '2026-10-10', { block: 'z', role: 'work' }),
  rec('p2', 'Задача', '2026-10-10', { block: 'z', role: 'work' }),
  rec('t', 'Итог', '2026-10-10', { block: 'z', role: 'total' }),
];
const mark = (col, value, comment = '') => ({ id: `${col}-m`, col, student: 's1', value, comment });
const marks = [
  mark('c1', '18', 'Считает быстро'), mark('c2', 'н'), mark('c3', '.4'), mark('p1', 'н'), mark('p2', 'w'),
];
const columns = mergeColumns(stored, new Map(), { blocks });
const options = { onlineCells: new Map(), blocks, blockColumns: columns.filter((c) => c.blockId), allColumns: columns };
const report = (list = marks, extra = {}) => studentReport(student, columns, { marksIndex: indexMarks(list), ...options, ...extra });

describe('список долгов', () => {
  it('длина списка — то же число, что в строке журнала; зачёт — один долг', () => {
    const { rows } = buildGrid([student], columns, indexMarks(marks), new Map(), options);
    const r = report();
    expect(rows[0].summary.debts).toBe(3);
    expect(r.debts).toHaveLength(3);
    expect(r.debts.map((d) => [d.title, d.reason])).toEqual([
      ['Зачёт «Логарифмы»', 'не писал'],
      ['Самостоятельная', 'дозачёт, стоит .4'],
      ['Опрос', 'не писал'],
    ]);
  });

  it('итог закрывает зачёт; «н» из посещаемости названа уроком', () => {
    expect(report([...marks, mark('t', '4')]).debts.map((d) => d.title)).toEqual(['Самостоятельная', 'Опрос']);
    const lessonCol = { ...columns[0], lessonId: 'l1' };
    const grid = buildGrid([student], [lessonCol], indexMarks([]), new Map(), {
      attendance: indexAttendance([{ lesson: 'l1', student: 's1', status: 'excused' }]),
    });
    expect(listDebts([lessonCol], grid.rows[0].cells)).toMatchObject([{ kind: 'absences', cell: { fromAttendance: true } }]);
    const own = studentReport(student, [lessonCol], {
      marksIndex: indexMarks([]), onlineCells: new Map(),
      attendance: indexAttendance([{ lesson: 'l1', student: 's1', status: 'excused' }]),
    });
    expect(own.debts[0].reason).toBe('не был на уроке, уважительная причина');
  });
});

describe('отметки карточки', () => {
  it('новые сверху, с пояснением и комментарием; подсказки итога — не отметки', () => {
    const r = report([mark('c1', '18', 'Считает быстро'), mark('p1', '5'), mark('p2', '4')]);
    expect(r.entries.map((e) => [e.title, e.text, e.note, e.place])).toEqual([
      ['Задача', '4', '', 'Зачёт «Логарифмы»'],
      ['Билет', '5', '', 'Зачёт «Логарифмы»'],
      ['Устный счёт', '18', 'из 20, оценка 5', ''],
    ]);
    expect(r.comments).toBe(1);
    expect(r.entries[2].comment).toBe('Считает быстро');
  });

  it('в виде «Оценки» пояснения нет', () => {
    expect(report([mark('c1', '18')], { mode: 'grade' }).entries[0]).toMatchObject({ text: '5', note: '' });
  });
});

describe('порядок строк', () => {
  const row = (id, avg, debts, former = false) => ({ student: { id, former }, summary: { avg, debts } });
  const rows = [row('a', 4, 0), row('b', null, 2), row('c', 5, 1), row('d', 5, 9, true)];

  it('по среднему и долгам; без среднего — после всех, выбывшие — в конце', () => {
    expect(rowOrder(rows, { by: 'avg', dir: 'desc' })).toEqual(['c', 'a', 'b', 'd']);
    expect(rowOrder(rows, { by: 'avg', dir: 'asc' })).toEqual(['a', 'c', 'b', 'd']);
    expect(rowOrder(rows, { by: 'debts', dir: 'desc' })).toEqual(['b', 'c', 'a', 'd']);
    expect(rowOrder(rows, { by: 'name', dir: 'asc' })).toEqual(['a', 'b', 'c', 'd']);
  });

  it('новый ученик, которого в порядке ещё нет, не теряется', () => {
    expect(orderRows(rows, ['c', 'a']).map((r) => r.student.id)).toEqual(['c', 'a', 'b', 'd']);
  });

  it('заголовок: больше → меньше → по алфавиту', () => {
    const first = nextSort({ by: 'name', dir: 'asc' }, 'debts');
    expect(first).toEqual({ by: 'debts', dir: 'desc' });
    const second = nextSort(first, 'debts');
    expect(second).toEqual({ by: 'debts', dir: 'asc' });
    expect(nextSort(second, 'debts').by).toBe('name');
    expect(nextSort(second, 'avg')).toEqual({ by: 'avg', dir: 'desc' });
  });

  it('последняя прошедшая колонка: будущие правее, свёрнутая тема считается прошедшей', () => {
    const list = [{ day: '2026-09-01' }, { day: '2026-10-01' }, { day: '2027-01-11' }, { day: null }];
    expect(lastReachedColumn(list, '2026-12-30')).toBe(1);
    expect(lastReachedColumn(list, '2026-08-01')).toBe(-1);
    expect(lastReachedColumn([...list.slice(0, 2), { topicSummary: true }, list[2]], '2026-12-30')).toBe(2);
  });
});

describe('классы ученика', () => {
  it('только открытые учителю, новый год сверху', () => {
    const groups = [{ id: 'g1', name: '10 кл', year: '2025/2026', archived: true }, { id: 'g2', name: '11 кл', year: '2026/2027' }, { id: 'g3', name: 'Чужой', year: '2026/2027' }];
    expect(studentJournalGroups(groups, ['g1', 'g2', 'other']).map((x) => x.group.id)).toEqual(['g2', 'g1']);
  });
});

describe('вкладка «Журнал» на странице ученика', () => {
  beforeEach(() => {
    Object.values(api).forEach((fn) => fn.mockReset().mockResolvedValue([]));
    api.getTeachingGroups.mockResolvedValue([
      { id: 'g1', name: '10 кл', year: '2025/2026', archived: true }, { id: 'g2', name: '11 кл', year: '2026/2027' },
    ]);
    api.getStudentJournalGroupIds.mockResolvedValue(['g1', 'g2', 'чужой']);
    api.getStudentsByGroup.mockResolvedValue([student, { id: 's2', name: 'Борисов Илья' }]);
    api.getJournalColumns.mockImplementation(async (gid) => (gid === 'g2' ? stored : [rec('old', 'Прошлогодняя', '2025-10-01')]));
    api.getJournalMarks.mockImplementation(async (gid) => (gid === 'g2' ? marks : [mark('old', '3')]));
    api.getJournalBlocks.mockImplementation(async (gid) => (gid === 'g2' ? blocks : []));
    api.getDailyTestJournal.mockResolvedValue({ tests: [], assignments: [] });
    api.getGroupVacationJournal.mockResolvedValue(null);
    api.getJournalWorkDeadlines.mockResolvedValue(new Map());
  });
  const Where = () => { const { pathname, search } = useLocation(); return <i data-testid="where">{pathname + search}</i>; };
  const renderTab = () => render(
    <AntApp>
      <MemoryRouter initialEntries={['/app/students/s1']}>
        <Routes><Route path="*" element={<><StudentJournalTab student={student} /><Where /></>} /></Routes>
      </MemoryRouter>
    </AntApp>,
  );

  it('открывает текущий год, прошлый — по выбору; журнал читается по одному классу', async () => {
    renderTab();
    const debts = await screen.findByRole('region', { name: 'Долги' });
    expect(within(debts).getAllByRole('listitem')).toHaveLength(3);
    expect(screen.getByText('Считает быстро')).toBeInTheDocument();
    expect(screen.getByText('Ещё классов у других учителей: 1')).toBeInTheDocument();
    expect(api.getJournalMarks.mock.calls).toEqual([['g2']]);

    fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Класс и учебный год' }));
    fireEvent.click(await screen.findByText('2025/2026 · 10 кл'));
    expect(await screen.findByText('Прошлогодняя')).toBeInTheDocument();
    expect(screen.queryByText('Считает быстро')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Открыть журнал класса' }));
    expect(screen.getByTestId('where')).toHaveTextContent('/app/journal?group=g1');
  });

  it('сбой — это не «журнала нет»: и для классов, и для самого журнала', async () => {
    api.getStudentJournalGroupIds.mockRejectedValueOnce(new Error('сеть'));
    api.getJournalMarks.mockRejectedValueOnce(new Error('сеть'));
    renderTab();
    await screen.findByText('Классы ученика не загрузились');
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Повторить' })); });
    await screen.findByText('Журнал не загрузился');
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Повторить' })); });
    expect(await screen.findByText('Считает быстро')).toBeInTheDocument();
  });

  it('ученика в составе уже нет — долгов класса за ним не числим', () => {
    const session = { id: 'x', deadline: '2026-09-20 10:00:00.000Z', expand: {} };
    const data = {
      groupId: 'g2', students: [{ id: 's2' }, { id: 's3' }], marks: [], attendance: [], blocks: [],
      columns: [{ id: 'on', source: 'session', session: 'x', title: 'Тест', date: '2026-09-15', assigned: true }],
      attempts: ['s2', 's3'].map((s) => ({ id: s, student: s, session: 'x', status: 'started', expand: { session } })),
      deadlines: new Map([['s:x', session.deadline]]),
    };
    expect(journalStudentReport(data, student).debts).toEqual([]);
    expect(journalStudentReport({ ...data, students: [...data.students, student] }, student).debts).toHaveLength(1);
  });

  it('ни одного своего класса — сказано, что журнал у других', async () => {
    api.getStudentJournalGroupIds.mockResolvedValue(['чужой']);
    renderTab();
    expect(await screen.findByText('Журналы классов ученика ведут другие учителя')).toBeInTheDocument();
  });
});
