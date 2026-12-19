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
function task(type, params, value, statement_md) {
  const answer = answerOf(value);
  return answer === null ? null : { statement_md, answer, modelKey: JSON.stringify([type, params]) };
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
  return task('rightTrig', [BC, AC, fn, at, givenHyp], value,
    `В прямоугольном треугольнике $ABC$ с прямым углом $C$ ${data}. Найдите $\\${TRIG[fn] === 'tg' ? 'operatorname{tg}' : fn} ${at}$.`);
}

function rightByTrig() {
  const [p, q, r] = rand([[3, 4, 5], [7, 24, 25]]), k = randInt(1, 6);
  const [BC, AC, AB] = Math.random() < 0.5 ? [p * k, q * k, r * k] : [q * k, p * k, r * k];
  const mode = rand(['cos', 'sin', 'tg']);
  if (mode === 'cos') return task('rightByTrig', [BC, AC, 'cos'], AB, `В треугольнике $ABC$ угол $C$ равен $90^\\circ$, $\\cos A = ${dec(AC / AB).replace(',', '{,}')}$, $AC = ${AC}$. Найдите $AB$.`);
  if (mode === 'sin') return task('rightByTrig', [BC, AC, 'sin'], BC, `В треугольнике $ABC$ угол $C$ равен $90^\\circ$, $\\sin A = ${dec(BC / AB).replace(',', '{,}')}$, $AB = ${AB}$. Найдите $BC$.`);
  if (!isInt(BC / AC * 100)) return null;
  return task('rightByTrig', [BC, AC, 'tg'], AC, `В треугольнике $ABC$ угол $C$ равен $90^\\circ$, $\\operatorname{tg} A = ${dec(BC / AC).replace(',', '{,}')}$, $BC = ${BC}$. Найдите $AC$.`);
}

function heightSegment() {
  const [p, q, r] = rand([[3, 4, 5], [7, 24, 25]]), k = randInt(1, 6);
  const AC = (Math.random() < 0.5 ? p : q) * k, AB = r * k, cosA = AC / AB;
  return task('heightSegment', [AC, AB], AC * cosA,
    `В треугольнике $ABC$ угол $ACB$ равен $90^\\circ$, $\\cos A = ${dec(cosA).replace(',', '{,}')}$, $AC = ${AC}$. Отрезок $CH$ — высота треугольника $ABC$. Найдите длину отрезка $AH$.`);
}

function exterior30() {
  const leg = randInt(3, 40), ext = rand([150, 120]);
  // внешний 150° при B → угол B = 30°, катет против него AC = гипотенуза/2;
  // внешний 120° при A → угол A = 60°, угол B = 30°, катет AC — против B
  const at = ext === 150 ? 'B' : 'A';
  return task('exterior30', [leg, ext], 2 * leg,
    `В прямоугольном треугольнике $ABC$ с прямым углом $C$ внешний угол при вершине $${at}$ равен $${ext}^\\circ$. Катет $AC = ${leg}$. Найдите гипотенузу $AB$.`);
}

function isoscelesArea() {
  const [a, b, c] = triple(60);
  const [half, h] = Math.random() < 0.5 ? [a, b] : [b, a];
  const ask = rand(['area', 'height']);
  return task('isoscelesArea', [half, h, c, ask], ask === 'area' ? half * h : h,
    `В треугольнике $ABC$ известно, что $AB = BC = ${c}$, $AC = ${2 * half}$. Найдите ${ask === 'area' ? 'площадь треугольника $ABC$' : 'длину медианы $BM$'}.`);
}

function isoscelesMedianArea() {
  const [a, b, c] = triple(50);
  const [h, half] = Math.random() < 0.5 ? [a, b] : [b, a];
  return task('isoscelesMedianArea', [h, half], c,
    `В равнобедренном треугольнике $ABC$ с основанием $AC$ медиана $BM = ${h}$, а площадь равна $${h * half}$. Найдите сторону $AB$.`);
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
  return task('cosineLaw', [a, b, angle], c,
    `В треугольнике $ABC$ стороны $AC = ${a}$ и $BC = ${b}$, внешний угол при вершине $C$, смежный с углом $ACB$, равен $${180 - angle}^\\circ$. Найдите $AB$.`);
}

