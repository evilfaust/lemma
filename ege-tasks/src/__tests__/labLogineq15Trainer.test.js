// @vitest-environment node
// Тренажёр «Логарифмические неравенства: №15».
// Сторож: ответ сверяется с НАПЕЧАТАННЫМ неравенством перебором точек и
// концов промежутков (независимый вычислитель, log² раскрыт, основание x
// проверяется: > 0 и ≠ 1); ОДЗ — где все логарифмы существуют; переход без
// логарифма и рационализация равносильны исходному на ОДЗ; решение по t —
// напечатанному неравенству относительно t; неверные варианты расходятся.
import { describe, it, expect } from 'vitest';
import katex from 'katex';
import { LEVELS, LEVEL_COUNT, TEMPLATE_STEPS, ladder, generateTask } from '../utils/lab/logineq15Trainer';
import { newRound, roundReducer } from '../utils/lab/stageGame';
import { evalTex } from './helpers/texEval';

function seeded(seed) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 2 ** 32; };
}
const render = (t) => katex.renderToString(t, { throwOnError: true });
const EPS = 1e-9;
const close = (a, b) => Math.abs(a - b) < 1e-7 * Math.max(1, Math.abs(b));
const prep = (tex) => tex
  .replace(/\\log_\{(\d+)\}\^\{2\} x/g, '\\left(\\log_{$1} x\\right)^{2}')
  .replace(/\\lg\^\{2\} x/g, '\\left(\\lg x\\right)^{2}');
const tx = (tex) => tex.replace(/(?<![a-z\\])t(?![a-z])/g, 'x');

function chain(tex) {
  const parts = prep(tex).split(/ (>|<|\\ge|\\le) /);
  return { vals: parts.filter((_, i) => i % 2 === 0), ops: parts.filter((_, i) => i % 2 === 1) };
}
const cmp = (a, op, b) => ({ '>': a > b + EPS, '<': a < b - EPS, '\\ge': a >= b - EPS, '\\le': a <= b + EPS }[op]);
function defined(tex, x) {
  if (!chain(tex).vals.every(t => Number.isFinite(evalTex(t, x)))) return false;
  return [...tex.matchAll(/\\log_\{([^{}]*)\}/g)].every(m => { const b = evalTex(m[1], x); return b > 0 && !close(b, 1); });
}
function holds(tex, x) {
  if (!defined(tex, x)) return false;
  const { vals, ops } = chain(tex);
  const v = vals.map(t => evalTex(t, x));
  return ops.every((op, i) => cmp(v[i], op, v[i + 1]));
}

function setMember(tex) {
  if (tex === '\\varnothing') { const f = () => false; f.points = []; return f; }
  if (/^x /.test(tex)) {
    const m = tex.match(/^x (>|<|\\ge|\\le) (.+)$/);
    const a = evalTex(m[2]);
    const f = { '>': x => x > a, '<': x => x < a, '\\ge': x => x >= a, '\\le': x => x <= a }[m[1]];
    f.points = [a];
    return f;
  }
  const pieces = tex.split(' \\cup ').map(p => {
    const m = p.match(/^([([])(.+);\\ (.+)([)\]])$/);
    if (!m) throw new Error(`промежуток не разобран: ${p}`);
    const lo = m[2] === '-\\infty' ? -Infinity : evalTex(m[2]);
    const hi = m[3] === '+\\infty' ? Infinity : evalTex(m[3]);
    return { test: x => (m[1] === '[' ? x >= lo - EPS : x > lo + EPS) && (m[4] === ']' ? x <= hi + EPS : x < hi - EPS), pts: [lo, hi].filter(Number.isFinite) };
  });
  const f = (x) => pieces.some(p => p.test(x));
  f.points = pieces.flatMap(p => p.pts);
  return f;
}

const GRID = [];
for (let k = -400; k <= 400; k++) GRID.push(k / 8);
for (let k = 1; k < 64; k++) GRID.push(k / 64); // мелкие x: 0 < x < 1
/** Точки проверки: сетка + концы и их окрестности (относительные); «почти концы» (ближе 1e-7) — неоднозначны, их нет. */
const around = (pts) => {
  const near = pts.flatMap(p => { const d = 1e-6 * Math.max(1, Math.abs(p)); return [p - d, p + d]; });
  const all = [...GRID, ...near].filter(x => !pts.some(p => x !== p && Math.abs(x - p) < 1e-7 * Math.max(1, Math.abs(p))));
  return [...all, ...pts];
};

const TASKS = [];
const rnd = seeded(31);
for (let level = 1; level <= LEVEL_COUNT; level++) {
  for (let k = 0; k < 40; k++) TASKS.push({ level, task: generateTask(level, { taskNo: k % 5, rnd }) });
}

