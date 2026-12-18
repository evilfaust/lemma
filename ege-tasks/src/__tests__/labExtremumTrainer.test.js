// @vitest-environment node
// Тренажёр «Исследование функции» (ЕГЭ профиль №12): каждое задание
// пересчитывается по НАПЕЧАТАННЫМ функции и производной независимым
// вычислителем (helpers/fnTexEval.js), а не моделью генератора.
import { describe, it, expect } from 'vitest';
import katex from 'katex';
import {
  LEVELS, LEVEL_COUNT, STEP_KEYS, FAMILY_KEYS, stepsFor, ladder, generateTask, numRaw, isNice,
} from '../utils/lab/extremumTrainer';
import { newRound, roundReducer, nextMark, stepPassed, EXTREMUM_CONFIG } from '../utils/lab/extremumGame';
import { applyTaskResult, emptyProgress, LIVES } from '../utils/lab/trainerGame';
import { compileFn, evalFn, numDeriv } from './helpers/fnTexEval';

function seeded(seed) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 2 ** 32; };
}
const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps * Math.max(1, Math.abs(a), Math.abs(b));
const render = (t) => katex.renderToString(t, { throwOnError: true });

/** Задания всех уровней: по 40 на уровень, сложность по номеру задания. */
const TASKS = [];
const rnd = seeded(2026);
for (let level = 1; level <= LEVEL_COUNT; level++) {
  for (let k = 0; k < 40; k++) {
    const taskNo = k % 5;
    TASKS.push({ level, task: generateTask(level, { d: taskNo / 4, taskNo, rnd }) });
  }
}

/** Значение напечатанного конца отрезка (может быть с π). */
const endValue = (tex) => evalFn(tex, 0);

describe('уровни и лесенка', () => {
  it('девять уровней; шаги — из общего списка', () => {
    expect(LEVEL_COUNT).toBe(9);
    for (let level = 1; level <= LEVEL_COUNT; level++) {
      for (const kind of LEVELS[level - 1].kinds) {
        const steps = stepsFor(level, kind);
        expect(steps.every(k => STEP_KEYS.includes(k))).toBe(true);
        expect(steps).toContain('signs');
        expect(steps.at(-1)).toBe(kind === 'point' ? 'extrema' : 'value');
      }
    }
    expect(stepsFor(1, 'point')).toEqual(['signs', 'extrema']);
    expect(stepsFor(2, 'point')).toEqual(['zeros', 'signs', 'extrema']);
    expect(stepsFor(3, 'point')).toEqual(['deriv', 'zeros', 'signs', 'extrema']);
    expect(stepsFor(4, 'segment')).toEqual(['deriv', 'zeros', 'signs', 'pick', 'value']);
    const rows = ladder();
    expect(rows.map(r => r.key)).toEqual(STEP_KEYS);
    expect(rows.find(r => r.key === 'deriv').from).toBe(3);
    expect(rows.find(r => r.key === 'zeros').from).toBe(2);
    expect(rows.find(r => r.key === 'pick').from).toBe(4);
  });
  it('все типы функций встречаются; на уровне — его типы', () => {
    const seen = new Set(TASKS.map(x => x.task.family));
    expect([...seen].sort()).toEqual([...FAMILY_KEYS].sort());
    for (const { level, task } of TASKS) {
      expect(LEVELS[level - 1].families).toContain(task.family);
      expect(LEVELS[level - 1].kinds).toContain(task.kind);
    }
  });
});