function bisectorAngles() {
  const A = 2 * randInt(10, 40), B = randInt(20, 120), C = 180 - A - B;
  if (C <= 5) return null;
  return task('bisectorAngles', [A, B], C,
    `В треугольнике $ABC$ проведена биссектриса $AL$, угол $ALC$ равен $${A / 2 + B}^\\circ$, угол $ABC$ равен $${B}^\\circ$. Найдите угол $ACB$.${DEG}`);
}

function heightBisector() {
  const small = randInt(4, 44), big = 90 - small;
  if (small === big) return null;
  return task('heightBisector', [small], (big - small) / 2,
    `Острые углы прямоугольного треугольника равны $${big}^\\circ$ и $${small}^\\circ$. Найдите угол между высотой и биссектрисой, проведёнными из вершины прямого угла.${DEG}`);
}

function midline() {
  const [a, b, c] = triple(60);
  const [h, half] = Math.random() < 0.5 ? [a, b] : [b, a];
  return task('midline', [h, half, c], half,
    `В равнобедренном треугольнике $ABC$ с основанием $AC$ медиана $BK = ${h}$, боковая сторона $BC = ${c}$. Найдите длину средней линии $MN$, параллельной основанию.`);
}

function areaRatioMedian() {
  const q = randInt(2, 6), p = randInt(1, q - 1), S = randInt(1, 12);
  if (gcd(p, q) !== 1) return null;
  // S(AMK) = AK/AB · S(ABM) = p/q · S(ABC)/2
  return task('areaRatioMedian', [p, q, S], S * 2 * q / p,
    `В треугольнике $ABC$ проведена медиана $BM$, на стороне $AB$ взята точка $K$ так, что $AK = \\frac{${p}}{${q}}AB$. Площадь треугольника $AMK$ равна $${S}$. Найдите площадь треугольника $ABC$.`);
}

function rightAreaRoot() {
  const a = randInt(2, 12), b = randInt(a + 1, 15), c2 = a * a + b * b;
  if (Number.isInteger(Math.sqrt(c2))) return null;
  return task('rightAreaRoot', [a, b], a * b / 2,
    `Найдите площадь прямоугольного треугольника, если его гипотенуза равна $${rootTex(c2)}$, а один из катетов равен $${a}$.`);
}

function isoscelesHeight30() {
  const side = 2 * randInt(2, 25), angle = rand([30, 150]);
  return task('isoscelesHeight30', [side, angle], side / 2,
    `В треугольнике $ABC$ известно, что $AC = BC = ${side}$, угол $C$ равен $${angle}^\\circ$. Найдите высоту $AH$.`);
}

// ── Четырёхугольники ──
function trapezoid150() {
  const a = randInt(4, 30), b = a + randInt(2, 20), leg = 2 * randInt(2, 10);
  return task('trapezoid150', [a, b, leg], (a + b) / 2 * leg / 2,
    `Основания трапеции равны $${a}$ и $${b}$, боковая сторона, равная $${leg}$, образует с одним из оснований трапеции угол $150^\\circ$. Найдите площадь трапеции.`);
}

function parallelogramThird() {
  const BK = randInt(2, 20), ask = rand(['BK', 'BD']);
  return task('parallelogramThird', [BK, ask], ask === 'BK' ? BK : 3 * BK, ask === 'BK'
    ? `В параллелограмме $ABCD$ точка $M$ — середина стороны $BC$. Отрезки $BD$ и $AM$ пересекаются в точке $K$. Найдите $BK$, если $BD = ${3 * BK}$.`
    : `В параллелограмме $ABCD$ точка $M$ — середина стороны $BC$. Отрезки $BD$ и $AM$ пересекаются в точке $K$. Найдите $BD$, если $BK = ${BK}$.`);
}

function rectangleTan() {
  const AB = randInt(2, 20), AD = AB * rand([2, 4, 5, 8, 10, 1.25, 2.5]);
  if (!isInt(AD) || !isInt(AB * AD)) return null;
  return task('rectangleTan', [AB, AD], AB / AD,
    `Площадь прямоугольника $ABCD$ равна $${AB * AD}$, сторона $AB = ${AB}$. Найдите тангенс угла $CAD$.`);
}

