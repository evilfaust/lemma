/**
 * Ход задания для тренажёров «цепочкой шагов» (логарифмические уравнения и
 * неравенства, 3.9.606+). Задание несёт `stages` — по одному на шаг
 * (`task.steps[i] === task.stages[i].key`), вид шага задаёт `kind`:
 *
 * - choice  — выбрать верный вариант из нескольких: `options: [{ tex, ok, why }]`,
 *             `answer` (индекс верного), `lead` (TeX перед вариантами), `fact`;
 * - roots   — набрать все корни: `roots: [{ v, tex }]` (пусто — «корней нет»),
 *             `label` (TeX уравнения), `fact`;
 * - verdict — у каждого кандидата «подходит / посторонний»: `items: [{ tex, ok,
 *             whyOk, whyBad }]`, `fact`;
 * - value   — набрать одно число: `v`, `label`, `hint`.
 *
 * Пройденный шаг показывает `fact` (TeX) в цепочке над текущим. Жизни, очки
 * и прогресс — общие (`trainerGame.js`). Всё чистое, без React и сети.
 */
import { parseRoot } from './intervalGame';
import { baseRound, currentStep, failStep, finishRound, advanceStep } from './trainerGame';

const same = (a, b) => Math.abs(a - b) < 1e-9 * Math.max(1, Math.abs(b));

export function newRound(task, level, { streak = 0 } = {}) {
  return {
    ...baseRound(task, level, task.steps.slice(), { streak }),
    choice: null, input: '', roots: [], noRoots: false, verdicts: [],
  };
}

export const currentStage = (s) => s.task.stages[s.si];

/** Пройденные шаги (и показанный после ошибок) — их факты над текущим шагом. */
export function passedFacts(s) {
  return s.task.stages
    .filter((st, i) => st.fact && (s.done || i < s.si || (i === s.si && s.revealed)))
    .map(st => ({ key: st.key, label: st.factLabel || null, tex: st.fact }));
}

const READ_HINT = 'Не получается прочитать число. Примеры записи: $3$, $-2$, $\\frac{3}{2}$ (набери 3/2), $0{,}5$.';

function reveal(s) {
  const st = currentStage(s);
  if (st.kind === 'choice') s.choice = st.answer;
  else if (st.kind === 'roots') { s.roots = st.roots.map(r => ({ v: r.v, tex: r.tex })); s.noRoots = !st.roots.length; s.input = ''; }
  else if (st.kind === 'verdict') s.verdicts = st.items.map(it => it.ok);
  else s.input = '';
}

const fail = (s, text) => failStep(s, text, reveal);

function clear(s) { s.choice = null; s.input = ''; s.roots = []; s.noRoots = false; s.verdicts = []; }

function finish(s) {
  finishRound(s, s.task.finishText || '');
}

function next(s, okText) {
  clear(s);
  advanceStep(s, okText, finish);
}

const listTex = (xs) => xs.map(r => `x = ${r.tex}`).join(';\\ ');

