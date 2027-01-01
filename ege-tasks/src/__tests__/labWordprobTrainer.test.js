// @vitest-environment node
// Тренажёр «Текстовые задачи». Сторож: ответ пересчитывается по числам из
// НАПЕЧАТАННОГО условия своими формулами; напечатанные уравнения и таблица
// проверяются вычислителем, неверные — обязаны расходиться.
import { describe, it, expect } from 'vitest';
import * as core from '../utils/lab/wordprobTrainer';
import { evalTex } from './helpers/texEval';
import { checkTexts, checkVariety, close, playThrough, tasksOf } from './helpers/stageTrainer';

const TASKS = tasksOf(core, 60, 17);
const nums = (q) => [...q.matchAll(/\$(-?\d+(?:\{,\}\d+)?)\$/g)].map(m => Number(m[1].replace('{,}', '.')));
/** Положительный корень x² + kx = c. */
const quad = (k, c) => (-k + Math.sqrt(k * k + 4 * c)) / 2;

const SOLVE = {
  toward: ([S, t, k], q) => (S / t - k) / 2 + (/ехал быстрее/.test(q) ? k : 0),
  chase: ([v1, h, v2], q) => { const t = v1 * h / (v2 - v1); return /расстоянии/.test(q) ? v2 * t : t; },
  race: ([S, k, h], q) => quad(k, S * k / h) + (/финишу первым/.test(q) ? k : 0),
  details: ([N, h, , k], q) => quad(k, N * k / h) + (/делает первый/.test(q) ? k : 0),
  river: ([S, h, w], q) => {
    const own = /^Найдите скорость лодки/.test(q.slice(q.indexOf('Найдите')));
    if (/вернулась обратно/.test(q)) return own ? (2 * S + Math.sqrt(4 * S * S + 4 * h * h * w * w)) / (2 * h) : Math.sqrt(w * w - 2 * w * S / h);
    return own ? Math.sqrt(w * w + 2 * S * w / h) : (-2 * S + Math.sqrt(4 * S * S + 4 * h * h * w * w)) / (2 * h);
  },
  avgHalves: ([a, b]) => 2 * a * b / (a + b),
  avgParts: ([s1, v1, s2, v2]) => (s1 + s2) / (s1 / v1 + s2 / v2),
  together: ([p, q2], q) => (/вместе(, работая)?/.test(q) && /работая отдельно/.test(q) ? p * q2 / (q2 - p) : p * q2 / (p + q2)),
  alloy: ([p1, p2, k, p3]) => { const m = k * (p2 - p3) / (2 * p3 - p1 - p2); return 2 * m + k; },
  dilution: ([V, p, w]) => V * p / (V + w),
  drying: ([w1, w2, M]) => M * (100 - w2) / (100 - w1),
  progDays: ([S, A]) => 2 * S / A,
  progLast: (ns, q) => {
    const [S, a] = ns, n = ns[ns.length - 1], last = 2 * S / n - a;
    return /последний день, если/.test(q) ? last : a + (ns[2] - 1) * (last - a) / (n - 1);
  },
};

describe('Текстовые задачи', () => {
  it('тексты и формулы', () => {
    checkTexts(core, TASKS, { textLog: true });
    for (const { task } of TASKS) { expect(task.question).not.toMatch(/ {2}|\.\.|\bа\./); expect(task.question).toMatch(/[.?]$/); }
  });
  it('разнообразие, лесенка, все виды', () => {
    checkVariety(core, TASKS);
    expect(new Set(TASKS.map(x => x.task.kind))).toEqual(new Set(Object.keys(SOLVE)));
  });
  it('ответ — по числам условия', () => {
    for (const { task } of TASKS) {
      const v = SOLVE[task.kind](nums(task.question), task.question);
      expect(close(v, task.value), `${task.question}\nнаш ${task.value}, по условию ${v}`).toBe(true);
      expect(task.stages[task.stages.length - 1].v).toBe(task.value);
      expect(task.value).toBeGreaterThan(0);
      expect(close(Math.round(task.value * 100) / 100, task.value), task.question).toBe(true); // записывается десятичной
    }
  });
  it('уравнение и клетки таблицы', () => {
    const val = (tex, x) => evalTex(tex.replace(/(?<![a-z\\])v(?![a-z])/g, 'x'), x);
    for (const { task } of TASKS) {
      const eq = task.stages.find(s => s.key === 'eq');
      if (!eq) continue;
      const mean = /^v = /.test(eq.options[eq.answer].tex);
      for (const o of eq.options) {
        const [l, r] = o.tex.split(' = ');
        // средняя скорость: слева v, справа x — любая половина пути
        const a = mean ? task.x : val(l, task.x), b = mean ? evalTex(r, 1) : val(r, task.x);
        expect(close(a, b), `${task.question}\n${o.tex}`).toBe(o.ok);
      }
      for (const st of task.stages.filter(s => s.key === 'cell')) {
        const right = evalTex(st.options[st.answer].tex, task.x);
        for (const o of st.options.filter(v => !v.ok)) expect(close(evalTex(o.tex, task.x), right), o.tex).toBe(false);
        expect(st.table.rows.flatMap(r => r.cells).filter(c => c === '?')).toHaveLength(1);
      }
      // готовая таблица: скорость · время = путь (и то же для деталей)
      if (['toward', 'chase', 'race', 'details', 'river', 'avgHalves', 'avgParts'].includes(task.kind)) {
        for (const r of eq.table.rows) { const [v, t, S] = r.cells.map(c => evalTex(c, task.x)); expect(close(v * t, S), JSON.stringify(r)).toBe(true); }
      }
    }
  });
  it('проходится без ошибок', () => { for (const { level, task } of TASKS) playThrough(task, level); });
});
