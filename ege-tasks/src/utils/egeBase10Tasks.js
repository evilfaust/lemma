// ЕГЭ база №10 «Прикладная геометрия»: бытовые сюжеты банка «Решу» —
// масштаб, «журавль», спицы и стрелки часов, перила, провод, тень от фонаря,
// лестницы, экран, заборы, паркет, участок с домом. Длины с корнем берутся
// из пифагоровых троек, поэтому ответ точный. Сторож —
// __tests__/egeBase10Tasks.test.js: пересчёт по числам НАПЕЧАТАННОГО условия.
import { rand, randInt } from './linearExpr';
import { fmt, plural } from './egeBase15Tasks';
import { generateTextTaskVariants, generateUniqueTextTask } from './textTaskGeneration';

const MISC = 'Разные задачи';
const CIRCLE = 'Окружность';
const TRAPEZOID = 'Трапеция';
const TRIANGLE = 'Треугольник';
const RECT = 'Прямоугольник';
const SQUARE = 'Квадрат';

const TRIPLES = [[3, 4, 5], [5, 12, 13], [8, 15, 17], [7, 24, 25], [20, 21, 29], [9, 40, 41], [12, 35, 37]];
/** Тройка a, b, c (катеты в случайном порядке), умноженная на k. */
function triple(k = 1, pool = TRIPLES) {
  const [a, b, c] = rand(pool);
  return Math.random() < 0.5 ? [a * k, b * k, c * k] : [b * k, a * k, c * k];
}
/** Число с шагом: tenths(15) = 1,5. */
const tenths = k => Math.round(k) / 10;
const n = x => fmt(Math.round(x * 1e6) / 1e6);
const m = x => `${n(x)} м`;

function answerOf(value) {
  const rounded = Math.round(value * 100) / 100;
  if (Math.abs(rounded - value) > 1e-9 || value < 0) return null;
  return String(rounded).replace('.', ',');
}
function task(type, params, value, text, figure = null) {
  const answer = answerOf(value);
  if (answer === null) return null;
  const statement_md = figure ? `${text}\n\n${figure}` : text;
  return { statement_md, answer, modelKey: JSON.stringify([type, params]) };
}

// ── Чертежи-схемы (```planim): как в банке — числа из условия, искомое «?»,
// буквы точек скрыты. Слишком вытянутая сцена сжимается по горизонтали
// (подписи несут настоящие числа). 🚨 Ответ на чертеже не печатается.
const coord = x => String(Math.round(x * 100) / 100).replace('.', ',');
/**
 * points: { A: [x, y], … } — имена из одной буквы; cmds — строки planim
 * (отрезки, пунктир, подписи). maxAspect — наибольшее отношение ширины к высоте.
 */
function scheme(points, cmds, { maxAspect = 3 } = {}) {
  const xs = Object.values(points).map(p => p[0]), ys = Object.values(points).map(p => p[1]);
  const w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys) || 1;
  const k = w / h > maxAspect ? maxAspect * h / w : 1;
  return [
    '```planim',
    ...Object.entries(points).map(([name, [x, y]]) => `${name} = (${coord(x * k)}; ${coord(y)})`),
    ...cmds,
    `скрыть ${Object.keys(points).join('')}`,
    '```',
  ].join('\n');
}
const label = (seg, value) => `длина ${seg} ${value === null ? '?' : m(value)}`;

// ── Разные задачи ──
function mapScale() {
  const km = tenths(randInt(1, 30) * 5), cm = randInt(2, 15);
  return task('mapScale', [km, cm], km * cm,
    `Масштаб карты такой, что в одном сантиметре ${n(km)} км. Чему равно расстояние между городами A и B (в км), если на карте оно составляет ${cm} см?`);
}

function wellSweep() {
  const short = randInt(1, 5), long = short + randInt(1, 5), rise = tenths(randInt(1, 6) * 5);
  // столб AP, коромысло SL через опору P, короткое плечо вверх-влево
  const post = Math.max(short, long) * 0.8, c = 0.94, sn = 0.34;
  const figure = scheme({
    A: [0, 0], P: [0, post], S: [-short * c, post + short * sn], L: [long * c, post - long * sn],
  }, ['AP', 'PS', 'PL', `длина PS ${m(short)}`, `длина PL ${m(long)}`], { maxAspect: 4 });
  return task('wellSweep', [short, long, rise], rise * long / short,
    `Колодец с «журавлём»: короткое плечо имеет длину ${m(short)}, а длинное — ${m(long)}. На сколько метров опустится конец длинного плеча, когда конец короткого поднимется на ${m(rise)}?`, figure);
}

