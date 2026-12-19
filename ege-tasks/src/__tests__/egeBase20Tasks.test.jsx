// @vitest-environment jsdom
// Сторож ЕГЭ база №20 «Текстовые задачи»: ответ подставляется в условие
// задачи, составленное по числам НАПЕЧАТАННОГО текста (не по модели генератора).
import { App } from 'antd';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import TextTaskGenerator from '../components/text-tasks/TextTaskGenerator';
import { EGE_BASE_20_TYPES, WORD_PROBLEM_GROUPS, generateWordProblemVariants, makeWordProblem } from '../utils/egeBase20Tasks';
import { buildSheetMarkdown } from '../utils/sheetMarkdown';
import { parseWorkMarkdown } from '../utils/workImportFormat';
import { buildImportRows } from '../utils/workImportPlan';
import { sheetGeneratorRoute } from '../utils/sheetRegistry';

const nums = st => [...st.matchAll(/\d+(?:\u00a0\d{3})*(?:,\d+)?/g)]
  .map(m => Number(m[0].replace(/\u00a0/g, '').replace(',', '.')));
const eq = (a, b) => Math.abs(a - b) <= 1e-7 * Math.max(1, Math.abs(a), Math.abs(b));
const ORD = ['первый', 'второй', 'третий', 'четвёртый', 'пятый', 'шестой', 'седьмой', 'восьмой', 'девятый', 'десятый', 'одиннадцатый', 'двенадцатый'];
/** Длительности «за 1 час 6 минут», «за 55 минут» — в минутах, по порядку. */
const durations = st => [...st.matchAll(/за (?:(\d+) час(?:а|ов)?)?\s*(?:(\d+) минут[уы]?)?/g)]
  .filter(m => m[1] || m[2]).map(m => Number(m[1] || 0) * 60 + Number(m[2] || 0));

// Проверка: x — ответ, n — числа условия по порядку, st — текст.
const CHECK = {
  meetTime: (x, [d, v1, v2]) => eq(x * (v1 + v2), d),
  meetSpeedA: (x, [d, t, fromB]) => eq(x * t + fromB, d),
  meetDelayed: (x, [d, v1, v2]) => eq(x + v2 * (x / v1 - 1), d),
  raceTwo: (x, [D, k, h], st) => (st.includes('первым') ? eq(D / (x - k) - D / x, h) : eq(D / x - D / (x + k), h)),
  returnWithStop: (x, [d, k, s]) => eq(d / (x - k), d / x + s),
  avgThirds: (x, v) => eq(x, 3 / v.reduce((s, y) => s + 1 / y, 0)),
  avgSegments: (x, [d1, v1, d2, v2, d3, v3]) => eq(x, (d1 + d2 + d3) / (d1 / v1 + d2 / v2 + d3 / v3)),
  train: (x, [m, D, h]) => eq(D / x - D / (x + m * 60 / 1000), h),
  boatSpeed: (x, [D, h, c]) => eq(D / (x - c) - D / (x + c), h),
  boatCurrent: (x, [D, h, v]) => eq(D / (v - x) - D / (v + x), h),
  riverStop: (x, [D, c, s, T]) => eq(D / (x + c) + D / (x - c) + s, T),
  seaTrip: (x, [v1, v2]) => eq(x, 2 * v1 * v2 / (v1 + v2)),
  shipsFollow: (x, [h, k, D]) => eq(D / x - D / (x + k), h),
  lapAhead: (x, [L, v1, t]) => eq((v1 - x) * t / 60, L),
  diametric: (x, [L, delta]) => eq(delta * x / 60, L / 2),
  racers: (x, [N, L, m, t]) => { const v1 = x + L * 60 / t; return eq(N * L / x - N * L / v1, m / 60); },
  clockHands: (x, [h], st) => {
    const k = ORD.findIndex(w => st.includes(`в ${w} раз`)) + 1;
    return k > 0 && eq(6 * x, 30 * h + 0.5 * x + 360 * (k - 1));
  },
  threePumps: (x, n, st) => { const t = durations(st); return t.length === 3 && eq(1 / x, t.reduce((s, y) => s + 1 / y, 0)); },
  pairAndOne: (x, [T, G]) => eq(1 / T, 1 / G + 1 / x),
  twoPipesDiff: (x, [k, T]) => eq(1 / x + 1 / (x + k), 1 / T),
  detailsOrder: (x, n, st) => {
    const [N, h, k] = st.startsWith('Заказ') ? n : [n[1], n[2], n[0]];
    return eq(N / x - N / (x + k), h);
  },
  twoOrders: (x, [N1, h, N2, k]) => eq(N2 / (x - k) - N1 / x, h),
  workersJoin: (x, [T, t]) => eq(t / T + 2 * (x - t) / T, 1),
  dilution: (x, [V, p, W]) => eq(x, V * p / (V + W)),
  equalMix: (x, [p, q]) => eq(x, (p + q) / 2),
  alloyThird: (x, [a, b, c, m]) => x > m && eq(a * m + b * (x - m), c * x),
  alloyDifference: (x, [a, b, c, m]) => eq(a * m + b * (m + x), c * (2 * m + x)),
  stocks: (x, [q]) => eq((1 + x / 100) * (1 - x / 100), 1 - q / 100),
  deposits: (x, [S, X]) => eq(S * (1 + x / 100) ** 2 - S * (1 + x / 100), X),
  acidWater: (x, [a, b, water, c, , , strong, d]) => {
    const total = strong * 10 / (d - c); // 10 кг 50-процентного добавляют 500 «процент-кг»
    const y = total - water - x;
    return y > 0 && eq(a * x + b * y, c * total);
  },
  tunnelLast: (x, [S, a1, days]) => eq(days * (a1 + x) / 2, S),
  touristThird: (x, [a1, days, S]) => { const d = (x - a1) / 2; return eq(days * (2 * a1 + (days - 1) * d) / 2, S); },
  fenceDays: (x, [S, F]) => eq(x * F / 2, S),
  profitGrowth: (x, [y1, P, p, y2]) => eq(x, P * (1 + p / 100) ** (y2 - y1)),
};

