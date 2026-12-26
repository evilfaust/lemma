import { describe, expect, it } from 'vitest';
import { filterMenuItems, menuParents, WORKSPACE_MORE, WORKSPACE_MORE_KEYS } from '../utils/menuAccess';
import appSource from '../App.jsx?raw';
import {
  ALL_YEARS, averageOf, defaultRosterYear, hidesInactive, matchesStudentSearch,
  rosterGroupsForYear, rosterYears, visibleRoster,
} from '../utils/studentRoster';
import { groupWorks, performanceWindow, summarizeGroupPerformance } from '../utils/groupPerformance';

// Перестройка раздела «Ученики» (v3.9.582): меню, список по годам, успеваемость класса.

describe('меню по правам: пункт со своей секцией внутри чужой группы', () => {
  const menu = [
    {
      key: 'workspace-group', section: 'workspace', children: [
        { key: 'today' },
        { key: 'students', section: 'students' },
        { key: 'daily-tests', section: 'workspace', editOnly: true },
      ],
    },
    {
      key: 'gamification-group', section: 'gamification', children: [
        { key: 'marathon' },
        { key: 'achievements', section: 'students', editOnly: true },
      ],
    },
    { key: 'tasks', section: 'tasks' },
    { key: 'free' },
  ];
  const keys = (items) => items.map((i) => (i.children ? [i.key, keys(i.children)] : i.key));
  const only = (...sections) => (s) => sections.includes(s);

  it('у кого всё — видит всё, служебные свойства убраны', () => {
    const out = filterMenuItems(menu, { hasSection: () => true, canEdit: true });
    expect(keys(out)).toEqual([
      ['workspace-group', ['today', 'students', 'daily-tests']],
      ['gamification-group', ['marathon', 'achievements']],
      'tasks', 'free',
    ]);
    expect(JSON.stringify(out)).not.toMatch(/section|editOnly/);
  });

  it('доступ только к ученикам: «Ученики» и «Достижения» не пропадают', () => {
    const out = filterMenuItems(menu, { hasSection: only('students'), canEdit: true });
    expect(keys(out)).toEqual([
      ['workspace-group', ['students']],
      ['gamification-group', ['achievements']],
      'free',
    ]);
  });

  it('без секции students учеников нет, остальное как было', () => {
    const out = filterMenuItems(menu, { hasSection: only('workspace', 'gamification'), canEdit: false });
    expect(keys(out)).toEqual([
      ['workspace-group', ['today']],
      ['gamification-group', ['marathon']],
      'free',
    ]);
  });

  it('«Ещё»: права действуют и внутри вложенной группы', () => {
    const nested = [{
      key: 'workspace-group', section: 'workspace', children: [
        { key: 'today' },
        { key: WORKSPACE_MORE, children: [{ key: 'notes' }, { key: 'summer', editOnly: true }] },
      ],
    }];
    expect(keys(filterMenuItems(nested, { hasSection: () => true, canEdit: false })))
      .toEqual([['workspace-group', ['today', [WORKSPACE_MORE, ['notes']]]]]);
    expect(filterMenuItems(nested, { hasSection: only('students'), canEdit: true })).toEqual([]);
  });

  it('открытая страница из «Ещё» раскрывает обе группы', () => {
    expect(menuParents('workspace-group', 'notes')).toEqual(['workspace-group', WORKSPACE_MORE]);
    expect(menuParents('workspace-group', 'today')).toEqual(['workspace-group']);
    expect(menuParents('theory', 'theory-browser')).toEqual(['theory']);
    expect(menuParents(undefined, 'tasks')).toEqual([]);
  });

  it('список WORKSPACE_MORE_KEYS совпадает с пунктами «Ещё» в App.jsx', () => {
    const block = appSource.slice(appSource.indexOf('key: WORKSPACE_MORE,')).split(/\n {10}\],/)[0];
    expect([...block.matchAll(/\{ key: '([\w-]+)'/g)].map((m) => m[1])).toEqual(WORKSPACE_MORE_KEYS);
  });
});