// ── Окружность ──
function spokesAngle() {
  const count = rand([4, 5, 6, 8, 9, 10, 12, 15, 16, 18, 20, 24, 25, 30, 32, 36, 40, 45, 48, 50, 60, 72, 80]);
  return task('spokesAngle', [count], 360 / count, `Колесо имеет ${count} ${plural(count, ['спицу', 'спицы', 'спиц'])}. Углы между соседними спицами равны. Найдите величину угла (в градусах), который образуют две соседние спицы.`, wheel(count));
}

const SPOKE_NAMES = 'ABCDEFGHKLMNPQRS';
/** Колесо: окружность и n спиц, угол между двумя соседними — «?». Больше 16 спиц не рисуем. */
function wheel(count) {
  if (count > 16) return null;
  const names = SPOKE_NAMES.slice(0, count);
  return [
    '```planim',
    'O = (0; 0)',
    'окружность O 3',
    ...[...names].map((name, i) => `${name} на окр(O) ${Math.round((90 + 360 * i / count) * 100) / 100}`),
    ...[...names].map(name => `O${name}`),
    `угол AOB ?`,
    `скрыть O${names}`,
    '```',
  ].join('\n');
}

function spokesCount() {
  const count = rand([5, 6, 8, 9, 10, 12, 15, 18, 20, 24, 30, 36, 40, 45, 60, 72]), angle = 360 / count;
  return task('spokesCount', [count], count,
    `Сколько спиц в колесе, если угол между соседними спицами равен ${n(angle)}°? Все углы между соседними спицами равны.`);
}

const HOURS_WORDS = ['двенадцать', 'час', 'два', 'три', 'четыре', 'пять', 'шесть', 'семь', 'восемь', 'девять', 'десять', 'одиннадцать'];
function clockAngle() {
  const hour = randInt(0, 23), h12 = hour % 12;
  const angle = Math.min(30 * h12, 360 - 30 * h12);
  const time = Math.random() < 0.8
    ? `часов в ${hour}:00`
    : `в ${h12 === 1 ? 'час' : `${HOURS_WORDS[h12]} ${plural(h12 || 12, ['час', 'часа', 'часов'])}`} ${hour < 12 ? (hour < 5 ? 'ночи' : 'утра') : (hour < 17 ? 'дня' : 'вечера')}`;
  if (angle === 0 && Math.random() < 0.8) return null; // 0° — редко
  return task('clockAngle', [hour, time], angle,
    `Какой наименьший угол (в градусах) образуют минутная и часовая стрелки ${time}?`);
}

// ── Трапеция ──
function railing() {
  const h1 = tenths(randInt(5, 25)), h2 = h1 + tenths(randInt(2, 20));
  const w = 2.2 * h2;
  const figure = scheme({ A: [0, 0], B: [w, 0], D: [0, h1], C: [w, h2], M: [w / 2, (h1 + h2) / 2], P: [w / 2, 0] },
    ['AB', 'AD', 'BC', 'DC', 'MP', label('AD', h1), label('BC', h2), label('MP', null)]);
  return task('railing', [h1, h2], (h1 + h2) / 2,
    `Перила лестницы дачного дома для надёжности укреплены посередине вертикальным столбом. Найдите высоту этого столба, если наименьшая высота перил относительно земли равна ${m(h1)}, а наибольшая — ${m(h2)}. Ответ дайте в метрах.`, figure);
}

/** Дом (стена AB), столб CD, провод BD; known — какие длины подписать числом. */
function wireFigure({ dist, attach, poleHeight, pole, wire }) {
  return scheme({ A: [0, 0], B: [0, attach], C: [dist, 0], D: [dist, poleHeight] },
    ['AC', 'AB', 'CD', 'BD', label('AB', attach), label('AC', dist), label('CD', pole), label('BD', wire)]);
}

function wireLength() {
  const [dist, diff, wire] = triple(1, TRIPLES.slice(0, 4)), attach = randInt(2, 6);
  if (dist > 30) return null;
  return task('wireLength', [dist, diff, attach], wire,
    `От столба высотой ${m(attach + diff)} к дому натянут провод, который крепится на высоте ${m(attach)} от земли. Расстояние от дома до столба равно ${m(dist)}. Найдите длину провода. Ответ дайте в метрах.`,
    wireFigure({ dist, attach, poleHeight: attach + diff, pole: attach + diff, wire: null }));
}

