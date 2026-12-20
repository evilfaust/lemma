// @vitest-environment node
// Тренажёр «Свойства логарифмов» (ЕГЭ база №16, профиль №7).
// Сторож заданий: условие, каждое верное продолжение и ответ пересчитываются
// по НАПЕЧАТАННОМУ тексту независимым вычислителем (helpers/texEval) и обязаны
// совпасть; каждый неверный вариант — обязан отличаться (иначе «ошибка»
// окажется верной). «Найди ошибку»: неверно ровно одно равенство.
import { describe, it, expect } from 'vitest';
import katex from 'katex';
import {
  LEVELS, LEVEL_COUNT, STEP_KEYS, TEMPLATE_KEYS, ladder, generateTask,
} from '../utils/lab/logpropTrainer';
import { newRound, roundReducer, acceptedChain, LOGPROP_CONFIG } from '../utils/lab/logpropGame';
import { applyTaskResult, emptyProgress, LIVES } from '../utils/lab/trainerGame';
import { toNum } from '../utils/linearExpr';
import { evalTex } from './helpers/texEval';

function seeded(seed) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 2 ** 32; };
}
const render = (t) => katex.renderToString(t, { throwOnError: true });
const close = (a, b) => Math.abs(a - b) < 1e-7 * Math.max(1, Math.abs(b));
/** Обе части равенства «A = B» (верхний уровень, без скобок). */
const sides = (tex) => { const i = tex.indexOf(' = '); return [tex.slice(0, i), tex.slice(i + 3)]; };

const TASKS = [];
const rnd = seeded(11);
for (let level = 1; level <= LEVEL_COUNT; level++) {
  for (let k = 0; k < 60; k++) TASKS.push({ level, task: generateTask(level, { taskNo: k % 5, rnd }) });
}
const plain = TASKS.filter(x => x.task.kind !== 'spot');
const spots = TASKS.filter(x => x.task.kind === 'spot').map(x => x.task);

describe('задания по напечатанному условию', () => {
  it('формулы рендерятся', () => {
    for (const { task } of plain) {
      for (const t of [task.tex, task.solutionTex, task.valueTex]) expect(() => render(t), t).not.toThrow();
      for (const st of task.stages) for (const o of st.options || []) expect(() => render(o.tex), o.tex).not.toThrow();
    }
    for (const t of spots) for (const l of t.lines) expect(() => render(l.tex)).not.toThrow();
  });

  it('условие, каждое звено решения и ответ равны; неверные варианты — не равны', () => {
    for (const { task } of plain) {
      const want = toNum(task.value);
      expect(close(evalTex(task.tex), want), `${task.tex} = ${task.valueTex}`).toBe(true);
      for (const part of task.solutionTex.split(' = ')) expect(close(evalTex(part), want), `${task.solutionTex}: ${part}`).toBe(true);
      for (const st of task.stages.filter(x => x.kind === 'choice')) {
        expect(st.options).toHaveLength(3);
        expect(st.options.filter(o => o.ok)).toHaveLength(1);
        expect(st.options[st.answer].ok).toBe(true);
        for (const o of st.options) {
          const v = evalTex(o.tex);
          expect(close(v, o.v), `${o.tex}: заявлено ${o.v}`).toBe(true);
          expect(close(v, want), `${task.tex} → ${o.tex}`).toBe(o.ok);
          if (!o.ok) expect(o.why.length).toBeGreaterThan(20);
        }
      }
    }
  });

  it('шаги задания — шаги его шаблона; ответ удобный', () => {
    for (const { level, task } of plain) {
      const exam = LEVELS[level - 1].exam;
      expect(task.steps).toEqual(exam ? ['value'] : [...TEMPLATE_KEYS[task.kind], 'value']);
      expect(new Set(task.steps).size).toBe(task.steps.length);
      expect(Math.abs(toNum(task.value))).toBeLessThanOrEqual(130);
      expect(task.value.d).toBeLessThanOrEqual(10);
    }
  });

  it('«Найди ошибку»: неверно ровно одно равенство, исправление — верное', () => {
    expect(spots.length).toBeGreaterThan(0);
    for (const t of spots) {
      expect(t.lines).toHaveLength(4);
      t.lines.forEach((l, i) => {
        const [a, b] = sides(l.tex);
        expect(close(evalTex(a), evalTex(b)), l.tex).toBe(i !== t.wrong);
      });
      const [a, b] = sides(t.solutionTex);
      expect(close(evalTex(a), evalTex(b)), t.solutionTex).toBe(true);
      expect(t.steps[0]).toBe('spot');
      expect(['sum', 'power', 'base']).toContain(t.steps[1]);
    }
  });

  it('уровни — о своём, задания разные', () => {
    const of = (l) => TASKS.filter(x => x.level === l).map(x => x.task);
    expect(of(1).every(t => t.kind === 'sum')).toBe(true);
    expect(of(2).some(t => t.kind === 'diff')).toBe(true);
    expect(of(3).every(t => t.kind === 'coef')).toBe(true);
    expect(of(5).every(t => t.kind === 'product')).toBe(true);
    expect(of(6).every(t => t.kind.startsWith('identity'))).toBe(true);
    for (let l = 1; l <= LEVEL_COUNT; l++) expect(new Set(of(l).map(t => t.key)).size, `уровень ${l}`).toBeGreaterThanOrEqual(20);
    // lg встречается
    expect(plain.some(x => x.task.tex.includes('\\lg'))).toBe(true);
  });

  it('лесенка', () => {
    const rows = Object.fromEntries(ladder().map(r => [r.key, r]));
    expect(ladder().map(r => r.key)).toEqual(STEP_KEYS);
    expect(rows.sum.from).toBe(1);
    expect(rows.power.from).toBe(3);
    expect(rows.base.from).toBe(4);
    expect(rows.spot.from).toBe(LEVEL_COUNT);
    expect(rows.spot.cells.filter(c => c === 'self')).toHaveLength(1);
    expect(rows.value.cells[LEVEL_COUNT - 1]).toBe('none');
  });
});

