// @vitest-environment node
// Тренажёр «График функции и производная». Сторож: чертёж разбирается
// обратно из DSL, кривая обходится мелкой сеткой, и число, участки, точки,
// знаки считаются по ней заново — без модели генератора.
import { describe, it, expect } from 'vitest';
import * as core from '../utils/lab/derivgraphTrainer';
import { parseCoordPlot } from '../utils/coordPlot';
import { checkTexts, checkVariety, close, playThrough, tasksOf } from './helpers/stageTrainer';

const TASKS = tasksOf(core, 50, 3);
const curveOf = (task) => { const c = parseCoordPlot(task.plot).curves[0]; return c.fn; };
const H = 1e-3;
const slope = (f, x) => (f(x + H) - f(x - H)) / (2 * H);

/** Промежуток из условия и целые точки внутри него. */
function domain(task) {
  const m = /интервале \$\((-?\d+);\\ (-?\d+)\)\$/.exec(task.question);
  return [Number(m[1]), Number(m[2])];
}
const ints = (a, b) => Array.from({ length: b - a - 1 }, (_, i) => a + 1 + i);
/** Знаки g на целых и полуцелых точках: шаг 0,5 мельче любого узла. */
const at0 = (v, eps) => Math.abs(v) < eps;

function expected(task) {
  const q = task.question.replace(/\*\*/g, ''), f = curveOf(task), [a, b] = domain(task), I = ints(a, b);
  const sum = (xs) => xs.reduce((s, x) => s + x, 0);
  const isD = /производной функции \$f\(x\)\$/.test(q);
  const change = (g, eps) => I.filter(x => at0(g(x), eps)).map(x => ({ x, l: Math.sign(g(x - 0.3)), r: Math.sign(g(x + 0.3)) }));
  const d = isD ? f : (x) => slope(f, x);
  const zeros = change(d, isD ? 1e-6 : 0.02);
  const max = zeros.filter(z => z.l > 0 && z.r < 0).map(z => z.x), min = zeros.filter(z => z.l < 0 && z.r > 0).map(z => z.x);
  const kind = /максимума/.test(q) ? max : /минимума/.test(q) ? min : /экстремума/.test(q) ? [...max, ...min] : null;
  if (kind) return /сумму/.test(q) ? sum(kind) : /количество/.test(q) ? kind.length : (expect(kind).toHaveLength(1), kind[0]);
  if (/равна нулю/.test(q)) return zeros.length;
  const sg = /положительна|возрастания/.test(q) ? 1 : -1;
  const good = I.filter(x => !zeros.some(z => z.x === x) && Math.sign(d(x)) === sg);
  if (/длину/.test(q)) {
    const edges = [a, ...zeros.filter(z => z.l !== z.r).map(z => z.x), b];
    return Math.max(...edges.slice(1).map((e, i) => (Math.sign(d((e + edges[i]) / 2)) === sg ? e - edges[i] : 0)));
  }
  return /сумму/.test(q) ? sum(good) : good.length;
}

describe('График функции и производная', () => {
  it('тексты и формулы', () => checkTexts(core, TASKS, { textLog: true }));
  it('разнообразие и лесенка', () => checkVariety(core, TASKS));

  it('ответ пересчитан по кривой', () => {
    for (const { task } of TASKS) {
      if (task.matching || task.kind === 'tangent') continue;
      expect(task.value, `${task.question}\n${task.plot}`).toBe(expected(task));
    }
  });
  it('касательная: наклон по кривой', () => {
    for (const { task } of TASKS.filter(x => x.task.kind === 'tangent')) {
      const x0 = Number(/x_0 = (-?\d+)\$/.exec(task.question)[1]);
      expect(Math.abs(slope(curveOf(task), x0) - task.value), task.plot).toBeLessThan(0.03);
      const look = task.stages.find(s => s.key === 'look');
      if (look) expect(look.options[look.answer].text).toMatch(task.value > 0 ? /положительна/ : /отрицательна/);
    }
  });
  it('отметки на рисунке: участки и точки', () => {
    for (const { task } of TASKS) {
      const mark = task.stages.find(s => s.kind === 'marks');
      if (!mark) continue;
      const f = curveOf(task);
      for (const it of mark.items) {
        if (mark.shape === 'piece') {
          const m = (it.a + it.b) / 2, pos = /положительна|возрастания/.test(task.question);
          const v = task.kind === 'dRun' ? f(m) : slope(f, m);
          expect(it.ok, `${task.tex}: (${it.a}; ${it.b})`).toBe(v > 0 === pos);
        } else expect(Math.abs(f(it.x) - it.y), `${task.tex}: x = ${it.x}`).toBeLessThan(0.02);
      }
      if (mark.shape === 'point') {
        const good = mark.items.filter(i => i.ok).map(i => i.x);
        expect(new Set(mark.items.map(i => i.x)).size).toBe(mark.items.length);
        const q = task.question;
        expect(task.value).toBe(/сумму/.test(q) ? good.reduce((s, x) => s + x, 0) : /количество/.test(q) ? good.length : good[0]);
      }
    }
  });
  it('соответствие: знаки и наклоны в точках K, L, M, N', () => {
    for (const { task } of TASKS.filter(x => x.task.matching)) {
      const model = parseCoordPlot(task.plot), f = model.curves[0].fn;
      expect(task.stages).toHaveLength(4);
      expect(new Set(task.digits).size).toBe(4);
      task.stages.forEach((st, i) => {
        const letter = 'KLMN'[i], m = new RegExp(`(-?[\\d.]+)[^\\n]*\\b${letter}\\b`).exec(task.plot);
        expect(m, task.plot).not.toBeNull();
        const x = Number(m[1]), y = f(x), d = slope(f, x), right = st.options[st.answer];
        if (task.kind === 'signs') {
          expect(right.text).toContain(y > 0 ? 'функция положительна' : 'функция отрицательна');
          expect(right.text).toContain(Math.abs(d) < 0.02 ? 'производная равна нулю' : d > 0 ? 'производная положительна' : 'производная отрицательна');
        } else {
          const v = right.tex.replace('{,}', '.').replace(/\\frac\{(\d+)\}\{(\d+)\}/, (_, p, q) => p / q);
          expect(Math.abs(Number(v) - d), `${letter}: ${right.tex}, наклон ${d}\n${task.plot}`).toBeLessThan(0.05);
        }
      });
    }
  });
  it('проходится без ошибок', () => { for (const { level, task } of TASKS) playThrough(task, level); });
});
