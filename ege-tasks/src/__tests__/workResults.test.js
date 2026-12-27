import { describe, expect, it } from 'vitest';
import {
  answerGroups, buildResults, cellKind, lessonsGiven, rightAnswer, sameAnswerKey, shortName,
  solvedOf, sourceOf, statementLead, taskOf, toDiscuss, topicOf, variantOf, whoIsMissing, worstVariant,
} from '../utils/workResults';

// Экран результатов работы (v3.9.622): расчёты без сети. Имена вымышленные.

const V1 = { id: 'v1', number: 1, tasks: ['t1', 't2'] };
const V2 = { id: 'v2', number: 2, tasks: ['t3', 't4'] };
const TASK = {
  t1: { id: 't1', code: 'Б3-001', answer: '13', expand: { topic: { title: 'Графики' } } },
  t2: { id: 't2', code: 'Б17-002', answer: '0,5|1/2', expand: { topic: { title: 'Уравнения' } } },
  t3: { id: 't3', code: 'Б3-003', answer: '7', expand: { topic: { title: 'Графики' } } },
  t4: { id: 't4', code: 'Б17-004', answer: '4', expand: { topic: { title: 'Уравнения' } } },
};
const attempt = (id, name, variant, score, extra = {}) => ({
  id, session: 's1', student: `st-${id}`, student_name: name, status: 'submitted', score, total: 2,
  mc_variant: 0, created: '2026-12-01T09:00:00Z', submitted_at: '2026-12-01T09:40:00Z', expand: { variant }, ...extra,
});
const answer = (attemptId, task, raw, ok) => ({
  id: `${attemptId}-${task}`, attempt: attemptId, task, answer_raw: raw, is_correct: ok, expand: { task: TASK[task] },
});
const byAttempt = (list) => {
  const map = new Map();
  for (const a of list) map.set(a.attempt, [...(map.get(a.attempt) || []), a]);
  return map;
};

const attempts = [
  attempt('a', 'Соколова Анна', V1, 1), attempt('b', 'Белов Пётр', V1, 0),
  attempt('c', 'Дятлов Иван', V1, 0), attempt('d', 'Воронова Ева', V2, 2),
];
const answers = byAttempt([
  answer('a', 't1', '13', true), answer('a', 't2', '5', false),
  answer('b', 't1', '3,0', false), answer('b', 't2', '5 ', false),
  answer('c', 't1', '3.0', false), answer('c', 't2', '', false),
  answer('d', 't3', '7', true), answer('d', 't4', '3', true),
]);

