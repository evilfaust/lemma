// @vitest-environment jsdom
// Сторож ЕГЭ база №12 «Планиметрия»: ответ пересчитывается по числам
// НАПЕЧАТАННОГО условия своими формулами (угол в правильном многоугольнике —
// через координаты вершин, а не через дуги, как в генераторе).
import { App } from 'antd';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import katex from 'katex';
import { describe, expect, it } from 'vitest';
import TextTaskGenerator from '../components/text-tasks/TextTaskGenerator';
import { EGE_BASE_12_TYPES, PLANIMETRY_GROUPS, generatePlanimetryVariants, makePlanimetryTask } from '../utils/egeBase12Tasks';
import { buildSheetMarkdown } from '../utils/sheetMarkdown';
import { parseWorkMarkdown } from '../utils/workImportFormat';
import { buildImportRows } from '../utils/workImportPlan';
import { sheetGeneratorRoute } from '../utils/sheetRegistry';
import { parsePlanimBlock, planimSvgFromSpec } from '../utils/planim';

/** Текст условия без чертежа: числа и буквы берём только из слов задачи. */
const textOf = st => st.split('\n\n```planim')[0];
/** Числа условия по порядку; «3\sqrt{41}» — одним числом. */
function nums(st) {
  const text = textOf(st).replace(/\{,\}/g, ',')
    .replace(/(\d*)\\sqrt\{(\d+)\}/g, (_, k, n) => String((Number(k || 1) * Math.sqrt(Number(n))).toFixed(12)).replace('.', ','));
  return [...text.matchAll(/\d+(?:,\d+)?/g)].map(m => Number(m[0].replace(',', '.')));
}
const rad = d => d * Math.PI / 180;
const eq = (a, b) => Math.abs(a - b) <= 1e-7 * Math.max(1, Math.abs(b));
const leg = (h, a) => Math.sqrt(h * h - a * a);

const SOLVE = {
  rightTrig: (n, st) => {
    let BC, AC, AB;
    if (st.includes('гипотенуза')) {
      const name = st.match(/катет \$(AC|BC) =/)[1];
      AB = n[0];
      [AC, BC] = name === 'AC' ? [n[1], leg(n[0], n[1])] : [leg(n[0], n[1]), n[1]];
    } else { [BC, AC] = n; AB = Math.hypot(BC, AC); }
    const [, fn, at] = st.match(/\\(sin|cos|operatorname\{tg\}) ([AB])\$\.$/);
    const opp = at === 'A' ? BC : AC, adj = at === 'A' ? AC : BC;
    return fn === 'sin' ? opp / AB : fn === 'cos' ? adj / AB : opp / adj;
  },
  rightByTrig: ([, v, s], st) => (st.includes('\\cos') ? s / v : st.includes('\\sin') ? s * v : s / v),
  heightSegment: ([, c, AC]) => AC * c,
  exterior30: ([ext, AC], st) => {
    const B = st.includes('вершине $B$') ? 180 - ext : 90 - (180 - ext);
    return AC / Math.sin(rad(B));
  },
  isoscelesArea: ([AB, AC], st) => { const h = leg(AB, AC / 2); return st.includes('площадь') ? AC / 2 * h : h; },
  isoscelesMedianArea: ([BM, S]) => Math.hypot(BM, S / BM),
  cosineLaw: ([a, b, ext]) => Math.sqrt(a * a + b * b - 2 * a * b * Math.cos(rad(180 - ext))),
  bisectorAngles: ([ALC, B]) => 180 - 2 * (ALC - B) - B,
  heightBisector: ([A]) => Math.abs(A - 45),
  midline: ([BK, BC]) => leg(BC, BK),
  areaRatioMedian: ([p, q, S]) => S / (p / q) * 2,
  rightAreaRoot: ([c, a]) => a * leg(c, a) / 2,
  isoscelesHeight30: ([AC, angle]) => AC * Math.sin(rad(angle)),
  trapezoid150: ([a, b, l, angle]) => (a + b) / 2 * l * Math.sin(rad(angle)),
  parallelogramThird: ([x], st) => (st.includes('Найдите $BK$') ? x / 3 : 3 * x),
  rectangleTan: ([S, AB]) => AB / (S / AB),
  rhombusTan: ([AC, side]) => leg(side, AC / 2) / (AC / 2),
  rhombus60: ([, P]) => P / 4,
  rhombusArea30: ([s, angle]) => s * s * Math.sin(rad(angle)),
  isoTrapezoidDiagonal: ([a, b, c]) => { const p = (b - a) / 2; return Math.hypot(leg(c, p), a + p); },
  isoTrapezoidTan: ([a, b, h]) => h / ((b - a) / 2),
  rightTrapezoidMidline: ([, AB, BC, CD]) => (BC + BC - leg(CD, AB)) / 2,
  parallelogramHeights: ([p, q, h]) => h * p / q,
  rhombusDiagonal: ([s, AC]) => 2 * leg(s, AC / 2),
  isoTrapezoidAngles: ([BDA, BDC]) => 180 - (BDA + BDC) - BDA,
  squareRhombus: ([angle, Sq]) => Sq * Math.sin(rad(angle)),
  inscribedQuad: ([ABC, x], st) => ABC - x,
  diameters: ([x], st) => (st.includes('Найдите угол $AOD$') ? 180 - 2 * x : (180 - x) / 2),
  diameterCos: ([R, AC]) => AC / (2 * R),
  diameter120: ([, AC]) => 2 * AC,
  diameterOppositeSides: ([DBA]) => 90 - DBA,
  chordDiameter: ([MB, HB]) => {
    // R² = MH² + (R − HB)², MH² = MB² − HB² — решаем численно
    const f = R => R * R - (MB * MB - HB * HB) - (R - HB) ** 2;
    let lo = 0, hi = 1e4;
    for (let i = 0; i < 200; i++) { const mid = (lo + hi) / 2; if (f(mid) > 0) hi = mid; else lo = mid; }
    return lo;
  },
  kiteAngle: ([B, D]) => (360 - B - D) / 2,
  regularPolygonAngle: (n, st) => {
    const [, letters, angle] = st.match(/^\$([A-L]+)\$ — правильный .*угол \$([A-L]{3})\$/);
    const count = letters.length;
    const pt = ch => { const i = letters.indexOf(ch); return [Math.cos(2 * Math.PI * i / count), Math.sin(2 * Math.PI * i / count)]; };
    const [P, V, Q] = [...angle].map(pt);
    const u = [P[0] - V[0], P[1] - V[1]], w = [Q[0] - V[0], Q[1] - V[1]];
    return Math.acos((u[0] * w[0] + u[1] * w[1]) / Math.hypot(...u) / Math.hypot(...w)) * 180 / Math.PI;
  },
};

