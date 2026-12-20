// @vitest-environment node
// Тренажёр «Логарифмические неравенства» (основа №15).
// Сторож: ответ сверяется с НАПЕЧАТАННЫМ неравенством перебором точек (и
// концов промежутков) независимым вычислителем; неверные ответы и неверные
// «неравенства без логарифма» обязаны где-то расходиться с ним; ОДЗ —
// там, где существуют все логарифмы; знак — по значению основания.
import { describe, it, expect } from 'vitest';
import katex from 'katex';
import { LEVELS, LEVEL_COUNT, STEP_KEYS, ladder, generateTask } from '../utils/lab/logineqTrainer';
import { newRound, roundReducer, passedFacts } from '../utils/lab/stageGame';
import { LIVES } from '../utils/lab/trainerGame';
import { evalTex } from './helpers/texEval';

function seeded(seed) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 2 ** 32; };
}
const render = (t) => katex.renderToString(t, { throwOnError: true });
const EPS = 1e-9;
const close = (a, b) => Math.abs(a - b) < 1e-7 * Math.max(1, Math.abs(b));

/** «A op B» или «A op B op C» → части и знаки. */
function chain(tex) {
  const parts = tex.split(/ (>|<|\\ge|\\le) /);
  return { vals: parts.filter((_, i) => i % 2 === 0), ops: parts.filter((_, i) => i % 2 === 1) };
}
const cmp = (a, op, b) => ({ '>': a > b + EPS, '<': a < b - EPS, '\\ge': a >= b - EPS, '\\le': a <= b + EPS }[op]);
/** Неравенство выполняется при x: все части определены, все сравнения верны. */
function holds(tex, x) {
  const { vals, ops } = chain(tex);
  const v = vals.map(t => evalTex(t, x));
  if (v.some(n => !Number.isFinite(n))) return false;
  return ops.every((op, i) => cmp(v[i], op, v[i + 1]));
}
const defined = (tex, x) => chain(tex).vals.every(t => Number.isFinite(evalTex(t, x)));

/** Промежутки «(a;\ b]», «\{a\}», «\varnothing» → принадлежность и концы. */
function setMember(tex) {
  if (tex === '\\varnothing') { const f = () => false; f.points = []; return f; }
  const pieces = tex.split(' \\cup ').map(p => {
    let m = p.match(/^\\\{(.+)\\\}$/);
    if (m) { const a = evalTex(m[1]); return { test: x => close(x, a), pts: [a] }; }
    m = p.match(/^([([])(.+);\\ (.+)([)\]])$/);
    if (!m) throw new Error(`промежуток не разобран: ${p}`);
    const lo = m[2] === '-\\infty' ? -Infinity : evalTex(m[2]);
    const hi = m[3] === '+\\infty' ? Infinity : evalTex(m[3]);
    return { test: x => (m[1] === '[' ? x >= lo - EPS : x > lo + EPS) && (m[4] === ']' ? x <= hi + EPS : x < hi - EPS), pts: [lo, hi].filter(Number.isFinite) };
  });
  const f = (x) => pieces.some(p => p.test(x));
  f.points = pieces.flatMap(p => p.pts);
  return f;
}

/** ОДЗ «x > a», «a < x < b», «x \le a» → принадлежность и концы. */
function odzMember(tex) {
  let m, test, pts;
  if ((m = tex.match(/^(.+) (<|\\le) x (<|\\le) (.+)$/))) {
    const a = evalTex(m[1]), b = evalTex(m[4]); pts = [a, b];
    test = (x) => (m[2] === '<' ? x > a : x >= a) && (m[3] === '<' ? x < b : x <= b);
  } else if ((m = tex.match(/^x (>|<|\\ge|\\le) (.+)$/))) {
    const a = evalTex(m[2]); pts = [a];
    test = { '>': x => x > a, '<': x => x < a, '\\ge': x => x >= a, '\\le': x => x <= a }[m[1]];
  } else throw new Error(`ОДЗ не разобрана: ${tex}`);
  test.points = pts;
  return test;
}

const GRID = [];
for (let k = -320; k <= 320; k++) GRID.push(k / 8);
/** Точки проверки: сетка + концы и их окрестности. */
const around = (pts) => [...GRID, ...pts.flatMap(p => [p, p - 1e-6, p + 1e-6])];

