/**
 * Тренажёр «Свойства логарифмов»: ход решения одного задания.
 *
 * Шаги задания — `task.stages` (по одному на шаг): choice — выбрать верное
 * продолжение из трёх (ключ шага = свойство: sum · power · base), value —
 * набрать значение, spot — найти неверное равенство. Жизни, очки и прогресс —
 * общие (`trainerGame.js`).
 */
import { STEP_KEYS, TASKS_PER_LEVEL } from './logpropTrainer';
import { parseRoot } from './intervalGame';
import { toNum } from '../linearExpr';
import { baseRound, currentStep, failStep, finishRound, advanceStep } from './trainerGame';

export const LOGPROP_CONFIG = { steps: STEP_KEYS, tasks: TASKS_PER_LEVEL };

const same = (a, b) => Math.abs(a - b) < 1e-9 * Math.max(1, Math.abs(b));

export function newRound(task, level, { streak = 0 } = {}) {
  return { ...baseRound(task, level, task.steps.slice(), { streak }), choice: null, input: '' };
}

/** Текущий шаг задания (choice / value / spot). */
export const currentStage = (s) => s.task.stages[s.si];

/** Принятые преобразования — для цепочки над шагом. */
export function acceptedChain(s) {
  const out = [];
  s.task.stages.forEach((st, i) => {
    if (st.kind === 'choice' && !st.prefix && (s.done || i < s.si || (i === s.si && s.revealed))) out.push(st.expr);
  });
  return out;
}

// ─── Ход решения ─────────────────────────────────────────────────────────────
function reveal(s) {
  const st = currentStage(s);
  if (st.kind === 'value') s.input = '';
  else s.choice = st.answer;
}

const fail = (s, text) => failStep(s, text, reveal);

function finish(s) {
  const t = s.task;
  finishRound(s, t.kind === 'spot'
    ? `**Как должно быть:** $${t.solutionTex}$`
    : `**Решение:** $${t.solutionTex}$`);
}

function next(s, okText) {
  s.choice = null;
  s.input = '';
  advanceStep(s, okText, finish);
}

function check(s) {
  const t = s.task, st = currentStage(s);
  s.msg = null;
  switch (st.kind) {
    case 'choice': {
      if (s.choice == null) { s.msg = { kind: 'info', text: 'Выбери верное продолжение.' }; return; }
      const o = st.options[s.choice];
      if (!o.ok) { fail(s, o.why); return; }
      next(s, `Верно: $${st.why}$.`);
      return;
    }
    case 'spot': {
      if (s.choice == null) { s.msg = { kind: 'info', text: 'Нажми на неверное равенство.' }; return; }
      const line = t.lines[s.choice];
      if (line.ok) { fail(s, `Равенство ${s.choice + 1} верное: $${line.rule}$.`); return; }
      next(s, `Верно, ошибка в равенстве ${s.choice + 1}. ${line.why}\n\nТеперь выбери, как должно быть.`);
      return;
    }
    case 'value': {
      if (!s.input) { s.msg = { kind: 'info', text: 'Набери значение выражения.' }; return; }
      const r = parseRoot(s.input);
      if (!r) { s.msg = { kind: 'info', text: 'Не получается прочитать число. Примеры записи: $3$, $-2$, $\\frac{3}{2}$ (набери 3/2), $0{,}5$.' }; return; }
      if (!same(r.v, toNum(t.value))) {
        const first = s.steps.length === 1 && t.chain.length ? `Начни со свойства: $${t.firstHint}$. ` : '';
        fail(s, `${first}${t.valueHint}`);
        return;
      }
      next(s, null);
      return;
    }
    default:
  }
}

/** Действие ученика → новое состояние (старое не меняется). */
export function roundReducer(state, action) {
  if (action.type === 'reset') return action.state;
  const s = { ...state };
  if (action.type === 'next') {
    if (s.revealed) { s.choice = null; s.input = ''; advanceStep(s, null, finish); }
    return s;
  }
  if (s.done || s.revealed) return state;
  const st = currentStage(s);
  switch (action.type) {
    case 'choose':
      if (st.kind === 'value') return state;
      s.choice = action.i; s.msg = null;
      break;
    case 'rootKey':
      if (st.kind !== 'value') return state;
      if (action.key === 'bs') s.input = s.input.slice(0, -1);
      else if (s.input.length < 12) s.input += action.key;
      s.msg = null;
      break;
    case 'check': check(s); break;
    default: return state;
  }
  return s;
}

export { currentStep };
