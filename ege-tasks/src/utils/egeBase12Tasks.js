// ЕГЭ база №12 «Планиметрия»: треугольники, четырёхугольники, окружность,
// многоугольники — сюжеты банка «Решу». Числа берутся из пифагоровых троек и
// табличных углов, поэтому ответ точный (целое или конечная десятичная).
// Сторож — __tests__/egeBase12Tasks.test.js: пересчитывает ответ по числам
// НАПЕЧАТАННОГО условия своими формулами.
import { gcd, rand, randInt } from './linearExpr';
import { fmt } from './egeBase15Tasks';
import { generateTextTaskVariants, generateUniqueTextTask } from './textTaskGeneration';

const TRI = 'Треугольники и их элементы';
const QUAD = 'Четырёхугольники и их элементы';
const CIRC = 'Окружность';
const POLY = 'Многоугольники';

const PRIMITIVE = [[3, 4, 5], [5, 12, 13], [8, 15, 17], [7, 24, 25], [20, 21, 29], [9, 40, 41], [12, 35, 37]];
/** Пифагорова тройка (a < b < c), умноженная на k: длины не больше max. */
function triple(max = 60, { finiteRatios = false } = {}) {
  const pool = finiteRatios ? [[3, 4, 5], [7, 24, 25]] : PRIMITIVE;
  for (let i = 0; i < 50; i++) {
    const [a, b, c] = rand(pool), k = randInt(1, 8);
    if (c * k <= max) return [a * k, b * k, c * k];
  }
  return [3, 4, 5];
}
const isInt = x => Math.abs(x - Math.round(x)) < 1e-9;
const dec = x => fmt(Math.round(x * 1e6) / 1e6);
/** √n в записи LaTeX (без долларов): 41 → «\sqrt{41}», 8 → «2\sqrt{2}», 9 → «3». */
function rootTex(n) {
  let outer = 1, inner = n;
  for (let k = 2; k * k <= inner; k++) while (inner % (k * k) === 0) { inner /= k * k; outer *= k; }
  if (inner === 1) return String(outer);
  return `${outer === 1 ? '' : outer}\\sqrt{${inner}}`;
}

function answerOf(value) {
  const rounded = Math.round(value * 100) / 100;
  if (Math.abs(rounded - value) > 1e-9 || value <= 0) return null;
  return String(rounded).replace('.', ',');
}
function task(type, params, value, text, fig = null) {
  const answer = answerOf(value);
  if (answer === null) return null;
  return { statement_md: fig ? `${text}\n\n${fig}` : text, answer, modelKey: JSON.stringify([type, params]) };
}

// ── Чертежи (```planim): фигура по настоящим размерам, буквы — как в
// условии (лишние скрыты), данные подписаны, искомое — «?».
// 🚨 Подпись — только число из условия: ответ на чертеже не печатается.
const crd = x => String(Math.round(x * 1000) / 1000).replace('.', ',');
const lbl = v => (typeof v === 'number' ? fmt(Math.round(v * 1e6) / 1e6) : v);
const rad = d => d * Math.PI / 180;
const onCircle = (R, deg) => [R * Math.cos(rad(deg)), R * Math.sin(rad(deg))];
/** Подпись отрезка: число из условия или «?» (v = null). */
const len = (seg, v) => `длина ${seg} ${v === null ? '?' : lbl(v)}`;
/** Угол с одной дугой: величина из условия или «?». */
const ang = (name, v) => `угол ${name} 1 ${v === null ? '?' : lbl(v)}`;
/** Схема, а не масштаб: катеты в отношении не больше max (подписи — настоящие числа). */
const tame = (a, b, max = 2.4) => (b > max * a ? [a, max * a] : a > max * b ? [max * b, b] : [a, b]);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
function figure(points, cmds, hide = '') {
  return [
    '```planim',
    ...Object.entries(points).map(([k, [x, y]]) => `${k} = (${crd(x)}; ${crd(y)})`),
    ...cmds.filter(Boolean),
    ...(hide ? [`скрыть ${hide}`] : []),
    '```',
  ].join('\n');
}
const DEG = ' Ответ дайте в градусах.';

// ── Треугольники ──
const TRIG = { sin: 'sin', cos: 'cos', tg: 'tg' };
function rightTrig() {
  const [a, b, c] = triple(60, { finiteRatios: true });
  const [BC, AC] = Math.random() < 0.5 ? [a, b] : [b, a];
  const fn = rand(['sin', 'cos', 'tg']), at = rand(['A', 'B']);
  // против A лежит BC, против B — AC
  const opp = at === 'A' ? BC : AC, adj = at === 'A' ? AC : BC;
  const value = fn === 'sin' ? opp / c : fn === 'cos' ? adj / c : opp / adj;
  const givenHyp = Math.random() < 0.5;
  const data = givenHyp
    ? `гипотенуза $AB = ${c}$, катет $${at === 'A' ? 'AC' : 'BC'} = ${adj}$`
    : `катеты $BC = ${BC}$ и $AC = ${AC}$`;
  const [ax, by] = tame(AC, BC);
  const fig = figure({ A: [ax, 0], B: [0, by], C: [0, 0] }, [
    'многоугольник ABC', 'прямой угол ACB', `угол ${at === 'A' ? 'CAB' : 'CBA'}`,
    ...(givenHyp ? [len('AB', c), len(at === 'A' ? 'AC' : 'BC', adj)] : [len('BC', BC), len('AC', AC)]),
  ]);
  return task('rightTrig', [BC, AC, fn, at, givenHyp], value,
    `В прямоугольном треугольнике $ABC$ с прямым углом $C$ ${data}. Найдите $\\${TRIG[fn] === 'tg' ? 'operatorname{tg}' : fn} ${at}$.`, fig);
}

