// ЕГЭ база №4 «Расчёт по формуле»: каталог формул, задание строится от
// согласованного набора величин (формула выполняется точно, в рациональных
// числах), затем одна величина прячется и становится ответом.
//
// Правило отбора: данные — конечные десятичные дроби (кроме величин, которые
// пишутся дробью: sin α, радиус R = abc/4S), ответ — целое или конечная
// десятичная дробь не длиннее четырёх знаков, как в бланке. Сторож —
// __tests__/egeBase4Tasks.test.js: пересчитывает формулу по НАПЕЧАТАННЫМ числам.
import { addR, decimalDigits, decTex, divR, mulR, rand, randInt, rat, subR, toNum } from './linearExpr';
import { generateTextTaskVariants, generateUniqueTextTask } from './textTaskGeneration';

const ONE_TWO = 'Формулы с одной и двумя переменными';
const THREE = 'Формулы с тремя переменными';
const MANY = 'Формулы с большим числом переменных';

const MAX_GIVEN_DIGITS = 4;
const MAX_ANSWER_DIGITS = 4;

const R = (n, d = 1) => rat(n, d);
const sq = x => mulR(x, x);
/** Число с шагом: step(15, 10) = 1,5. */
const step = (k, scale) => rat(k, scale);
const isqrt = n => {
  if (n < 0) return null;
  if (n === 0) return 0;
  const r = Math.round(Math.sqrt(n));
  return r * r === n ? r : null;
};
/** Точный корень рационального числа (null — корень иррационален). */
function sqrtR(x) {
  if (x.n < 0) return null;
  const n = isqrt(x.n);
  const d = isqrt(x.d);
  return n === null || d === null ? null : rat(n, d);
}
const fracTex = x => (x.d === 1 ? String(x.n) : `\\frac{${x.n}}{${x.d}}`);
const tenPower = (k, p) => (k === 1 ? `10^{${p}}` : `${k} \\cdot 10^{${p}}`);

const SIN_FRACTIONS = [[1, 2], [1, 3], [1, 4], [1, 5], [1, 6], [2, 3], [3, 4], [2, 5], [3, 5], [4, 5], [5, 6], [2, 7], [3, 7], [1, 8], [3, 8]];
const SIN_DECIMALS = [[1, 5], [1, 4], [2, 5], [1, 2], [3, 5], [3, 4], [4, 5]];
const pickSin = asked => R(...rand(asked ? SIN_DECIMALS : SIN_FRACTIONS));

// Пифагоровы тройки — прямоугольный треугольник с целыми сторонами.
const TRIPLES = [[3, 4, 5], [5, 12, 13], [8, 15, 17], [7, 24, 25], [20, 21, 29], [9, 40, 41], [12, 35, 37]];

const triangleOk = (a, b, c) => a + b > c && a + c > b && b + c > a;

/** Все тройки сторон a ≤ b ≤ c ≤ max, для которых keep(a, b, c) даёт значение (кэш по ключу). */
const tripleCache = new Map();
function triples(key, max, keep) {
  if (!tripleCache.has(key)) {
    const list = [];
    for (let a = 2; a <= max; a++) for (let b = a; b <= max; b++) for (let c = b; c < a + b && c <= max; c++) {
      const value = keep(a, b, c);
      if (value) list.push({ sides: [a, b, c], value });
    }
    tripleCache.set(key, list);
  }
  return tripleCache.get(key);
}
const shuffled = arr => [...arr].sort(() => Math.random() - 0.5);
const ORDERS = [[0, 1, 2], [1, 0, 2], [0, 2, 1], [2, 0, 1], [1, 2, 0], [2, 1, 0]];
/** Стороны в случайном порядке [a, b, c], для которого ok(a, b, c) истинно (null — такого нет). */
function orient(sides, ok) {
  const fit = ORDERS.map(o => o.map(i => sides[i])).filter(([a, b, c]) => ok(a, b, c));
  return fit.length ? rand(fit) : null;
}
/** Случайная тройка из списка с подходящим порядком сторон. */
function orientedTriple(key, max, ok) {
  const [a, b, c] = orient(rand(triples(key, max, (x, y, z) => orient([x, y, z], ok))).sides, ok);
  return { a, b, c };
}

/** Треугольник с целыми сторонами и целой площадью (Герон), стороны в случайном порядке. */
function heronTriangle() {
  const { sides, value } = rand(triples('heron', 30, (a, b, c) => {
    const p2 = a + b + c;
    const s4 = isqrt(p2 * (p2 - 2 * a) * (p2 - 2 * b) * (p2 - 2 * c)); // 4S
    return s4 && s4 % 4 === 0 ? s4 / 4 : null;
  }));
  const [a, b, c] = shuffled(sides);
  return { a, b, c, S: value };
}


// ─── Каталог формул ──────────────────────────────────────────────────────────
// vars: tex — буква, what — что это, unitIn — «в омах», unit — «Ом»,
//   show(value) — своя запись значения (иначе десятичная).
// lead — фраза до формулы (описывает искомую величину левой части), where —
// величины, описанные после «где»; order — порядок данных в условии.
// pick(ask) — согласованный набор величин (объект рациональных чисел).
// ask — какие величины можно спрашивать. text — своё окончание условия.

const sinVar = (letter = '\\alpha') => ({ tex: `\\sin${letter}`, show: fracTex, word: 'синус угла' });