function poleHeight() {
  const [dist, diff, wire] = triple(1, TRIPLES.slice(0, 4)), attach = randInt(2, 6);
  if (dist > 30) return null;
  return task('poleHeight', [dist, diff, attach], attach + diff,
    `От столба к дому натянут провод длиной ${m(wire)}, который закреплён на стене дома на высоте ${m(attach)} от земли. Найдите высоту столба, если расстояние от дома до столба равно ${m(dist)}. Ответ дайте в метрах.`,
    wireFigure({ dist, attach, poleHeight: attach + diff, pole: null, wire }));
}

// ── Треугольник ──
function slide() {
  const h = tenths(randInt(15, 50));
  const w = 2.2 * h;
  const figure = scheme({ A: [0, 0], T: [w, h], G: [w, 0], M: [w / 2, h / 2], P: [w / 2, 0] },
    ['AG', 'TG', 'AT', 'MP', label('TG', h), label('MP', null)]);
  return task('slide', [h], h / 2,
    `Детская горка укреплена вертикальным столбом, расположенным посередине спуска. Найдите высоту этого столба, если высота горки равна ${m(h)}. Ответ дайте в метрах.`, figure);
}

/** Фонарь высотой H, человек ростом p на расстоянии d, тень s: p/H = s/(d + s). */
function lamp() {
  const p = rand([1.5, 1.6, 1.7, 1.8, 2]), s = tenths(randInt(10, 120)), k = rand([2, 2.5, 3, 4, 5]);
  const H = p * k, d = s * (k - 1);
  const ok = [H, d, s].every(x => Math.abs(x * 10 - Math.round(x * 10)) < 1e-9);
  return ok ? { p, s, H, d } : null;
}
/** Фонарь AB, человек CD, конец тени E, луч BE пунктиром; null — искомое «?». */
function shadowFigure(L, { H, p, d, s }) {
  return scheme({ A: [0, 0], B: [0, L.H], C: [L.d, 0], D: [L.d, L.p], E: [L.d + L.s, 0] },
    ['AC', 'CE', 'AB', 'CD', 'BE', 'пунктир BE', label('AB', H), label('CD', p), label('AC', d), label('CE', s)],
    { maxAspect: 3.5 });
}
function shadowPerson() {
  const L = lamp();
  return L && task('shadowPerson', [L.p, L.s, L.H], L.p,
    `Человек стоит на расстоянии ${m(L.d)} от столба, на котором висит фонарь, расположенный на высоте ${m(L.H)}. Длина тени человека равна ${m(L.s)}. Какого роста человек (в метрах)?`,
    shadowFigure(L, { H: L.H, p: null, d: L.d, s: L.s }));
}
function shadowLamp() {
  const L = lamp();
  return L && task('shadowLamp', [L.p, L.s, L.H], L.H,
    `Человек, рост которого равен ${m(L.p)}, стоит на расстоянии ${m(L.d)} от уличного фонаря. При этом длина тени человека равна ${m(L.s)}. Определите высоту фонаря (в метрах).`,
    shadowFigure(L, { H: null, p: L.p, d: L.d, s: L.s }));
}
function shadowDistance() {
  const L = lamp();
  return L && task('shadowDistance', [L.p, L.s, L.H], L.d,
    `На каком расстоянии (в метрах) от фонаря стоит человек ростом ${m(L.p)}, если длина его тени равна ${m(L.s)}, а высота фонаря — ${m(L.H)}?`,
    shadowFigure(L, { H: L.H, p: L.p, d: null, s: L.s }));
}

function fireLadder() {
  const [base, height, len] = triple(randInt(1, 2), TRIPLES.slice(0, 3));
  const ask = rand(['height', 'base']);
  // стена AB, земля CA, лестница CB, прямой угол при A
  const figure = scheme({ A: [0, 0], B: [0, height], C: [-base, 0] },
    ['CA', 'AB', 'CB', 'прямой угол BAC', label('CB', len),
      label('AB', ask === 'height' ? null : height), label('CA', ask === 'base' ? null : base)], { maxAspect: 4 });
  return task('fireLadder', [base, height, ask], ask === 'height' ? height : base, ask === 'height'
    ? `Пожарную лестницу длиной ${m(len)} приставили к окну дома. Нижний конец лестницы отстоит от стены дома на ${m(base)}. На какой высоте расположено окно? Ответ дайте в метрах.`
    : `Лестница длиной ${m(len)} прислонена к вертикальной стене. Верхний конец лестницы находится на высоте ${m(height)} над землёй. На каком расстоянии от стены находится нижний конец лестницы? Ответ дайте в метрах.`, figure);
}