function rightByTrig() {
  const [p, q, r] = rand([[3, 4, 5], [7, 24, 25]]), k = randInt(1, 6);
  const [BC, AC, AB] = Math.random() < 0.5 ? [p * k, q * k, r * k] : [q * k, p * k, r * k];
  const mode = rand(['cos', 'sin', 'tg']);
  const [ax, by] = tame(AC, BC);
  const fig = (given, asked) => figure({ A: [ax, 0], B: [0, by], C: [0, 0] },
    ['многоугольник ABC', 'прямой угол ACB', 'угол CAB', given, len(asked, null)]);
  if (mode === 'cos') return task('rightByTrig', [BC, AC, 'cos'], AB, `В треугольнике $ABC$ угол $C$ равен $90^\\circ$, $\\cos A = ${dec(AC / AB).replace(',', '{,}')}$, $AC = ${AC}$. Найдите $AB$.`, fig(len('AC', AC), 'AB'));
  if (mode === 'sin') return task('rightByTrig', [BC, AC, 'sin'], BC, `В треугольнике $ABC$ угол $C$ равен $90^\\circ$, $\\sin A = ${dec(BC / AB).replace(',', '{,}')}$, $AB = ${AB}$. Найдите $BC$.`, fig(len('AB', AB), 'BC'));
  if (!isInt(BC / AC * 100)) return null;
  return task('rightByTrig', [BC, AC, 'tg'], AC, `В треугольнике $ABC$ угол $C$ равен $90^\\circ$, $\\operatorname{tg} A = ${dec(BC / AC).replace(',', '{,}')}$, $BC = ${BC}$. Найдите $AC$.`, fig(len('BC', BC), 'AC'));
}

function heightSegment() {
  const [p, q, r] = rand([[3, 4, 5], [7, 24, 25]]), k = randInt(1, 6);
  const AC = (Math.random() < 0.5 ? p : q) * k, AB = r * k, cosA = AC / AB;
  const [ax, by] = tame(AC, Math.sqrt(AB * AB - AC * AC));
  const fig = figure({ A: [ax, 0], B: [0, by], C: [0, 0] },
    ['многоугольник ABC', 'прямой угол ACB', 'H = высота C AB', 'угол CAB', len('AC', AC), len('AH', null)]);
  return task('heightSegment', [AC, AB], AC * cosA,
    `В треугольнике $ABC$ угол $ACB$ равен $90^\\circ$, $\\cos A = ${dec(cosA).replace(',', '{,}')}$, $AC = ${AC}$. Отрезок $CH$ — высота треугольника $ABC$. Найдите длину отрезка $AH$.`, fig);
}

function exterior30() {
  const leg = randInt(3, 40), ext = rand([150, 120]);
  // внешний 150° при B → угол B = 30°, катет против него AC = гипотенуза/2;
  // внешний 120° при A → угол A = 60°, угол B = 30°, катет AC — против B
  const at = ext === 150 ? 'B' : 'A';
  // угол B = 30°, угол A = 60°; E — на продолжении стороны (буква скрыта)
  const s3 = Math.sqrt(3);
  const extra = at === 'B'
    ? { E: [leg * s3 + leg * 0.8, 0], cmds: ['BE', ang('ABE', 150)] }
    : { E: [0, leg * 1.8], cmds: ['AE', ang('BAE', 120)] };
  const fig = figure({ A: [0, leg], B: [leg * s3, 0], C: [0, 0], E: extra.E },
    ['многоугольник ABC', 'прямой угол ACB', ...extra.cmds, len('AC', leg), len('AB', null)], 'E');
  return task('exterior30', [leg, ext], 2 * leg,
    `В прямоугольном треугольнике $ABC$ с прямым углом $C$ внешний угол при вершине $${at}$ равен $${ext}^\\circ$. Катет $AC = ${leg}$. Найдите гипотенузу $AB$.`, fig);
}

function isoscelesArea() {
  const [a, b, c] = triple(60);
  const [half, h] = Math.random() < 0.5 ? [a, b] : [b, a];
  const ask = rand(['area', 'height']);
  const [hx, hy] = tame(half, h);
  const fig = figure({ A: [0, 0], B: [hx, hy], C: [2 * hx, 0] }, [
    'многоугольник ABC', len('AB', c), len('BC', c), len('AC', 2 * half),
    ask === 'height' ? 'M = медиана B AC' : null, ask === 'height' ? len('BM', null) : null,
  ]);
  return task('isoscelesArea', [half, h, c, ask], ask === 'area' ? half * h : h,
    `В треугольнике $ABC$ известно, что $AB = BC = ${c}$, $AC = ${2 * half}$. Найдите ${ask === 'area' ? 'площадь треугольника $ABC$' : 'длину медианы $BM$'}.`, fig);
}

