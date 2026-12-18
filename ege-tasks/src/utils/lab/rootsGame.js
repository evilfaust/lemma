/**
 * Тренажёр «Отбор корней на окружности»: ход решения одного задания.
 *
 * Состояние окружности: `marks` — точки, отмеченные как точки серий;
 * `arc` — [начало, конец] дуги (индексы сетки π/12); `chosen` — точки на
 * дуге; `values` — выбранный корень каждой точки (индекс варианта).
 * Жизни, очки и прогресс — общие (`trainerGame.js`).
 */
import {
  STEP_KEYS, TASKS_PER_LEVEL, stepsFor, kAngle, witness, GRID,
} from './rootsTrainer';
import { piTex, joinSigned } from '../trig/angles';
import { rat, subR, toNum } from '../linearExpr';
import { baseRound, currentStep, failStep, finishRound, advanceStep } from './trainerGame';

export const ROOTS_CONFIG = { steps: STEP_KEYS, tasks: TASKS_PER_LEVEL };

const pointTex = (k) => piTex(kAngle(k));

export function newRound(task, level, { streak = 0 } = {}) {
  const steps = stepsFor(level);
  const s = {
    ...baseRound(task, level, steps, { streak }),
    marks: [], arc: steps.includes('arc') ? [] : [task.seg.kLo, task.seg.kHi],
    chosen: [], values: task.roots.map(() => null),
  };
  return s;
}

// ─── Тексты ──────────────────────────────────────────────────────────────────
/** «−5π/2 = −π/2 − 2π»: где на окружности конец отрезка. */
function whereIs(r) {
  const k = Math.round(toNum(r) * 12);
  const base = ((k % GRID) + GRID) % GRID;
  const turns = (k - base) / GRID;               // целых оборотов по 2π
  const p = kAngle(base);
  if (!turns) return `$${piTex(r)}$ — это точка $${piTex(p)}$`;
  const rest = piTex(rat(2 * turns));
  return `$${piTex(r)} = ${toNum(p) === 0 ? rest : joinSigned([piTex(p), rest])}$, на окружности это та же точка, что $${piTex(p)}$`;
}

// ─── Ход решения ─────────────────────────────────────────────────────────────
function reveal(s) {
  const t = s.task;
  switch (currentStep(s)) {
    case 'series': s.marks = t.pts.slice(); break;
    case 'arc': s.arc = [t.seg.kLo, t.seg.kHi]; break;
    case 'pick': s.chosen = t.roots.map(r => r.k); break;
    case 'values': s.values = t.roots.map(r => r.options.findIndex(o => toNum(o) === toNum(r.r))); break;
    default:
  }
}

const fail = (s, text) => failStep(s, text, reveal);

function finish(s) {
  finishRound(s, `**Ответ:** $${s.task.answerTex}$.`);
}

