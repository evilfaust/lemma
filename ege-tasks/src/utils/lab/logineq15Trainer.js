/**
 * Тренажёр «Логарифмические неравенства: №15» (профильный ЕГЭ, вторая часть;
 * лаборатория 3.9.609): уровни и задания.
 *
 * Три вида: квадрат под логарифмом (ОДЗ — два луча), замена t = log x
 * (решение по t, потом x = aᵗ) и переменное основание — метод
 * рационализации: log_h f ⋚ log_h g ⇔ (h − 1)(f − g) ⋚ 0 на ОДЗ. Все шаги —
 * выбором (`stageGame.js`), неверные варианты — частые ошибки.
 * Множества — `intervalSet.js`. Сторож — `__tests__/labLogineq15Trainer.test.js`
 * (ответ сверяется с напечатанным неравенством перебором точек).
 */
import { rat, toNum } from '../linearExpr';
import { choiceStage, tools } from './stageGame';
import { linTex, linCond, odzStage } from './logeqTrainer';
import { FLIP, quadSolve, meet, setTex, toggleEnds } from './intervalSet';

export const TASKS_PER_LEVEL = 5;
export const STEP_KEYS = ['odz', 'reduce', 'subst', 'tsol', 'method', 'answer'];
export const STEP_NAMES = { odz: 'ОДЗ', reduce: 'Без логарифма', subst: 'Замена', tsol: 'Решение по t', method: 'Рационализация', answer: 'Ответ' };
export const LADDER_LABELS = {
  odz: 'Найди ОДЗ',
  reduce: 'Убери логарифм',
  subst: 'Замена t = log x: неравенство относительно t',
  tsol: 'Реши неравенство относительно t',
  method: 'Метод рационализации: (h − 1)(f − g)',
  answer: 'Ответ — с учётом ОДЗ',
};

const OPS = ['>', '<', '\\ge', '\\le'];
const UP = ['>', '\\ge'], DOWN = ['<', '\\le'];
const opT = (op) => ` ${op} `;
const LOG = (a) => (a === 10 ? '\\lg' : `\\log_{${a}}`);
const LOG2 = (a) => (a === 10 ? '\\lg^{2}' : `\\log_{${a}}^{2}`);
const ray = (lo, loIn, hi, hiIn) => ({ lo, loIn, hi, hiIn });
const quadTex = (p, q) => `x^{2}${p ? ` ${p < 0 ? '-' : '+'} ${Math.abs(p) === 1 ? '' : Math.abs(p)}x` : ''}${q ? ` ${q < 0 ? '-' : '+'} ${Math.abs(q)}` : ''}`;

function setStage(key, okSet, wrongs, R, extra, max = 2) {
  return choiceStage(key, { tex: setTex(okSet) }, wrongs.filter(Boolean).map(w => ({ tex: setTex(w.set), why: w.why })), R, extra, max);
}
const answerStage = (t, wrongs, R, max) => setStage('answer', t.answer, wrongs, R, {
  fact: setTex(t.answer), factLabel: 'Ответ', ariaLabel: 'Варианты ответа', empty: 'Выбери ответ.',
}, max);

const W = {
  noOdz: 'Не забудь ОДЗ: решение нужно **пересечь** с ней.',
  ends: 'Проверь концы: граница ОДЗ не входит, граница из неравенства входит только при нестрогом знаке.',
};