describe('задания: ответ сверяется с напечатанной функцией', () => {
  it('всё рендерится KaTeX, вариантов производной 3–4 и верный один', () => {
    for (const { task } of TASKS) {
      expect(() => render(`y = ${task.fTex}`), task.fTex).not.toThrow();
      expect(() => render(task.tex), task.tex).not.toThrow();
      for (const o of task.options) expect(() => render(`f'(x) = ${o.tex}`), o.tex).not.toThrow();
      expect(task.options.length).toBeGreaterThanOrEqual(3);
      expect(task.options.filter(o => o.ok)).toHaveLength(1);
      expect(task.options.find(o => o.ok).tex).toBe(task.dfTex);
      for (const o of task.options.filter(x => !x.ok)) expect(o.why, o.tex).toBeTruthy();
      expect(new Set(task.options.map(o => o.tex)).size).toBe(task.options.length);
    }
  });

  it('напечатанная производная — производная напечатанной функции; неверные варианты отличаются', () => {
    for (const { task } of TASKS) {
      const xs = [];
      for (let x = -9.7; x < 30; x += 0.83) {
        const fx = evalFn(task.fTex, x);
        if (Number.isFinite(fx) && task.points.every(p => Math.abs(p.v - x) > 0.05)) xs.push(x);
      }
      const usable = xs.filter(x => Number.isFinite(numDeriv(task.fTex, x)) && Number.isFinite(evalFn(task.dfTex, x)));
      expect(usable.length, task.fTex).toBeGreaterThan(5);
      for (const x of usable) expect(near(evalFn(task.dfTex, x), numDeriv(task.fTex, x), 1e-4), `${task.fTex} при x=${x}`).toBe(true);
      for (const o of task.options.filter(v => !v.ok)) {
        expect(usable.some(x => !near(evalFn(o.tex, x), evalFn(task.dfTex, x), 1e-6)), `${task.fTex}: ${o.tex}`).toBe(true);
      }
    }
  });

  it('нули и знаки производной — по напечатанной производной', () => {
    for (const { task } of TASKS) {
      for (const z of task.zeros) expect(Math.abs(evalFn(task.dfTex, z.v)), `${task.dfTex} в ${z.tex}`).toBeLessThan(1e-7);
      expect(task.points.filter(p => p.kind === 'crit').map(p => p.v)).toEqual(task.zeros.map(z => z.v));
      for (const g of task.gaps) {
        const v = evalFn(task.dfTex, g.t);
        expect(Math.sign(v), `${task.dfTex} в ${g.t}`).toBe(g.sign);
      }
    }
  });

  it('точка максимума/минимума — экстремум напечатанной функции, единственный своего вида', () => {
    const point = TASKS.filter(x => x.task.kind === 'point');
    expect(point.length).toBeGreaterThan(80);
    for (const { task } of point) {
      const x0 = task.answer.v, f0 = evalFn(task.fTex, x0);
      for (const h of [1e-3, 0.05, 0.2]) {
        const l = evalFn(task.fTex, x0 - h), r = evalFn(task.fTex, x0 + h);
        if (task.ask === 'max') { expect(l < f0 && r < f0, `${task.fTex} max ${x0}`).toBe(true); }
        else { expect(l > f0 && r > f0, `${task.fTex} min ${x0}`).toBe(true); }
      }
      // Других экстремумов того же вида на прямой нет
      const found = [];
      // Сетка со сдвигом: экстремум в целой точке не ложится на её узел
      for (let k = 0; k < 9000; k++) {
        const x = -30.00371 + k * 0.01;
        const a = numDeriv(task.fTex, x), b = numDeriv(task.fTex, x + 0.01);
        if (!Number.isFinite(a) || !Number.isFinite(b)) continue;
        if (task.ask === 'max' && a > 0 && b < 0) found.push(x);
        if (task.ask === 'min' && a < 0 && b > 0) found.push(x);
      }
      expect(found.length, task.fTex).toBe(1);
      expect(Math.abs(found[0] - x0), task.fTex).toBeLessThan(0.02);
      expect(numRaw(x0)).toBe(task.answer.tex.replace('{,}', ','));
    }
  });

  it('наибольшее/наименьшее на отрезке — по плотной выборке напечатанной функции', () => {
    const seg = TASKS.filter(x => x.task.kind === 'segment');
    expect(seg.length).toBeGreaterThan(80);
    for (const { task } of seg) {
      const a = endValue(task.seg.a.tex), b = endValue(task.seg.b.tex);
      expect(a).toBeLessThan(b);
      const f = compileFn(task.fTex);
      let best = task.ask === 'max' ? -Infinity : Infinity, defined = true;
      for (let i = 0; i <= 20000; i++) {
        const y = f(a + ((b - a) * i) / 20000);
        if (!Number.isFinite(y)) defined = false;
        best = task.ask === 'max' ? Math.max(best, y) : Math.min(best, y);
      }
      expect(defined, `${task.fTex} определена на [${a}; ${b}]`).toBe(true);
      expect(near(best, task.answer.v, 1e-5), `${task.tex}: ${best} ≠ ${task.answer.v}`).toBe(true);
      expect(isNice(task.answer.v)).toBe(true);
      // Ответ достигается в выбранной точке
      expect(near(evalFn(task.fTex, task.points[task.answerIdx].v), task.answer.v, 1e-7)).toBe(true);
      expect(task.candidates).toContain(task.answerIdx);
    }
  });

  it('задания уровня не повторяются подряд', () => {
    const r = seeded(7);
    for (let level = 1; level <= LEVEL_COUNT; level++) {
      const recent = [];
      for (let k = 0; k < 10; k++) {
        const t = generateTask(level, { d: 0.5, taskNo: k % 5, avoid: recent, rnd: r });
        expect(recent).not.toContain(t.key);
        recent.push(t.key);
      }
    }
  });
});

