// Строки «Моих работ» (v3.9.621): где работу давали, разделы, недели, пачки.
import { describe, expect, it, vi } from 'vitest';
import {
  branchKeys, buildEntries, dayText, fateParts, folderRows, groupFate, inPlace, isUsed, periodOf,
  personalWorks, placeTitle, saveInBatches, sortWorks, volumeText, workAction,
} from '../utils/worksRows';
import { indexWorkFolders } from '../utils/workFolders';

const NOW = new Date(2026, 11, 26, 12); // суббота
const fate = (extra = {}) => ({
  variants: 1, tasks_min: 5, tasks_max: 5, done: 0, started: 0, score: 0, max: 0,
  lessons: 0, last_at: '', last_group: '', last_deliver: '', show: 0, programs: 0, students: 0, ...extra,
});
const stats = (extra, rest) => ({ attempts: 0, avgScore: null, session: null, fate: fate(extra), ...rest });
const line = (extra, rest, work = {}) => fateParts(work, stats(extra, rest), NOW).map(part => part.text).join(' · ');

describe('вторая строка работы', () => {
  it('урок, класс, способ и сколько сдали', () => {
    expect(line({ lessons: 1, last_at: '2026-12-11', last_group: '10 БАЗА', last_deliver: 'paper', done: 11 }))
      .toBe('урок 11 декабря, 10 БАЗА · на бумаге · сдали 11');
    expect(line({ lessons: 2, last_at: '2025-05-07', done: 1 })).toBe('2 урока, последний 7 мая 2025 · сдал 1 ученик');
    expect(line({ lessons: 1, last_at: '2026-12-01', last_deliver: 'online' }, { session: { is_open: true } })).toBe('урок 1 декабря');
  });

  it('программа, открытый приём, начатые и показ условий', () => {
    expect(line({ programs: 13 })).toBe('в каникулярной программе · ещё не сдавали');
    expect(line({}, { session: { is_open: true } })).toBe('приём открыт, ответов пока нет');
    expect(line({ started: 3 })).toBe('начали 3, никто не сдал');
    expect(line({}, {}, { show_open: true })).toBe('ещё не выдавали · 1 вариант, 5 задач · условия открыты ученикам');
  });

  it('без сводки и со старым хуком ничего не выдумывает', () => {
    expect(fateParts({}, undefined, NOW)).toEqual([]);
    expect(fateParts({}, { attempts: 2 }, NOW)).toEqual([{ text: '2 попытки' }]);
    expect(isUsed(undefined)).toBeNull();
    expect([undefined, { attempts: 0 }, { attempts: 2 }].map(workAction)).toEqual([null, null, 'results']);
  });

  it('кнопка: выдать, результаты или ничего', () => {
    expect(workAction(stats())).toBe('give');
    expect(workAction(stats({ lessons: 1 }))).toBeNull();
    expect(workAction(stats({ lessons: 1, done: 4 }))).toBe('results');
    // Закрытая пустая выдача — не «выдавали».
    expect(workAction(stats({}, { session: { is_open: false } }))).toBe('give');
  });

  it('объём работы', () => {
    expect(volumeText(fate({ variants: 3, tasks_min: 21, tasks_max: 21 }))).toBe('3 варианта по 21 задаче');
    expect(volumeText(fate({ variants: 2, tasks_min: 4, tasks_max: 6 }))).toBe('2 варианта');
    expect(volumeText(fate({ variants: 0, tasks_min: 0, tasks_max: 0 }))).toBe('вариантов нет');
    expect(volumeText(undefined)).toBe('');
  });
});

describe('заголовки по неделям', () => {
  it('эта, прошлая, недели месяца, дальше месяцы', () => {
    const at = (m, d, y = 2026) => periodOf(new Date(y, m - 1, d, 10).toISOString(), NOW);
    expect(at(12, 21)).toBe('На этой неделе');
    expect(at(12, 20)).toBe('На прошлой неделе, 14–20 декабря');
    expect(at(12, 13)).toBe('7–13 декабря');
    expect(at(12, 1)).toBe('1–6 декабря'); // неделя началась в ноябре
    expect(at(11, 30)).toBe('Ноябрь 2026');
    expect(at(12, 26, 2025)).toBe('Декабрь 2025');
    expect(periodOf('', NOW)).toBe('Без даты');
  });

  it('на стыке месяцев прошлая неделя названа целиком', () => {
    expect(periodOf(new Date(2026, 10, 30, 10).toISOString(), new Date(2026, 11, 8))).toBe('На прошлой неделе, 30 ноября – 6 декабря');
    expect(dayText('2026-12-09 21:00:00.000Z', NOW)).toMatch(/^(9|10) декабря$/);
    expect(dayText('мусор')).toBe('');
  });
});

