import { describe, it, expect } from 'vitest';
import { buildGrid, indexMarks, mergeColumns } from '../utils/classJournal';
import {
  classRating, copyExamColumns, cutsError, gradeBySum, mapSkip, mergeClasses, mergeRatings, missingClasses,
  normalizeCuts, partPoints, placeText, projectExamRatings, rankPlaces, ratingOf, targetGroups, titleForGroup,
} from '../utils/examRating';

const d = '2026-12-25 12:00:00.000Z';
const CUTS = { 5: 18.5, 4: 15.5, 3: 9.5 };
const PARTS = [
  ['t', 'Билет. Теорема', 'grade'], ['q', 'Билет. Опрос', 'points', 3], ['a', 'Углы', 'points', 4],
  ['s', 'Сечение', 'points', 4], ['p', 'Доказательство', 'points', 4], ['x', 'Дополнительная задача', 'points', 5],
];

function exam(id, group, sheet, { rating = {}, totals = {} } = {}) {
  const block = { id, kind: 'exam', title: 'Геометрия', date_from: d, rating: { on: true, key: 'K', skip: [], cuts: CUTS, ...rating } };
  const base = { source: 'manual', block: id, date: d };
  const stored = [
    { ...base, id: `${id}-test`, title: 'Тест', role: 'work', scale: 'percent', created: '0' },
    ...PARTS.map(([k, title, scale, max], i) => ({ ...base, id: `${id}-${k}`, title, role: 'work', scale, max_score: max, created: String(i + 1) })),
    { ...base, id: `${id}-total`, title: 'Итог', role: 'total', scale: 'grade', created: '9' },
  ];
  const students = Object.keys(sheet).map((s) => ({ id: s, name: s }));
  const marks = Object.entries(sheet).flatMap(([student, values]) => [
    { col: `${id}-test`, student, value: '83' },
    ...values.map((v, i) => ({ col: `${id}-${PARTS[i][0]}`, student, value: v })).filter((m) => m.value),
    ...(totals[student] ? [{ col: `${id}-total`, student, value: totals[student] }] : []),
  ]);
  return {
    block, stored, marks, students, group: { id: group, name: group },
    columns: mergeColumns(stored, new Map(), { blocks: [block] }), marksIndex: indexMarks(marks),
  };
}

// Ведомость «Экзамен, два класса, 25.12.2026» — без имён. Плюс у теоремы = полбалла.
const NORTH = {
  n1: ['5', '3', '4', '4', '3.5', '4'], n2: ['4+', '2.5', '4', '3.5', '4', '3'], n3: ['5-', '3', '4', '3.5', '4', '0'],
  n4: ['5', '3', '3', '4', '2.5', '1'], n5: ['5', '3', '3', '4', '3', ''], n6: ['3+', '2.5', '3', '4', '2', '2'],
  n7: ['4+', '2.5', '3', '2', '2.5', '1'], n8: ['4+', '3', '1', '2.5', '2.5', '1'], n9: ['4', '2', '3', '2', '2.5', '0'],
  n10: ['5-', '2.5', '2', '1.5', '2.5', '—'], n11: ['3', '2', '1', '2.5', '1', '—'], n12: ['', '', '', '', '', ''],
};
const SOUTH = {
  s1: ['5', '3', '4', '3.5', '4', '1'], s2: ['5', '3', '4', '4', '3', '0'], s3: ['5', '2.5', '4', '3.5', '4', '—'],
  s4: ['5', '2.5', '3', '4', '4', '0'], s5: ['4', '3', '4', '3.5', '3', '—'], s6: ['5', '3', '4', '2.5', '3', '0'],
  s7: ['5', '3', '3.5', '2.5', '3', '0'], s8: ['2', '1.5', '1', '1.5', '0', '—'],
};
const north = exam('N', 'Север', NORTH);
const south = exam('S', 'Юг', SOUTH);
const merged = mergeRatings([classRating(north), classRating(south)]);
const by = (id) => merged.rows.find((r) => r.key === id);

