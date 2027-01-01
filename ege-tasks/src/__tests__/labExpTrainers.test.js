// @vitest-environment node
// Тренажёры «Показательные уравнения и неравенства» и «Показательные: №13 а
// и №15». Сторож: корни и промежутки сверяются с НАПЕЧАТАННЫМ условием
// независимым вычислителем, неверные варианты обязаны с ним расходиться.
import { describe, it, expect } from 'vitest';
import * as expeq from '../utils/lab/expeqTrainer';
import * as expsub from '../utils/lab/expsubTrainer';
import { evalTex } from './helpers/texEval';
import { numericRoots } from './helpers/trigTexEval';
import { checkTexts, checkVariety, close, holdsIneq, playThrough, probes, setMember, tasksOf } from './helpers/stageTrainer';

const sides = (tex) => { const i = tex.indexOf(' = '); return [tex.slice(0, i), tex.slice(i + 3)]; };
const diff = (tex) => { const [l, r] = sides(tex); return (x) => evalTex(l, x) - evalTex(r, x); };
/** Степени бывают крошечными — сравнение относительное (кроме «… = 0»). */
const holds = (tex, x) => { const [l, r] = sides(tex), a = evalTex(l, x), b = evalTex(r, x); return Math.abs(a - b) <= 1e-7 * (b === 0 ? 1 : Math.max(Math.abs(a), Math.abs(b))); };
/** Переменная t → x (не внутри команд TeX). */
const tx = (tex) => tex.replace(/(?<![a-z\\])t(?![a-z])/g, 'x');

/** Ответ задания — по напечатанному условию; варианты ответа — тоже. */
function checkAnswer(task) {
  if (task.xs) {
    for (const r of task.xs) expect(holds(task.tex, r.v), `${task.tex} при x = ${r.v}`).toBe(true);
    const found = numericRoots(diff(task.tex), -10.0137, 10.0171, 900);
    const inside = task.xs.filter(r => Math.abs(r.v) < 10.01);
    expect(found.length, `${task.tex}: ${found} / ${task.xs.map(r => r.v)}`).toBe(inside.length);
    const ans = task.stages.find(s => s.key === 'answer');
    if (ans) expect(ans.roots.map(r => r.v)).toEqual(task.xs.map(r => r.v));
    return;
  }
  const src = holdsIneq(task.tex), ans = task.stages.find(s => s.key === 'answer');
  for (const o of ans.options) {
    const m = setMember(o.tex);
    const bad = probes(m, setMember(task.answerTex)).filter(x => m(x) !== src(x));
    if (o.ok) expect(bad, `${task.tex} ⇒ ${o.tex}`).toEqual([]);
    else expect(bad.length, `${o.tex} — верный ответ для ${task.tex}`).toBeGreaterThan(0);
  }
  expect(ans.options[ans.answer].tex).toBe(task.answerTex);
}

describe('Показательные уравнения и неравенства', () => {
  const TASKS = tasksOf(expeq, 50, 11);
  it('тексты и формулы', () => checkTexts(expeq, TASKS));
  it('разнообразие и лесенка', () => checkVariety(expeq, TASKS));
  it('ответы — по напечатанному', () => { for (const { task } of TASKS) checkAnswer(task); });
  it('шаги равносильны условию, неверные — нет', () => {
    for (const { task } of TASKS) {
      for (const st of task.stages.filter(s => s.key === 'base' || s.key === 'factor')) {
        for (const o of st.options) {
          if (task.xs) expect(holds(o.tex, task.xs[0].v), `${task.tex} ⇒ ${o.tex}`).toBe(o.ok);
          else {
            const a = holdsIneq(task.tex), b = holdsIneq(o.tex), diffs = probes(setMember(task.answerTex)).filter(x => a(x) !== b(x));
            if (o.ok) expect(diffs, `${task.tex} ⇒ ${o.tex}`).toEqual([]); else expect(diffs.length, o.tex).toBeGreaterThan(0);
          }
        }
      }
      const roots = task.stages.find(s => s.key === 'roots');
      if (roots) for (const r of roots.roots) expect(holds(roots.label, r.v), roots.label).toBe(true);
      const sign = task.stages.find(s => s.key === 'sign');
      if (sign) {
        const base = evalTex(sign.lead.replace(/^\\text\{Основание: \}\s*/, ''));
        expect(sign.options[sign.answer].tex).toMatch(base > 1 ? /сохраняется/ : /меняется/);
      }
    }
  });
  it('проходится без ошибок', () => { for (const { level, task } of TASKS) playThrough(task, level); });
});

describe('Показательные: №13 а и №15', () => {
  const TASKS = tasksOf(expsub, 50, 12);
  it('тексты и формулы', () => checkTexts(expsub, TASKS));
  it('разнообразие и лесенка', () => checkVariety(expsub, TASKS, 12));
  it('ответы — по напечатанному', () => { for (const { task } of TASKS) checkAnswer(task); });
  it('замена, корни t, отбор, возврат', () => {
    for (const { task } of TASKS) {
      const of = (k) => task.stages.find(s => s.key === k);
      const sub = of('subst'); if (!sub) continue;
      const a = evalTex(task.base.tex), right = sub.options[sub.answer].tex;
      if (task.xs) {
        const tr = of('troots'), ts = tr.roots.map(r => r.v);
        expect(right).toBe(tr.label);
        for (const t of ts) expect(holds(tx(right), t), `${right} при t = ${t}`).toBe(true);
        expect(ts.length).toBe(2);
        for (const o of sub.options.filter(v => !v.ok)) expect(ts.every(t => holds(tx(o.tex), t)), `${o.tex} — те же корни`).toBe(false);
        // подстановка t = aˣ в уравнение для t даёт исходное: знак невязки тот же
        const good = ts.filter(t => t > 0).map(t => Math.log(t) / Math.log(a)).sort((p, q) => p - q);
        expect(good.length).toBe(task.xs.length);
        good.forEach((x, i) => expect(close(x, task.xs[i].v), task.tex).toBe(true));
        const keep = of('keep');
        if (keep) keep.items.forEach(it => expect(it.ok).toBe(evalTex(it.tex.split(' = ')[1]) > 0));
        else expect(ts.every(t => t > 0)).toBe(true);
      } else {
        const src = holdsIneq(task.tex), t0 = holdsIneq(tx(right));
        const xs = probes(setMember(task.answerTex)).filter(x => Math.abs(x) < 6);
        for (const x of xs) expect(t0(a ** x), `${task.tex} ⇒ ${right} при x = ${x}`).toBe(src(x));
        for (const o of sub.options.filter(v => !v.ok)) { const w = holdsIneq(tx(o.tex)); expect(xs.some(x => w(a ** x) !== src(x)), o.tex).toBe(true); }
        const sol = of('tsol');
        for (const o of sol.options) {
          const m = setMember(o.tex), good = setMember(sol.options[sol.answer].tex);
          const pts = [...xs.map(x => a ** x), ...good.points, ...m.points, -1, -0.01];
          const bad = pts.filter(t => m(t) !== (t > 0 && t0(t)));
          if (o.ok) expect(bad, `${right} ⇒ ${o.tex}`).toEqual([]); else expect(bad.length, o.tex).toBeGreaterThan(0);
        }
      }
    }
  });
  it('проходится без ошибок', () => { for (const { level, task } of TASKS) playThrough(task, level); });
});
