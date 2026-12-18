// @vitest-environment node
// Тренажёр «Числа и неравенства» (ЕГЭ база №18): уровни, ход по строкам,
// проверка шагов и итог в общий прогресс. Сами задания сторожит
// base18Tasks.test.js (пересчёт по напечатанному условию).
import { describe, it, expect } from 'vitest';
import {
  LEVELS, LEVEL_COUNT, STEP_KEYS, stepsFor, ladder, generateTask,
} from '../utils/lab/base18Trainer';
import { newRound, roundReducer, shadeAnswer, answerCells, BASE18_CONFIG } from '../utils/lab/base18Game';
import { numTex } from '../utils/base18Tasks';
import { applyTaskResult, emptyProgress, LIVES } from '../utils/lab/trainerGame';

function seeded(seed) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 2 ** 32; };
}

const TASKS = [];
const rnd = seeded(77);
for (let level = 1; level <= LEVEL_COUNT; level++) {
  for (let k = 0; k < 12; k++) TASKS.push({ level, task: generateTask(level, { taskNo: k % 5, rnd }) });
}

const typeNumber = (act, v) => { for (const ch of numTex(v).replace('{,}', ',')) act({ type: 'rootKey', key: ch }); };

/** Правильное решение по строкам; until — остановиться перед шагом. */
function solve(s0, until = null) {
  let s = s0;
  const act = (a) => { s = roundReducer(s, a); };
  for (let guard = 0; guard < 40 && !s.done; guard++) {
    const step = s.steps[s.si];
    if (step === until) break;
    const item = s.task.items[s.row];
    if (step === 'estimate') act({ type: 'estimate', k: Math.floor(item.v) });
    if (step === 'bounds') for (const r of item.crit) { typeNumber(act, r); act({ type: 'addRoot' }); }
    if (step === 'shade') {
      const right = shadeAnswer(item);
      right.gaps.forEach((g, i) => { act({ type: 'gap', i }); if (!g) act({ type: 'gap', i }); });
      right.pts.forEach((p, i) => { if (p) act({ type: 'point', i }); });
    }
    if (step === 'match') act({ type: 'choose', i: item.target });
    act({ type: 'check' });
  }
  return s;
}

describe('уровни', () => {
  it('десять уровней, шаги по видам заданий', () => {
    expect(LEVEL_COUNT).toBe(10);
    expect(stepsFor(1, 'segments')).toEqual(['estimate']);
    expect(stepsFor(3, 'points')).toEqual(['estimate', 'match']);
    expect(stepsFor(6, 'ineq')).toEqual(['shade', 'match']);
    expect(stepsFor(8, 'ineq')).toEqual(['bounds', 'shade', 'match']);
    for (let lv = 1; lv <= LEVEL_COUNT; lv++) for (const k of LEVELS[lv - 1].kinds.flatMap(e => e.any || [e])) {
      expect(stepsFor(lv, k.kind).every(x => STEP_KEYS.includes(x))).toBe(true);
    }
    const rows = ladder();
    expect(rows.map(r => r.key)).toEqual(STEP_KEYS);
    expect(rows.find(r => r.key === 'bounds').from).toBe(7);
    expect(rows.find(r => r.key === 'shade').from).toBe(6);
    expect(rows.find(r => r.key === 'match').from).toBe(3);
  });
  it('виды заданий уровня идут по номеру задания; повтор подряд не выпадает', () => {
    for (const { level, task } of TASKS) expect(LEVELS[level - 1].kinds.flatMap(k => k.any || [k]).map(k => k.kind)).toContain(task.kind);
    const kinds10 = new Set(TASKS.filter(x => x.level === 10).map(x => x.task.kind));
    expect(kinds10.has('ineq')).toBe(true);
    expect(kinds10.size).toBeGreaterThanOrEqual(4);
    const kinds5 = new Set(TASKS.filter(x => x.level === 5).map(x => x.task.kind));
    expect([...kinds5].sort()).toEqual(['mline', 'mnline', 'mnseg', 'mvalue']);
    const recent = [];
    for (let k = 0; k < 8; k++) {
      const t = generateTask(4, { taskNo: k % 5, avoid: recent, rnd });
      expect(recent).not.toContain(t.key);
      recent.push(t.key);
    }
  });
});

