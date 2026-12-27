import { describe, expect, it } from 'vitest';
import {
  addVariant, bankFilters, classSolved, composition, dropTask, insertTask, isCopy, metaPatch, mismatchNote, moveRow, moveTask, pairKind, patchTask,
  readVariant, removeTask, removeVariant, replaceTask, sendTask, setTaskOption, shuffleVariant, solvedByClass, solvedText,
  taskLabels, twinGroups, twinsOf, variantChecks, withoutCopies, workMarkdown, workMeta,
} from '../utils/workEditor';
import { copyWorkFolder } from '../utils/workFolders';

const task = (id, more = {}) => ({ id, code: id.toUpperCase(), statement_md: `Условие ${id}`, answer: id, ...more });
const [a, b, c, d] = ['a', 'b', 'c', 'd'].map(id => task(id));
const work = () => [{ number: 1, tasks: [a, b, c] }, { number: 2, tasks: [d] }];
const ids = (variants, index = 0) => variants[index].tasks.map(t => t.id).join('');

describe('правки состава', () => {
  it('каждая правка возвращает новый массив и не трогает прежний', () => {
    const before = work();
    const frozen = JSON.stringify(before);
    const edits = [
      insertTask(before, 0, 1, d), removeTask(before, 0, 0), replaceTask(before, 0, 0, d), moveTask(before, 0, 0, 2),
      sendTask(before, 0, 0, 1), moveRow(before, 0, 1), addVariant(before, [a]), removeVariant(before, 0),
      shuffleVariant(before, 0), setTaskOption(before, 0, 0, 'solutionSpace', 'm'), patchTask(before, task('a', { answer: 'x' })),
      dropTask(before, 'a'),
    ];
    edits.forEach(next => expect(next).not.toBe(before));
    expect(JSON.stringify(before)).toBe(frozen);
  });

  it('вставляет на место, переставляет, заменяет и переносит', () => {
    expect(ids(insertTask(work(), 0, 1, d))).toBe('adbc');
    expect(ids(insertTask(work(), 0, null, d))).toBe('abcd');
    expect(ids(moveTask(work(), 0, 0, 2))).toBe('bca');
    expect(ids(moveTask(work(), 0, 2, 0))).toBe('cab');
    expect(ids(moveTask(work(), 0, 2, 3))).toBe('abc');
    expect(ids(replaceTask(work(), 0, 1, d))).toBe('adc');
    const sent = sendTask(work(), 0, 1, 1);
    expect([ids(sent), ids(sent, 1)]).toEqual(['ac', 'db']);
  });

  it('одна задача не встаёт в вариант дважды', () => {
    const variants = [{ number: 1, tasks: [a, b] }, { number: 2, tasks: [a] }];
    expect(insertTask(variants, 0, null, a)).toBe(variants);
    expect(replaceTask(variants, 0, 1, a)).toBe(variants);
    expect(sendTask(variants, 0, 0, 1)).toBe(variants);
  });

  it('строка сдвигается только в вариантах, где есть обе', () => {
    const next = moveRow([{ number: 1, tasks: [a, b, c] }, { number: 2, tasks: [d, a] }], 1, 2);
    expect([ids(next), ids(next, 1)]).toEqual(['acb', 'da']);
  });

  it('номер нового варианта — следующий за наибольшим', () => {
    expect(addVariant([{ number: 1, tasks: [] }, { number: 4, tasks: [] }]).at(-1).number).toBe(5);
    expect(addVariant([])[0].number).toBe(1);
  });

  it('правка задачи в банке сохраняет её личные настройки в работе', () => {
    const next = patchTask([{ number: 1, tasks: [{ ...a, solutionSpace: 'l' }] }], task('a', { answer: '7' }));
    expect(next[0].tasks[0]).toMatchObject({ answer: '7', solutionSpace: 'l' });
  });
});

describe('загрузка варианта', () => {
  it('порядок и личные настройки — из order, недогруженное названо', () => {
    const record = {
      number: 1, tasks: ['a', 'b', 'c', 'x'], expand: { tasks: [a, b] },
      order: [{ taskId: 'b', position: 0, imageSize: 's' }, { taskId: 'a', position: 1 }, { taskId: 'c', position: 2 }],
    };
    expect(readVariant(record).missing).toEqual(['c', 'x']);
    const full = readVariant(record, new Map([['c', c]]));
    expect(full.tasks.map(t => t.id)).toEqual(['b', 'a', 'c']);
    expect(full.tasks[0].kimImageSize).toBe('s');
    expect(full.missing).toEqual(['x']);
  });

  it('снимок замечает порядок и настройки, но не правку текста', () => {
    const base = work();
    expect(composition(patchTask(base, task('a', { answer: 'новый' })))).toBe(composition(base));
    expect(composition(moveTask(base, 0, 0, 1))).not.toBe(composition(base));
    expect(composition(setTaskOption(base, 0, 0, 'showFigure', false))).not.toBe(composition(base));
  });
});