const FORMULAS = {
  // ── Одна и две переменные ──
  powerIR: {
    label: 'Мощность тока: P = I²R', subtopic: ONE_TWO,
    lead: 'Мощность постоянного тока (в ваттах) вычисляется по формуле', formula: 'P = I^2R',
    vars: {
      P: { tex: 'P', unitIn: 'в ваттах', unit: 'Вт' },
      I: { tex: 'I', what: 'сила тока', unitIn: 'в амперах', unit: 'А' },
      R: { tex: 'R', what: 'сопротивление', unitIn: 'в омах', unit: 'Ом' },
    },
    where: ['I', 'R'], order: ['P', 'I', 'R'], ask: ['P', 'R', 'I'],
    pick() {
      const I = rand([step(randInt(1, 12), 1), step(randInt(1, 9) * 2 + 1, 2)]);
      const Rv = rand([R(randInt(2, 40)), step(randInt(3, 39) * 5, 10)]);
      return { I, R: Rv, P: mulR(sq(I), Rv) };
    },
  },
  powerUR: {
    label: 'Мощность тока: P = U²/R', subtopic: ONE_TWO,
    lead: 'Мощность постоянного тока (в ваттах) вычисляется по формуле', formula: 'P = \\dfrac{U^2}{R}',
    vars: {
      P: { tex: 'P', unitIn: 'в ваттах', unit: 'Вт' },
      U: { tex: 'U', what: 'напряжение', unitIn: 'в вольтах', unit: 'В' },
      R: { tex: 'R', what: 'сопротивление', unitIn: 'в омах', unit: 'Ом' },
    },
    where: ['U', 'R'], order: ['P', 'U', 'R'], ask: ['P', 'R', 'U'],
    pick() {
      const U = R(randInt(2, 30));
      const Rv = R(rand([2, 4, 5, 8, 10, 16, 20, 25, 40, 50]) * rand([1, 1, 3]));
      return { U, R: Rv, P: divR(sq(U), Rv) };
    },
  },
  newton: {
    label: 'Второй закон Ньютона: F = ma', subtopic: ONE_TWO,
    lead: 'Второй закон Ньютона можно записать в виде', formula: 'F = ma',
    vars: {
      F: { tex: 'F', what: 'сила, действующая на тело', unitIn: 'в ньютонах', unit: 'Н' },
      m: { tex: 'm', what: 'его масса', unitIn: 'в килограммах', unit: 'кг' },
      a: { tex: 'a', what: 'ускорение, с которым движется тело', unitIn: 'в м/с²', unit: 'м/с²' },
    },
    where: ['F', 'm', 'a'], order: ['F', 'm', 'a'], ask: ['m', 'a', 'F'],
    pick: () => {
      const m = rand([R(randInt(2, 30)), step(randInt(3, 29) * 5, 10)]);
      const a = R(randInt(2, 40));
      return { m, a, F: mulR(m, a) };
    },
  },
  kinetic: {
    label: 'Кинетическая энергия: E = mv²/2', subtopic: ONE_TWO,
    lead: 'Кинетическая энергия тела (в джоулях) вычисляется по формуле', formula: 'E = \\dfrac{mv^2}{2}',
    vars: {
      E: { tex: 'E', unitIn: 'в джоулях', unit: 'Дж' },
      m: { tex: 'm', what: 'масса тела', unitIn: 'в килограммах', unit: 'кг' },
      v: { tex: 'v', what: 'его скорость', unitIn: 'в м/с', unit: 'м/с' },
    },
    where: ['m', 'v'], order: ['E', 'm', 'v'], ask: ['E', 'm', 'v'],
    pick: () => {
      const m = rand([R(randInt(2, 25)), step(randInt(1, 9) * 2 + 1, 2)]);
      const v = R(randInt(2, 30));
      return { m, v, E: divR(mulR(m, sq(v)), R(2)) };
    },
  },
  hooke: {
    label: 'Закон Гука: F = kx', subtopic: ONE_TWO,
    lead: 'Закон Гука можно записать в виде', formula: 'F = kx',
    vars: {
      F: { tex: 'F', what: 'сила, с которой растягивают пружину', unitIn: 'в ньютонах', unit: 'Н' },
      k: { tex: 'k', what: 'коэффициент упругости пружины', unitIn: 'в Н/м', unit: 'Н/м' },
      x: { tex: 'x', what: 'абсолютное удлинение пружины', unitIn: 'в метрах', unit: 'м' },
    },
    where: ['F', 'x', 'k'], order: ['F', 'k', 'x'], ask: ['F', 'x', 'k'],
    pick: () => {
      const k = R(randInt(2, 60) * 10);
      const x = step(randInt(2, 60), 100);
      return { k, x, F: mulR(k, x) };
    },
  },
  capacitorCU: {
    label: 'Энергия конденсатора: W = CU²/2', subtopic: ONE_TWO,
    lead: 'Энергия заряженного конденсатора (в джоулях) вычисляется по формуле', formula: 'W = \\dfrac{CU^2}{2}',
    vars: {
      W: { tex: 'W', unitIn: 'в джоулях', unit: 'Дж' },
      C: { tex: 'C', what: 'ёмкость конденсатора', unitIn: 'в фарадах', unit: 'Ф', show: x => tenPower(Math.round(toNum(x) * 1e4), -4) },
      U: { tex: 'U', what: 'разность потенциалов на обкладках конденсатора', unitIn: 'в вольтах', unit: 'В' },
    },
    where: ['C', 'U'], order: ['W', 'C', 'U'], ask: ['W', 'U'],
    pick: () => {
      const C = rat(rand([1, 2, 4, 5]), 10000);
      const U = R(randInt(2, 40));
      return { C, U, W: divR(mulR(C, sq(U)), R(2)) };
    },
  },
  capacitorQC: {
    label: 'Энергия конденсатора: W = q²/(2C)', subtopic: ONE_TWO,
    lead: 'Энергия заряженного конденсатора (в джоулях) вычисляется по формуле', formula: 'W = \\dfrac{q^2}{2C}',
    vars: {
      W: { tex: 'W', unitIn: 'в джоулях', unit: 'Дж' },
      C: { tex: 'C', what: 'ёмкость конденсатора', unitIn: 'в фарадах', unit: 'Ф', show: x => tenPower(Math.round(toNum(x) * 1e4), -4) },
      q: { tex: 'q', what: 'заряд на одной обкладке конденсатора', unitIn: 'в кулонах', unit: 'Кл' },
    },
    where: ['C', 'q'], order: ['W', 'C', 'q'], ask: ['W', 'q'],
    pick: () => {
      const C = rat(rand([1, 2, 4, 5]), 10000);
      const q = step(randInt(2, 40), 1000);
      return { C, q, W: divR(sq(q), mulR(R(2), C)) };
    },
  },
  centripetal: {
    label: 'Ускорение по окружности: a = ω²R', subtopic: ONE_TWO,
    lead: 'Ускорение тела (в м/с²) при равномерном движении по окружности можно вычислить по формуле', formula: 'a = \\omega^2R',
    vars: {
      a: { tex: 'a', unitIn: 'в м/с²', unit: 'м/с²' },
      w: { tex: '\\omega', what: 'угловая скорость вращения', unitIn: 'в с⁻¹', unit: 'с⁻¹' },
      R: { tex: 'R', what: 'радиус окружности', unitIn: 'в метрах', unit: 'м' },
    },
    where: ['w', 'R'], order: ['a', 'w', 'R'], ask: ['a', 'R', 'w'],
    pick: () => {
      const w = R(randInt(2, 12));
      const Rv = rand([R(randInt(1, 30)), step(randInt(1, 9) * 2 + 1, 2)]);
      return { w, R: Rv, a: mulR(sq(w), Rv) };
    },
  },
  stone: {
    maxTasks: 40,
    label: 'Скорость падения камня: v = √(2gh)', subtopic: ONE_TWO,
    lead: 'Скорость камня (в м/с), падающего с высоты $h$ (в метрах), в момент удара о землю можно найти по формуле', formula: 'v = \\sqrt{2gh}',
    vars: {
      v: { tex: 'v' }, h: { tex: 'h' }, g: { tex: 'g' },
    },
    where: [], order: ['v', 'h', 'g'], ask: ['v', 'h'],
    pick: () => {
      const g = rand([R(10), step(98, 10)]);
      const v = toNum(g) === 10 ? R(randInt(2, 50)) : R(randInt(1, 8) * 7);
      return { g, v, h: divR(sq(v), mulR(R(2), g)) };
    },
    text: (val, ask, num) => {
      const g = ` Считайте, что ускорение свободного падения $g$ равно $${num.g}$ м/с².`;
      return ask === 'v'
        ? `Найдите скорость (в м/с), с которой ударится о землю камень, падающий с высоты $${num.h}$ м.${g}`
        : `С какой высоты (в метрах) упал камень, если в момент удара о землю его скорость была равна $${num.v}$ м/с?${g}`;
    },
  },
  pendulum: {
    maxTasks: 40,
    label: 'Период маятника: T = 2√l', subtopic: ONE_TWO,
    lead: 'Период колебания математического маятника (в секундах) приближённо можно вычислить по формуле', formula: 'T = 2\\sqrt{l}',
    vars: {
      T: { tex: 'T', unitIn: 'в секундах', unit: 'с' },
      l: { tex: 'l', what: 'длина нити', unitIn: 'в метрах', unit: 'м' },
    },
    where: ['l'], order: ['T', 'l'], ask: ['T', 'l'],
    pick: () => {
      // T = 0,2k → l = k²/100: длина нити — не больше двух знаков после запятой
      const T = rand([R(randInt(1, 10)), step(randInt(1, 50) * 2, 10)]);
      return { T, l: divR(sq(T), R(4)) };
    },
    text: (val, ask, num) => (ask === 'T'
      ? `Пользуясь этой формулой, найдите период колебания маятника (в секундах), если длина нити равна $${num.l}$ м.`
      : `Пользуясь этой формулой, найдите длину нити маятника (в метрах), период колебания которого составляет $${num.T}$ с.`),
  },
  celsius: {
    label: 'Шкалы Цельсия и Фаренгейта', subtopic: ONE_TWO,
    lead: 'Чтобы перевести значение температуры по шкале Цельсия в шкалу Фаренгейта, пользуются формулой', formula: 't_F = 1{,}8t_C + 32',
    vars: {
      tF: { tex: 't_F', what: 'температура в градусах по шкале Фаренгейта' },
      tC: { tex: 't_C', what: 'температура в градусах по шкале Цельсия' },
    },
    where: ['tC', 'tF'], order: ['tF', 'tC'], ask: ['tF', 'tC'], signed: true,
    pick: ask => {
      // t_C кратна 5 — тогда и t_F целая; для вопроса о t_F годится любая целая t_C
      const tC = ask === 'tF' ? R(randInt(-40, 100)) : R(randInt(-12, 24) * 5);
      return { tC, tF: addR(mulR(step(18, 10), tC), R(32)) };
    },
    text: (val, ask, num) => (ask === 'tF'
      ? `Какая температура по шкале Фаренгейта соответствует $${num.tC}^{\\circ}$ по шкале Цельсия?`
      : `Какая температура по шкале Цельсия соответствует $${num.tF}^{\\circ}$ по шкале Фаренгейта?`),
  },
  taxi: {
    label: 'Стоимость поездки на такси', subtopic: ONE_TWO,
    lead: 'В фирме такси стоимость поездки длительностью меньше $K$ минут составляет $A$ рублей. Если поездка длится $K$ минут или более, то её стоимость (в рублях) рассчитывается по формуле',
    formula: 'C = A + B(t - K)',
    vars: { C: { tex: 'C' }, t: { tex: 't' }, A: { tex: 'A' }, B: { tex: 'B' }, K: { tex: 'K' } },
    where: [], whereText: 'где $t$ — длительность поездки (в минутах)', order: ['C', 't'], ask: ['C', 't'], constants: ['A', 'B', 'K'],
    pick: () => {
      const A = R(rand([150, 200, 250, 300, 350])), B = R(randInt(9, 16)), K = R(rand([5, 6, 7, 8, 10]));
      const t = R(randInt(Number(K.n) + 2, 30));
      return { A, B, K, t, C: addR(A, mulR(B, subR(t, K))) };
    },
    text: (val, ask, num) => (ask === 'C'
      ? `Пользуясь этой формулой, рассчитайте стоимость $${num.t}$-минутной поездки.`
      : `Сколько минут длилась поездка, если она стоила $${num.C}$ рублей?`),
  },
  well: {
    label: 'Стоимость колодца из колец', subtopic: ONE_TWO,
    lead: 'В строительной фирме стоимость (в рублях) колодца из железобетонных колец рассчитывается по формуле',
    formula: 'C = A + B \\cdot n',
    vars: { C: { tex: 'C' }, n: { tex: 'n', what: 'число колец, установленных при рытье колодца' }, A: { tex: 'A' }, B: { tex: 'B' } },
    where: ['n'], order: ['C', 'n'], ask: ['C', 'n'], constants: ['A', 'B'],
    pick: () => {
      const A = R(randInt(10, 18) * 500), B = R(randInt(35, 55) * 100), n = R(randInt(3, 12));
      return { A, B, n, C: addR(A, mulR(B, n)) };
    },
    text: (val, ask, num) => (ask === 'C'
      ? `Пользуясь этой формулой, рассчитайте стоимость колодца из $${num.n}$ колец.`
      : `Сколько колец установили, если колодец обошёлся в $${num.C}$ рублей?`),
  },
  polygon: {
    maxTasks: 40,
    label: 'Сумма углов многоугольника: Σ = (n − 2)π', subtopic: ONE_TWO,
    lead: 'Сумма углов правильного выпуклого многоугольника вычисляется по формуле', formula: '\\Sigma = (n - 2)\\pi',
    vars: {
      S: { tex: '\\Sigma', show: x => `${toNum(x)}\\pi` },
      n: { tex: 'n', what: 'количество его углов' },
    },
    where: ['n'], order: ['S', 'n'], ask: ['n'],
    pick: () => {
      const n = R(randInt(5, 60));
      return { n, S: subR(n, R(2)) };
    },
  },
  rhombus: {
    label: 'Площадь ромба: S = d₁d₂/2', subtopic: ONE_TWO,
    lead: 'Площадь ромба (в м²) можно вычислить по формуле', formula: 'S = \\dfrac{d_1d_2}{2}',
    vars: {
      S: { tex: 'S', unitIn: 'в м²', unit: 'м²' },
      d1: { tex: 'd_1', what: 'диагонали ромба', unitIn: 'в метрах', unit: 'м' },
      d2: { tex: 'd_2', unit: 'м' },
    },
    where: [], whereText: 'где $d_1$ и $d_2$ — диагонали ромба (в метрах)', order: ['S', 'd1', 'd2'], ask: ['S', 'd1'],
    pick: () => {
      const d1 = R(randInt(3, 40)), d2 = R(randInt(2, 30) * 2);
      return { d1, d2, S: divR(mulR(d1, d2), R(2)) };
    },
  },
  circumR: {
    label: 'Радиус описанной окружности: R = a/(2 sin α)', subtopic: ONE_TWO,
    lead: 'Радиус окружности, описанной около треугольника, можно вычислить по формуле', formula: 'R = \\dfrac{a}{2\\sin\\alpha}',
    vars: {
      R: { tex: 'R' }, a: { tex: 'a', what: 'сторона треугольника' }, s: sinVar(),
    },
    where: ['a'], whereText: 'где $a$ — сторона треугольника, а $\\alpha$ — противолежащий ей угол', order: ['R', 'a', 's'], ask: ['R', 'a', 's'],
    pick: ask => {
      const s = pickSin(ask === 's');
      const a = R(randInt(1, 12) * s.n * 2);
      return { s, a, R: divR(a, mulR(R(2), s)) };
    },
  },
  steps: {
    label: 'Расстояние по числу шагов: s = nl', subtopic: ONE_TWO,
    lead: 'Зная длину своего шага, человек может приближённо подсчитать пройденное им расстояние $s$ по формуле', formula: 's = nl',
    vars: { s: { tex: 's' }, n: { tex: 'n', what: 'число шагов' }, l: { tex: 'l', what: 'длина шага' } },
    where: ['n', 'l'], order: ['s', 'n', 'l'], ask: ['s', 'n'],
    pick: () => {
      const l = R(randInt(50, 85)); // см
      const n = R(randInt(5, 60) * 100);
      return { l, n, s: divR(mulR(n, l), R(100000)) }; // км
    },
    text: (val, ask, num) => (ask === 's'
      ? `Какое расстояние прошёл человек, если $l = ${num.l}$ см, $n = ${num.n}$? Ответ дайте в километрах.`
      : `Сколько шагов сделал человек, если длина его шага $l = ${num.l}$ см, а пройденное расстояние $s = ${num.s}$ км?`),
  },

  // ── Три переменные ──
  currentWork: {
    label: 'Работа тока: A = I²Rt', subtopic: THREE,
    lead: 'Работа постоянного тока (в джоулях) вычисляется по формуле', formula: 'A = I^2Rt',
    vars: {
      A: { tex: 'A', unitIn: 'в джоулях', unit: 'Дж' },
      I: { tex: 'I', what: 'сила тока', unitIn: 'в амперах', unit: 'А' },
      R: { tex: 'R', what: 'сопротивление', unitIn: 'в омах', unit: 'Ом' },
      t: { tex: 't', what: 'время', unitIn: 'в секундах', unit: 'с' },
    },
    where: ['I', 'R', 't'], order: ['A', 't', 'I', 'R'], ask: ['A', 'R', 't', 'I'],
    pick: () => {
      const I = rand([R(randInt(1, 10)), step(randInt(1, 5) * 2 + 1, 2)]);
      const Rv = R(randInt(2, 20)), t = R(randInt(2, 30));
      return { I, R: Rv, t, A: mulR(mulR(sq(I), Rv), t) };
    },
  },
  currentWorkU: {
    label: 'Работа тока: A = U²t/R', subtopic: THREE,
    lead: 'Работа постоянного тока (в джоулях) вычисляется по формуле', formula: 'A = \\dfrac{U^2t}{R}',
    vars: {
      A: { tex: 'A', unitIn: 'в джоулях', unit: 'Дж' },
      U: { tex: 'U', what: 'напряжение', unitIn: 'в вольтах', unit: 'В' },
      R: { tex: 'R', what: 'сопротивление', unitIn: 'в омах', unit: 'Ом' },
      t: { tex: 't', what: 'время', unitIn: 'в секундах', unit: 'с' },
    },
    where: ['U', 'R', 't'], order: ['A', 't', 'U', 'R'], ask: ['A', 't', 'R'],
    pick: () => {
      const U = R(randInt(2, 30)), Rv = R(rand([2, 4, 5, 8, 10, 12, 15, 20, 25])), t = R(randInt(2, 20));
      return { U, R: Rv, t, A: divR(mulR(sq(U), t), Rv) };
    },
  },
  heat: {
    label: 'Количество теплоты: Q = cm(t₂ − t₁)', subtopic: THREE,
    lead: 'Количество теплоты (в джоулях), полученное однородным телом при нагревании, вычисляется по формуле', formula: 'Q = cm(t_2 - t_1)',
    vars: {
      Q: { tex: 'Q', unitIn: 'в джоулях', unit: 'Дж' },
      c: { tex: 'c', what: 'удельная теплоёмкость', unitIn: 'в $\\frac{\\text{Дж}}{\\text{кг} \\cdot \\text{К}}$', unit: '$\\frac{\\text{Дж}}{\\text{кг} \\cdot \\text{К}}$' },
      m: { tex: 'm', what: 'масса тела', unitIn: 'в килограммах', unit: 'кг' },
      t1: { tex: 't_1', what: 'начальная температура тела', unitIn: 'в кельвинах', unit: 'К' },
      t2: { tex: 't_2', what: 'конечная температура тела', unitIn: 'в кельвинах', unit: 'К' },
    },
    where: ['c', 'm', 't1', 't2'], order: ['Q', 't2', 'c', 'm', 't1'], ask: ['Q', 'm', 't2', 'c'],
    pick: () => {
      const c = R(rand([400, 460, 500, 800, 880, 920, 1000, 2100, 4200]));
      const m = rand([R(randInt(1, 12)), step(randInt(1, 9) * 2 + 1, 2)]);
      const t1 = R(randInt(275, 360)), t2 = addR(t1, R(randInt(2, 25)));
      return { c, m, t1, t2, Q: mulR(mulR(c, m), subR(t2, t1)) };
    },
  },
  triangleSin: {
    label: 'Площадь треугольника: S = ½bc sin α', subtopic: THREE,
    lead: 'Площадь треугольника можно вычислить по формуле', formula: 'S = \\dfrac{1}{2}bc\\sin\\alpha',
    vars: { S: { tex: 'S' }, b: { tex: 'b' }, c: { tex: 'c' }, s: sinVar() },
    where: [], whereText: 'где $b$ и $c$ — две стороны треугольника, а $\\alpha$ — угол между ними', order: ['S', 'b', 'c', 's'], ask: ['S', 'b', 's'],
    pick: ask => {
      const s = pickSin(ask === 's');
      const b = R(randInt(2, 24)), c = R(randInt(2, 12) * s.d);
      return { s, b, c, S: divR(mulR(mulR(b, c), s), R(2)) };
    },
  },
  quadDiag: {
    label: 'Площадь четырёхугольника: S = ½d₁d₂ sin α', subtopic: THREE,
    lead: 'Площадь четырёхугольника можно вычислить по формуле', formula: 'S = \\dfrac{d_1d_2\\sin\\alpha}{2}',
    vars: { S: { tex: 'S' }, d1: { tex: 'd_1' }, d2: { tex: 'd_2' }, s: sinVar() },
    where: [], whereText: 'где $d_1$ и $d_2$ — длины диагоналей четырёхугольника, $\\alpha$ — угол между диагоналями', order: ['S', 'd1', 'd2', 's'], ask: ['S', 'd2', 's'],
    pick: ask => {
      const s = pickSin(ask === 's');
      const d1 = R(randInt(2, 12) * s.d), d2 = R(randInt(2, 20));
      return { s, d1, d2, S: divR(mulR(mulR(d1, d2), s), R(2)) };
    },
  },
  trapezoid: {
    label: 'Площадь трапеции: S = (a + b)h/2', subtopic: THREE,
    lead: 'Площадь трапеции вычисляется по формуле', formula: 'S = \\dfrac{a + b}{2} \\cdot h',
    vars: { S: { tex: 'S' }, a: { tex: 'a' }, b: { tex: 'b' }, h: { tex: 'h' } },
    where: [], whereText: 'где $a$ и $b$ — основания трапеции, $h$ — её высота', order: ['S', 'a', 'b', 'h'], ask: ['S', 'h', 'b'],
    pick: () => {
      const a = R(randInt(2, 25)), b = R(randInt(2, 25)), h = R(randInt(2, 20));
      return { a, b, h, S: divR(mulR(addR(a, b), h), R(2)) };
    },
  },
  inscribedRight: {
    label: 'Радиус вписанной окружности: r = (a + b − c)/2', subtopic: THREE,
    lead: 'Радиус вписанной в прямоугольный треугольник окружности вычисляется по формуле', formula: 'r = \\dfrac{a + b - c}{2}',
    vars: { r: { tex: 'r' }, a: { tex: 'a' }, b: { tex: 'b' }, c: { tex: 'c' } },
    where: [], whereText: 'где $a$ и $b$ — катеты, а $c$ — гипотенуза треугольника', order: ['r', 'a', 'b', 'c'], ask: ['r', 'c', 'b'],
    pick: () => {
      const [x, y, z] = rand(TRIPLES);
      const k = rand([R(1), R(2), R(3), step(1, 2), step(3, 2)]);
      const [a, b] = Math.random() < 0.5 ? [x, y] : [y, x];
      const A = mulR(R(a), k), B = mulR(R(b), k), C = mulR(R(z), k);
      return { a: A, b: B, c: C, r: divR(subR(addR(A, B), C), R(2)) };
    },
  },
  potential: {
    label: 'Потенциальная энергия: E = mgh', subtopic: THREE,
    lead: 'Потенциальная энергия тела (в джоулях) в поле тяготения Земли вблизи её поверхности вычисляется по формуле', formula: 'E = mgh',
    vars: {
      E: { tex: 'E', unitIn: 'в джоулях', unit: 'Дж' },
      m: { tex: 'm', what: 'масса тела', unitIn: 'в килограммах', unit: 'кг' },
      g: { tex: 'g', what: 'ускорение свободного падения', unitIn: 'в м/с²', unit: 'м/с²' },
      h: { tex: 'h', what: 'высота, на которой находится тело', unitIn: 'в метрах', unit: 'м' },
    },
    where: ['m', 'g', 'h'], order: ['E', 'm', 'g', 'h'], ask: ['E', 'm', 'h'],
    pick: () => {
      const g = step(98, 10), m = R(randInt(1, 20)), h = rand([R(randInt(1, 30)), step(randInt(1, 9), 10)]);
      return { g, m, h, E: mulR(mulR(m, g), h) };
    },
  },
  motion: {
    label: 'Путь при равноускоренном движении', subtopic: THREE,
    lead: 'Путь (в метрах), пройденный телом при равноускоренном движении, вычисляется по формуле', formula: 'S = v_0t + \\dfrac{at^2}{2}',
    vars: {
      S: { tex: 'S', unitIn: 'в метрах', unit: 'м' },
      v0: { tex: 'v_0', what: 'начальная скорость', unitIn: 'в м/с', unit: 'м/с' },
      t: { tex: 't', what: 'время движения', unitIn: 'в секундах', unit: 'с' },
      a: { tex: 'a', what: 'ускорение', unitIn: 'в м/с²', unit: 'м/с²' },
    },
    where: ['v0', 't', 'a'], order: ['S', 'v0', 't', 'a'], ask: ['S', 'v0', 'a'],
    pick: () => {
      const v0 = R(randInt(1, 20)), t = R(randInt(2, 12)), a = R(randInt(1, 8));
      return { v0, t, a, S: addR(mulR(v0, t), divR(mulR(a, sq(t)), R(2))) };
    },
  },
  heron: {
    label: 'Формула Герона', subtopic: THREE,
    lead: 'Площадь треугольника со сторонами $a$, $b$, $c$ можно найти по формуле Герона', formula: 'S = \\sqrt{p(p - a)(p - b)(p - c)}',
    vars: { S: { tex: 'S' }, a: { tex: 'a' }, b: { tex: 'b' }, c: { tex: 'c' } },
    where: [], whereText: 'где $p = \\dfrac{a + b + c}{2}$', order: ['S', 'a', 'b', 'c'], ask: ['S'],
    pick: () => {
      const t = heronTriangle(30);
      return t && { a: R(t.a), b: R(t.b), c: R(t.c), S: R(t.S) };
    },
    text: (val, ask, num) => `Найдите площадь треугольника, если длины его сторон равны $${num.a}$, $${num.b}$ и $${num.c}$.`,
  },
  boxSurface: {
    label: 'Площадь поверхности параллелепипеда', subtopic: THREE,
    lead: 'Площадь поверхности прямоугольного параллелепипеда с рёбрами $a$, $b$ и $c$ вычисляется по формуле', formula: 'S = 2(ab + ac + bc)',
    vars: { S: { tex: 'S' }, a: { tex: 'a' }, b: { tex: 'b' }, c: { tex: 'c' } },
    where: [], order: ['S', 'a', 'b', 'c'], ask: ['S', 'c'],
    pick: () => {
      const a = R(randInt(1, 12)), b = R(randInt(1, 12)), c = R(randInt(1, 15));
      return { a, b, c, S: mulR(R(2), addR(addR(mulR(a, b), mulR(a, c)), mulR(b, c))) };
    },
    text: (val, ask, num) => (ask === 'S'
      ? `Найдите площадь поверхности прямоугольного параллелепипеда с рёбрами $${num.a}$, $${num.b}$ и $${num.c}$.`
      : `Найдите ребро $c$, если $a = ${num.a}$, $b = ${num.b}$, а площадь поверхности $S = ${num.S}$.`),
  },
  meanSquare: {
    label: 'Среднее квадратичное трёх чисел', subtopic: THREE,
    lead: 'Среднее квадратичное трёх чисел $a$, $b$ и $c$ вычисляется по формуле', formula: 'q = \\sqrt{\\dfrac{a^2 + b^2 + c^2}{3}}',
    vars: { q: { tex: 'q' } }, where: [], order: ['q'], ask: ['q'],
    pick: () => {
      const q = randInt(2, 12);
      const a = randInt(1, 2 * q), b = randInt(1, 2 * q);
      const rest = 3 * q * q - a * a - b * b; // квадрат третьего числа
      if (rest <= 0 || a === b) return null;
      return { q: R(q), list: shuffled([String(a), String(b), rootTex(rest)]) };
    },
    text: val => `Найдите среднее квадратичное чисел $${val.list[0]}$, $${val.list[1]}$ и $${val.list[2]}$.`,
  },
  meanGeometric: {
    label: 'Среднее геометрическое трёх чисел', subtopic: THREE,
    lead: 'Среднее геометрическое трёх чисел $a$, $b$ и $c$ вычисляется по формуле', formula: 'g = \\sqrt[3]{abc}',
    vars: { g: { tex: 'g' } }, where: [], order: ['g'], ask: ['g'],
    pick: () => {
      // abc = g³: раскладываем куб g³ на три множителя, не равных между собой
      const g = randInt(2, 12), cube = g ** 3;
      const divisors = Array.from({ length: cube }, (_, i) => i + 1).filter(d => cube % d === 0);
      const a = rand(divisors), rest = cube / a;
      const b = rand(divisors.filter(d => rest % d === 0)), c = rest / b;
      if (new Set([a, b, c]).size < 3 || Math.max(a, b, c) > 300 || g < 3) return null;
      return { g: R(g), list: [a, b, c].sort((x, y) => x - y).map(String) };
    },
    text: val => `Вычислите среднее геометрическое чисел $${val.list[0]}$, $${val.list[1]}$ и $${val.list[2]}$.`,
  },
  meanHarmonic: {
    label: 'Среднее гармоническое трёх чисел', subtopic: THREE,
    lead: 'Среднее гармоническое трёх чисел $a$, $b$ и $c$ вычисляется по формуле', formula: 'h = \\left(\\dfrac{\\frac{1}{a} + \\frac{1}{b} + \\frac{1}{c}}{3}\\right)^{-1}',
    vars: { h: { tex: 'h' } }, where: [], order: ['h'], ask: ['h'],
    pick: () => {
      // сумма обратных величин такая, что 3/сумма — конечная десятичная
      const sum = rand([6, 8, 10, 12, 15, 16, 20, 24, 25, 30, 32, 40, 48, 50, 60, 75]);
      const first = randInt(1, Math.min(30, sum - 3)), second = randInt(1, Math.min(30, sum - first - 1));
      const ns = [first, second, sum - first - second];
      if (new Set(ns).size < 3 || ns[2] > 30) return null;
      const h = rat(3, sum);
      return { h, list: ns.map(n => (n === 1 ? '1' : `\\frac{1}{${n}}`)) };
    },
    text: val => `Найдите среднее гармоническое чисел $${val.list[0]}$, $${val.list[1]}$ и $${val.list[2]}$.`,
  },
  cosLaw: {
    label: 'Теорема косинусов: найти cos γ', subtopic: THREE,
    lead: 'Теорему косинусов можно записать в виде', formula: '\\cos\\gamma = \\dfrac{a^2 + b^2 - c^2}{2ab}',
    vars: { cos: { tex: '\\cos\\gamma' }, a: { tex: 'a' }, b: { tex: 'b' }, c: { tex: 'c' } },
    where: [], whereText: 'где $a$, $b$ и $c$ — стороны треугольника, а $\\gamma$ — угол между сторонами $a$ и $b$', order: ['cos', 'a', 'b', 'c'], ask: ['cos'], signed: true,
    pick: () => {
      // угол γ — между a и b, против стороны c
      const cosOf = (a, b, c) => rat(a * a + b * b - c * c, 2 * a * b);
      const { a, b, c } = orientedTriple('cos', 20, (x, y, z) => { const v = cosOf(x, y, z); return v.n !== 0 && (decimalDigits(v) ?? 9) <= 2; });
      return { a: R(a), b: R(b), c: R(c), cos: cosOf(a, b, c) };
    },
  },

  // ── Больше переменных ──
  circumS: {
    label: 'Площадь треугольника: S = abc/(4R)', subtopic: MANY,
    lead: 'Площадь треугольника можно вычислить по формуле', formula: 'S = \\dfrac{abc}{4R}',
    vars: { S: { tex: 'S' }, a: { tex: 'a' }, b: { tex: 'b' }, c: { tex: 'c' }, R: { tex: 'R', show: fracTex } },
    where: [], whereText: 'где $a$, $b$ и $c$ — стороны треугольника, а $R$ — радиус окружности, описанной около этого треугольника', order: ['S', 'a', 'b', 'c', 'R'], ask: ['S', 'R'],
    pick: () => {
      const t = heronTriangle(30);
      if (!t) return null;
      const S = R(t.S);
      return { a: R(t.a), b: R(t.b), c: R(t.c), S, R: divR(R(t.a * t.b * t.c), mulR(R(4), S)) };
    },
  },
  inscribedS: {
    label: 'Площадь треугольника: S = (a + b + c)r/2', subtopic: MANY,
    lead: 'Площадь треугольника можно вычислить по формуле', formula: 'S = \\dfrac{(a + b + c)r}{2}',
    vars: { S: { tex: 'S' }, a: { tex: 'a' }, b: { tex: 'b' }, c: { tex: 'c' }, r: { tex: 'r', show: fracTex } },
    where: [], whereText: 'где $a$, $b$, $c$ — длины сторон треугольника, $r$ — радиус вписанной окружности', order: ['S', 'a', 'b', 'c', 'r'], ask: ['S', 'c', 'r'],
    pick: () => {
      const t = heronTriangle(30);
      if (!t) return null;
      const S = R(t.S);
      return { a: R(t.a), b: R(t.b), c: R(t.c), S, r: divR(mulR(R(2), S), R(t.a + t.b + t.c)) };
    },
  },
  median: {
    label: 'Длина медианы треугольника', subtopic: MANY,
    lead: 'Длина медианы $m_c$, проведённой к стороне $c$ треугольника со сторонами $a$, $b$ и $c$, вычисляется по формуле', formula: 'm_c = \\dfrac{\\sqrt{2a^2 + 2b^2 - c^2}}{2}',
    vars: { m: { tex: 'm_c' }, a: { tex: 'a' }, b: { tex: 'b' }, c: { tex: 'c' } },
    where: [], order: ['m', 'a', 'b', 'c'], ask: ['m'],
    pick: () => {
      const rootOf = (a, b, c) => isqrt(2 * a * a + 2 * b * b - c * c);
      const { a, b, c } = orientedTriple('median', 30, (x, y, z) => rootOf(x, y, z) > 0);
      return { a: R(a), b: R(b), c: R(c), m: rat(rootOf(a, b, c), 2) };
    },
    text: (val, ask, num) => `Найдите длину медианы $m_c$, если $a = ${num.a}$, $b = ${num.b}$ и $c = ${num.c}$.`,
  },
  bisector: {
    label: 'Длина биссектрисы треугольника', subtopic: MANY,
    lead: 'Длина биссектрисы $l_c$, проведённой к стороне $c$ треугольника со сторонами $a$, $b$ и $c$, вычисляется по формуле', formula: 'l_c = \\sqrt{ab\\left(1 - \\dfrac{c^2}{(a + b)^2}\\right)}',
    vars: { l: { tex: 'l_c' }, a: { tex: 'a' }, b: { tex: 'b' }, c: { tex: 'c' } },
    where: [], order: ['l', 'a', 'b', 'c'], ask: ['l'],
    pick: () => {
      const bis = (a, b, c) => sqrtR(mulR(R(a * b), subR(R(1), rat(c * c, (a + b) ** 2))));
      const { a, b, c } = orientedTriple('bisector', 40, (x, y, z) => { const l = bis(x, y, z); return l && (decimalDigits(l) ?? 9) <= 2; });
      return { a: R(a), b: R(b), c: R(c), l: bis(a, b, c) };
    },
    text: (val, ask, num) => `Найдите длину биссектрисы $l_c$, если $a = ${num.a}$, $b = ${num.b}$ и $c = ${num.c}$.`,
  },
};

