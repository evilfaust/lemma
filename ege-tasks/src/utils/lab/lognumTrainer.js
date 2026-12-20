/**
 * Тренажёр «Логарифм числа» (ЕГЭ база №16, профиль №7; лаборатория 3.9.604):
 * уровни и задания.
 *
 * Одна идея на весь тренажёр: основание и аргумент — степени одного числа t
 * (b = t^β, N = t^ν), тогда log_b N = ν/β. Ученик ищет t, пишет основание и
 * аргумент степенями t и делит показатели; на старших уровнях подсказок-шагов
 * становится меньше, на последнем — сразу ответ.
 *
 * Запись числа t^e (8, 0,125, 1/27, √8, 2√2, 1/∛5, e², √e) — `numberForms`:
 * у каждой записи есть цепочка «почему» (0,125 = 1/8 = 1/2³ = 2⁻³) для
 * объяснения ошибки и разбора. Ответ — точная дробь (`linearExpr`).
 * Сторож — `__tests__/labLognumTrainer.test.js` (пересчёт по напечатанному).
 */
import { rat, divR, toNum, decTex } from '../linearExpr';

export const TASKS_PER_LEVEL = 5;

export const STEP_KEYS = ['common', 'bpow', 'npow', 'value'];

export const STEP_NAMES = {
  common: 'Число t', bpow: 'Основание', npow: 'Аргумент', value: 'Ответ',
};

export const LADDER_LABELS = {
  common: 'Найди число t: основание и аргумент — его степени',
  bpow: 'Запиши основание степенью t',
  npow: 'Запиши аргумент степенью t',
  value: 'Подели показатели — это и есть логарифм',
};

/** Числа t на выбор (шаг «Число t»): ни одно не степень другого. */
export const CANDIDATES = [2, 3, 5, 6, 7, 10];

// ─── Случайность ─────────────────────────────────────────────────────────────
function tools(rnd = Math.random) {
  const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
  const chance = (p) => rnd() < p;
  return { ri, pick, chance, rnd };
}

// ─── Запись чисел ────────────────────────────────────────────────────────────
const LIMIT = 100000;
const ip = (t, k) => t ** k;
const isE = (t) => t === 'e';

/** Рациональное число в TeX: 3, −2, \frac{3}{2}, -\frac{1}{2}. */
export function ratTex(r) {
  if (r.d === 1) return String(r.n);
  return `${r.n < 0 ? '-' : ''}\\frac{${Math.abs(r.n)}}{${r.d}}`;
}

export const powTex = (t, e) => `${t}^{${ratTex(e)}}`;

const rootTex = (q, inner) => (q === 2 ? `\\sqrt{${inner}}` : `\\sqrt[${q}]{${inner}}`);

/** t^k, k ≥ 1, обычной записью: 8 или e³ (null — слишком большое). */
function lit(t, k) {
  if (isE(t)) return k === 1 ? 'e' : `e^{${k}}`;
  const v = ip(t, k);
  return v <= LIMIT ? String(v) : null;
}

/** Цепочка равенств без повторов подряд. */
const chain = (...parts) => parts.filter(Boolean).filter((p, i, a) => i === 0 || p !== a[i - 1]).join(' = ');

/**
 * Записи числа t^e. kinds — какие можно: int (целая степень: 8, e³),
 * frac (1/8), dec (0,125), root (√8, ∛9), mixed (2√2 — число на корень),
 * recipRoot (1/√5). Возвращает [{ kind, tex, why }], why — «0,125 = … = 2^{-3}».
 */
export function numberForms(t, e, kinds) {
  const out = [];
  const P = powTex(t, e);
  const add = (kind, tex, why) => { if (tex && kinds.includes(kind)) out.push({ kind, tex, why }); };
  if (e.d === 1) {
    const k = e.n;
    if (k === 0) add('int', '1', chain('1', P));
    else if (k > 0) add('int', lit(t, k), chain(lit(t, k), P));
    else {
      const m = -k, l = lit(t, m);
      if (l) add('frac', `\\frac{1}{${l}}`, chain(`\\frac{1}{${l}}`, m > 1 && !isE(t) ? `\\frac{1}{${t}^{${m}}}` : null, P));
      if (!isE(t) && l) {
        const d = decTex(rat(1, ip(t, m)));
        if (d && d.length <= 9) add('dec', d, chain(d, `\\frac{1}{${l}}`, m > 1 ? `\\frac{1}{${t}^{${m}}}` : null, P));
      }
    }
    return out;
  }
  const q = e.d, p = e.n;
  if (q > 4) return out;
  const inner = (k) => (isE(t) ? (k === 1 ? 'e' : `e^{${k}}`) : ip(t, k) <= 10000 ? String(ip(t, k)) : null);
  const rawRoot = (k) => (k > 1 && !isE(t) ? rootTex(q, `${t}^{${k}}`) : null);
  if (p > 0) {
    const ins = inner(p);
    if (ins) add('root', rootTex(q, ins), chain(rootTex(q, ins), rawRoot(p), P));
    const w = Math.floor(p / q), r = p - w * q;
    if (w >= 1 && r > 0 && lit(t, w) && (isE(t) || ip(t, w) <= 1000)) {
      const tex = `${lit(t, w)}${rootTex(q, inner(r))}`;
      add('mixed', tex, chain(tex, `${t}^{${w}}\\cdot ${powTex(t, rat(r, q))}`, P));
    }
  } else {
    const m = -p, ins = inner(m);
    if (ins) {
      const tex = `\\frac{1}{${rootTex(q, ins)}}`;
      add('recipRoot', tex, chain(tex, `\\frac{1}{${powTex(t, rat(m, q))}}`, P));
    }
  }
  return out;
}