/** Правильное решение задания по шагам (until — остановиться перед шагом). */
function solve(s0, until = null) {
  let s = s0;
  const t = s.task;
  const act = (a) => { s = roundReducer(s, a); };
  for (let guard = 0; guard < 20 && !s.done; guard++) {
    const step = s.steps[s.si];
    if (step === until) break;
    if (step === 'deriv') act({ type: 'choose', i: s.options.findIndex(o => o.ok) });
    if (step === 'zeros') {
      if (!t.zeros.length) act({ type: 'noRoots' });
      for (const z of t.zeros) {
        for (const ch of numRaw(z.v)) act({ type: 'rootKey', key: ch });
        act({ type: 'addRoot' });
      }
    }
    if (step === 'signs') t.gaps.forEach((g, k) => { act({ type: 'sign', i: k }); if (g.sign < 0) act({ type: 'sign', i: k }); });
    if (step === 'extrema') t.ext.forEach((e, i) => { if (e) { act({ type: 'mark', i }); if (e === 'min') act({ type: 'mark', i }); } });
    if (step === 'pick') act({ type: 'pick', i: t.answerIdx });
    if (step === 'value') for (const ch of numRaw(t.answer.v)) act({ type: 'rootKey', key: ch });
    act({ type: 'check' });
  }
  return s;
}

