/**
 * Тренажёр «Логарифмические неравенства» (основа №15; лаборатория 3.9.607):
 * уровни и задания простых неравенств. Продвинутые №15 (рационализация,
 * замена t = log x, переменное основание) — отдельный тренажёр.
 *
 * Шаги (общий движок `stageGame.js`): odz — ОДЗ из вариантов · sign —
 * сохраняется ли знак (основание больше или меньше 1) · reduce — неравенство
 * без логарифма (неверные — частые ошибки) · answer — ответ с учётом ОДЗ из
 * вариантов (без ОДЗ, знак не развернули, не те концы). Множества решений —
 * `intervalSet.js`. Сторож — `__tests__/labLogineqTrainer.test.js`
 * (принадлежность точек ответу сверяется с самим неравенством).
 */
import { rat, toNum } from '../linearExpr';
import { choiceStage, tools } from './stageGame';
import { numTex, linTex, linCond, odzOf, odzStage } from './logeqTrainer';
import { FLIP, LOOSE, STRICT, linSolve, quadSolve, meet, fromOdz, setTex, toggleEnds } from './intervalSet';

export const TASKS_PER_LEVEL = 5;
export const STEP_KEYS = ['odz', 'sign', 'reduce', 'answer'];
export const STEP_NAMES = { odz: 'ОДЗ', sign: 'Знак', reduce: 'Без логарифма', answer: 'Ответ' };
export const LADDER_LABELS = {
  odz: 'Найди ОДЗ: аргументы положительны',
  sign: 'Основание больше 1 — знак сохраняется, меньше 1 — меняется',
  reduce: 'Убери логарифм: какое неравенство получится',
  answer: 'Ответ — с учётом ОДЗ',
};

// ─── Запись ──────────────────────────────────────────────────────────────────
const paren = (t) => (/^(x|\d+)$/.test(t) ? t : `\\left(${t}\\right)`);
const OPS = ['>', '<', '\\ge', '\\le'];
const opTex = (op) => ` ${op} `;

/** Основание: { tex, t, up } — a = t (up) или a = 1/t (запись дробью или десятичной). */
function pickBase(R, up) {
  if (up) { const t = R.pick([2, 3, 5, 10, 2, 3, 7]); return { t, up: true, tex: String(t) }; }
  const t = R.pick([2, 3, 5, 2, 10]);
  const dec = (t === 2 || t === 5 || t === 10) && R.chance(0.4);
  return { t, up: false, tex: dec ? numTex(rat(1, t)) : `\\frac{1}{${t}}` };
}
const logB = (B, arg) => (B.up && B.t === 10 ? `\\lg ${arg}` : `\\log_{${B.tex}} ${arg}`);
/** a^n как рациональное. */
const powB = (B, n) => { const e = B.up ? n : -n; return e >= 0 ? rat(B.t ** e) : rat(1, B.t ** -e); };

// ─── Шаги ────────────────────────────────────────────────────────────────────
function signStage(B, R) {
  const keep = '\\text{знак сохраняется}', change = '\\text{знак меняется}';
  const cmp = `${B.tex} ${B.up ? '>' : '<'} 1`;
  return choiceStage('sign', { tex: B.up ? keep : change }, [{
    tex: B.up ? change : keep,
    why: B.up
      ? `Основание $${cmp}$: функция $\\log_{${B.tex}} x$ возрастает — знак неравенства **сохраняется**.`
      : `Основание $${cmp}$: функция $\\log_{${B.tex}} x$ убывает — знак неравенства **меняется** на противоположный.`,
  }], R, {
    lead: `\\text{Основание: } ${B.tex}`, fact: `${cmp} \\Rightarrow ${B.up ? keep : change}`, factLabel: 'Знак',
    ariaLabel: 'Знак неравенства', empty: 'Выбери: сохраняется знак или меняется.',
  }, 1);
}

function reduceStage(t, ok, wrongs, R) {
  return choiceStage('reduce', ok, wrongs, R, {
    lead: `${t.tex}\\ \\Rightarrow`, fact: ok.tex, factLabel: 'Без логарифма',
    ariaLabel: 'Неравенство без логарифма', empty: 'Выбери неравенство без логарифма.',
  });
}

/** Вариант «без логарифма» различаем по решению НА ОДЗ: вне её граница не важна. */
const onOdz = (o, odz) => o && ({ ...o, sig: setTex(meet(o.set, odz)) });

const W = {
  noOdz: 'Не забудь ОДЗ: аргумент логарифма положителен — решение нужно **пересечь** с ОДЗ.',
  ends: 'Проверь концы: граница ОДЗ в ответ не входит, а граница из неравенства входит, только если знак нестрогий.',
  flipUp: (B) => `Основание $${B.tex} > 1$ — знак сохраняется. Здесь его развернули зря.`,
  flipDown: (B) => `Основание $${B.tex} < 1$ — знак нужно развернуть.`,
};

