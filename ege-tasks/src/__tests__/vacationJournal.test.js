import { describe, it, expect } from 'vitest';
import { buildGrid, collectOnline, indexMarks, isCollapsed, withCollapsed, resolveCell } from '../utils/classJournal';
import { journalBlocks, journalColumns, journalOnline, journalStudentReport, studentReport } from '../utils/journalStudent';
import { vacationBlocks, vacationSummary } from '../utils/vacationJournal';
import { vacationSheets } from '../utils/journalExport';

// Блок «Каникулы» в журнале класса (v3.9.663).

const at = (d, h = 12) => new Date(2027, 0, d, h);
const campaign = {
  id: 'vc1', title: 'Зима', status: 'issued', deadline: at(20, 0).toISOString().replace('T', ' '),
  template_config: {
    stages: [
      { n: 1, title: 'Общая часть', startDate: '2027-01-03', endDate: '2027-01-06' },
      { n: 2, title: 'Личная работа', startDate: '2027-01-07', endDate: '2027-01-12' },
    ],
    blocks: [{ id: 'b1', session_id: 'cls', work_id: 'w9', title: 'Планиметрия', week: 1 }],
  },
};
const sess = (id, work) => ({ id, work, created: '2026-12-29 09:00:00.000Z', deadline: '', expand: { work: { id: work, title: work } } });
const attempt = (student, session, work, score, total, day, extra = {}) => ({
  id: `${student}-${session}-${day}`, student, session, status: 'submitted', score, total,
  submitted_at: at(day).toISOString().replace('T', ' '), expand: { session: sess(session, work) }, ...extra,
});
const students = [{ id: 's1', name: 'Иванов Пётр' }, { id: 's2', name: 'Котова Анна' }, { id: 's3', name: 'Ёлкин Илья' }];
const base = {
  campaigns: [campaign],
  programs: [{ id: 'p1', student: 's1', campaign: 'vc1' }, { id: 'p2', student: 's2', campaign: 'vc1' }],
  items: [
    { id: 'i1', program: 'p1', session: 'ps1', title: 'Степени — Иванов Пётр', params: { week: 2 } },
    { id: 'i2', program: 'p1', session: 'ps2', title: 'Логарифмы', params: { week: 2 } },
    { id: 'i3', program: 'p2', session: 'ps3', title: 'Степени', params: { week: 2 } },
  ],
  sizes: new Map([['cls', 8], ['ps1', 10], ['ps2', 2], ['ps3', 12]]),
};
const journal = ({ attempts = [], vacation = base, marks = [], columns = [], blocks = [], now = at(5), ...options } = {}) => {
  const shown = journalBlocks({ blocks, vacation, attempts });
  const online = journalOnline({ attempts, vacation, students, blocks: shown, columns, now });
  const cols = journalColumns({ columns, blocks: shown }, online);
  const grid = buildGrid(students, cols, indexMarks(marks), online.cells, {
    now, blocks: shown, blockColumns: cols.filter((c) => c.blockId), ...options,
  });
  const cell = (student, title) => grid.rows.find((r) => r.student.id === student).cells[cols.findIndex((c) => c.title === title)];
  return { blocks: shown, online, cols, grid, cell, row: (id) => grid.rows.find((r) => r.student.id === id) };
};