/** Вид записи для подсказки: меньше 1 — минус в показателе, корень — дробь. */
export const isBelowOne = (kind) => kind === 'frac' || kind === 'dec' || kind === 'recipRoot';
export const isRootKind = (kind) => kind === 'root' || kind === 'mixed' || kind === 'recipRoot';

const ONE = rat(1);
const isUnit = (r) => r.n === 1 && r.d === 1;

/** Знак логарифма: lg для 10, ln для e, иначе log с основанием. */
function opTex(t, beta, bTex) {
  if (isUnit(beta) && t === 10) return '\\lg';
  if (isUnit(beta) && isE(t)) return '\\ln';
  return `\\log_{${bTex}}`;
}

// ─── Уровни ──────────────────────────────────────────────────────────────────
const MAX_POS = { 2: 7, 3: 5, 5: 4, 6: 3, 7: 3, 10: 4, e: 4 };
const MAX_NEG = { 2: 6, 3: 4, 5: 3, 10: 4, e: 3 };
const ALL_KINDS = ['int', 'frac', 'dec', 'root', 'mixed', 'recipRoot'];

const ints = (lo, hi, skip0 = true) => {
  const out = [];
  for (let k = lo; k <= hi; k++) if (!skip0 || k) out.push(rat(k));
  return out;
};

/** Задание уровня: { t, beta, nu, bKinds, nKinds } (числа подобраны, записи — потом). */
const SPECS = {
  int: (R, taskNo) => {
    const t = R.pick([2, 3, 5, 6, 7, 10, 10, 2, 3, 'e']);
    const top = Math.min(MAX_POS[t], taskNo < 2 ? 3 : 7);
    const nu = R.chance(0.08) ? rat(R.pick([0, 1])) : rat(R.ri(2, Math.max(2, top)));
    return { t, beta: ONE, nu, nKinds: ['int'] };
  },
  neg: (R) => {
    const t = R.pick([2, 3, 5, 10, 2, 5, 10, 'e']);
    return { t, beta: ONE, nu: rat(-R.ri(1, MAX_NEG[t])), nKinds: ['frac', 'dec'] };
  },
  root: (R) => {
    const t = R.pick([2, 3, 5, 7, 2, 3, 'e']);
    const q = R.pick([2, 2, 3]);
    const p = R.pick([1, 2, 3, 4, 5, -1, -1, -2, -3].filter(x => x % q));
    return { t, beta: ONE, nu: rat(p, q), nKinds: ['root', 'mixed', 'recipRoot'] };
  },
  powBase: (R) => {
    const t = R.pick([2, 2, 3, 3, 5]);
    const beta = rat(R.ri(2, { 2: 6, 3: 4, 5: 3 }[t]));
    let nu = R.pick(ints(-3, 6));
    if (R.chance(0.7) && nu.n % beta.n === 0) nu = rat(nu.n + 1);
    return { t, beta, nu, bKinds: ['int'], nKinds: ['int', 'frac', 'dec'] };
  },
  fracBase: (R) => {
    const t = R.pick([2, 3, 5, 10, 2]);
    const beta = rat(-R.ri(1, { 2: 3, 3: 2, 5: 2, 10: 2 }[t]));
    return { t, beta, nu: R.pick(ints(-4, 6)), bKinds: ['frac', 'dec'], nKinds: ['int', 'frac', 'dec'] };
  },
  rootBase: (R) => {
    const t = R.pick([2, 3, 5, 7, 2, 3]);
    const beta = R.pick([rat(1, 2), rat(1, 2), rat(1, 3), rat(3, 2), rat(-1, 2)]);
    const nu = R.chance(0.7) ? R.pick(ints(-3, 6)) : R.pick([rat(1, 2), rat(3, 2), rat(5, 2), rat(-1, 2)]);
    return { t, beta, nu, bKinds: ['root', 'mixed', 'recipRoot'], nKinds: ['int', 'frac', 'root', 'mixed'] };
  },
  mix: (R) => {
    const t = R.pick([2, 3, 5, 2, 3]);
    const beta = R.pick([rat(2), rat(3), rat(-1), rat(-2), rat(1, 2), rat(3, 2), rat(-1, 2), rat(2, 3)]);
    const nu = R.pick([...ints(-3, 5), rat(1, 2), rat(3, 2), rat(-1, 2), rat(1, 3), rat(2, 3)]);
    return { t, beta, nu, bKinds: ALL_KINDS, nKinds: ALL_KINDS };
  },
};
SPECS.exam = (R, taskNo) => SPECS[R.pick(['neg', 'root', 'powBase', 'fracBase', 'rootBase', 'mix', 'mix'])](R, taskNo);

