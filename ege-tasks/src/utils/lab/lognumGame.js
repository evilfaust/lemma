/**
 * Тренажёр «Логарифм числа»: ход решения одного задания.
 *
 * Шаги: common (выбор числа t) · bpow (основание степенью t) · npow (аргумент
 * степенью t) · value (ответ). Показатели и ответ набираются с экранной
 * клавиатуры (`parseRoot`: −3, 3/2, 0,5) и сверяются по значению — 0,5 и 1/2
 * одинаково верны. Жизни, очки и прогресс — общие (`trainerGame.js`).
 */
import { STEP_KEYS, TASKS_PER_LEVEL, stepsFor, isBelowOne, isRootKind, ratTex, powTex } from './lognumTrainer';
import { parseRoot } from './intervalGame';
import { toNum } from '../linearExpr';
import { baseRound, currentStep, failStep, finishRound, advanceStep } from './trainerGame';

export const LOGNUM_CONFIG = { steps: STEP_KEYS, tasks: TASKS_PER_LEVEL };

const same = (a, b) => Math.abs(a - b) < 1e-9;

export function newRound(task, level, { streak = 0 } = {}) {
  return { ...baseRound(task, level, stepsFor(level), { streak }), choice: null, input: '' };
}

/** Шаг уже пройден (или показан после ошибок) — его результат можно показывать. */
export function stepShown(s, key) {
  if (s.done) return true;
  const i = s.steps.indexOf(key);
  if (i < 0) return false;
  return i < s.si || (i === s.si && s.revealed);
}

// ─── Тексты ──────────────────────────────────────────────────────────────────
/** «2^{3} = 8»: во что превращается набранный показатель (целый, небольшой). */
function powerValue(t, v) {
  if (t === 'e' || !Number.isInteger(v) || Math.abs(v) > 12) return null;
  const a = t ** Math.abs(v);
  if (a > 100000) return null;
  return v >= 0 ? String(a) : `\\frac{1}{${a}}`;
}

/** Почему показатель не тот: число на что похоже + правило вида записи. */
function powHint(t, form, got) {
  const parts = [];
  const pv = powerValue(t, got.v);
  if (pv) parts.push(`$${t}^{${got.tex}} = ${pv}$, а нужно $${form.tex}$.`);
  if (isBelowOne(form.kind) && got.v >= 0) {
    parts.push(`Число меньше 1 — показатель отрицательный: $\\frac{1}{${t}^{2}} = ${t}^{-2}$.`);
  } else if (!isBelowOne(form.kind) && form.tex !== '1' && got.v < 0) {
    parts.push('Число больше 1 — показатель положительный.');
  }
  if (form.tex === '1') parts.push(`Любое число в нулевой степени равно 1: $${t}^{0} = 1$.`);
  if (isRootKind(form.kind) && Number.isInteger(got.v)) {
    parts.push(`Корень — дробный показатель: $\\sqrt{${t}} = ${t}^{\\frac{1}{2}}$, $\\sqrt[3]{${t}^{2}} = ${t}^{\\frac{2}{3}}$.`);
  }
  if (form.kind === 'mixed') {
    parts.push(`Число на корень — показатели складываются: $${t}\\sqrt{${t}} = ${t}^{1}\\cdot ${t}^{\\frac{1}{2}} = ${t}^{\\frac{3}{2}}$.`);
  }
  if (!parts.length) parts.push(`$${t}^{${got.tex}}$ — это не $${form.tex}$.`);
  return parts.join(' ');
}

function valueHint(s, got) {
  const t = s.task, v = toNum(t.value);
  const rule = `$\\log_{${powTex(t.tTex, t.beta)}} ${powTex(t.tTex, t.nu)} = \\dfrac{${ratTex(t.nu)}}{${ratTex(t.beta)}}$`;
  if (t.nu.n && same(got.v, toNum(t.beta) / toNum(t.nu)) && !same(got.v, v)) {
    return `Дробь перевёрнута: показатель **аргумента** делим на показатель **основания** — ${rule}.`;
  }
  const sign = same(got.v, -v) ? 'Проверь знак. ' : '';
  if (s.steps.includes('bpow')) return `${sign}Логарифм — показатель аргумента, делённый на показатель основания: ${rule}.`;
  return `${sign}Основание $${t.bForm.tex}$ и аргумент $${t.nForm.tex}$ — степени числа $${t.tTex}$. Запиши их степенями $${t.tTex}$ и подели показатель аргумента на показатель основания.`;
}

// ─── Ход решения ─────────────────────────────────────────────────────────────
function reveal(s) {
  if (currentStep(s) === 'common') s.choice = s.task.t;
  s.input = '';
}

const fail = (s, text) => failStep(s, text, reveal);

function finish(s) {
  finishRound(s, `**Решение:** $${s.task.solutionTex}$`);
}

/** Набранное число: null — пусто или не читается (сообщение уже стоит). */
function readInput(s, empty) {
  if (!s.input) { s.msg = { kind: 'info', text: empty }; return null; }
  const r = parseRoot(s.input);
  if (!r) { s.msg = { kind: 'info', text: 'Не получается прочитать число. Примеры записи: $3$, $-2$, $\\frac{3}{2}$ (набери 3/2), $0{,}5$.' }; return null; }
  if (/sqrt/.test(r.tex)) { s.msg = { kind: 'info', text: 'Здесь нужно целое число или дробь — без корня.' }; return null; }
  return r;
}

function check(s) {
  const t = s.task;
  s.msg = null;
  switch (currentStep(s)) {
    case 'common': {
      if (s.choice == null) { s.msg = { kind: 'info', text: 'Выбери число $t$: и основание, и аргумент — его степени.' }; return; }
      if (s.choice !== t.t) {
        fail(s, `Основание $${t.bForm.tex}$ не записать степенью числа $${s.choice}$. Ищи число, из которого «собраны» и основание, и аргумент: умножением, делением, корнем.`);
        return;
      }
      advanceStep(s, `Верно: и основание, и аргумент — степени числа $${t.tTex}$.`, finish);
      return;
    }
    case 'bpow':
    case 'npow': {
      const key = currentStep(s);
      const form = key === 'bpow' ? t.bForm : t.nForm;
      const target = toNum(key === 'bpow' ? t.beta : t.nu);
      const got = readInput(s, `Набери показатель: $${form.tex} = ${t.tTex}^{?}$`);
      if (!got) return;
      if (!same(got.v, target)) { fail(s, powHint(t.tTex, form, got)); return; }
      s.input = '';
      advanceStep(s, `Верно: $${form.why}$.`, finish);
      return;
    }
    case 'value': {
      const got = readInput(s, 'Набери значение логарифма.');
      if (!got) return;
      if (!same(got.v, toNum(t.value))) { fail(s, valueHint(s, got)); return; }
      s.input = '';
      advanceStep(s, null, finish);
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
    if (s.revealed) advanceStep(s, null, finish);
    return s;
  }
  if (s.done || s.revealed) return state;
  const step = currentStep(s);
  switch (action.type) {
    case 'choose':
      if (step !== 'common') return state;
      s.choice = action.t; s.msg = null;
      break;
    case 'rootKey':
      if (step === 'common') return state;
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