describe('личные работы', () => {
  const work = (id, title, folder = '') => ({ id, title, folder, created: `2026-12-0${id.slice(1)}` });
  const works = [
    work('w1', 'ДЗ — Иванов Пётр'), work('w2', 'Контрольная'), work('w3', 'ДЗ — Сидорова Анна '),
    work('w4', 'ДЗ — Петрова Ева', 'Архив 10'), work('w5', 'Геометрия — Площади'), work('w6', 'Геометрия — Углы'),
    work('w7', 'Работа — Смирнова'), work('w8', 'Работа — Кузнецов'),
  ];

  it('собирает по названию и папке; одно слово — только по программам', () => {
    const personal = personalWorks(works, { w7: stats({ programs: 1, students: 1 }) });
    const entries = buildEntries(works, personal);
    expect(entries.map(entry => [entry.name, entry.works.map(w => w.id)])).toEqual([
      ['ДЗ', ['w1', 'w3']], [undefined, ['w2']], [undefined, ['w4']], [undefined, ['w5']], [undefined, ['w6']],
      ['Работа', ['w7', 'w8']],
    ]);
    expect(entries[2].key).toBe('w4');
    expect(personal.get('w3').who).toBe('Сидорова Анна');
  });

  it('сводка пачки', () => {
    const text = byId => groupFate(works.slice(0, 2), byId).map(part => part.text);
    expect(text({ w1: stats({ done: 1 }) })).toEqual(['2 личные работы', 'сдали 1 из 2']);
    expect(text({})).toEqual(['2 личные работы', 'ещё никто не сдал']);
  });
});

describe('разделы, папки, порядок', () => {
  const nested = { id: 'a', folder: '10 класс', folder_path: ['10 класс', 'Стереометрия'], created: '2026-12-01' };

  it('место работы; архив отдельно от всего', () => {
    const key = JSON.stringify(['10 класс']);
    expect(inPlace(nested, undefined, key)).toBe(true);
    expect(inPlace(nested, undefined, JSON.stringify(['10 класс', 'Планиметрия']))).toBe(false);
    expect(inPlace(nested, undefined, 'fresh')).toBe(false); // неизвестно — не «не выдавали»
    expect(inPlace(nested, stats(), 'fresh')).toBe(true);
    expect(inPlace({ ...nested, archived: true }, stats(), key)).toBe(false);
    expect(inPlace({ ...nested, archived: true }, stats(), 'archive')).toBe(true);
    expect(placeTitle(key)).toBe('10 класс');
  });

  it('папки: свежие сверху, вложенные — у раскрытых', () => {
    const { root } = indexWorkFolders([
      { id: 'b', folder: 'Старая', created: '2026-01-01' }, nested,
    ], [['Пустая']]);
    const names = open => folderRows(root, open).map(({ folder, depth }) => `${depth}:${folder.name}`);
    expect(names(new Set())).toEqual(['0:10 класс', '0:Старая', '0:Пустая']);
    expect(names(new Set(branchKeys(['10 класс'])))).toEqual(['0:10 класс', '1:Стереометрия', '0:Старая', '0:Пустая']);
    expect(names(null)).toContain('1:Стереометрия');
  });

  it('слабые результаты — только сданные, по возрастанию балла', () => {
    const list = ['a', 'b', 'c', 'd'].map((id, i) => ({ id, created: `2026-12-0${i + 1}` }));
    const byId = { a: stats({ done: 2 }, { avgScore: 80 }), b: stats({ done: 1 }, { avgScore: 30 }), c: stats(), d: stats({ done: 1 }, { avgScore: 0 }) };
    expect(sortWorks(list, 'weak', byId).map(w => w.id)).toEqual(['d', 'b', 'a']);
    expect(sortWorks(list, 'date_desc', byId).map(w => w.id)).toEqual(['d', 'c', 'b', 'a']);
  });
});

it('saveInBatches: пачками, сбой одной остальных не останавливает', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  let now = 0; let most = 0;
  const works = Array.from({ length: 10 }, (_, i) => ({ id: `w${i}` }));
  const { done, failed } = await saveInBatches(works, async ({ id }) => {
    now += 1; most = Math.max(most, now);
    await new Promise((resolve) => { setTimeout(resolve, 1); });
    now -= 1;
    if (id === 'w3') throw new Error('сбой');
    return { archived: true };
  });
  expect(most).toBe(4);
  expect(done.size).toBe(9);
  expect(failed.map(work => work.id)).toEqual(['w3']);
});