describe('сумма', () => {
  it('сходится с ведомостью; тест в процентах не входит', () => {
    const sums = Object.fromEntries(merged.rows.map((r) => [r.key, r.sum]));
    expect(sums).toEqual({
      n1: 23.5, n2: 21.5, s1: 20.5, n3: 19.5, s2: 19, s3: 19, n4: 18.5, s4: 18.5, n5: 18, s5: 17.5, s6: 17.5,
      s7: 17, n6: 17, n7: 15.5, n8: 14.5, n9: 13.5, n10: 13.5, n11: 9.5, s8: 6, n12: null,
    });
  });

  it('«+» — полбалла, «−» и «=» не отнимают, выше 5 не бывает', () => {
    const col = { scale: 'grade' };
    expect(partPoints(col, { value: 4, mod: '+' })).toBe(4.5);
    expect(partPoints(col, { value: 5, mod: '-' })).toBe(5);
    expect(partPoints(col, { value: 5, mod: '+' })).toBe(5);
    expect(partPoints(col, { value: null })).toBeNull();
    expect(partPoints({ scale: 'points', max_score: 4 }, { value: 0 })).toBe(0);
  });

  it('снятая учителем и скрытая часть не считаются', () => {
    const e = exam('N', 'Север', { n1: NORTH.n1 }, { rating: { skip: ['N-x'] } });
    expect(classRating(e).rows[0].sum).toBe(19.5);
    const hidden = { ...e, columns: e.columns.map((c) => (c.id === 'N-t' ? { ...c, hidden: true } : c)) };
    expect(classRating(hidden).rows[0].sum).toBe(14.5);
  });

  it('«w» и «н» — 0 в сумме и пометка «не сдано»; одни нули — это сумма 0, а не «не сдавал»', () => {
    const e = exam('N', 'Север', { a: ['w', '3', '4', '4', '4', ''], b: ['', '0', '0', '0', '0', '0'] });
    const [a, b] = classRating(e).rows;
    expect(a).toMatchObject({ sum: 15, waiting: ['Билет. Теорема'], missing: ['Дополнительная задача'] });
    expect(b.sum).toBe(0);
  });
});

describe('места', () => {
  it('общие по двум классам и отдельно в классе; равные делят место', () => {
    const place = (id) => placeText(by(id).place);
    expect(['n1', 'n2', 's1', 'n3', 's2', 's3', 'n4', 's4', 'n5'].map(place))
      .toEqual(['1', '2', '3', '4', '5–6', '5–6', '7–8', '7–8', '9']);
    expect(by('s8').place).toEqual({ from: 19, to: 19, of: 19 });
    expect(placeText(by('s1').classPlace)).toBe('1');
    expect(by('s2').classPlace).toEqual({ from: 2, to: 3, of: 8 });
  });

  it('без отметок — без места, в конце списка', () => {
    expect(by('n12').place).toBeNull();
    expect(merged.rows.at(-1).key).toBe('n12');
    expect(rankPlaces([]).size).toBe(0);
  });

  it('выбывшие в рейтинг не входят', () => {
    const e = { ...north, students: north.students.map((s) => (s.id === 'n1' ? { ...s, former: true } : s)) };
    expect(mergeRatings([classRating(e)]).rows[0].key).toBe('n2');
  });

  it('ученик двух классов — один раз, с лучшей суммой', () => {
    const twice = mergeRatings([classRating(exam('N', 'Север', { z: SOUTH.s8 })), classRating(exam('S', 'Юг', { z: SOUTH.s1 }))]);
    expect(twice.rows).toHaveLength(1);
    expect(twice.rows[0]).toMatchObject({ sum: 20.5, blockId: 'S' });
  });
});

describe('части разных классов', () => {
  it('сводятся по названию, расхождение видно', () => {
    expect(merged.parts.map((p) => p.title)).toEqual(PARTS.map((p) => p[1]));
    expect(merged.mismatched).toEqual([]);
    const other = { ...south, columns: south.columns.map((c) => (c.id === 'S-a' ? { ...c, title: 'Углы в кубе' } : c)) };
    expect(mergeRatings([classRating(north), classRating(other)]).mismatched).toEqual(['Углы', 'Углы в кубе']);
  });
});

describe('оценка по сумме', () => {
  it('границы включительно', () => {
    expect([23.5, 18.5, 18, 15.5, 15, 9.5, 9].map((s) => gradeBySum(s, CUTS))).toEqual([5, 5, 4, 4, 3, 3, 2]);
    expect(gradeBySum(null, CUTS)).toBeNull();
    expect(gradeBySum(10, null)).toBeNull();
  });

  it('границы — только полный убывающий набор', () => {
    expect(normalizeCuts({ 5: 18.5, 4: 15.5 })).toBeNull();
    expect(normalizeCuts({ 5: 10, 4: 15, 3: 9 })).toBeNull();
    expect(cutsError({})).toBe('');
    expect(cutsError({ 5: 18 })).toMatch(/все три/);
    expect(cutsError({ 5: 10, 4: 15, 3: 9 })).toMatch(/выше/);
    expect(cutsError(CUTS)).toBe('');
  });
});