function isoscelesMedianArea() {
  const [a, b, c] = triple(50);
  const [h, half] = Math.random() < 0.5 ? [a, b] : [b, a];
  const [hx, hy] = tame(half, h);
  const fig = figure({ A: [0, 0], B: [hx, hy], C: [2 * hx, 0] },
    ['многоугольник ABC', 'M = медиана B AC', 'равны AB BC', len('BM', h), len('AB', null)]);
  return task('isoscelesMedianArea', [h, half], c,
    `В равнобедренном треугольнике $ABC$ с основанием $AC$ медиана $BM = ${h}$, а площадь равна $${h * half}$. Найдите сторону $AB$.`, fig);
}

/** Пары сторон с углом 60° или 120° между ними и целой третьей стороной. */
const COSINE_PAIRS = (() => {
  const out = [];
  for (let a = 2; a <= 25; a++) for (let b = a + 1; b <= 30; b++) {
    for (const angle of [60, 120]) {
      const c2 = a * a + b * b + (angle === 60 ? -a * b : a * b);
      const c = Math.round(Math.sqrt(c2));
      if (c * c === c2 && gcd(gcd(a, b), c) <= 2) out.push([a, b, c, angle]);
    }
  }
  return out;
})();
function cosineLaw() {
  const [a, b, c, angle] = rand(COSINE_PAIRS);
  // при угле C = 60° внешний угол при C равен 120°, и наоборот
  const fig = figure({ A: [a, 0], B: onCircle(b, angle), C: [0, 0], E: [-0.6 * Math.max(a, b), 0] },
    ['многоугольник ABC', 'CE', ang('BCE', 180 - angle), len('AC', a), len('BC', b), len('AB', null)], 'E');
  return task('cosineLaw', [a, b, angle], c,
    `В треугольнике $ABC$ стороны $AC = ${a}$ и $BC = ${b}$, внешний угол при вершине $C$, смежный с углом $ACB$, равен $${180 - angle}^\\circ$. Найдите $AB$.`, fig);
}

function bisectorAngles() {
  const A = 2 * randInt(10, 40), B = randInt(20, 120), C = 180 - A - B;
  if (C <= 5) return null;
  // по теореме синусов: AC ~ sin B, AB ~ sin C
  const fig = figure({ A: [0, 0], B: onCircle(10 * Math.sin(rad(C)), A), C: [10 * Math.sin(rad(B)), 0] }, [
    'многоугольник ABC', 'L = биссектриса BAC', 'угол BAL 2', 'угол LAC 2',
    ang('ALC', A / 2 + B), ang('ABC', B), ang('ACB', null),
  ]);
  return task('bisectorAngles', [A, B], C,
    `В треугольнике $ABC$ проведена биссектриса $AL$, угол $ALC$ равен $${A / 2 + B}^\\circ$, угол $ABC$ равен $${B}^\\circ$. Найдите угол $ACB$.${DEG}`, fig);
}

function heightBisector() {
  const small = randInt(4, 44), big = 90 - small;
  if (small === big) return null;
  const bigD = 90 - clamp(small, 22, 40);
  const fig = figure({ A: [0, 0], B: [10, 0], C: onCircle(10 * Math.cos(rad(bigD)), bigD) }, [
    'многоугольник ABC', 'прямой угол ACB', 'H = высота C AB', 'L = биссектриса ACB',
    ang('CAB', big), ang('CBA', small), ang('HCL', null),
  ], 'ABCHL');
  return task('heightBisector', [small], (big - small) / 2,
    `Острые углы прямоугольного треугольника равны $${big}^\\circ$ и $${small}^\\circ$. Найдите угол между высотой и биссектрисой, проведёнными из вершины прямого угла.${DEG}`, fig);
}

function midline() {
  const [a, b, c] = triple(60);
  const [h, half] = Math.random() < 0.5 ? [a, b] : [b, a];
  const [hx, hy] = tame(half, h);
  const fig = figure({ A: [0, 0], B: [hx, hy], C: [2 * hx, 0] }, [
    'многоугольник ABC', 'K = медиана B AC', 'M = середина AB', 'N = середина BC', 'MN',
    len('BK', h), len('BC', c), len('MN', null),
  ]);
  return task('midline', [h, half, c], half,
    `В равнобедренном треугольнике $ABC$ с основанием $AC$ медиана $BK = ${h}$, боковая сторона $BC = ${c}$. Найдите длину средней линии $MN$, параллельной основанию.`, fig);
}

function areaRatioMedian() {
  const q = randInt(2, 6), p = randInt(1, q - 1), S = randInt(1, 12);
  if (gcd(p, q) !== 1) return null;
  // S(AMK) = AK/AB · S(ABM) = p/q · S(ABC)/2
  const fig = figure({ A: [0, 0], B: [3, 5], C: [9, 0] },
    ['многоугольник ABC', 'M = медиана B AC', `K на AB ${p}:${q - p}`, 'KM', 'заливка AMK']);
  return task('areaRatioMedian', [p, q, S], S * 2 * q / p,
    `В треугольнике $ABC$ проведена медиана $BM$, на стороне $AB$ взята точка $K$ так, что $AK = \\frac{${p}}{${q}}AB$. Площадь треугольника $AMK$ равна $${S}$. Найдите площадь треугольника $ABC$.`, fig);
}

