// @vitest-environment node
// Новая страница задач (v3.9.659): поиск, отбор, порядок, адрес, добавление в работу.
import { createRequire } from 'node:module';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { pb } from '../shared/services/pb/client.js';
import { taskDeskApi } from '../shared/services/pb/taskDesk.js';
import {
  answerText,
  EMPTY_VIEW, FLAG, activeFilters, appendToVariant, clearFilters, entryOf, firstPicture, orderTopics, paramsToView,
  readIndex, rowText, scoreTone, searchBody, searchWords, selectTasks, viewToParams, wordForms,
} from '../utils/taskDesk';

const require = createRequire(import.meta.url);
const hook = require('../../../pocketbase/pb_hooks/task_desk_lib.js');

const topics = orderTopics([
  { id: 'p13', title: 'Уравнения', exam_type: 'ege_profile', ege_number: 13 },
  { id: 'b13a', title: 'Старая', exam_type: 'ege_base', ege_number: 1, archived: true },
  { id: 'b13', title: 'Стереометрия', exam_type: 'ege_base', ege_number: 13 },
  { id: 'b2', title: 'Единицы', exam_type: 'ege_base', ege_number: 2 },
  { id: 'x', title: 'Разное', exam_type: '' },
]);
const entry = (id, code, topic, extra = {}) => ({
  id, code, topic, subtopic: [], tags: [], difficulty: '1', source: '', year: 0, created: '2026-01-01 10:00', flags: FLAG.answer, works: 0, solved: 0, correct: 0, ...extra,
});
const BANK = [
  entry('t1', 'Б13-1000', 'b13', { subtopic: ['s1'], works: 2, difficulty: '3', solved: 4, correct: 1, created: '2026-02-01 10:00' }),
  entry('t2', 'Б13-999', 'b13', { subtopic: ['s2'], flags: 0, source: 'Решу' }),
  entry('t3', 'Б2-001', 'b2', { tags: ['g1'], year: 2025, solved: 2, correct: 2 }),
  entry('t4', 'П13-001', 'p13', { flags: FLAG.answer + FLAG.picture + FLAG.solution + FLAG.review }),
  entry('t5', '', '', {}),
];
const select = (view, extra) => selectTasks(BANK, { ...EMPTY_VIEW, ...view }, { topics, ...extra });
const ids = (...args) => select(...args).list.map(({ id }) => id);

afterEach(() => vi.restoreAllMocks());

describe('строка поиска', () => {
  it('слова — без «ё», регистра, знаков и одиночных букв', () => {
    expect(searchWords('Объём  конуса, в')).toEqual(['объем', 'конуса']);
    expect(searchWords('«трапеция»: 0,5')).toEqual(['трапеция']);
  });

  it('у слова — все написания, которые LIKE не сводит сам', () => {
    expect(wordForms('объем')).toEqual(['объем', 'Объем', 'объём', 'Объём']);
    expect(wordForms('ежик')).toEqual(['ежик', 'Ежик', 'ёжик', 'Ёжик']);
  });

  it('код, ссылка «Решу», пустое', () => {
    expect(searchBody('б13 5').code).toBe('Б13-005');
    expect(searchBody('https://ege.sdamgia.ru/problem?id=311151')).toEqual({ sdamgia: '311151' });
    expect(searchBody('311151')).toMatchObject({ sdamgia: '311151', old: '311151' });
    expect(searchBody(' а ')).toBeNull();
  });
});

describe('поиск на сервере', () => {
  const { DatabaseSync } = require('node:sqlite');
  const run = (query) => {
    const db = new DatabaseSync(':memory:');
    db.exec('CREATE TABLE tasks (id, code, old_codes, sdamgia_id, source, statement_md, solution_md)');
    const add = (...row) => db.prepare('INSERT INTO tasks VALUES (?,?,?,?,?,?,?)').run(...row);
    add('a', 'Б13-001', '["13-001"]', '311151', '', 'Найдите объём конуса', '');
    add('b', 'Б13-002', '[]', '', '', 'Конуса нет, найдите объем', '');
    add('c', 'Б13-003', '[]', '', '', 'Найдите Объем', 'из конуса');
    add('d', 'Т1-001', '[]', '', 'trig_generator', 'Объем конуса', '');
    add('e', 'П1-001', '[]', '', '', 'Скидка 20% на всё', '');
    const built = hook.searchQuery(searchBody(query));
    if (!built) return {};
    const params = Object.fromEntries(Object.entries(built.params).map(([key, value]) => [`:${key}`, value]));
    return Object.fromEntries(JSON.parse(db.prepare(built.sql.replace(/\{:(\w+)\}/g, ':$1')).get(params).data));
  };

  it('каждое слово в любом порядке, «е» и «ё» — одно; только с решением — отдельно', () => {
    expect(run('конуса объем')).toEqual({ a: 1, b: 1, c: 0 });
    expect(run('КОНУСА ОБЪЁМ')).toEqual({ a: 1, b: 1, c: 0 });
  });

  it('код, прежний код, номер «Решу», знак %', () => {
    expect(run('б13 3')).toEqual({ c: 1 });
    expect(run('13-001')).toEqual({ a: 1 });
    expect(run('№ 311151')).toEqual({ a: 1 });
    expect(run('20%')).toEqual({ e: 1 });
    expect(hook.searchQuery({})).toBeNull();
  });
});

