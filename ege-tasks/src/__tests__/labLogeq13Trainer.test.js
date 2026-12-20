// @vitest-environment node
// Тренажёр «Логарифмические уравнения: №13 а».
// Сторож: каждый корень ответа подставляется в НАПЕЧАТАННОЕ уравнение
// независимым вычислителем; корни t — в напечатанное уравнение относительно t
// (их столько, какова его степень); неверная замена не выполняется хотя бы
// на одном корне t; посторонний корень «ломает» логарифм.
import { describe, it, expect } from 'vitest';
import katex from 'katex';
import { LEVELS, LEVEL_COUNT, TEMPLATE_STEPS, ladder, generateTask } from '../utils/lab/logeq13Trainer';
import { newRound, roundReducer } from '../utils/lab/stageGame';
import { evalTex } from './helpers/texEval';

function seeded(seed) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 2 ** 32; };
}
const render = (t) => katex.renderToString(t, { throwOnError: true });
const close = (a, b) => Math.abs(a - b) < 1e-7 * Math.max(1, Math.abs(b));
/** log²: вычислитель понимает только (log x)². */
const prep = (tex) => tex
  .replace(/\\log_\{(\d+)\}\^\{2\} x/g, '\\left(\\log_{$1} x\\right)^{2}')
  .replace(/\\lg\^\{2\} x/g, '\\left(\\lg x\\right)^{2}');
/** Переменная t → x (в командах TeX буква t не одна: \sqrt, \left, \right). */
const tx = (tex) => tex.replace(/(?<![a-z\\])t(?![a-z])/g, 'x');
const sides = (tex) => { const i = tex.indexOf(' = '); return [tex.slice(0, i), tex.slice(i + 3)]; };
function defined(tex, x) {
  const [l, r] = sides(prep(tex));
  if (!Number.isFinite(evalTex(l, x)) || !Number.isFinite(evalTex(r, x))) return false;
  return [...tex.matchAll(/\\log_\{([^{}]*)\}/g)].every(m => { const b = evalTex(m[1], x); return b > 0 && !close(b, 1); });
}
function holds(tex, x) {
  const [l, r] = sides(prep(tex));
  const a = evalTex(l, x), b = evalTex(r, x);
  return Number.isFinite(a) && Number.isFinite(b) && close(a, b) && defined(tex, x);
}
const holdsT = (tex, t) => { const [l, r] = sides(tx(tex)); const a = evalTex(l, t), b = evalTex(r, t); return Number.isFinite(a) && Number.isFinite(b) && close(a, b); };

const TASKS = [];
const rnd = seeded(21);
for (let level = 1; level <= LEVEL_COUNT; level++) {
  for (let k = 0; k < 50; k++) TASKS.push({ level, task: generateTask(level, { taskNo: k % 5, rnd }) });
}

