/**
 * Тренажёр «Метод интервалов» (лаборатория, v3.9.573): уровни и задания.
 *
 * Десять уровней по пять заданий. Лесенка шагов: на первых уровнях часть
 * шагов делается сама, каждый следующий уровень добавляет ученику по шагу
 * (корни на прямую → точки → крыши и ответ → знак «!» у чётных → корни вычисляет сам).
 * Внутри уровня задания усложняются: генератор получает d ∈ [0; 1].
 *
 * Математика — общее ядро `utils/intervalMethod.js` (множители, кратности,
 * знаки, проверка ответа подстановкой); здесь только подбор множителей под
 * уровень и снимок задания для пошагового решения. Каждое задание проверяется
 * `verifyIntervalSolution` — неподтверждённое отбраковывается. Сторож —
 * `__tests__/labIntervalTrainer.test.js` (независимый пересчёт по выражению).
 */
import {
  fLin, fQuad, criticalPoints, leadSignOf, renderExprTex,
  solveIntervalMethod, verifyIntervalSolution, evalExprNum,
} from '../intervalMethod';
import { sNum, sTex } from '../surd';
import { OPS } from '../inequalityCore';

export const TASKS_PER_LEVEL = 5;

/** Все шаги решения в порядке выполнения. */
export const STEP_KEYS = ['roots', 'order', 'mult', 'fill', 'signs', 'roofs', 'answer'];

export const STEP_NAMES = {
  roots: 'Корни', order: 'Порядок', mult: 'Кратность', fill: 'Точки',
  signs: 'Знаки', roofs: 'Крыши', answer: 'Ответ',
};

/**
 * self — корни вычисляет ученик; autoFill — точки отмечаются сами;
 * autoRoofs — крыши и запись ответа появляются сами; mult — шаг «!» у корней чётной кратности.
 */
export const LEVELS = [
  { name: 'Два множителя', about: 'Произведение или дробь из двух скобок, знак строгий. Точки, крыши и ответ ставятся сами.', autoFill: true, autoRoofs: true },
  { name: 'Нестрогие знаки', about: 'Множители вида 3 − x и 2x − 5. Закрашенные и выколотые точки отмечаешь сам.', autoRoofs: true },
  { name: 'Больше множителей', about: 'Три-четыре множителя. Крыши и запись ответа теперь делаешь сам.' },
  { name: 'Чётные степени', about: 'Степени до 12-й, отдельные точки и «дырки» между промежутками.', mult: true },
  { name: 'Повторы корней', about: 'Один корень и в числителе, и в знаменателе; x² − 9. Корни теперь вычисляешь сам.', mult: true, self: true },
  { name: 'Близкие дроби', about: 'Корни вроде 5/7 и 7/10 — их нужно сравнить. Множители в разных степенях.', mult: true, self: true },
  { name: 'Корни с радикалами', about: '√5 рядом с 9/4, 1 + √2 рядом с 12/5, трёхчлены без корней.', mult: true, self: true },
  { name: 'Трёхчлены без корней', about: 'x² + x + 1, −x² − 4: знак постоянный, но может быть минусом.', mult: true, self: true },
  { name: 'Квадратные трёхчлены', about: 'Трёхчлены с корнями и полные квадраты в раскрытом виде, в том числе в степенях.', mult: true, self: true },
  { name: 'Всё вместе', about: 'Трёхчлены, полные квадраты, радикалы, степени, общие корни числителя и знаменателя.', mult: true, self: true },
];

export const LEVEL_COUNT = LEVELS.length;

/** Шаги, которые ученик делает сам на уровне (1…10). */
export function stepsFor(level) {
  const L = LEVELS[level - 1];
  return [
    ...(L.self ? ['roots'] : []),
    'order',
    ...(L.mult ? ['mult'] : []),
    ...(L.autoFill ? [] : ['fill']),
    'signs',
    ...(L.autoRoofs ? [] : ['roofs', 'answer']),
  ];
}

/**
 * Лесенка для экрана уровней: с какого уровня шаг делает ученик
 * и до какого он делается автоматически.
 */
export function ladder() {
  return STEP_KEYS.map(key => {
    const cells = LEVELS.map((_, i) => {
      const level = i + 1;
      if (stepsFor(level).includes(key)) return 'self';
      // Шаг «!» до 4-го уровня не нужен: чётных степеней нет.
      return key === 'mult' ? 'none' : 'auto';
    });
    const from = cells.indexOf('self') + 1;
    return { key, from, cells };
  });
}

