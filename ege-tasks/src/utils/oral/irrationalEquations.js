import { answerTex, rand, randInt, rat } from './kit';
import { linTex } from './logexp';

export const IRRATIONAL_INSTRUCTION = 'Решите уравнения:';

const root = (degree, radicand) => degree === 2
  ? String.raw`\sqrt{${radicand}}`
  : String.raw`\sqrt[${degree}]{${radicand}}`;
const shift = (h) => linTex(1, -h);
const center = () => randInt(-12, 12);
const SLOPES = [-5, -4, -2, -1, 1, 2, 4, 5];
const slope = () => rand(SLOPES);
const nonzero = (limit) => rand([-1, 1]) * randInt(1, limit);
const even = (degree) => degree % 2 === 0;
const signed = (n) => n < 0 ? ` - ${-n}` : ` + ${n}`;

// Все модели ниже дают целые или полуцелые корни. Списки сортируются и
// дедуплицируются одинаково для ключа и вариантов A/B/C/D.
function answer(roots) {
  return [...new Set(roots)].sort((a, b) => a - b)
    .map(x => answerTex(rat(2 * x, 2))).join(';\\; ') || '\\varnothing';
}

function equation(exprLatex, roots, candidates = []) {
  const resultLatex = answer(roots);
  const [first = 0, second] = roots;
  const alternatives = [
    ...candidates,
    ...(roots.length > 1 ? [[first], [second], []] : []),
    [first + 1], [first - 1], [first + 2],
  ];
  return {
    exprLatex,
    resultLatex,
    varLatex: 'x',
    instruction: 'Решите уравнение:',
    mistakes: [...new Set(alternatives.map(answer))].filter(value => value !== resultLatex).slice(0, 3),
  };
}

// ax+b = k^n. Отрицательное k допустимо только для нечётной степени.
function constant(degree, isolated = false) {
  const a = slope();
  const h = center() + (a % 2 === 0 ? rand([0, 0.5]) : 0);
  const k = even(degree) ? randInt(0, degree === 2 ? 9 : 3) : randInt(-3, 3);
  const b = k ** degree - a * h;
  const radical = root(degree, linTex(a, b));
  const multiplier = isolated ? randInt(2, 5) : 1;
  const offset = isolated ? nonzero(9) : 0;
  const left = isolated ? `${multiplier}${radical}${signed(offset)}` : radical;
  return equation(`${left} = ${multiplier * k + offset}`, [h]);
}

// Корни одной степени равны тогда, когда равны подкоренные выражения.
// В чётном случае их общее значение в точке h заведомо неотрицательно.
function equalRoots(degree) {
  const h = center();
  const a = slope();
  const b = rand(SLOPES.filter(value => value !== a));
  const value = even(degree) ? randInt(0, 20) : randInt(-20, 20);
  const left = root(degree, linTex(a, value - a * h));
  const right = root(degree, linTex(b, value - b * h));
  return equation(`${left} = ${right}`, [h]);
}

// y = x-h. Разность y² и A = (q-p)y+pq равна (y+p)(y-q).
// Условие y ≥ 0 отсекает y = -p в каждой из трёх записей.
function filteredCandidate(form) {
  const h = center();
  const p = randInt(1, 6);
  const q = randInt(1, 6);
  const positive = q >= p ? q + 1 : q;
  const y = shift(h);
  const a = positive - p;
  const radicand = linTex(a, p * positive - a * h);
  const square = h === 0 ? 'x^2' : `(${y})^2`;
  const expressions = {
    sign: `${root(2, radicand)} = ${y}`,
    sameDegree: `${root(2, `${radicand} - ${square} + ${y}`)} = ${root(2, y)}`,
    mixedDegree: `${root(2, y)} = ${root(4, radicand)}`,
  };
  return equation(expressions[form], [h + positive], [[h - p], [h - p, h + positive], []]);
}

// ОДЗ x ≥ h, правая часть h-x+offset ≤ 0. При offset = 0 обе
// части обращаются в ноль на границе, при offset < 0 решений нет.
function domainAndSign() {
  const h = center();
  const a = randInt(1, 7);
  const offset = -randInt(0, 3);
  return equation(`${root(2, linTex(a, -a * h))} = ${linTex(-1, h + offset)}`,
    offset === 0 ? [h] : [], [[h], [h + offset], []]);
}

function product(degree) {
  const h = center();
  const r = h + nonzero(7);
  const a = slope();
  const radical = root(degree, linTex(a, -a * h));
  const roots = !even(degree) || a * (r - h) >= 0 ? [h, r] : [h];
  return equation(`(${shift(r)})${radical} = 0`, roots, [[r], [h, r], []]);
}

// Нуль числителя x=h учитывается только при ненулевом знаменателе.
function quotient() {
  const degree = rand([2, 3, 4, 5]);
  const h = center();
  const r = h + randInt(-2, 2);
  const a = slope();
  const numerator = root(degree, linTex(a, -a * h));
  return equation(String.raw`\dfrac{${numerator}}{${shift(r)}} = 0`, h === r ? [] : [h], [[r], [h], []]);
}

