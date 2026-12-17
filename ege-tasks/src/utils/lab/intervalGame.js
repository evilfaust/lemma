/**
 * Тренажёр «Метод интервалов»: ход решения одного задания и прогресс ученика.
 *
 * Всё чистое (без React и сети): экран — тонкая обёртка над `roundReducer`.
 * Сообщения ученику — строки с формулами в `$…$` (рендерит `TexText`).
 *
 * 🚨 Очки, звёзды и прогресс (`scoreTask`, `starsFor`, `applyTaskResult`)
 * продублированы на сервере в `pocketbase/pb_hooks/lab_interval_lib.js`:
 * сервер — источник истины для ученика, клиентская копия — пробный режим
 * учителя и мгновенный отклик. Копии сверяет `labIntervalServer.test.js`.
 */
import { LEVELS, TASKS_PER_LEVEL, STEP_KEYS, stepsFor } from './intervalTrainer';
import { OPS } from '../inequalityCore';

export const LIVES = 3;
export const LOG_LIMIT = 40;

const range = (n) => Array.from({ length: n }, (_, i) => i);
export const sameValue = (a, b) => Math.abs(a - b) < 1e-7 * Math.max(1, Math.abs(a));

function shuffle(arr, rnd) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ─── Ввод корня ──────────────────────────────────────────────────────────────
/**
 * Число, набранное учеником: 3 · −2/5 · 0,4 · √7 · 2√3 · 1+√2 · −√5/2.
 * Возвращает { v, tex } или null.
 */
export function parseRoot(raw) {
  const s = String(raw ?? '').replace(/\s+/g, '').replace(/[−–]/g, '-').replace(/\./g, ',');
  if (!s) return null;
  let i = 0;
  const bad = () => { throw new Error('bad'); };
  const num = () => {
    const j = i;
    while (i < s.length && /[0-9,]/.test(s[i])) i++;
    const t = s.slice(j, i);
    if (!t || (t.match(/,/g) || []).length > 1 || t[0] === ',' || t.endsWith(',')) bad();
    return { v: parseFloat(t.replace(',', '.')), tex: t.replace(',', '{,}') };
  };
  const factor = () => {
    if (s[i] === '√') { i++; const n = num(); return { v: Math.sqrt(n.v), tex: `\\sqrt{${n.tex}}` }; }
    const n = num();
    if (s[i] === '√') { i++; const m = num(); return { v: n.v * Math.sqrt(m.v), tex: `${n.tex}\\sqrt{${m.tex}}` }; }
    return n;
  };
  const term = () => {
    let neg = false;
    if (s[i] === '-') { neg = true; i++; }
    let a = factor();
    if (s[i] === '/') {
      i++;
      const b = factor();
      if (!b.v) bad();
      a = { v: a.v / b.v, tex: `\\frac{${a.tex}}{${b.tex}}` };
    }
    return neg ? { v: -a.v, tex: `-${a.tex}` } : a;
  };
  try {
    let r = term();
    while (i < s.length) {
      const op = s[i];
      if (op !== '+' && op !== '-') bad();
      i++;
      const b = term();
      r = { v: op === '+' ? r.v + b.v : r.v - b.v, tex: `${r.tex}${op}${b.tex}` };
    }
    return Number.isFinite(r.v) ? r : null;
  } catch {
    return null;
  }
}

// ─── Запись ответа из кнопок ─────────────────────────────────────────────────
// Токены: lp ( [ · rp ) ] · semi · lb { · rb } · cup ∪ · empty ∅ ·
// val: '-inf' | '+inf' | номер точки на прямой.
export const ANSWER_KEYS = [
  { t: 'lp', v: '(' }, { t: 'lp', v: '[' }, { t: 'semi' }, { t: 'rp', v: ']' }, { t: 'rp', v: ')' },
  { t: 'lb' }, { t: 'rb' }, { t: 'cup' }, { t: 'empty' },
];

export function answerValues(K) {
  return [{ t: 'val', v: '-inf' }, ...range(K).map(i => ({ t: 'val', v: i })), { t: 'val', v: '+inf' }];
}

export function tokenTex(tok, task) {
  switch (tok.t) {
    case 'lp': case 'rp': return tok.v;
    case 'semi': return ';\\,';
    case 'cup': return '\\cup ';
    case 'lb': return '\\{';
    case 'rb': return '\\}';
    case 'empty': return '\\varnothing';
    case 'val': return tok.v === '-inf' ? '-\\infty' : tok.v === '+inf' ? '+\\infty' : task.points[tok.v].tex;
    default: return '';
  }
}

