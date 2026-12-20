/**
 * Тренажёр «Логарифмические уравнения: №13 а» (профильный ЕГЭ, вторая часть;
 * лаборатория 3.9.608): уровни и задания.
 *
 * Уравнения строятся от корней замены t = log_a x. Шаги (`stageGame.js`):
 * odz · subst (уравнение относительно t — выбором, неверные: log² как 2·log,
 * основание a² как множитель 2, log_x a как log_a x…) · troots (корни t) ·
 * back (вернуться к x: x = a^t) · roots + check (квадратное под логарифмом с
 * отбором) · answer (все корни сразу). Сторож —
 * `__tests__/labLogeq13Trainer.test.js` (подстановка в напечатанное).
 */
import { rat, toNum } from '../linearExpr';
import { choiceStage, tools } from './stageGame';
import { numberForms, ratTex } from './lognumTrainer';
import { numTex, linTex, linCond, verdictOf, odzStage } from './logeqTrainer';

export const TASKS_PER_LEVEL = 5;
export const STEP_KEYS = ['odz', 'subst', 'troots', 'back', 'roots', 'check', 'answer'];
export const STEP_NAMES = { odz: 'ОДЗ', subst: 'Замена', troots: 'Корни t', back: 'Корни x', roots: 'Корни', check: 'Отбор', answer: 'Ответ' };
export const LADDER_LABELS = {
  odz: 'Найди ОДЗ',
  subst: 'Замена t = log x: уравнение относительно t',
  troots: 'Реши уравнение относительно t',
  back: 'Вернись к x: x = aᵗ',
  roots: 'Реши уравнение без логарифма',
  check: 'Отбери корни по ОДЗ',
  answer: 'Сразу все корни',
};

// ─── Запись ──────────────────────────────────────────────────────────────────
const LOG = (a) => (a === 10 ? '\\lg' : `\\log_{${a}}`);
const LOG2 = (a) => (a === 10 ? '\\lg^{2}' : `\\log_{${a}}^{2}`);
const coefTex = (r, first, unit) => {
  const neg = r.n < 0, abs = { n: Math.abs(r.n), d: r.d };
  const mag = abs.d === 1 ? (unit && abs.n === 1 ? '' : String(abs.n)) : `\\frac{${abs.n}}{${abs.d}}`;
  return `${first ? (neg ? '-' : '') : (neg ? ' - ' : ' + ')}${mag}`;
};
/** c₂·V² + c₁·V + c₀ (V² и V — записи «квадрат» и «первая степень»). */
function polyTex(cs, sq, v) {
  let s = '';
  [[cs[0], sq], [cs[1], v], [cs[2], '']].forEach(([c, x]) => {
    if (!c || c.n === 0) return;
    s += `${coefTex(c, !s, !!x)}${x}`;
  });
  return s || '0';
}
/** Корень x = a^t записью: 9 · \frac{1}{9} · \sqrt{3} · 2\sqrt{2}. */
function powX(a, t) {
  const f = numberForms(a, t, ['int', 'frac', 'dec', 'root', 'recipRoot', 'mixed']);
  const order = ['int', 'frac', 'mixed', 'root', 'recipRoot', 'dec'];
  f.sort((u, w) => order.indexOf(u.kind) - order.indexOf(w.kind));
  return f.length ? f[0].tex : null;
}
const or = (xs) => xs.join('\\ \\text{или}\\ ');

// ─── Шаги ────────────────────────────────────────────────────────────────────
const tStage = (label, ts, missHint) => ({
  key: 'troots', kind: 'roots', label, varTex: 't',
  roots: ts.map(t => ({ v: toNum(t), tex: ratTex(t) })),
  fact: or(ts.map(t => `t = ${ratTex(t)}`)), factLabel: 'Корни t', missHint,
});
function backStage(a, ts) {
  const xs = ts.map(t => ({ v: a ** toNum(t), tex: powX(a, t) }));
  if (xs.some(x => !x.tex)) return null;
  return {
    key: 'back', kind: 'roots', label: or(ts.map(t => `${LOG(a)} x = ${ratTex(t)}`)), varTex: 'x',
    roots: xs, fact: or(xs.map(x => `x = ${x.tex}`)), factLabel: 'Корни x',
    missHint: `Каждому значению $t$ — свой корень: $x = ${a}^{t}$.`,
  };
}
const substStage = (ok, wrongs, R) => choiceStage('subst', ok, wrongs, R, {
  fact: ok.tex, factLabel: 'Замена', ariaLabel: 'Уравнение относительно t', empty: 'Выбери уравнение относительно t.',
});

// ─── Шаблоны ─────────────────────────────────────────────────────────────────
// { tex, conds, ts (корни t), xs (корни x: {v, tex}), stages }