// u² + v² = p² + q². Сумма или разность фиксирует uv, поэтому
// для суммы допустимы обе перестановки u,v, для разности только одна.
function twoRadicals(sum) {
  const h = center();
  const q = randInt(0, 5);
  const p = q + randInt(1, 4);
  const u = root(2, linTex(1, p ** 2 - h));
  const v = root(2, linTex(-1, q ** 2 + h));
  const swapped = h + q ** 2 - p ** 2;
  return sum
    ? equation(`${u} + ${v} = ${p + q}`, [h, swapped])
    : equation(`${u} - ${v} = ${p - q}`, [h], [[swapped], [swapped, h], []]);
}

// t = √A ≥ 0. A + (q-p)√A = pq даёт (t-p)(t+q) = 0.
function substitution() {
  const h = center();
  const a = rand([-2, -1, 1, 2]);
  const p = randInt(1, 7);
  const q = randInt(1, 7);
  const negativeMagnitude = q >= p ? q + 1 : q;
  const coefficient = negativeMagnitude - p;
  const b = p ** 2 - a * h;
  const term = Math.abs(coefficient) === 1 ? '' : Math.abs(coefficient);
  const A = linTex(a, b);
  const extra = h + (negativeMagnitude ** 2 - p ** 2) / a;
  return equation(`${A} ${coefficient > 0 ? '+' : '-'} ${term}${root(2, A)} = ${p * negativeMagnitude}`,
    [h], [[extra], [h, extra], []]);
}

// Разность подкоренных постоянна. Сопряжённое даёт u+v=p+q,
// исходная разность даёт u-v=p-q, откуда u=p и v=q.
function conjugate() {
  const h = center();
  const a = slope();
  const q = randInt(1, 6);
  const p = q + randInt(1, 4);
  const u = root(2, linTex(a, p ** 2 - a * h));
  const v = root(2, linTex(a, q ** 2 - a * h));
  return equation(`${u} - ${v} = ${p - q}`, [h]);
}

export const IRRATIONAL_GENERATORS = {
  squareConstant: () => constant(2),
  isolateSquare: () => constant(2, true),
  equalSquare: () => equalRoots(2),
  cubeConstant: () => constant(3),
  fourthConstant: () => constant(4),
  sixthConstant: () => constant(6),
  higherOdd: () => constant(rand([5, 7])),
  equalHigher: () => equalRoots(rand([3, 4, 5, 6, 7])),
  mixedDegree: () => filteredCandidate('mixedDegree'),
  squareLinear: () => filteredCandidate('sign'),
  equalWithDomain: () => filteredCandidate('sameDegree'),
  domainAndSign,
  productEven: () => product(rand([2, 4, 6])),
  productOdd: () => product(rand([3, 5, 7])),
  quotient,
  sumRadicals: () => twoRadicals(true),
  diffRadicals: () => twoRadicals(false),
  substitution,
  conjugate,
};

export const IRRATIONAL_LABELS = {
  squareConstant: 'Квадратный корень равен числу',
  isolateSquare: 'Сначала выделить квадратный корень',
  equalSquare: 'Равенство квадратных корней',
  cubeConstant: 'Кубический корень равен числу',
  fourthConstant: 'Корень 4-й степени равен числу',
  sixthConstant: 'Корень 6-й степени равен числу',
  higherOdd: 'Корень 5-й или 7-й степени',
  equalHigher: 'Равенство корней одной высшей степени',
  mixedDegree: 'Корни разных степеней',
  squareLinear: 'Корень равен выражению: проверка знака',
  equalWithDomain: 'Равенство корней с отбором по ОДЗ',
  domainAndSign: 'ОДЗ и знаки обеих частей',
  productEven: 'Произведение с корнем чётной степени',
  productOdd: 'Произведение с корнем нечётной степени',
  quotient: 'Корень в числителе: исключить нуль знаменателя',
  sumRadicals: 'Сумма двух корней: двойная замена',
  diffRadicals: 'Разность двух корней: возведение в квадрат',
  substitution: 'Замена переменной',
  conjugate: 'Умножение на сопряжённое',
};

export const IRRATIONAL_GROUPS = [
  { label: 'Короткие уравнения с квадратными корнями', keys: ['squareConstant', 'isolateSquare', 'equalSquare'] },
  { label: 'Корни высших степеней', keys: ['cubeConstant', 'fourthConstant', 'sixthConstant', 'higherOdd', 'equalHigher', 'mixedDegree'] },
  { label: 'ОДЗ и проверка корней', keys: ['squareLinear', 'equalWithDomain', 'domainAndSign', 'productEven', 'productOdd', 'quotient'] },
  { label: 'Профильная тренировка: приёмы', keys: ['sumRadicals', 'diffRadicals', 'substitution', 'conjugate'] },
];

export const IRRATIONAL_EXAM = {
  squareConstant: ['Б17', 'П7'],
};