// ─── Квадрат под логарифмом ──────────────────────────────────────────────────
/** log_a(x² + px + q) op n: ОДЗ — вне корней u₁, u₂; решение — по корням v₁, v₂ уравнения f = aⁿ. */
function tQuad(R) {
  const [a, n] = R.pick([[2, 1], [2, 2], [2, 3], [3, 1], [3, 2], [5, 1], [2, 4], [10, 1]]);
  const N = a ** n;
  const opts = [];
  for (let d = 1; d <= 12; d++) for (let e = d + 2; e <= 20; e += 2) if (e * e - d * d === 4 * N) opts.push([d, e]);
  if (!opts.length) return null;
  const [d, e] = R.pick(opts);
  const S = R.ri(-6, 6) * 2 + (d % 2);           // u₁, u₂ — целые: S и d одной чётности
  const u1 = (S - d) / 2, u2 = (S + d) / 2, v1 = (S - e) / 2, v2 = (S + e) / 2;
  const p = -S, q = u1 * u2;
  const f = quadTex(p, q);
  const op = R.pick(OPS);
  const odz = [ray(null, false, rat(u1), false), ray(rat(u2), false, null, false)];
  const qset = quadSolve(rat(v1), rat(v2), op);
  const answer = meet(qset, odz);
  const tex = `${LOG(a)} \\left(${f}\\right)${opT(op)}${n}`;
  const t = { tex, answer };
  const stages = {
    odz: setStage('odz', odz, [
      { set: [ray(rat(u1), false, rat(u2), false)], why: 'Аргумент положителен **вне** корней: парабола с ветвями вверх отрицательна между ними.' },
      { set: toggleEnds(odz), why: 'Аргумент логарифма **строго** больше нуля: корни в ОДЗ не входят.' },
      { set: [ray(rat(u2), false, null, false)], why: 'Условие $f > 0$ даёт два луча — один потерян.' },
    ], R, { lead: `${f} > 0`, fact: setTex(odz), factLabel: 'ОДЗ', ariaLabel: 'Варианты ОДЗ', empty: 'Выбери ОДЗ.' }),
    reduce: choiceStage('reduce', { tex: `${f}${opT(op)}${N}` }, [
      { tex: `${f}${opT(op)}${n}`, why: `Логарифм нельзя «снять»: $${n} = ${LOG(a)} ${a}^{${n}}$ — справа $${N}$.` },
      { tex: `${f}${opT(FLIP[op])}${N}`, why: `Основание $${a} > 1$ — знак **сохраняется**.` },
      a * n !== N && { tex: `${f}${opT(op)}${a * n}`, why: `$${a}^{${n}} = ${N}$, а не $${a}\\cdot ${n}$.` },
    ].filter(Boolean), R, { lead: `${tex}\\ \\Rightarrow`, fact: `${f}${opT(op)}${N}`, factLabel: 'Без логарифма', ariaLabel: 'Неравенство без логарифма', empty: 'Выбери неравенство без логарифма.' }),
  };
  return {
    ...t, steps: ['odz', 'reduce', 'answer'], stages,
    answerWrongs: [
      { set: qset, why: W.noOdz },
      { set: toggleEnds(answer), why: W.ends },
      { set: odz, why: 'Это ОДЗ, а не решение: ещё нужно неравенство $f ' + op + ' ' + N + '$.' },
      { set: meet(quadSolve(rat(v1), rat(v2), FLIP[op]), odz), why: `Основание $${a} > 1$ — знак сохраняется.` },
    ],
  };
}

// ─── Замена t = log x ────────────────────────────────────────────────────────
/** Промежуток t → промежуток x = aᵗ (a > 1, возрастает; −∞ по t — это 0 по x). */
const tToX = (a, set) => set.map(p => ray(
  p.lo == null ? rat(0) : (p.lo.n >= 0 ? rat(a ** p.lo.n) : rat(1, a ** -p.lo.n)), p.lo == null ? false : p.loIn,
  p.hi == null ? null : (p.hi.n >= 0 ? rat(a ** p.hi.n) : rat(1, a ** -p.hi.n)), p.hiIn,
));

function tSubst(R, { ops }) {
  const a = R.pick([2, 3, 5, 10, 2]);
  const lim = { 2: 5, 3: 3, 5: 3, 10: 3 }[a];
  const t1 = R.ri(-2, lim - 1), t2 = R.ri(t1 + 1, lim);
  const op = R.pick(ops);
  const b = -(t1 + t2), c = t1 * t2;
  const poly = (sq, v, cc = c, bb = b) => {
    let s = sq;
    if (bb) s += ` ${bb < 0 ? '-' : '+'} ${Math.abs(bb) === 1 ? '' : Math.abs(bb)}${v}`;
    if (cc) s += ` ${cc < 0 ? '-' : '+'} ${Math.abs(cc)}`;
    return s;
  };
  const tex = `${poly(`${LOG2(a)} x`, `${LOG(a)} x`)}${opT(op)}0`;
  const tIneq = `${poly('t^{2}', 't')}${opT(op)}0`;
  const tset = quadSolve(rat(t1), rat(t2), op);
  const answer = tToX(a, tset);
  const lin = 2 + b;
  const stages = {
    odz: odzStage([linCond(1, 0)], R),
    subst: choiceStage('subst', { tex: tIneq }, [
      lin && { tex: `${lin === 1 ? '' : lin === -1 ? '-' : lin}t${c ? ` ${c < 0 ? '-' : '+'} ${Math.abs(c)}` : ''}${opT(op)}0`, why: `$${LOG2(a)} x$ — **квадрат** логарифма: $t^{2}$, а не $2t$.` },
      c && { tex: `${poly('t^{2}', 't', -c)}${opT(op)}0`, why: 'При замене меняется только запись логарифма — числа и знаки прежние.' },
      { tex: `${poly('t^{2}', 't')}${opT(FLIP[op])}0`, why: 'Замена переменной знак неравенства не меняет.' },
    ].filter(Boolean), R, { fact: `t = ${LOG(a)} x:\\ ${tIneq}`, factLabel: 'Замена', ariaLabel: 'Неравенство относительно t', empty: 'Выбери неравенство относительно t.' }),
    tsol: setStage('tsol', tset, [
      { set: quadSolve(rat(t1), rat(t2), FLIP[op]), why: 'Ветви параболы вверх: **между** корнями она отрицательна, снаружи — положительна.' },
      { set: toggleEnds(tset), why: 'Корни входят в решение только при нестрогом знаке.' },
    ], R, { lead: tIneq, fact: `t \\in ${setTex(tset)}`, factLabel: 'По t', ariaLabel: 'Решение относительно t', empty: 'Выбери решение относительно t.' }),
  };
  const noOdz = answer.map(p => (p.lo && toNum(p.lo) === 0 && !p.loIn ? ray(null, false, p.hi, p.hiIn) : p));
  return {
    tex, answer, steps: ['odz', 'subst', 'tsol', 'answer'], stages,
    answerWrongs: [
      { set: tset, why: `Вернись к x: $t = ${LOG(a)} x$, поэтому $x = ${a}^{t}$ — концы промежутков тоже возводятся.` },
      { set: noOdz, why: 'Не забудь ОДЗ: $x > 0$.' },
      { set: toggleEnds(answer), why: W.ends },
    ],
  };
}

