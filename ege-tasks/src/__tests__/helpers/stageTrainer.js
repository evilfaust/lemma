// Общее для сторожей тренажёров «цепочкой шагов» (utils/lab/stageGame.js):
// набор заданий, отрисовка всех формул, прохождение как учеником, промежутки.
import katex from 'katex';
import { expect } from 'vitest';
import { newRound, roundReducer } from '../../utils/lab/stageGame';
import { evalTex } from './texEval';

export function seeded(seed) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 2 ** 32; };
}
const EPS = 1e-9;
export const close = (a, b) => Math.abs(a - b) < 1e-7 * Math.max(1, Math.abs(b));

export function tasksOf(core, perLevel = 50, seed = 7) {
  const rnd = seeded(seed), out = [];
  for (let level = 1; level <= core.LEVEL_COUNT; level++) {
    for (let k = 0; k < perLevel; k++) out.push({ level, task: core.generateTask(level, { taskNo: k % 5, rnd }) });
  }
  return out;
}

const renderTex = (t) => expect(() => katex.renderToString(t, { throwOnError: true }), t).not.toThrow();
/** Текст с формулами в $…$: доллары парные, формулы рисуются, следов сборки нет. */
export function renderText(t) {
  expect((t.match(/\$/g) || []).length % 2, t).toBe(0);
  expect((t.match(/\*\*/g) || []).length % 2, t).toBe(0);
  expect(t).not.toMatch(/undefined|NaN|\[object|null/);
  for (const m of t.matchAll(/\$([^$]+)\$/g)) renderTex(m[1]);
}

/** Всё, что увидит ученик, рисуется; у каждого неверного варианта — пояснение. */
export function checkTexts(core, TASKS, { textLog = false } = {}) {
  for (const { task } of TASKS) {
    (textLog ? renderText : renderTex)(task.tex);
    renderText(task.question);
    renderText(task.finishText || '');
    expect(task.tex.length).toBeLessThanOrEqual(1500);
    expect(task.steps).toEqual(task.stages.map(s => s.key));
    for (const k of task.steps) expect(core.STEP_KEYS).toContain(k);
    for (const st of task.stages) {
      for (const t of [st.lead, st.label, st.fact, st.factLabel && null]) if (t) renderTex(t);
      for (const t of [st.leadText, st.factText, st.hint, st.missHint, st.okText]) if (t) renderText(t);
      if (st.kind === 'choice') {
        expect(st.options.filter(o => o.ok)).toHaveLength(1);
        expect(st.options[st.answer].ok).toBe(true);
        expect(new Set(st.options.map(o => o.tex || o.text)).size).toBe(st.options.length);
      }
      for (const o of [...(st.options || []), ...(st.kind === 'marks' ? st.items : [])]) {
        if (o.tex) renderTex(o.tex);
        if (o.text) renderText(o.text);
        if (!o.ok) { expect(o.why?.length, `${task.tex}: ${o.tex || o.text}`).toBeGreaterThan(12); renderText(o.why); }
      }
      if (st.table) {
        for (const c of st.table.cols) renderText(c);
        for (const r of st.table.rows) { expect(r.cells).toHaveLength(st.table.cols.length); for (const c of r.cells) if (c && c !== '?') renderTex(c); }
      }
    }
  }
}

/** Разных заданий на уровне не меньше min; лесенка покрывает шаги. */
export function checkVariety(core, TASKS, min = 15) {
  for (let l = 1; l <= core.LEVEL_COUNT; l++) {
    const keys = new Set(TASKS.filter(x => x.level === l).map(x => x.task.key));
    expect(keys.size, `уровень ${l}`).toBeGreaterThanOrEqual(min);
  }
  const rows = core.ladder();
  expect(rows.map(r => r.key)).toEqual(core.STEP_KEYS);
  for (const { level, task } of TASKS) {
    for (const k of new Set(task.steps)) expect(rows.find(r => r.key === k).cells[level - 1], `${k}, уровень ${level}`).toBe('self');
  }
  for (const r of rows) expect(r.from, r.key).toBeGreaterThan(0);
}

/** Как ученик набирает число: −1/2 · 2√3/3 · √3 · 1,5. */
export function typed(v, tex) {
  const t = String(tex ?? '').replace(/\\d?frac\{([^{}]*(?:\{[^{}]*\})?[^{}]*)\}\{([^{}]*(?:\{[^{}]*\})?[^{}]*)\}/g, '$1/$2')
    .replace(/\\sqrt\{(\d+)\}/g, '√$1').replace(/\{,\}/g, ',').replace(/\s/g, '');
  return /^[-\d/√,+]+$/.test(t) ? t : String(Math.round(v * 1e9) / 1e9).replace('.', ',');
}

/** Пройти задание без ошибок — так, как это делает ученик. */
export function playThrough(task, level) {
  let s = newRound(task, level);
  const act = (a) => { s = roundReducer(s, a); };
  const type = (text) => { for (const key of text) act({ type: 'rootKey', key }); };
  for (const st of task.stages) {
    if (st.kind === 'choice') act({ type: 'choose', i: st.answer });
    else if (st.kind === 'verdict') st.items.forEach((it, i) => act({ type: 'verdict', i, ok: it.ok }));
    else if (st.kind === 'marks') st.items.forEach((it, i) => it.ok && act({ type: 'mark', i }));
    else if (st.kind === 'value') type(typed(st.v));
    else for (const r of st.roots) { type(typed(r.v, r.tex)); act({ type: 'addRoot' }); }
    act({ type: 'check' });
  }
  expect(s.done, `${task.tex}: ${JSON.stringify(s.msg)}`).toBe(true);
  expect(s.errors).toEqual({});
}

// ─── Неравенства ─────────────────────────────────────────────────────────────
const same = (a, b) => Math.abs(a - b) <= 1e-9 * (b === 0 ? 1 : Math.max(Math.abs(a), Math.abs(b)));
export const REL = { '>': (a, b) => a > b && !same(a, b), '<': (a, b) => a < b && !same(a, b), '\\ge': (a, b) => a >= b || same(a, b), '\\le': (a, b) => a <= b || same(a, b) };
/** «A op B» → (x) => выполняется ли (по напечатанному). */
export function holdsIneq(tex) {
  const [l, op, r] = tex.split(/ (>|<|\\ge|\\le) /);
  return (x) => { const a = evalTex(l, x), b = evalTex(r, x); return Number.isFinite(a) && Number.isFinite(b) && REL[op](a, b); };
}
/** «(a;\ b] \cup …» → принадлежность; points — концы. */
export function setMember(tex) {
  const pieces = tex.replace(/^[xt] \\in /, '').split(' \\cup ').map(p => {
    const m = p.match(/^([([])(.+);\\ (.+)([)\]])$/);
    if (!m) throw new Error(`промежуток не разобран: ${p}`);
    const lo = m[2] === '-\\infty' ? -Infinity : evalTex(m[2]), hi = m[3] === '+\\infty' ? Infinity : evalTex(m[3]);
    return { lo, hi, in: x => (m[1] === '[' ? x >= lo - EPS : x > lo + EPS) && (m[4] === ']' ? x <= hi + EPS : x < hi - EPS) };
  });
  const f = (x) => pieces.some(p => p.in(x));
  f.points = pieces.flatMap(p => [p.lo, p.hi]).filter(Number.isFinite);
  return f;
}
const GRID = Array.from({ length: 129 }, (_, k) => (k - 64) / 8);
/** Точки проверки: сетка, концы и их окрестности. */
export const probes = (...fs) => [...GRID, ...fs.flatMap(f => f.points || []).flatMap(p => [p, p - 1e-5, p + 1e-5])];