export const LADDER_LABELS = {
  roots: 'Найди корни',
  order: 'Расставь корни по порядку',
  mult: 'Отметь чётные корни знаком «!»',
  fill: 'Отметь закрашенные и выколотые точки',
  signs: 'Поставь знаки на промежутках',
  roofs: 'Поставь крыши над ответом',
  answer: 'Запиши ответ',
};

// ─── Случайность ─────────────────────────────────────────────────────────────
function tools(rnd) {
  const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
  const chance = (p) => rnd() < p;
  const shuffle = (arr) => {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  return { ri, pick, chance, shuffle };
}

const gcd = (a, b) => { a = Math.abs(a); b = Math.abs(b); while (b) [a, b] = [b, a % b]; return a; };
const near = (a, b) => Math.abs(a - b) < 1e-9;
const has = (used, v) => used.some(u => near(u, v));
const pow = (f, mult) => ({ ...f, mult });

class Retry extends Error {}
const retry = () => { throw new Retry(); };

// ─── Множители ───────────────────────────────────────────────────────────────
/** (p·x − q) или (q − p·x): корень q/p */
function linOf(R, p, q, rev = 0) {
  return q > 0 && R.chance(rev) ? fLin(-p, q) : fLin(p, -q);
}

/** Линейный множитель с новым корнем. coef — доля корней-дробей q/p. */
function linear(R, used, { coef = 0, coefs = [2, 3], range = 8, rev = 0, zero = true } = {}) {
  for (let t = 0; t < 400; t++) {
    let p = 1, q;
    if (R.chance(coef)) {
      p = R.pick(coefs);
      q = R.ri(-3 * p, 3 * p);
      if (q % p === 0 || gcd(p, q) !== 1) continue;
    } else q = R.ri(-range, range);
    if (q === 0 && !zero) continue;
    if (has(used, q / p)) continue;
    used.push(q / p);
    return linOf(R, p, q, rev);
  }
  return retry();
}

const monomial = (used) => { if (has(used, 0)) retry(); used.push(0); return fLin(1, 0); };

/** Трёхчлен без корней; neg — старший коэффициент отрицательный. */
function rootless(R, d, neg) {
  for (let t = 0; t < 200; t++) {
    const A = (neg ? -1 : 1) * R.pick(d < 0.5 ? [1, 1, 2] : [1, 1, 2, 3]);
    const B = R.chance(d < 0.5 ? 0.5 : 0.3) ? 0 : R.ri(-5, 5);
    const lo = Math.floor((B * B) / (4 * Math.abs(A))) + 1;
    const C = Math.sign(A) * R.ri(lo, lo + 5);
    if (B * B - 4 * A * C < 0) return fQuad(A, B, C);
  }
  return retry();
}

/** x² − c: корни ±√c */
const sqDiffIrr = (c) => fQuad(1, 0, -c);
/** x² − 2ax + (a² − c): корни a ± √c */
const quadIrr = (a, c) => fQuad(1, -2 * a, a * a - c);

/** k(px − q)(sx − u) в раскрытом виде; full — полный квадрат k(px − q)². */
function quadRational(R, used, d, full = false) {
  for (let t = 0; t < 500; t++) {
    const p = R.pick(d < 0.5 ? [1, 1, 1, 2] : [1, 1, 2, 3]);
    const s = full ? p : R.pick(d < 0.5 ? [1] : [1, 1, 2]);
    const q = R.ri(-6, 6), u = full ? q : R.ri(-6, 6);
    if (gcd(p, q) !== 1 && q !== 0) continue;
    if (!full && gcd(s, u) !== 1 && u !== 0) continue;
    const k = full ? R.pick([1, 1, -1, 2, -1]) : R.pick(d < 0.5 ? [1, 1, -1] : [1, 1, -1, -1, 2, -2]);
    const r1 = q / p, r2 = u / s;
    if (!full && near(r1, r2)) continue;
    if (has(used, r1) || has(used, r2)) continue;
    const A = k * p * s, B = -k * (p * u + q * s), C = k * q * u;
    if (Math.abs(B) > 30 || Math.abs(C) > 40 || (C === 0 && R.chance(0.7))) continue;
    used.push(r1); if (!full) used.push(r2);
    return fQuad(A, B, C);
  }
  return retry();
}

const evenPow = (R, d) => R.pick(d < 0.5 ? [2, 2, 4] : [2, 4, 6, 8, 10, 12]);
const oddPow = (R, d) => R.pick(d < 0.5 ? [1, 1, 1, 3] : [1, 1, 3, 5, 7, 9]);
const anyPow = (R, d) => (R.chance(0.5) ? oddPow(R, d) : evenPow(R, d));

/** Раскладка по числителю и знаменателю; prod — вероятность чистого произведения. */
function place(R, fs, prod = 0) {
  if (fs.length < 2 || R.chance(prod)) return { numer: R.shuffle(fs), denom: [] };
  let mask;
  do mask = fs.map(() => R.chance(0.5)); while (mask.every(Boolean) || !mask.some(Boolean));
  return order({ numer: fs.filter((_, i) => mask[i]), denom: fs.filter((_, i) => !mask[i]) }, R);
}

/** Одночлен x — впереди, остальное перемешано. */
function order(expr, R) {
  const sort = (fs) => {
    const s = R.shuffle(fs);
    return s.filter(f => f.kind === 'lin' && f.a === 1 && f.b === 0).concat(s.filter(f => !(f.kind === 'lin' && f.a === 1 && f.b === 0)));
  };
  return { numer: sort(expr.numer), denom: sort(expr.denom) };
}

const STRICT = ['gt', 'lt'];
const ANY = ['gt', 'lt', 'ge', 'le'];
const MOSTLY_NONSTRICT = ['ge', 'le', 'ge', 'le', 'gt', 'lt'];

/** Близкие дроби: |a − b| от 0,02 до 0,12, знаменатели 2…11. */
function closeFractions(R) {
  for (let t = 0; t < 2000; t++) {
    const d1 = R.ri(2, 11), d2 = R.ri(2, 11);
    const n1 = R.ri(1, 2 * d1), n2 = R.ri(1, 2 * d2);
    if (gcd(n1, d1) !== 1 || gcd(n2, d2) !== 1) continue;
    const gap = Math.abs(n1 / d1 - n2 / d2);
    if (gap < 0.02 || gap > 0.12) continue;
    return [[n1, d1], [n2, d2]];
  }
  return retry();
}

/** Дробь q/p рядом с числом r (но не целая и не равная ему). */
function fractionNear(R, r, used) {
  for (let t = 0; t < 2000; t++) {
    const p = R.ri(2, 9);
    const q = Math.round(r * p) + R.ri(-1, 1);
    if (gcd(p, q) !== 1 || q % p === 0) continue;
    const gap = Math.abs(r - q / p);
    if (gap < 0.02 || gap > 0.3 || has(used, q / p)) continue;
    used.push(q / p);
    return [p, q];
  }
  return retry();
}

// ─── Генераторы уровней ──────────────────────────────────────────────────────
// Каждый возвращает { expr: { numer, denom }, op }; d — сложность внутри уровня.
const GEN = {
  1(R, d) {
    const used = [], o = { range: d < 0.5 ? 6 : 9, rev: d > 0.5 ? 0.4 : 0 };
    const a = linear(R, used, o), b = linear(R, used, o);
    const prod = R.chance(d < 0.3 ? 0.7 : 0.4);
    return { expr: prod ? { numer: [a, b], denom: [] } : { numer: [a], denom: [b] }, op: R.pick(STRICT) };
  },
  2(R, d) {
    const used = [], o = { coef: 0.15 + 0.5 * d, rev: 0.25 + 0.4 * d };
    const a = linear(R, used, o), b = linear(R, used, o);
    const prod = R.chance(0.45);
    return { expr: prod ? { numer: [a, b], denom: [] } : { numer: [a], denom: [b] }, op: R.pick(MOSTLY_NONSTRICT) };
  },
  3(R, d) {
    const used = [], n = d < 0.4 ? 3 : R.ri(3, 4), o = { coef: 0.15 + 0.35 * d, rev: 0.25 + 0.3 * d };
    const fs = Array.from({ length: n }, () => linear(R, used, o));
    return { expr: place(R, fs, 0.35), op: R.pick(MOSTLY_NONSTRICT) };
  },
  4(R, d, taskNo) {
    const used = [], n = d < 0.4 ? 2 : R.ri(2, 3), fs = [];
    if (R.chance(0.3)) fs.push(monomial(used));
    while (fs.length < n) fs.push(linear(R, used, { coef: 0.2 + 0.3 * d, rev: 0.35, zero: false }));
    const idx = R.shuffle(fs.map((_, i) => i));
    const evens = n === 3 && R.chance(0.5) ? 2 : 1;
    const powered = fs.map((f, i) => pow(f, idx.indexOf(i) < evens ? evenPow(R, d) : oddPow(R, d)));
    // Чётные задания — «дырка», нечётные — отдельная точка; так в уровне есть оба.
    const want = taskNo % 2 === 0 ? 'hole' : 'iso';
    return { expr: place(R, powered, 0.35), op: want === 'iso' ? R.pick(['ge', 'le']) : R.pick(ANY), want };
  },
  5(R, d) {
    const used = [], numer = [], denom = [];
    const put = (f, top) => (top ? numer : denom).push(f);
    const kind = R.ri(1, 3);
    if (kind === 1) {
      // Один корень сверху и снизу, записанный по-разному.
      const p = R.chance(0.2) ? R.pick([2, 3]) : 1;
      const q = p === 1 ? R.ri(-6, 6) : R.pick([-5, -4, -2, -1, 1, 2, 4, 5].filter(x => gcd(x, p) === 1));
      if (has(used, q / p)) retry();
      used.push(q / p);
      put(pow(linOf(R, p, q, 0.3), anyPow(R, d)), true);
      put(pow(linOf(R, p, q, 0.4), anyPow(R, d)), false);
    } else if (kind === 2) {
      put(pow(linear(R, used, { coef: 0.2, rev: 0.3 }), evenPow(R, d)), false);
    } else {
      const k = R.ri(1, 5);
      used.push(k, -k);
      const top = R.chance(0.7);
      put(fQuad(1, 0, -k * k), top);
      put(pow(fLin(1, -R.pick([k, -k])), anyPow(R, d)), !top);
    }
    const extra = d < 0.4 ? 1 : R.ri(1, 2);
    for (let i = 0; i < extra; i++) {
      const f = linear(R, used, { coef: 0.2, rev: 0.3 });
      put(R.chance(0.4) ? pow(f, anyPow(R, d)) : f, R.chance(0.5));
    }
    if (R.chance(0.4)) put(rootless(R, d, false), R.chance(0.5));
    if (!denom.length || !numer.length) retry();
    return { expr: order({ numer, denom }, R), op: R.pick(ANY) };
  },
  6(R, d) {
    const [[n1, d1], [n2, d2]] = closeFractions(R);
    const s = R.chance(0.3) ? -1 : 1;
    const used = [s * n1 / d1, s * n2 / d2];
    const fs = [linOf(R, d1, s * n1, 0.25), linOf(R, d2, s * n2, 0.25)];
    const extra = d < 0.4 ? 1 : R.ri(1, 2);
    for (let i = 0; i < extra; i++) {
      fs.push(R.chance(0.2) && !has(used, 0) ? monomial(used) : linear(R, used, { rev: 0.3, range: 6 }));
    }
    const idx = R.shuffle(fs.map((_, i) => i));
    if (R.chance(0.85)) fs[idx[0]] = pow(fs[idx[0]], evenPow(R, d));
    if (R.chance(0.5)) fs[idx[1]] = pow(fs[idx[1]], oddPow(R, Math.max(d, 0.6)));
    if (d > 0.3 && R.chance(0.35)) fs.push(rootless(R, d, R.chance(0.5)));
    return { expr: place(R, fs, 0.3), op: R.pick(ANY) };
  },
  7(R, d) {
    const used = [], fs = [];
    if (R.chance(0.15)) {
      // Две пары радикалов: 1 ± √2 и ±√6 — сравнивать придётся корни.
      fs.push(quadIrr(1, 2), sqDiffIrr(6));
      used.push(1 - Math.SQRT2, 1 + Math.SQRT2, -Math.sqrt(6), Math.sqrt(6));
    } else {
      const irr = R.chance(0.5)
        ? (() => { const c = R.pick([2, 3, 5, 6, 7, 10, 11]); return { f: sqDiffIrr(c), roots: [-Math.sqrt(c), Math.sqrt(c)] }; })()
        : (() => { const [a, c] = R.pick([[1, 2], [1, 3], [2, 3], [3, 5], [2, 5], [-1, 2]]); return { f: quadIrr(a, c), roots: [a - Math.sqrt(c), a + Math.sqrt(c)] }; })();
      fs.push(irr.f); used.push(...irr.roots);
      const [p, q] = fractionNear(R, R.pick(irr.roots), used);
      fs.push(linOf(R, p, q, 0.25));
    }
    if (R.chance(0.5)) fs.push(linear(R, used, { rev: 0.3, range: 6 }));
    const idx = R.shuffle(fs.map((_, i) => i));
    if (R.chance(0.8)) fs[idx[0]] = pow(fs[idx[0]], evenPow(R, d));
    if (R.chance(0.4)) fs[idx[1]] = pow(fs[idx[1]], oddPow(R, Math.max(d, 0.6)));
    if (d > 0.3 && R.chance(0.4)) fs.push(rootless(R, d, R.chance(0.5)));
    return { expr: place(R, fs, 0.3), op: R.pick(ANY) };
  },
  8(R, d) {
    const used = [], fs = [];
    const nq = d < 0.5 ? 1 : R.ri(1, 2);
    for (let i = 0; i < nq; i++) {
      const q = rootless(R, d, R.chance(d < 0.3 ? 0.4 : 0.6));
      fs.push(R.chance(0.15 + 0.5 * d) ? pow(q, anyPow(R, d)) : q);
    }
    if (R.chance(0.3)) fs.push(pow(monomial(used), oddPow(R, d)));
    const nl = d < 0.4 ? 2 : R.ri(2, 3);
    for (let i = 0; i < nl; i++) {
      const f = linear(R, used, { coef: 0.3, rev: 0.35, zero: false });
      fs.push(R.chance(0.35) ? pow(f, anyPow(R, d)) : f);
    }
    return { expr: place(R, fs, 0.35), op: R.pick(ANY) };
  },
  9(R, d) {
    const used = [], fs = [quadRational(R, used, d)];
    if (d > 0.2 && R.chance(0.6)) fs.push(quadRational(R, used, d, true));
    else fs.push(linear(R, used, { coef: 0.3, rev: 0.3 }));
    if (d > 0.6) fs.push(R.chance(0.5) ? linear(R, used, { coef: 0.3, rev: 0.3 }) : rootless(R, d, R.chance(0.5)));
    if (d > 0.3) for (const i of R.shuffle(fs.map((_, j) => j)).slice(0, R.ri(1, 2))) fs[i] = pow(fs[i], anyPow(R, d));
    return { expr: place(R, fs, 0.35), op: R.pick(ANY) };
  },
  10(R, d) {
    const used = [], fs = [], n = d < 0.4 ? 3 : R.ri(3, 4);
    const irrational = () => {
      const f = R.pick([
        () => { const c = R.pick([2, 3, 5, 6, 7, 10]); return { f: sqDiffIrr(c), r: [-Math.sqrt(c), Math.sqrt(c)] }; },
        () => { const [a, c] = R.pick([[1, 2], [1, 3], [2, 3], [3, 5], [2, 5], [-1, 2]]); return { f: quadIrr(a, c), r: [a - Math.sqrt(c), a + Math.sqrt(c)] }; },
      ])();
      if (f.r.some(x => has(used, x))) retry();
      used.push(...f.r);
      return f.f;
    };
    const menu = [
      () => quadRational(R, used, d), () => quadRational(R, used, d, true),
      () => rootless(R, d, true), () => rootless(R, d, false), irrational,
      () => linear(R, used, { coef: 0.4, rev: 0.35 }), () => pow(monomial(used), anyPow(R, d)),
    ];
    const kinds = R.shuffle([0, 1, 2, 3, 4, 5, 5, 6]).slice(0, n);
    if (!kinds.some(k => k < 2)) kinds[0] = 0;
    for (const k of kinds) fs.push(menu[k]());
    // Общий корень у трёхчлена и линейного множителя.
    const withRoots = fs.find(f => f.kind === 'quad' && f.B * f.B - 4 * f.A * f.C > 0 && Number.isInteger(Math.sqrt(f.B * f.B - 4 * f.A * f.C)));
    if (withRoots && R.chance(0.4)) {
      const disc = Math.sqrt(withRoots.B * withRoots.B - 4 * withRoots.A * withRoots.C);
      const num = -withRoots.B + disc, den = 2 * withRoots.A, g = gcd(num, den) || 1;
      const p = Math.abs(den / g), q = (num / g) * Math.sign(den);
      fs.push(linOf(R, p, q, 0.3));
    }
    for (const i of R.shuffle(fs.map((_, j) => j)).slice(0, R.ri(1, 2))) {
      if (!(fs[i].kind === 'lin' && fs[i].a === 1 && fs[i].b === 0)) fs[i] = pow(fs[i], anyPow(R, d));
    }
    return { expr: place(R, fs, 0.25), op: R.pick(ANY) };
  },
};

// ─── Снимок задания ──────────────────────────────────────────────────────────
/** Подпись корня: дроби — \frac (подпись под прямой должна быть низкой). */
export const rootTex = (x) => sTex(x).replace(/\\dfrac/g, '\\frac');

/**
 * Задание для пошагового решения. Лента ответа `exp` — «промежуток, точка,
 * промежуток, …» (2K + 1 клеток): так её рисует прямая и так её собирает ответ.
 * null — задание не годится (мало/много точек, ответ пуст или вся прямая).
 */
export function buildTask(expr, op) {
  const pts = criticalPoints(expr);
  const K = pts.length;
  if (K < 2 || K > 6) return null;
  const values = pts.map(p => sNum(p.x));
  for (let i = 1; i < K; i++) if (values[i] - values[i - 1] < 1e-4) return null;
  const sol = solveIntervalMethod(expr, op);
  if (!verifyIntervalSolution(expr, op, sol)) return null;

  const signs = new Array(K + 1);
  signs[K] = leadSignOf(expr);
  for (let i = K - 1; i >= 0; i--) {
    const odd = (pts[i].numerMult + pts[i].denomMult) % 2 === 1;
    signs[i] = odd ? -signs[i + 1] : signs[i + 1];
  }
  const strict = OPS[op].strict;
  const want = op === 'gt' || op === 'ge' ? 1 : -1;
  const fills = pts.map(p => !strict && p.numerMult > 0 && p.denomMult === 0);
  const exp = [];
  for (let i = 0; i <= K; i++) {
    exp.push(signs[i] === want);
    if (i < K) exp.push(fills[i]);
  }
  if (!exp.some(Boolean) || exp.every(Boolean)) return null;

  return {
    tex: `${renderExprTex(expr, 'x')} ${OPS[op].tex} 0`,
    op, strict, want, K,
    points: pts.map((p, i) => ({
      v: values[i], tex: rootTex(p.x),
      numerMult: p.numerMult, denomMult: p.denomMult,
      even: (p.numerMult + p.denomMult) % 2 === 0,
    })),
    signs, fills, exp,
    hasDenom: (expr.denom || []).length > 0,
    expr,
  };
}

/** Отдельная закрашенная точка / «дырка» между двумя промежутками ответа. */
export function taskFeatures(task) {
  const e = task.exp;
  let iso = false, hole = false;
  for (let p = 1; p < e.length; p += 2) {
    if (e[p] && !e[p - 1] && !e[p + 1]) iso = true;
    if (!e[p] && e[p - 1] && e[p + 1]) hole = true;
  }
  return { iso, hole };
}

/**
 * Задание уровня. d — сложность внутри уровня (0 у первого задания, 1 у
 * последнего), avoid — корни недавних заданий (не повторять их подряд).
 */
export function generateTask(level, { d = 0.5, taskNo = 0, avoid = [], rnd = Math.random } = {}) {
  const R = tools(rnd);
  for (let tries = 0; tries < 4000; tries++) {
    let made;
    try { made = GEN[level](R, d, taskNo); }
    catch (e) { if (e instanceof Retry) continue; throw e; }
    const task = buildTask(made.expr, made.op);
    if (!task) continue;
    if (made.want) {
      const f = taskFeatures(task);
      // Сначала ищем нужную особенность, потом соглашаемся на любую из двух.
      if (tries < 1500 ? !f[made.want] : !(f.iso || f.hole)) continue;
    }
    if (tries < 2000 && task.points.some(p => avoid.some(v => near(v, p.v)))) continue;
    return { ...task, level };
  }
  if (level !== 1) return generateTask(1, { d, rnd });
  throw new Error('Не удалось подобрать задание');
}

/** Значение левой части (для независимой проверки в тесте). */
export const evalTask = (task, x) => evalExprNum(task.expr, x);
