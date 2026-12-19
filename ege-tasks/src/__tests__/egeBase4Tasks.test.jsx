// @vitest-environment jsdom
// Сторож ЕГЭ база №4 «Расчёт по формуле»: каждое задание пересчитывается
// по НАПЕЧАТАННОМУ условию независимой копией формулы (не той, что в генераторе).
import { App } from 'antd';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import katex from 'katex';
import { describe, expect, it } from 'vitest';
import TextTaskGenerator from '../components/text-tasks/TextTaskGenerator';
import {
  EGE_BASE_4_TYPES, FORMULA_CALC_GROUPS, formulaAsks, generateFormulaCalcVariants, makeFormulaTask,
} from '../utils/egeBase4Tasks';
import { buildSheetMarkdown } from '../utils/sheetMarkdown';
import { parseWorkMarkdown } from '../utils/workImportFormat';
import { buildImportRows } from '../utils/workImportPlan';
import { sheetGeneratorRoute } from '../utils/sheetRegistry';

// ── разбор напечатанных чисел ──
function texNumber(raw) {
  const s = raw.replace(/\s+/g, '').replace(/\{,\}/g, '.').replace(/^\$|\$$/g, '');
  let m;
  if ((m = s.match(/^(-?\d+(?:\.\d+)?)$/))) return Number(m[1]);
  if ((m = s.match(/^\\d?frac\{(\d+)\}\{(\d+)\}$/))) return Number(m[1]) / Number(m[2]);
  if ((m = s.match(/^(?:(\d+)\\cdot)?10\^\{(-?\d+)\}$/))) return Number(m[1] || 1) * 10 ** Number(m[2]);
  if ((m = s.match(/^(\d+)\\pi$/))) return Number(m[1]); // Σ — в долях π
  if ((m = s.match(/^(\d+)?\\sqrt\{(\d+)\}$/))) return Number(m[1] || 1) * Math.sqrt(Number(m[2]));
  if ((m = s.match(/^\\frac\{1\}\{(\d+)\}$/))) return 1 / Number(m[1]);
  return NaN;
}
const answerNumber = answer => Number(answer.replace(',', '.'));
const maths = st => [...st.matchAll(/\$([^$]+)\$/g)].map(m => m[1]);
/** Пары «буква = число» из формул условия: { 'P': 144, '\\sin\\alpha': 0.5, … }. */
function givens(st) {
  const out = {};
  for (const m of maths(st)) {
    const pair = m.match(/^\s*([^=]+?)\s*=\s*([^=]+)$/);
    if (!pair) continue;
    const value = texNumber(pair[2]);
    if (Number.isFinite(value)) out[pair[1].replace(/\s+/g, '')] = value;
  }
  return out;
}
const listNumbers = st => maths(st).map(texNumber).filter(Number.isFinite);
const close = (x, y) => Math.abs(x - y) <= 1e-9 * Math.max(1, Math.abs(x), Math.abs(y));
const heronArea = (a, b, c) => { const p = (a + b + c) / 2; return Math.sqrt(p * (p - a) * (p - b) * (p - c)); };

// ── независимые формулы: vars — буквы в условии, f — невязка ──
const EQ = {
  powerIR: [['P', 'I', 'R'], v => v.P - v.I ** 2 * v.R],
  powerUR: [['P', 'U', 'R'], v => v.P - v.U ** 2 / v.R],
  newton: [['F', 'm', 'a'], v => v.F - v.m * v.a],
  kinetic: [['E', 'm', 'v'], v => v.E - v.m * v.v ** 2 / 2],
  hooke: [['F', 'k', 'x'], v => v.F - v.k * v.x],
  capacitorCU: [['W', 'C', 'U'], v => v.W - v.C * v.U ** 2 / 2],
  capacitorQC: [['W', 'C', 'q'], v => v.W - v.q ** 2 / (2 * v.C)],
  centripetal: [['a', '\\omega', 'R'], v => v.a - v['\\omega'] ** 2 * v.R],
  polygon: [['\\Sigma', 'n'], v => v['\\Sigma'] - (v.n - 2)],
  rhombus: [['S', 'd_1', 'd_2'], v => v.S - v.d_1 * v.d_2 / 2],
  circumR: [['R', 'a', '\\sin\\alpha'], v => v.R - v.a / (2 * v['\\sin\\alpha'])],
  currentWork: [['A', 'I', 'R', 't'], v => v.A - v.I ** 2 * v.R * v.t],
  currentWorkU: [['A', 'U', 'R', 't'], v => v.A - v.U ** 2 * v.t / v.R],
  heat: [['Q', 'c', 'm', 't_1', 't_2'], v => v.Q - v.c * v.m * (v.t_2 - v.t_1)],
  triangleSin: [['S', 'b', 'c', '\\sin\\alpha'], v => v.S - v.b * v.c * v['\\sin\\alpha'] / 2],
  quadDiag: [['S', 'd_1', 'd_2', '\\sin\\alpha'], v => v.S - v.d_1 * v.d_2 * v['\\sin\\alpha'] / 2],
  trapezoid: [['S', 'a', 'b', 'h'], v => v.S - (v.a + v.b) * v.h / 2],
  inscribedRight: [['r', 'a', 'b', 'c'], v => (v.r - (v.a + v.b - v.c) / 2) || (v.a ** 2 + v.b ** 2 - v.c ** 2)],
  potential: [['E', 'm', 'g', 'h'], v => v.E - v.m * v.g * v.h],
  motion: [['S', 'v_0', 't', 'a'], v => v.S - (v.v_0 * v.t + v.a * v.t ** 2 / 2)],
  cosLaw: [['\\cos\\gamma', 'a', 'b', 'c'], v => v['\\cos\\gamma'] - (v.a ** 2 + v.b ** 2 - v.c ** 2) / (2 * v.a * v.b)],
  circumS: [['S', 'a', 'b', 'c', 'R'], v => (v.S - v.a * v.b * v.c / (4 * v.R)) || (v.S - heronArea(v.a, v.b, v.c))],
  inscribedS: [['S', 'a', 'b', 'c', 'r'], v => (v.S - (v.a + v.b + v.c) * v.r / 2) || (v.S - heronArea(v.a, v.b, v.c))],
};