/**
 * steps — что делает ученик (остальное не нужно: основание уже t, или
 * «как на экзамене» — в уме).
 */
export const LEVELS = [
  { name: 'Целые степени', about: 'Логарифм — показатель степени: log₂ 8 = 3, потому что 2³ = 8. Запиши аргумент степенью основания.', spec: 'int', steps: ['npow'] },
  { name: 'Дроби и десятичные', about: 'Число меньше 1 — показатель отрицательный: 0,125 = 1/8 = 2⁻³.', spec: 'neg', steps: ['npow'] },
  { name: 'Корни', about: 'Корень — дробный показатель: √8 = 2^(3/2), 1/∛5 = 5^(−1/3), 2√2 = 2^(3/2).', spec: 'root', steps: ['npow'] },
  { name: 'Основание — степень', about: 'log₄ 8: и 4, и 8 — степени двойки. Найди общее число t, запиши оба степенями и подели показатели.', spec: 'powBase', steps: STEP_KEYS },
  { name: 'Основание — дробь', about: 'log₀,₂₅ 2 и log₁/₃ 27: основание меньше 1 — его показатель отрицательный.', spec: 'fracBase', steps: STEP_KEYS },
  { name: 'Корень в основании', about: 'log_√3 9, log_{2√2} 4: корень в основании — дробный показатель внизу.', spec: 'rootBase', steps: STEP_KEYS },
  { name: 'Всё вместе', about: 'Дроби, десятичные и корни и в основании, и в аргументе.', spec: 'mix', steps: STEP_KEYS },
  { name: 'Как на экзамене', about: 'Сразу ответ: степени одного числа — в уме.', spec: 'exam', steps: ['value'] },
];

export const LEVEL_COUNT = LEVELS.length;

export const stepsFor = (level) => LEVELS[level - 1].steps.slice();

/** Лесенка: делаешь сам / ответ показан сам (уровни 1–3) / не нужно. */
export function ladder() {
  return STEP_KEYS.map(key => {
    const cells = LEVELS.map(L => (L.steps.includes(key) ? 'self' : key === 'value' ? 'auto' : 'none'));
    return { key, from: cells.indexOf('self') + 1, cells };
  });
}

// ─── Задание ─────────────────────────────────────────────────────────────────
function buildTask(level, R, taskNo) {
  const spec = SPECS[LEVELS[level - 1].spec](R, taskNo);
  const { t, beta, nu } = spec;
  if (!beta.n) return null;
  const value = divR(nu, beta);
  if (Math.abs(toNum(value)) > 12 || value.d > 6) return null;
  const bForms = isUnit(beta) ? numberForms(t, ONE, ['int']) : numberForms(t, beta, spec.bKinds);
  const nForms = numberForms(t, nu, spec.nKinds);
  if (!bForms.length || !nForms.length) return null;
  const bf = R.pick(bForms), nf = R.pick(nForms);
  if (bf.tex === nf.tex && R.chance(0.8)) return null; // log_a a — редко
  if (nf.kind === 'int' && !isE(t) && ip(t, nu.n) > 1000) return null; // 100000 — не для устного
  const op = opTex(t, beta, bf.tex);
  const arg = nf.kind === 'mixed' ? `\\left(${nf.tex}\\right)` : nf.tex;
  const tex = `${op} ${arg}`;
  const via = `${isUnit(beta) ? op : `\\log_{${powTex(t, beta)}}`} ${powTex(t, nu)}`;
  const valueTex = ratTex(value);
  return {
    t, tTex: String(t), beta, nu, value, valueTex,
    bForm: bf, nForm: nf, unitBase: isUnit(beta),
    tex, key: tex,
    solutionTex: `${tex} = ${via} = ${valueTex}`,
  };
}

/** Задание уровня; avoid — ключи недавних. */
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