function rightAreaRoot() {
  const a = randInt(2, 12), b = randInt(a + 1, 15), c2 = a * a + b * b;
  if (Number.isInteger(Math.sqrt(c2))) return null;
  const [ax, by] = tame(b, a);
  const fig = figure({ A: [ax, 0], B: [0, by], C: [0, 0] },
    ['многоугольник ABC', 'прямой угол ACB', len('AB', rootTex(c2)), len('BC', a)], 'ABC');
  return task('rightAreaRoot', [a, b], a * b / 2,
    `Найдите площадь прямоугольного треугольника, если его гипотенуза равна $${rootTex(c2)}$, а один из катетов равен $${a}$.`, fig);
}

function isoscelesHeight30() {
  const side = 2 * randInt(2, 25), angle = rand([30, 150]);
  const fig = figure({ A: onCircle(side, angle), B: [side, 0], C: [0, 0] }, [
    'многоугольник ABC', 'H = высота A BC', ang('ACB', angle), len('AC', side), len('BC', side), len('AH', null),
  ]);
  return task('isoscelesHeight30', [side, angle], side / 2,
    `В треугольнике $ABC$ известно, что $AC = BC = ${side}$, угол $C$ равен $${angle}^\\circ$. Найдите высоту $AH$.`, fig);
}

// ── Четырёхугольники ──
function trapezoid150() {
  const a = randInt(4, 30), b = a + randInt(2, 20), leg = 2 * randInt(2, 10);
  const fig = figure({ A: [0, 0], B: [leg * Math.sqrt(3) / 2, leg / 2], C: [leg * Math.sqrt(3) / 2 + a, leg / 2], D: [b, 0] },
    ['многоугольник ABCD', ang('ABC', 150), len('AD', b), len('BC', a), len('AB', leg)], 'ABCD');
  return task('trapezoid150', [a, b, leg], (a + b) / 2 * leg / 2,
    `Основания трапеции равны $${a}$ и $${b}$, боковая сторона, равная $${leg}$, образует с одним из оснований трапеции угол $150^\\circ$. Найдите площадь трапеции.`, fig);
}

function parallelogramThird() {
  const BK = randInt(2, 20), ask = rand(['BK', 'BD']);
  const fig = figure({ A: [0, 0], B: [3, 4], C: [11, 4], D: [8, 0] }, [
    'многоугольник ABCD', 'M = середина BC', 'AM', 'BD', 'K = AM ∩ BD',
    ...(ask === 'BK' ? [len('BD', 3 * BK), len('BK', null)] : [len('BK', BK), len('BD', null)]),
  ]);
  return task('parallelogramThird', [BK, ask], ask === 'BK' ? BK : 3 * BK, ask === 'BK'
    ? `В параллелограмме $ABCD$ точка $M$ — середина стороны $BC$. Отрезки $BD$ и $AM$ пересекаются в точке $K$. Найдите $BK$, если $BD = ${3 * BK}$.`
    : `В параллелограмме $ABCD$ точка $M$ — середина стороны $BC$. Отрезки $BD$ и $AM$ пересекаются в точке $K$. Найдите $BD$, если $BK = ${BK}$.`, fig);
}

function rectangleTan() {
  const AB = randInt(2, 20), AD = AB * rand([2, 4, 5, 8, 10, 1.25, 2.5]);
  if (!isInt(AD) || !isInt(AB * AD)) return null;
  const w = Math.min(AD, 3 * AB);
  const fig = figure({ A: [0, 0], B: [0, AB], C: [w, AB], D: [w, 0] },
    ['многоугольник ABCD', 'AC', 'угол CAD', len('AB', AB)]);
  return task('rectangleTan', [AB, AD], AB / AD,
    `Площадь прямоугольника $ABCD$ равна $${AB * AD}$, сторона $AB = ${AB}$. Найдите тангенс угла $CAD$.`, fig);
}

function rhombusTan() {
  const half = randInt(3, 20), x = randInt(2, 20);
  const t = x / half;
  if (!isInt(t * 100) || half === x) return null;
  const fig = figure({ A: [0, 0], B: [half, x], C: [2 * half, 0], D: [half, -x] },
    ['многоугольник ABCD', 'AC', 'угол BAC', len('AC', 2 * half), len('AB', rootTex(half * half + x * x))]);
  return task('rhombusTan', [half, x], t,
    `В ромбе $ABCD$ диагональ $AC = ${2 * half}$, сторона $AB = ${rootTex(half * half + x * x)}$. Найдите тангенс угла $BAC$.`, fig);
}

function rhombus60() {
  const side = randInt(3, 40);
  const fig = figure({ A: [0, 0], B: [side / 2, side * Math.sqrt(3) / 2], C: [1.5 * side, side * Math.sqrt(3) / 2], D: [side, 0] },
    ['многоугольник ABCD', 'BD', len('BD', null)], 'ABCD');
  return task('rhombus60', [side], side,
    `Сумма двух углов ромба равна $120^\\circ$, а его периметр равен $${4 * side}$. Найдите длину меньшей диагонали ромба.`, fig);
}

function rhombusArea30() {
  const side = randInt(3, 20), angle = rand([30, 150]);
  const [dx, dy] = onCircle(side, 30);
  const fig = figure({ A: [0, 0], B: [dx, dy], C: [side + dx, dy], D: [side, 0] },
    ['многоугольник ABCD', len('AD', side), angle === 30 ? ang('DAB', 30) : ang('ABC', 150)], 'ABCD');
  return task('rhombusArea30', [side, angle], side * side / 2,
    `Сторона ромба равна $${side}$, один из углов равен $${angle}^\\circ$. Найдите площадь ромба.`, fig);
}