// Типы со своим текстом условия: проверка по числам из текста.
const CUSTOM = {
  stone(st, x) {
    const [first, g] = listNumbers(st);
    const [v, h] = st.includes('С какой высоты') ? [first, x] : [x, first];
    return close(v * v, 2 * g * h);
  },
  pendulum(st, x) {
    const [given] = listNumbers(st);
    const [T, l] = st.includes('найдите период') ? [x, given] : [given, x];
    return close(T, 2 * Math.sqrt(l));
  },
  celsius(st, x) {
    const [, raw, scale] = st.match(/\$(-?\d+(?:\{,\}\d+)?)\^\{\\circ\}\$ по шкале (Цельсия|Фаренгейта)\?/);
    const t = Number(raw.replace('{,}', '.'));
    const [tC, tF] = scale === 'Цельсия' ? [t, x] : [x, t]; // дана температура той шкалы, что в конце вопроса
    return close(tF, 1.8 * tC + 32);
  },
  taxi(st, x) {
    const [, A, B, K] = st.match(/C = (\d+) \+ (\d+)\(t - (\d+)\)/).map(Number);
    const asked = st.match(/стоила \$(\d+)\$/);
    const [C, t] = asked ? [Number(asked[1]), x] : [x, Number(st.match(/\$(\d+)\$-минутной/)[1])];
    return t > K && close(C, A + B * (t - K));
  },
  well(st, x) {
    const [, A, B] = st.match(/C = (\d+) \+ (\d+) \\cdot n/).map(Number);
    const asked = st.match(/обошёлся в \$(\d+)\$/);
    const [C, n] = asked ? [Number(asked[1]), x] : [x, Number(st.match(/из \$(\d+)\$ колец/)[1])];
    return close(C, A + B * n);
  },
  steps(st, x) {
    const v = givens(st);
    const [s, n] = st.includes('Сколько шагов') ? [v.s, x] : [x, v.n];
    return close(s, n * v.l / 100000);
  },
  heron: (st, x) => { const [a, b, c] = listNumbers(st); return close(x, heronArea(a, b, c)); },
  boxSurface(st, x) {
    if (st.includes('Найдите ребро')) { const v = givens(st); return close(v.S, 2 * (v.a * v.b + v.a * x + v.b * x)); }
    const [a, b, c] = listNumbers(st);
    return close(x, 2 * (a * b + a * c + b * c));
  },
  meanSquare: (st, x) => { const ns = listNumbers(st); return ns.length === 3 && close(x, Math.sqrt(ns.reduce((s, n) => s + n * n, 0) / 3)); },
  meanGeometric: (st, x) => { const ns = listNumbers(st); return ns.length === 3 && close(x, Math.cbrt(ns[0] * ns[1] * ns[2])); },
  meanHarmonic: (st, x) => { const ns = listNumbers(st); return ns.length === 3 && close(x, 3 / ns.reduce((s, n) => s + 1 / n, 0)); },
  median: (st, x) => { const v = givens(st); return close(x, Math.sqrt(2 * v.a ** 2 + 2 * v.b ** 2 - v.c ** 2) / 2); },
  bisector: (st, x) => { const v = givens(st); return close(x, Math.sqrt(v.a * v.b * (1 - v.c ** 2 / (v.a + v.b) ** 2))); },
};