describe('пошаговое решение', () => {
  it('правильное решение проходит без ошибок и даёт 100 очков', () => {
    for (const { level, task } of TASKS) {
      const s = solve(newRound(task, level, { rnd: seeded(1) }));
      expect(s.done, `${task.tex}: ${s.msg?.text}`).toBe(true);
      expect(s.errors).toEqual({});
      expect(s.result.points).toBe(100);
      expect(s.msg.text).toContain(`Ответ: ${numRaw(task.answer.v)}`);
    }
  });

  it('отметка экстремума идёт по кругу', () => {
    expect([null, 'max', 'min'].map(nextMark)).toEqual(['max', 'min', null]);
  });

  it('ошибка отнимает жизнь и объясняет; третья показывает шаг', () => {
    const { task } = TASKS.find(x => x.level === 3 && x.task.family === 'cubic');
    let s = newRound(task, 3, { rnd: seeded(3) });
    expect(s.steps[0]).toBe('deriv');
    s = roundReducer(s, { type: 'check' });
    expect(s.msg.kind).toBe('info');
    expect(s.hearts).toBe(LIVES);
    const wrong = s.options.findIndex(o => !o.ok);
    s = roundReducer(s, { type: 'choose', i: wrong });
    s = roundReducer(s, { type: 'check' });
    expect(s.hearts).toBe(LIVES - 1);
    expect(s.msg.text).toBe(s.options[wrong].why);
    s = roundReducer(s, { type: 'check' });
    s = roundReducer(s, { type: 'check' });
    expect(s.hearts).toBe(0);
    expect(s.revealed).toBe(true);
    expect(s.options[s.choice].ok).toBe(true);
    expect(s.shown).toEqual(['deriv']);
    expect(roundReducer(s, { type: 'choose', i: wrong })).toBe(s);
    s = roundReducer(s, { type: 'next' });
    expect(s.steps[s.si]).toBe('zeros');
    expect(stepPassed(s, 'deriv')).toBe(true);
  });

  it('нули: лишний корень, «нулей нет» при нулях и неполный список — ошибки', () => {
    const { task } = TASKS.find(x => x.level === 2 && x.task.zeros.length === 2);
    let s = newRound(task, 2, { rnd: seeded(4) });
    s = roundReducer(s, { type: 'noRoots' });
    s = roundReducer(s, { type: 'check' });
    expect(s.msg.text).toContain('есть нули');
    const extra = task.zeros[1].v + 1;
    for (const ch of numRaw(extra)) s = roundReducer(s, { type: 'rootKey', key: ch });
    s = roundReducer(s, { type: 'addRoot' });
    s = roundReducer(s, { type: 'check' });
    expect(s.msg.text).toContain('не нуль производной');
    s = roundReducer(s, { type: 'removeRoot', i: 0 });
    for (const ch of numRaw(task.zeros[0].v)) s = roundReducer(s, { type: 'rootKey', key: ch });
    s = roundReducer(s, { type: 'addRoot' });
    s = roundReducer(s, { type: 'check' });
    expect(s.revealed).toBe(true);
    expect(s.roots.map(r => r.v)).toEqual(task.zeros.map(z => z.v));
  });

  it('у монотонных функций верно «Нулей нет»', () => {
    const { level, task } = TASKS.find(x => x.task.zeros.length === 0 && LEVELS[x.level - 1].families.includes('trig'));
    let s = newRound(task, level, { rnd: seeded(5) });
    s = roundReducer(s, { type: 'choose', i: s.options.findIndex(o => o.ok) });
    s = roundReducer(s, { type: 'check' });
    s = roundReducer(s, { type: 'noRoots' });
    s = roundReducer(s, { type: 'check' });
    expect(s.msg.text).toContain('не обращается');
    expect(s.errors).toEqual({});
  });

  it('выбор точки на отрезке: неверная — объяснение по монотонности', () => {
    const { level, task } = TASKS.find(x => x.task.kind === 'segment' && x.task.candidates.length >= 3);
    let s = newRound(task, level, { rnd: seeded(6) });
    s = solve(s, 'pick');
    expect(s.steps[s.si]).toBe('pick');
    const wrong = task.candidates.find(i => i !== task.answerIdx);
    s = roundReducer(s, { type: 'pick', i: wrong });
    s = roundReducer(s, { type: 'check' });
    expect(s.hearts).toBe(LIVES - 1);
    expect(s.msg.text).toMatch(/отрезке/);
  });
});

describe('прогресс', () => {
  it('итог задания — в общий прогресс с шагами тренажёра', () => {
    const { level, task } = TASKS.find(x => x.level === 4);
    const s = solve(newRound(task, level, { rnd: seeded(8) }));
    const payload = { level, taskNo: 0, tex: task.tex, errors: s.errors, shown: s.shown, steps: s.steps };
    const { progress, outcome } = applyTaskResult(emptyProgress(), payload, EXTREMUM_CONFIG);
    expect(outcome.points).toBe(100);
    expect(progress.steps.value).toEqual({ tasks: 1, errors: 0, shown: 0 });
    expect(progress.log[0].tex).toBe(task.tex);
    expect(task.tex.length).toBeLessThan(1500);
  });
});