describe('состав блока', () => {
  it('общая работа, личные по этапам и итог — без записи в базе и без отдельной колонки', () => {
    const { blocks, cols } = journal({ attempts: [attempt('s1', 'cls', 'w9', 5, 8, 4), attempt('s2', 'cls', 'w9', 5, 8, 4), attempt('s1', 'x', 'w0', 1, 2, 4)] });
    expect(blocks).toMatchObject([{ id: 'v:vc1', kind: 'vacation', virtual: true, title: 'Зима', date_from: '2027-01-03', date_to: '2027-01-12' }]);
    expect(cols.map((c) => c.title)).toEqual(['w0', 'Планиметрия', 'Личная работа', 'Итог']);
    expect(cols.slice(1).map((c) => [c.role, c.blockKind, !!c.readOnly])).toEqual([['work', 'vacation', true], ['work', 'vacation', true], ['total', 'vacation', false]]);
    expect(cols[3]).toMatchObject({ online: false, scale: 'grade', day: '2027-01-20', key: 'v:vc1' });
  });

  it('черновика и пустого задания в журнале нет, решённое из архива — есть', () => {
    const one = (patch, attempts = []) => vacationBlocks([], { vacation: { ...base, campaigns: [{ ...campaign, ...patch }] }, attempts });
    expect(one({ status: 'draft' })).toEqual([]);
    expect(one({ status: 'archived' })).toEqual([]);
    expect(one({ status: 'archived' }, [attempt('s1', 'cls', 'w9', 5, 8, 4)])).toHaveLength(1);
    expect(vacationBlocks([], { vacation: { campaigns: [{ id: 'e', status: 'issued', template_config: {} }] } })).toEqual([]);
  });

  it('запись блока: название и даты из задания, «Итог» из базы держит тот же ключ', () => {
    const blocks = [{ id: 'B', kind: 'vacation', campaign: 'vc1', title: 'Старое', date_from: '2026-12-01' }];
    const columns = [
      { id: 't', title: 'Итог', date: '2027-01-20', source: 'manual', scale: 'pass', block: 'B', role: 'total' },
      { id: 'n', title: 'Тетрадь', date: '2027-01-13', source: 'manual', scale: 'pass', block: 'B', role: 'work' },
    ];
    const j = journal({ blocks, columns });
    expect(j.blocks).toMatchObject([{ id: 'B', title: 'Зима', date_from: '2027-01-03', virtual: false }]);
    expect(j.cols.map((c) => c.title)).toEqual(['Планиметрия', 'Личная работа', 'Тетрадь', 'Итог']);
    expect(j.cols[3]).toMatchObject({ id: 't', key: 'v:vc1', scale: 'pass' });
    // Задание удалили: PocketBase очистил ссылку, отметки остались.
    const orphan = journal({ blocks: [{ ...blocks[0], campaign: '' }], columns, vacation: null });
    expect(orphan.cols.map((c) => [c.title, c.blockId])).toEqual([['Тетрадь', 'B'], ['Итог', 'B']]);
  });

  it('работа, которую учитель завёл колонкой сам, остаётся со своими результатами', () => {
    const columns = [{ id: 'c', title: 'Общая', date: '2027-01-03', source: 'work', work: 'w9' }];
    const { cell } = journal({ columns, attempts: [attempt('s1', 'cls', 'w9', 6, 8, 4)] });
    expect(cell('s1', 'Общая').text).toBe('75%');
  });

  it('задание без этапов раскладывается по неделям', () => {
    const old = { ...campaign, template_config: { startDate: '2026-06-01', endDate: '2026-06-30' } };
    const { cols } = journal({ vacation: { ...base, campaigns: [old], items: [{ ...base.items[0], params: { week: 1 } }, { ...base.items[1], params: { week: 3 } }, { ...base.items[2], params: {} }] } });
    expect(cols.map((c) => [c.title, c.day])).toEqual([
      ['Личные работы', '2026-06-01'], ['Личные: неделя 1', '2026-06-01'], ['Личные: неделя 3', '2026-06-15'], ['Итог', '2027-01-20'],
    ]);
  });

  it('без заданий ничего не трогает', () => {
    const attempts = [attempt('s1', 'cls', 'w9', 5, 8, 4)];
    expect(journalOnline({ attempts, students }).columns).toEqual(collectOnline(attempts).columns);
  });
});