describe('повторы', () => {
  const eq = (id, md, answer = '1', more) => task(id, { statement_md: md, answer, ...more });

  it('одинаковый текст — та же задача и без сервиса похожих', () => {
    expect(pairKind(eq('p', 'Найдите $x$.'), eq('q', 'Найдите  $x$'))).toBe('same');
    expect(pairKind(eq('p', 'Решите $x > 3$'), eq('q', 'Решите $x < 3$'))).toBe(null);
  });

  it('близость условий: та же — только при равных ответах', () => {
    const [p, q] = [eq('p', 'Сколько будет 2+3', '5'), eq('q', 'Сколько будет 2+4', '6')];
    expect(pairKind(p, q, 0.999)).toBe('near');
    expect(pairKind(p, { ...q, answer: '5' }, 0.999)).toBe('same');
    expect(pairKind(p, q, 0.97)).toBe('near');
    expect(pairKind(p, q, 0.9)).toBe(null);
  });

  it('один текст при разных рисунках — не повтор', () => {
    const text = 'Найдите площадь фигуры на рисунке';
    expect(pairKind(eq('p', text, '6', { has_image: true }), eq('q', text, '8', { has_image: true }), 1)).toBe(null);
    expect(pairKind(eq('p', text, '6', { image: '1.png' }), eq('q', text, '6', { image: '2.png' }), 1)).toBe('near');
    const [p, q] = ['1', '2'].map(n => eq(n, `![image](https://x/get_file?id=${n})${text}`, n));
    expect(pairKind(p, q, 0.999)).toBe(null);
  });

  it('пары складываются в группы', () => {
    const list = [a, b, c, d];
    const groups = twinGroups(list, [{ a: 'a', b: 'c', cos: 0.97 }, { a: 'c', b: 'd', cos: 0.98 }]);
    expect(groups).toEqual([{ same: false, ids: ['a', 'c', 'd'] }]);
    expect(twinsOf('c', list, groups)).toEqual([{ same: false, numbers: [1, 4] }]);
  });

  it('копии среди похожих убираются: и из работы, и между собой', () => {
    const base = eq('p', 'Найдите $\\frac{1}{2} + 3$.', '3,5');
    const copy = eq('q', 'Найдите: $\\dfrac{1}{2}+3$', '3.5');
    const other = eq('r', 'Найдите $\\frac{1}{4} + 5$', '5,25');
    expect(isCopy(base, copy)).toBe(true);
    expect(withoutCopies([copy, other, { ...other, id: 's' }], [base]).map(t => t.id)).toEqual(['r']);
    // Знак другой — ответ другой: это не копия.
    expect(isCopy(eq('p', '$x > 3$', '(3; +∞)'), eq('q', '$x < 3$', '(−∞; 3)'))).toBe(false);
    expect(isCopy(eq('p', 'Площадь', '6', { has_image: true }), eq('q', 'Площадь', '8', { has_image: true }))).toBe(false);
  });
});

describe('кто из класса решал', () => {
  const answer = (taskId, student, work, ok, more = {}) => ({
    task: taskId, is_correct: ok,
    expand: { attempt: { student, session: `s-${work}`, status: 'submitted', created: '2026-11-03 08:00:00.000Z', expand: { session: { work, student_title: 'КР' } }, ...more } },
  });

  it('считает только класс, только сданное и только другие работы', () => {
    const solved = solvedByClass([
      answer('a', 'u1', 'w2', true), answer('a', 'u2', 'w2', false), answer('a', 'u1', 'w2', false),
      answer('a', 'чужой', 'w2', true), answer('a', 'u3', 'w1', true), answer('a', 'u3', 'w3', true, { status: 'started' }),
    ], { students: ['u1', 'u2', 'u3'], workId: 'w1' });
    expect(solved.get('a')).toMatchObject({ students: 2, times: [{ students: 2, correct: 1 }] });
    expect(solvedText(solved.get('a'), new Date('2026-12-27'))).toBe('3 ноября — 2 ученика, верно у 1');
    expect(classSolved(solved.get('a'), 6)).toBe(true);
    expect(classSolved(solved.get('a'), 7)).toBe(false);
    expect(classSolved(undefined, 7)).toBe(false);
  });
});