const SYNTAX = 'Запись не закончена или в ней лишний символ. Промежуток: $(a;\\,b]$, отдельные точки: $\\{a;\\,b\\}$, части соединяются знаком $\\cup$.';

export function parseAnswer(tokens) {
  if (!tokens.length) return { err: 'Собери ответ из кнопок под строкой ответа.' };
  if (tokens.length === 1 && tokens[0].t === 'empty') return { parts: [], empty: true };
  let i = 0;
  const parts = [];
  const is = (t) => tokens[i] && tokens[i].t === t;
  for (;;) {
    if (is('lp')) {
      const lc = tokens[i++].v === '[';
      if (!is('val')) return { err: SYNTAX };
      const L = tokens[i++].v;
      if (!is('semi')) return { err: SYNTAX };
      i++;
      if (!is('val')) return { err: SYNTAX };
      const R = tokens[i++].v;
      if (!is('rp')) return { err: SYNTAX };
      const rc = tokens[i++].v === ']';
      parts.push({ type: 'int', L, lc, R, rc });
    } else if (is('lb')) {
      i++;
      const list = [];
      if (!is('val')) return { err: SYNTAX };
      list.push(tokens[i++].v);
      while (is('semi')) {
        i++;
        if (!is('val')) return { err: SYNTAX };
        list.push(tokens[i++].v);
      }
      if (!is('rb')) return { err: SYNTAX };
      i++;
      parts.push({ type: 'pts', list });
    } else return { err: SYNTAX };
    if (i === tokens.length) break;
    if (!is('cup')) return { err: SYNTAX };
    i++;
  }
  return { parts };
}

export function checkParts(parts, K) {
  for (const p of parts) {
    if (p.type === 'pts') {
      if (p.list.some(v => typeof v !== 'number')) return 'Бесконечность не может быть отдельной точкой.';
      continue;
    }
    if (p.L === '+inf' || p.R === '-inf') return '$-\\infty$ пишется слева, $+\\infty$ — справа.';
    if ((p.L === '-inf' && p.lc) || (p.R === '+inf' && p.rc)) return 'У бесконечности скобка всегда круглая: $\\infty$ не входит в ответ.';
    const iL = p.L === '-inf' ? -1 : p.L, iR = p.R === '+inf' ? K : p.R;
    if (iL === iR) return 'У промежутка одинаковые концы. Отдельную точку записывают в фигурных скобках.';
    if (iL > iR) return 'Левый конец промежутка должен быть меньше правого.';
  }
  return null;
}

/** Какие клетки ленты «промежуток, точка, …» покрывает запись. */
export function members(parts, K) {
  const m = Array(2 * K + 1).fill(false);
  for (const p of parts) {
    if (p.type === 'pts') { p.list.forEach(r => { m[2 * r + 1] = true; }); continue; }
    const lo = p.L === '-inf' ? 0 : 2 * p.L + 1 + (p.lc ? 0 : 1);
    const hi = p.R === '+inf' ? 2 * K : 2 * p.R + 1 - (p.rc ? 0 : 1);
    for (let q = lo; q <= hi; q++) m[q] = true;
  }
  return m;
}

/** Куски ленты, где подряд true: [[from, to], …] */
export function runsOf(m) {
  const runs = [];
  let p = 0;
  while (p < m.length) {
    if (!m[p]) { p++; continue; }
    let q = p;
    while (q + 1 < m.length && m[q + 1]) q++;
    runs.push([p, q]);
    p = q + 1;
  }
  return runs;
}

/** Правильная запись ответа токенами. */
export function canonTokens(task) {
  const K = task.K, T = [];
  runsOf(task.exp).forEach(([a, b], k) => {
    if (k) T.push({ t: 'cup' });
    if (a === b && a % 2 === 1) { T.push({ t: 'lb' }, { t: 'val', v: (a - 1) / 2 }, { t: 'rb' }); return; }
    if (a === 0) T.push({ t: 'lp', v: '(' }, { t: 'val', v: '-inf' });
    else if (a % 2) T.push({ t: 'lp', v: '[' }, { t: 'val', v: (a - 1) / 2 });
    else T.push({ t: 'lp', v: '(' }, { t: 'val', v: a / 2 - 1 });
    T.push({ t: 'semi' });
    if (b === 2 * K) T.push({ t: 'val', v: '+inf' }, { t: 'rp', v: ')' });
    else if (b % 2) T.push({ t: 'val', v: (b - 1) / 2 }, { t: 'rp', v: ']' });
    else T.push({ t: 'val', v: b / 2 }, { t: 'rp', v: ')' });
  });
  return T;
}