function electrician() {
  // лестница L, недостающая высота (лампа − рост) и отступ — тройка, умноженная на 0,1·k
  const [a, b, c] = rand([[3, 4, 5], [6, 8, 10]]), k = rand([0.2, 0.3, 0.4, 0.5, 0.6]);
  const [gap, dist] = Math.random() < 0.5 ? [a * k, b * k] : [b * k, a * k];
  const ladder = c * k, p = rand([1.6, 1.7, 1.8, 1.9]), bulb = p + gap;
  return task('electrician', [gap, dist, p], dist,
    `Электрику ростом ${m(p)} нужно поменять лампочку, закреплённую на стене дома на высоте ${m(bulb)}. Для этого у него есть лестница длиной ${m(ladder)}. На каком наибольшем расстоянии от стены должен быть установлен нижний конец лестницы, чтобы с последней ступеньки электрик дотянулся до лампочки? Ответ дайте в метрах.`);
}

// ── Прямоугольник ──
function tvScreen() {
  const [w, h, d] = triple(rand([2, 4, 5, 10]), [[3, 4, 5], [5, 12, 13], [8, 15, 17], [20, 21, 29]]);
  if (d > 160) return null;
  const askWidth = Math.random() < 0.5;
  return task('tvScreen', [w, h, d, askWidth], askWidth ? w : h, askWidth
    ? `Диагональ прямоугольного телевизионного экрана равна ${d} см, а высота экрана — ${h} см. Найдите ширину экрана. Ответ дайте в сантиметрах.`
    : `Диагональ прямоугольного телевизионного экрана равна ${d} см, а ширина экрана — ${w} см. Найдите высоту экрана. Ответ дайте в сантиметрах.`);
}

function fenceGate() {
  const a = randInt(4, 18) * 5, b = randInt(4, 18) * 5, gate = randInt(2, 6);
  if (a === b) return null;
  return task('fenceGate', [a, b, gate], 2 * (a + b) - gate,
    `Участок земли имеет прямоугольную форму. Стороны прямоугольника равны ${m(a)} и ${m(b)}. Найдите длину забора (в метрах), которым нужно огородить участок, если в заборе нужно предусмотреть ворота шириной ${m(gate)}.`);
}

function fenceSea() {
  const b = randInt(2, 9) * 100, a = b + randInt(1, 7) * 100;
  return task('fenceSea', [a, b], a + 2 * b,
    `Участок земли для строительства санатория имеет форму прямоугольника, стороны которого равны ${m(a)} и ${m(b)}. Одна из бо́льших сторон участка идёт вдоль моря, а три остальные стороны нужно отгородить забором. Найдите длину этого забора. Ответ дайте в метрах.`);
}

function fenceDivide() {
  const b = randInt(2, 10) * 5, a = b + randInt(1, 8) * 5;
  return task('fenceDivide', [a, b], 2 * (a + b) + b,
    `Дачный участок имеет форму прямоугольника со сторонами ${m(a)} и ${m(b)}. Хозяин планирует обнести его забором и разделить таким же забором на две части, одна из которых имеет форму квадрата. Найдите общую длину забора в метрах.`);
}

function parquet() {
  const a = randInt(3, 10), b = randInt(3, 12), [c, d] = rand([[5, 20], [10, 20], [10, 25], [10, 40], [20, 25], [25, 40]]);
  const count = a * b * 10000 / (c * d);
  if (!Number.isInteger(count)) return null;
  return task('parquet', [a, b, c, d], count,
    `Пол в комнате, имеющей форму прямоугольника со сторонами ${m(a)} и ${m(b)}, требуется покрыть паркетом из прямоугольных дощечек со сторонами ${c} см и ${d} см. Сколько потребуется таких дощечек?`);
}

function roomPlan() {
  const w = tenths(randInt(25, 45)), l = tenths(randInt(40, 70)), real = Math.round(w * l * 100) / 100;
  const diff = tenths(randInt(1, 5)) * rand([1, -1]), plan = Math.round((real + diff) * 100) / 100;
  if (plan <= 0) return null;
  return task('roomPlan', [w, l, plan], Math.abs(Math.round((real - plan) * 100) / 100),
    `На плане указано, что прямоугольная комната имеет площадь ${n(plan)} кв. м. Точные измерения показали, что ширина комнаты равна ${m(w)}, а длина — ${m(l)}. На сколько квадратных метров площадь комнаты отличается от значения, указанного в плане?`);
}