describe('клетки частей', () => {
  it('процент — от всех задач части: 1 из 8 — это 13%, а не «сдано»', () => {
    const { cell } = journal({ attempts: [attempt('s1', 'cls', 'w9', 1, 8, 4)] });
    expect(cell('s1', 'Планиметрия')).toMatchObject({ text: '13%', grade: 2, late: false });
    expect(cell('s2', 'Планиметрия')).toMatchObject({ text: '', kind: 'empty' });
  });

  it('часть работ этапа — «1/2», начатая — «пишет», после конца этапа — красным, но не долг', () => {
    const attempts = [attempt('s1', 'ps1', 'pw1', 9, 10, 8), attempt('s2', 'ps3', 'pw3', 0, 12, 8, { status: 'started' })];
    const during = journal({ attempts, now: at(9) });
    expect(during.cell('s1', 'Личная работа')).toMatchObject({ text: '1/2', textTone: 'blue', grade: null });
    expect(during.cell('s2', 'Личная работа')).toMatchObject({ text: 'пишет', textTone: 'blue' });
    expect(during.cell('s1', 'Планиметрия')).toMatchObject({ text: '0/1', textTone: 'rose' });
    expect(during.cell('s1', 'Планиметрия').tip).toMatch(/Этап кончился 06\.01, досдать можно до 20\.01/);
    expect(during.row('s1').summary.debts).toBe(0);
    expect(during.cell('s1', 'Личная работа').tip).toMatch(/^Сдано 1 из 2/);
    expect(during.cell('s1', 'Личная работа').tip).not.toMatch(/Иванов/);
  });

  it('после срока этапа — с часами; сдал вовремя и улучшил позже — не опоздал', () => {
    const { cell } = journal({ now: at(15), attempts: [
      attempt('s1', 'cls', 'w9', 4, 8, 6), attempt('s1', 'cls', 'w9', 8, 8, 10), attempt('s2', 'cls', 'w9', 8, 8, 7),
    ] });
    expect(cell('s1', 'Планиметрия')).toMatchObject({ text: '100%', late: false });
    expect(cell('s2', 'Планиметрия')).toMatchObject({ text: '100%', late: true });
  });

  it('ученик без программы задания не видит — ни пустых клеток, ни долга', () => {
    const { cell, row } = journal({ now: at(25) });
    expect(cell('s3', 'Планиметрия')).toMatchObject({ text: '—', textTone: 'muted' });
    expect(cell('s3', 'Итог').text).toBe('');
    expect(row('s3').summary.debts).toBe(0);
  });
});

describe('долг', () => {
  it('один на всё задание и только после общего срока; итог его закрывает', () => {
    const attempts = [attempt('s1', 'cls', 'w9', 8, 8, 4)];
    expect(journal({ attempts, now: at(20, 23) }).row('s1').summary.debts).toBe(0);
    const over = journal({ attempts, now: at(21) });
    expect(over.row('s1').summary).toMatchObject({ debts: 1, overdue: 1 });
    expect(over.row('s2').summary.debts).toBe(1);
    const blocks = [{ id: 'B', kind: 'vacation', campaign: 'vc1' }];
    const columns = [{ id: 't', title: 'Итог', date: '2027-01-20', source: 'manual', scale: 'grade', block: 'B', role: 'total' }];
    const closed = journal({ attempts, now: at(21), blocks, columns, marks: [{ col: 't', student: 's1', value: '3' }] });
    expect(closed.row('s1').summary).toMatchObject({ debts: 0, avg: 3, count: 1 });
  });

  it('карточка ученика называет задание целиком', () => {
    const j = journal({ now: at(21), attempts: [attempt('s1', 'cls', 'w9', 8, 8, 4)] });
    const report = studentReport(students[0], j.cols, {
      marksIndex: new Map(), onlineCells: j.online.cells, blocks: j.blocks, blockColumns: j.cols, now: at(21),
    });
    expect(report.debts).toMatchObject([{ title: 'Каникулы «Зима»', reason: 'сдано работ: 1 из 3, срок был 20.01' }]);
    // Страница ученика собирает то же из загруженного журнала.
    const page = journalStudentReport({ students, columns: [], marks: [], attendance: [], blocks: [], vacation: base, attempts: [attempt('s1', 'cls', 'w9', 8, 8, 4)] }, students[0]);
    expect(page.entries.map((e) => e.place)).toContain('Каникулы «Зима»');
  });
});

