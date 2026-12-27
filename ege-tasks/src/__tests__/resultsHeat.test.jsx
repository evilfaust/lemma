import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { App as AntApp } from 'antd';
import { buildHeat, canHeat, fixSelection, flagOf, heatLevel } from '../utils/resultsHeat';
import { buildResults } from '../utils/workResults';

// Тепловая карта результатов (v3.9.623). Имена вымышленные.
// Матрица: строка — ученик, 1 — верно, 0 — ошибка, «_» — нет ответа.

const mockApi = vi.hoisted(() => ({}));
vi.mock('../services/pocketbase', () => ({ api: mockApi, default: {} }));
vi.mock('../components/MathRenderer', () => ({ default: ({ text }) => <span>{text}</span> }));
const fixModal = vi.hoisted(() => vi.fn(() => null));
vi.mock('../components/worksheet/ClassRemediationModal', () => ({ default: fixModal }));

// eslint-disable-next-line import/first
import TeacherResultsDashboard from '../components/worksheet/TeacherResultsDashboard';

function work(lines) {
  const count = lines[0][2].length;
  const attempts = lines.map(([name, number, marks], i) => ({
    id: `a${i}`, session: 's1', student: `st${i}`, student_name: name, status: 'submitted', mc_variant: 0,
    score: [...marks].filter((m) => m === '1').length, total: count,
    created: '2026-12-01T09:00:00Z', submitted_at: '2026-12-01T09:40:00Z', updated: '2026-12-01T09:40:00Z',
    expand: { variant: { id: `v${number}`, number, tasks: Array.from({ length: count }, (_, j) => `t${number}-${j + 1}`) } },
  }));
  const answers = lines.flatMap(([, number, marks], i) => [...marks].map((m, j) => {
    const id = `t${number}-${j + 1}`;
    return {
      id: `a${i}-${id}`, attempt: `a${i}`, task: id, is_correct: m === '1', answer_raw: m === '1' ? '5' : m === '0' ? `9${i}` : '',
      expand: { task: { id, code: `Б${j + 1}-00${number}`, answer: '5' } },
    };
  }));
  const map = new Map(attempts.map((a) => [a.id, answers.filter((x) => x.attempt === a.id)]));
  return { attempts, answers, results: buildResults({ attempts, answers: map }) };
}

// № 2 решили все, № 1 — все, кроме Яны; № 3–5 — половина и меньше; № 6 — один.
const CLASS = work([
  ['Белов Пётр', 1, '110000'],
  ['Воронова Ева', 1, '111111'],
  ['Громов Иван', 1, '11_000'],
  ['Дятлов Олег', 1, '111100'],
  ['Яшина Яна', 1, '011110'],
  ['Ершова Рита', 1, '110010'],
]);
const byName = (rows, name) => rows.find((r) => r.name === name);

