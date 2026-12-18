/**
 * Тренажёр «Числа и неравенства»: ход решения одного задания.
 *
 * Задание — четыре строки (`task.items`), ученик идёт по ним по очереди; у
 * строки свои шаги (`stepsFor`): оценка между целыми · особые точки ·
 * решение на прямой · пара в правом столбце. `s.steps` — шаги текущей строки,
 * `s.row` — её номер. Жизни, очки и прогресс — общие (`trainerGame.js`).
 */
import { STEP_KEYS, TASKS_PER_LEVEL, stepsFor } from './base18Trainer';
import { approx, numTex, piecesTex, contains, LETTERS } from '../base18Tasks';
import { parseRoot } from './intervalGame';
import { baseRound, currentStep, failStep, finishRound } from './trainerGame';

export const BASE18_CONFIG = { steps: STEP_KEYS, tasks: TASKS_PER_LEVEL };

const same = (a, b) => Math.abs(a - b) < 1e-9;

/** Пустое состояние решения неравенства на прямой: промежутки и точки. */
const emptyShade = (item) => ({ gaps: Array(item.crit.length + 1).fill(null), pts: Array(item.crit.length).fill(false) });

/** Правильное решение на прямой (по множеству решений строки). */
export function shadeAnswer(item) {
  const c = item.crit;
  const gaps = c.concat(null).map((hi, i) => {
    const lo = i === 0 ? null : c[i - 1];
    return contains(item.pieces, sampleIn(lo, hi));
  });
  return { gaps, pts: c.map(r => contains(item.pieces, r)) };
}

/** Точка внутри промежутка — по возможности целая. */
export function sampleIn(lo, hi) {
  if (lo == null && hi == null) return 0;
  if (lo == null) return Math.ceil(hi) - 1;
  if (hi == null) return Math.floor(lo) + 1;
  const mid = Math.round((lo + hi) / 2);
  if (mid > lo && mid < hi) return mid;
  const i = Math.floor(lo) + 1;
  return i < hi ? i : (lo + hi) / 2;
}

function startRow(s) {
  const item = s.task.items[s.row];
  s.steps = stepsFor(s.level, s.task.kind);
  s.si = 0;
  s.est = null;
  s.choice = null;
  s.roots = s.autoBounds ? item.crit.map(v => ({ v, tex: numTex(v) })) : [];
  s.rootInput = '';
  s.shade = item.crit ? emptyShade(item) : null;
}

export function newRound(task, level, { streak = 0 } = {}) {
  const s = {
    ...baseRound(task, level, stepsFor(level, task.kind), { streak }),
    row: 0, picks: Array(task.items.length).fill(null),
    autoBounds: !stepsFor(level, task.kind).includes('bounds') && task.kind === 'ineq',
  };
  startRow(s);
  return s;
}

/** Ответ в бланк по сделанным парам: цифры под буквами (пусто — '·'). */
export function answerCells(s) {
  const t = s.task;
  if (t.lettersOn === 'items') return s.picks.map(p => (p == null ? null : p + 1));
  return t.targets.map((_, ti) => { const i = s.picks.indexOf(ti); return i < 0 ? null : i + 1; });
}

// ─── Тексты ──────────────────────────────────────────────────────────────────
const rowName = (s, i = s.row) => (s.task.lettersOn === 'items' ? `${LETTERS[i]})` : `${i + 1})`);

function substitution(item, x) {
  const L = item.lhs(x), R = item.rhs(x);
  if (!Number.isFinite(L) || !Number.isFinite(R)) {
    return { ok: false, text: `при $x = ${numTex(x)}$ выражение не имеет смысла (${item.domain != null ? 'логарифм определён только для положительных чисел' : 'на ноль делить нельзя'})` };
  }
  const ok = { '<': L < R, '>': L > R, '<=': L <= R + 1e-12, '>=': L >= R - 1e-12 }[item.op];
  return { ok, text: `при $x = ${numTex(x)}$ левая часть $${Number.isInteger(L) ? '=' : '\\approx'} ${approx(L)}$, правая $${Number.isInteger(R) ? '=' : '\\approx'} ${approx(R)}$ — неравенство ${ok ? 'верно' : 'неверно'}` };
}

// ─── Ход решения ─────────────────────────────────────────────────────────────
function reveal(s) {
  const item = s.task.items[s.row];
  switch (currentStep(s)) {
    case 'estimate': s.est = Math.floor(item.v); break;
    case 'bounds': s.roots = item.crit.map(v => ({ v, tex: numTex(v) })); s.rootInput = ''; break;
    case 'shade': s.shade = shadeAnswer(item); break;
    case 'match': s.choice = item.target; break;
    default:
  }
}

const fail = (s, text) => failStep(s, text, reveal);

function finish(s) {
  finishRound(s, `**Ответ: ${answerCells(s).join('')}.**`);
}

/** Шаг строки пройден: следующий шаг, следующая строка или конец задания. */
function advance(s, okText) {
  const item = s.task.items[s.row];
  if (s.si < s.steps.length - 1) {
    s.si++;
    s.revealed = false;
    s.msg = okText ? { kind: 'ok', text: okText } : null;
    return;
  }
  s.picks = s.picks.slice();
  s.picks[s.row] = item.target;
  if (s.row < s.task.items.length - 1) {
    s.row++;
    startRow(s);
    s.revealed = false;
    s.msg = okText ? { kind: 'ok', text: okText } : null;
  } else finish(s);
}