function rhombusTan() {
  const half = randInt(3, 20), x = randInt(2, 20);
  const t = x / half;
  if (!isInt(t * 100) || half === x) return null;
  return task('rhombusTan', [half, x], t,
    `В ромбе $ABCD$ диагональ $AC = ${2 * half}$, сторона $AB = ${rootTex(half * half + x * x)}$. Найдите тангенс угла $BAC$.`);
}

function rhombus60() {
  const side = randInt(3, 40);
  return task('rhombus60', [side], side,
    `Сумма двух углов ромба равна $120^\\circ$, а его периметр равен $${4 * side}$. Найдите длину меньшей диагонали ромба.`);
}

function rhombusArea30() {
  const side = randInt(3, 20), angle = rand([30, 150]);
  return task('rhombusArea30', [side, angle], side * side / 2,
    `Сторона ромба равна $${side}$, один из углов равен $${angle}^\\circ$. Найдите площадь ромба.`);
}

function isoTrapezoidDiagonal() {
  const [a, b, c] = triple(60);
  const [proj, h] = Math.random() < 0.5 ? [a, b] : [b, a];
  const small = randInt(2, 40), big = small + 2 * proj;
  const d2 = h * h + (small + proj) ** 2, d = Math.sqrt(d2);
  if (!isInt(d)) return null;
  return task('isoTrapezoidDiagonal', [small, big, c], d,
    `Основания равнобедренной трапеции равны $${small}$ и $${big}$, боковая сторона равна $${c}$. Найдите длину диагонали трапеции.`);
}

function isoTrapezoidTan() {
  const small = randInt(2, 30), proj = randInt(2, 20), h = randInt(2, 20);
  const t = h / proj;
  if (!isInt(t * 100)) return null;
  return task('isoTrapezoidTan', [small, proj, h], t,
    `Основания равнобедренной трапеции равны $${small}$ и $${small + 2 * proj}$, её высота равна $${h}$. Найдите тангенс острого угла трапеции.`);
}

function rightTrapezoidMidline() {
  const [a, b, c] = triple(50);
  const [x, AB] = Math.random() < 0.5 ? [a, b] : [b, a];
  const AD = randInt(2, 30), BC = AD + x;
  return task('rightTrapezoidMidline', [AB, BC, c], (AD + BC) / 2,
    `В прямоугольной трапеции $ABCD$ с основаниями $AD$ и $BC$, $AD < BC$, угол $BAD$ равен $90^\\circ$. Известно, что $AB = ${AB}$, $BC = ${BC}$ и $CD = ${c}$. Найдите среднюю линию трапеции.`);
}

function parallelogramHeights() {
  const p = randInt(1, 6), q = randInt(p + 1, 8), k = randInt(1, 12);
  if (gcd(p, q) !== 1) return null;
  // площадь: p·h_p = q·h_q, h к меньшей стороне — большая высота
  const hSmallSide = q * k, hBigSide = p * k;
  return task('parallelogramHeights', [p, q, k], hBigSide,
    `Стороны параллелограмма относятся как $${p} : ${q}$. Высота, проведённая к меньшей стороне, равна $${hSmallSide}$. Найдите высоту, проведённую к большей стороне.`);
}

function rhombusDiagonal() {
  const [a, b, c] = triple(50);
  const [half1, half2] = Math.random() < 0.5 ? [a, b] : [b, a];
  return task('rhombusDiagonal', [half1, half2, c], 2 * half2,
    `В ромбе $ABCD$ сторона равна $${c}$, а диагональ $AC = ${2 * half1}$. Найдите длину диагонали $BD$.`);
}

function isoTrapezoidAngles() {
  const x = randInt(20, 70), y = randInt(5, 60);
  const ABD = 180 - (x + y) - x;
  if (ABD <= 0 || x + y >= 90) return null;
  return task('isoTrapezoidAngles', [x, y], ABD,
    `В трапеции $ABCD$ известно, что $AB = CD$, $\\angle BDA = ${x}^\\circ$ и $\\angle BDC = ${y}^\\circ$. Найдите угол $ABD$.${DEG}`);
}