function verify(type, task) {
  const x = answerNumber(task.answer);
  if (CUSTOM[type]) return CUSTOM[type](task.statement_md, x);
  const [vars, f] = EQ[type];
  const v = givens(task.statement_md);
  const missing = vars.filter(name => !(name in v));
  if (missing.length !== 1) return false; // в условии ровно одна неизвестная
  v[missing[0]] = x;
  const r = f(v);
  return Math.abs(r) < 1e-9 * Math.max(1, ...Object.values(v).map(Math.abs));
}

const TYPES = Object.keys(EGE_BASE_4_TYPES);
const SAMPLES = 60;

describe('ЕГЭ база №4 · расчёт по формуле', () => {
  it('у каждого типа есть независимая проверка, типы разложены по подтемам банка', () => {
    expect(TYPES.filter(type => !EQ[type] && !CUSTOM[type])).toEqual([]);
    expect(FORMULA_CALC_GROUPS.flatMap(g => g.keys).sort()).toEqual([...TYPES].sort());
    expect(new Set(TYPES.map(type => EGE_BASE_4_TYPES[type].subtopic))).toEqual(new Set([
      'Формулы с одной и двумя переменными', 'Формулы с тремя переменными', 'Формулы с большим числом переменных',
    ]));
  });

  it.each(TYPES)('%s: ответ сходится с напечатанными данными, ответ как в бланке, KaTeX без ошибок', type => {
    const statements = new Set();
    const asks = formulaAsks(type);
    for (let i = 0; i < SAMPLES; i++) {
      const task = makeFormulaTask(type, asks[i % asks.length]);
      expect(task, `${type}: генератор не нашёл чисел`).toBeTruthy();
      expect(task.answer).toMatch(/^-?\d+(,\d{1,4})?$/);
      expect(task.statement_md).not.toMatch(/undefined|NaN|null|Infinity/);
      expect(verify(type, task), `${type}: ${task.statement_md} → ${task.answer}`).toBe(true);
      for (const m of maths(task.statement_md)) {
        expect(() => katex.renderToString(m, { throwOnError: true, strict: 'error' }), m).not.toThrow();
      }
      expect(task.ask).toBe(asks[i % asks.length]);
      statements.add(task.statement_md);
    }
    expect(statements.size).toBeGreaterThanOrEqual(15);
  });

  it('лист: все варианты одного порядка типов, без повторов условий', () => {
    const variants = generateFormulaCalcVariants({
      categories: Object.fromEntries(TYPES.map(type => [type, true])), questionsCount: TYPES.length, variantsCount: 4,
    });
    expect(variants).toHaveLength(4);
    for (const tasks of variants) expect(tasks.map(t => t.cat)).toEqual(variants[0].map(t => t.cat));
    expect(new Set(variants.flat().map(t => t.statement_md)).size).toBe(4 * TYPES.length);
  });

  it('возвращается через импорт работы в тему №4 с подтемами банка', () => {
    const tasksData = generateFormulaCalcVariants({
      categories: { powerIR: true, heat: true, median: true }, questionsCount: 3, variantsCount: 1,
    });
    const topic = { id: 'topic4', title: 'ЕГЭ-База. №4 Преобразования выражений', exam_type: 'ege_base' };
    const subtopics = [
      { id: 'one', name: 'Формулы с одной и двумя переменными', topic: topic.id },
      { id: 'three', name: 'Формулы с тремя переменными', topic: topic.id },
      { id: 'many', name: 'Формулы с большим числом переменных', topic: topic.id },
    ];
    const parsed = parseWorkMarkdown(buildSheetMarkdown({ generator: 'formula_calc', tasksData }, { format: 'work' }));
    expect(parsed.errors).toEqual([]);
    const rows = buildImportRows(parsed, { topics: [topic], subtopics });
    expect(rows.map(r => r.subtopicId)).toEqual(['one', 'three', 'many']);
    expect(rows.map(({ task }) => task.answer)).toEqual(tasksData[0].map(t => t.answer));
  });

  it('экран: типы по группам, формирование и экспорт с темой №4', async () => {
    render(
      <MemoryRouter initialEntries={[sheetGeneratorRoute('formula_calc')]}>
        <App><TextTaskGenerator generator="formula_calc" examNumber={4} /></App>
      </MemoryRouter>,
    );
    expect(screen.getByText('Одна и две переменные')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Мощность тока: P = I²R' })).toBeChecked();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Длина медианы треугольника' }));
    fireEvent.click(screen.getByRole('button', { name: /Сформировать/ }));
    fireEvent.click(screen.getByRole('button', { name: /Экспорт .md/ }));
    const md = within(await screen.findByRole('dialog')).getByRole('textbox').value;
    expect(md).toContain('тема: ЕГЭ-База. №4 Преобразования выражений');
    expect(md).toContain('подтема: Формулы с большим числом переменных');
  });
});