function isoTrapezoidDiagonal() {
  const [a, b, c] = triple(60);
  const [proj, h] = Math.random() < 0.5 ? [a, b] : [b, a];
  const small = randInt(2, 40), big = small + 2 * proj;
  const d2 = h * h + (small + proj) ** 2, d = Math.sqrt(d2);
  if (!isInt(d)) return null;
  const fig = figure({ A: [0, 0], B: [proj, h], C: [proj + small, h], D: [big, 0] }, [
    'многоугольник ABCD', 'AC', 'равны AB CD', len('AD', big), len('BC', small), len('AB', c), len('AC', null),
  ], 'ABCD');
  return task('isoTrapezoidDiagonal', [small, big, c], d,
    `Основания равнобедренной трапеции равны $${small}$ и $${big}$, боковая сторона равна $${c}$. Найдите длину диагонали трапеции.`, fig);
}

function isoTrapezoidTan() {
  const small = randInt(2, 30), proj = randInt(2, 20), h = randInt(2, 20);
  const t = h / proj;
  if (!isInt(t * 100)) return null;
  const fig = figure({ A: [0, 0], B: [proj, h], C: [proj + small, h], D: [small + 2 * proj, 0] }, [
    'многоугольник ABCD', 'H = высота B AD', 'угол BAD', len('AD', small + 2 * proj), len('BC', small), len('BH', h),
  ], 'ABCDH');
  return task('isoTrapezoidTan', [small, proj, h], t,
    `Основания равнобедренной трапеции равны $${small}$ и $${small + 2 * proj}$, её высота равна $${h}$. Найдите тангенс острого угла трапеции.`, fig);
}

function rightTrapezoidMidline() {
  const [a, b, c] = triple(50);
  const [x, AB] = Math.random() < 0.5 ? [a, b] : [b, a];
  const AD = randInt(2, 30), BC = AD + x;
  const fig = figure({ A: [0, 0], B: [0, AB], C: [BC, AB], D: [AD, 0] }, [
    'многоугольник ABCD', 'прямой угол BAD', 'M = середина AB', 'N = середина CD', 'MN',
    len('AB', AB), len('BC', BC), len('CD', c), len('MN', null),
  ], 'MN');
  return task('rightTrapezoidMidline', [AB, BC, c], (AD + BC) / 2,
    `В прямоугольной трапеции $ABCD$ с основаниями $AD$ и $BC$, $AD < BC$, угол $BAD$ равен $90^\\circ$. Известно, что $AB = ${AB}$, $BC = ${BC}$ и $CD = ${c}$. Найдите среднюю линию трапеции.`, fig);
}

function parallelogramHeights() {
  const p = randInt(1, 6), q = randInt(p + 1, 8), k = randInt(1, 12);
  if (gcd(p, q) !== 1) return null;
  // площадь: p·h_p = q·h_q, h к меньшей стороне — большая высота
  const hSmallSide = q * k, hBigSide = p * k;
  // стороны p·t и q·t, угол 65°: высоты p·k и q·k при t = k / sin 65°
  const t = k / Math.sin(rad(65)), [bx, by] = onCircle(p * t, 65);
  const fig = figure({ A: [0, 0], B: [bx, by], C: [q * t + bx, by], D: [q * t, 0] }, [
    'многоугольник ABCD', 'H = высота B AD', 'K = высота D AB', len('DK', hSmallSide), len('BH', null),
  ], 'ABCDHK');
  return task('parallelogramHeights', [p, q, k], hBigSide,
    `Стороны параллелограмма относятся как $${p} : ${q}$. Высота, проведённая к меньшей стороне, равна $${hSmallSide}$. Найдите высоту, проведённую к большей стороне.`, fig);
}

function rhombusDiagonal() {
  const [a, b, c] = triple(50);
  const [half1, half2] = Math.random() < 0.5 ? [a, b] : [b, a];
  const fig = figure({ A: [0, 0], B: [half1, half2], C: [2 * half1, 0], D: [half1, -half2] },
    ['многоугольник ABCD', 'AC', 'BD', len('AB', c), len('AC', 2 * half1), len('BD', null)]);
  return task('rhombusDiagonal', [half1, half2, c], 2 * half2,
    `В ромбе $ABCD$ сторона равна $${c}$, а диагональ $AC = ${2 * half1}$. Найдите длину диагонали $BD$.`, fig);
}

function isoTrapezoidAngles() {
  const x = randInt(20, 70), y = randInt(5, 60);
  const ABD = 180 - (x + y) - x;
  if (ABD <= 0 || x + y >= 90) return null;
  // углы при основании AD равны x + y; AB по теореме синусов в треугольнике ABD
  const phi = x + y, ab = 10 * Math.sin(rad(x)) / Math.sin(rad(phi + x)), [bx, by] = onCircle(ab, phi);
  const fig = figure({ A: [0, 0], B: [bx, by], C: [10 - bx, by], D: [10, 0] }, [
    'многоугольник ABCD', 'BD', 'равны AB CD', ang('BDA', x), `угол BDC 2 ${y}`, ang('ABD', null),
  ]);
  return task('isoTrapezoidAngles', [x, y], ABD,
    `В трапеции $ABCD$ известно, что $AB = CD$, $\\angle BDA = ${x}^\\circ$ и $\\angle BDC = ${y}^\\circ$. Найдите угол $ABD$.${DEG}`, fig);
}