describe('расчёт карты', () => {
  const heat = buildHeat(CLASS.results);

  it('лесенка: лёгкие задания слева, сильные ученики сверху', () => {
    expect(heat.positions).toEqual([2, 1, 3, 5, 4, 6].sort((a, b) => {
      const s = (p) => heat.columns.get(p).solved;
      return s(b) - s(a) || a - b;
    }));
    expect(heat.positions[0]).toBe(2);
    expect(heat.positions.at(-1)).toBe(6);
    expect(heat.rows[0].name).toBe('Воронова Ева');
    expect(heat.rows.map((r) => r.pct)).toEqual([...heat.rows.map((r) => r.pct)].sort((a, b) => b - a));
  });

  it('сначала трудные: задания в обратном порядке, равные — по номеру; ученики и пометки те же', () => {
    const hard = buildHeat(CLASS.results, 'hard');
    const solved = hard.positions.map((p) => hard.columns.get(p).solved);
    expect(solved).toEqual([...solved].sort((a, b) => a - b));
    expect(hard.positions[0]).toBe(6);
    expect(hard.positions.at(-1)).toBe(2);
    hard.positions.forEach((p, i) => { if (i && solved[i] === solved[i - 1]) expect(p).toBeGreaterThan(hard.positions[i - 1]); });
    expect(hard.rows.map((r) => r.name)).toEqual(heat.rows.map((r) => r.name));
    expect(hard.flags).toEqual(heat.flags);
  });

  it('задание, на которое нет ни одного ответа, — в конце при любом порядке трудности', () => {
    const { results } = work([['Белов Пётр', 1, '011'], ['Воронова Ева', 1, '111'], ['Громов Иван', 1, '001']]);
    const gap = { ...results, taskCount: 4 };
    expect(buildHeat(gap, 'easy').positions).toEqual([3, 2, 1, 4]);
    expect(buildHeat(gap, 'hard').positions).toEqual([1, 2, 3, 4]);
  });

  it('по номерам — обычный порядок и фамилии по алфавиту', () => {
    const plain = buildHeat(CLASS.results, 'number');
    expect(plain.positions).toEqual([1, 2, 3, 4, 5, 6]);
    expect(plain.rows.map((r) => r.name)).toEqual(CLASS.results.rows.map((r) => r.name));
  });

  it('неожиданно не решил — лёгкое не вышло у того, кто справился с трудными', () => {
    expect(heat.slips.map((x) => [x.row.name, x.positions])).toEqual([['Яшина Яна', [1]]]);
    expect(flagOf(heat, byName(heat.rows, 'Яшина Яна'), 1)).toBe('slip');
    // Белов не решил трудные — это не неожиданность
    expect(flagOf(heat, byName(heat.rows, 'Белов Пётр'), 3)).toBe('');
  });

  it('решил трудное — кто справился с тем, что не вышло почти ни у кого', () => {
    expect(heat.hard).toEqual([{ position: 6, rows: [byName(heat.rows, 'Воронова Ева')] }]);
  });

  it('работу, которую все написали хорошо, не помечает', () => {
    const easy = work([
      ['Белов Пётр', 1, '011111'], ['Воронова Ева', 1, '101111'], ['Громов Иван', 1, '110111'],
      ['Дятлов Олег', 1, '111011'], ['Яшина Яна', 1, '111101'],
    ]);
    expect(buildHeat(easy.results)).toMatchObject({ slips: [], hard: [], skews: [] });
  });

  it('в маленькой группе пометок нет, а меньше трёх сдавших — нет и карты', () => {
    const few = work([['Белов Пётр', 1, '011111'], ['Воронова Ева', 1, '111111'], ['Громов Иван', 1, '110000']]);
    expect(canHeat(few.results)).toBe(true);
    expect(buildHeat(few.results).flags.size).toBe(0);
    expect(canHeat(work([['Белов Пётр', 1, '01'], ['Воронова Ева', 1, '11']]).results)).toBe(false);
  });

  it('варианты сравнивает от четырёх человек и называет большой разрыв', () => {
    const names = ['Белов', 'Воронова', 'Громов', 'Дятлов', 'Ершова', 'Жуков', 'Зимина', 'Ильин'];
    const { results } = work(names.map((n, i) => [n, i < 4 ? 1 : 2, i < 4 ? '111' : i === 4 ? '111' : '101']));
    const both = buildHeat(results);
    expect(both.variants.map((v) => [v.variant, v.count, v.pct])).toEqual([[1, 4, 100], [2, 4, 75]]);
    expect(both.skews).toEqual([{ position: 2, parts: [{ variant: 1, solved: 4, of: 4 }, { variant: 2, solved: 1, of: 4 }] }]);

    const three = work(names.slice(0, 7).map((n, i) => [n, i < 4 ? 1 : 2, i < 4 ? '111' : '101']));
    expect(buildHeat(three.results)).toMatchObject({ variants: [], skews: [] });
  });

  it('ступени цвета', () => {
    expect([10, 9, 8, 6, 3, 2, 0].map((solved) => heatLevel({ solved, of: 10 }))).toEqual([1, 1, 2, 3, 4, 5, 5]);
    expect(heatLevel({ solved: 0, of: 0 })).toBeNull();
  });

  it('работа над ошибками: задачи своего варианта и только те, кто не решил', () => {
    const { results } = work([['Белов Пётр', 1, '01'], ['Воронова Ева', 2, '_1'], ['Громов Иван', 1, '11']]);
    const selection = fixSelection(results, 1);
    expect(selection.recipients).toEqual([{ key: 's:st0', name: 'Белов Пётр' }, { key: 's:st1', name: 'Воронова Ева' }]);
    expect(selection.tasks.map((t) => [t.taskId, t.code, t.fail, t.total, t.rate, [...t.affected]])).toEqual([
      ['t1-1', 'Б1-001', 1, 2, 50, ['s:st0']], ['t2-1', 'Б1-002', 1, 1, 100, ['s:st1']],
    ]);
    expect(fixSelection(results, 2).recipients).toEqual([]);
  });
});