describe('в журнале', () => {
  const show = (e, columns = e.columns, list = [classRating(e)]) => {
    const grid = buildGrid(e.students, columns, e.marksIndex, new Map(), { blocks: [e.block], blockColumns: e.columns });
    const ratings = new Map([[e.block.id, { rating: ratingOf(e.block), merged: mergeRatings(list) }]]);
    return { before: grid, ...projectExamRatings(columns, grid, ratings) };
  };

  it('«Сумма» и «Место» — перед «Итогом», средний и долги не меняются', () => {
    const e = exam('N', 'Север', NORTH, { totals: { n1: '5' } });
    const { columns, grid, before } = show(e, e.columns, [classRating(e), classRating(south)]);
    expect(columns.slice(-3).map((c) => c.title)).toEqual(['Сумма', 'Место', 'Итог']);
    expect(grid.rows[2].cells.slice(-3).map((c) => c.text)).toEqual(['19,5', '4', '≈5']);
    expect(grid.rows[2].cells.at(-2).tip).toBe('Место 4 из 19 в общем рейтинге\nВ классе — 3 из 11');
    expect(grid.rows[0].cells.at(-1).text).toBe('5'); // выставленный итог не трогаем
    expect(grid.rows.map((r) => r.summary)).toEqual(before.rows.map((r) => r.summary));
    expect(grid.rows[11].cells.slice(-3).map((c) => c.text)).toEqual(['', '', '']);
    expect(grid.colStats).toHaveLength(columns.length);
    expect(grid.colStats.at(-3)).toMatchObject({ filled: 11, total: 12 });
  });

  it('свёрнутый экзамен считает по всем частям', () => {
    const { columns, grid } = show(north, north.columns.filter((c) => c.role === 'total'));
    expect(columns.map((c) => c.title)).toEqual(['Сумма', 'Место', 'Итог']);
    expect(grid.rows[0].cells[0].text).toBe('23,5');
  });

  it('без границ подсказка итога прежняя — средняя по частям', () => {
    const { grid, before } = show(exam('N', 'Север', NORTH, { rating: { cuts: null } }));
    expect(grid.rows[2].cells.at(-1)).toBe(before.rows[2].cells.at(-1));
  });

  it('несданная часть — «w?», а не оценка по неполной сумме', () => {
    const { grid } = show(exam('N', 'Север', { a: ['w', '3', '4', '4', '4', '5'] }));
    expect(grid.rows[0].cells.at(-1)).toMatchObject({ text: 'w?', pending: true });
  });

  it('рейтинг выключен или блок не экзамен — ничего не добавляется', () => {
    expect(ratingOf({ kind: 'exam', rating: { on: false } })).toBeNull();
    expect(ratingOf({ kind: 'exam' })).toBeNull();
    expect(ratingOf({ kind: 'intensive', rating: { on: true } })).toBeNull();
    const grid = { rows: [], colStats: [] };
    expect(projectExamRatings(north.columns, grid, new Map())).toEqual({ columns: north.columns, grid });
  });
});

describe('такой же экзамен в другом классе', () => {
  it('копирует настройки частей без отметок, урока и онлайн-работ', () => {
    const src = [
      { id: 'a', title: 'Билет', scale: 'grade', role: 'work', format: 'oral', weight: 2, lesson: 'L1', group: 'g1', block: 'B', owner: 't' },
      { id: 'b', title: 'Работа', source: 'work', work: 'W', role: 'work' },
    ];
    const { specs, skipped } = copyExamColumns(src);
    expect(specs).toEqual([{ sourceId: 'a', data: { title: 'Билет', scale: 'grade', weight: 2, role: 'work', format: 'oral' } }]);
    expect(skipped).toEqual(['Работа']);
  });

  it('название, исключённые части и список классов', () => {
    expect(titleForGroup('Экзамен. 10 Профиль', '10 Профиль', '10 юг')).toBe('Экзамен. 10 юг');
    expect(titleForGroup('Экзамен', '10 Профиль', '10 юг')).toBe('Экзамен');
    expect(mapSkip(['a'], [{ id: 'a', title: 'Доп. задача' }, { id: 'b', title: 'Углы' }],
      [{ id: 'c', title: 'доп.  задача' }, { id: 'e', title: 'Углы' }])).toEqual(['c']);
    const classes = mergeClasses([{ group: 'g1', name: 'A' }], [{ group: 'g1', name: 'A' }, { group: 'g2', name: 'B' }]);
    expect(classes).toHaveLength(2);
    expect(missingClasses({ classes }, ['g1'])).toEqual([{ group: 'g2', name: 'B' }]);
  });

  it('выбор класса: тот же год, без архива, курсов и самого класса', () => {
    const g = (id, extra) => ({ id, year: '2026/2027', ...extra });
    const list = [g('a'), g('b'), g('c', { archived: true }), g('e', { kind: 'course' }), g('f', { year: '2025/2026' })];
    expect(targetGroups(list, list[0]).map((x) => x.id)).toEqual(['b']);
  });
});