describe('ход задания', () => {
  it('правильное решение всех заданий: 100 очков и ответ из бланка', () => {
    for (const { level, task } of TASKS) {
      const s = solve(newRound(task, level));
      expect(s.done, `${task.tex}: ${s.msg?.text}`).toBe(true);
      expect(s.errors).toEqual({});
      expect(s.result.points).toBe(100);
      expect(answerCells(s).join('')).toBe(task.answer);
      expect(s.msg.text).toContain(`Ответ: ${task.answer}`);
    }
  });

  it('оценка: неверный отрезок — жизнь и объяснение; три ошибки — показ', () => {
    const { level, task } = TASKS.find(x => x.task.kind === 'segments');
    let s = newRound(task, level);
    s = roundReducer(s, { type: 'check' });
    expect(s.msg.kind).toBe('info');
    const k = Math.floor(task.items[0].v);
    for (let i = 0; i < LIVES; i++) {
      s = roundReducer(s, { type: 'estimate', k: k + 1 });
      s = roundReducer(s, { type: 'check' });
    }
    expect(s.hearts).toBe(0);
    expect(s.revealed).toBe(true);
    expect(s.est).toBe(k);
    expect(s.msg.text).toContain(task.items[0].why);
    s = roundReducer(s, { type: 'next' });
    expect(s.row).toBe(1);
    expect(s.picks[0]).toBe(task.items[0].target);
  });

  it('особые точки: лишняя и неполный список — ошибки', () => {
    const { level, task } = TASKS.find(x => x.level === 8);
    const item = task.items[0];
    let s = newRound(task, level);
    typeNumber(a => { s = roundReducer(s, a); }, Math.max(...item.crit) + 5);
    s = roundReducer(s, { type: 'addRoot' });
    s = roundReducer(s, { type: 'check' });
    expect(s.msg.text).toContain('не особая точка');
    s = roundReducer(s, { type: 'removeRoot', i: 0 });
    typeNumber(a => { s = roundReducer(s, a); }, item.crit[0]);
    s = roundReducer(s, { type: 'addRoot' });
    s = roundReducer(s, { type: 'check' });
    if (item.crit.length > 1) expect(s.msg.text).toContain('не все особые точки');
    else expect(s.steps[s.si]).toBe('shade');
  });

  it('решение на прямой: неверный промежуток — подстановка числа', () => {
    const { level, task } = TASKS.find(x => x.level === 6);
    let s = newRound(task, level);
    expect(s.steps[s.si]).toBe('shade');
    expect(s.roots.map(r => r.v)).toEqual(task.items[0].crit);
    const right = shadeAnswer(task.items[0]);
    right.gaps.forEach((g, i) => { s = roundReducer(s, { type: 'gap', i }); if (g) s = roundReducer(s, { type: 'gap', i }); });
    s = roundReducer(s, { type: 'check' });
    expect(s.hearts).toBe(LIVES - 1);
    expect(s.msg.text).toMatch(/при \$x = .*\$ левая часть/);
  });

  it('пара для неравенства: чужое решение — ошибка', () => {
    const { level, task } = TASKS.find(x => x.level === 9);
    let s = solve(newRound(task, level), 'match');
    expect(s.steps[s.si]).toBe('match');
    const wrong = (task.items[0].target + 1) % 4;
    s = roundReducer(s, { type: 'choose', i: wrong });
    s = roundReducer(s, { type: 'check' });
    expect(s.hearts).toBe(LIVES - 1);
    expect(s.msg.text).toContain('другое решение');
  });

  it('m и n: оценка по двум числам, у отрезков — сразу пара, у точек — выбор', () => {
    const seg = TASKS.find(x => x.task.kind === 'mnseg');
    let s = newRound(seg.task, seg.level);
    expect(s.steps).toEqual(['estimate']);
    s = roundReducer(s, { type: 'estimate', k: Math.floor(seg.task.items[0].v) + 1 });
    s = roundReducer(s, { type: 'check' });
    expect(s.msg.text).toMatch(/По рисунку \$m \\approx .*\$, \$n \\approx/);
    const pts = TASKS.find(x => x.task.kind === 'mnline');
    s = solve(newRound(pts.task, pts.level), 'match');
    expect(s.steps).toEqual(['estimate', 'match']);
    s = roundReducer(s, { type: 'choose', i: (pts.task.items[0].target + 1) % 4 });
    s = roundReducer(s, { type: 'check' });
    expect(s.msg.text).toContain('$n \\approx');
  });

  it('точки на прямой: оценка, затем выбор точки', () => {
    const { level, task } = TASKS.find(x => x.task.kind === 'mline');
    let s = solve(newRound(task, level), 'match');
    expect(s.steps[s.si]).toBe('match');
    const wrong = (task.items[0].target + 1) % 4;
    s = roundReducer(s, { type: 'choose', i: wrong });
    s = roundReducer(s, { type: 'check' });
    expect(s.msg.text).toContain('Найди точку');
  });
});

describe('прогресс', () => {
  it('итог задания уходит в общий прогресс с шагами тренажёра', () => {
    const { level, task } = TASKS.find(x => x.level === 8);
    const s = solve(newRound(task, level));
    const payload = { level, taskNo: 0, tex: task.tex, errors: s.errors, shown: s.shown, steps: s.steps };
    const { progress, outcome } = applyTaskResult(emptyProgress(), payload, BASE18_CONFIG);
    expect(outcome.points).toBe(100);
    expect(progress.steps.shade).toEqual({ tasks: 1, errors: 0, shown: 0 });
    expect(task.tex.length).toBeLessThan(1500);
  });
});
