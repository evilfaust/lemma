/**
 * Тренажёр «Исследование функции»: ход решения одного задания.
 *
 * Всё чистое (без React и сети): экран — тонкая обёртка над `roundReducer`.
 * Сообщения ученику — строки с формулами в `$…$` (рендерит `TexText`).
 * Жизни, очки и прогресс — общие для тренажёров (`trainerGame.js`).
 */
import { LEVELS, STEP_KEYS, TASKS_PER_LEVEL, stepsFor, numRaw, numTex, approxTex } from './extremumTrainer';
import { evalAt } from '../derivativeCalc';
import { parseRoot } from './intervalGame';
import {
  baseRound, currentStep, failStep, finishRound, advanceStep,
} from './trainerGame';

export const EXTREMUM_CONFIG = { steps: STEP_KEYS, tasks: TASKS_PER_LEVEL };

const sameValue = (a, b) => Math.abs(a - b) < 1e-7 * Math.max(1, Math.abs(a));

function shuffle(arr, rnd) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Отметка экстремума по кругу: нет → максимум → минимум → нет. */
export const nextMark = (m) => (m === null ? 'max' : m === 'max' ? 'min' : null);

export function newRound(task, level, { rnd = Math.random, streak = 0 } = {}) {
  const L = LEVELS[level - 1];
  return {
    ...baseRound(task, level, stepsFor(level, task.kind), { streak }),
    autoDeriv: !!L.autoDeriv, autoZeros: !!L.autoZeros,
    options: shuffle(task.options, rnd), choice: null,
    roots: [], rootInput: '', noRoots: false,
    signs: Array(task.gaps.length).fill(null),
    marks: task.points.map(() => null),
    pick: null,
  };
}

/** Пройден ли шаг (или делается сам): что уже можно показывать. */
export function stepPassed(s, key) {
  if (s.done) return true;
  const i = s.steps.indexOf(key);
  return i < 0 ? true : s.si > i;
}

// ─── Тексты ──────────────────────────────────────────────────────────────────
const xr = (p) => `$x = ${p.tex}$`;

function gapTex(t, g) {
  const L = g.from >= 0 ? t.points[g.from].tex : '-\\infty';
  const R = g.to < t.points.length ? t.points[g.to].tex : '+\\infty';
  return `$\\left(${L};\\,${R}\\right)$`;
}

const signWord = (v) => (v > 0 ? '«+»' : '«−»');

/** Поведение функции на отрезке — объяснение выбора точки. */
function segmentStory(t) {
  const { a, b } = t.seg;
  const inner = t.points.map((p, i) => i).filter(i => t.points[i].kind === 'crit' && t.points[i].v > a.v && t.points[i].v < b.v);
  const segTex = t.segTex;
  const signAt = (x) => {
    const g = t.gaps.find(gg => {
      const L = gg.from >= 0 ? t.points[gg.from].v : -Infinity;
      const R = gg.to < t.points.length ? t.points[gg.to].v : Infinity;
      return x > L && x < R;
    });
    return g ? g.sign : 0;
  };
  const cuts = [a.v, ...inner.map(i => t.points[i].v), b.v];
  const signs = cuts.slice(0, -1).map((x, k) => signAt((x + cuts[k + 1]) / 2));
  const word = t.ask === 'max' ? 'наибольшее' : 'наименьшее';
  if (signs.length === 1) {
    const up = signs[0] > 0;
    const end = (t.ask === 'max') === up ? `правом конце, $x = ${b.tex}$` : `левом конце, $x = ${a.tex}$`;
    return `На отрезке $${segTex}$ производная ${up ? 'положительна — функция возрастает' : 'отрицательна — функция убывает'}. Значит, ${word} значение — на ${end}.`;
  }
  if (signs.length === 2) {
    const z = t.points[inner[0]];
    const peak = signs[0] > 0 ? 'max' : 'min';
    if (peak === t.ask) {
      return `На отрезке $${segTex}$ функция ${signs[0] > 0 ? 'возрастает' : 'убывает'} до $x = ${z.tex}$ и ${signs[0] > 0 ? 'убывает' : 'возрастает'} после: ${word} значение — в точке ${peak === 'max' ? 'максимума' : 'минимума'} $x = ${z.tex}$.`;
    }
    return `На отрезке $${segTex}$ функция ${signs[0] > 0 ? 'возрастает' : 'убывает'} до $x = ${z.tex}$ и ${signs[0] > 0 ? 'убывает' : 'возрастает'} после: ${word} значение — на одном из концов. Сравни $y(${a.tex})$ и $y(${b.tex})$.`;
  }
  return `На отрезке $${segTex}$ два экстремума: сравни значения функции в точках экстремума и на концах отрезка.`;
}