export const answerTex = (tokens, task) => `x \\in ${tokens.map(t => tokenTex(t, task)).join('')}`;

// ─── Ход решения ─────────────────────────────────────────────────────────────
/** Отметки крыш → лента ответа: точка входит, если она закрашена и накрыта. */
export function roofMembers(state) {
  const K = state.task.K, m = [];
  for (let p = 0; p <= 2 * K; p++) {
    if (p % 2 === 0) m.push(state.roofI[p / 2]);
    else {
      const i = (p - 1) / 2;
      m.push(!!state.fills[i] && (state.roofP[i] || state.roofI[i] || state.roofI[i + 1]));
    }
  }
  return m;
}

export function newRound(task, level, { rnd = Math.random, streak = 0 } = {}) {
  const L = LEVELS[level - 1], K = task.K;
  return {
    task, level, steps: stepsFor(level), si: 0,
    hearts: LIVES, errors: {}, shown: [], failed: false, done: false, revealed: false,
    autoRoofs: !!L.autoRoofs, streakBefore: streak,
    roots: [], rootInput: '',
    tray: L.self ? [] : shuffle(range(K), rnd), placed: [],
    cups: Array(K).fill(false),
    fills: L.autoFill ? task.fills.slice() : Array(K).fill(null),
    signs: Array(K + 1).fill(null),
    roofI: L.autoRoofs ? range(K + 1).map(i => task.exp[2 * i]) : Array(K + 1).fill(false),
    roofP: L.autoRoofs ? range(K).map(i => task.exp[2 * i + 1] && !task.exp[2 * i] && !task.exp[2 * i + 2]) : Array(K).fill(false),
    tokens: [], msg: null, result: null,
  };
}

export const currentStep = (state) => state.steps[state.si];
export const totalErrors = (errors) => Object.values(errors || {}).reduce((s, n) => s + n, 0);

const xr = (task, i) => `$x = ${task.points[i].tex}$`;
const gapTex = (task, i) => `от $${i ? task.points[i - 1].tex : '-\\infty'}$ до $${i < task.K ? task.points[i].tex : '+\\infty'}$`;
const relTex = (task) => `$${OPS[task.op].tex} 0$`;

const OK = {
  roots: 'Все корни найдены.', order: 'Порядок верный.', mult: 'Чётность кратностей отмечена верно.',
  fill: 'Точки отмечены верно.', signs: 'Знаки расставлены верно.', roofs: 'Крыши стоят верно.',
};

/** Показ правильного варианта текущего шага. */
function reveal(s) {
  const t = s.task;
  switch (currentStep(s)) {
    case 'roots': s.roots = t.points.map(p => ({ v: p.v, tex: p.tex })); s.tray = range(t.K); s.rootInput = ''; break;
    case 'order': s.placed = range(t.K); break;
    case 'mult': s.cups = t.points.map(p => p.even); break;
    case 'fill': s.fills = t.fills.slice(); break;
    case 'signs': s.signs = t.signs.slice(); break;
    case 'roofs':
      s.roofI = range(t.K + 1).map(i => t.exp[2 * i]);
      s.roofP = range(t.K).map(i => t.exp[2 * i + 1] && !t.exp[2 * i] && !t.exp[2 * i + 2]);
      break;
    case 'answer': s.tokens = canonTokens(t); break;
    default:
  }
}

function fail(s, text) {
  const step = currentStep(s);
  s.errors = { ...s.errors, [step]: (s.errors[step] || 0) + 1 };
  s.hearts = Math.max(0, s.hearts - 1);
  if (s.hearts === 0) {
    s.failed = true;
    reveal(s);
    s.revealed = true;
    if (!s.shown.includes(step)) s.shown = [...s.shown, step];
    s.msg = { kind: 'err', text: `${text}\n\n**Жизни на это задание закончились.** Показан правильный вариант — разберись и нажми «Дальше».` };
  } else s.msg = { kind: 'err', text };
}

/** Очки за задание. streak — серия чистых заданий до этого. */
export function scoreTask(errors, streak = 0) {
  if (errors >= LIVES) return { points: 0, streak: 0, failed: true };
  if (errors === 0) { const next = streak + 1; return { points: 100 + 10 * (next - 1), streak: next, failed: false }; }
  return { points: [100, 70, 40][errors], streak: 0, failed: false };
}