const TYPES = Object.keys(EGE_BASE_12_TYPES);

describe('ЕГЭ база №12 · планиметрия', () => {
  it('у каждого типа есть пересчёт; группы — подтемы банка', () => {
    expect(TYPES.filter(t => !SOLVE[t])).toEqual([]);
    expect(PLANIMETRY_GROUPS.flatMap(g => g.keys).sort()).toEqual([...TYPES].sort());
    expect(new Set(TYPES.map(t => EGE_BASE_12_TYPES[t].subtopic))).toEqual(new Set([
      'Треугольники и их элементы', 'Четырёхугольники и их элементы', 'Окружность', 'Многоугольники',
    ]));
  });

  it.each(TYPES)('%s: ответ сходится с напечатанными данными, формулы KaTeX', type => {
    const seen = new Set();
    for (let i = 0; i < 60; i++) {
      const task = makePlanimetryTask(type);
      expect(task).toBeTruthy();
      const { statement_md: st, answer } = task;
      expect(answer).toMatch(/^\d+(,\d{1,2})?$/);
      expect(st).not.toMatch(/undefined|NaN|\$\$/);
      expect(eq(Number(answer.replace(',', '.')), SOLVE[type](nums(st), textOf(st))), `${st} → ${answer}`).toBe(true);
      for (const m of st.matchAll(/\$([^$]+)\$/g)) {
        expect(() => katex.renderToString(m[1], { throwOnError: true, strict: 'error' }), m[1]).not.toThrow();
      }
      seen.add(st);
    }
    expect(seen.size).toBeGreaterThanOrEqual(EGE_BASE_12_TYPES[type].maxTasks ? 10 : 18);
  });

  // Сколько «?» на чертеже: искомый отрезок или угол (у тригонометрии, площадей — ни одного).
  const MARKS = {
    rightTrig: 0, rightByTrig: 1, heightSegment: 1, exterior30: 1, isoscelesMedianArea: 1, cosineLaw: 1,
    bisectorAngles: 1, heightBisector: 1, midline: 1, areaRatioMedian: 0, rightAreaRoot: 0, isoscelesHeight30: 1,
    trapezoid150: 0, parallelogramThird: 1, rectangleTan: 0, rhombusTan: 0, rhombus60: 1, rhombusArea30: 0,
    isoTrapezoidDiagonal: 1, isoTrapezoidTan: 0, rightTrapezoidMidline: 1, parallelogramHeights: 1,
    rhombusDiagonal: 1, isoTrapezoidAngles: 1, squareRhombus: 0, inscribedQuad: 1, diameters: 1,
    diameterCos: 0, diameter120: 1, diameterOppositeSides: 1, chordDiameter: 1, kiteAngle: 1, regularPolygonAngle: 1,
    isoscelesArea: st => (st.includes('медианы') ? 1 : 0),
  };
  it.each(TYPES)('%s: чертёж — буквы из условия, данные из условия, искомое «?»', type => {
    expect(Object.keys(MARKS)).toContain(type);
    for (let i = 0; i < 40; i++) {
      const { statement_md: st } = makePlanimetryTask(type);
      const block = st.match(/```planim\n([\s\S]*?)\n```/);
      expect(block, st).toBeTruthy();
      const spec = block[1];
      expect(parsePlanimBlock(spec).errors).toEqual([]);
      expect(planimSvgFromSpec(spec, { maxWidth: 300 })).not.toContain('stereo-svg-errors');
      const text = textOf(st);
      const labels = [];
      for (const line of spec.split('\n')) {
        const m = /^(длина|угол) \S+(?: (.*))?$/.exec(line);
        if (!m) continue;
        const words = (m[2] || '').replace(/@\(.*\)\s*$/, '').trim().split(/\s+/).filter(Boolean);
        if (m[1] === 'угол' && /^[123]$/.test(words[0])) words.shift();
        if (words.length) labels.push(words.join(' '));
      }
      const marks = typeof MARKS[type] === 'function' ? MARKS[type](text) : MARKS[type];
      expect(labels.filter(l => l === '?'), spec).toHaveLength(marks);
      for (const l of labels.filter(l => l !== '?')) expect(text, `подпись «${l}»`).toContain(l);
      // видимые буквы — только те, что есть в условии
      const defined = [...spec.matchAll(/^([A-Z]) (?:=|на) /gm)].map(x => x[1]);
      const hidden = new Set([...spec.matchAll(/^скрыть ([A-Z]+)$/gm)].flatMap(x => [...x[1]]));
      const inText = new Set([...text.matchAll(/\$([^$]+)\$/g)].flatMap(x => x[1].match(/[A-Z]/g) || []));
      for (const name of defined.filter(n => !hidden.has(n))) expect(inText.has(name), `буква ${name}: ${text}`).toBe(true);
    }
  });

  it('лист: все варианты одного порядка типов, без повторов', () => {
    const variants = generatePlanimetryVariants({
      categories: Object.fromEntries(TYPES.map(t => [t, true])), questionsCount: TYPES.length, variantsCount: 3,
    });
    for (const tasks of variants) expect(tasks.map(t => t.cat)).toEqual(variants[0].map(t => t.cat));
    expect(new Set(variants.flat().map(t => t.statement_md)).size).toBe(3 * TYPES.length);
  });

  it('возвращается через импорт работы в тему №12 с подтемами банка', () => {
    const tasksData = generatePlanimetryVariants({ categories: { rightTrig: true, inscribedQuad: true, kiteAngle: true }, questionsCount: 3, variantsCount: 1 });
    const topic = { id: 'topic12', title: 'ЕГЭ-База. №12 Планиметрия', exam_type: 'ege_base' };
    const subtopics = ['Треугольники и их элементы', 'Окружность', 'Многоугольники'].map((name, i) => ({ id: `s${i}`, name, topic: topic.id }));
    const parsed = parseWorkMarkdown(buildSheetMarkdown({ generator: 'planimetry', tasksData }, { format: 'work' }));
    expect(parsed.errors).toEqual([]);
    const rows = buildImportRows(parsed, { topics: [topic], subtopics });
    expect(rows.map(r => r.subtopicId)).toEqual(['s0', 's1', 's2']);
    expect(rows.map(({ task }) => task.answer)).toEqual(tasksData[0].map(t => t.answer));
  });

  it('экран: группы, формирование и экспорт с темой №12', async () => {
    render(
      <MemoryRouter initialEntries={[sheetGeneratorRoute('planimetry')]}>
        <App><TextTaskGenerator generator="planimetry" examNumber={12} /></App>
      </MemoryRouter>,
    );
    expect(screen.getByText('Многоугольники')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Вписанный четырёхугольник: углы' }));
    fireEvent.click(screen.getByRole('button', { name: /Сформировать/ }));
    fireEvent.click(screen.getByRole('button', { name: /Экспорт .md/ }));
    const md = within(await screen.findByRole('dialog')).getByRole('textbox').value;
    expect(md).toContain('тема: ЕГЭ-База. №12 Планиметрия');
    expect(md).toContain('подтема: Окружность');
  });
});