describe('таблица ответов', () => {
  const results = buildResults({ attempts, answers });
  const row = (name) => results.rows.find((r) => r.name === name);

  it('строка на ученика по алфавиту, номер варианта, проценты и сводка', () => {
    expect(results.rows.map((r) => r.name)).toEqual(['Белов Пётр', 'Воронова Ева', 'Дятлов Иван', 'Соколова Анна']);
    expect(results.rows.map((r) => r.variant)).toEqual([1, 2, 1, 1]);
    expect(results.variants).toEqual([1, 2]);
    expect(results.taskCount).toBe(2);
    expect(results.summary).toEqual({ count: 4, avg: 38, min: 0, max: 100 });
  });

  it('виды клеток: верно, одинаковая ошибка, своя ошибка, нет ответа', () => {
    expect(cellKind(results, row('Соколова Анна'), 1)).toBe('ok');
    expect(cellKind(results, row('Белов Пётр'), 1)).toBe('twin'); // «3,0» и «3.0» — одно и то же
    expect(cellKind(results, row('Дятлов Иван'), 2)).toBe('none');
    expect(cellKind(results, row('Соколова Анна'), 2)).toBe('twin');
    expect(cellKind(results, row('Соколова Анна'), 9)).toBe('');
  });

  it('одинаковый ответ в разных вариантах общей ошибкой не считается', () => {
    const other = buildResults({
      attempts: [attempt('a', 'Соколова Анна', V1, 0), attempt('d', 'Воронова Ева', V2, 0)],
      answers: byAttempt([answer('a', 't1', '5', false), answer('d', 't3', '5', false)]),
    });
    expect(cellKind(other, other.rows[0], 1)).toBe('bad');
    expect(answerGroups(other, 1)).toHaveLength(2);
  });

  it('засчитанный учителем ответ отличается от верного', () => {
    expect(row('Воронова Ева').cells[2]).toMatchObject({ correct: true, manual: true, text: '3' });
    expect(row('Соколова Анна').cells[1].manual).toBe(false);
    // Альтернатива через «|» — обычный верный ответ
    const alt = buildResults({ attempts: [attempts[0]], answers: byAttempt([answer('a', 't2', '1/2', true)]) });
    expect(alt.rows[0].cells[2].manual).toBe(false);
  });

  it('решаемость, группы ответов и вариант с самой частой ошибкой', () => {
    expect(solvedOf(results, 1)).toEqual({ solved: 2, of: 4 });
    expect(solvedOf(results, 1, 1)).toEqual({ solved: 1, of: 3 });
    const groups = answerGroups(results, 2, 1);
    expect(groups.map((g) => [g.item.text, g.rows.length, g.correct])).toEqual([['5', 2, false], ['', 1, false]]);
    expect(worstVariant(results, 2)).toBe(1);
  });

  it('описание задания: код, тема, верный ответ варианта', () => {
    expect(taskOf(results, 2, 1)).toMatchObject({ taskId: 't2', code: 'Б17-002', right: { text: '0,5', math: false } });
    expect(taskOf(results, 1, 2)).toMatchObject({ taskId: 't3', right: { text: '7' } });
    expect(topicOf(results, 1)).toBe('Графики');
  });

  it('ответы ещё не пришли — баллы видны, клеток нет', () => {
    const early = buildResults({ attempts });
    expect(early.rows.every((r) => r.cells === null)).toBe(true);
    expect(early.summary.count).toBe(4);
    expect(early.taskCount).toBe(2);
    expect(toDiscuss(early)).toEqual([]);
  });

  it('у ученика несколько попыток — в таблице одна, лучшая', () => {
    const twice = buildResults({
      attempts: [attempt('x', 'Белов Пётр', V1, 0, { student: 'p' }), attempt('y', 'Белов Пётр', V2, 2, { student: 'p' })],
    });
    expect(twice.rows.map((r) => r.id)).toEqual(['y']);
  });

  it('работа над ошибками: в клетке новый ответ, прежний хранится рядом', () => {
    const fixed = attempt('a', 'Соколова Анна', V1, 1, {
      remediation: {
        applied: true, submitted_at: '2026-12-02', original_score: 0, score: 1,
        original_answers: { t1: { answer_raw: '3', is_correct: false } }, answers: { t1: { answer_raw: '13', is_correct: true } },
      },
    });
    const one = buildResults({ attempts: [fixed], answers: byAttempt([answer('a', 't1', '13', true)]) }).rows[0];
    expect(one).toMatchObject({ scoreText: '0 / 1', retried: true });
    expect(one.cells[1]).toMatchObject({ correct: true, before: { text: '3', correct: false } });
  });
});