export const starsFor = (levelErrors) => (levelErrors <= 1 ? 3 : levelErrors <= 4 ? 2 : 1);

function finish(s) {
  s.done = true;
  s.revealed = false;
  if (!s.steps.includes('answer')) s.tokens = canonTokens(s.task);
  const total = totalErrors(s.errors);
  const sc = scoreTask(total, s.streakBefore);
  s.result = { points: sc.points, streak: sc.streak, failed: sc.failed };
  s.msg = sc.failed
    ? { kind: 'info', text: 'Задание разобрано. Очков за него нет — следующее получится.' }
    : { kind: 'ok', text: `Верно! +${sc.points} очков.${sc.streak > 1 ? ` Серия без ошибок: ${sc.streak}.` : ''}` };
}

function advance(s, okText) {
  if (s.si < s.steps.length - 1) {
    s.si++;
    s.revealed = false;
    s.msg = okText ? { kind: 'ok', text: okText } : null;
  } else finish(s);
}

function check(s) {
  const t = s.task, K = t.K;
  s.msg = null;
  switch (currentStep(s)) {
    case 'roots': {
      if (s.rootInput) { s.msg = { kind: 'info', text: 'В строке ввода осталось число — добавь его или сотри.' }; return; }
      if (!s.roots.length && K) { s.msg = { kind: 'info', text: 'Запиши корни множителей.' }; return; }
      for (const r of s.roots) {
        if (!t.points.some(p => sameValue(p.v, r.v))) {
          fail(s, `$x = ${r.tex}$ — не корень: ни один множитель при этом значении не обращается в ноль. Проверь вычисления.`);
          return;
        }
      }
      if (s.roots.length < K) { fail(s, 'Найдены не все корни. Проверь каждый множитель и в числителе, и в знаменателе. Трёхчлен решай через дискриминант: у некоторых корней нет вовсе.'); return; }
      s.tray = s.roots.map(r => t.points.findIndex(p => sameValue(p.v, r.v)));
      advance(s, OK.roots);
      return;
    }
    case 'order': {
      if (s.placed.length < K) { s.msg = { kind: 'info', text: 'Отметь на прямой все корни.' }; return; }
      for (let i = 0; i < K - 1; i++) {
        const a = s.placed[i], b = s.placed[i + 1];
        if (t.points[a].v > t.points[b].v) {
          const close = Math.abs(t.points[a].v - t.points[b].v) < 0.15;
          fail(s, `Сейчас $${t.points[a].tex}$ стоит левее $${t.points[b].tex}$. Проверь, какое из этих чисел больше.${close ? ' Числа близкие: дроби приведи к общему знаменателю, корни сравни через квадраты.' : ''}`);
          return;
        }
      }
      advance(s, OK.order);
      return;
    }
    case 'mult': {
      for (let i = 0; i < K; i++) {
        const p = t.points[i], m = p.numerMult + p.denomMult;
        if (s.cups[i] === p.even) continue;
        const how = p.numerMult && p.denomMult
          ? `в числителе он входит в степени ${p.numerMult}, в знаменателе — в степени ${p.denomMult}; показатели складываются: ${p.numerMult} + ${p.denomMult} = ${m}`
          : `он входит в степени ${m}`;
        fail(s, `Корень ${xr(t, i)}: ${how}. Кратность ${p.even ? 'чётная — нужна чашечка' : 'нечётная — чашечка не нужна'}.`);
        return;
      }
      advance(s, OK.mult);
      return;
    }
    case 'fill': {
      if (s.fills.some(f => f === null)) { s.msg = { kind: 'info', text: 'Отметь каждую точку: закрашенную или выколотую.' }; return; }
      for (let i = 0; i < K; i++) {
        if (s.fills[i] === t.fills[i]) continue;
        if (s.fills[i]) {
          if (t.points[i].denomMult > 0) fail(s, `${xr(t, i)} обращает знаменатель в ноль — такая точка всегда выколота.`);
          else fail(s, `Неравенство строгое (${relTex(t)}): выражение не может равняться нулю, поэтому все точки выколоты.`);
        } else fail(s, `Неравенство нестрогое, а при ${xr(t, i)} выражение равно нулю. Эту точку закрашиваем.`);
        return;
      }
      advance(s, OK.fill);
      return;
    }
    case 'signs': {
      if (s.signs.some(v => v === null)) { s.msg = { kind: 'info', text: 'Поставь знак на каждом промежутке.' }; return; }
      for (let i = K; i >= 0; i--) {
        if (s.signs[i] === t.signs[i]) continue;
        if (i === K) {
          fail(s, 'Начни с крайнего правого промежутка: подставь большое число, например $x = 100$, и определи знак каждого множителя. Следи за множителями вида $(a - x)$ и за знаком старшего коэффициента у трёхчленов: трёхчлен без корней сохраняет свой знак на всей прямой.');
          return;
        }
        const p = t.points[i];
        fail(s, p.even
          ? `Через ${xr(t, i)} знак не меняется: этот корень встречается в чётной степени (считай вместе числитель и знаменатель)${s.steps.includes('mult') ? ' — под ним стоит чашечка' : ''}.`
          : `Через ${xr(t, i)} знак меняется: этот корень встречается в нечётной степени.`);
        return;
      }
      advance(s, OK.signs);
      return;
    }
    case 'roofs': {
      const m = roofMembers(s);
      if (!m.some(Boolean)) { s.msg = { kind: 'info', text: 'Поставь крыши над промежутками, которые входят в ответ.' }; return; }
      for (let p = 0; p <= 2 * K; p++) {
        if (m[p] === t.exp[p]) continue;
        if (p % 2 === 0) {
          const i = p / 2;
          fail(s, `Промежуток ${gapTex(t, i)}: знак на нём «${t.signs[i] > 0 ? '+' : '−'}», а неравенство ${relTex(t)} — значит, крыша над ним ${t.exp[p] ? 'нужна' : 'не нужна'}.`);
        } else {
          fail(s, `Закрашенная точка ${xr(t, (p - 1) / 2)} входит в ответ, даже если соседние промежутки не подходят. Нажми на неё, чтобы поставить над ней «домик».`);
        }
        return;
      }
      advance(s, OK.roofs);
      return;
    }
    case 'answer': {
      const r = parseAnswer(s.tokens);
      if (r.err) { s.msg = { kind: 'info', text: r.err }; return; }
      if (r.empty) { fail(s, 'У неравенства есть решения — посмотри на крыши над прямой.'); return; }
      const bad = checkParts(r.parts, K);
      if (bad) { fail(s, bad); return; }
      const m = members(r.parts, K);
      for (let p = 0; p <= 2 * K; p++) {
        if (m[p] === t.exp[p]) continue;
        if (p % 2) {
          const i = (p - 1) / 2;
          if (m[p]) fail(s, t.points[i].denomMult > 0 ? `${xr(t, i)} не входит в ответ: знаменатель обращается в ноль.` : `Неравенство строгое: ${xr(t, i)} не входит в ответ.`);
          else {
            const iso = !t.exp[p - 1] && !t.exp[p + 1];
            fail(s, `${xr(t, i)} входит в ответ: точка закрашена, нужна квадратная скобка.${iso ? ' Отдельную точку записывают в фигурных скобках.' : ''}`);
          }
        } else {
          const i = p / 2;
          fail(s, `Проверь промежуток ${gapTex(t, i)}: ${t.exp[p] ? 'над ним стоит крыша, он входит в ответ' : 'крыши над ним нет, в ответ он не входит'}.`);
        }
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
  const toggle = (key, i, fn) => { const a = s[key].slice(); a[i] = fn(a[i]); s[key] = a; s.msg = null; };
  switch (action.type) {
    case 'rootKey':
      if (action.key === 'bs') s.rootInput = s.rootInput.slice(0, -1);
      else if (s.rootInput.length < 14) s.rootInput += action.key;
      s.msg = null;
      break;
    case 'addRoot': {
      if (!s.rootInput) { s.msg = { kind: 'info', text: 'Сначала набери число.' }; break; }
      const r = parseRoot(s.rootInput);
      if (!r) { s.msg = { kind: 'info', text: 'Не получается прочитать число. Примеры записи: $3$, $-\\frac{2}{5}$, $\\sqrt{7}$, $1+\\sqrt{2}$.' }; break; }
      if (s.roots.some(x => sameValue(x.v, r.v))) { s.msg = { kind: 'info', text: 'Такой корень уже записан.' }; break; }
      s.roots = [...s.roots, r];
      s.rootInput = '';
      s.msg = null;
      break;
    }
    case 'removeRoot': s.roots = s.roots.filter((_, i) => i !== action.i); s.msg = null; break;
    case 'place': if (!s.placed.includes(action.i)) s.placed = [...s.placed, action.i]; s.msg = null; break;
    case 'unplace': s.placed = s.placed.filter((_, j) => j !== action.j); s.msg = null; break;
    case 'cup': toggle('cups', action.i, v => !v); break;
    case 'fill': toggle('fills', action.i, v => v !== true); break;
    case 'sign': toggle('signs', action.i, v => (v === 1 ? -1 : 1)); break;
    case 'roof': toggle('roofI', action.i, v => !v); break;
    case 'pointRoof': toggle('roofP', action.i, v => !v); break;
    case 'token': s.tokens = [...s.tokens, action.token]; s.msg = null; break;
    case 'backspace': s.tokens = s.tokens.slice(0, -1); break;
    case 'clear': s.tokens = []; break;
    case 'check': check(s); break;
    default: return state;
  }
  return s;
}

/** Что уходит на сервер после задания. */
export function roundPayload(state, taskNo) {
  return {
    level: state.level, taskNo, tex: state.task.tex,
    errors: { ...state.errors }, shown: state.shown.slice(), steps: state.steps.slice(),
  };
}

// ─── Прогресс ────────────────────────────────────────────────────────────────
export function emptyProgress() {
  return { v: 1, best: {}, run: {}, steps: {}, tasks: 0, clean: 0, failed: 0, log: [] };
}

export const ratingOf = (p) => Object.values(p?.best || {}).reduce((s, b) => s + (b.score || 0), 0);
export const starsOf = (p) => Object.values(p?.best || {}).reduce((s, b) => s + (b.stars || 0), 0);
export const levelsDone = (p) => Object.keys(p?.best || {}).length;

/**
 * Итог задания → новый прогресс. 🚨 Копия на сервере (`applyTaskResult` в
 * lab_interval_lib.js) должна давать тот же результат — сверяет тест.
 * Бросает ошибку с кодом 409, если номер задания разошёлся с прогрессом
 * (вторая вкладка, повторная отправка).
 */
export function applyTaskResult(progress, payload, now = new Date().toISOString()) {
  const p = JSON.parse(JSON.stringify(progress || emptyProgress()));
  const level = payload.level;
  const run = p.run[level] || { taskNo: 0, score: 0, lvErr: 0, streak: 0 };
  if (payload.taskNo !== run.taskNo) {
    const e = new Error('Прогресс изменился на другом устройстве');
    e.status = 409;
    throw e;
  }
  const errors = {};
  for (const k of STEP_KEYS) if (payload.errors?.[k]) errors[k] = payload.errors[k];
  const total = totalErrors(errors);
  const sc = scoreTask(total, run.streak);
  const shown = STEP_KEYS.filter(k => (payload.shown || []).includes(k));
  for (const k of STEP_KEYS.filter(k => (payload.steps || []).includes(k))) {
    const st = p.steps[k] || { tasks: 0, errors: 0, shown: 0 };
    st.tasks += 1;
    st.errors += errors[k] || 0;
    st.shown += shown.includes(k) ? 1 : 0;
    p.steps[k] = st;
  }
  p.tasks += 1;
  if (total === 0) p.clean += 1;
  if (sc.failed) p.failed += 1;
  p.log = [{ level, taskNo: run.taskNo, tex: payload.tex, errors: total, byStep: errors, shown, failed: sc.failed, points: sc.points, at: now }, ...p.log].slice(0, LOG_LIMIT);

  const next = { taskNo: run.taskNo + 1, score: run.score + sc.points, lvErr: run.lvErr + total, streak: sc.streak };
  let levelDone = null;
  if (next.taskNo >= TASKS_PER_LEVEL) {
    const stars = starsFor(next.lvErr);
    const old = p.best[level] || { stars: 0, score: 0, passes: 0 };
    levelDone = { stars, score: next.score, errors: next.lvErr, newBest: next.score > old.score, record: Math.max(old.score, next.score) };
    p.best[level] = { stars: Math.max(old.stars, stars), score: Math.max(old.score, next.score), passes: (old.passes || 0) + 1, at: now };
    delete p.run[level];
  } else p.run[level] = next;
  p.updatedAt = now;
  return { progress: p, outcome: { ...sc, levelDone } };
}

/** Начать уровень заново: незаконченный проход стирается. */
export function restartLevel(progress, level) {
  const p = JSON.parse(JSON.stringify(progress || emptyProgress()));
  delete p.run[level];
  return p;
}
