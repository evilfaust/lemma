// @vitest-environment jsdom
// Сторож ЕГЭ база №15 «Проценты и доли»: ответ каждого задания пересчитывается
// по числам НАПЕЧАТАННОГО условия (своими формулами, не генератора).
import { App } from 'antd';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import TextTaskGenerator from '../components/text-tasks/TextTaskGenerator';
import { EGE_BASE_15_TYPES, PERCENT_GROUPS, generatePercentVariants, makePercentTask } from '../utils/egeBase15Tasks';
import { buildSheetMarkdown } from '../utils/sheetMarkdown';
import { parseWorkMarkdown } from '../utils/workImportFormat';
import { buildImportRows } from '../utils/workImportPlan';
import { sheetGeneratorRoute } from '../utils/sheetRegistry';

const numbers = st => [...st.matchAll(/\d+(?:\u00a0\d{3})*(?:,\d+)?/g)]
  .map(m => Number(m[0].replace(/\u00a0/g, '').replace(',', '.')));
const floor = x => Math.floor(x + 1e-9);

// Независимые решения: n — числа условия по порядку, st — текст.
const SOLVE = {
  percentOf: ([p, n]) => n * p / 100,
  wholeByPart: ([part, p]) => part / p * 100,
  partPercent: ([price, paid]) => (price - paid) / price * 100,
  raise: (n, st) => { const [price, p] = st.includes('1 кг') ? [n[1], n[2]] : n; return price * (1 + p / 100); },
  raiseTwice: ([, price, p, q]) => price * (1 + p / 100) * (1 + q / 100),
  discountTwice: ([p, q, price]) => price * (1 - p / 100) * (1 - q / 100),
  upThenDown: ([p, q, price]) => price * (1 + p / 100) * (1 - q / 100),
  priceBefore: ([p, after], st) => after / (1 + (st.includes('повышена') ? p : -p) / 100),
  changePercent: ([before, after]) => Math.abs(after - before) / before * 100,
  ratioPercentChange: ([k]) => Math.abs(k - 1) * 100,
  ndflNet: ([tax, salary]) => salary * (1 - tax / 100),
  ndflGross: ([tax, net]) => net / (1 - tax / 100),
  roses: ([fee, tax, price]) => floor(fee * (1 - tax / 100) / price),
  maxItems: ([price, money, p], st) => floor(money / (price * (1 + (st.includes('повышения') ? p : -p) / 100))),
  bulkDiscount: ([price, n, threshold, p]) => (n > threshold ? n * price * (1 - p / 100) : NaN),
  tickets: ([adult, p, kids, adults]) => adults * adult + kids * adult * p / 100,
  wholesale: ([retail, p, money]) => floor(money / (retail / (1 + p / 100))),
  boysGirls: ([g, diff], st) => {
    const total = diff / ((2 * g - 100) / 100);
    return st.includes('всего учащихся, если') ? total : total * g / 100;
  },
  ratioSplit: (n, st) => {
    const [total, a, b] = st.includes('голосовании') ? n : [n[2], n[0], n[1]];
    return total * b / (a + b);
  },
  ratioDifference: ([a, b, diff]) => b * diff / (b - a),
  ratioPercent: ([a, b], st) => (st.endsWith('лиственные?') ? b : a) / (a + b) * 100,
  pills: ([mass, p, dose, weight]) => weight * dose / (mass * p / 100),
};

const rubleForm = n => {
  if (!Number.isInteger(n)) return 'рубля';
  const m10 = n % 10, m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return 'рубль';
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return 'рубля';
  return 'рублей';
};

const TYPES = Object.keys(EGE_BASE_15_TYPES);

describe('ЕГЭ база №15 · проценты и доли', () => {
  it('у каждого типа есть независимая проверка; группы покрывают все типы', () => {
    expect(TYPES.filter(t => !SOLVE[t])).toEqual([]);
    expect(PERCENT_GROUPS.flatMap(g => g.keys).sort()).toEqual([...TYPES].sort());
    expect(new Set(TYPES.map(t => EGE_BASE_15_TYPES[t].subtopic))).toEqual(new Set(['Проценты, округление']));
  });

  it.each(TYPES)('%s: ответ сходится с напечатанными числами, рубли склонены верно', type => {
    const statements = new Set();
    for (let i = 0; i < 80; i++) {
      const task = makePercentTask(type);
      expect(task, `${type}: генератор не нашёл чисел`).toBeTruthy();
      const { statement_md: st, answer } = task;
      expect(answer).toMatch(/^\d+(,\d{1,2})?$/);
      expect(st).not.toMatch(/undefined|NaN|null|\$/);
      const expected = SOLVE[type](numbers(st), st);
      expect(Math.abs(Number(answer.replace(',', '.')) - expected), `${st} → ${answer}`).toBeLessThan(1e-9);
      for (const m of st.matchAll(/(\d+(?:\u00a0\d{3})*(?:,\d+)?) (рубль|рубля|рублей)(?! за)/g)) {
        const n = Number(m[1].replace(/\u00a0/g, '').replace(',', '.'));
        expect(m[2], st).toBe(rubleForm(n));
      }
      statements.add(st);
    }
    expect(statements.size).toBeGreaterThanOrEqual(40);
  });

  it('лист: все варианты одного порядка типов, без повторов условий', () => {
    const variants = generatePercentVariants({
      categories: Object.fromEntries(TYPES.map(t => [t, true])), questionsCount: TYPES.length, variantsCount: 5,
    });
    for (const tasks of variants) expect(tasks.map(t => t.cat)).toEqual(variants[0].map(t => t.cat));
    expect(new Set(variants.flat().map(t => t.statement_md)).size).toBe(5 * TYPES.length);
  });

  it('возвращается через импорт работы в тему №15 с подтемой банка', () => {
    const tasksData = generatePercentVariants({ categories: { raise: true, boysGirls: true }, questionsCount: 2, variantsCount: 1 });
    const topic = { id: 'topic15', title: 'ЕГЭ-База. №15 Простейшие текстовые задачи', exam_type: 'ege_base' };
    const subtopics = [{ id: 'pct', name: 'Проценты, округление', topic: topic.id }];
    const parsed = parseWorkMarkdown(buildSheetMarkdown({ generator: 'percent_calc', tasksData }, { format: 'work' }));
    expect(parsed.errors).toEqual([]);
    const rows = buildImportRows(parsed, { topics: [topic], subtopics });
    expect(rows.map(r => [r.topicId, r.subtopicId])).toEqual([['topic15', 'pct'], ['topic15', 'pct']]);
    expect(rows.map(({ task }) => task.answer)).toEqual(tasksData[0].map(t => t.answer));
  });

  it('экран: группы типов, формирование и экспорт с темой №15', async () => {
    render(
      <MemoryRouter initialEntries={[sheetGeneratorRoute('percent_calc')]}>
        <App><TextTaskGenerator generator="percent_calc" examNumber={15} /></App>
      </MemoryRouter>,
    );
    expect(screen.getByText('Повышение и снижение цены')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Процент от числа' })).toBeChecked();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Два снижения подряд' }));
    fireEvent.click(screen.getByRole('button', { name: /Сформировать/ }));
    fireEvent.click(screen.getByRole('button', { name: /Экспорт .md/ }));
    const md = within(await screen.findByRole('dialog')).getByRole('textbox').value;
    expect(md).toContain('тема: ЕГЭ-База. №15 Простейшие текстовые задачи');
    expect(md).toContain('подтема: Проценты, округление');
  });
});