// ─── Ход задания ─────────────────────────────────────────────────────────────
const type = (s, text) => [...text].reduce((st, key) => roundReducer(st, { type: 'rootKey', key }), s);
const check = (s) => roundReducer(s, { type: 'check' });
const raw = (r) => (r.d === 1 ? String(r.n) : `${r.n}/${r.d}`);
const find = (level, pred) => {
  for (let i = 0; i < 400; i++) { const t = generateTask(level, { taskNo: i % 5 }); if (pred(t)) return t; }
  throw new Error('нет задания');
};

describe('ход задания', () => {
  it('верный путь: варианты и ответ — без ошибок, полные очки', () => {
    const task = find(3, () => true);
    let s = newRound(task, 3);
    expect(s.steps).toEqual(['power', 'sum', 'value']);
    for (let i = 0; i < 2; i++) s = check(roundReducer(s, { type: 'choose', i: task.stages[i].answer }));
    expect(acceptedChain(s)).toEqual(task.chain);
    s = check(type(s, raw(task.value)));
    expect(s.done).toBe(true);
    expect(s.errors).toEqual({});
    expect(s.result.points).toBe(100);
    expect(s.msg.text).toContain(task.solutionTex);
    const { progress } = applyTaskResult(emptyProgress(), { level: 3, taskNo: 0, tex: task.tex, errors: s.errors, shown: s.shown, steps: s.steps }, LOGPROP_CONFIG);
    expect(progress.steps.power.tasks).toBe(1);
  });

  it('неверный вариант — объяснение и жизнь; ошибка записывается на свойство', () => {
    const task = find(1, () => true);
    let s = newRound(task, 1);
    const bad = task.stages[0].options.findIndex(o => !o.ok);
    s = check(roundReducer(s, { type: 'choose', i: bad }));
    expect(s.hearts).toBe(LIVES - 1);
    expect(s.errors).toEqual({ sum: 1 });
    expect(s.msg.text).toBe(task.stages[0].options[bad].why);
  });

  it('без выбора и пустой ввод — подсказка без потери жизни', () => {
    let s = check(newRound(find(2, () => true), 2));
    expect(s.msg.kind).toBe('info');
    s = check(newRound(find(8, () => true), 8));
    expect(s.msg.kind).toBe('info');
    expect(s.hearts).toBe(LIVES);
  });

  it('на экзаменационном уровне ошибка в ответе подсказывает свойство', () => {
    const task = find(8, t => t.chain.length > 0);
    const s = check(type(newRound(task, 8), '999'));
    expect(s.msg.text).toContain('Начни со свойства');
  });

  it('«Найди ошибку»: верная строка — ошибка, неверная — исправить', () => {
    const task = find(9, () => true);
    let s = newRound(task, 9);
    const okLine = task.lines.findIndex(l => l.ok);
    s = check(roundReducer(s, { type: 'choose', i: okLine }));
    expect(s.msg.text).toContain('верное');
    s = check(roundReducer(s, { type: 'choose', i: task.wrong }));
    expect(s.si).toBe(1);
    s = check(roundReducer(s, { type: 'choose', i: task.stages[1].answer }));
    expect(s.done).toBe(true);
    expect(s.errors).toEqual({ spot: 1 });
  });

  it('три ошибки — шаг показан, «Дальше» ведёт к следующему', () => {
    const task = find(4, () => true);
    let s = newRound(task, 4);
    const bad = task.stages[0].options.findIndex(o => !o.ok);
    for (let i = 0; i < LIVES; i++) s = check(roundReducer(s, { type: 'choose', i: bad }));
    expect(s.revealed).toBe(true);
    expect(s.choice).toBe(task.stages[0].answer);
    expect(acceptedChain(s)).toEqual([task.chain[0]]);
    s = roundReducer(s, { type: 'next' });
    expect(s.si).toBe(1);
    expect(s.choice).toBeNull();
  });
});