describe('тесты и тренировки', () => {
  const choice = {
    answer_mode: 'choice',
    variants: [{ number: 2, tasks: [
      { task_id: 't1', options: [{ text: '\\frac{1}{2}', is_correct: true }, { text: '2', is_correct: false }] },
    ] }],
  };

  it('тест A/B/C/D: номер варианта и буква выбранного ответа', () => {
    const results = buildResults({
      attempts: [attempt('m', 'Белов Пётр', undefined, 0, { mc_variant: 2, total: 1 })],
      answers: byAttempt([answer('m', 't1', '1', false)]), mcTest: choice,
    });
    expect(results.rows[0].variant).toBe(2);
    expect(results.rows[0].cells[1]).toMatchObject({ text: 'Б', raw: '1', full: { text: '2', math: false }, editable: true });
    expect(taskOf(results, 1, 2)).toMatchObject({ rightLetter: 'А', right: { math: true } });
  });

  it('у теста без снимка вариантов ответ не исправить', () => {
    const results = buildResults({
      attempts: [attempt('m', 'Белов Пётр', undefined, 0, { mc_variant: 2, total: 1 })],
      answers: byAttempt([answer('m', 't1', '1', false)]),
    });
    expect(results.rows[0].cells[1].editable).toBe(false);
  });

  it('обычная работа: mc_variant = 0 — это не вариант и не тест', () => {
    expect(variantOf({ mc_variant: 0 })).toBe(null);
    const plain = buildResults({ attempts: [attempts[0]], answers });
    expect(plain.rows[0].cells[1].editable).toBe(true);
    const noExpand = buildResults({ attempts: [{ ...attempts[0], expand: undefined }], answers });
    expect(noExpand.rows[0].cells[1].editable).toBe(true);
  });

  it('тренировка: ответы берутся из попытки, без запроса', () => {
    const drill = { answer_mode: 'input', variants: [{ number: 1, tasks: [
      { key: 'v1-q1', question: '\\log_2 8', instruction: 'Вычислите:', answer: '3' },
      { key: 'v1-q2', question: '1 + 1', answer: '2' },
    ] }] };
    const results = buildResults({ mcTest: drill, attempts: [attempt('q', 'Белов Пётр', undefined, 1, {
      mc_variant: 1, drill_answers: [{ key: 'v1-q1', given: '3', correct: true }, { key: 'v1-q2', given: '', correct: false }],
    })] });
    expect(results.rows[0].cells[1]).toMatchObject({ key: 'v1-q1', correct: true, text: '3' });
    expect(cellKind(results, results.rows[0], 2)).toBe('none');
    expect(taskOf(results, 1, 1)).toMatchObject({ question: '\\log_2 8', instruction: 'Вычислите:', right: { text: '3' } });
  });
});

describe('что разобрать с классом', () => {
  it('трудные первыми; одинаковая ошибка троих — даже если решила половина', () => {
    const list = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => attempt(id, `Ученик ${id}`, V1, 0));
    const rows = list.flatMap((a, i) => [answer(a.id, 't1', i < 3 ? '3' : '13', i >= 3), answer(a.id, 't2', i < 4 ? '' : '9', false)]);
    const found = toDiscuss(buildResults({ attempts: list, answers: byAttempt(rows) }));
    expect(found.map((x) => x.position)).toEqual([2, 1]);
    expect(found[0]).toMatchObject({ solved: 0, of: 6, blank: 4, common: { count: 2 } });
    expect(found[1]).toMatchObject({ solved: 3, same: 3, common: { count: 3, right: { text: '13' } } });
  });

  it('на двух сдавших выводов не делаем', () => {
    expect(toDiscuss(buildResults({ attempts: attempts.slice(1, 3), answers }))).toEqual([]);
  });
});

