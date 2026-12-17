// Сторож тренажёра «Метод интервалов»: каждое задание каждого уровня
// пересчитывается по НАПЕЧАТАННОМУ условию, а пошаговое решение проходится
// действиями ученика до конца без ошибок.
import { describe, it, expect } from 'vitest';
import katex from 'katex';
import {
  LEVELS, LEVEL_COUNT, TASKS_PER_LEVEL, generateTask, stepsFor, taskFeatures, ladder,
} from '../utils/lab/intervalTrainer';
import {
  parseRoot, parseAnswer, members, canonTokens, newRound, roundReducer, currentStep,
  roofMembers, applyTaskResult, emptyProgress, scoreTask, starsFor, answerValues, ANSWER_KEYS,
} from '../utils/lab/intervalGame';
import { OPS } from '../utils/inequalityCore';

// ─── Независимый разбор условия ──────────────────────────────────────────────
function readBraced(tex, start) {
  let depth = 0;
  for (let j = start; j < tex.length; j++) {
    if (tex[j] === '{') depth++;
    else if (tex[j] === '}') { depth--; if (depth === 0) return { body: tex.slice(start + 1, j), end: j }; }
  }
  throw new Error(`скобки: ${tex}`);
}
function expandFractions(tex) {
  const i = tex.indexOf('\\dfrac{');
  if (i === -1) return tex;
  const numer = readBraced(tex, i + '\\dfrac'.length);
  const denom = readBraced(tex, numer.end + 1);
  return expandFractions(`${tex.slice(0, i)}((${expandFractions(numer.body)})/(${expandFractions(denom.body)}))${tex.slice(denom.end + 1)}`);
}
function evalSide(tex, x) {
  let e = expandFractions(tex)
    .replace(/\\left|\\right/g, '').replace(/\s+/g, '')
    .replace(/\^\{(\d+)\}/g, '**$1').replace(/\^(\d)/g, '**$1')
    .replace(/([\d)])(?=x)/g, '$1*').replace(/([\dx)])(?=\()/g, '$1*');
  e = e.replace(/x/g, `(${x})`);
  e = e.replace(/(^|[-+*/(])-(?=\()/g, '$1(-1)*');
  // eslint-disable-next-line no-new-func
  return Function(`"use strict"; return (${e});`)();
}
const OP_TOKENS = [['\\leqslant', 'le'], ['\\geqslant', 'ge'], ['<', 'lt'], ['>', 'gt']];
function split(tex) {
  for (const [token, op] of OP_TOKENS) {
    const i = tex.indexOf(token);
    if (i !== -1) return { op, left: tex.slice(0, i) };
  }
  throw new Error(`знак: ${tex}`);
}
/** Входит ли x в решение — по напечатанному условию. */
function holds(tex, x, atPoint = false) {
  const { op, left } = split(tex);
  const v = evalSide(left, x);
  if (!Number.isFinite(v)) return false;                           // полюс
  if (atPoint) {
    if (Math.abs(v) > 1e9) return false;                           // полюс с иррациональным корнем
    if (Math.abs(v) < 1e-9) return !OPS[op].strict;
  }
  return OPS[op].test(v, 0);
}

function seeded(seed) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 2 ** 32; };
}

function* allTasks(perCell = 6) {
  for (let level = 1; level <= LEVEL_COUNT; level++) {
    for (let taskNo = 0; taskNo < TASKS_PER_LEVEL; taskNo++) {
      for (let k = 0; k < perCell; k++) {
        const rnd = seeded(level * 1000 + taskNo * 100 + k);
        yield generateTask(level, { d: taskNo / (TASKS_PER_LEVEL - 1), taskNo, rnd });
      }
    }
  }
}

/** Решить задание действиями ученика без ошибок. */
function solve(task) {
  let s = newRound(task, task.level, { rnd: seeded(7) });
  const t = task;
  const act = (a) => { s = roundReducer(s, a); };
  for (let guard = 0; !s.done && guard < 20; guard++) {
    const step = currentStep(s);
    if (step === 'roots') {
      for (const p of t.points) {
        // Корень набирается так, как его прочтёт ученик с подписи.
        for (const ch of texToKeys(p.tex)) act({ type: 'rootKey', key: ch });
        act({ type: 'addRoot' });
      }
    }
    if (step === 'order') for (let i = 0; i < t.K; i++) act({ type: 'place', i });
    if (step === 'mult') t.points.forEach((p, i) => { if (p.even) act({ type: 'cup', i }); });
    if (step === 'fill') t.fills.forEach((f, i) => { act({ type: 'fill', i }); if (!f) act({ type: 'fill', i }); });
    if (step === 'signs') t.signs.forEach((v, i) => { act({ type: 'sign', i }); if (v < 0) act({ type: 'sign', i }); });
    if (step === 'roofs') {
      for (let i = 0; i <= t.K; i++) if (t.exp[2 * i]) act({ type: 'roof', i });
      for (let i = 0; i < t.K; i++) if (t.exp[2 * i + 1] && !t.exp[2 * i] && !t.exp[2 * i + 2]) act({ type: 'pointRoof', i });
    }
    if (step === 'answer') for (const token of canonTokens(t)) act({ type: 'token', token });
    act({ type: 'check' });
    if (s.msg?.kind === 'err' || s.msg?.kind === 'info') throw new Error(`${t.tex} · шаг ${step}: ${s.msg.text}`);
  }
  return s;
}

