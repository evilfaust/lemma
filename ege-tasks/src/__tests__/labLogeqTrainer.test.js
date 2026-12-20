// @vitest-environment node
// Тренажёр «Логарифмические уравнения» (ЕГЭ профиль №6, база №17).
// Сторож: корни подставляются в НАПЕЧАТАННОЕ уравнение независимым
// вычислителем (helpers/texEval); посторонний корень обязан «ломать»
// логарифм; ОДЗ-варианты сверяются перебором точек с тем, где логарифмы
// уравнения существуют; неверное уравнение без логарифма не выполняется
// хотя бы на одном корне. Дальше — общий движок шагов (stageGame).
import { describe, it, expect } from 'vitest';
import katex from 'katex';
import { LEVELS, LEVEL_COUNT, STEP_KEYS, TEMPLATE_STEPS, ladder, generateTask } from '../utils/lab/logeqTrainer';
import { newRound, roundReducer, passedFacts, keypadOf } from '../utils/lab/stageGame';
import { applyTaskResult, emptyProgress, LIVES } from '../utils/lab/trainerGame';
import { toNum } from '../utils/linearExpr';
import { evalTex } from './helpers/texEval';

function seeded(seed) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 2 ** 32; };
}
const render = (t) => katex.renderToString(t, { throwOnError: true });
const close = (a, b) => Math.abs(a - b) < 1e-7 * Math.max(1, Math.abs(b));
const sides = (tex) => { const i = tex.indexOf(' = '); return [tex.slice(0, i), tex.slice(i + 3)]; };
/** Уравнение выполняется при x (обе части определены и равны). */
// eslint-disable-next-line no-use-before-define
const holds = (tex, x) => {
  const [l, r] = sides(tex);
  const a = evalTex(l, x), b = evalTex(r, x);
  return Number.isFinite(a) && Number.isFinite(b) && close(a, b) && (!tex.includes('\\log') || defined(tex, x));
};
/** Все логарифмы уравнения существуют при x. */
const defined = (tex, x) => {
  const [l, r] = sides(tex);
  if (!Number.isFinite(evalTex(l, x)) || !Number.isFinite(evalTex(r, x))) return false;
  // log_0 2 = ln 2 / ln 0 = −0 — в JS «конечен»: основание проверяем отдельно
  return [...tex.matchAll(/\\log_\{([^{}]*)\}/g)].every(m => { const b = evalTex(m[1], x); return b > 0 && !close(b, 1); });
};

/** «x > a», «a < x < b», «x \le b», «…,\ x \ne e» → принадлежность точки. */
function odzMember(tex) {
  const [main, ...nes] = tex.split(',\\ ');
  const num = (t) => evalTex(t);
  const ex = nes.map(n => num(n.replace('x \\ne ', '')));
  let test, pts;
  let m;
  if ((m = main.match(/^(.+) (<|\\le) x (<|\\le) (.+)$/))) {
    const a = num(m[1]), b = num(m[4]);
    pts = [a, b];
    test = (x) => (m[2] === '<' ? x > a : x >= a) && (m[3] === '<' ? x < b : x <= b);
  } else if ((m = main.match(/^x (>|<|\\ge|\\le) (.+)$/))) {
    const a = num(m[2]);
    pts = [a];
    test = { '>': x => x > a, '<': x => x < a, '\\ge': x => x >= a, '\\le': x => x <= a }[m[1]];
  } else throw new Error(`ОДЗ не разобрана: ${tex}`);
  const f = (x) => test(x) && !ex.some(e => close(e, x));
  f.points = [...pts, ...ex];
  return f;
}
const SAMPLES = [];
for (let k = -400; k <= 400; k++) SAMPLES.push(k / 8);

const TASKS = [];
const rnd = seeded(5);
for (let level = 1; level <= LEVEL_COUNT; level++) {
  for (let k = 0; k < 50; k++) TASKS.push({ level, task: generateTask(level, { taskNo: k % 5, rnd }) });
}