describe('задания по напечатанному уравнению', () => {
  it('формулы рендерятся', () => {
    for (const { task } of TASKS) {
      for (const t of [task.tex, task.answerTex]) expect(() => render(t), t).not.toThrow();
      for (const st of task.stages) {
        for (const o of st.options || []) expect(() => render(o.tex)).not.toThrow();
        if (st.label) expect(() => render(st.label)).not.toThrow();
      }
    }
  });

  it('корни ответа — корни напечатанного уравнения, разные; набираются с клавиатуры', () => {
    for (const { task } of TASKS) {
      expect(task.xs.length).toBeGreaterThan(0);
      expect(new Set(task.xs.map(x => x.v.toFixed(9))).size).toBe(task.xs.length);
      for (const x of task.xs) {
        expect(holds(task.tex, x.v), `${task.tex} при x = ${x.v}`).toBe(true);
        expect(x.tex).not.toMatch(/\\sqrt\[/); // ∛ на клавиатуре нет
      }
    }
  });

  it('шаги: замена, корни t, возврат к x, отбор — проверены независимо', () => {
    for (const { task } of TASKS) {
      const sub = task.stages.find(s => s.key === 'subst');
      const tr = task.stages.find(s => s.key === 'troots');
      if (sub) {
        const right = sub.options[sub.answer].tex;
        expect(right).toBe(tr.label);
        const ts = tr.roots.map(r => r.v);
        const deg = /t\^\{2\}|\\frac\{\d+\}\{t\}/.test(right) ? 2 : 1;
        expect(ts.length, right).toBe(deg);
        for (const t of ts) expect(holdsT(right, t), `${right} при t = ${t}`).toBe(true);
        for (const o of sub.options.filter(v => !v.ok)) {
          expect(ts.some(t => !holdsT(o.tex, t)), `${o.tex} — те же корни`).toBe(true);
          expect(o.why.length).toBeGreaterThan(20);
        }
        const back = task.stages.find(s => s.key === 'back');
        expect(back.roots.map(r => r.v)).toEqual(task.xs.map(x => x.v));
        expect(back.roots).toHaveLength(ts.length);
      }
      const roots = task.stages.find(s => s.key === 'roots');
      if (roots) {
        const chk = task.stages.find(s => s.key === 'check');
        for (const r of roots.roots) expect(holds(roots.label, r.v)).toBe(true);
        chk.items.forEach((it, i) => {
          expect(it.ok).toBe(holds(task.tex, roots.roots[i].v));
          if (!it.ok) expect(defined(task.tex, roots.roots[i].v)).toBe(false);
        });
      }
    }
  });

  it('уровни и лесенка', () => {
    for (const { level, task } of TASKS) {
      const L = LEVELS[level - 1];
      if (L.exam) {
        expect(task.steps).toEqual(['answer']);
        expect(task.stages[0].roots).toEqual(task.xs);
      } else expect(task.steps).toEqual(TEMPLATE_STEPS[task.kind]);
    }
    const of = (l) => TASKS.filter(x => x.level === l).map(x => x.task);
    expect(of(3).some(t => t.xs.some(x => /sqrt/.test(x.tex)))).toBe(true);
    for (let l = 1; l <= LEVEL_COUNT; l++) expect(new Set(of(l).map(t => t.key)).size, `уровень ${l}`).toBeGreaterThanOrEqual(15);
    const rows = Object.fromEntries(ladder().map(r => [r.key, r]));
    expect(rows.roots.from).toBe(1);
    expect(rows.subst.from).toBe(2);
    expect(rows.answer.from).toBe(LEVEL_COUNT);
  });
});

describe('ход задания', () => {
  it('замена → корни t → корни x: верно и без ошибок', () => {
    for (const level of [2, 3, 4, 5]) for (let k = 0; k < 15; k++) {
    const task = generateTask(level, { taskNo: k % 5 });
    let s = newRound(task, level);
    const type = (st, text) => [...text].reduce((x, key) => roundReducer(x, { type: 'rootKey', key }), st);
    /** Как ученик набирает корень: −1/2 · 1/9 · 1/√3 · 2√2 · 1,5. */
    const raw = (v, tex) => {
      let m;
      if ((m = tex.match(/^(-?)\\frac\{1\}\{\\sqrt\{(\d+)\}\}$/))) return `${m[1]}1/√${m[2]}`;
      if ((m = tex.match(/^(\d*)\\sqrt\{(\d+)\}$/))) return `${m[1]}√${m[2]}`;
      if ((m = tex.match(/^(-?)\\frac\{(\d+)\}\{(\d+)\}$/))) return `${m[1]}${m[2]}/${m[3]}`;
      return String(v).replace('.', ',');
    };
    for (const st of task.stages) {
      if (st.kind === 'choice') s = roundReducer(roundReducer(s, { type: 'choose', i: st.answer }), { type: 'check' });
      else {
        for (const r of st.roots) s = roundReducer(type(s, raw(r.v, r.tex)), { type: 'addRoot' });
        s = roundReducer(s, { type: 'check' });
      }
    }
    expect(s.done, `${task.tex}: ${JSON.stringify(s.msg)} ${JSON.stringify(task.stages.map(x => x.roots?.map(r => r.tex)))}`).toBe(true);
    expect(s.errors).toEqual({});
    }
  });
});