function squareRhombus() {
  const side = randInt(2, 20);
  const [dx, dy] = onCircle(side, 30), e = 1.5 * side;
  const fig = figure({
    P: [0, 0], Q: [0, side], R: [side, side], S: [side, 0],
    E: [e, 0], F: [e + dx, dy], G: [e + side + dx, dy], H: [e + side, 0],
  }, ['многоугольник PQRS', 'многоугольник EFGH', ang('HEF', 30)], 'PQRSEFGH');
  return task('squareRhombus', [side], side * side / 2,
    `Ромб и квадрат имеют одинаковые стороны. Найдите площадь ромба, если его острый угол равен $30^\\circ$, а площадь квадрата равна $${side * side}$.`, fig);
}

// ── Окружность ──
function inscribedQuad() {
  const ABD = randInt(10, 80), CBD = randInt(10, 80), ask = rand(['ABD', 'CAD']);
  const ABC = ABD + CBD;
  if (ABC >= 170) return null;
  // вписанные углы CBD и CAD опираются на одну дугу CD
  // дуги: AD = 2·ABD, CD = 2·CBD, остаток поровну на AB и BC
  const u = (360 - 2 * ABC) / 2, a0 = 210;
  const [A0, B0, C0, D0] = [a0, a0 + u, a0 + 2 * u, a0 + 2 * u + 2 * CBD].map(d => onCircle(5, d));
  // биссектриса угла ABC: подпись на расстоянии 2,6 от вершины B
  const unit = ([x, y]) => [x / Math.hypot(x, y), y / Math.hypot(x, y)];
  const ua = unit([A0[0] - B0[0], A0[1] - B0[1]]), uc = unit([C0[0] - B0[0], C0[1] - B0[1]]);
  const ub = unit([ua[0] + uc[0], ua[1] + uc[1]]);
  // ABD вложен в ABC: его подпись — на своей биссектрисе ближе к вершине
  const D0u = unit([D0[0] - B0[0], D0[1] - B0[1]]), ud = unit([ua[0] + D0u[0], ua[1] + D0u[1]]);
  const atABD = `@(${crd(1.5 * ud[0])}; ${crd(1.5 * ud[1])})`;
  const fig = figure({ O: [0, 0], A: A0, B: B0, C: C0, D: D0 }, ['окружность O 5', 'многоугольник ABCD', 'AC', 'BD',
    `угол ABC 1 ${ABC} @(${crd(3.4 * ub[0])}; ${crd(3.4 * ub[1])})`,
    ...(ask === 'ABD' ? [ang('CAD', CBD), `угол ABD 2 ? ${atABD}`] : [`угол ABD 2 ${ABD} ${atABD}`, ang('CAD', null)]),
  ], 'O');
  return task('inscribedQuad', [ABD, CBD, ask], ask === 'ABD' ? ABD : CBD, ask === 'ABD'
    ? `Четырёхугольник $ABCD$ вписан в окружность. Угол $ABC$ равен $${ABC}^\\circ$, угол $CAD$ равен $${CBD}^\\circ$. Найдите угол $ABD$.${DEG}`
    : `Четырёхугольник $ABCD$ вписан в окружность. Угол $ABC$ равен $${ABC}^\\circ$, угол $ABD$ равен $${ABD}^\\circ$. Найдите угол $CAD$.${DEG}`, fig);
}

function diameters() {
  const ACB = randInt(10, 80), ask = rand(['AOD', 'ACB']);
  const AOD = 180 - 2 * ACB;
  const a0 = 200;
  const fig = figure({
    O: [0, 0], A: onCircle(5, a0), B: onCircle(5, a0 + 2 * ACB), C: onCircle(5, a0 + 180), D: onCircle(5, a0 + 2 * ACB + 180),
  }, ['окружность O 5', 'AC', 'BD', 'CB', `метка O ${(290 + ACB) % 360}`,
    ...(ask === 'AOD' ? [ang('ACB', ACB), ang('AOD', null)] : [ang('AOD', AOD), ang('ACB', null)]),
  ]);
  return task('diameters', [ACB, ask], ask === 'AOD' ? AOD : ACB, ask === 'AOD'
    ? `В окружности с центром $O$ отрезки $AC$ и $BD$ — диаметры. Вписанный угол $ACB$ равен $${ACB}^\\circ$. Найдите угол $AOD$.${DEG}`
    : `В окружности с центром $O$ отрезки $AC$ и $BD$ — диаметры. Центральный угол $AOD$ равен $${AOD}^\\circ$. Найдите вписанный угол $ACB$.${DEG}`, fig);
}

function diameterCos() {
  const R = randInt(2, 30), AC = randInt(1, 2 * R - 1), c = AC / (2 * R);
  if (!isInt(c * 100)) return null;
  const th = Math.acos(c);
  const fig = figure({ O: [0, 0], A: [-R, 0], B: [R, 0], C: [-R + AC * Math.cos(th), AC * Math.sin(th)] },
    [`окружность O ${crd(R)}`, 'AB', 'AC', 'CB', 'угол BAC', len('AC', AC), len('OB', R)], 'O');
  return task('diameterCos', [R, AC], c,
    `На окружности радиуса $${R}$ взята точка $C$. Отрезок $AB$ — диаметр окружности, $AC = ${AC}$. Найдите $\\cos \\angle BAC$.`, fig);
}