/** k·log²x + b·log x + c = 0 с корнями t₁, t₂. */
function tSubst(R, { frac }) {
  const a = R.pick([2, 3, 5, 10, 2, 3]);
  const lim = { 2: 6, 3: 4, 5: 3, 10: 3 }[a];
  let t1, t2, k;
  if (frac) {
    k = 2; t1 = rat(R.pick([1, -1, 3]), 2); t2 = rat(R.pick([-2, -1, 1, 2, 3].filter(v => Math.abs(v) <= lim)));
    if (a === 10 && t1.n === 3) return null;
  } else {
    k = 1; const u = R.ri(-2, lim), w = R.ri(-2, lim);
    if (u === w || (u === 0 && w === 0)) return null;
    t1 = rat(Math.min(u, w)); t2 = rat(Math.max(u, w));
  }
  const s = toNum(t1) + toNum(t2), p = toNum(t1) * toNum(t2);
  const c = [rat(k), rat(Math.round(-k * s)), rat(Math.round(k * p))];
  if (Math.abs(-k * s - c[1].n) > 1e-9 || Math.abs(k * p - c[2].n) > 1e-9) return null;
  const tex = `${polyTex(c, `${LOG2(a)} x`, `${LOG(a)} x`)} = 0`;
  const okTex = `${polyTex(c, 't^{2}', 't')} = 0`;
  const lin = rat(2 * k + c[1].n);
  const wrongs = [
    lin.n !== 0 && { tex: `${polyTex([rat(0), lin, c[2]], 't^{2}', 't')} = 0`, why: `$${LOG2(a)} x$ — **квадрат** логарифма: $(${LOG(a)} x)^{2} = t^{2}$, а не $2t$.` },
    c[2].n !== 0 && { tex: `${polyTex([c[0], c[1], rat(-c[2].n)], 't^{2}', 't')} = 0`, why: 'При замене меняется только запись логарифма — знаки и числа остаются прежними.' },
    c[1].n !== 0 && { tex: `${polyTex([c[0], rat(-c[1].n), c[2]], 't^{2}', 't')} = 0`, why: 'При замене меняется только запись логарифма — знаки коэффициентов остаются прежними.' },
  ];
  const ts = [t1, t2].sort((u, w) => toNum(u) - toNum(w));
  const sub = substStage({ tex: okTex }, wrongs.filter(Boolean), R);
  const back = backStage(a, ts);
  if (!sub || !back) return null;
  return {
    tex, conds: [linCond(1, 0)], xs: back.roots,
    stages: [sub, tStage(okTex, ts, 'Уравнение квадратное — корней два.'), back],
  };
}

/** Разные основания: log_{a^β} x + log_a x = m (один корень) или log_a x · log_{a^β} x = m (два). */
function tTwoBases(R) {
  const a = R.pick([2, 3, 5]);
  const beta = a === 2 ? R.pick([2, 3]) : 2;
  const A = a ** beta;
  const inv = `\\frac{1}{${beta}}`;
  if (R.chance(0.5)) {
    const u = R.pick([beta, 2 * beta, -beta].filter(v => Math.abs(v) <= ({ 2: 6, 3: 4, 5: 3 }[a])));
    const m = u * (beta + 1) / beta;
    const okTex = `${inv}t + t = ${m}`;
    const sub = substStage({ tex: okTex }, [
      { tex: `${beta}t + t = ${m}`, why: `Степень основания выносится **обратным** числом: $\\log_{${A}} x = ${inv}\\log_{${a}} x$.` },
      { tex: `t + t = ${m}`, why: `Основания разные: $\\log_{${A}} x \\ne \\log_{${a}} x$ — сначала приведи к одному: $\\log_{${A}} x = ${inv}\\log_{${a}} x$.` },
    ], R);
    const back = backStage(a, [rat(u)]);
    if (!sub || !back) return null;
    return {
      tex: `\\log_{${A}} x + \\log_{${a}} x = ${m}`, conds: [linCond(1, 0)], xs: back.roots,
      stages: [sub, tStage(okTex, [rat(u)]), back],
    };
  }
  const u = R.pick([1, 2, 3].filter(v => v <= ({ 2: 4, 3: 3, 5: 2 }[a])));
  const m = rat(u * u, beta);
  const okTex = `${inv}t^{2} = ${ratTex(m)}`;
  const sub = substStage({ tex: okTex }, [
    { tex: `${beta}t^{2} = ${ratTex(m)}`, why: `Степень основания выносится **обратным** числом: $\\log_{${A}} x = ${inv}\\log_{${a}} x$.` },
    { tex: `t^{2} = ${ratTex(m)}`, why: `Основания разные: сначала приведи к одному — $\\log_{${A}} x = ${inv}\\log_{${a}} x$.` },
  ], R);
  const ts = [rat(-u), rat(u)];
  const back = backStage(a, ts);
  if (!sub || !back) return null;
  return {
    tex: `\\log_{${a}} x \\cdot \\log_{${A}} x = ${ratTex(m)}`, conds: [linCond(1, 0)], xs: back.roots,
    stages: [sub, tStage(okTex, ts, `Квадрат: $t^{2} = ${ratTex(m)}$ — у числа два корня, $\\pm$.`), back],
  };
}