describe('задания по напечатанному неравенству', () => {
  it('формулы рендерятся', () => {
    for (const { task } of TASKS) {
      expect(() => render(task.tex)).not.toThrow();
      for (const st of task.stages) for (const o of st.options || []) expect(() => render(o.tex), o.tex).not.toThrow();
    }
  });

  it('ответ — ровно те точки, где неравенство верно; неверные ответы — расходятся', () => {
    for (const { task } of TASKS) {
      const st = task.stages.find(s => s.key === 'answer');
      expect(st.options[st.answer].tex).toBe(task.answerTex);
      const right = setMember(task.answerTex);
      const pts = around(st.options.flatMap(o => setMember(o.tex).points));
      for (const x of pts) expect(right(x), `${task.tex}: ${task.answerTex} при x = ${x}`).toBe(holds(task.tex, x));
      for (const o of st.options.filter(v => !v.ok)) {
        const m = setMember(o.tex);
        expect(pts.some(x => m(x) !== right(x)), `${o.tex} ≡ ${task.answerTex}`).toBe(true);
        expect(o.why.length).toBeGreaterThan(20);
      }
    }
  }, 30000);

  it('ОДЗ, без логарифма, рационализация, замена и решение по t — проверены независимо', () => {
    for (const { task } of TASKS) {
      const ans = task.stages.find(s => s.key === 'answer');
      const ends = ans.options.flatMap(o => setMember(o.tex).points);
      const base = around(ends);
      for (const st of task.stages) {
        if (st.key === 'odz') {
          const right = setMember(st.options[st.answer].tex);
          const pts = around([...ends, ...st.options.flatMap(o => setMember(o.tex).points)]);
          for (const x of pts) expect(right(x), `${task.tex}: ОДЗ при ${x}`).toBe(defined(task.tex, x));
          for (const o of st.options.filter(v => !v.ok)) { const m = setMember(o.tex); expect(pts.some(x => m(x) !== right(x)), o.tex).toBe(true); }
        }
        if (st.key === 'reduce' || st.key === 'method') {
          const dom = base.filter(x => defined(task.tex, x));
          const right = st.options[st.answer].tex;
          for (const x of dom) expect(holds(right, x), `${task.tex} ⇔ ${right} при ${x}`).toBe(holds(task.tex, x));
          for (const o of st.options.filter(v => !v.ok)) expect(dom.some(x => holds(o.tex, x) !== holds(task.tex, x)), `${o.tex} ≡ ${right}`).toBe(true);
        }
        if (st.key === 'subst') {
          const tsol = task.stages.find(v => v.key === 'tsol');
          const tset = setMember(tsol.options[tsol.answer].tex);
          const tpts = around(tsol.options.flatMap(o => setMember(o.tex).points));
          const tIneq = tx(st.options[st.answer].tex);
          for (const t of tpts) expect(tset(t), `${tIneq} при t = ${t}`).toBe(holds(tIneq, t));
          for (const o of st.options.filter(v => !v.ok)) expect(tpts.some(t => holds(tx(o.tex), t) !== holds(tIneq, t)), o.tex).toBe(true);
          for (const o of tsol.options.filter(v => !v.ok)) { const m = setMember(o.tex); expect(tpts.some(t => m(t) !== tset(t))).toBe(true); }
        }
      }
    }
  }, 30000);

  it('уровни и лесенка', () => {
    for (const { level, task } of TASKS) {
      expect(task.steps).toEqual(LEVELS[level - 1].exam ? ['answer'] : TEMPLATE_STEPS[task.kind]);
      expect(task.answer.length).toBeGreaterThan(0);
    }
    const of = (l) => TASKS.filter(x => x.level === l).map(x => x.task);
    for (let l = 1; l <= LEVEL_COUNT; l++) expect(new Set(of(l).map(t => t.key)).size, `уровень ${l}`).toBeGreaterThanOrEqual(12);
    const rows = Object.fromEntries(ladder().map(r => [r.key, r]));
    expect(rows.reduce.from).toBe(1);
    expect(rows.subst.from).toBe(2);
    expect(rows.method.from).toBe(4);
  });
});

describe('ход задания', () => {
  it('рационализация: верно по шагам — без ошибок', () => {
    const task = generateTask(4, { taskNo: 0 });
    let s = newRound(task, 4);
    for (const st of task.stages) s = roundReducer(roundReducer(s, { type: 'choose', i: st.answer }), { type: 'check' });
    expect(s.done).toBe(true);
    expect(s.errors).toEqual({});
  });
});