describe('подсказка итога', () => {
  const all = [attempt('s1', 'cls', 'w9', 8, 8, 4), attempt('s1', 'ps1', 'pw1', 5, 10, 8), attempt('s1', 'ps2', 'pw2', 1, 2, 8)];
  it('пока идёт — сдано из скольких, сдал всё — оценка по всем задачам', () => {
    expect(journal({ attempts: all.slice(0, 2), now: at(9) }).cell('s1', 'Итог')).toMatchObject({ kind: 'hint', text: '2/3' });
    const done = journal({ attempts: all, now: at(9) });
    expect(done.cell('s1', 'Итог')).toMatchObject({ kind: 'hint', text: '≈4' }); // 14 из 20
    expect(done.cell('s1', 'Итог').tip).toMatch(/Верно 14 из 20 заданных задач — 70%/);
    expect(done.row('s1').summary.avg).toBeNull();
  });

  it('срок прошёл — несданное нулём; пороги и зачёт — из настройки', () => {
    expect(journal({ attempts: all.slice(0, 1), now: at(21) }).cell('s1', 'Итог').text).toBe('≈2'); // 8 из 20
    const blocks = [{ id: 'B', kind: 'vacation', campaign: 'vc1', settings: { thresholds: { 5: 70, 4: 50, 3: 30 } } }];
    expect(journal({ attempts: all, blocks, now: at(9) }).cell('s1', 'Итог').text).toBe('≈5');
    const columns = [{ id: 't', title: 'Итог', date: '2027-01-20', scale: 'pass', block: 'B', role: 'total' }];
    expect(journal({ attempts: all, blocks, columns, now: at(9) }).cell('s1', 'Итог').text).toBe('зач?');
    expect(journal({ blocks: [{ ...blocks[0], settings: null }], columns, now: at(21) }).cell('s2', 'Итог').text).toBe('н/з?');
  });

  it('своя колонка входит в подсказку со своим весом', () => {
    const blocks = [{ id: 'B', kind: 'vacation', campaign: 'vc1' }];
    const columns = [{ id: 'n', title: 'Защита', date: '2027-01-13', scale: 'grade', block: 'B', role: 'work', weight: 1 }];
    const j = journal({ attempts: all, blocks, columns, marks: [{ col: 'n', student: 's1', value: '5' }], now: at(9) });
    expect(j.cell('s1', 'Итог').text).toBe('≈4,5');
  });

  it('число задач несданной работы неизвестно — средняя доля по работам', () => {
    expect(vacationSummary([{ done: true, score: 5, size: 10 }, { done: false, score: 0, size: 0 }])).toMatchObject({ pct: 25, total: null, done: 1 });
  });
});

it('каникулы свёрнуты, пока их не раскрыли; зачёт — наоборот', () => {
  const vacation = { id: 'v:vc1', kind: 'vacation', campaign: 'vc1' };
  const credit = { id: 'z', kind: 'credit' };
  const set = new Set();
  expect([isCollapsed(vacation, set), isCollapsed(credit, set)]).toEqual([true, false]);
  const open = withCollapsed(set, [vacation, credit], false);
  // У записанного блока id другой, выбор остаётся.
  expect(isCollapsed({ ...vacation, id: 'B' }, open)).toBe(false);
  expect(isCollapsed(vacation, withCollapsed(open, [vacation], true))).toBe(true);
});

it('скрытый блок не даёт ни колонок, ни долгов', () => {
  const blocks = [{ id: 'B', kind: 'vacation', campaign: 'vc1', settings: { hidden: true } }];
  const j = journal({ blocks, now: at(25) });
  expect(j.cols.every((c) => c.hidden)).toBe(true);
  expect(j.row('s1').summary.debts).toBe(0);
});

it('Excel: части, сколько сдано и верно, итог без подсказки; второй лист — по работам', () => {
  const j = journal({ now: at(21), attempts: [attempt('s1', 'cls', 'w9', 6, 8, 4), attempt('s1', 'ps1', 'pw1', 10, 10, 14)] });
  const [main, works] = vacationSheets(j.grid, j.cols, { block: j.blocks[0], groupName: '10 Б', blocks: j.blocks });
  const values = (row) => row.map((c) => c.v);
  expect(values(main.rows[3]).slice(-7).map((t) => String(t).split('\n')[0])).toEqual(
    ['Личная работа (07.01)', 'Сдано работ', 'Задано работ', 'Верно задач', 'Задано задач', 'Верно, %', 'Итог (20.01)'],
  );
  expect(values(main.rows[4])).toEqual([1, 'Иванов Пётр', '75%', '1/2', 2, 3, 16, 20, 80, '']);
  const mine = works.rows.filter((r) => r[0]?.v === 'Иванов Пётр').map(values);
  expect(mine.map((r) => r.slice(2, 7))).toEqual([
    ['Планиметрия', 'сдана', 6, 8, 75], ['Степени', 'сдана после срока', 10, 10, 100], ['Логарифмы', 'не сдана', '', 2, ''],
  ]);
  expect(resolveCell(j.cols[0], null, undefined).text).toBe('');
});