/** log_a x + k·log_x a = s: t + k/t = s, корни t₁ и t₂ (t₁t₂ = k, t₁ + t₂ = s). */
const T_VALUES = [rat(-2), rat(-1), rat(-1, 2), rat(1, 2), rat(1), rat(2), rat(3)];
function tInverse(R) {
  const a = R.pick([2, 3, 5]);
  const [t1, t2] = R.shuffle(T_VALUES).slice(0, 2);
  const k = rat(t1.n * t2.n, t1.d * t2.d), s = rat(t1.n * t2.d + t2.n * t1.d, t1.d * t2.d);
  if (k.d !== 1 || Math.abs(k.n) > 6) return null;
  if (k.n === -1 && s.n === 0) return null; // «t − t = 0» — тождество, а не ошибка
  if ([t1, t2].some(t => a ** Math.abs(toNum(t)) > 125)) return null;
  const kAbs = Math.abs(k.n), sign = k.n < 0 ? '-' : '+';
  const kTerm = `${kAbs === 1 ? '' : kAbs}\\log_{x} ${a}`;
  const tex = R.chance(0.5)
    ? `\\log_{${a}} x ${sign} ${kTerm} = ${ratTex(s)}`
    : `${k.n < 0 ? '-' : ''}${kTerm} + \\log_{${a}} x = ${ratTex(s)}`;
  const kt = `${sign} \\frac{${kAbs}}{t}`;
  const okTex = `t ${kt} = ${ratTex(s)}`;
  const sub = substStage({ tex: okTex }, [
    { tex: `t ${sign} ${kAbs === 1 ? '' : kAbs}t = ${ratTex(s)}`, why: `Логарифмы «перевёрнуты»: $\\log_{x} ${a} = \\dfrac{1}{\\log_{${a}} x} = \\dfrac{1}{t}$, а не $t$.` },
    kAbs === 1
      ? { tex: `t ${sign} \\frac{${a}}{t} = ${ratTex(s)}`, why: `$\\log_{x} ${a} = \\dfrac{1}{\\log_{${a}} x}$ — в числителе 1, а не ${a}.` }
      : { tex: `t ${sign} \\frac{1}{${kAbs}t} = ${ratTex(s)}`, why: `Множитель $${kAbs}$ стоит перед логарифмом: $${kAbs}\\log_{x} ${a} = \\dfrac{${kAbs}}{t}$.` },
  ], R);
  const ts = [t1, t2].sort((u, w) => toNum(u) - toNum(w));
  const back = backStage(a, ts);
  if (!sub || !back) return null;
  return {
    tex, conds: [linCond(1, 0, true)], xs: back.roots,
    stages: [sub, tStage(okTex, ts, 'Умножь на $t$: получится квадратное уравнение — корней два.'), back],
  };
}

/** log_a(x² + px + q) = log_a(rx + s): квадратное и отбор (один корень посторонний). */
function tQuadArgs(R) {
  const a = R.pick([2, 3, 5, 7, 10]);
  const r1 = R.ri(-3, 8), r2 = R.ri(-6, 8);
  if (r1 === r2) return null;
  const r = R.pick([1, 2, 3, -1]);
  // r·r₁ + s > 0, r·r₂ + s < 0
  const lo = -r * r1, hi = -r * r2;           // s > lo, s < hi
  if (hi - lo < 2) return null;
  const s = R.ri(lo + 1, hi - 1);
  const p = r - r1 - r2, q = s + r1 * r2;
  const qt = `x^{2}${p ? ` ${p < 0 ? '-' : '+'} ${Math.abs(p) === 1 ? '' : Math.abs(p)}x` : ''}${q ? ` ${q < 0 ? '-' : '+'} ${Math.abs(q)}` : ''}`;
  const lt = linTex(r, s);
  const conds = [{ kind: 'quad', p, q, base: false, tex: qt }, linCond(r, s)];
  const eq = `${qt} = ${lt}`;
  const cands = [rat(Math.min(r1, r2)), rat(Math.max(r1, r2))];
  const items = cands.map(c => {
    const x = toNum(c), v = verdictOf(conds, x);
    return {
      tex: `x = ${numTex(c)}`, ok: v.ok,
      whyOk: `При $x = ${numTex(c)}$ оба аргумента равны $${r * x + s}$ — положительны. Корень подходит.`,
      whyBad: v.ok ? '' : `При $x = ${numTex(c)}$: $${lt} = ${r * x + s}$ — аргумент не положителен. Корень посторонний.`,
    };
  });
  const good = cands.filter(c => verdictOf(conds, toNum(c)).ok);
  return {
    tex: `${LOG(a)} \\left(${qt}\\right) = ${LOG(a)} \\left(${lt}\\right)`, conds,
    xs: good.map(c => ({ v: toNum(c), tex: numTex(c) })),
    stages: [
      { key: 'roots', kind: 'roots', label: eq, varTex: 'x', roots: cands.map(c => ({ v: toNum(c), tex: numTex(c) })), fact: or(cands.map(c => `x = ${numTex(c)}`)), factLabel: 'Корни', missHint: 'Уравнение квадратное — корней два.' },
      { key: 'check', kind: 'verdict', items, fact: or(good.map(c => `x = ${numTex(c)}`)), factLabel: 'Ответ' },
    ],
  };
}