function squareRhombus() {
  const side = randInt(2, 20);
  return task('squareRhombus', [side], side * side / 2,
    `Ромб и квадрат имеют одинаковые стороны. Найдите площадь ромба, если его острый угол равен $30^\\circ$, а площадь квадрата равна $${side * side}$.`);
}

// ── Окружность ──
function inscribedQuad() {
  const ABD = randInt(10, 80), CBD = randInt(10, 80), ask = rand(['ABD', 'CAD']);
  const ABC = ABD + CBD;
  if (ABC >= 170) return null;
  // вписанные углы CBD и CAD опираются на одну дугу CD
  return task('inscribedQuad', [ABD, CBD, ask], ask === 'ABD' ? ABD : CBD, ask === 'ABD'
    ? `Четырёхугольник $ABCD$ вписан в окружность. Угол $ABC$ равен $${ABC}^\\circ$, угол $CAD$ равен $${CBD}^\\circ$. Найдите угол $ABD$.${DEG}`
    : `Четырёхугольник $ABCD$ вписан в окружность. Угол $ABC$ равен $${ABC}^\\circ$, угол $ABD$ равен $${ABD}^\\circ$. Найдите угол $CAD$.${DEG}`);
}

function diameters() {
  const ACB = randInt(10, 80), ask = rand(['AOD', 'ACB']);
  const AOD = 180 - 2 * ACB;
  return task('diameters', [ACB, ask], ask === 'AOD' ? AOD : ACB, ask === 'AOD'
    ? `В окружности с центром $O$ отрезки $AC$ и $BD$ — диаметры. Вписанный угол $ACB$ равен $${ACB}^\\circ$. Найдите угол $AOD$.${DEG}`
    : `В окружности с центром $O$ отрезки $AC$ и $BD$ — диаметры. Центральный угол $AOD$ равен $${AOD}^\\circ$. Найдите вписанный угол $ACB$.${DEG}`);
}

function diameterCos() {
  const R = randInt(2, 30), AC = randInt(1, 2 * R - 1), c = AC / (2 * R);
  if (!isInt(c * 100)) return null;
  return task('diameterCos', [R, AC], c,
    `На окружности радиуса $${R}$ взята точка $C$. Отрезок $AB$ — диаметр окружности, $AC = ${AC}$. Найдите $\\cos \\angle BAC$.`);
}

function diameter120() {
  const AC = randInt(3, 40);
  return task('diameter120', [AC], 2 * AC,
    `В окружности с центром $O$ проведён диаметр $AB$, и на окружности взята точка $C$ так, что угол $COB$ равен $120^\\circ$, $AC = ${AC}$. Найдите диаметр окружности.`);
}

function diameterOppositeSides() {
  const DBA = randInt(5, 85);
  return task('diameterOppositeSides', [DBA], 90 - DBA,
    `На окружности по разные стороны от диаметра $AB$ взяты точки $D$ и $C$. Известно, что $\\angle DBA = ${DBA}^\\circ$. Найдите угол $DCB$.${DEG}`);
}

function chordDiameter() {
  const HB = randInt(2, 30), MB = randInt(HB + 1, 60);
  const R = MB * MB / (2 * HB);
  if (!isInt(R * 10) || 2 * R <= HB) return null;
  return task('chordDiameter', [HB, MB], R,
    `Диаметр $AB$ окружности с центром $O$ пересекает хорду $MN$ этой окружности в точке $H$ так, что $MH = NH$. Найдите $MO$, если $MB = ${MB}$, $HB = ${HB}$.`);
}

// ── Многоугольники ──
function kiteAngle() {
  const B = randInt(10, 170), D = randInt(10, 178);
  const A = (360 - B - D) / 2;
  if (B + D >= 340 || A <= 0) return null;
  return task('kiteAngle', [B, D], A,
    `В выпуклом четырёхугольнике $ABCD$ известно, что $AB = BC$, $AD = CD$, $\\angle B = ${B}^\\circ$, $\\angle D = ${D}^\\circ$. Найдите угол $A$.${DEG}`);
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
  return task('regularPolygonAngle', [n, v, p, q], angle,
    `$${LETTERS.slice(0, n)}$ — правильный ${POLY_NAMES[n]}. Найдите угол $${name}$.${DEG}`);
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