/** Подпись корня → клавиши тренажёра. */
function texToKeys(tex) {
  return tex
    .replace(/\\frac\{(.+?)\}\{(.+?)\}/g, '$1/$2')
    .replace(/\\sqrt\{(\d+)\}/g, '√$1')
    .replace(/\s+/g, '')
    .split('');
}

describe('уровни и лесенка', () => {
  it('десять уровней, шаги добавляются по одному-два', () => {
    expect(LEVELS).toHaveLength(10);
    expect(stepsFor(1)).toEqual(['order', 'signs']);
    expect(stepsFor(2)).toEqual(['order', 'fill', 'signs']);
    expect(stepsFor(3)).toEqual(['order', 'fill', 'signs', 'roofs', 'answer']);
    expect(stepsFor(4)).toEqual(['order', 'mult', 'fill', 'signs', 'roofs', 'answer']);
    expect(stepsFor(5)).toEqual(['roots', 'order', 'mult', 'fill', 'signs', 'roofs', 'answer']);
    const rows = ladder();
    expect(rows.find(r => r.key === 'roots').from).toBe(5);
    expect(rows.find(r => r.key === 'mult').cells.slice(0, 3)).toEqual(['none', 'none', 'none']);
  });
});

describe('задания: ответ сверяется с напечатанным условием', () => {
  const tasks = [...allTasks()];
  it('каждое задание собрано и рендерится KaTeX', () => {
    expect(tasks).toHaveLength(LEVEL_COUNT * TASKS_PER_LEVEL * 6);
    for (const t of tasks) {
      expect(t.K).toBeGreaterThanOrEqual(2);
      expect(t.K).toBeLessThanOrEqual(6);
      expect(() => katex.renderToString(t.tex, { throwOnError: true })).not.toThrow();
      for (const p of t.points) expect(() => katex.renderToString(p.tex, { throwOnError: true })).not.toThrow();
    }
  });
  it('лента ответа совпадает с подстановкой в условие', () => {
    for (const t of tasks) {
      const v = t.points.map(p => p.v);
      for (let i = 0; i <= t.K; i++) {
        const x = i === 0 ? v[0] - 1 : i === t.K ? v[t.K - 1] + 1 : (v[i - 1] + v[i]) / 2;
        expect(holds(t.tex, x), `${t.tex}: промежуток ${i}`).toBe(t.exp[2 * i]);
        if (i < t.K) expect(holds(t.tex, v[i], true), `${t.tex}: точка ${v[i]}`).toBe(t.exp[2 * i + 1]);
      }
    }
  });
  it('подпись корня читается вводом ученика в то же число', () => {
    for (const t of tasks) for (const p of t.points) {
      const r = parseRoot(texToKeys(p.tex).join(''));
      expect(r, p.tex).not.toBeNull();
      expect(Math.abs(r.v - p.v)).toBeLessThan(1e-9);
    }
  });
  it('уровни несут свои особенности', () => {
    const byLevel = (n) => tasks.filter(t => t.level === n);
    expect(byLevel(1).every(t => t.op === 'gt' || t.op === 'lt')).toBe(true);
    expect(byLevel(1).every(t => t.points.every(p => Number.isInteger(p.v)))).toBe(true);
    expect(byLevel(2).some(t => t.points.some(p => !Number.isInteger(p.v)))).toBe(true);
    expect(byLevel(4).every(t => { const f = taskFeatures(t); return f.iso || f.hole; })).toBe(true);
    expect(byLevel(4).some(t => taskFeatures(t).iso)).toBe(true);
    expect(byLevel(5).every(t => t.hasDenom)).toBe(true);
    expect(byLevel(6).some(t => t.points.some(p => /\\frac/.test(p.tex)))).toBe(true);
    expect(byLevel(7).every(t => t.points.some(p => /\\sqrt/.test(p.tex)))).toBe(true);
    expect(byLevel(8).every(t => t.expr.numer.concat(t.expr.denom).some(f => f.kind === 'quad'))).toBe(true);
    expect(byLevel(9).every(t => t.expr.numer.concat(t.expr.denom).some(f => f.kind === 'quad'))).toBe(true);
  });
  it('задания уровня не повторяются', () => {
    for (let level = 1; level <= LEVEL_COUNT; level++) {
      const texts = tasks.filter(t => t.level === level).map(t => t.tex);
      expect(new Set(texts).size / texts.length, `уровень ${level}`).toBeGreaterThan(0.9);
    }
  });
  it('пошаговое решение проходит без ошибок и даёт 100 очков', () => {
    for (const t of tasks) {
      const s = solve(t);
      expect(s.done).toBe(true);
      expect(s.errors).toEqual({});
      expect(s.result.points).toBe(100);
      expect(members(parseAnswer(s.tokens).parts, t.K)).toEqual(t.exp);
      expect(roofMembers(s)).toEqual(t.exp);
    }
  });
});