describe('отбор', () => {
  it('темы — по экзамену и номеру, архивные после действующих', () => {
    expect(topics.map(({ id }) => id)).toEqual(['b2', 'b13', 'b13a', 'p13', 'x']);
  });

  it('экзамен, тема, подтема; внутри темы №999 раньше №1000', () => {
    expect(ids({ exam: 'ege_base' })).toEqual(['t3', 't2', 't1']);
    expect(ids({ exam: 'ege_base', topic: 'b13' })).toEqual(['t2', 't1']);
    expect(ids({ exam: 'ege_base', topic: 'b13', sub: 's1' })).toEqual(['t1']);
    expect(ids({ exam: 'all' })).toEqual(['t3', 't2', 't1', 't4', 't5']);
  });

  it('счётчики тем не зависят от выбранной темы, а от фильтров зависят', () => {
    const all = select({ exam: 'ege_base', topic: 'b13' });
    expect([all.topics.get('b13'), all.topics.get('b2'), all.exams.get('ege_profile'), all.subs.get('s1')]).toEqual([2, 1, 1, 1]);
    expect(select({ exam: 'ege_base', free: true }).topics.get('b13')).toBe(1);
  });

  it('каждый фильтр', () => {
    const all = { exam: 'all' };
    expect(ids({ ...all, free: true })).toEqual(['t3', 't2', 't4', 't5']);
    expect(ids({ ...all, difficulty: '3' })).toEqual(['t1']);
    expect(ids({ ...all, source: 'Решу' })).toEqual(['t2']);
    expect(ids({ ...all, tags: ['g1', 'g2'] })).toEqual(['t3']);
    expect(ids({ ...all, year: '2025' })).toEqual(['t3']);
    expect(ids({ ...all, noAnswer: true })).toEqual(['t2']);
    for (const key of ['picture', 'solution', 'review']) expect(ids({ ...all, [key]: true })).toEqual(['t4']);
    expect(ids({ exam: 'ege_base', noTopic: true })).toEqual(['t5']);
  });

  it('класс: не решали, решали, решили плохо — от трёх учеников', () => {
    const scores = new Map([['t1', { n: 5, c: 2 }], ['t2', { n: 2, c: 0 }], ['t3', { n: 3, c: 3 }]]);
    const view = { exam: 'all', group: 'g' };
    expect(ids({ ...view, mode: 'new' }, { scores })).toEqual(['t4', 't5']);
    expect(ids({ ...view, mode: 'done' }, { scores })).toEqual(['t3', 't2', 't1']);
    expect(ids({ ...view, mode: 'weak' }, { scores })).toEqual(['t1']);
    expect(ids({ ...view, sort: 'hard' }, { scores })).toEqual(['t2', 't1', 't3', 't4', 't5']);
  });

  it('порядок: хуже решают, сложность, новые', () => {
    expect(ids({ exam: 'all', sort: 'hard' }).slice(0, 2)).toEqual(['t1', 't3']);
    expect(ids({ exam: 'all', sort: 'difficulty' }).at(-1)).toBe('t1');
    expect(ids({ exam: 'all', sort: 'fresh' })[0]).toBe('t1');
  });

  it('поиск идёт по всему банку; найденное только с решением — отдельно', () => {
    const found = new Map([['t1', 1], ['t4', 1], ['t3', 0]]);
    const base = select({ exam: 'ege_base' }, { found });
    expect(base.list.map(({ id }) => id)).toEqual(['t1', 't4']);
    expect(base.solutionOnly).toBe(1);
    expect(ids({ exam: 'ege_base', inSolution: true }, { found })).toEqual(['t3', 't1', 't4']);
    expect(select({ topic: 'b2' }, { found })).toMatchObject({ list: [], elsewhere: 2, solutionOnly: 1 });
  });
});

describe('адрес', () => {
  it('вид переживает адрес туда и обратно', () => {
    const view = {
      ...EMPTY_VIEW, q: 'объем конуса', exam: 'ege_base', topic: 'b13', sub: 's1', group: 'g', mode: 'weak', free: true, difficulty: '2',
      source: 'А & Б', tags: ['a', 'b'], year: '2025', review: true, sort: 'hard', task: 't1', inSolution: true,
    };
    expect(paramsToView(new URLSearchParams(viewToParams(view).toString()))).toEqual(view);
    expect(viewToParams(EMPTY_VIEW).toString()).toBe('');
    expect(paramsToView(new URLSearchParams('mode=x&sort=y'))).toEqual(EMPTY_VIEW);
  });

  it('сброс фильтров оставляет тему, поиск и класс', () => {
    const view = { ...EMPTY_VIEW, q: 'а', topic: 'b13', group: 'g', mode: 'new', free: true, tags: ['a'] };
    expect(activeFilters(view)).toBe(3);
    expect(clearFilters(view)).toEqual({ ...EMPTY_VIEW, q: 'а', topic: 'b13', group: 'g' });
  });
});