const OK = {
  deriv: 'Производная найдена верно.',
  signs: 'Знаки верны: где «+» — функция возрастает ↗, где «−» — убывает ↘.',
  extrema: 'Точки экстремума отмечены верно.',
};

// ─── Ход решения ─────────────────────────────────────────────────────────────
function reveal(s) {
  const t = s.task;
  switch (currentStep(s)) {
    case 'deriv': s.choice = s.options.findIndex(o => o.ok); break;
    case 'zeros': s.roots = t.zeros.map(z => ({ v: z.v, tex: z.tex })); s.noRoots = !t.zeros.length; s.rootInput = ''; break;
    case 'signs': s.signs = t.gaps.map(g => g.sign); break;
    case 'extrema': s.marks = t.ext.slice(); break;
    case 'pick': s.pick = t.answerIdx; break;
    case 'value': s.rootInput = numRaw(t.answer.v); break;
    default:
  }
}

const fail = (s, text) => failStep(s, text, reveal);

function finish(s) {
  const t = s.task;
  const tail = t.kind === 'point'
    ? `Точка ${t.ask === 'max' ? 'максимума' : 'минимума'}: ${xr(t.answer)}. **Ответ: ${numRaw(t.answer.v)}.**`
    : `**Ответ: ${numRaw(t.answer.v)}.**`;
  finishRound(s, tail);
}

const advance = (s, okText) => advanceStep(s, okText, finish);

function check(s) {
  const t = s.task;
  s.msg = null;
  switch (currentStep(s)) {
    case 'deriv': {
      if (s.choice === null) { s.msg = { kind: 'info', text: 'Выбери производную.' }; return; }
      const o = s.options[s.choice];
      if (!o.ok) { fail(s, o.why); return; }
      advance(s, OK.deriv);
      return;
    }
    case 'zeros': {
      if (s.rootInput) { s.msg = { kind: 'info', text: 'В строке ввода осталось число — добавь его или сотри.' }; return; }
      if (!s.roots.length && !s.noRoots) { s.msg = { kind: 'info', text: 'Запиши нули производной или нажми «Нулей нет».' }; return; }
      if (s.noRoots && t.zeros.length) { fail(s, `У производной есть нули: реши уравнение $f'(x) = 0$. ${t.zerosHint}`); return; }
      for (const r of s.roots) {
        if (t.zeros.some(z => sameValue(z.v, r.v))) continue;
        const v = evalAt(t.df, r.v);
        fail(s, Number.isFinite(v)
          ? `$x = ${r.tex}$ — не нуль производной: $f'(${r.tex}) ${approxTex(v)}$.`
          : `При $x = ${r.tex}$ функция не определена — эта точка не годится.`);
        return;
      }
      if (s.roots.length < t.zeros.length) { fail(s, `Найдены не все нули производной. ${t.zerosHint}`); return; }
      advance(s, t.zeros.length ? 'Нули производной найдены.' : 'Верно: производная в ноль не обращается.');
      return;
    }
    case 'signs': {
      if (s.signs.some(v => v === null)) { s.msg = { kind: 'info', text: 'Поставь знак производной на каждом промежутке.' }; return; }
      for (let k = t.gaps.length - 1; k >= 0; k--) {
        const g = t.gaps[k];
        if (s.signs[k] === g.sign) continue;
        const tt = numTex(g.t);
        fail(s, `Проверь промежуток ${gapTex(t, g)}: например, $f'(${tt}) ${approxTex(g.dv)}$ — знак ${signWord(g.sign)}.`);
        return;
      }
      advance(s, OK.signs);
      return;
    }
    case 'extrema': {
      for (let i = 0; i < t.points.length; i++) {
        if (t.points[i].kind !== 'crit' || s.marks[i] === t.ext[i]) continue;
        const p = t.points[i];
        const e = t.ext[i];
        fail(s, e === 'max'
          ? `В точке ${xr(p)} знак $f'$ меняется с «+» на «−»: функция возрастала, а потом убывает — это точка максимума.`
          : e === 'min'
            ? `В точке ${xr(p)} знак $f'$ меняется с «−» на «+»: функция убывала, а потом возрастает — это точка минимума.`
            : `В точке ${xr(p)} знак $f'$ не меняется — экстремума нет.`);
        return;
      }
      advance(s, OK.extrema);
      return;
    }
    case 'pick': {
      if (s.pick === null) { s.msg = { kind: 'info', text: `Нажми на точку, где функция принимает ${t.ask === 'max' ? 'наибольшее' : 'наименьшее'} значение на отрезке.` }; return; }
      if (s.pick === t.answerIdx) { advance(s, `Верно: ${t.ask === 'max' ? 'наибольшее' : 'наименьшее'} значение — при ${xr(t.points[t.answerIdx])}.`); return; }
      const p = t.points[s.pick];
      if (!t.candidates.includes(s.pick)) { fail(s, `Точка ${xr(p)} не лежит на отрезке $${t.segTex}$ — значение в ней не в счёт.`); return; }
      fail(s, segmentStory(t));
      return;
    }
    case 'value': {
      if (!s.rootInput) { s.msg = { kind: 'info', text: 'Набери значение функции в выбранной точке.' }; return; }
      const r = parseRoot(s.rootInput);
      if (!r) { s.msg = { kind: 'info', text: 'Не получается прочитать число. Примеры записи: $7$, $-12$, $4{,}5$.' }; return; }
      if (!sameValue(r.v, t.answer.v)) {
        fail(s, `Подставь $x = ${t.points[t.answerIdx].tex}$ в функцию $y = ${t.fTex}$. ${t.valueHint}`);
        return;
      }
      finish(s);
      return;
    }
    default:
  }
}