/** Запись положительного целого x как квадрата: 9 → «3», 8 → «2\sqrt{2}», 7 → «\sqrt{7}». */
function rootTex(x) {
  let outer = 1, inner = x;
  for (let k = 2; k * k <= inner; k++) while (inner % (k * k) === 0) { inner /= k * k; outer *= k; }
  if (inner === 1) return String(outer);
  return outer === 1 ? `\\sqrt{${inner}}` : `${outer}\\sqrt{${inner}}`;
}

// ─── Сборка условия ─────────────────────────────────────────────────────────

const joinList = (items, last = ' и ') => (items.length < 2 ? items.join('')
  : `${items.slice(0, -1).join(', ')}${last}${items[items.length - 1]}`);

function valueTex(spec, value) {
  if (spec.show) return spec.show(value);
  const digits = decimalDigits(value);
  return digits === null || digits > MAX_GIVEN_DIGITS ? null : decTex(value);
}

function whereClause(def) {
  if (def.whereText) return `, ${def.whereText}`;
  if (!def.where.length) return '';
  const parts = def.where.map(key => {
    const v = def.vars[key];
    return `$${v.tex}$ — ${v.what}${v.unitIn ? ` (${v.unitIn})` : ''}`;
  });
  return `, где ${joinList(parts, ', а ')}`;
}