function check(s) {
  const t = s.task, item = t.items[s.row];
  s.msg = null;
  switch (currentStep(s)) {
    case 'estimate': {
      if (s.est == null) { s.msg = { kind: 'info', text: 'Нажми на отрезок между двумя целыми числами, где лежит число.' }; return; }
      const k = Math.floor(item.v);
      if (s.est !== k) { fail(s, item.why); return; }
      const seg = t.kind === 'segments' || t.kind === 'mvalue' || t.kind === 'mnseg';
      advance(s, seg
        ? `Верно: $${item.tex}$ лежит на отрезке $${t.targets[item.target].tex}$ — это ${item.target + 1}. ${item.why}`
        : `Верно: $${k} < ${item.tex} < ${k + 1}$.`);
      return;
    }
    case 'bounds': {
      if (s.rootInput) { s.msg = { kind: 'info', text: 'В строке ввода осталось число — добавь его или сотри.' }; return; }
      if (!s.roots.length) { s.msg = { kind: 'info', text: 'Запиши особые точки: где обе части равны, где выражение теряет смысл.' }; return; }
      const extra = s.roots.find(r => !item.crit.some(c => same(c, r.v)));
      if (extra) {
        const sub = substitution(item, extra.v);
        fail(s, `$x = ${extra.tex}$ — не особая точка: ${sub.text}, но обе части не равны и смысл не теряется. ${item.boundsWhy}`);
        return;
      }
      if (s.roots.length < item.crit.length) { fail(s, `Найдены не все особые точки. ${item.boundsWhy}`); return; }
      advance(s, 'Особые точки найдены. Теперь реши неравенство на прямой.');
      return;
    }
    case 'shade': {
      if (s.shade.gaps.some(g => g == null)) { s.msg = { kind: 'info', text: 'Отметь каждый промежуток: входит он в решение или нет.' }; return; }
      const right = shadeAnswer(item);
      const c = item.crit;
      for (let i = 0; i < right.gaps.length; i++) {
        if (s.shade.gaps[i] === right.gaps[i]) continue;
        const x = sampleIn(i === 0 ? null : c[i - 1], i < c.length ? c[i] : null);
        const sub = substitution(item, x);
        fail(s, `Проверь промежуток подстановкой: ${sub.text}. Значит, промежуток ${right.gaps[i] ? 'входит' : 'не входит'} в решение.`);
        return;
      }
      for (let i = 0; i < c.length; i++) {
        if (s.shade.pts[i] === right.pts[i]) continue;
        const r = c[i];
        const L = item.lhs(r), R = item.rhs(r);
        let why;
        if (!Number.isFinite(L)) why = item.domain != null && same(r, item.domain) ? 'логарифм нуля не существует — точка выколота' : 'знаменатель равен нулю — точка выколота';
        else if (same(L, R)) why = item.op === '<' || item.op === '>' ? 'обе части равны, а знак строгий — точка не входит' : 'обе части равны, а знак нестрогий — точка входит';
        else why = substitution(item, r).text;
        fail(s, `Точка $x = ${numTex(r)}$: ${why}.`);
        return;
      }
      advance(s, `Решение: $${piecesTex(item.pieces)}$. Найди его в правом столбце.`);
      return;
    }
    case 'match': {
      if (s.choice == null) { s.msg = { kind: 'info', text: t.kind === 'ineq' ? 'Выбери в правом столбце решение, которое получилось на прямой.' : 'Выбери точку на прямой.' }; return; }
      if (s.choice !== item.target) {
        if (t.kind === 'ineq') fail(s, `Это другое решение. У тебя на прямой получилось $${piecesTex(item.pieces)}$ — сравни границы и закрашенные точки.`);
        else fail(s, `${t.kind === 'mline' || t.kind === 'mnline' ? item.why : `$${item.tex} \\approx ${approx(item.v)}$.`} Найди точку, которая стоит около этого числа.`);
        return;
      }
      advance(s, `Пара найдена: ${rowName(s)} → ${t.lettersOn === 'items' ? item.target + 1 : t.targets[item.target].label}.`);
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
    if (s.revealed) advance(s);
    return s;
  }
  if (s.done || s.revealed) return state;
  const step = currentStep(s);
  switch (action.type) {
    case 'estimate': if (step !== 'estimate') return state; s.est = action.k; s.msg = null; break;
    case 'choose': if (step !== 'match') return state; s.choice = action.i; s.msg = null; break;
    case 'rootKey':
      if (step !== 'bounds') return state;
      if (action.key === 'bs') s.rootInput = s.rootInput.slice(0, -1);
      else if (s.rootInput.length < 14) s.rootInput += action.key;
      s.msg = null;
      break;
    case 'addRoot': {
      if (step !== 'bounds') return state;
      if (!s.rootInput) { s.msg = { kind: 'info', text: 'Сначала набери число.' }; break; }
      const r = parseRoot(s.rootInput);
      if (!r) { s.msg = { kind: 'info', text: 'Не получается прочитать число. Примеры записи: $3$, $-2$, $0{,}5$.' }; break; }
      if (s.roots.some(x => same(x.v, r.v))) { s.msg = { kind: 'info', text: 'Такая точка уже записана.' }; break; }
      s.roots = [...s.roots, r];
      s.rootInput = '';
      s.msg = null;
      break;
    }
    case 'removeRoot': if (step !== 'bounds') return state; s.roots = s.roots.filter((_, i) => i !== action.i); s.msg = null; break;
    case 'gap': {
      if (step !== 'shade') return state;
      const gaps = s.shade.gaps.slice(); gaps[action.i] = gaps[action.i] !== true;
      s.shade = { ...s.shade, gaps }; s.msg = null;
      break;
    }
    case 'point': {
      if (step !== 'shade') return state;
      const pts = s.shade.pts.slice(); pts[action.i] = !pts[action.i];
      s.shade = { ...s.shade, pts }; s.msg = null;
      break;
    }
    case 'check': check(s); break;
    default: return state;
  }
  return s;
}

export { currentStep };
