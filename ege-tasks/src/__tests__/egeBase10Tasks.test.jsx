// @vitest-environment jsdom
// Сторож ЕГЭ база №10 «Прикладная геометрия»: ответ пересчитывается по
// числам НАПЕЧАТАННОГО условия своими формулами.
import { App } from 'antd';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import TextTaskGenerator from '../components/text-tasks/TextTaskGenerator';
import { APPLIED_GEOMETRY_GROUPS, EGE_BASE_10_TYPES, generateAppliedGeometryVariants, makeAppliedGeometryTask } from '../utils/egeBase10Tasks';
import { buildSheetMarkdown } from '../utils/sheetMarkdown';
import { parseWorkMarkdown } from '../utils/workImportFormat';
import { buildImportRows } from '../utils/workImportPlan';
import { sheetGeneratorRoute } from '../utils/sheetRegistry';

const nums = st => [...st.replace(/\u00a0/g, '').matchAll(/\d+(?:,\d+)?/g)].map(m => Number(m[0].replace(',', '.')));
const leg = (h, a) => Math.sqrt(h * h - a * a);
const WORD_HOURS = { двенадцать: 0, час: 1, два: 2, три: 3, четыре: 4, пять: 5, шесть: 6, семь: 7, восемь: 8, девять: 9, десять: 10, одиннадцать: 11 };

const SOLVE = {
  mapScale: ([km, cm]) => km * cm,
  wellSweep: ([s, l, rise]) => rise * l / s,
  spokesAngle: ([n]) => 360 / n,
  spokesCount: ([angle]) => 360 / angle,
  clockAngle: (n, st) => {
    const h = n.length ? n[0] % 12 : WORD_HOURS[st.match(/ в (\S+)/)[1]];
    const a = 30 * h;
    return Math.min(a, 360 - a);
  },
  railing: ([h1, h2]) => (h1 + h2) / 2,
  wireLength: ([pole, attach, dist]) => Math.hypot(dist, pole - attach),
  poleHeight: ([wire, attach, dist]) => attach + leg(wire, dist),
  slide: ([h]) => h / 2,
  shadowPerson: ([d, H, s]) => H * s / (d + s),
  shadowLamp: ([p, d, s]) => p * (d + s) / s,
  shadowDistance: ([p, s, H]) => s * H / p - s,
  fireLadder: ([len, x]) => leg(len, x),
  electrician: ([p, bulb, ladder]) => leg(ladder, bulb - p),
  tvScreen: ([d, other]) => leg(d, other),
  fenceGate: ([a, b, gate]) => 2 * (a + b) - gate,
  fenceSea: ([a, b]) => Math.max(a, b) + 2 * Math.min(a, b),
  fenceDivide: ([a, b]) => 2 * (a + b) + Math.min(a, b),
  parquet: ([a, b, c, d]) => a * b * 10000 / (c * d),
  roomPlan: ([plan, w, l]) => Math.abs(w * l - plan),
  plotRect: ([a, b, c, d]) => a * b - c * d,
  plotSquare: ([a, c, d]) => a * a - c * d,
};

const TYPES = Object.keys(EGE_BASE_10_TYPES);

describe('ЕГЭ база №10 · прикладная геометрия', () => {
  it('у каждого типа есть пересчёт; группы — подтемы банка', () => {
    expect(TYPES.filter(t => !SOLVE[t])).toEqual([]);
    expect(APPLIED_GEOMETRY_GROUPS.flatMap(g => g.keys).sort()).toEqual([...TYPES].sort());
    expect(new Set(TYPES.map(t => EGE_BASE_10_TYPES[t].subtopic))).toEqual(new Set([
      'Разные задачи', 'Окружность', 'Трапеция', 'Треугольник', 'Прямоугольник', 'Квадрат',
    ]));
  });

  it.each(TYPES)('%s: ответ сходится с напечатанными числами', type => {
    const seen = new Set();
    for (let i = 0; i < 60; i++) {
      const task = makeAppliedGeometryTask(type);
      expect(task).toBeTruthy();
      const { statement_md: st, answer } = task;
      expect(answer).toMatch(/^\d+(,\d{1,2})?$/);
      expect(st).not.toMatch(/undefined|NaN|null/);
      const expected = SOLVE[type](nums(st), st);
      expect(Math.abs(Number(answer.replace(',', '.')) - expected), `${st} → ${answer}`).toBeLessThan(1e-7);
      seen.add(st);
    }
    expect(seen.size).toBeGreaterThanOrEqual(EGE_BASE_10_TYPES[type].maxTasks ? 8 : 24);
  });

  it('лист: все варианты одного порядка типов, без повторов', () => {
    const variants = generateAppliedGeometryVariants({
      categories: Object.fromEntries(TYPES.map(t => [t, true])), questionsCount: TYPES.length, variantsCount: 3,
    });
    for (const tasks of variants) expect(tasks.map(t => t.cat)).toEqual(variants[0].map(t => t.cat));
    expect(new Set(variants.flat().map(t => t.statement_md)).size).toBe(3 * TYPES.length);
  });

  it('возвращается через импорт работы в тему №10 с подтемами банка', () => {
    const tasksData = generateAppliedGeometryVariants({ categories: { mapScale: true, shadowLamp: true, plotSquare: true }, questionsCount: 3, variantsCount: 1 });
    const topic = { id: 'topic10', title: 'ЕГЭ-База. №10 Прикладная геометрия', exam_type: 'ege_base' };
    const subtopics = ['Разные задачи', 'Треугольник', 'Квадрат'].map((name, i) => ({ id: `s${i}`, name, topic: topic.id }));
    const parsed = parseWorkMarkdown(buildSheetMarkdown({ generator: 'applied_geometry', tasksData }, { format: 'work' }));
    expect(parsed.errors).toEqual([]);
    const rows = buildImportRows(parsed, { topics: [topic], subtopics });
    expect(rows.map(r => r.subtopicId)).toEqual(['s0', 's1', 's2']);
    expect(rows.map(({ task }) => task.answer)).toEqual(tasksData[0].map(t => t.answer));
  });

  it('экран: группы, формирование и экспорт с темой №10', async () => {
    render(
      <MemoryRouter initialEntries={[sheetGeneratorRoute('applied_geometry')]}>
        <App><TextTaskGenerator generator="applied_geometry" examNumber={10} /></App>
      </MemoryRouter>,
    );
    expect(screen.getByText('Прямоугольник')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Тень от фонаря: высота фонаря' }));
    fireEvent.click(screen.getByRole('button', { name: /Сформировать/ }));
    fireEvent.click(screen.getByRole('button', { name: /Экспорт .md/ }));
    const md = within(await screen.findByRole('dialog')).getByRole('textbox').value;
    expect(md).toContain('тема: ЕГЭ-База. №10 Прикладная геометрия');
    expect(md).toContain('подтема: Треугольник');
  });
});