function buildStatement(type, def, values, ask) {
  const num = {};
  for (const key of [...def.order, ...(def.constants || [])]) {
    if (key === ask || values[key] === undefined) continue;
    const tex = valueTex(def.vars[key], values[key]);
    if (tex === null) return null;
    num[key] = tex;
  }
  let formula = def.formula;
  let lead = def.lead;
  for (const key of def.constants || []) {
    formula = formula.replace(new RegExp(`\\b${key}\\b`, 'g'), num[key]);
    lead = lead.replaceAll(`$${key}$`, `$${num[key]}$`);
  }
  const intro = `${lead} $${formula}$${whereClause(def)}.`;
  if (def.text) return `${intro} ${def.text(values, ask, num)}`;
  const target = def.vars[ask];
  const askText = `$${target.tex}$${target.unitIn ? ` (${target.unitIn})` : ''}`;
  const givens = def.order.filter(key => key !== ask).map(key => {
    const v = def.vars[key];
    return `$${v.tex} = ${num[key]}$${v.unit ? ` ${v.unit}` : ''}`;
  });
  return `${intro} Пользуясь этой формулой, найдите ${askText}, если ${joinList(givens)}.`;
}

const answerOf = value => {
  const digits = decimalDigits(value);
  if (digits === null || digits > MAX_ANSWER_DIGITS) return null;
  return decTex(value).replace('{,}', ',');
};