function check(s) {
  const st = currentStage(s);
  s.msg = null;
  switch (st.kind) {
    case 'choice': {
      if (s.choice == null) { s.msg = { kind: 'info', text: st.empty || 'Выбери верный вариант.' }; return; }
      const o = st.options[s.choice];
      if (!o.ok) { fail(s, o.why); return; }
      next(s, st.okText || null);
      return;
    }
    case 'roots': {
      if (s.input) { s.msg = { kind: 'info', text: 'В строке ввода осталось число — добавь его или сотри.' }; return; }
      if (!s.roots.length && !s.noRoots) { s.msg = { kind: 'info', text: 'Набери корни и добавь каждый. Если корней нет — нажми «Корней нет».' }; return; }
      const want = st.roots;
      if (s.noRoots && want.length) { fail(s, `Корни есть — реши уравнение $${st.label}$.`); return; }
      const extra = s.roots.find(r => !want.some(w => same(w.v, r.v)));
      if (extra) { fail(s, `$x = ${extra.tex}$ — не корень уравнения $${st.label}$: подставь и проверь.`); return; }
      const miss = want.find(w => !s.roots.some(r => same(w.v, r.v)));
      if (miss) { fail(s, st.missHint || `Найдены не все корни уравнения $${st.label}$.`); return; }
      next(s, want.length ? `Верно: $${listTex(want)}$.` : 'Верно: корней нет.');
      return;
    }
    case 'verdict': {
      if (s.verdicts.length < st.items.length || s.verdicts.some(v => v == null)) {
        s.msg = { kind: 'info', text: 'Отметь каждый корень: подходит он или посторонний.' };
        return;
      }
      const bad = st.items.findIndex((it, i) => s.verdicts[i] !== it.ok);
      if (bad >= 0) { const it = st.items[bad]; fail(s, it.ok ? it.whyOk : it.whyBad); return; }
      next(s, st.okText || null);
      return;
    }
    case 'value': {
      if (!s.input) { s.msg = { kind: 'info', text: 'Набери ответ.' }; return; }
      const r = parseRoot(s.input);
      if (!r) { s.msg = { kind: 'info', text: READ_HINT }; return; }
      if (!same(r.v, st.v)) { fail(s, st.hint); return; }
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
    if (s.revealed) { clear(s); advanceStep(s, null, finish); }
    return s;
  }
  if (s.done || s.revealed) return state;
  const st = currentStage(s);
  const typing = st.kind === 'roots' || st.kind === 'value';
  switch (action.type) {
    case 'choose':
      if (st.kind !== 'choice') return state;
      s.choice = action.i; s.msg = null;
      break;
    case 'verdict': {
      if (st.kind !== 'verdict') return state;
      const v = s.verdicts.slice(); v[action.i] = action.ok; s.verdicts = v; s.msg = null;
      break;
    }
    case 'rootKey':
      if (!typing) return state;
      if (action.key === 'bs') s.input = s.input.slice(0, -1);
      else if (s.input.length < 12) s.input += action.key;
      if (st.kind === 'roots') s.noRoots = false;
      s.msg = null;
      break;
    case 'addRoot': {
      if (st.kind !== 'roots') return state;
      if (!s.input) { s.msg = { kind: 'info', text: 'Сначала набери число.' }; break; }
      const r = parseRoot(s.input);
      if (!r) { s.msg = { kind: 'info', text: READ_HINT }; break; }
      if (s.roots.some(x => same(x.v, r.v))) { s.msg = { kind: 'info', text: 'Такой корень уже записан.' }; break; }
      s.roots = [...s.roots, r]; s.input = ''; s.noRoots = false; s.msg = null;
      break;
    }
    case 'removeRoot':
      if (st.kind !== 'roots') return state;
      s.roots = s.roots.filter((_, i) => i !== action.i); s.msg = null;
      break;
    case 'noRoots':
      if (st.kind !== 'roots') return state;
      s.noRoots = !s.noRoots;
      if (s.noRoots) { s.roots = []; s.input = ''; }
      s.msg = null;
      break;
    case 'check': check(s); break;
    default: return state;
  }
  return s;
}

/** Клавиатура для оболочки: «add» — у корней Enter добавляет, «check» — проверяет. */
export const keypadOf = (s) => {
  const st = currentStage(s);
  return st?.kind === 'roots' ? 'add' : st?.kind === 'value' ? 'check' : null;
};

/**
 * Шаг-выбор из верного и неверных вариантов: неверные с тем же «смыслом»
 * (`sig`) что у верного отбрасываются, берётся до `max` неверных, порядок —
 * перемешан. null — неверных меньше двух.
 */
export function choiceStage(key, ok, wrongs, R, extra = {}, max = 2) {
  const seen = new Set([ok.sig ?? ok.tex]);
  const bad = [];
  for (const w of wrongs) {
    if (!w) continue;
    const sig = w.sig ?? w.tex;
    if (seen.has(sig)) continue;
    seen.add(sig);
    bad.push(w);
  }
  if (bad.length < Math.min(2, max)) return null;
  const options = R.shuffle([{ tex: ok.tex, ok: true, why: ok.why || '' }, ...bad.slice(0, max).map(w => ({ tex: w.tex, ok: false, why: w.why }))]);
  return { key, kind: 'choice', options, answer: options.findIndex(o => o.ok), ...extra };
}

/** Случайность с перемешиванием (общая для тренажёров цепочкой). */
export function tools(rnd = Math.random) {
  const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
  const chance = (p) => rnd() < p;
  const shuffle = (arr) => {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  };
  return { ri, pick, chance, shuffle, rnd };
}

export { currentStep };