// ─── Переменное основание: рационализация ───────────────────────────────────
/** log_x(kx + c) op 1 ⇔ (x − 1)(kx + c − x) op 0 на ОДЗ x > 0, x ≠ 1, kx + c > 0. */
function tVarBase(R) {
  const k = R.pick([2, 3, 4]);
  const r = R.pick([2, 3, 4, 5, -1, -2, -3, rat(1, 2)].map(v => (typeof v === 'number' ? rat(v) : v)));
  // (k − 1)x + c = (k − 1)(x − r) ⇒ c = −r(k − 1)
  const c = rat(-r.n * (k - 1), r.d);
  if (c.d !== 1 || toNum(r) === 1) return null;
  const op = R.pick(OPS);
  const f = linTex(k, c.n);
  const g = linTex(k - 1, c.n);                 // kx + c − x
  const lo = Math.max(0, -c.n / k);             // ОДЗ: x > lo, x ≠ 1
  const lov = lo === 0 ? rat(0) : rat(-c.n, k);
  const odz = lo < 1
    ? [ray(lov, false, rat(1), false), ray(rat(1), false, null, false)]
    : [ray(lov, false, null, false)];
  const r1 = toNum(r) < 1 ? r : rat(1), r2 = toNum(r) < 1 ? rat(1) : r;
  const prod = quadSolve(r1, r2, op);           // (k − 1) > 0: знак как у (x − 1)(x − r)
  const answer = meet(prod, odz);
  if (!answer.length) return null;
  const tex = `\\log_{x} \\left(${f}\\right)${opT(op)}1`;
  const method = `\\left(x - 1\\right)\\left(${g}\\right)${opT(op)}0`;
  const linSet = (() => {                        // «основание будто больше 1»: kx + c op x ⇔ (k − 1)(x − r) op 0
    const up = UP.includes(op);
    return [up ? ray(r, op === '\\ge', null, false) : ray(null, false, r, op === '\\le')];
  })();
  // «сравнили с 1»: (x − 1)(kx + c − 1) op 0, корни 1 и (1 − c)/k
  const w1 = rat(1 - c.n, k);
  const one = toNum(w1) === 1 ? [] : quadSolve(toNum(w1) < 1 ? w1 : rat(1), toNum(w1) < 1 ? rat(1) : w1, op);
  const hole = (from) => [ray(from, false, rat(1), false), ray(rat(1), false, null, false)];
  const odzWrongs = [
    lo < 1 && { set: [ray(lov, false, null, false)], why: 'Основание логарифма **не равно 1**: точку $x = 1$ нужно исключить.' },
    lo > 0 && { set: hole(rat(0)), why: `Аргумент тоже положителен: $${f} > 0$ — это сужает ОДЗ.` },
    { set: toggleEnds(odz), why: 'Основание и аргумент строго больше нуля: границы не входят.' },
  ];
  const stages = {
    odz: setStage('odz', odz, odzWrongs, R, {
      lead: `x > 0,\\ x \\ne 1,\\ ${f} > 0`, fact: setTex(odz), factLabel: 'ОДЗ', ariaLabel: 'Варианты ОДЗ', empty: 'Выбери ОДЗ.',
    }),
    method: choiceStage('method', { tex: method, sig: setTex(answer) }, [
      // неверный вариант различаем по решению НА ОДЗ: если основание там всегда > 1, «как при a > 1» — не ошибка
      { tex: `${f}${opT(op)}x`, sig: setTex(meet(linSet, odz)), why: 'Основание $x$ может быть и меньше 1 — тогда знак меняется. Метод рационализации: $\\log_h f - \\log_h g$ имеет знак $(h - 1)(f - g)$.' },
      { tex: `\\left(x - 1\\right)\\left(${linTex(k, c.n - 1)}\\right)${opT(op)}0`, sig: setTex(meet(one, odz)), why: '$1 = \\log_{x} x$: сравниваем аргумент с основанием $x$, а не с 1.' },
      { tex: `\\left(x - 1\\right)\\left(${g}\\right)${opT(FLIP[op])}0`, sig: setTex(meet(quadSolve(r1, r2, FLIP[op]), odz)), why: 'Метод рационализации знак не меняет: $\\log_h f - \\log_h g \\ \\vee\\ 0 \\Leftrightarrow (h - 1)(f - g) \\ \\vee\\ 0$.' },
    ], R, { lead: `${tex}\\ \\Leftrightarrow`, fact: method, factLabel: 'Рационализация', ariaLabel: 'Неравенство после рационализации', empty: 'Выбери неравенство после рационализации.' }),
  };
  return {
    tex, answer, steps: ['odz', 'method', 'answer'], stages,
    answerWrongs: [
      { set: prod, why: W.noOdz },
      { set: meet(linSet, odz), why: 'Основание $x$ не всегда больше 1: так решать нельзя — нужен метод рационализации.' },
      { set: toggleEnds(answer), why: W.ends },
      { set: meet(quadSolve(r1, r2, FLIP[op]), odz), why: 'Знак после рационализации тот же, что в исходном неравенстве.' },
    ],
  };
}