function plotRect() {
  const a = randInt(4, 10) * 5, b = randInt(4, 10) * 5, c = randInt(5, 15), d = randInt(5, 12);
  if (a === b) return null;
  return task('plotRect', [a, b, c, d], a * b - c * d,
    `Дачный участок имеет форму прямоугольника, стороны которого равны ${m(a)} и ${m(b)}. Дом, расположенный на участке, на плане также имеет форму прямоугольника, стороны которого равны ${m(c)} и ${m(d)}. Найдите площадь оставшейся части участка, не занятой домом. Ответ дайте в квадратных метрах.`);
}

// ── Квадрат ──
function plotSquare() {
  const a = randInt(4, 10) * 5, c = randInt(5, 15), d = randInt(5, 12);
  return task('plotSquare', [a, c, d], a * a - c * d,
    `Дачный участок имеет форму квадрата со стороной ${m(a)}. Дом, расположенный на участке, имеет форму прямоугольника размером ${c} м × ${d} м. Найдите площадь оставшейся части участка. Ответ дайте в квадратных метрах.`);
}

const MAKERS = {
  mapScale, wellSweep, spokesAngle, spokesCount, clockAngle, railing, wireLength, poleHeight,
  slide, shadowPerson, shadowLamp, shadowDistance, fireLadder, electrician,
  tvScreen, fenceGate, fenceSea, fenceDivide, parquet, roomPlan, plotRect, plotSquare,
};

const TYPES = {
  mapScale: ['Масштаб карты', MISC],
  wellSweep: ['Колодец с «журавлём»', MISC],
  spokesAngle: ['Колесо: угол между спицами', CIRCLE],
  spokesCount: ['Колесо: число спиц по углу', CIRCLE],
  clockAngle: ['Угол между стрелками часов', CIRCLE],
  railing: ['Перила: столб посередине', TRAPEZOID],
  wireLength: ['Провод от столба: длина', TRAPEZOID],
  poleHeight: ['Провод от столба: высота столба', TRAPEZOID],
  slide: ['Детская горка: столб посередине', TRIANGLE],
  shadowPerson: ['Тень от фонаря: рост человека', TRIANGLE],
  shadowLamp: ['Тень от фонаря: высота фонаря', TRIANGLE],
  shadowDistance: ['Тень от фонаря: расстояние до фонаря', TRIANGLE],
  fireLadder: ['Лестница у стены', TRIANGLE],
  electrician: ['Электрик и лестница', TRIANGLE],
  tvScreen: ['Экран телевизора: диагональ', RECT],
  fenceGate: ['Забор с воротами', RECT],
  fenceSea: ['Забор вдоль моря с трёх сторон', RECT],
  fenceDivide: ['Забор с перегородкой: квадрат и остаток', RECT],
  parquet: ['Паркет: сколько дощечек', RECT],
  roomPlan: ['Площадь комнаты: план и измерения', RECT],
  plotRect: ['Прямоугольный участок с домом', RECT],
  plotSquare: ['Квадратный участок с домом', SQUARE],
};

// У этих сюжетов мало разных чисел — потолок заданий на лист (экран скажет сам).
const MAX_TASKS = { spokesAngle: 20, spokesCount: 15, clockAngle: 20, fireLadder: 20 };
export const EGE_BASE_10_TYPES = Object.fromEntries(
  Object.entries(TYPES).map(([type, [label, subtopic]]) => [type, { label, subtopic, maxTasks: MAX_TASKS[type] }]),
);
export const APPLIED_GEOMETRY_LABELS = Object.fromEntries(Object.entries(TYPES).map(([type, [label]]) => [type, label]));
export const APPLIED_GEOMETRY_GROUPS = [
  ['Разные задачи', MISC], ['Окружность', CIRCLE], ['Трапеция', TRAPEZOID],
  ['Треугольник', TRIANGLE], ['Прямоугольник', RECT], ['Квадрат', SQUARE],
].map(([label, subtopic]) => ({ label, keys: Object.keys(TYPES).filter(type => TYPES[type][1] === subtopic) }));

/** Одно задание типа или null (числа не подошли). */
export function makeAppliedGeometryTask(type) {
  for (let attempt = 0; attempt < 2000; attempt++) {
    const t = MAKERS[type]();
    if (t) return t;
  }
  return null;
}

export function generateEgeBase10Task(type, usedModels, usedStatements) {
  return generateUniqueTextTask(() => makeAppliedGeometryTask(type), TYPES[type][0], usedModels, usedStatements);
}

export function generateAppliedGeometryVariants(settings) {
  return generateTextTaskVariants(settings, EGE_BASE_10_TYPES, generateEgeBase10Task);
}