function answerStage(t, wrongs, R, max) {
  return choiceStage('answer', { tex: setTex(t.answer) }, wrongs.map(w => w && { tex: setTex(w.set), why: w.why }), R, {
    fact: setTex(t.answer), factLabel: 'Ответ',
    ariaLabel: 'Варианты ответа', empty: 'Выбери ответ.',
  }, max);
}

// ─── Шаблоны ─────────────────────────────────────────────────────────────────
// { tex, B, conds, alg: { tex, set }, reduceWrongs, answer (set), answerWrongs }

function linOpt(lhs, op, c, p, q, why) {
  const set = linSolve(p, q, op, c);
  return { tex: `${lhs}${opTex(op)}${numTex(c)}`, sig: setTex(set), set, why };
}

/** log_a(px + q) op n. */
function tDef(R, { up }) {
  const B = pickBase(R, up);
  const ns = up ? (B.t === 10 ? [1, 2, -1] : [1, 2, 3, 0, -1].filter(n => B.t ** Math.abs(n) <= 125)) : [-1, -2, -3, 0, 1].filter(n => B.t ** Math.abs(n) <= 125);
  const n = R.pick(ns);
  const c = powB(B, n);
  if (c.d !== 1 && ![2, 5, 10].includes(c.d)) return null;
  const p = R.pick([1, 1, 2, 3, -1, -2]), q = p < 0 ? R.ri(1, 12) : R.ri(-10, 10);
  const op = R.pick(OPS);
  const lhs = linTex(p, q);
  const op2 = B.up ? op : FLIP[op];
  const right = linOpt(lhs, op2, c, p, q);
  const wrongs = [
    linOpt(lhs, FLIP[op2], c, p, q, B.up ? W.flipUp(B) : W.flipDown(B)),
    linOpt(lhs, op2, rat(n), p, q, `Логарифм нельзя просто «снять»: $${logB(B, 'f')} = ${n} \\Leftrightarrow f = ${paren(B.tex)}^{${n}}$.`),
    B.up && n >= 2 && linOpt(lhs, op2, rat(B.t * n), p, q, `Основание возводится в степень: $${B.t}^{${n}}$, а не $${B.t}\\cdot ${n}$.`),
    !B.up && n !== 0 && linOpt(lhs, op2, powB({ ...B, up: true }, n), p, q, `$${paren(B.tex)}^{${n}} = ${numTex(c)}$: у дробного основания знак показателя важен.`),
    linOpt(lhs, (op2 === STRICT[op2] ? LOOSE : STRICT)[op2], c, p, q, 'Строгость знака не меняется: строгое неравенство остаётся строгим, нестрогое — нестрогим.'),
  ];
  const conds = [linCond(p, q)];
  const odz = fromOdz(odzOf(conds));
  const answer = meet(right.set, odz);
  if (!answer.length) return null;
  return {
    tex: `${logB(B, paren(lhs))}${opTex(op)}${n}`, B, conds, answer,
    reduce: { ok: onOdz(right, odz), wrongs: R.shuffle(wrongs.filter(Boolean).map(w => onOdz(w, odz))) },
    answerWrongs: [
      { set: right.set, why: W.noOdz },
      { set: meet(wrongs[0].set, odz), why: B.up ? W.flipUp(B) : W.flipDown(B) },
      { set: toggleEnds(answer), why: W.ends },
    ],
  };
}

/** log_a(p₁x + q₁) op log_a(p₂x + q₂). */
function tBoth(R) {
  const B = pickBase(R, R.chance(0.55));
  const p1 = R.pick([1, 2, 3, -1]), p2 = R.pick([1, 2, -1, -2, 4].filter(v => v !== p1));
  const q1 = R.ri(-9, 12), q2 = R.ri(-9, 12);
  const op = R.pick(OPS);
  const l1 = linTex(p1, q1), l2 = linTex(p2, q2);
  const op2 = B.up ? op : FLIP[op];
  // l1 op2 l2 ⇔ (p1 − p2)x + (q1 − q2) op2 0
  const mk = (o, why) => { const set = linSolve(p1 - p2, q1 - q2, o, rat(0)); return { tex: `${l1}${opTex(o)}${l2}`, sig: setTex(set), set, why }; };
  const right = mk(op2);
  const flip = mk(FLIP[op2], B.up ? W.flipUp(B) : W.flipDown(B));
  const strict = mk((op2 === STRICT[op2] ? LOOSE : STRICT)[op2], 'Строгость знака не меняется: строгое неравенство остаётся строгим, нестрогое — нестрогим.');
  const conds = [linCond(p1, q1), linCond(p2, q2)];
  const O = odzOf(conds);
  if (O.lo && O.hi && toNum(O.lo) >= toNum(O.hi)) return null;
  const odz = fromOdz(O);
  const answer = meet(right.set, odz);
  if (!answer.length) return null;
  return {
    tex: `${logB(B, paren(l1))}${opTex(op)}${logB(B, paren(l2))}`, B, conds, answer,
    reduce: { ok: onOdz(right, odz), wrongs: [flip, strict].map(w => onOdz(w, odz)) },
    answerWrongs: [
      { set: right.set, why: W.noOdz },
      { set: meet(flip.set, odz), why: B.up ? W.flipUp(B) : W.flipDown(B) },
      { set: meet(right.set, fromOdz(odzOf(conds, { only: conds[0] }))), why: 'ОДЗ — оба аргумента положительны: условий два, нужно их пересечение.' },
      { set: toggleEnds(answer), why: W.ends },
    ],
  };
}