function diameter120() {
  const AC = randInt(3, 40);
  const fig = figure({ O: [0, 0], A: [-AC, 0], B: [AC, 0], C: onCircle(AC, 120) },
    [`окружность O ${crd(AC)}`, 'AB', 'OC', 'AC', ang('COB', 120), len('AC', AC),
      `длина AB ? @(${crd(0.45 * AC)}; ${crd(-0.15 * AC)})`]);
  return task('diameter120', [AC], 2 * AC,
    `В окружности с центром $O$ проведён диаметр $AB$, и на окружности взята точка $C$ так, что угол $COB$ равен $120^\\circ$, $AC = ${AC}$. Найдите диаметр окружности.`, fig);
}

function diameterOppositeSides() {
  const DBA = randInt(5, 85);
  const fig = figure({ O: [0, 0], A: [-5, 0], B: [5, 0], D: onCircle(5, 180 - 2 * DBA), C: onCircle(5, 290) },
    ['окружность O 5', 'AB', 'BD', 'DC', 'CB', ang('DBA', DBA), ang('DCB', null)], 'O');
  return task('diameterOppositeSides', [DBA], 90 - DBA,
    `На окружности по разные стороны от диаметра $AB$ взяты точки $D$ и $C$. Известно, что $\\angle DBA = ${DBA}^\\circ$. Найдите угол $DCB$.${DEG}`, fig);
}

function chordDiameter() {
  const HB = randInt(2, 30), MB = randInt(HB + 1, 60);
  const R = MB * MB / (2 * HB);
  if (!isInt(R * 10) || 2 * R <= HB || R > 4 * HB) return null;
  const hx = 5 - 5 * Math.max(HB / R, 0.35), hy = Math.sqrt(25 - hx * hx);
  const fig = figure({ O: [0, 0], A: [-5, 0], B: [5, 0], H: [hx, 0], M: [hx, hy], N: [hx, -hy] },
    ['окружность O 5', 'AB', 'MN', 'MB', 'MO', 'равны MH NH', len('MB', MB), len('HB', HB), len('MO', null)]);
  return task('chordDiameter', [HB, MB], R,
    `Диаметр $AB$ окружности с центром $O$ пересекает хорду $MN$ этой окружности в точке $H$ так, что $MH = NH$. Найдите $MO$, если $MB = ${MB}$, $HB = ${HB}$.`, fig);
}

// ── Многоугольники ──
function kiteAngle() {
  const B = randInt(10, 170), D = randInt(10, 178);
  const A = (360 - B - D) / 2;
  if (B + D >= 340 || A <= 0) return null;
  // симметрия относительно BD; AB по теореме синусов в треугольнике ABD
  const Bd = clamp(B, 60, 150), Dd = clamp(D, 40, 120), Ad = (360 - Bd - Dd) / 2;
  const ab = 10 * Math.sin(rad(Dd / 2)) / Math.sin(rad(Ad)), [ax, ay] = onCircle(ab, Bd / 2);
  const fig = figure({ A: [ax, ay], B: [0, 0], C: [ax, -ay], D: [10, 0] }, [
    'многоугольник ABCD', 'равны AB BC', 'равны AD CD 2', ang('ABC', B), ang('CDA', D), ang('DAB', null),
  ]);
  return task('kiteAngle', [B, D], A,
    `В выпуклом четырёхугольнике $ABCD$ известно, что $AB = BC$, $AD = CD$, $\\angle B = ${B}^\\circ$, $\\angle D = ${D}^\\circ$. Найдите угол $A$.${DEG}`, fig);
}

const LETTERS = 'ABCDEFGHIJKL';
const POLY_NAMES = { 6: 'шестиугольник', 8: 'восьмиугольник', 9: 'девятиугольник', 10: 'десятиугольник', 12: 'двенадцатиугольник' };
function regularPolygonAngle() {
  const n = rand([6, 8, 9, 10, 12]);
  const [v, p, q] = [randInt(0, n - 1), randInt(0, n - 1), randInt(0, n - 1)];
  if (new Set([v, p, q]).size < 3) return null;
  // вписанный угол PVQ = половина дуги PQ, не содержащей V
  const arcSteps = (from, to) => (to - from + n) % n;
  const steps = arcSteps(p, v) < arcSteps(p, q) ? n - arcSteps(p, q) : arcSteps(p, q);
  const angle = steps * 180 / n;
  const name = `${LETTERS[p]}${LETTERS[v]}${LETTERS[q]}`;
  const names = LETTERS.slice(0, n);
  const fig = figure(Object.fromEntries([...names].map((ch, i) => [ch, onCircle(5, 90 + 360 * i / n)])), [
    `многоугольник ${names}`, `${LETTERS[p]}${LETTERS[v]}`, `${LETTERS[v]}${LETTERS[q]}`, ang(name, null),
  ]);
  return task('regularPolygonAngle', [n, v, p, q], angle,
    `$${LETTERS.slice(0, n)}$ — правильный ${POLY_NAMES[n]}. Найдите угол $${name}$.${DEG}`, fig);
}