describe('записи', () => {
  it('поля списка — те, что отдаёт хук; чужой вид — ошибка, а не пустой банк', () => {
    const row = ['t1', 'Б1-001', '2026-01-01 10:00', 'b', [], [], '1', '', 0, 3, 2, 5, 4];
    expect(row).toHaveLength(hook.FIELDS.length);
    expect(readIndex({ fields: hook.FIELDS, rows: [row] })[0]).toMatchObject({ id: 't1', flags: 3, works: 2, solved: 5, correct: 4 });
    expect(() => readIndex({})).toThrow();
  });

  it('после правки меняется задача, а где стоит и как решали — прежнее', () => {
    expect(entryOf({ id: 't1', code: 'Б2-007', topic: 'b2', answer: ' ', solution_md: 'да', has_image: true, created: '2026-02-01 10:00:00.000Z' }, BANK[0]))
      .toMatchObject({ code: 'Б2-007', topic: 'b2', subtopic: [], works: 2, solved: 4, flags: FLAG.picture + FLAG.solution, created: '2026-02-01 10:00' });
    expect(entryOf({ id: 'new', code: 'Б2-008' })).toMatchObject({ works: 0, solved: 0, flags: 0 });
  });

  it('в строку идёт текст без рисунков, чертежей и таблиц', () => {
    const md = 'Найдите $x$.\n\n```planim\nA = (0;0)\n```\n\n![image](https://a/b.png){M}\n\n| a | b |\n|---|---|\nКонец';
    expect(rowText(md)).toMatch(/^Найдите \$x\$\.\s+Конец$/);
    expect(firstPicture(md)).toBe('![image](https://a/b.png){M}');
  });

  it('цвет доли — только когда решало хотя бы трое', () => {
    expect([[2, 0], [4, 3], [4, 2], [4, 1]].map(([n, c]) => scoreTone({ n, c }))).toEqual(['', 'good', 'fair', 'weak']);
  });
});

describe('в готовую работу', () => {
  it('в конец, без повторов, с прежними настройками и порядком', () => {
    const record = { tasks: ['a', 'b'], order: [{ taskId: 'a', position: 1, solutionSpace: 5 }, { taskId: 'b', position: 0 }] };
    expect(appendToVariant(record, ['b', 'c', 'c'])).toEqual({
      tasks: ['b', 'a', 'c'], added: ['c'],
      order: [{ taskId: 'b', position: 0 }, { taskId: 'a', position: 1, solutionSpace: 5 }, { taskId: 'c', position: 2 }],
    });
    expect(appendToVariant(record, ['a'])).toBeNull();
    expect(appendToVariant({ tasks: [], order: null }, ['a']).order).toEqual([{ taskId: 'a', position: 0 }]);
  });

  const api = (attempts) => ({
    ...taskDeskApi, updateVariant: vi.fn(),
    getAttemptsCountByWork: vi.fn().mockResolvedValue(attempts),
    getVariantsByWorks: vi.fn().mockResolvedValue([{ id: 'v1', tasks: ['a'] }, { id: 'v2', tasks: [] }]),
  });

  it('пишет только в выбранный вариант', async () => {
    const service = api(0);
    expect(await service.addTasksToWork('w', ['v2'], ['a', 'b'])).toBe(2);
    expect(service.updateVariant.mock.calls.map(([id, data]) => [id, data.tasks])).toEqual([['v2', ['a', 'b']]]);
  });

  it('работу уже сдавали — ничего не меняет', async () => {
    const service = api(3);
    await expect(service.addTasksToWork('w', ['v1'], ['b'])).rejects.toMatchObject({ code: 'has_attempts' });
    expect(service.updateVariant).not.toHaveBeenCalled();
  });
});

it('ответы класса приходят сводкой, без учеников запроса нет', async () => {
  const send = vi.spyOn(pb, 'send').mockResolvedValue({ rows: [['t1', 5, 2, '2026-12-01']] });
  expect((await taskDeskApi.getStudentsTaskScores(['u1'])).get('t1')).toEqual({ n: 5, c: 2, at: '2026-12-01' });
  expect((await taskDeskApi.getStudentsTaskScores([])).size).toBe(0);
  expect(send).toHaveBeenCalledTimes(1);
});

describe('ответ для показа', () => {
  it('у целого числа снимается точка, остальное не меняется', () => {
    expect(['18.', ' -3. ', '0,5.', '12', 'а) 1. б) 2.', null].map(answerText))
      .toEqual(['18', '-3', '0,5.', '12', 'а) 1. б) 2.', '']);
  });
});