describe('кто не сдал', () => {
  const lesson = (id, materials, extra = {}) => ({ id, group: 'g', date_plan: '2026-12-01 09:00:00.000Z', materials, ...extra });
  const now = Date.parse('2026-12-20T00:00:00Z');
  const ids = { sourceId: 'w1', sessionIds: ['s1'] };
  const roster = [
    { id: 'st-a', name: 'Соколова Анна' }, { id: 'st-b', name: 'Белов Пётр' }, { id: 'p', name: 'Орлов Глеб' },
    { id: 'q', name: 'Лисина Вера' }, { id: 'r', name: 'Зимин Олег' },
  ];

  it('берёт уроки, где работу решали, а не показывали', () => {
    const paper = lesson('l1', [{ type: 'work', id: 'w1', deliver: 'paper' }]);
    const given = lessonsGiven([
      paper,
      lesson('l2', [{ type: 'work', id: 'w1', deliver: 'show' }]),
      lesson('l3', [{ type: 'work', id: 'w1', deliver: 'online' }], { status: 'cancelled' }),
      lesson('l4', [{ type: 'work', id: 'w1', deliver: 'online' }], { date_plan: '2026-12-25 09:00:00.000Z' }),
      lesson('l5', [{ type: 'work', id: 'w1', deliver: 'online', session: 'чужая' }]),
      lesson('l6', JSON.stringify([{ type: 'session', id: 's1', role: 'homework' }])),
    ], ids, now);
    expect(given.map((x) => [x.lesson.id, x.homework])).toEqual([['l1', false], ['l6', true]]);
  });

  it('делит на тех, кто был на уроке, не был и без отметки', () => {
    const given = lessonsGiven([lesson('l1', [{ type: 'work', id: 'w1', deliver: 'paper' }])], ids, now);
    const out = whoIsMissing({
      given, rosters: new Map([['g', roster]]),
      attendance: [{ lesson: 'l1', student: 'p', status: 'late' }, { lesson: 'l1', student: 'q', status: 'excused' }],
      attempts: [attempts[0], attempts[1], attempt('z', 'Гость Семён', V1, 1, { student: '' })],
    });
    expect(out.total).toBe(6);
    expect(out.present.map((x) => x.name)).toEqual(['Орлов Глеб']);
    expect(out.absent.map((x) => x.name)).toEqual(['Лисина Вера']);
    expect(out.unknown.map((x) => x.name)).toEqual(['Зимин Олег']);
  });

  it('ни одного сдавшего из класса — класс не считаем; начатые и выданные заново видны', () => {
    const given = lessonsGiven([lesson('l1', [{ type: 'work', id: 'w1', deliver: 'paper' }])], ids, now);
    const out = whoIsMissing({
      given, rosters: new Map([['g', roster]]),
      attempts: [
        attempts[3], attempt('d2', 'Воронова Ева', V2, 0, { student: 'st-d', status: 'started', created: '2026-12-03T09:00:00Z' }),
        attempt('n', 'Чужой Роман', V2, 0, { status: 'started' }),
      ],
    });
    expect(out.total).toBe(null);
    expect(out.present.concat(out.absent, out.unknown)).toEqual([]);
    expect(out.started.map((x) => x.name)).toEqual(['Чужой Роман']);
    expect(out.retaking.map((x) => x.name)).toEqual(['Воронова Ева']);
  });
});

describe('тексты', () => {
  it('верный ответ: альтернативы — «или», без повторов по значению', () => {
    expect(rightAnswer('13|15')).toEqual({ text: '13 или 15', math: false });
    expect(rightAnswer('0{,}5 | 0.5')).toEqual({ text: '0,5', math: false });
    expect(rightAnswer('\\frac{1}{2}')).toEqual({ text: '$\\frac{1}{2}$', math: true });
    expect(rightAnswer('$|x|$')).toMatchObject({ math: false, text: '|x|' });
    expect(rightAnswer('')).toBe(null);
  });

  it('начало условия: без чертежей, формулы многоточием, обрезка по слову', () => {
    expect(statementLead('```planim\nA = (0;0)\n```\nНайдите $\\frac{a}{b}$ при $x = 0{,}5$ .')).toBe('Найдите … при x = 0,5.');
    const long = statementLead('слово '.repeat(40));
    expect(long.length).toBeLessThanOrEqual(81);
    expect(long.endsWith('слово…')).toBe(true);
  });

  it('короткое имя, ключ ошибки, откуда сдавали', () => {
    expect(shortName(' Соколова  Анна ')).toBe('Соколова А.');
    expect(shortName('Гость')).toBe('Гость');
    expect(sameAnswerKey(' −1.5')).toBe(sameAnswerKey('-1,5'));
    expect(sourceOf([{ status: 'submitted', source: 'scan' }, { status: 'submitted' }])).toBe('both');
    expect(sourceOf([{ status: 'started' }])).toBe('');
  });
});
