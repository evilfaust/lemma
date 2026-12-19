// @vitest-environment jsdom
// Сторож ЕГЭ база №9 «Квадратная решётка»: площадь фигуры из НАПЕЧАТАННОГО
// блока ```planim считается по формуле Пика (узлы внутри и на границе) —
// независимо от формулы шнурка в генераторе; вид фигуры сверяется с типом.
import { App } from 'antd';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import TextTaskGenerator from '../components/text-tasks/TextTaskGenerator';
import { EGE_BASE_9_TYPES, GRID_AREA_GROUPS, generateGridAreaVariants, makeGridAreaTask } from '../utils/egeBase9Tasks';
import { parsePlanimBlock, planimSvgFromSpec } from '../utils/planim';
import { buildSheetMarkdown } from '../utils/sheetMarkdown';
import { parseWorkMarkdown } from '../utils/workImportFormat';
import { buildImportRows } from '../utils/workImportPlan';
import { sheetGeneratorRoute } from '../utils/sheetRegistry';

const gcd = (a, b) => (b ? gcd(b, a % b) : Math.abs(a));

/** Вершины многоугольника из блока: точки «X = (x; y)» в порядке команды «многоугольник». */
function figureOf(statement) {
  const spec = statement.split('```planim\n')[1].split('\n```')[0];
  const points = Object.fromEntries([...spec.matchAll(/^([A-Z]) = \((-?\d+); (-?\d+)\)$/gm)].map(m => [m[1], [Number(m[2]), Number(m[3])]]));
  const order = spec.match(/^многоугольник ([A-Z]+)$/m)[1];
  return { spec, poly: [...order].map(name => points[name]) };
}

/** Точка внутри многоугольника (луч вправо; на границе — не внутри). */
function inside([x, y], poly) {
  let hit = false;
  for (let i = 0; i < poly.length; i++) {
    const [x1, y1] = poly[i], [x2, y2] = poly[(i + 1) % poly.length];
    if ((y1 > y) !== (y2 > y) && x < x1 + (y - y1) * (x2 - x1) / (y2 - y1)) hit = !hit;
  }
  return hit;
}
const onBoundary = ([x, y], poly) => poly.some((a, i) => {
  const b = poly[(i + 1) % poly.length];
  return (b[0] - a[0]) * (y - a[1]) === (b[1] - a[1]) * (x - a[0])
    && x >= Math.min(a[0], b[0]) && x <= Math.max(a[0], b[0]) && y >= Math.min(a[1], b[1]) && y <= Math.max(a[1], b[1]);
});
/** Формула Пика: S = I + B/2 − 1. */
function pickArea(poly) {
  const B = poly.reduce((s, a, i) => { const b = poly[(i + 1) % poly.length]; return s + gcd(b[0] - a[0], b[1] - a[1]); }, 0);
  let I = 0;
  const xs = poly.map(p => p[0]), ys = poly.map(p => p[1]);
  for (let x = Math.min(...xs); x <= Math.max(...xs); x++) for (let y = Math.min(...ys); y <= Math.max(...ys); y++) {
    if (!onBoundary([x, y], poly) && inside([x, y], poly)) I++;
  }
  return I + B / 2 - 1;
}

const vec = (a, b) => [b[0] - a[0], b[1] - a[1]];
const parallel = (u, v) => u[0] * v[1] - u[1] * v[0] === 0;
const len2 = u => u[0] ** 2 + u[1] ** 2;
const sides = poly => poly.map((p, i) => vec(p, poly[(i + 1) % poly.length]));
const axis = u => u[0] === 0 || u[1] === 0;
const convex = poly => {
  const s = poly.map((p, i) => Math.sign(sides(poly)[i][0] * sides(poly)[(i + 1) % poly.length][1] - sides(poly)[i][1] * sides(poly)[(i + 1) % poly.length][0]));
  return s.every(x => x === s[0]);
};

// Каким должен быть многоугольник каждого типа.
const SHAPE = {
  triRight: p => p.length === 3 && sides(p).filter(axis).length === 2,
  triBase: p => p.length === 3 && sides(p).filter(axis).length === 1,
  triGeneral: p => p.length === 3 && sides(p).every(s => !axis(s)),
  trapHorizontal: p => { const s = sides(p); return p.length === 4 && parallel(s[0], s[2]) !== parallel(s[1], s[3]) && axis(s[0]); },
  trapSlanted: p => { const s = sides(p); return p.length === 4 && parallel(s[0], s[2]) !== parallel(s[1], s[3]); },
  rhombusAxis: p => { const s = sides(p); return p.length === 4 && s.every(x => len2(x) === len2(s[0])) && axis(vec(p[0], p[2])) && axis(vec(p[1], p[3])); },
  rhombusSlanted: p => { const s = sides(p); return p.length === 4 && s.every(x => len2(x) === len2(s[0])) && s[0][0] * s[1][0] + s[0][1] * s[1][1] !== 0; },
  parallelogram: p => { const s = sides(p); return p.length === 4 && parallel(s[0], s[2]) && parallel(s[1], s[3]) && s[0][0] * s[1][0] + s[0][1] * s[1][1] !== 0; },
  quadGeneral: p => { const s = sides(p); return p.length === 4 && convex(p) && !parallel(s[0], s[2]) && !parallel(s[1], s[3]); },
  quadConcave: p => p.length === 4 && !convex(p),
  planOrthogonal: p => p.length >= 6 && sides(p).every(axis),
  planLattice: p => p.length >= 5 && convex(p),
};