const TEMPLATES = {
  quadArgs: tQuadArgs, subst: (R) => tSubst(R, { frac: false }), substFrac: (R) => tSubst(R, { frac: true }),
  twoBases: tTwoBases, inverse: tInverse,
};
export const TEMPLATE_STEPS = {
  quadArgs: ['roots', 'check'], subst: ['odz', 'subst', 'troots', 'back'], substFrac: ['odz', 'subst', 'troots', 'back'],
  twoBases: ['odz', 'subst', 'troots', 'back'], inverse: ['odz', 'subst', 'troots', 'back'],
};

// ─── Уровни ──────────────────────────────────────────────────────────────────
export const LEVELS = [
  { name: 'Квадратное под логарифмом', about: 'log₂(x² − x) = log₂(2x + 4): корни квадратного и отбор — один посторонний.', kinds: ['quadArgs'] },
  { name: 'Замена t = log x', about: 'log₂²x − 5 log₂x + 6 = 0: квадратное относительно t, потом x = 2ᵗ.', kinds: ['subst'] },
  { name: 'Дробные t: корни и дроби', about: '2 log₃²x − 3 log₃x + 1 = 0: t = 1/2 даёт x = √3.', kinds: ['substFrac'] },
  { name: 'Разные основания', about: 'log₄x + log₂x = 6 и log₂x · log₄x = 2: сначала одно основание.', kinds: ['twoBases'] },
  { name: 'log_x a и log_a x', about: 'log₂x + 2 logₓ2 = 3: «перевёрнутый» логарифм — это 1/t.', kinds: ['inverse'] },
  { name: 'Всё вместе', about: 'Все виды вперемешку — шаг за шагом.', kinds: ['quadArgs', 'subst', 'substFrac', 'twoBases', 'inverse'], mix: true },
  { name: 'Как на экзамене', about: 'Пункт а): запиши все корни сразу.', kinds: ['quadArgs', 'subst', 'substFrac', 'twoBases', 'inverse'], mix: true, exam: true },
];

export const LEVEL_COUNT = LEVELS.length;

export function ladder() {
  return STEP_KEYS.map(key => {
    const cells = LEVELS.map(L => ((L.exam ? ['answer'] : L.kinds.flatMap(k => TEMPLATE_STEPS[k])).includes(key) ? 'self' : 'none'));
    return { key, from: cells.indexOf('self') + 1, cells };
  });
}

// ─── Задание ─────────────────────────────────────────────────────────────────
function finalize(t, kind, exam, R) {
  const answerTex = or(t.xs.map(x => `x = ${x.tex}`));
  let stages;
  if (exam) {
    stages = [{ key: 'answer', kind: 'roots', label: '\\text{Корни уравнения:}', varTex: 'x', roots: t.xs, fact: answerTex, factLabel: 'Ответ', missHint: 'Найдены не все корни: проверь каждое значение $t$ (или каждый корень квадратного).' }];
  } else {
    const odz = TEMPLATE_STEPS[kind].includes('odz') ? odzStage(t.conds, R) : null;
    if (TEMPLATE_STEPS[kind].includes('odz') && !odz) return null;
    stages = [...(odz ? [odz] : []), ...t.stages];
  }
  return {
    kind, tex: t.tex, key: t.tex, question: 'Решите уравнение.', conds: t.conds, xs: t.xs, answerTex,
    stages, steps: stages.map(s => s.key),
    finishText: `**Ответ:** $${answerTex}$`,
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