const TYPES = Object.keys(EGE_BASE_20_TYPES);

describe('ЕГЭ база №20 · текстовые задачи', () => {
  it('у каждого типа есть проверка; группы — подтемы банка', () => {
    expect(TYPES.filter(t => !CHECK[t])).toEqual([]);
    expect(WORD_PROBLEM_GROUPS.flatMap(g => g.keys).sort()).toEqual([...TYPES].sort());
    expect(new Set(TYPES.map(t => EGE_BASE_20_TYPES[t].subtopic))).toEqual(new Set([
      'Задачи на движение по прямой', 'Задачи на движение по воде', 'Задачи на движение по окружности',
      'Задачи на совместную работу', 'Задачи на проценты, сплавы и смеси', 'Задачи на прогрессии',
    ]));
  });

  it.each(TYPES)('%s: ответ удовлетворяет условию по напечатанным числам', type => {
    const seen = new Set();
    for (let i = 0; i < 60; i++) {
      const task = makeWordProblem(type);
      expect(task, `${type}: генератор не нашёл чисел`).toBeTruthy();
      const { statement_md: st, answer } = task;
      expect(answer).toMatch(/^\d+(,\d{1,2})?$/);
      expect(st).not.toMatch(/undefined|NaN|null|Infinity/);
      expect(CHECK[type](Number(answer.replace(',', '.')), nums(st), st), `${st} → ${answer}`).toBe(true);
      // после «за / через / на» минуты — в винительном падеже
      for (const m of st.matchAll(/(?:за|через|на) (\d+) (минута|минуту|минуты|минут)\b/g)) {
        const k = Number(m[1]), m10 = k % 10, m100 = k % 100;
        const form = m10 === 1 && m100 !== 11 ? 'минуту' : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? 'минуты' : 'минут';
        expect(m[2], st).toBe(form);
      }
      seen.add(st);
    }
    expect(seen.size).toBeGreaterThanOrEqual(EGE_BASE_20_TYPES[type].maxTasks ? 6 : 25);
  });

  it('лист: все варианты одного порядка типов, без повторов', () => {
    const variants = generateWordProblemVariants({
      categories: Object.fromEntries(TYPES.map(t => [t, true])), questionsCount: TYPES.length, variantsCount: 4,
    });
    for (const tasks of variants) expect(tasks.map(t => t.cat)).toEqual(variants[0].map(t => t.cat));
    expect(new Set(variants.flat().map(t => t.statement_md)).size).toBe(4 * TYPES.length);
  });

  it('потолок для сюжетов с малым числом заданий даёт понятную ошибку', () => {
    expect(() => generateWordProblemVariants({ categories: { stocks: true }, questionsCount: 5, variantsCount: 4 }))
      .toThrow(/до 8 разных задач/);
  });

  it('возвращается через импорт работы в тему №20 с подтемами банка', () => {
    const tasksData = generateWordProblemVariants({ categories: { boatSpeed: true, alloyThird: true, fenceDays: true }, questionsCount: 3, variantsCount: 1 });
    const topic = { id: 'topic20', title: 'ЕГЭ-База. №20 Текстовые задачи', exam_type: 'ege_base' };
    const subtopics = ['Задачи на движение по воде', 'Задачи на проценты, сплавы и смеси', 'Задачи на прогрессии']
      .map((name, i) => ({ id: `s${i}`, name, topic: topic.id }));
    const parsed = parseWorkMarkdown(buildSheetMarkdown({ generator: 'word_problems', tasksData }, { format: 'work' }));
    expect(parsed.errors).toEqual([]);
    const rows = buildImportRows(parsed, { topics: [topic], subtopics });
    expect(rows.map(r => r.subtopicId)).toEqual(['s0', 's1', 's2']);
    expect(rows.map(({ task }) => task.answer)).toEqual(tasksData[0].map(t => t.answer));
  });

  it('экран: шесть групп, формирование и экспорт с темой №20', async () => {
    render(
      <MemoryRouter initialEntries={[sheetGeneratorRoute('word_problems')]}>
        <App><TextTaskGenerator generator="word_problems" examNumber={20} /></App>
      </MemoryRouter>,
    );
    expect(screen.getByText('Движение по окружности')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Встречное движение: время встречи' })).toBeChecked();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Три насоса вместе' }));
    fireEvent.click(screen.getByRole('button', { name: /Сформировать/ }));
    fireEvent.click(screen.getByRole('button', { name: /Экспорт .md/ }));
    const md = within(await screen.findByRole('dialog')).getByRole('textbox').value;
    expect(md).toContain('тема: ЕГЭ-База. №20 Текстовые задачи');
    expect(md).toContain('подтема: Задачи на совместную работу');
  });
});
