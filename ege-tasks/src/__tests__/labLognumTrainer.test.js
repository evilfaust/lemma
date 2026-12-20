// @vitest-environment node
// Тренажёр «Логарифм числа» (ЕГЭ база №16, профиль №7).
// Сторож заданий: значение логарифма пересчитывается по НАПЕЧАТАННОМУ условию
// независимым вычислителем (helpers/texEval), каждая цепочка «почему»
// (0,125 = 1/8 = 2^{-3}) проверяется звено за звеном. Дальше — ход задания по
// шагам, объяснения ошибок и итог в общий прогресс.
import { describe, it, expect } from 'vitest';
import katex from 'katex';
import {
  LEVELS, LEVEL_COUNT, STEP_KEYS, CANDIDATES, stepsFor, ladder, generateTask, numberForms, ratTex,
} from '../utils/lab/lognumTrainer';
import { newRound, roundReducer, LOGNUM_CONFIG } from '../utils/lab/lognumGame';
import { applyTaskResult, emptyProgress, LIVES } from '../utils/lab/trainerGame';
import { rat, toNum, divR } from '../utils/linearExpr';
import { evalTex } from './helpers/texEval';

function seeded(seed) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 2 ** 32; };
}
const render = (t) => katex.renderToString(t, { throwOnError: true });
/** Вычислитель не знает e — подставляем число (\left/\right убраны: в них есть «e»). */
const ev = (tex) => evalTex(tex.replace(/\\left|\\right/g, '').replace(/e/g, '(2.718281828459045)'));
const close = (a, b) => Math.abs(a - b) < 1e-9 * Math.max(1, Math.abs(b));
const tNum = (t) => (t === 'e' ? Math.E : t);

const TASKS = [];
const rnd = seeded(7);
for (let level = 1; level <= LEVEL_COUNT; level++) {
  for (let k = 0; k < 60; k++) TASKS.push({ level, task: generateTask(level, { taskNo: k % 5, rnd }) });
}

describe('задания по напечатанному условию', () => {
  it('формулы рендерятся', () => {
    for (const { task } of TASKS) {
      for (const t of [task.tex, task.solutionTex, task.valueTex, task.bForm.why, task.nForm.why]) expect(() => render(t), t).not.toThrow();
    }
  });

  it('значение напечатанного логарифма — ответ задания', () => {
    for (const { task } of TASKS) {
      expect(close(ev(task.tex), toNum(task.value)), `${task.tex} = ${task.valueTex}`).toBe(true);
      expect(close(ev(task.valueTex), toNum(task.value))).toBe(true);
    }
  });

  it('основание и аргумент — степени t с заявленными показателями, цепочки верны по звеньям', () => {
    for (const { task } of TASKS) {
      const t = tNum(task.t);
      for (const [form, e] of [[task.bForm, task.beta], [task.nForm, task.nu]]) {
        const want = t ** toNum(e);
        expect(close(ev(form.tex), want), form.tex).toBe(true);
        const parts = form.why.split(' = ');
        expect(parts[0]).toBe(form.tex);
        for (const p of parts) expect(close(ev(p), want), `${form.why}: ${p}`).toBe(true);
        expect(parts[parts.length - 1]).toBe(`${task.tTex}^{${ratTex(e)}}`);
      }
      // В условии — именно эти записи
      expect(task.tex).toContain(task.nForm.tex);
      if (!task.unitBase) expect(task.tex.startsWith(`\\log_{${task.bForm.tex}}`)).toBe(true);
    }
  });

  it('ответ удобный: |x| ≤ 12, знаменатель ≤ 6; t — среди кнопок, если его выбирают', () => {
    for (const { level, task } of TASKS) {
      expect(Math.abs(toNum(task.value))).toBeLessThanOrEqual(12);
      expect(task.value.d).toBeLessThanOrEqual(6);
      if (stepsFor(level).includes('common')) expect(CANDIDATES).toContain(task.t);
      // Выбор t однозначен: основание не степень другой кнопки
      if (!task.unitBase) {
        const b = ev(task.bForm.tex);
        for (const c of CANDIDATES.filter(x => x !== task.t)) {
          const k = Math.log(b) / Math.log(c);
          const kk = Math.round(k * 12) / 12;
          expect(close(k, kk) && Math.abs(kk) > 1e-9, `${task.tex}: t = ${c}?`).toBe(false);
        }
      }
    }
  });

  it('уровни — о своём', () => {
    const of = (l) => TASKS.filter(x => x.level === l).map(x => x.task);
    for (const l of [1, 2, 3]) expect(of(l).every(t => t.unitBase)).toBe(true);
    expect(of(1).every(t => t.nForm.kind === 'int')).toBe(true);
    expect(of(2).every(t => ev(t.nForm.tex) < 1)).toBe(true);
    expect(of(3).every(t => /sqrt/.test(t.nForm.tex))).toBe(true);
    for (const l of [4, 5, 6, 7]) expect(of(l).every(t => !t.unitBase)).toBe(true);
    expect(of(4).every(t => t.bForm.kind === 'int')).toBe(true);
    expect(of(5).every(t => ev(t.bForm.tex) < 1)).toBe(true);
    expect(of(6).every(t => /sqrt/.test(t.bForm.tex))).toBe(true);
    // lg и ln встречаются на первых уровнях
    const first = [...of(1), ...of(2), ...of(3)].map(t => t.tex);
    expect(first.some(t => t.startsWith('\\lg'))).toBe(true);
    expect(first.some(t => t.startsWith('\\ln'))).toBe(true);
    // Разнообразие
    for (let l = 1; l <= LEVEL_COUNT; l++) expect(new Set(of(l).map(t => t.key)).size, `уровень ${l}`).toBeGreaterThanOrEqual(12);
  });

  it('записи чисел: 0,125 · 2√2 · 1/∛5 · √e', () => {
    const texs = (t, e, kinds) => numberForms(t, e, kinds).map(f => f.tex);
    expect(texs(2, rat(-3), ['dec'])).toEqual(['0{,}125']);
    expect(texs(2, rat(3, 2), ['mixed'])).toEqual(['2\\sqrt{2}']);
    expect(texs(5, rat(-1, 3), ['recipRoot'])).toEqual(['\\frac{1}{\\sqrt[3]{5}}']);
    expect(texs('e', rat(1, 2), ['root'])).toEqual(['\\sqrt{e}']);
    expect(texs(3, rat(-1), ['dec'])).toEqual([]); // 1/3 — не конечная дробь
  });
});