const TEMPLATES = { quad: tQuad, substIn: (R) => tSubst(R, { ops: DOWN }), substOut: (R) => tSubst(R, { ops: UP }), varBase: tVarBase };

// ─── Уровни ──────────────────────────────────────────────────────────────────
export const LEVELS = [
  { name: 'Квадрат под логарифмом', about: 'log₂(x² − 3x) ≤ 2: ОДЗ — два луча, ответ — её пересечение с решением.', kinds: ['quad'] },
  { name: 'Замена: между корнями', about: 'log₂²x − 3 log₂x + 2 ≤ 0: 1 ≤ t ≤ 2, значит 2 ≤ x ≤ 4.', kinds: ['substIn'] },
  { name: 'Замена: два луча', about: 'lg²x − lg x − 2 > 0: t < −1 или t > 2 — и про x > 0 не забыть.', kinds: ['substOut'] },
  { name: 'Переменное основание', about: 'logₓ(2x − 3) ≥ 1: метод рационализации (x − 1)(f − g) на ОДЗ.', kinds: ['varBase'] },
  { name: 'Всё вместе', about: 'Все виды вперемешку — шаг за шагом.', kinds: ['quad', 'substIn', 'substOut', 'varBase'], mix: true },
  { name: 'Как на экзамене', about: 'Сразу ответ: выбери верный промежуток.', kinds: ['quad', 'substIn', 'substOut', 'varBase'], mix: true, exam: true },
];

export const LEVEL_COUNT = LEVELS.length;

export const TEMPLATE_STEPS = {
  quad: ['odz', 'reduce', 'answer'], substIn: ['odz', 'subst', 'tsol', 'answer'],
  substOut: ['odz', 'subst', 'tsol', 'answer'], varBase: ['odz', 'method', 'answer'],
};

export function ladder() {
  return STEP_KEYS.map(key => {
    const cells = LEVELS.map(L => ((L.exam ? ['answer'] : L.kinds.flatMap(k => TEMPLATE_STEPS[k])).includes(key) ? 'self' : 'none'));
    return { key, from: cells.indexOf('self') + 1, cells };
  });
}

// ─── Задание ─────────────────────────────────────────────────────────────────
function finalize(t, kind, exam, R) {
  const ans = answerStage(t, t.answerWrongs, R, exam ? 3 : 2);
  const stages = exam ? [ans] : [...t.steps.filter(s => s !== 'answer').map(s => t.stages[s]), ans];
  if (stages.some(s => !s)) return null;
  return {
    kind, tex: t.tex, key: t.tex, question: 'Решите неравенство.',
    answer: t.answer, answerTex: setTex(t.answer),
    stages, steps: stages.map(s => s.key),
    finishText: `**Ответ:** $${setTex(t.answer)}$`,
  };
}

function buildTask(level, R, taskNo) {
  const L = LEVELS[level - 1];
  const kind = L.mix ? R.pick(L.kinds) : L.kinds[taskNo % L.kinds.length];
  const t = TEMPLATES[kind](R);
  return t && t.answer.length ? finalize(t, kind, !!L.exam, R) : null;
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

