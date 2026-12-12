import { describe, it, expect } from 'vitest';
import { collectOnline, mergeColumns, resolveCell } from '../utils/classJournal';
import { collectVacationJournal, vacationJournalStatus } from '../utils/vacationJournal';

// Каникулы в журнале класса (v3.9.551).

const campaign = { id: 'vc1', title: 'Зима', deadline: '2027-01-11', template_config: { startDate: '2026-12-29', endDate: '2027-01-11' } };

describe('vacationJournalStatus', () => {
  const row = (extra) => ({ works: 4, done: 0, expected: 2, inProgress: 0, quality: null, campaign, ...extra });

  it('всё сдано — «4/4», без программы — пусто', () => {
    expect(vacationJournalStatus(row({ done: 4, quality: 0.8 }), new Date(2027, 0, 5))).toMatchObject({ kind: 'passed', label: '4/4', pct: 100 });
    expect(vacationJournalStatus(null).kind).toBe('none');
    expect(vacationJournalStatus(row({ works: 0 })).kind).toBe('none');
  });

  it('идёт: отстаёт — красным, по графику — синим, не начинал — пусто', () => {
    expect(vacationJournalStatus(row({ done: 1 }), new Date(2027, 0, 5))).toMatchObject({ kind: 'in_progress', label: '1/4', textTone: 'rose' });
    expect(vacationJournalStatus(row({ done: 2 }), new Date(2027, 0, 5))).toMatchObject({ kind: 'in_progress', textTone: 'blue' });
    expect(vacationJournalStatus(row(), new Date(2027, 0, 5))).toMatchObject({ kind: 'none', label: '' });
  });

  it('срок прошёл, сдано не всё — долг', () => {
    expect(vacationJournalStatus(row({ done: 1 }), new Date(2027, 0, 20))).toMatchObject({ kind: 'overdue', label: '1/4' });
  });
});

describe('collectVacationJournal', () => {
  const sess = (id, work) => ({ id, work, created: '2026-12-29 09:00:00.000Z', deadline: '', expand: { work: { id: work, title: work } } });
  const attempts = [
    { id: 'a1', student: 's1', session: 'ps1', status: 'submitted', score: 4, total: 5, expand: { session: sess('ps1', 'pw1') } },
    { id: 'a2', student: 's1', session: 'cls', status: 'submitted', score: 5, total: 5, expand: { session: sess('cls', 'w9') } },
    { id: 'a3', student: 's2', session: 'cls', status: 'submitted', score: 5, total: 5, expand: { session: sess('cls', 'w9') } },
  ];
  const vacation = {
    campaigns: [campaign, { id: 'empty', title: 'Пусто', template_config: {} }],
    programs: [{ id: 'p1', student: 's1', campaign: 'vc1', config: { startDate: '2026-12-29', endDate: '2027-01-11' } }],
    items: [{ id: 'i1', program: 'p1', session: 'ps1', params: { week: 1 } }, { id: 'i2', program: 'p1', session: 'ps2', params: { week: 2 } }],
  };
  const students = [{ id: 's1', name: 'А' }, { id: 's2', name: 'Б' }];

  it('личные выдачи — в колонку кампании, выдача классу остаётся, пустая кампания — без колонки', () => {
    const out = collectVacationJournal(collectOnline(attempts), { ...vacation, attempts, students, now: new Date(2027, 0, 5) });
    expect([...out.columns.keys()].sort()).toEqual(['v:vc1', 'w:w9']);
    const cols = mergeColumns([], out.columns);
    const col = cols.find((c) => c.key === 'v:vc1');
    expect(col).toMatchObject({ readOnly: true, no_avg: true, online: true, title: 'Каникулы: Зима', day: '2026-12-29' });
    const cell = resolveCell(col, null, out.cells.get('s1|v:vc1'), { now: new Date(2027, 0, 5) });
    expect(cell.text).toBe('1/2');
    expect(cell.tip).toMatch(/сдано 1 из 2/);
  });

  it('без кампаний ничего не трогает', () => {
    const online = collectOnline(attempts);
    expect(collectVacationJournal(online, { campaigns: [] })).toBe(online);
  });
});