describe('лесенка уровней', () => {
  it('шаги и лесенка', () => {
    expect(LEVELS).toHaveLength(LEVEL_COUNT);
    for (let l = 1; l <= LEVEL_COUNT; l++) for (const k of stepsFor(l)) expect(STEP_KEYS).toContain(k);
    const rows = Object.fromEntries(ladder().map(r => [r.key, r]));
    expect(rows.npow.from).toBe(1);
    expect(rows.common.from).toBe(4);
    expect(rows.value.from).toBe(4);
    expect(stepsFor(LEVEL_COUNT)).toEqual(['value']);
  });
});

// ─── Ход задания ─────────────────────────────────────────────────────────────
const raw = (r) => (r.d === 1 ? String(r.n) : `${r.n}/${r.d}`);
const type = (s, text) => [...text].reduce((st, key) => roundReducer(st, { type: 'rootKey', key }), s);
const check = (s) => roundReducer(s, { type: 'check' });
const find = (level, pred) => {
  for (let i = 0; i < 400; i++) { const t = generateTask(level, { taskNo: i % 5 }); if (pred(t)) return t; }
  throw new Error('нет задания');
};

describe('ход задания', () => {
  it('верное решение по всем шагам — без ошибок, полные очки', () => {
    const task = find(4, () => true);
    let s = newRound(task, 4);
    s = check(roundReducer(s, { type: 'choose', t: task.t }));
    expect(s.si).toBe(1);
    s = check(type(s, raw(task.beta)));
    expect(s.si).toBe(2);
    s = check(type(s, raw(task.nu)));
    expect(s.si).toBe(3);
    s = check(type(s, String(toNum(task.value)).replace('.', ',')));
    expect(s.done).toBe(true);
    expect(s.errors).toEqual({});
    expect(s.result.points).toBe(100);
    expect(s.msg.text).toContain(task.solutionTex);
    const { progress } = applyTaskResult(emptyProgress(), { level: 4, taskNo: 0, tex: task.tex, errors: s.errors, shown: s.shown, steps: s.steps }, LOGNUM_CONFIG);
    expect(progress.run[4].taskNo).toBe(1);
  });

  it('уровень 1: один шаг — показатель, он же ответ', () => {
    const task = find(1, t => t.nu.n > 1);
    let s = newRound(task, 1);
    expect(s.steps).toEqual(['npow']);
    s = check(type(s, String(task.nu.n + 1)));
    expect(s.hearts).toBe(LIVES - 1);
    expect(s.msg.text).toContain(`${task.tTex}^{${task.nu.n + 1}}`);
    s = check(type({ ...s, input: '' }, String(task.nu.n)));
    expect(s.done).toBe(true);
  });

  it('объяснения ошибок: минус в показателе, корень, перевёрнутая дробь', () => {
    const neg = find(2, t => t.nForm.kind === 'dec');
    let s = check(type(newRound(neg, 2), String(-neg.nu.n)));
    expect(s.msg.text).toContain('показатель отрицательный');
    const root = find(3, t => t.nForm.kind === 'root');
    s = check(type(newRound(root, 3), '2'));
    expect(s.msg.text).toContain('Корень — дробный показатель');
    const flip = find(7, t => t.nu.n && t.value.n !== t.value.d && Math.abs(toNum(t.value)) !== 1);
    s = { ...newRound(flip, 7), si: 3 };
    s = check(type(s, raw(divR(flip.beta, flip.nu))));
    expect(s.msg.text).toContain('Дробь перевёрнута');
  });

  it('пустой ввод и корень — подсказка без потери жизни', () => {
    const task = find(8, () => true);
    let s = check(newRound(task, 8));
    expect(s.msg.kind).toBe('info');
    s = check(type(s, '√2'));
    expect(s.msg.text).toContain('без корня');
    expect(s.hearts).toBe(LIVES);
  });

  it('три ошибки — шаг показан, «Дальше» ведёт к следующему', () => {
    const task = find(5, () => true);
    let s = newRound(task, 5);
    const wrong = CANDIDATES.find(c => c !== task.t);
    for (let i = 0; i < LIVES; i++) s = check(roundReducer(s, { type: 'choose', t: wrong }));
    expect(s.revealed).toBe(true);
    expect(s.choice).toBe(task.t);
    expect(s.shown).toEqual(['common']);
    expect(roundReducer(s, { type: 'choose', t: wrong })).toBe(s); // заблокировано
    s = roundReducer(s, { type: 'next' });
    expect(s.si).toBe(1);
    expect(s.revealed).toBe(false);
  });
});