describe('что проверить', () => {
  it('строка проверки: повторы, решённое, без ответа', () => {
    const tasks = [a, b, c, task('n', { answer: '' })];
    const checks = variantChecks(tasks, {
      pairs: [{ a: 'a', b: 'c', cos: 0.97 }], solved: new Map([['b', { students: 5, times: [] }]]), roster: 10,
    });
    expect(checks.map(x => x.text)).toEqual(['№ 1 и 3 почти одинаковые', '№ 2 класс уже решал', '№ 4 без ответа']);
    expect(checks[0].ids).toEqual(['a', 'c']);
    expect(variantChecks([a, b])).toEqual([]);
  });

  it('разные типы: редкие называет, сплошные — нет', () => {
    const typed = (id, subtopic) => task(id, { subtopic: [subtopic] });
    const row = types => types.map((t, i) => typed(`${t}${i}`, t));
    const note = (x, y) => mismatchNote([{ number: 1, tasks: row(x) }, { number: 2, tasks: row(y) }]);
    expect(note(['p', 'q', 'r'], ['p', 'q', 'r'])).toEqual({ text: 'Типы задач во всех вариантах совпадают', rows: [] });
    expect(note(['p', 'q', 'r'], ['p', 'z', 'r'])).toEqual({ text: 'В задании 2 у вариантов разные типы задач', rows: [1] });
    expect(note(['p', 'q', 'r'], ['x', 'y', 'r']).text).toBe('Варианты собраны из разных типов задач: совпадают 1 из 3');
  });
});

describe('подписи', () => {
  const topics = new Map([['t1', { title: 'ЕГЭ-База. №5 Вероятность' }], ['t2', { title: 'Проценты' }]]);
  const subtopics = new Map([['s1', { name: 'Кубики' }], ['s2', { name: 'Монеты' }]]);
  const of = (id, topic, sub) => task(id, { topic, subtopic: [sub] });

  it('темой, если тем несколько; иначе подтемой; иначе кодом', () => {
    const labels = list => taskLabels(list, { topics, subtopics });
    expect(labels([of('a', 't1', 's1'), of('b', 't2', 's2')])).toEqual(['Вероятность', 'Проценты']);
    expect(labels([of('a', 't1', 's1'), of('b', 't1', 's2')])).toEqual(['Кубики', 'Монеты']);
    expect(labels([of('a', 't1', 's1'), of('b', 't1', 's1')])).toEqual(['A', 'B']);
  });

  it('Markdown: варианты, условия и ответы', () => {
    const md = workMarkdown('КР', [{ number: 1, tasks: [a, task('n', { answer: '' })] }]);
    expect(md).toContain('# КР\n\n## Вариант 1\n\n**1.** `A`\n\nУсловие a\n\n> **Ответ:** a\n\n---');
    expect(md.match(/Ответ/g)).toHaveLength(1);
  });
});

describe('параметры работы', () => {
  const saved = { id: 'w', title: 'Контрольная', class: 11, exam_level: 'base', topic: 't1', time_limit: 45 };

  it('без правок писать нечего, пробелы в названии — не правка', () => {
    expect(metaPatch(saved, workMeta(saved))).toEqual({});
    expect(metaPatch(saved, { ...workMeta(saved), title: ' Контрольная ' })).toEqual({});
  });

  it('пишет только изменённое; снятые тема и время — null', () => {
    expect(metaPatch(saved, { ...workMeta(saved), title: 'Зачёт ' })).toEqual({ title: 'Зачёт' });
    expect(metaPatch(saved, { ...workMeta(saved), topic: null, timeLimit: null })).toEqual({ topic: null, time_limit: null });
    expect(metaPatch(saved, { ...workMeta(saved), workClass: { groupId: 'g', label: '10 БАЗА', grade: 10, color: 'violet' } }))
      .toMatchObject({ class: 10, exam_level: 'school', class_marker: { groupId: 'g' } });
  });
});

describe('папка копии', () => {
  it('своя работа — рядом с исходной, чужая — без папки', () => {
    const own = { owner: 'me', folder: 'Зима', folder_path: ['Зима', '10 БАЗА'] };
    expect(copyWorkFolder(own, 'me')).toEqual({ folder: 'Зима', folder_path: ['Зима', '10 БАЗА'] });
    expect(copyWorkFolder({ folder: 'Зима' }, 'me')).toEqual({ folder: 'Зима' });
    expect(copyWorkFolder(own, 'other')).toEqual({});
    expect(copyWorkFolder({ owner: 'me' }, 'me')).toEqual({});
  });
});

describe('отбор задач из банка', () => {
  const chosen = { exam: 'ege_base', topic: 't1', subtopic: 's1', difficulty: '2', tags: ['g'] };

  it('код и номер «Решу» ищутся по всему банку, слова — внутри отбора', () => {
    expect(bankFilters({ ...chosen, search: ' Б12-034 ' })).toEqual({ search: 'Б12-034' });
    expect(bankFilters({ ...chosen, search: 'пирамида' })).toEqual({ search: 'пирамида', topic: 't1', subtopic: 's1', difficulty: '2', tags: ['g'] });
    expect(bankFilters({ ...chosen, search: 'найти 3' })).toHaveProperty('topic', 't1');
  });

  it('экзамен нужен, только пока не выбрана тема; пустое не шлём', () => {
    expect(bankFilters({ exam: 'ege_base', topic: '', tags: [] })).toEqual({ exam_type: 'ege_base' });
    expect(bankFilters({})).toEqual({});
  });
});