/**
 * Действие ученика. Возвращает новое состояние (старое не меняется).
 * После `done` и во время показа шага принимается только `next`.
 */
export function roundReducer(state, action) {
  if (action.type === 'reset') return action.state;
  const s = { ...state };
  const locked = s.done || s.revealed;
  if (action.type === 'next') {
    if (s.revealed) advance(s);
    return s;
  }
  if (locked) return state;
  const step = currentStep(s);
  switch (action.type) {
    case 'choose': if (step !== 'deriv') return state; s.choice = action.i; s.msg = null; break;
    case 'rootKey':
      if (step !== 'zeros' && step !== 'value') return state;
      if (action.key === 'bs') s.rootInput = s.rootInput.slice(0, -1);
      else if (s.rootInput.length < 14) s.rootInput += action.key;
      if (step === 'zeros') s.noRoots = false;
      s.msg = null;
      break;
    case 'addRoot': {
      if (step !== 'zeros') return state;
      if (!s.rootInput) { s.msg = { kind: 'info', text: 'Сначала набери число.' }; break; }
      const r = parseRoot(s.rootInput);
      if (!r) { s.msg = { kind: 'info', text: 'Не получается прочитать число. Примеры записи: $3$, $-\\frac{2}{5}$, $\\sqrt{7}$, $0{,}5$.' }; break; }
      if (s.roots.some(x => sameValue(x.v, r.v))) { s.msg = { kind: 'info', text: 'Такой корень уже записан.' }; break; }
      s.roots = [...s.roots, r];
      s.rootInput = '';
      s.noRoots = false;
      s.msg = null;
      break;
    }
    case 'removeRoot': s.roots = s.roots.filter((_, i) => i !== action.i); s.msg = null; break;
    case 'noRoots':
      if (step !== 'zeros') return state;
      s.noRoots = !s.noRoots;
      if (s.noRoots) { s.roots = []; s.rootInput = ''; }
      s.msg = null;
      break;
    case 'sign': {
      if (step !== 'signs') return state;
      const a = s.signs.slice(); a[action.i] = a[action.i] === 1 ? -1 : 1; s.signs = a; s.msg = null;
      break;
    }
    case 'mark': {
      if (step !== 'extrema') return state;
      const a = s.marks.slice(); a[action.i] = nextMark(a[action.i]); s.marks = a; s.msg = null;
      break;
    }
    case 'pick': if (step !== 'pick') return state; s.pick = action.i; s.msg = null; break;
    case 'check': check(s); break;
    default: return state;
  }
  return s;
}

export { currentStep };