const MAKERS = {
  rightTrig, rightByTrig, heightSegment, exterior30, isoscelesArea, isoscelesMedianArea, cosineLaw,
  bisectorAngles, heightBisector, midline, areaRatioMedian, rightAreaRoot, isoscelesHeight30,
  trapezoid150, parallelogramThird, rectangleTan, rhombusTan, rhombus60, rhombusArea30,
  isoTrapezoidDiagonal, isoTrapezoidTan, rightTrapezoidMidline, parallelogramHeights, rhombusDiagonal,
  isoTrapezoidAngles, squareRhombus,
  inscribedQuad, diameters, diameterCos, diameter120, diameterOppositeSides, chordDiameter,
  kiteAngle, regularPolygonAngle,
};

const TYPES = {
  rightTrig: ['Прямоугольный треугольник: sin, cos, tg по сторонам', TRI],
  rightByTrig: ['Прямоугольный треугольник: сторона по sin, cos, tg', TRI],
  heightSegment: ['Высота к гипотенузе: отрезок по косинусу', TRI],
  exterior30: ['Внешний угол и катет против 30°', TRI],
  isoscelesArea: ['Равнобедренный треугольник: площадь или медиана', TRI],
  isoscelesMedianArea: ['Равнобедренный: сторона по медиане и площади', TRI],
  cosineLaw: ['Третья сторона при угле 60° или 120°', TRI],
  bisectorAngles: ['Биссектриса и углы треугольника', TRI],
  heightBisector: ['Угол между высотой и биссектрисой', TRI],
  midline: ['Средняя линия равнобедренного треугольника', TRI],
  areaRatioMedian: ['Площади: медиана и точка на стороне', TRI],
  rightAreaRoot: ['Площадь прямоугольного треугольника с гипотенузой-корнем', TRI],
  isoscelesHeight30: ['Высота при угле 30° или 150°', TRI],
  trapezoid150: ['Трапеция: боковая сторона под углом 150°', QUAD],
  parallelogramThird: ['Параллелограмм: середина стороны и диагональ', QUAD],
  rectangleTan: ['Прямоугольник: тангенс угла с диагональю', QUAD],
  rhombusTan: ['Ромб: тангенс угла по диагонали и стороне', QUAD],
  rhombus60: ['Ромб с углом 60°: меньшая диагональ', QUAD],
  rhombusArea30: ['Ромб с углом 30° или 150°: площадь', QUAD],
  isoTrapezoidDiagonal: ['Равнобедренная трапеция: диагональ', QUAD],
  isoTrapezoidTan: ['Равнобедренная трапеция: тангенс угла', QUAD],
  rightTrapezoidMidline: ['Прямоугольная трапеция: средняя линия', QUAD],
  parallelogramHeights: ['Параллелограмм: высоты и отношение сторон', QUAD],
  rhombusDiagonal: ['Ромб: вторая диагональ', QUAD],
  isoTrapezoidAngles: ['Равнобедренная трапеция: углы с диагональю', QUAD],
  squareRhombus: ['Ромб и квадрат с равными сторонами', QUAD],
  inscribedQuad: ['Вписанный четырёхугольник: углы', CIRC],
  diameters: ['Два диаметра: вписанный и центральный углы', CIRC],
  diameterCos: ['Точка на окружности: косинус угла с диаметром', CIRC],
  diameter120: ['Диаметр и центральный угол 120°', CIRC],
  diameterOppositeSides: ['Точки по разные стороны от диаметра', CIRC],
  chordDiameter: ['Диаметр делит хорду пополам: радиус', CIRC],
  kiteAngle: ['Четырёхугольник с двумя парами равных сторон', POLY],
  regularPolygonAngle: ['Правильный многоугольник: угол между диагоналями', POLY],
};

// У этих сюжетов мало разных чисел — потолок заданий на лист (экран скажет сам).
const MAX_TASKS = { cosineLaw: 15, squareRhombus: 18 };
export const EGE_BASE_12_TYPES = Object.fromEntries(
  Object.entries(TYPES).map(([type, [label, subtopic]]) => [type, { label, subtopic, maxTasks: MAX_TASKS[type] }]),
);
export const PLANIMETRY_LABELS = Object.fromEntries(Object.entries(TYPES).map(([type, [label]]) => [type, label]));
export const PLANIMETRY_GROUPS = [
  ['Треугольники', TRI], ['Четырёхугольники', QUAD], ['Окружность', CIRC], ['Многоугольники', POLY],
].map(([label, subtopic]) => ({ label, keys: Object.keys(TYPES).filter(type => TYPES[type][1] === subtopic) }));

/** Одно задание типа или null (числа не подошли). */
export function makePlanimetryTask(type) {
  for (let attempt = 0; attempt < 2000; attempt++) {
    const t = MAKERS[type]();
    if (t) return t;
  }
  return null;
}

export function generateEgeBase12Task(type, usedModels, usedStatements) {
  return generateUniqueTextTask(() => makePlanimetryTask(type), TYPES[type][0], usedModels, usedStatements);
}

export function generatePlanimetryVariants(settings) {
  return generateTextTaskVariants(settings, EGE_BASE_12_TYPES, generateEgeBase12Task);
}