/** Одно задание типа или null (числа не подошли — генератор попробует ещё). */
export function makeFormulaTask(type, askWanted) {
  for (let attempt = 0; attempt < 40; attempt++) {
    const task = tryFormulaTask(type, askWanted);
    if (task) return task;
  }
  return null;
}

function tryFormulaTask(type, askWanted) {
  const def = FORMULAS[type];
  const ask = askWanted || rand(def.ask);
  const values = def.pick(ask);
  if (!values) return null;
  const answerValue = values[ask];
  if (!answerValue) return null;
  const numeric = Object.entries(values).filter(([, v]) => v && typeof v === 'object' && 'n' in v);
  if (!def.signed && numeric.some(([, v]) => v.n <= 0)) return null;
  if (numeric.some(([, v]) => Math.abs(toNum(v)) > 1e6)) return null;
  const answer = answerOf(answerValue);
  if (answer === null) return null;
  const statement_md = buildStatement(type, def, values, ask);
  if (!statement_md) return null;
  return {
    statement_md, answer, ask,
    modelKey: JSON.stringify([type, ask, numeric.map(([k, v]) => `${k}=${v.n}/${v.d}`), values.list]),
  };
}

export const EGE_BASE_4_TYPES = Object.fromEntries(
  Object.entries(FORMULAS).map(([type, { label, subtopic, maxTasks }]) => [type, { label, subtopic, maxTasks }]),
);
export const FORMULA_CALC_LABELS = Object.fromEntries(
  Object.entries(FORMULAS).map(([type, { label }]) => [type, label]),
);
export const FORMULA_CALC_GROUPS = [
  { label: 'Одна и две переменные', subtopic: ONE_TWO },
  { label: 'Три переменные', subtopic: THREE },
  { label: 'Больше переменных', subtopic: MANY },
].map(({ label, subtopic }) => ({
  label, keys: Object.keys(FORMULAS).filter(type => FORMULAS[type].subtopic === subtopic),
}));

/** Какие величины тип спрашивает (для тестов и подписей). */
export const formulaAsks = type => [...FORMULAS[type].ask];

export function generateEgeBase4Task(type, usedModels, usedStatements) {
  return generateUniqueTextTask(() => makeFormulaTask(type), FORMULAS[type].label, usedModels, usedStatements);
}

export function generateFormulaCalcVariants(settings) {
  return generateTextTaskVariants(settings, EGE_BASE_4_TYPES, generateEgeBase4Task);
}
