// @vitest-environment node
// Тренажёр «Тригонометрические уравнения: №13 а». Сторож: серии сверяются с
// НАПЕЧАТАННЫМ уравнением (helpers/trigTexEval), неверные ответы — нет.
import { describe, it, expect } from 'vitest';
import * as core from '../utils/lab/trigeqTrainer';
import { checkEquation, compileTrig, domainGuarded, numericRoots } from './helpers/trigTexEval';
import { evalTex } from './helpers/texEval';
import { checkTexts, checkVariety, close, playThrough, tasksOf } from './helpers/stageTrainer';

const TASKS = tasksOf(core, 40, 5);
/** «$x = …$ или $x = …$, $n \in \mathbb{Z}$» → запись, которую читает checkEquation. */
const plain = (text) => text.replace(/\$/g, '').replace(/ или /g, '\\;\\text{ или }\\;').replace(/, n \\in/, ',\\; n \\in');
const memo = new Map();
const check = (eq, ans) => { const k = `${eq}|${ans}`; if (!memo.has(k)) memo.set(k, checkEquation(eq, ans, 'x', [-7.03, 7.03])); return memo.get(k); };
/** «cos x(2sin x − 1)»: скобка — множитель, а не аргумент. */
const factors = (tex) => tex.replace(/\\(sin|cos) x\\left\(/g, '\\left(\\$1 x\\right)\\left(');
const rootsOf = (tex) => { const [l, r] = factors(tex).split(' = '); const L = compileTrig(l), R = compileTrig(r); return numericRoots(domainGuarded(tex, x => L({ x }) - R({ x })), -3.3, 3.3, 8000).map(v => v.toFixed(3)).join(); };

describe('Тригонометрические уравнения: №13 а', () => {
  it('тексты и формулы', () => checkTexts(core, TASKS));
  it('разнообразие и лесенка', () => checkVariety(core, TASKS, 12));
  it('ответ — ровно корни напечатанного уравнения', () => {
    for (const { task } of TASKS) expect(check(task.tex, task.answerTex), `${task.tex} ⇒ ${task.answerTex}`).toBeNull();
  });
  it('каждая серия — решение своего простейшего, неверные — нет', () => {
    for (const { task } of TASKS) {
      for (const st of task.stages.filter(s => s.key === 'series' || s.key === 'answer')) {
        const eq = st.key === 'answer' ? task.tex : st.lead.replace(/:$/, '');
        for (const o of st.options) {
          const res = check(eq, plain(o.text));
          if (o.ok) expect(res, `${eq} ⇒ ${o.text}`).toBeNull(); else expect(res, `${o.text} — тоже ответ для ${eq}`).not.toBeNull();
        }
      }
    }
  });
  it('преобразование сохраняет корни, неверное — нет; корни t и отбор', () => {
    for (const { task } of TASKS) {
      const form = task.stages.find(s => s.key === 'form'), tr = task.stages.find(s => s.key === 'troots'), keep = task.stages.find(s => s.key === 'keep');
      if (form) {
        const want = rootsOf(task.tex);
        for (const o of form.options) {
          const got = rootsOf(o.tex);
          if (o.ok) expect(got, `${task.tex} ⇒ ${o.tex}`).toBe(want); else expect(got, `${o.tex} — те же корни, что у ${task.tex}`).not.toBe(want);
        }
      }
      if (tr) {
        const [l, r] = tr.label.replace(/(?<![a-z\\])t(?![a-z])/g, 'x').split(' = ');
        expect(tr.roots).toHaveLength(2);
        for (const t of tr.roots) expect(close(evalTex(l, t.v), evalTex(r, t.v)) || Math.abs(evalTex(l, t.v) - evalTex(r, t.v)) < 1e-7, `${tr.label} при ${t.v}`).toBe(true);
      }
      if (keep) keep.items.forEach((it, i) => expect(it.ok).toBe(Math.abs(tr.roots[i].v) <= 1 + 1e-9));
    }
  });
  it('проходится без ошибок', () => { for (const { level, task } of TASKS) playThrough(task, level); });
});