const TASKS = [];
const rnd = seeded(9);
for (let level = 1; level <= LEVEL_COUNT; level++) {
  for (let k = 0; k < 50; k++) TASKS.push({ level, task: generateTask(level, { taskNo: k % 5, rnd }) });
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
      const right = setMember(st.options[st.answer].tex);
      expect(st.options[st.answer].tex).toBe(task.answerTex);
      const pts = around(st.options.flatMap(o => setMember(o.tex).points));
      for (const x of pts) expect(right(x), `${task.tex}: ${task.answerTex} при x = ${x}`).toBe(holds(task.tex, x));
      for (const o of st.options.filter(v => !v.ok)) {
        const m = setMember(o.tex);
        expect(pts.some(x => m(x) !== right(x)), `${o.tex} ≡ ${task.answerTex}`).toBe(true);
        expect(o.why.length).toBeGreaterThan(20);
      }
    }
  }, 30000);

  it('ОДЗ, знак и неравенство без логарифма — проверены независимо', () => {
    for (const { task } of TASKS) {
      for (const st of task.stages) {
        if (st.key === 'odz') {
          const right = odzMember(st.options[st.answer].tex);
          const pts = around(st.options.flatMap(o => odzMember(o.tex).points));
          for (const x of pts) expect(right(x), `${task.tex}: ОДЗ при ${x}`).toBe(defined(task.tex, x));
          for (const o of st.options.filter(v => !v.ok)) { const m = odzMember(o.tex); expect(pts.some(x => m(x) !== right(x))).toBe(true); }
        }
        if (st.key === 'sign') {
          const b = evalTex(task.base.tex);
          expect(st.options[st.answer].tex).toContain(b > 1 ? 'сохраняется' : 'меняется');
        }
        if (st.key === 'reduce') {
          const ans = task.stages.find(v => v.key === 'answer');
          const inDomain = around(ans.options.flatMap(o => setMember(o.tex).points)).filter(x => defined(task.tex, x));
          const right = st.options[st.answer].tex;
          for (const x of inDomain) expect(holds(right, x), `${task.tex} ⇔ ${right} при ${x}`).toBe(holds(task.tex, x));
          for (const o of st.options.filter(v => !v.ok)) {
            expect(inDomain.some(x => holds(o.tex, x) !== holds(task.tex, x)), `${o.tex} ≡ ${right}`).toBe(true);
          }
        }
      }
    }
  }, 30000);

  it('уровни, шаги и лесенка', () => {
    for (const { level, task } of TASKS) {
      expect(task.steps).toEqual(LEVELS[level - 1].exam ? ['answer'] : STEP_KEYS);
      expect(task.answer.length).toBeGreaterThan(0);
    }
    const of = (l) => TASKS.filter(x => x.level === l).map(x => x.task);
    expect(of(1).every(t => evalTex(t.base.tex) > 1)).toBe(true);
    expect(of(2).every(t => evalTex(t.base.tex) < 1)).toBe(true);
    expect(of(7).every(t => t.stages[0].options.length >= 3)).toBe(true);
    for (let l = 1; l <= LEVEL_COUNT; l++) expect(new Set(of(l).map(t => t.key)).size, `уровень ${l}`).toBeGreaterThanOrEqual(25);
    const rows = Object.fromEntries(ladder().map(r => [r.key, r]));
    expect(rows.sign.from).toBe(1);
    expect(rows.answer.cells.every(c => c === 'self')).toBe(true);
    expect(rows.odz.cells[LEVEL_COUNT - 1]).toBe('none');
  });
});

describe('ход задания', () => {
  const find = (level) => generateTask(level, { taskNo: 0 });
  it('верно по шагам — без ошибок, факты: ОДЗ, знак, без логарифма, ответ', () => {
    const task = find(2);
    let s = newRound(task, 2);
    for (let i = 0; i < 4; i++) s = roundReducer(roundReducer(s, { type: 'choose', i: task.stages[i].answer }), { type: 'check' });
    expect(s.done).toBe(true);
    expect(s.errors).toEqual({});
    expect(passedFacts(s).map(f => f.label)).toEqual(['ОДЗ', 'Знак', 'Без логарифма', 'Ответ']);
  });
  it('знак не тот — объяснение про основание и жизнь', () => {
    const task = find(2);
    let s = { ...newRound(task, 2), si: 1 };
    s = roundReducer(roundReducer(s, { type: 'choose', i: 1 - task.stages[1].answer }), { type: 'check' });
    expect(s.hearts).toBe(LIVES - 1);
    expect(s.msg.text).toContain('меняется');
  });
});