describe('карта на экране результатов', () => {
  beforeEach(() => {
    Object.assign(mockApi, {
      getAttemptsBySession: vi.fn(async () => CLASS.attempts),
      getSession: vi.fn(async () => ({ id: 's1', work: 'w1' })),
      getSessionsByIds: vi.fn(async () => [{ id: 's1', work: 'w1' }]),
      getAnswersForHeatmap: vi.fn(async () => CLASS.answers),
      getLessonsByMaterialId: vi.fn(async () => []),
      getResultTasks: vi.fn(async () => []), getShownTaskImages: vi.fn(async () => []), getTaskImageUrl: vi.fn(() => null),
    });
  });
  afterEach(() => { cleanup(); vi.clearAllMocks(); });

  const open = async () => {
    render(<AntApp><TeacherResultsDashboard sessionId="s1" /></AntApp>);
    fireEvent.click(await screen.findByText('Тепловая карта'));
    return screen.findByRole('table', { name: 'Тепловая карта' });
  };
  const columns = (table) => within(table).getAllByRole('button', { name: /^Задание \d+$/ }).map((b) => b.textContent);

  it('открывается без новых запросов; порядок переключается', async () => {
    const table = await open();
    expect(mockApi.getAnswersForHeatmap).toHaveBeenCalledTimes(1);
    expect(columns(table)[0]).toBe('2');
    expect(within(table).getByRole('button', { name: 'Весь класс, задание 6: решили 1 из 6' })).toHaveTextContent('17');
    fireEvent.click(screen.getByText('Сначала трудные'));
    expect(columns(table)[0]).toBe('6');
    expect(columns(table).at(-1)).toBe('2');
    fireEvent.click(screen.getByText('По номерам'));
    expect(columns(table)).toEqual(['1', '2', '3', '4', '5', '6']);
    fireEvent.click(screen.getByText('Ответы'));
    expect(screen.queryByRole('table', { name: 'Тепловая карта' })).toBeNull();
  });

  it('клетка открывает задание с учеником, стрелка ведёт по порядку карты', async () => {
    const table = await open();
    const order = columns(table);
    fireEvent.click(within(table).getByRole('button', { name: 'Яшина Яна, задание 1: ответ 94' }));
    const panel = await screen.findByRole('dialog');
    expect(within(panel).getByRole('heading', { name: 'Задание 1' })).toBeVisible();
    fireEvent.click(within(panel).getByRole('button', { name: 'Следующее задание' }));
    expect(within(panel).getByRole('heading', { name: `Задание ${order[order.indexOf('1') + 1]}` })).toBeVisible();
  });

  it('сначала трудные: стрелка в панели ведёт к следующему по лёгкости', async () => {
    const table = await open();
    fireEvent.click(screen.getByText('Сначала трудные'));
    const order = columns(table);
    fireEvent.click(within(table).getByRole('button', { name: 'Задание 6' }));
    const panel = await screen.findByRole('dialog');
    expect(within(panel).getByRole('button', { name: 'Предыдущее задание' })).toBeDisabled();
    fireEvent.click(within(panel).getByRole('button', { name: 'Следующее задание' }));
    expect(within(panel).getByRole('heading', { name: `Задание ${order[1]}` })).toBeVisible();
  });

  it('под картой — кто неожиданно не решил; работа над ошибками — только им', async () => {
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'Яшина Яна, открыть задание 1' }));
    const panel = await screen.findByRole('dialog');
    fireEvent.click(within(panel).getByRole('button', { name: 'Работа над ошибками' }));
    const { selection } = fixModal.mock.calls.at(-1)[0];
    expect(selection.recipients.map((r) => r.name)).toEqual(['Яшина Яна']);
    expect(selection.tasks.map((t) => t.taskId)).toEqual(['t1-1']);
  });

  it('подсказка показывает ответ ученика и верный', async () => {
    const table = await open();
    fireEvent.mouseOver(within(table).getByRole('button', { name: 'Яшина Яна, задание 1: ответ 94' }));
    const tip = document.querySelector('.wr-tip');
    expect(tip).toHaveTextContent('Ответ: 94, верный: 5');
    expect(tip).toHaveTextContent('Неожиданно не решил: справились 5 из 6');
  });
});