/** n₁ op log_a(px + q) op n₂ (основание больше 1). */
function tDouble(R) {
  const B = pickBase(R, true);
  if (B.t === 7) return null;
  const n1 = R.pick([-1, 0, 1, 0]), n2 = n1 + R.ri(1, B.t >= 5 ? 1 : 3);
  const c1 = powB(B, n1), c2 = powB(B, n2);
  if (toNum(c2) > 125 || (c1.d !== 1 && ![2, 5, 10].includes(c1.d))) return null;
  const p = R.pick([1, 1, 2, -1]), q = p < 0 ? R.ri(1, 12) : R.ri(-10, 10);
  const o1 = R.pick(['<', '\\le']), o2 = R.pick(['<', '\\le']);
  const lhs = linTex(p, q);
  const mk = (a, b, why) => {
    const set = meet(linSolve(p, q, FLIP[o1], a), linSolve(p, q, o2, b));
    return { tex: `${numTex(a)}${opTex(o1)}${lhs}${opTex(o2)}${numTex(b)}`, sig: setTex(set), set, why };
  };
  const right = mk(c1, c2);
  const wrongs = [
    mk(rat(n1), rat(n2), `Логарифм нельзя «снять»: $${n1} ${o1} \\log_{${B.t}} f ${o2} ${n2} \\Leftrightarrow ${B.t}^{${n1}} ${o1} f ${o2} ${B.t}^{${n2}}$.`),
    n1 === -1 && mk(rat(-B.t), c2, `$${B.t}^{-1} = \\frac{1}{${B.t}}$, а не $-${B.t}$.`),
    mk(rat(B.t * n1), rat(B.t * n2), `Основание возводится в степень, а не умножается на неё: $${B.t}^{${n2}}$, а не $${B.t}\\cdot ${n2}$.`),
  ];
  const conds = [linCond(p, q)];
  const odz = fromOdz(odzOf(conds));
  const answer = meet(right.set, odz);
  if (!answer.length) return null;
  return {
    tex: `${n1}${opTex(o1)}${logB(B, paren(lhs))}${opTex(o2)}${n2}`, B, conds, answer,
    reduce: { ok: onOdz(right, odz), wrongs: wrongs.filter(Boolean).map(w => onOdz(w, odz)) },
    answerWrongs: [
      { set: toggleEnds(answer), why: 'Проверь концы: квадратная скобка — только у нестрогого знака.' },
      { set: wrongs[0].set, why: wrongs[0].why },
      wrongs[2] && { set: meet(wrongs[2].set, fromOdz(odzOf(conds))), why: wrongs[2].why },
    ],
  };
}