describe('список «Ученики» по учебным годам', () => {
  const CUR = '2026/2027';
  const PREV = '2025/2026';
  const groupsById = {
    g11: { id: 'g11', name: '11 А', year: CUR },
    g10: { id: 'g10', name: '10 А', year: PREV },
    gx: { id: 'gx', name: 'Кружок' }, // без года = текущий
  };
  const students = [
    { id: 'ann', name: 'Анна', teaching_group: 'g11' },
    { id: 'bob', name: 'Борис', teaching_group: 'g10' }, // не переведён
    { id: 'new', name: 'Новенький', teaching_group: '' },
    { id: 'old', name: 'Выпускник', teaching_group: '', status: 'graduated' },
    { id: 'kid', name: 'Без аккаунта', teaching_group: 'gx', external: true },
  ];
  const memberships = [
    { student: 'ann', group: 'g10', year: PREV, status: 'transferred' },
    { student: 'old', group: 'g10', year: PREV, status: 'graduated' },
    { student: 'ann', group: 'g11', year: CUR, status: 'active' },
  ];

  it('текущий год: группы года, указатель на прошлый год не тянет ученика сюда, новенький — без группы', () => {
    const map = rosterGroupsForYear({
      students, memberships: memberships.filter((m) => m.year === CUR), groupsById, year: CUR, currentYear: CUR,
    });
    expect(map).toEqual({ ann: ['g11'], new: [], kid: ['gx'] });
  });

  it('прошлый год: переведённые и выпущенные — в своём классе, выпускников не прячем', () => {
    const map = rosterGroupsForYear({
      students, memberships: memberships.filter((m) => m.year === PREV), groupsById, year: PREV, currentYear: CUR,
    });
    expect(map).toEqual({ ann: ['g10'], bob: ['g10'], old: ['g10'] });
    const shown = visibleRoster({ students, groupsFor: map, year: PREV, currentYear: CUR, showInactive: false });
    expect(shown.map((s) => s.id)).toEqual(['ann', 'bob', 'old']);
  });

  it('«Все годы» — как было до перестройки: действующие группы или указатель', () => {
    const map = rosterGroupsForYear({
      students, groupsById, year: ALL_YEARS, currentYear: CUR, fallback: { ann: ['g11'] },
    });
    expect(map.ann).toEqual(['g11']);
    expect(map.bob).toEqual(['g10']);
    expect(map.new).toEqual([]);
    const shown = visibleRoster({ students, groupsFor: map, year: ALL_YEARS, currentYear: CUR, showInactive: false });
    expect(shown.map((s) => s.id)).toEqual(['ann', 'bob', 'new', 'kid']);
    expect(hidesInactive({ year: ALL_YEARS, currentYear: CUR, showInactive: true })).toBe(false);
  });

  it('годы для выбора и год по умолчанию', () => {
    expect(rosterYears([{ year: PREV }], CUR)).toEqual([CUR, PREV]);
    expect(defaultRosterYear([{ year: CUR }], CUR)).toBe(CUR);
    // Классы не переводили на новый год — не показываем пустой список.
    expect(defaultRosterYear([{ year: PREV }], CUR)).toBe(ALL_YEARS);
  });

  it('поиск по имени, логину и классу без учёта регистра и порядка слов', () => {
    const s = { name: 'Сергеева Яна', username: 'sergeeva.y', student_class: '11А' };
    expect(matchesStudentSearch(s, 'яна серг')).toBe(true);
    expect(matchesStudentSearch(s, 'SERGEEVA')).toBe(true);
    expect(matchesStudentSearch(s, '11а')).toBe(true);
    expect(matchesStudentSearch(s, 'петров')).toBe(false);
    expect(matchesStudentSearch(s, '  ')).toBe(true);
  });

  it('средний без учеников «без аккаунта»', () => {
    expect(averageOf([{ avgPercent: 80 }, { avgPercent: 60 }, { avgPercent: 0, external: true }])).toBe(70);
    expect(averageOf([{ avgPercent: 0, external: true }])).toBe(0);
  });
});

describe('успеваемость класса', () => {
  const work = (id, title) => ({ session: 's', expand: { session: { work: id, expand: { work: { id, title } } } } });
  const attempts = [
    { id: 1, student: 'ann', status: 'submitted', score: 8, total: 10, created: '2026-10-01 10:00:00Z', ...work('w1', 'Дроби') },
    { id: 2, student: 'ann', status: 'corrected', score: 4, total: 10, created: '2026-11-01 10:00:00Z', ...work('w2', 'Степени') },
    { id: 3, student: 'bob', status: 'started', score: 0, total: 10, created: '2026-11-02 10:00:00Z', ...work('w2', 'Степени') },
    { id: 4, student: 'bob', status: 'submitted', score: 5, total: 5, created: '2026-09-15 10:00:00Z',
      expand: { session: { mc_test: 't1', expand: { mc_test: { id: 't1', title: 'Тест' } } } } },
  ];
  const students = [
    { id: 'ann', name: 'Анна' }, { id: 'bob', name: 'Борис' },
    { id: 'eve', name: 'Ева' }, { id: 'kid', name: 'Кирилл', external: true },
  ];

  it('строки учеников: сдано, средний, последняя работа; средний класса — по сдавшим', () => {
    const { rows, classAvg, finishedTotal, withoutAttempts } = summarizeGroupPerformance(students, attempts);
    const ann = rows.find((r) => r.id === 'ann');
    expect(ann).toMatchObject({ finished: 2, started: 2, avgPercent: 60, lastTitle: 'Степени' });
    const bob = rows.find((r) => r.id === 'bob');
    expect(bob).toMatchObject({ finished: 1, avgPercent: 100, lastTitle: 'Тест' });
    expect(classAvg).toBe(80);
    expect(finishedTotal).toBe(3);
    expect(withoutAttempts).toBe(1); // Ева; Кирилл без аккаунта не считается
  });

  it('работы для тепловой карты — только работы по сданным попыткам, свежие сверху', () => {
    expect(groupWorks(attempts)).toEqual([
      { id: 'w2', title: 'Степени', attempts: 1, lastAt: '2026-11-01 10:00:00Z' },
      { id: 'w1', title: 'Дроби', attempts: 1, lastAt: '2026-10-01 10:00:00Z' },
    ]);
    expect(groupWorks(attempts, { limit: 1 }).map((w) => w.id)).toEqual(['w2']);
  });

  it('окно года — как у журнала класса', () => {
    expect(performanceWindow('2026/2027')).toEqual({
      since: '2026-08-01 00:00:00.000Z', until: '2027-08-01 00:00:00.000Z',
    });
  });
});
