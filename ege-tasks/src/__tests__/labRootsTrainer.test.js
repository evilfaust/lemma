// @vitest-environment node
// Тренажёр «Отбор корней на окружности» (ЕГЭ профиль №13 б).
// Сторож заданий: корни пересчитываются по НАПЕЧАТАННЫМ сериям и отрезку
// независимым вычислителем (подстановка n), а не моделью генератора.
// Дальше — ход задания по шагам, ошибки и итог в общий прогресс.
import { describe, it, expect } from 'vitest';
import katex from 'katex';
import {
  LEVELS, LEVEL_COUNT, STEP_KEYS, stepsFor, ladder, generateTask, GRID,
} from '../utils/lab/rootsTrainer';
import { newRound, roundReducer, ROOTS_CONFIG } from '../utils/lab/rootsGame';
import { applyTaskResult, emptyProgress, LIVES } from '../utils/lab/trainerGame';
import { compileFn } from './helpers/fnTexEval';

function seeded(seed) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 2 ** 32; };
}
const render = (t) => katex.renderToString(t, { throwOnError: true });
const val = (tex) => compileFn(tex)(0);

/** Серии «x = …» из напечатанной строки → функции n ↦ корень (± даёт две). */
function printedSeries(famTex) {
  const body = famTex.replace(/,\\; n \\in \\mathbb\{Z\}$/, '');
  return body.split('\\;\\text{ или }\\;').flatMap(part => {
    const rhs = part.replace(/^x = /, '');
    const variants = rhs.includes('\\pm') ? [rhs.replace('\\pm', '+'), rhs.replace('\\pm', '-')] : [rhs];
    return variants.map(v => (n) => compileFn(v.replace(/n/g, `(${n})`))(0));
  });
}
const printedSegment = (segTex) => {
  const m = segTex.match(/^\\left\[(.*);\\,(.*)\\right\]$/);
  return [val(m[1]), val(m[2])];
};
const angleK = (x) => {
  const v = (x / Math.PI) * 12;
  const k = Math.round(v);
  return Math.abs(v - k) < 1e-6 ? (((k % GRID) + GRID) % GRID) : null;
};

const TASKS = [];
const rnd = seeded(13);
for (let level = 1; level <= LEVEL_COUNT; level++) {
  for (let k = 0; k < 30; k++) TASKS.push({ level, task: generateTask(level, { taskNo: k % 5, rnd }) });
}

describe('задания по напечатанному условию', () => {
  it('формулы рендерятся', () => {
    for (const { task } of TASKS) {
      for (const t of [task.famTex, task.seg.tex, task.answerTex, task.eqTex].filter(Boolean)) expect(() => render(t), t).not.toThrow();
      expect(task.tex.length).toBeLessThan(1500);
    }
  });

  it('корни на отрезке — ровно те, что дают напечатанные серии', () => {
    for (const { task } of TASKS) {
      const series = printedSeries(task.famTex);
      const [lo, hi] = printedSegment(task.seg.tex);
      expect(hi - lo).toBeGreaterThan(0);
      expect(hi - lo).toBeLessThan(2 * Math.PI - 1e-9); // дуга меньше оборота
      const found = [];
      for (const f of series) for (let n = -80; n <= 80; n++) {
        const x = f(n);
        if (x >= lo - 1e-9 && x <= hi + 1e-9 && !found.some(y => Math.abs(y - x) < 1e-9)) found.push(x);
      }
      found.sort((a, b) => a - b);
      const printed = task.answerTex.split(';\\ ').map(val);
      expect(printed.length, task.tex).toBe(found.length);
      printed.forEach((x, i) => expect(x).toBeCloseTo(found[i], 9));
      // Точки серий на окружности — те, что даёт напечатанное
      const pts = new Set();
      for (const f of series) for (let n = -24; n <= 24; n++) pts.add(angleK(f(n)));
      expect(pts.has(null)).toBe(false);
      expect([...pts].sort((a, b) => a - b)).toEqual(task.pts);
      // Хоть одна точка — вне отрезка: отбирать есть что
      expect(task.pts.length).toBeGreaterThan(new Set(found.map(angleK)).size);
    }
  });

  it('варианты корня: верный есть, все — та же точка окружности', () => {
    for (const { task } of TASKS) {
      for (const r of task.roots) {
        const xs = r.options.map(o => o.n / o.d * Math.PI);
        expect(new Set(xs).size).toBe(xs.length);
        expect(xs.length).toBeGreaterThanOrEqual(3);
        expect(xs.some(x => Math.abs(x - val(r.tex)) < 1e-9)).toBe(true);
        for (const x of xs) expect(angleK(x)).toBe(r.k);
      }
    }
  });

  it('как на ЕГЭ: уравнение и его серии; виды по номеру задания', () => {
    expect(TASKS.filter(x => x.level === 8).every(x => x.task.eqTex)).toBe(true);
    expect(TASKS.filter(x => x.level < 8).every(x => !x.task.eqTex)).toBe(true);
    for (const { level, task } of TASKS) expect(LEVELS[level - 1].series).toContain(task.kind);
  });
});