/** log_a(x + p) + log_a(x + q) op n: квадратное неравенство на ОДЗ. */
const POWERS = [[2, 2], [2, 3], [2, 4], [3, 2], [3, 3], [5, 2], [6, 1], [10, 1], [6, 2]];
function tSum(R) {
  const [a, n] = R.pick(POWERS);
  const N = a ** n;
  const pairs = [];
  for (let u = 1; u * u <= N; u++) if (N % u === 0 && u !== N / u) pairs.push([u, N / u]);
  if (!pairs.length) return null;
  const [u, w] = R.shuffle(R.pick(pairs));
  const r1 = R.ri(-4, 7);
  const p = u - r1, q = w - r1;
  if (p === q || !p || !q) return null;
  const r2 = r1 - u - w;
  const op = R.pick(OPS);
  const B = { t: a, up: true, tex: String(a) };
  const A = linTex(1, p), C = linTex(1, q);
  const quad = quadSolve(rat(r2), rat(r1), op);
  const conds = [linCond(1, p), linCond(1, q)];
  const odz = fromOdz(odzOf(conds));
  const answer = meet(quad, odz);
  const prod = `\\left(${A}\\right)\\left(${C}\\right)`;
  return {
    tex: `${logB(B, paren(A))} + ${logB(B, paren(C))}${opTex(op)}${n}`, B, conds, answer,
    reduce: {
      ok: { tex: `${prod}${opTex(op)}${N}` },
      wrongs: [
        { tex: `\\left(${A}\\right) + \\left(${C}\\right)${opTex(op)}${N}`, why: 'Сумма логарифмов — логарифм **произведения** аргументов.' },
        { tex: `${prod}${opTex(op)}${n}`, why: `Логарифм — показатель степени: $\\log_{${a}} (fg) ${op} ${n} \\Leftrightarrow fg ${op} ${a}^{${n}}$.` },
        { tex: `${prod}${opTex(FLIP[op])}${N}`, why: W.flipUp(B) },
      ],
    },
    answerWrongs: [
      { set: quad, why: W.noOdz },
      { set: toggleEnds(answer), why: W.ends },
      { set: meet(quadSolve(rat(r2), rat(r1), FLIP[op]), odz), why: W.flipUp(B) },
    ],
  };
}

const TEMPLATES = { up: (R) => tDef(R, { up: true }), down: (R) => tDef(R, { up: false }), both: tBoth, double: tDouble, sum: tSum };

// ─── Уровни ──────────────────────────────────────────────────────────────────
export const LEVELS = [
  { name: 'Основание больше 1', about: 'log₂(x − 3) < 4: знак сохраняется, но про ОДЗ не забываем.', kinds: ['up'] },
  { name: 'Основание меньше 1', about: 'log₀,₅(2x − 1) ≥ −3: основание меньше 1 — знак меняется.', kinds: ['down'] },
  { name: 'Логарифмы с обеих сторон', about: 'log₃(2x − 1) > log₃(x + 4): сравниваем аргументы, ОДЗ — у обоих.', kinds: ['both'] },
  { name: 'Двойное неравенство', about: '−1 < log₂(x + 1) ≤ 3: каждую часть — в степень основания.', kinds: ['double'] },
  { name: 'Сумма логарифмов', about: 'log₂(x + 1) + log₂(x + 3) ≤ 3: квадратное неравенство и ОДЗ.', kinds: ['sum'] },
  { name: 'Всё вместе', about: 'Все виды вперемешку — шаг за шагом.', kinds: ['up', 'down', 'both', 'double', 'sum'], mix: true },
  { name: 'Как на экзамене', about: 'Сразу ответ: выбери верный промежуток.', kinds: ['up', 'down', 'both', 'double', 'sum'], mix: true, exam: true },
];

export const LEVEL_COUNT = LEVELS.length;

export function ladder() {
  return STEP_KEYS.map(key => {
    const cells = LEVELS.map(L => ((L.exam ? key === 'answer' : true) ? 'self' : 'none'));
    return { key, from: cells.indexOf('self') + 1, cells };
  });
}

// ─── Задание ─────────────────────────────────────────────────────────────────
function finalize(t, kind, exam, R) {
  const odz = exam ? null : odzStage(t.conds, R);
  const sign = exam ? null : signStage(t.B, R);
  const reduce = exam ? null : reduceStage(t, t.reduce.ok, t.reduce.wrongs, R);
  const ans = answerStage(t, t.answerWrongs, R, exam ? 3 : 2);
  const stages = exam ? [ans] : [odz, sign, reduce, ans];
  if (stages.some(s => !s)) return null;
  return {
    kind, tex: t.tex, key: t.tex, question: 'Решите неравенство.', conds: t.conds, base: t.B,
    answer: t.answer, answerTex: setTex(t.answer),
    stages, steps: stages.map(s => s.key),
    finishText: `**Ответ:** $${setTex(t.answer)}$`,
  };
}

function buildTask(level, R, taskNo) {
  const L = LEVELS[level - 1];
  const kind = L.mix ? R.pick(L.kinds) : L.kinds[taskNo % L.kinds.length];
  const t = TEMPLATES[kind](R);
  return t ? finalize(t, kind, !!L.exam, R) : null;
}

export function generateTask(level, { taskNo = 0, avoid = [], rnd = Math.random } = {}) {
  const R = tools(rnd);
  let last = null;
  for (let attempt = 0; attempt < 400; attempt++) {
    const t = buildTask(level, R, taskNo);
    if (!t) continue;
    last = t;
    if (!avoid.includes(t.key)) return t;
  }
  if (last) return last;
  throw new Error(`Не удалось составить задание уровня ${level}`);
}