const TYPES = Object.keys(EGE_BASE_9_TYPES);

describe('ЕГЭ база №9 · площади на клетчатой бумаге', () => {
  it('у каждого типа есть проверка формы; группы — подтемы банка', () => {
    expect(TYPES.filter(t => !SHAPE[t])).toEqual([]);
    expect(GRID_AREA_GROUPS.flatMap(g => g.keys).sort()).toEqual([...TYPES].sort());
    expect(new Set(TYPES.map(t => EGE_BASE_9_TYPES[t].subtopic))).toEqual(new Set([
      'Треугольник', 'Трапеция', 'Ромб', 'Произвольный четырехугольник', 'План местности',
    ]));
  });

  it.each(TYPES)('%s: площадь по Пику сходится с ответом, фигура нужного вида, чертёж без ошибок', type => {
    const seen = new Set();
    for (let i = 0; i < 50; i++) {
      const task = makeGridAreaTask(type);
      expect(task).toBeTruthy();
      const { spec, poly } = figureOf(task.statement_md);
      expect(SHAPE[type](poly), `${type}: ${JSON.stringify(poly)}`).toBe(true);
      const cell = Number(task.statement_md.match(/квадрат (\d+) м × \1 м/)?.[1] ?? 1);
      expect(task.answer).toMatch(/^\d+(,5)?$/);
      expect(Number(task.answer.replace(',', '.'))).toBe(pickArea(poly) * cell * cell);
      // в окне чертежа и без букв вершин (на экзамене их нет)
      expect(poly.every(([x, y]) => x >= 0 && x <= 10 && y >= 0 && y <= 8)).toBe(true);
      expect(parsePlanimBlock(spec).errors).toEqual([]);
      const svg = planimSvgFromSpec(spec, { maxWidth: 300 });
      expect(svg).not.toContain('stereo-svg-errors');
      expect(svg).not.toContain('<text');
      seen.add(task.statement_md);
    }
    expect(seen.size).toBeGreaterThanOrEqual(30);
  });

  it('лист: все варианты одного порядка типов, без повторов', () => {
    const variants = generateGridAreaVariants({
      categories: Object.fromEntries(TYPES.map(t => [t, true])), questionsCount: TYPES.length, variantsCount: 4,
    });
    for (const tasks of variants) expect(tasks.map(t => t.cat)).toEqual(variants[0].map(t => t.cat));
    expect(new Set(variants.flat().map(t => t.statement_md)).size).toBe(4 * TYPES.length);
  });

  it('возвращается через импорт работы в тему №9 вместе с чертежом', () => {
    const tasksData = generateGridAreaVariants({ categories: { triGeneral: true, planOrthogonal: true }, questionsCount: 2, variantsCount: 1 });
    const topic = { id: 'topic9', title: 'ЕГЭ-База. №9 Задачи на квадратной решетке', exam_type: 'ege_base' };
    const subtopics = [{ id: 'tri', name: 'Треугольник', topic: topic.id }, { id: 'plan', name: 'План местности', topic: topic.id }];
    const parsed = parseWorkMarkdown(buildSheetMarkdown({ generator: 'grid_area', tasksData }, { format: 'work' }));
    expect(parsed.errors).toEqual([]);
    const rows = buildImportRows(parsed, { topics: [topic], subtopics });
    expect(rows.map(r => r.subtopicId)).toEqual(['tri', 'plan']);
    expect(rows.every(({ task }) => task.statement_md.includes('```planim') && task.statement_md.includes('сетка'))).toBe(true);
    expect(rows.map(({ task }) => task.answer)).toEqual(tasksData[0].map(t => t.answer));
  });

  it('экран: группы, формирование и чертёж на листе', async () => {
    const { container } = render(
      <MemoryRouter initialEntries={[sheetGeneratorRoute('grid_area')]}>
        <App><TextTaskGenerator generator="grid_area" examNumber={9} /></App>
      </MemoryRouter>,
    );
    expect(screen.getByText('План местности')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Прямоугольный треугольник' })).toBeChecked();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Участок из прямоугольников' }));
    fireEvent.click(screen.getByRole('button', { name: /Сформировать/ }));
    expect(container.querySelector('.ps-page .planim-svg')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Экспорт .md/ }));
    const md = within(await screen.findByRole('dialog')).getByRole('textbox').value;
    expect(md).toContain('тема: ЕГЭ-База. №9 Задачи на квадратной решетке');
    expect(md).toContain('подтема: План местности');
  });
});