describe('уровни', () => {
  it('8 уровней; на первом дуга дана', () => {
    expect(LEVEL_COUNT).toBe(8);
    expect(stepsFor(1)).toEqual(['series', 'pick', 'values']);
    expect(stepsFor(2)).toEqual(STEP_KEYS);
    expect(ladder().map(r => [r.key, r.from])).toEqual([['series', 1], ['arc', 2], ['pick', 1], ['values', 1]]);
  });
});

/** Правильное решение; until — остановиться перед шагом. */
function solve(s0, until = null) {
  let s = s0;
  const act = (a) => { s = roundReducer(s, a); };
  for (let guard = 0; guard < 10 && !s.done; guard++) {
    const step = s.steps[s.si];
    if (step === until) break;
    const t = s.task;
    if (step === 'series') t.pts.forEach(k => act({ type: 'tap', k }));
    if (step === 'arc') { act({ type: 'tap', k: t.seg.kLo }); act({ type: 'tap', k: t.seg.kHi }); }
    if (step === 'pick') t.roots.forEach(r => act({ type: 'tap', k: r.k }));
    if (step === 'values') t.roots.forEach((r, i) => act({ type: 'value', i, v: r.options.findIndex(o => o.n * r.r.d === r.r.n * o.d) }));
    act({ type: 'check' });
  }
  return s;
}

describe('ход задания', () => {
  it('правильное решение: 100 очков и ответ', () => {
    for (const { level, task } of TASKS) {
      const s = solve(newRound(task, level));
      expect(s.done, `${task.tex}: ${s.msg?.text}`).toBe(true);
      expect(s.errors).toEqual({});
      expect(s.result.points).toBe(100);
      expect(s.msg.text).toContain(task.answerTex);
    }
  });

  it('серии: лишняя точка и пропущенная — с объяснением через n', () => {
    const { level, task } = TASKS.find(x => x.level === 3 && x.task.pts.length === 2);
    let s = newRound(task, level);
    const wrong = [...Array(GRID).keys()].find(k => !task.pts.includes(k));
    s = roundReducer(s, { type: 'tap', k: wrong });
    s = roundReducer(s, { type: 'check' });
    expect(s.msg.text).toContain('корней нет');
    s = roundReducer(s, { type: 'tap', k: wrong });
    s = roundReducer(s, { type: 'tap', k: task.pts[0] });
    s = roundReducer(s, { type: 'check' });
    expect(s.msg.text).toMatch(/При \$n = -?\d+\$ получается/);
    expect(s.hearts).toBe(LIVES - 2);
  });

  it('дуга: перепутанный конец — где эта точка на окружности; три ошибки — показ', () => {
    const { level, task } = TASKS.find(x => x.level === 4);
    let s = solve(newRound(task, level), 'arc');
    expect(s.steps[s.si]).toBe('arc');
    for (let i = 0; i < LIVES; i++) {
      s = roundReducer(s, { type: 'tap', k: (task.seg.kLo + 6) % GRID });
      s = roundReducer(s, { type: 'tap', k: task.seg.kHi });
      s = roundReducer(s, { type: 'check' });
    }
    expect(s.msg.text).toContain('Начало дуги');
    expect(s.revealed).toBe(true);
    expect(s.arc).toEqual([task.seg.kLo, task.seg.kHi]);
    s = roundReducer(s, { type: 'next' });
    expect(s.steps[s.si]).toBe('pick');
  });

  it('корни: не тот оборот — счёт от начала отрезка', () => {
    const { level, task } = TASKS.find(x => x.level === 5);
    let s = solve(newRound(task, level), 'values');
    const r = task.roots[0];
    const wrong = r.options.findIndex(o => o.n * r.r.d !== r.r.n * o.d);
    task.roots.forEach((x, i) => { s = roundReducer(s, { type: 'value', i, v: i ? x.options.findIndex(o => o.n * x.r.d === x.r.n * o.d) : wrong }); });
    s = roundReducer(s, { type: 'check' });
    expect(s.msg.text).toContain('та же точка, но не на этом отрезке');
    expect(s.msg.text).toContain(r.tex);
  });

  it('точки на дуге: только точки серий нажимаются', () => {
    const { level, task } = TASKS.find(x => x.level === 2);
    let s = solve(newRound(task, level), 'pick');
    const other = [...Array(GRID).keys()].find(k => !task.pts.includes(k));
    expect(roundReducer(s, { type: 'tap', k: other })).toBe(s);
    const off = task.pts.find(k => !task.roots.some(r => r.k === k));
    s = roundReducer(s, { type: 'tap', k: off });
    s = roundReducer(s, { type: 'check' });
    expect(s.msg.text).toContain('не на дуге');
  });

  it('итог уходит в общий прогресс', () => {
    const { level, task } = TASKS.find(x => x.level === 8);
    const s = solve(newRound(task, level));
    const payload = { level, taskNo: 0, tex: task.tex, errors: s.errors, shown: s.shown, steps: s.steps };
    const { outcome, progress } = applyTaskResult(emptyProgress(), payload, ROOTS_CONFIG);
    expect(outcome.points).toBe(100);
    expect(progress.steps.values).toEqual({ tasks: 1, errors: 0, shown: 0 });
  });
});