describe('ввод и проверка шагов', () => {
  it('читает запись корней', () => {
    expect(parseRoot('3').v).toBe(3);
    expect(parseRoot('-2/5').v).toBeCloseTo(-0.4);
    expect(parseRoot('−2/5').tex).toBe('-\\frac{2}{5}');
    expect(parseRoot('0,4').v).toBeCloseTo(0.4);
    expect(parseRoot('0.4').tex).toBe('0{,}4');
    expect(parseRoot('√7').v).toBeCloseTo(Math.sqrt(7));
    expect(parseRoot('2√3').v).toBeCloseTo(2 * Math.sqrt(3));
    expect(parseRoot('1+√2').v).toBeCloseTo(1 + Math.SQRT2);
    expect(parseRoot('1-√2').v).toBeCloseTo(1 - Math.SQRT2);
    expect(parseRoot('-√5/2').v).toBeCloseTo(-Math.sqrt(5) / 2);
    for (const bad of ['', ',', '2,', '3/0', '1++2', 'x', '√']) expect(parseRoot(bad)).toBeNull();
  });
  it('ошибка отнимает жизнь, третья показывает шаг', () => {
    const t = generateTask(1, { d: 0, rnd: seeded(3) });
    let s = newRound(t, 1, { rnd: seeded(1) });
    const wrong = [...t.points.keys()].reverse();
    for (const i of wrong) s = roundReducer(s, { type: 'place', i });
    s = roundReducer(s, { type: 'check' });
    expect(s.hearts).toBe(2);
    expect(s.msg.kind).toBe('err');
    s = roundReducer(s, { type: 'check' });
    s = roundReducer(s, { type: 'check' });
    expect(s.hearts).toBe(0);
    expect(s.revealed).toBe(true);
    expect(s.placed).toEqual([...t.points.keys()]);
    expect(roundReducer(s, { type: 'unplace', j: 0 })).toBe(s);            // во время показа правки нет
    s = roundReducer(s, { type: 'next' });
    expect(currentStep(s)).toBe('signs');
  });
  it('неполная запись ответа — подсказка, а не ошибка', () => {
    const t = generateTask(3, { d: 0, rnd: seeded(5) });
    const s0 = { ...newRound(t, 3, { rnd: seeded(1) }), si: stepsFor(3).indexOf('answer') };
    const s = roundReducer(roundReducer(s0, { type: 'token', token: ANSWER_KEYS[0] }), { type: 'check' });
    expect(s.msg.kind).toBe('info');
    expect(s.hearts).toBe(3);
    expect(answerValues(t.K)).toHaveLength(t.K + 2);
  });
});

describe('очки и прогресс', () => {
  it('очки за задание и звёзды за уровень', () => {
    expect(scoreTask(0, 0)).toEqual({ points: 100, streak: 1, failed: false });
    expect(scoreTask(0, 2)).toEqual({ points: 120, streak: 3, failed: false });
    expect(scoreTask(1, 2)).toEqual({ points: 70, streak: 0, failed: false });
    expect(scoreTask(2, 0).points).toBe(40);
    expect(scoreTask(3, 4)).toEqual({ points: 0, streak: 0, failed: true });
    expect([0, 1, 2, 4, 5, 9].map(starsFor)).toEqual([3, 3, 2, 2, 1, 1]);
  });
  it('пять заданий закрывают уровень, рекорд не падает', () => {
    let p = emptyProgress();
    const pass = (errs) => {
      let out;
      errs.forEach((e, taskNo) => {
        out = applyTaskResult(p, { level: 2, taskNo, tex: 'x', errors: e ? { signs: e } : {}, steps: ['order', 'signs'] }, '2026-12-18T10:00:00Z');
        p = out.progress;
      });
      return out.outcome;
    };
    const first = pass([0, 0, 0, 0, 0]);
    expect(first.levelDone).toMatchObject({ stars: 3, score: 600, newBest: true });
    expect(p.best[2]).toMatchObject({ stars: 3, score: 600, passes: 1 });
    expect(p.run[2]).toBeUndefined();
    const second = pass([3, 1, 0, 0, 0]);
    expect(second.levelDone).toMatchObject({ stars: 2, newBest: false });
    expect(p.best[2]).toMatchObject({ stars: 3, score: 600, passes: 2 });
    expect(p.steps.signs).toEqual({ tasks: 10, errors: 4, shown: 0 });
    expect(p.failed).toBe(1);
  });
  it('номер задания сверяется с прогрессом', () => {
    expect(() => applyTaskResult(emptyProgress(), { level: 1, taskNo: 2, errors: {} })).toThrow(/другом устройстве/);
  });
});