describe('задания по напечатанному уравнению', () => {
  it('формулы рендерятся', () => {
    for (const { task } of TASKS) {
      for (const t of [task.tex, task.eqTex, task.answerTex]) expect(() => render(t), t).not.toThrow();
      for (const st of task.stages) for (const o of st.options || []) expect(() => render(o.tex), o.tex).not.toThrow();
    }
  });

  it('корни: подходящие — корни уравнения, посторонние — ломают логарифм; ответ — нужный', () => {
    for (const { task } of TASKS) {
      const quad = /x\^\{2\}|\\right\)\\left\(|\\right\)\^\{2\}/.test(task.eqTex);
      expect(task.cands.length, task.eqTex).toBe(quad ? 2 : 1);
      for (const r of task.cands) expect(holds(task.eqTex, toNum(r)), `${task.eqTex} при ${toNum(r)}`).toBe(true);
      const good = task.cands.filter(r => holds(task.tex, toNum(r)));
      expect(good.map(toNum)).toEqual(task.good.map(toNum));
      for (const r of task.cands.filter(c => !task.good.includes(c))) expect(defined(task.tex, toNum(r)), `${task.tex} при ${toNum(r)}`).toBe(false);
      if (task.answer) {
        const xs = task.good.map(toNum);
        expect(toNum(task.answer)).toBe(task.ask === 'max' ? Math.max(...xs) : Math.min(...xs));
        if (xs.length > 1) expect(task.question).toMatch(task.ask === 'max' ? /больший/ : /меньший/);
      }
    }
  });

  it('шаги: ОДЗ, уравнение без логарифма, отбор — проверены независимо', () => {
    for (const { task } of TASKS) {
      for (const st of task.stages) {
        if (st.key === 'odz') {
          const ok = st.options.filter(o => o.ok);
          expect(ok).toHaveLength(1);
          const right = odzMember(ok[0].tex);
          const pts = [...SAMPLES, ...st.options.flatMap(o => odzMember(o.tex).points)];
          for (const x of pts) expect(right(x), `${task.tex}: ОДЗ ${ok[0].tex} при x = ${x}`).toBe(defined(task.tex, x));
          for (const o of st.options.filter(v => !v.ok)) {
            const m = odzMember(o.tex);
            expect(pts.some(x => m(x) !== right(x)), `${o.tex} ≡ ${ok[0].tex}`).toBe(true);
          }
        }
        if (st.key === 'reduce') {
          expect(st.options[st.answer].tex).toBe(task.eqTex);
          for (const o of st.options.filter(v => !v.ok)) {
            expect(task.cands.some(r => !holds(o.tex, toNum(r))), `${o.tex} — те же корни`).toBe(true);
            expect(o.why.length).toBeGreaterThan(20);
          }
        }
        if (st.key === 'check') {
          st.items.forEach((it, i) => expect(it.ok).toBe(holds(task.tex, toNum(task.cands[i]))));
        }
        if (st.key === 'roots') expect(st.roots.map(r => r.v)).toEqual(task.cands.map(toNum));
      }
    }
  }, 30000);

  it('уровни: шаги шаблона, на экзамене — только ответ и корень есть', () => {
    for (const { level, task } of TASKS) {
      if (LEVELS[level - 1].exam) {
        expect(task.steps).toEqual(['answer']);
        expect(task.good.length).toBeGreaterThan(0);
      } else {
        const want = TEMPLATE_STEPS[task.kind].filter(k => k !== 'answer' || task.ask);
        expect(task.steps).toEqual(want);
      }
    }
    const of = (l) => TASKS.filter(x => x.level === l).map(x => x.task);
    expect(of(4).some(t => !t.good.length)).toBe(true); // «корней нет» встречается
    expect(of(5).every(t => t.good.length === 1 && t.cands.length === 2)).toBe(true);
    for (let l = 1; l <= LEVEL_COUNT; l++) expect(new Set(of(l).map(t => t.key)).size, `уровень ${l}`).toBeGreaterThanOrEqual(25);
    const rows = Object.fromEntries(ladder().map(r => [r.key, r]));
    expect(ladder().map(r => r.key)).toEqual(STEP_KEYS);
    expect(rows.reduce.from).toBe(1);
    expect(rows.odz.from).toBe(4);
    expect(rows.check.from).toBe(4);
  });
});