function check(s) {
  const t = s.task;
  s.msg = null;
  switch (currentStep(s)) {
    case 'series': {
      if (!s.marks.length) { s.msg = { kind: 'info', text: 'Нажимай на точки окружности, которые дают серии корней.' }; return; }
      const extra = s.marks.find(k => !t.pts.includes(k));
      if (extra != null) {
        fail(s, `В точке $${pointTex(extra)}$ корней нет: ни одна серия при целом $n$ туда не попадает.`);
        return;
      }
      const miss = t.pts.find(k => !s.marks.includes(k));
      if (miss != null) {
        const w = witness(t.fams, miss);
        fail(s, `Отмечены не все точки. ${w ? `При $n = ${w.n}$ получается $x = ${piTex(w.r)}$ — ` : ''}это точка $${pointTex(miss)}$, она тоже из серии.`);
        return;
      }
      advanceStep(s, 'Точки серий отмечены.', finish);
      return;
    }
    case 'arc': {
      if (s.arc.length < 2) { s.msg = { kind: 'info', text: 'Нажми на начало отрезка, потом на его конец. Дуга идёт от начала против часовой стрелки.' }; return; }
      const [a, b] = s.arc;
      if (a !== t.seg.kLo) { fail(s, `Начало дуги — левый конец отрезка: ${whereIs(t.seg.lo)}.`); return; }
      if (b !== t.seg.kHi) { fail(s, `Конец дуги — правый конец отрезка: ${whereIs(t.seg.hi)}.`); return; }
      advanceStep(s, `Дуга от $${piTex(t.seg.lo)}$ до $${piTex(t.seg.hi)}$ против часовой стрелки.`, finish);
      return;
    }
    case 'pick': {
      if (!s.chosen.length) { s.msg = { kind: 'info', text: 'Выбери точки серий, которые лежат на дуге отрезка.' }; return; }
      const right = t.roots.map(r => r.k);
      const extra = s.chosen.find(k => !right.includes(k));
      if (extra != null) { fail(s, `Точка $${pointTex(extra)}$ не на дуге от $${piTex(t.seg.lo)}$ до $${piTex(t.seg.hi)}$.`); return; }
      const miss = right.find(k => !s.chosen.includes(k));
      if (miss != null) {
        const end = miss === t.seg.kLo || miss === t.seg.kHi;
        fail(s, `Точка $${pointTex(miss)}$ тоже на дуге${end ? ' — это конец отрезка, а концы отрезку принадлежат' : ''}.`);
        return;
      }
      advanceStep(s, `Точки на дуге выбраны (корней на отрезке: ${t.roots.length}). Осталось назвать каждый корень.`, finish);
      return;
    }
    case 'values': {
      if (s.values.some(v => v == null)) { s.msg = { kind: 'info', text: 'Выбери корень для каждой точки на дуге.' }; return; }
      for (let i = 0; i < t.roots.length; i++) {
        const r = t.roots[i];
        const got = r.options[s.values[i]];
        if (toNum(got) === toNum(r.r)) continue;
        const delta = subR(r.r, t.seg.lo);
        const step = toNum(delta) === 0
          ? `это сам начальный конец отрезка, $${piTex(t.seg.lo)}$`
          : `от начала отрезка $${piTex(t.seg.lo)}$ до этой точки против часовой стрелки — $${piTex(delta)}$: $${joinSigned([piTex(t.seg.lo), piTex(delta)])} = ${piTex(r.r)}$`;
        fail(s, `$${piTex(got)}$ — та же точка, но не на этом отрезке: ${step}.`);
        return;
      }
      advanceStep(s, null, finish);
      return;
    }
    default:
  }
}

/** Клик по точке окружности k — по смыслу текущего шага. */
function tap(s, k) {
  const t = s.task;
  switch (currentStep(s)) {
    case 'series':
      s.marks = s.marks.includes(k) ? s.marks.filter(x => x !== k) : [...s.marks, k];
      return true;
    case 'arc':
      s.arc = s.arc.length >= 2 ? [k] : [...s.arc, k];
      return true;
    case 'pick':
      if (!t.pts.includes(k)) return false;
      s.chosen = s.chosen.includes(k) ? s.chosen.filter(x => x !== k) : [...s.chosen, k];
      return true;
    default: return false;
  }
}

/** Действие ученика → новое состояние (старое не меняется). */
export function roundReducer(state, action) {
  if (action.type === 'reset') return action.state;
  const s = { ...state };
  if (action.type === 'next') {
    if (s.revealed) advanceStep(s, null, finish);
    return s;
  }
  if (s.done || s.revealed) return state;
  switch (action.type) {
    case 'tap': if (!tap(s, action.k)) return state; s.msg = null; break;
    case 'value': {
      if (currentStep(s) !== 'values') return state;
      s.values = s.values.slice(); s.values[action.i] = action.v; s.msg = null;
      break;
    }
    case 'check': check(s); break;
    default: return state;
  }
  return s;
}

/** Точки на дуге (для подсветки дуги на экране). */
export const arcPoints = (s) => (s.arc.length === 2 ? arcBetween(s.arc[0], s.arc[1]) : []);

function arcBetween(a, b) {
  const out = [];
  for (let k = a; ; k = (k + 1) % GRID) { out.push(k); if (k === b) break; }
  return out;
}

export { currentStep };