// ─── Ход задания (общий движок stageGame) ───────────────────────────────────
const type = (s, text) => [...text].reduce((st, key) => roundReducer(st, { type: 'rootKey', key }), s);
const check = (s) => roundReducer(s, { type: 'check' });
const raw = (r) => (r.d === 1 ? String(r.n) : `${r.n}/${r.d}`);
const find = (level, pred) => {
  for (let i = 0; i < 400; i++) { const t = generateTask(level, { taskNo: i % 5 }); if (pred(t)) return t; }
  throw new Error('нет задания');
};

/** Верно пройти текущий шаг. */
function solveStep(s) {
  const st = s.task.stages[s.si];
  if (st.kind === 'choice') return check(roundReducer(s, { type: 'choose', i: st.answer }));
  if (st.kind === 'roots') {
    let x = s;
    for (const r of s.task.cands) x = roundReducer(type(x, raw(r)), { type: 'addRoot' });
    return check(x);
  }
  if (st.kind === 'verdict') {
    let x = s;
    st.items.forEach((it, i) => { x = roundReducer(x, { type: 'verdict', i, ok: it.ok }); });
    return check(x);
  }
  return check(type(s, raw(s.task.answer)));
}

describe('ход задания', () => {
  it('сумма логарифмов: все шаги верно — без ошибок, факты копятся', () => {
    const task = find(5, () => true);
    let s = newRound(task, 5);
    expect(s.steps).toEqual(['odz', 'reduce', 'roots', 'check']);
    for (let i = 0; i < 4; i++) s = solveStep(s);
    expect(s.done).toBe(true);
    expect(s.errors).toEqual({});
    expect(passedFacts(s).map(f => f.label)).toEqual(['ОДЗ', 'Без логарифма', 'Корни', 'Ответ']);
    expect(s.msg.text).toContain('Ответ');
    const { progress } = applyTaskResult(emptyProgress(), { level: 5, taskNo: 0, tex: task.tex, errors: s.errors, shown: s.shown, steps: s.steps }, { steps: STEP_KEYS, tasks: 5 });
    expect(progress.steps.check.tasks).toBe(1);
  });

  it('корни: лишний, не все, «корней нет»; клавиатура добавляет', () => {
    const task = find(5, () => true);
    let s = { ...newRound(task, 5), si: 2 };
    expect(keypadOf(s)).toBe('add');
    s = check(s);
    expect(s.msg.kind).toBe('info');
    s = check(roundReducer(type(s, '999'), { type: 'addRoot' }));
    expect(s.msg.text).toContain('не корень');
    expect(s.hearts).toBe(LIVES - 1);
    s = roundReducer(s, { type: 'removeRoot', i: 0 });
    s = check(roundReducer(type(s, raw(task.cands[0])), { type: 'addRoot' }));
    expect(s.msg.text).toContain('квадратное');
    s = check(roundReducer(s, { type: 'noRoots' }));
    expect(s.msg.text).toContain('Корни есть');
  });

  it('отбор: принять посторонний — ошибка с объяснением', () => {
    const task = find(5, () => true);
    let s = { ...newRound(task, 5), si: 3 };
    s.task.stages[3].items.forEach((it, i) => { s = roundReducer(s, { type: 'verdict', i, ok: true }); });
    s = check(s);
    expect(s.msg.text).toContain('посторонний');
    expect(s.errors).toEqual({ check: 1 });
  });

  it('уровень «как на экзамене»: неверный ответ — подсказка, три ошибки — показ', () => {
    const task = find(9, () => true);
    let s = newRound(task, 9);
    expect(keypadOf(s)).toBe('check');
    for (let i = 0; i < LIVES; i++) s = check(type({ ...s, input: '' }, '999'));
    expect(s.revealed).toBe(true);
    expect(s.shown).toEqual(['answer']);
    s = roundReducer(s, { type: 'next' });
    expect(s.done).toBe(true);
    expect(s.result.failed).toBe(true);
  });
});
