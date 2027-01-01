// Строка команд планиметрического редактора ⇄ операции журнала. Эта же
// грамматика — текстовый формат блока ```planim (dsl.js).
//
// Разбор прощающий, как в стереоредакторе: русская раскладка («М» кириллицей
// = M), знаки ∩ / × / x, отношение «1:2», дробь «1/3», «середина».
//
//   A = (0; 0)               свободная точка (её можно двигать)
//   треугольник ABC 5 6 7    фигура по сторонам (AB, BC, AC) — три точки и контур
//   квадрат ABCD 4           и другие фигуры: прямоугольник, ромб, трапеция…
//   M на AB 1:2 | середина AB
//   X = AC ∩ BD              пересечение прямых
//   H = высота C AB          основание, отрезок CH и прямой угол
//   M = медиана C AB · L = биссектриса ACB
//   AB | прямая AB | луч AB  отрезок, прямая, луч
//   прямая K || AB · прямая K ⊥ AB · биссектриса угла ABC
//   окружность O A | окружность O 3 | O = описанная ABC | I = вписанная ABC
//   X = AB ∩ окр(O,A)        пересечение с окружностью
//   касательная в A окр(O,A) · общие касательные окр(O;3) окр(Q;1) · вневписанная ABC
//   D = симметрия C AB · поворот ABC O 60 · гомотетия C O 2 · перенос C AB   образ
//   внешний угол ABC · средняя линия AB BC · H = ортоцентр ABC
//   длина AB · угол ABC = · площадь ABC   живые числа (≈ — десятичной)
//   угол ABC 2 α · равны AB CD · длина AB 5   пометки
//   пунктир CH · цвет отрезка AB красный · скрыть O   оформление (не шаги)
//   скрыть отрезок AM · скрыть прямую AB · скрыть окр(O) · скрыть шаг 5 · показать всё
//
// Построения по размерам, дуги по точкам, координаты, уравнения, след точки —
// в commandsMore.js (разбираются раньше: у них более точные формулировки).

import {
  prettyName, splitNames, parseLineRef, parseCircleRef, isCircleTok, lineRefText, circleRefText,
  lineRefPretty, circleRefPretty,
} from './refs';
import { newOpId, evaluateScene, renamePoint, segKey } from './scene';
import { nextFreeName, nextFreeNames, imageName } from './naming';
import {
  figureOps, figureVertexCount, figurePoints, solveTriangle, FIGURE_IMPOSSIBLE,
} from './figures';
import { lineCircle, circleCircle, commonTangent } from './geometry';
import { dist } from './vec2';
import { colorKeyFromWord } from '../stereo/render';
import { parsePosition } from '../stereo/commands';
import { figureMatches } from './constraints';

import {
  NAME, NUM, toNum, fmt, takeAt, atText, liveMode,
} from './commandParts';
import { parseLabeledMore, parseMore, describeMore, moreToCommand } from './commandsMore';

export { parsePosition };

const CYR_TO_LAT = {
  А: 'A', В: 'B', С: 'C', Е: 'E', Н: 'H', К: 'K', М: 'M', О: 'O', Р: 'P', Т: 'T', Х: 'X', У: 'Y',
};

// Латинские служебные слова; всё остальное латиницей — имена точек.
const LATIN_WORDS = new Set([
  'seg', 'segment', 'line', 'ray', 'par', 'perp', 'circle', 'polygon', 'fill', 'rename',
  'undo', 'on', 'in', 'mid', 'midpoint', 'foot', 'altitude', 'median', 'bisector', 't', 'x',
  'color', 'red', 'blue', 'green', 'orange', 'violet', 'purple', 'black', 'dash', 'solid',
  'hide', 'show', 'tick', 'auto', 'circumcircle', 'incircle', 'vector', 'vec', 'axes',
]);

/** Убрать пробелы внутри скобок: «(P || AB)» → «(P||AB)», «окр(O, A)» → «окр(O,A)». */
function stripParenSpaces(s) {
  let depth = 0;
  let out = '';
  for (const ch of s) {
    if (ch === '(') depth += 1;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    if (depth > 0 && /\s/.test(ch)) continue;
    out += ch;
  }
  return out;
}

/** Слова через пробел или запятую; запятая внутри скобок — «окр(O,A)» — не делит. */
const tokens = (text) => String(text).split(/[\s,]+(?![^()]*\))/).filter(Boolean);

/**
 * Кириллица-двойник → латиница (только отдельно стоящие заглавные — начало
 * русского слова не трогаем), имена точек строчными — заглавными («mn» → «MN»),
 * координаты в скобках — к виду «(x;y)».
 */
export function normalizeCommand(text) {
  const s = String(text || '')
    .replace(/−/g, '-')
    .replace(/[АВСЕНКМОРТХУ](?![а-яё])/g, (c) => CYR_TO_LAT[c])
    .replace(/[₀-₉]/g, (c) => String('₀₁₂₃₄₅₆₇₈₉'.indexOf(c)))
    .replace(/[′’ʹ]/g, "'")
    .replace(/″/g, "''")
    .replace(/\b[a-z][a-z0-9]*\b/g, (w) => (LATIN_WORDS.has(w) ? w : w.toUpperCase()))
    .replace(/^\s*x(?=\s*=)/, 'X') // «x = …» — имя точки, а не знак пересечения
    .replace(/∥/g, '||')
    .replace(/_\|_|⟂/g, '⊥')
    .replace(new RegExp(`\\(\\s*(${NUM})\\s+(${NUM})\\s*\\)`, 'g'), '($1;$2)')
    .replace(/\(\s*(-?\d+(?:\.\d+)?)\s*,\s+(-?\d+(?:\.\d+)?)\s*\)/g, '($1;$2)')
    .replace(/\((-?\d+),(-?\d+)\)/g, '($1;$2)');
  return stripParenSpaces(s)
    .replace(/\s*\|\|\s*/g, '||')
    .replace(/\s*⊥\s*/g, '⊥')
    .replace(/(окр[а-яё]*|впис[а-яё]*|вневпис[а-яё]*|диам[а-яё]*)\s+\(/gi, '$1(')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Имя точки, набранное как угодно («м», «m1», «К») → «M», «M1», «K». */
export function normalizePointName(text) {
  return String(text || '')
    .trim()
    .toUpperCase()
    .replace(/[АВСЕНКМОРТХУ]/g, (c) => CYR_TO_LAT[c])
    .replace(/[₀-₉]/g, (c) => String('₀₁₂₃₄₅₆₇₈₉'.indexOf(c)))
    .replace(/[′’ʹ]/g, "'")
    .replace(/″/g, "''");
}

const OP_RE = '(?:∩|×|\\^|(?<![A-Za-z0-9])[xх](?![A-Za-z0-9])|пересеч[а-яё]*(?:\\s+с)?)';
const OPERAND = '((?:окр|впис|вневпис|диам)[а-яё]*\\([^\\s]*\\)|\\([^\\s]+\\)|[A-Z0-9\']+)';

const COLOR_HINT = 'Цвета: красный, синий, зелёный, оранжевый, фиолетовый; «нет» — снять';

const DIR_WORDS = [
  [/^(в?право|справа|right|e)$/, 0], [/^(в?верх|сверху|up|n)$/, 90],
  [/^(в?лево|слева|left|w)$/, 180], [/^(в?низ|снизу|down|s)$/, 270],
];

/** «135», «вверх-влево», «авто» → угол в градусах; null — авто; undefined — не понял. */
function parseLabelDir(word) {
  const w = String(word || '').toLowerCase();
  if (/^(авто|auto|нет|сброс)$/.test(w)) return null;
  if (/^-?\d+(?:[.,]\d+)?$/.test(w)) return toNum(w);
  let x = 0;
  let y = 0;
  for (const part of w.split(/[-\s]+/).filter(Boolean)) {
    const hit = DIR_WORDS.find(([re]) => re.test(part));
    if (!hit) return undefined;
    x += Math.cos((hit[1] * Math.PI) / 180);
    y += Math.sin((hit[1] * Math.PI) / 180);
  }
  if (Math.hypot(x, y) < 1e-9) return undefined;
  return Math.round((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

// --- команды с подписью: её текст нельзя «нормализовать» (x не должен стать X) ---

function parseLabeled(raw, model) {
  let m = /^(?:длина|подпись|length|label)\s+(\S+)(?:\s+(.+))?$/i.exec(raw);
  if (m) {
    const n = splitNames(normalizeCommand(m[1]));
    if (!n || n.length !== 2) throw new Error('Подпись отрезка: «длина AB 5» (без числа — его настоящая длина)');
    const { rest, at } = takeAt(m[2]);
    const live = liveMode(rest);
    const op = { id: newOpId(), type: 'measure', ref: n, ...(live ? { auto: live } : { text: rest }) };
    if (at) op.at = at;
    return { op };
  }

  m = /^(площадь|периметр|area|perimeter)\s+(\S+)(?:\s+(.+))?$/i.exec(raw);
  if (m) {
    const n = splitNames(normalizeCommand(m[2]));
    const { rest, at } = takeAt(m[3]);
    const live = liveMode(rest);
    if (!n || n.length < 3 || !live) throw new Error('Площадь и периметр — по вершинам: «площадь ABC», «периметр ABCD»; «площадь ABC ≈» — десятичной');
    const op = { id: newOpId(), type: 'metric', what: /^(пер|per)/i.test(m[1]) ? 'perimeter' : 'area', pts: n, auto: live };
    if (at) op.at = at;
    return { op };
  }

  m = /^(?:текст|надпись|text)\s+(.+)$/i.exec(raw);
  if (m) {
    const rest = m[1].replace(/−/g, '-');
    const q = new RegExp(`^\\(\\s*(${NUM})\\s*(?:;|\\s)\\s*(${NUM})\\s*\\)\\s+(.+)$`).exec(rest)
      || /^\(\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*\)\s+(.+)$/.exec(rest)
      || new RegExp(`^(${NUM})\\s+(${NUM})\\s+(.+)$`).exec(rest);
    if (!q) throw new Error('Надпись: «текст (3; 4) a» — координаты и сам текст');
    return { op: { id: newOpId(), type: 'text', x: toNum(q[1]), y: toNum(q[2]), text: q[3].trim() } };
  }

  m = /^(прямой\s+угол|внешний\s+угол|угол|angle)\s+(\S+)(?:\s+(.+))?$/i.exec(raw);
  if (m) {
    const n = splitNames(normalizeCommand(m[2]));
    if (!n || n.length !== 3) throw new Error('Угол — тремя точками, вершина посередине: «угол ABC»');
    const op = { id: newOpId(), type: 'angle', pts: n };
    if (/^прямой/i.test(m[1])) op.right = true;
    if (/^внешний/i.test(m[1])) op.ext = true;
    const { rest, at } = takeAt(m[3]);
    const words = rest.split(/\s+/).filter(Boolean);
    if (words.length && /^[123]$/.test(words[0])) op.arcs = Number(words.shift());
    let label = words.join(' ');
    if (/^\d+(?:[.,]\d+)?$/.test(label)) label += '°';
    if (label === '=') op.auto = 'exact';
    else if (label) op.label = label;
    if (label && at) op.at = at;
    return { op };
  }
  return null;
}

// --- готовые фигуры ---------------------------------------------------------------

const FIGURE_WORDS = [
  [/^прямоугольный\s+треугольник/i, 'rightTriangle', ['a', 'b']],
  [/^равнобедренный\s+треугольник/i, 'isoTriangle', ['a', 'h']],
  [/^(?:равносторонний|правильный)\s+треугольник/i, 'equilateral', ['a']],
  [/^треугольник/i, 'triangle', ['a', 'b', 'c']],
  [/^квадрат/i, 'square', ['a']],
  [/^прямоугольник/i, 'rectangle', ['a', 'b']],
  [/^параллелограмм/i, 'parallelogram', ['a', 'b', 'angle']],
  [/^ромб/i, 'rhombus', ['a', 'angle']],
  [/^равнобедренная\s+трапеция/i, 'isoTrapezoid', ['a', 'b', 'h']],
  [/^прямоугольная\s+трапеция/i, 'rightTrapezoid', ['a', 'b', 'h']],
  [/^трапеция/i, 'trapezoid', ['a', 'b', 'h']],
  [/^четыр[её]хугольник/i, 'quad', []],
  [/^правильный(?:\s+[а-яё]*угольник)?/i, 'regular', ['a']],
];

/** Куда поставить новую фигуру: правее уже нарисованного. */
export function freeOrigin(model) {
  const b = model?.bbox;
  if (!b) return { x: 0, y: 0 };
  return { x: Math.ceil(b.x1 + 2), y: Math.floor(b.y0) };
}

/** «треугольник ABC AB=5 AC=7 A=60» → { names, spec } */
function parseTriangleData(rest, right = false) {
  const words = rest.replace(/\s*=\s*/g, '=').split(/\s+/).filter(Boolean);
  const data = words.filter((w) => w.includes('='));
  const heads = words.filter((w) => !w.includes('='));
  const hint = 'Данные треугольника: «треугольник ABC AB=5 AC=7 A=60» — стороны и углы в градусах';
  const parsed = data.map((w) => {
    const q = new RegExp(`^(?:∠)?(\\S+?)=(${NUM})°?$`).exec(w);
    const n = q && splitNames(q[1]);
    if (!n || n.length > 2 || !(toNum(q[2]) > 0)) throw new Error(`Не понял «${w}». ${hint}`);
    return { n, v: toNum(q[2]) };
  });
  const names = heads.length ? splitNames(heads.join('')) : [...new Set(parsed.flatMap((d) => d.n))].sort();
  if (!names || names.length !== 3 || new Set(names).size !== 3) throw new Error(hint);
  const given = {};
  for (const { n, v } of parsed) {
    const key = n.map((x) => names.indexOf(x)).sort().join('');
    if (key.includes('-') || (n.length === 2 && n[0] === n[1])) throw new Error(`В треугольнике ${names.map(prettyName).join('')} нет «${n.join('')}»`);
    if (given[key] != null) throw new Error(`${n.join('')} задано дважды`);
    given[key] = v;
  }
  // «прямоугольный треугольник ABC AB=5 A=30» — прямой угол C подразумевается.
  if (right && ![0, 1, 2].some((i) => given[i] === 90)) given[2] = 90;
  const spec = solveTriangle(names, given);
  if (spec.error) throw new Error(spec.error);
  if (right && given[2] === 90) {
    const pts = figurePoints(spec);
    if (!pts) throw new Error(FIGURE_IMPOSSIBLE);
    const side = (i, j) => Math.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1]);
    return { names, spec: { kind: 'rightTriangle', a: side(0, 2), b: side(1, 2) } };
  }
  return { names, spec };
}

/** Фигуры, у которых числа — не первые размеры подряд: диагонали, боковые стороны, высота. */
/** «ромб KLMN KM=6 LN=8» → числа у сторон и диагоналей четырёхугольника. */
function quadByLetters(t) {
  const m = new RegExp(`^(ромб|параллелограмм|(?:равнобедренная )?трапеция) ((?:${NAME}){4}) (.+=.+)$`, 'i').exec(t);
  if (!m) return null;
  const names = splitNames(m[2]);
  const got = {};
  for (const w of m[3].split(/[\s,]+/).filter(Boolean)) {
    const p = new RegExp(`^([^=]+)=(${NUM})°?$`).exec(w);
    const on = p && splitNames(p[1]);
    const at = on?.map((n) => names.indexOf(n));
    const key = p && /^h$/i.test(p[1]) ? 'h' : at && at.every((i) => i >= 0) && at.length <= 2 ? [...at].sort().join('') : null;
    if (!key) throw new Error(`Не понял «${w}»: сторона, диагональ или угол этой фигуры — «AB=5», «AC=6», «A=60», высота — «h=4»`);
    got[key] = toNum(p[2]);
  }
  const has = (...keys) => keys.every((k) => got[k] != null) && Object.keys(got).length === keys.length;
  const kind = m[1].toLowerCase();
  const done = (spec) => ({ names: m[2], spec });
  const byHeight = (a, b, h) => {
    if (!(h > 0) || h > b) throw new Error('Высота не больше боковой стороны');
    return done({ kind: 'parallelogram', a, b, angle: (Math.asin(h / b) * 180) / Math.PI });
  };
  if (kind === 'ромб') {
    if (has('02', '13')) return done({ kind: 'rhombusDiag', a: got['02'], b: got['13'] });
    const side = ['01', '12', '23', '03'].find((k) => got[k] != null);
    if (side && has(side, '0')) return done({ kind: 'rhombus', a: got[side], angle: got['0'] });
    throw new Error('Ромб — по диагоналям «ромб ABCD AC=6 BD=8» или по стороне и углу «ромб ABCD AB=5 A=60»');
  }
  if (kind === 'параллелограмм') {
    if (has('03', '01', '0')) return done({ kind: 'parallelogram', a: got['03'], b: got['01'], angle: got['0'] });
    if (has('03', '01', 'h')) return byHeight(got['03'], got['01'], got.h);
    throw new Error('Параллелограмм — две стороны и угол или высота: «параллелограмм ABCD AD=7 AB=4 A=60», «… AD=7 AB=5 h=4»');
  }
  if (has('03', '12', '01', '23')) return done({ kind: 'trapezoidSides', a: got['03'], b: got['12'], c: got['01'], d: got['23'] });
  if (has('03', '12', 'h')) return done({ kind: /^равно/.test(kind) ? 'isoTrapezoid' : 'trapezoid', a: got['03'], b: got['12'], h: got.h });
  throw new Error('Трапеция — четыре стороны «трапеция ABCD AD=10 BC=4 AB=5 CD=5» или основания и высота «… AD=8 BC=4 h=4»');
}

function specialFigure(src) {
  const N = `(${NUM})`;
  const S = '\\s*(?:,|и|x|х|×)?\\s*';
  const H = `((?:${NAME}){3,4})?\\s*`;
  const t = src.replace(/\s*=\s*/g, '=').replace(/\s+/g, ' ');
  const lettered = quadByLetters(t);
  if (lettered) return lettered;
  let m = new RegExp(`^ромб ${H}(?:с )?(?:диагонал[а-яё]*) ${N}${S}${N}$`, 'i').exec(t) || new RegExp(`^ромб ${H}${N}${S}${N} диагонал[а-яё]*$`, 'i').exec(t);
  if (m) return { names: m[1], spec: { kind: 'rhombusDiag', a: toNum(m[2]), b: toNum(m[3]) } };
  m = new RegExp(`^трапеция ${H}${N}${S}${N}(?: (?:с )?бок[а-яё]*(?: сторон[а-яё]*)?)? ${N}${S}${N}$`, 'i').exec(t);
  if (m) return { names: m[1], spec: { kind: 'trapezoidSides', a: toNum(m[2]), b: toNum(m[3]), c: toNum(m[4]), d: toNum(m[5]) } };
  m = new RegExp(`^параллелограмм ${H}${N}${S}${N} (?:с )?высот[а-яё]* ${N}$`, 'i').exec(t);
  if (m) {
    const [a, b, h] = [m[2], m[3], m[4]].map(toNum);
    if (!(h > 0) || h > b) throw new Error('Высота параллелограмма к стороне AD не больше боковой стороны AB: «параллелограмм ABCD 6 4 высота 3»');
    return { names: m[1], spec: { kind: 'parallelogram', a, b, angle: (Math.asin(h / b) * 180) / Math.PI } };
  }
  m = new RegExp(`^прямоугольный треугольник ${H}гипотенуз[а-яё]* ${N} (катет[а-яё]*|угол) ${N}°?$`, 'i').exec(t);
  if (m) {
    const [c, v] = [toNum(m[2]), toNum(m[4])];
    const leg = /^угол/i.test(m[3]) ? c * Math.cos((v * Math.PI) / 180) : v;
    if (!(leg > 0) || leg >= c) throw new Error('Катет должен быть меньше гипотенузы, острый угол — меньше 90°');
    return { names: m[1], spec: { kind: 'rightTriangle', a: leg, b: Math.sqrt(c * c - leg * leg) } };
  }
  return null;
}

function parseFigure(src, model) {
  const special = specialFigure(src);
  if (special) {
    const names = special.names ? splitNames(special.names) : nextFreeNames(model, figureVertexCount(special.spec), 'free');
    if (names.length !== figureVertexCount(special.spec)) throw new Error(`Нужно ${figureVertexCount(special.spec)} буквы вершин, а не ${names.length}`);
    const have = names.filter((n) => model?.points?.[n]);
    if (have.length) throw new Error(`Точки ${have.map(prettyName).join(', ')} уже есть — фигура с размерами строится на новых буквах`);
    const r = figureOps(special.spec, names, freeOrigin(model));
    if (r.error) throw new Error(r.error);
    return { ops: r.ops };
  }
  const hit = FIGURE_WORDS.find(([re]) => re.test(src));
  if (!hit) return null;
  const [re, kind0, keys] = hit;
  if (['triangle', 'rightTriangle'].includes(kind0) && src.includes('=')) {
    const { names, spec } = parseTriangleData(src.replace(re, '').trim(), kind0 === 'rightTriangle');
    const have = names.filter((n) => model?.points?.[n]);
    if (have.length) throw new Error(`Точки ${have.map(prettyName).join(', ')} уже есть — фигура с размерами строится на новых буквах`);
    const r = figureOps(spec, names, freeOrigin(model));
    if (r.error) throw new Error(r.error);
    return { ops: r.ops };
  }
  const words = src.replace(re, '').trim().split(/\s+/).filter(Boolean);
  let names = null;
  const nums = [];
  for (const w of words) {
    if (new RegExp(`^${NUM}$`).test(w)) nums.push(toNum(w));
    else if (!names && splitNames(w)) names = splitNames(w);
    else throw new Error(`Не понял «${w}». Пример: «треугольник ABC 5 6 7», «квадрат ABCD 4»`);
  }
  let kind = kind0;
  const spec = {};
  if (kind === 'regular') {
    // «правильный ABCDEF 3» — сторон по числу букв; «правильный 6 3» — шесть сторон, ребро 3.
    if (names) spec.n = names.length;
    else if (nums.length) spec.n = nums.shift();
    if (nums.length) spec.a = nums[0];
  } else {
    if (kind === 'triangle' && nums.length === 3) kind = 'triangleSss';
    else if (kind === 'triangle' && nums.length) throw new Error('Треугольник по сторонам — три числа: «треугольник ABC 5 6 7» (AB, BC, AC)');
    if (nums.length > keys.length) {
      throw new Error(keys.length ? `Лишние числа: у этой фигуры размеров ${keys.length}` : 'Этой фигуре размеры не нужны: вершины двигаются мышью');
    }
    keys.forEach((k, i) => { if (nums[i] != null) spec[k] = nums[i]; });
  }
  spec.kind = kind;
  const need = figureVertexCount(spec);

  if (names) {
    const have = names.filter((n) => model?.points?.[n]);
    // Все точки уже стоят — «треугольник ABC» просто обводит их контуром.
    if (have.length === names.length && !nums.length && !/^(правильн|равност)/i.test(src)) {
      if (names.length < 3) throw new Error('Многоугольник — не меньше трёх точек');
      return { op: { id: newOpId(), type: 'polygon', pts: names } };
    }
    if (have.length) {
      throw new Error(`Точки ${have.map(prettyName).join(', ')} уже есть — фигура с размерами строится на новых буквах`);
    }
    if (names.length !== need) throw new Error(`Нужно ${need} буквы вершин, а не ${names.length}`);
  } else {
    names = nextFreeNames(model, need, 'free');
  }
  const r = figureOps(spec, names, freeOrigin(model));
  if (r.error) throw new Error(r.error);
  return { ops: r.ops };
}

// --- разбор -------------------------------------------------------------------------

/**
 * Разбирает команду.
 * @returns {{ op } | { ops } | { action: 'undo' } | { action: 'rename', from, to }
 *   | { action: 'style', names?, segments?, circles?, patch }
 *   | { action: 'hide', names, hide } | { action: 'label', name, angle }
 *   | { action: 'play', names, on } | { error }}
 * У составной команды бывает after — оформление новых шагов (пунктир сторон
 * параллелограмма): его применяют после добавления шагов.
 */
export function parseCommand(text, model) {
  const raw = String(text || '').trim();
  if (!raw) return { error: 'Пустая команда' };
  const used = new Set(Object.keys(model?.points || {}));
  const auto = (name, kind = 'point') => {
    const n = name || nextFreeName(used, kind);
    used.add(n);
    return n;
  };
  const pair = (tok, what) => {
    const n = splitNames(tok);
    if (!n || n.length !== 2) throw new Error(what);
    return n;
  };

  const ctx = {
    model, auto, pair, origin: () => freeOrigin(model), again: (t) => parseCommand(t, model),
  };

  try {
    const labeled = parseLabeledMore(raw, ctx) || parseLabeled(raw, model);
    if (labeled) return labeled;

    const src = normalizeCommand(raw);
    const low = src.toLowerCase();
    if (/^(отмена|отменить|undo|назад)$/.test(low)) return { action: 'undo' };

    let m = new RegExp(`^(?:переименовать|rename)\\s+(${NAME})\\s+(?:в\\s+)?(${NAME})$`).exec(src);
    if (m) return { action: 'rename', from: m[1], to: m[2] };

    const curveCommand = /^(дуга|сектор|сегмент)\s+(\S+)\s+(-?\d+(?:[.,]\d+)?)\s+(-?\d+(?:[.,]\d+)?)(?:\s+(по часовой))?$/i.exec(src);
    if (curveCommand) return { op: { id: newOpId(), type: 'arc', circle: parseCircleRef(curveCommand[2], model), start: toNum(curveCommand[3]), end: toNum(curveCommand[4]), clockwise: !!curveCommand[5], region: ({ дуга: 'arc', сектор: 'sector', сегмент: 'segment' })[curveCommand[1].toLowerCase()] } };

    const more = parseMore(src, ctx);
    if (more) return more;

    // --- оформление ---------------------------------------------------------
    m = /^(?:цвет|color)\s+(.+)\s+(\S+)$/i.exec(src);
    if (m) {
      const color = colorKeyFromWord(m[2]);
      if (color == null) throw new Error(COLOR_HINT);
      const kindWord = /^(точ|отрез|прям|сторон|лини|окружн)[а-яё]*\s+/i.exec(m[1]);
      const toks = tokens(m[1].replace(/^[а-яё]+\s+/i, (w) => (kindWord ? '' : w)));
      if (toks.some(isCircleTok)) {
        return { action: 'style', circles: toks.map((t) => parseCircleRef(t, model)), patch: { color } };
      }
      if (kindWord && /^(отрез|прям|сторон|лини)/i.test(kindWord[1])) {
        return {
          action: 'style',
          segments: toks.map((t) => pair(t, 'Отрезок — двумя точками: «цвет отрезка AB красный»')),
          patch: { color },
        };
      }
      const names = splitNames(toks.join(''));
      if (!names) throw new Error('Цвет: «цвет MNB красный», «цвет отрезка AB красный», «цвет окр(O) синий»');
      return { action: 'style', names, patch: { color } };
    }

    m = /^(пунктир[а-яё]*|dash|сплошн[а-яё]*|solid)\s+(.+)$/i.exec(src);
    if (m) {
      const dash = /^(пунктир|dash)/i.test(m[1]);
      const toks = tokens(m[2]);
      const circles = toks.filter(isCircleTok).map((t) => parseCircleRef(t, model));
      const segments = toks.filter((t) => !isCircleTok(t))
        .map((t) => pair(t, 'Пунктир — для отрезка или окружности: «пунктир CH», «пунктир окр(O)»'));
      return { action: 'style', segments, circles, patch: { dash } };
    }

    m = /^(скрыть|спрятать|hide|показать|show)(?:\s+(.+))?$/i.exec(src);
    if (m) return parseHide(/^(скрыть|спрятать|hide)/i.test(m[1]), (m[2] || '').trim(), model, pair);

    m = new RegExp(`^(?:метка|буква)\\s+(${NAME})\\s+(.+)$`, 'i').exec(src);
    if (m) {
      const angle = parseLabelDir(m[2]);
      if (angle === undefined) throw new Error('Место буквы: «метка A 135» (угол в градусах), «метка A вверх-влево», «метка A авто»');
      return { action: 'label', name: m[1], angle };
    }

    // --- фигуры ---------------------------------------------------------------
    const fig = parseFigure(src, model);
    if (fig) return fig;

    // --- точки ------------------------------------------------------------------
    m = new RegExp(`^(?:точка\\s+)?(?:(${NAME})\\s*=?\\s*)?\\((${NUM});(${NUM})\\)$`, 'i').exec(src)
      || new RegExp(`^точка\\s+(${NAME})\\s+(${NUM})\\s+(${NUM})$`, 'i').exec(src);
    if (m) {
      return { op: { id: newOpId(), type: 'point', name: auto(m[1], 'free'), x: toNum(m[2]), y: toNum(m[3]) } };
    }

    m = new RegExp(`^(?:(${NAME})\\s*=\\s*)?серединный\\s+перпендикуляр\\s+(?:к\\s+)?(\\S+)$`, 'i').exec(src);
    if (m) {
      const n = pair(m[2], 'Серединный перпендикуляр — к отрезку: «серединный перпендикуляр AB»');
      const name = auto(m[1], 'mid');
      return {
        ops: [
          { id: newOpId(), type: 'pointOnLine', name, ref: n, t: 0.5, ratio: [1, 1] },
          { id: newOpId(), type: 'perp', through: name, ref: n },
        ],
      };
    }

    m = new RegExp(`^(?:(${NAME})\\s*=\\s*)?(?:середина|mid(?:point)?)\\s+(?:отрезка\\s+)?(\\S+)$`, 'i').exec(src);
    if (m) {
      const n = pair(m[2], 'Середина — двух точек: «середина AB»');
      return { op: { id: newOpId(), type: 'pointOnLine', name: auto(m[1], 'mid'), ref: n, t: 0.5, ratio: [1, 1] } };
    }

    m = new RegExp(`^(?:(${NAME})\\s*=\\s*)?центр\\s+(\\S+)$`, 'i').exec(src);
    if (m) {
      return { op: { id: newOpId(), type: 'center', name: auto(m[1], 'center'), circle: parseCircleRef(m[2], model) } };
    }

    m = new RegExp(`^(?:(${NAME})\\s*=\\s*)?(?:основание|проекция|foot)\\s+(${NAME})\\s+(?:на\\s+)?(\\S+)$`, 'i').exec(src);
    if (m) {
      return { op: { id: newOpId(), type: 'foot', name: auto(m[1], 'foot'), from: m[2], ref: parseLineRef(m[3], undefined, model) } };
    }

    // --- преобразования -----------------------------------------------------------
    m = new RegExp(`^(?:((?:${NAME})+)\\s*=\\s*)?(симметрия|отражение|поворот|перенос|гомотетия)\\s+(?:точки\\s+)?((?:${NAME})+)\\s+(.+)$`, 'i').exec(src);
    if (m) return transformOps(splitNames(m[3]), parseTransform(m[2].toLowerCase(), m[4], model), m[1] ? splitNames(m[1]) : null, model);

    m = new RegExp(`^(?:(${NAME})\\s*=\\s*)?(ортоцентр|центроид|(?:точка\\s+)?(?:пересечени[а-яё]*\\s+)?(?:медиан|высот))\\s+(\\S+)$`, 'i').exec(src);
    if (m) {
      const n = splitNames(m[3]);
      if (!n || n.length !== 3) throw new Error('По трём вершинам: «ортоцентр ABC», «центроид ABC»');
      const ortho = /ортоцентр|высот/i.test(m[2]);
      return { op: trianglePointOp(ortho ? 'ortho' : 'centroid', auto(m[1], ortho ? 'foot' : 'cross'), n) };
    }

    m = new RegExp(`^(?:((?:${NAME})+)\\s*=\\s*)?средняя\\s+линия\\s+(?:(\\S+)\\s+(\\S+)|(\\S+))$`, 'i').exec(src);
    if (m) {
      const hint = 'Средняя линия — по двум сторонам: «средняя линия AB BC»; можно «средняя линия ABC» (∥ AC) или «средняя линия ABCD»';
      const all = m[4] ? splitNames(m[4]) : null;
      if (m[4] && ![3, 4].includes(all?.length)) throw new Error(hint);
      const s1 = all ? all.slice(0, 2) : pair(m[2], hint);
      const s2 = all ? all.slice(-2) : pair(m[3], hint);
      return { ops: midlineOps(s1, s2, model, (i) => auto(m[1] ? splitNames(m[1])[i] : null, 'mid')) };
    }

    // Высота / перпендикуляр из точки: основание, отрезок и прямой угол.
    m = new RegExp(`^(?:(${NAME})\\s*=\\s*)?(?:высота|перпендикуляр|altitude|perp)\\s+(?:из\\s+)?(${NAME})\\s+(?:на\\s+|к\\s+)?(\\S+)$`, 'i').exec(src);
    if (m) return { ops: altitudeOps(auto(m[1], 'foot'), m[2], parseLineRef(m[3], undefined, model), model) };

    m = new RegExp(`^(?:(${NAME})\\s*=\\s*)?(?:медиана|median)\\s+(?:из\\s+)?(${NAME})\\s+(?:на\\s+|к\\s+)?(\\S+)$`, 'i').exec(src);
    if (m) {
      const n = pair(m[3], 'Медиана — к стороне из двух точек: «медиана C AB»');
      const name = auto(m[1], 'mid');
      return {
        ops: [
          { id: newOpId(), type: 'pointOnLine', name, ref: n, t: 0.5, ratio: [1, 1] },
          { id: newOpId(), type: 'segment', ref: [m[2], name] },
        ],
      };
    }

    m = /^(?:внешняя\s+биссектриса(?:\s+угла)?|биссектриса\s+внешнего\s+угла)\s+(\S+)$/i.exec(src);
    if (m) {
      const n = splitNames(m[1]);
      if (!n || n.length !== 3) throw new Error('Угол — тремя точками, вершина посередине: «внешняя биссектриса ABC»');
      return { op: { id: newOpId(), type: 'bisector', pts: n, ext: true } };
    }

    m = /^(?:биссектриса\s+угла|луч\s+биссектрис[а-яё]*|бис[а-яё]*\s+угла)\s+(\S+)$/i.exec(src);
    if (m) {
      const n = splitNames(m[1]);
      if (!n || n.length !== 3) throw new Error('Угол — тремя точками, вершина посередине: «биссектриса угла ABC»');
      return { op: { id: newOpId(), type: 'bisector', pts: n } };
    }

    // Биссектриса треугольника: точка на противоположной стороне и отрезок.
    m = new RegExp(`^(?:(${NAME})\\s*=\\s*)?(?:биссектриса|bisector)\\s+(\\S+)$`, 'i').exec(src);
    if (m) {
      const n = splitNames(m[2]);
      if (!n || n.length !== 3) throw new Error('Биссектриса — по углу из трёх точек: «биссектриса ABC» (вершина посередине)');
      return { ops: bisectorOps(auto(m[1], 'bis'), n) };
    }

    m = new RegExp(`^(?:(${NAME})\\s*=\\s*)?(?:касание|точка\\s+касания)\\s+(?:из\\s+)?(${NAME})\\s+(?:к\\s+)?(\\S+?)(?:\\s+([12]))?$`, 'i').exec(src);
    if (m) {
      const circle = parseCircleRef(m[3], model);
      const ks = m[4] ? [Number(m[4]) - 1] : [0, 1];
      return wrapOps(ks.map((k, i) => ({
        id: newOpId(), type: 'tangent', name: auto(i === 0 ? m[1] : null, 'tangent'), from: m[2], circle, k,
      })));
    }

    // Общие касательные двух окружностей.
    m = new RegExp(`^(?:(${NAME})\\s*=\\s*)?(?:точка\\s+)?обще[а-яё]*\\s+касани[а-яё]*\\s+(\\S+)\\s+(\\S+)\\s+([1-4])\\s+([12])$`, 'i').exec(src);
    if (m) {
      return {
        op: {
          id: newOpId(), type: 'commonTangent', name: auto(m[1], 'tangent'),
          c1: parseCircleRef(m[2], model), c2: parseCircleRef(m[3], model), k: Number(m[4]) - 1, on: Number(m[5]),
        },
      };
    }
    m = /^общ[а-яё]*\s+(?:(внешн|внутр)[а-яё]*\s+)?касательн[а-яё]*\s+(\S+)\s+(\S+)$/i.exec(src);
    if (m) {
      const side = !m[1] ? null : /^внешн/i.test(m[1]) ? 'outer' : 'inner';
      return { ops: commonTangentOps(parseCircleRef(m[2], model), parseCircleRef(m[3], model), model, () => auto(null, 'tangent'), side) };
    }

    // Касательная в точке самой окружности — прямая.
    m = new RegExp(`^касательн[а-яё]*\\s+(в\\s+(?:точке\\s+)?)?(${NAME})\\s+(?:к\\s+)?(\\S+)$`, 'i').exec(src);
    if (m) {
      const circle = parseCircleRef(m[3], model);
      if (m[1] || onCircle(model, m[2], circle)) return { op: { id: newOpId(), type: 'tangentLine', through: m[2], circle } };
    }

    m = new RegExp(`^касательн[а-яё]*\\s+(?:из\\s+)?(${NAME})\\s+(?:к\\s+)?(\\S+?)(?:\\s+([12]))?$`, 'i').exec(src);
    if (m) {
      const circle = parseCircleRef(m[2], model);
      const ks = m[3] ? [Number(m[3]) - 1] : [0, 1];
      const ops = [];
      for (const k of ks) {
        const name = auto(null, 'tangent');
        ops.push({ id: newOpId(), type: 'tangent', name, from: m[1], circle, k });
        ops.push({ id: newOpId(), type: 'segment', ref: [m[1], name] });
      }
      return { ops };
    }

    // --- линии ------------------------------------------------------------------
    m = /^(?:вектор|vector|vec)\s+(\S+)$/i.exec(src);
    if (m) return { op: { id: newOpId(), type: 'vector', ref: pair(m[1], 'Вектор — начало и конец: «вектор AB»') } };

    m = new RegExp(`^(?:оси|координатные\\s+оси|axes)(?:\\s+(${NUM}))?(\\s+без\\s+чисел)?$`, 'i').exec(src);
    if (m) {
      const op = { id: newOpId(), type: 'axes' };
      if (m[1]) {
        const step = toNum(m[1]);
        if (!(step > 0)) throw new Error('Шаг делений — положительное число: «оси 1»');
        op.step = step;
      }
      if (m[2]) op.numbers = false;
      return { op };
    }

    m = /^(?:отрезок|seg(?:ment)?)\s+(\S+)$/i.exec(src);
    if (m) return { op: { id: newOpId(), type: 'segment', ref: pair(m[1], 'Отрезок задаётся двумя точками: «отрезок MN»') } };

    m = new RegExp(`^(?:(?:прямая|line)\\s+)?(?:через\\s+)?(${NAME})\\s*(\\|\\||⊥|параллельно|перпендикулярно|par)\\s*(\\S+)$`, 'i').exec(src);
    if (m) {
      const type = /^(⊥|перп)/i.test(m[2]) ? 'perp' : 'parallel';
      return { op: { id: newOpId(), type, through: m[1], ref: parseLineRef(m[3], undefined, model) } };
    }

    m = /^(прямая|line|луч|ray)\s+(\S+)$/i.exec(src);
    if (m) {
      const type = /^(луч|ray)/i.test(m[1]) ? 'ray' : 'line';
      return { op: { id: newOpId(), type, ref: pair(m[2], type === 'ray' ? 'Луч — из первой точки через вторую: «луч AB»' : 'Прямая задаётся двумя точками: «прямая MN»') } };
    }

    m = /^(?:многоугольник|контур|polygon)\s+(\S+)$/i.exec(src);
    if (m) {
      const n = splitNames(m[1]);
      if (!n || n.length < 3) throw new Error('Многоугольник — не меньше трёх точек: «многоугольник ABCD»');
      return { op: { id: newOpId(), type: 'polygon', pts: n } };
    }

    // --- окружности -----------------------------------------------------------
    m = new RegExp(`^(?:окружность|окр|circle)\\s+(${NAME})\\s+(?:(${NAME})|(${NUM}))$`, 'i').exec(src);
    if (m) {
      const circle = m[2] ? { k: 'cp', o: m[1], a: m[2] } : { k: 'cr', o: m[1], r: toNum(m[3]) };
      return { op: { id: newOpId(), type: 'circle', circle } };
    }

    m = new RegExp(`^(?:(${NAME})\\s*=\\s*)?(описанная|вписанная|вневписанная|circumcircle|incircle|excircle)(?:\\s+окружность)?\\s+(\\S+)$`, 'i').exec(src);
    if (m) {
      const n = splitNames(m[3]);
      if (!n || n.length !== 3) throw new Error('Окружность треугольника — по трём вершинам: «описанная ABC»');
      const circle = { k: /^(описанная|circum)/i.test(m[2]) ? 'circum' : /^(вневпис|ex)/i.test(m[2]) ? 'ex' : 'in', pts: n };
      const ops = [{ id: newOpId(), type: 'circle', circle }];
      if (m[1]) ops.push({ id: newOpId(), type: 'center', name: auto(m[1], 'center'), circle });
      return wrapOps(ops);
    }

    if (isCircleTok(src) && !/\s/.test(src)) {
      return { op: { id: newOpId(), type: 'circle', circle: parseCircleRef(src, model) } };
    }

    // --- пометки ----------------------------------------------------------------
    m = /^(?:параллельны|параллельные|стрелки)\s+(.+?)(?:\s+([123]))?$/i.exec(src);
    if (m) {
      const segs = m[1].split(/\|\||[\s,]+/).filter(Boolean)
        .map((t) => pair(t, 'Стрелки параллельных: «параллельны AB CD» (в конце можно число стрелок: 1–3)'));
      return { op: { id: newOpId(), type: 'parmark', segs, n: m[2] ? Number(m[2]) : 1 } };
    }

    m = /^(?:равны|равные|штрих[а-яё]*|tick)\s+(.+?)(?:\s+([123]))?$/i.exec(src);
    if (m) {
      const segs = m[1].split(/[\s,=]+/).filter(Boolean)
        .map((t) => pair(t, 'Равные отрезки: «равны AB CD» (в конце можно число штрихов: 1–3)'));
      let n = m[2] ? Number(m[2]) : 0;
      if (!n) {
        const maxN = Math.max(0, ...(model?.ticks || []).map((t) => t.n));
        n = (maxN % 3) + 1;
      }
      return { op: { id: newOpId(), type: 'tick', segs, n } };
    }

    // --- пересечения ----------------------------------------------------------
    m = new RegExp(`^(?:(${NAME})\\s*=\\s*)?${OPERAND}\\s*${OP_RE}\\s*${OPERAND}(?:\\s+([12]))?$`).exec(src);
    if (m) {
      const [, name, left, right, idx] = m;
      const lc = isCircleTok(left);
      const rc = isCircleTok(right);
      if (!lc && !rc) {
        return {
          op: { id: newOpId(), type: 'intersect', name: auto(name, 'cross'), l1: parseLineRef(left, undefined, model), l2: parseLineRef(right, undefined, model) },
        };
      }
      const A = lc ? { circle: parseCircleRef(left, model) } : { line: parseLineRef(left, undefined, model) };
      const B = rc ? { circle: parseCircleRef(right, model) } : { line: parseLineRef(right, undefined, model) };
      return wrapOps(circleCrossOps(A, B, model, (i) => auto(i === 0 ? name : null, 'cross'), idx ? Number(idx) - 1 : null));
    }

    // --- точка на прямой / окружности -------------------------------------------
    m = new RegExp(`^(?:точка\\s+)?(?:(${NAME})\\s+)?(?:на|∈|on|in)\\s+(\\S+)\\s*(.*)$`, 'i').exec(src);
    if (m) {
      if (isCircleTok(m[2])) {
        const a = m[3].trim();
        if (a && !new RegExp(`^${NUM}°?$`).test(a)) throw new Error('Точка на окружности — по углу в градусах: «K на окр(O) 30»');
        return {
          op: {
            id: newOpId(), type: 'pointOnCircle', name: auto(m[1]),
            circle: parseCircleRef(m[2], model), angle: a ? toNum(a.replace('°', '')) : 45,
          },
        };
      }
      const ref = parseLineRef(m[2], 'Точка на отрезке из двух точек: «M на AB 1:2»', model);
      const pos = parsePosition(m[3]);
      if (!pos) throw new Error('Положение: «1:2», «1/3», «0,25» или «середина»');
      const op = { id: newOpId(), type: 'pointOnLine', name: auto(m[1]), ref, t: pos.t };
      if (pos.ratio && Array.isArray(ref)) op.ratio = pos.ratio;
      return { op };
    }

    const names = splitNames(src);
    if (names && names.length === 2) return { op: { id: newOpId(), type: 'segment', ref: names } };
    if (names && names.length >= 3) {
      throw new Error(`Что сделать с ${names.map(prettyName).join('')}? Например: «многоугольник ${src}», «угол ${names.slice(0, 3).join('')}» или «заливка ${src}»`);
    }
    throw new Error('Не понял команду. Примеры: «треугольник ABC 5 6 7», «M на AB 1:2», «H = высота C AB», «X = AC ∩ BD»');
  } catch (e) {
    return { error: e.message };
  }
}

const wrapOps = (ops) => (ops.length === 1 ? { op: ops[0] } : { ops });

/**
 * Пересечение с окружностью (прямая × окружность или две окружности) →
 * операции. Номер точки не указан (idx == null) — берутся те точки, которых
 * на чертеже ещё нет: вторая точка прямой, уже проходящей через точку
 * окружности, или обе сразу.
 * @param a, b   — { line: ref } | { circle: ref } (хотя бы одна — окружность)
 * @param nameOf — (i) → имя i-й создаваемой точки
 */
export function circleCrossOps(a, b, model, nameOf, idx = null) {
  const both = a.circle && b.circle;
  const line = a.line || b.line;
  const circle = a.circle || b.circle;
  const make = (k, i) => (both
    ? { id: newOpId(), type: 'circleCircle', name: nameOf(i), c1: a.circle, c2: b.circle, k }
    : { id: newOpId(), type: 'lineCircle', name: nameOf(i), ref: line, circle, k });
  if (idx != null) return [make(idx ? 1 : 0, 0)];
  let hits = null;
  if (both) {
    const C1 = model?.circleOf?.(a.circle);
    const C2 = model?.circleOf?.(b.circle);
    const r = C1 && C2 ? circleCircle(C1, C2, model.tol) : null;
    if (r?.kind === 'points') hits = r.points;
  } else {
    const L = model?.lineOf?.(line);
    const C = model?.circleOf?.(circle);
    if (L && C) hits = lineCircle(L, C, model.tol).map((h) => h.point);
  }
  if (!hits || !hits.length) return [make(0, 0)]; // ошибку объяснит построение
  const taken = Object.values(model?.points || {}).filter((pt) => !pt.alias);
  const fresh = hits.map((p, k) => ({ p, k }))
    .filter((h) => !taken.some((pt) => dist(pt.pos, h.p) <= (model?.tol || 1e-6) * 10));
  if (!fresh.length) throw new Error('Точки пересечения уже отмечены на чертеже');
  return fresh.map((h, i) => make(h.k, i));
}


/** Высота из точки: основание H, отрезок и пометка прямого угла. */
export function altitudeOps(name, from, ref, model) {
  const ops = [
    { id: newOpId(), type: 'foot', name, from, ref },
    { id: newOpId(), type: 'segment', ref: [from, name] },
  ];
  // Прямой угол отмечается к той точке прямой, что дальше от основания.
  if (Array.isArray(ref)) {
    const L = model?.lineOf?.(ref);
    const P = model?.points?.[from]?.pos;
    let side = ref[0];
    if (L && P) {
      const t = ((P.x - L.p.x) * L.u.x + (P.y - L.p.y) * L.u.y) / (L.u.x * L.u.x + L.u.y * L.u.y);
      side = Math.abs(t) >= Math.abs(t - 1) ? ref[0] : ref[1];
    }
    ops.push({ id: newOpId(), type: 'angle', pts: [from, name, side], right: true });
  }
  return ops;
}

/** Биссектриса треугольника из вершины V угла AVB: точка на AB и отрезок. */
export function bisectorOps(name, [a, v, b]) {
  return [
    { id: newOpId(), type: 'intersect', name, l1: { k: 'bis', pts: [a, v, b] }, l2: [a, b] },
    { id: newOpId(), type: 'segment', ref: [v, name] },
  ];
}

// --- преобразования и построения из нескольких шагов ------------------------------

const TRANSFORM_HINT = 'Преобразования: «симметрия C AB» (относительно прямой) или «симметрия C O» (точки), «поворот C O 60», '
  + '«перенос C AB» (на вектор), «гомотетия C O 2»; вместо точки можно фигуру: «поворот ABC O 60»';

/** Хвост команды преобразования → { k, … } (refs.js, TRANSFORM_KINDS). */
function parseTransform(word, rest, model) {
  const toks = rest.replace(/\s+по\s+часовой(\s+стрелке)?$/i, ' cw')
    .replace(/(^|\s)(?:и|относительно|вокруг|на|с|вектор[а-яё]*|прямой|точки|центр[а-яё]*|коэффициент[а-яё]*|угол)(?=\s)/gi, '$1')
    .trim().split(/\s+/);
  const single = splitNames(toks[0])?.length === 1 ? toks[0] : null;
  if (/^(симметрия|отражение)$/.test(word)) {
    if (toks.length !== 1) throw new Error(TRANSFORM_HINT);
    return single ? { k: 'center', o: single } : { k: 'axis', ref: parseLineRef(toks[0], undefined, model) };
  }
  if (word === 'перенос') {
    const n = splitNames(toks[0]);
    if (toks.length !== 1 || n?.length !== 2) throw new Error(TRANSFORM_HINT);
    return { k: 'shift', ref: n };
  }
  if (!single || toks.length < 2) throw new Error(TRANSFORM_HINT);
  if (word === 'поворот') {
    const q = new RegExp(`^(${NUM})°?$`).exec(toks[1]);
    if (!q || toks.length > 3 || (toks[2] && toks[2] !== 'cw')) throw new Error(TRANSFORM_HINT);
    return { k: 'rotate', o: single, angle: toNum(q[1]) * (toks[2] ? -1 : 1) };
  }
  const q = new RegExp(`^(${NUM})(?:/(\\d+))?$`).exec(toks[1]);
  const ratio = q ? toNum(q[1]) / Number(q[2] || 1) : NaN;
  if (toks.length !== 2 || !Number.isFinite(ratio) || !ratio) throw new Error(TRANSFORM_HINT);
  return { k: 'scale', o: single, ratio };
}

/** Образ точки или фигуры: точки-образы и — для двух и более — отрезок или контур. */
export function transformOps(of, tr, names, model) {
  if (names && names.length !== of.length) throw new Error(`Имён образов должно быть ${of.length}, а не ${names.length}`);
  if (new Set(of).size !== of.length) throw new Error('Точки фигуры не должны повторяться');
  const used = new Set(Object.keys(model?.points || {}));
  const images = of.map((n, i) => {
    const name = names?.[i] || imageName(used, n);
    used.add(name);
    return name;
  });
  const ops = of.map((n, i) => ({ id: newOpId(), type: 'image', name: images[i], of: n, tr: { ...tr } }));
  if (of.length === 2) ops.push({ id: newOpId(), type: 'segment', ref: images });
  if (of.length > 2) ops.push({ id: newOpId(), type: 'polygon', pts: images });
  return wrapOps(ops);
}

/** Ортоцентр — пересечение двух высот, центроид — пересечение медиан. */
export function trianglePointOp(what, name, [a, b, c]) {
  return what === 'ortho'
    ? { id: newOpId(), type: 'intersect', name, l1: { k: 'perp', p: a, ref: [b, c] }, l2: { k: 'perp', p: b, ref: [a, c] } }
    : { id: newOpId(), type: 'centroid', name, pts: [a, b, c] };
}

/** Средняя линия: середины двух сторон (уже стоящие берутся как есть) и отрезок. */
export function midlineOps(s1, s2, model, nameOf) {
  if (segKey(...s1) === segKey(...s2)) throw new Error('Средняя линия — между серединами двух разных сторон');
  const ops = [];
  const ends = [s1, s2].map((seg, i) => {
    const [A, B] = seg.map((n) => model?.points?.[n]?.pos);
    const there = A && B && Object.values(model.points).find((p) => !p.alias && dist(p.pos, { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 }) <= model.tol * 10);
    if (there) return there.name;
    const name = nameOf(i);
    ops.push({ id: newOpId(), type: 'pointOnLine', name, ref: seg, t: 0.5, ratio: [1, 1] });
    return name;
  });
  return [...ops, { id: newOpId(), type: 'segment', ref: ends }];
}

/** Лежит ли точка на окружности (тогда касательная в ней — прямая). */
export function onCircle(model, name, circle) {
  const A = model?.points?.[name]?.pos;
  const C = model?.circleOf?.(circle);
  return !!A && !!C && Math.abs(dist(A, C.c) - C.r) <= Math.max(model.tol * 10, 1e-3 * C.r);
}

/**
 * Общие касательные: у каждой — две точки касания и отрезок между ними.
 * @param side — 'outer' | 'inner' | null (все, какие есть)
 */
export function commonTangentOps(c1, c2, model, nameOf, side = null) {
  const C1 = model?.circleOf?.(c1);
  const C2 = model?.circleOf?.(c2);
  if (!C1 || !C2) throw new Error('Нет такой окружности');
  const ks = (side === 'outer' ? [0, 1] : side === 'inner' ? [2, 3] : [0, 1, 2, 3])
    .filter((k) => commonTangent(C1, C2, k, model.tol));
  if (!ks.length) {
    throw new Error(side === 'inner'
      ? 'Внутренних общих касательных нет: окружности пересекаются или касаются (в точке касания — «касательная в A окр(…)»)'
      : 'Общих касательных нет: одна окружность внутри другой');
  }
  return ks.flatMap((k) => {
    const pts = [1, 2].map((on) => ({ id: newOpId(), type: 'commonTangent', name: nameOf(), c1, c2, k, on }));
    return [...pts, { id: newOpId(), type: 'segment', ref: pts.map((p) => p.name) }];
  });
}

const HIDE_HINT = 'Что скрыть: «скрыть O» (точку), «скрыть отрезок AM», «скрыть прямую AB», '
  + '«скрыть окр(O)», «скрыть угол ABC», «скрыть шаг 5»; вернуть — «показать …», «показать всё»';

/**
 * «скрыть …» / «показать …» → { action: 'hide', hide, … } (см. scene.hideObjects).
 * Без слова-вида — точки («скрыть O») или окружности («скрыть окр(O)»).
 */
function parseHide(hide, rest, model, pair) {
  const out = { action: 'hide', hide };
  if (!rest) throw new Error(HIDE_HINT);
  if (/^(вс[её]|all)$/i.test(rest)) {
    if (hide) throw new Error(HIDE_HINT);
    return { ...out, all: true };
  }
  let m = /^шаг[а-яё]*(?:\s+(\d+))?$/i.exec(rest);
  if (m) return { ...out, step: m[1] ? Number(m[1]) : 'last' };
  m = /^([а-яё]+)\s+(.+)$/i.exec(rest);
  const word = m ? m[1].toLowerCase() : '';
  const toks = tokens(m ? m[2] : rest);
  const triples = (what) => toks.map((t) => {
    const n = splitNames(t);
    if (!n || n.length < 3) throw new Error(what);
    return n;
  });
  if (/^(отрез|сторон)/.test(word)) {
    return { ...out, segments: toks.map((t) => pair(t, 'Отрезок — двумя точками: «скрыть отрезок AM»')) };
  }
  if (/^(прям|луч|лини)/.test(word)) return { ...out, lines: toks.map((t) => parseLineRef(t, undefined, model)) };
  if (/^окружн/.test(word) || (!word && toks.some(isCircleTok))) {
    return { ...out, circles: toks.map((t) => parseCircleRef(isCircleTok(t) ? t : `окр(${t})`, model)) };
  }
  if (/^угл|^угол/.test(word)) {
    const angles = triples('Угол — тремя точками, вершина посередине: «скрыть угол ABC»');
    if (angles.some((a) => a.length !== 3)) throw new Error('Угол — тремя точками: «скрыть угол ABC»');
    return { ...out, angles };
  }
  if (/^заливк/.test(word)) return { ...out, fills: triples('Заливка — вершинами: «скрыть заливку ABC»') };
  if (/^(многоуг|треуг|четыр)/.test(word)) {
    return { ...out, polygons: triples('Многоугольник — вершинами: «скрыть треугольник ABC»') };
  }
  if (word && !/^точ/.test(word)) throw new Error(HIDE_HINT);
  const names = splitNames(toks.join(''));
  if (!names) throw new Error(HIDE_HINT);
  return { ...out, names };
}

const fmtFull = (x) => String(Math.round(Number(x) * 1e6) / 1e6).replace('.', ',');

/** Преобразование текстом команды: «поворот C O 60». */
function trText(tr, of = '') {
  switch (tr?.k) {
    case 'axis': return lineRefText(tr.ref) && `симметрия ${of} ${lineRefText(tr.ref)}`;
    case 'center': return `симметрия ${of} ${tr.o}`;
    case 'rotate': return `поворот ${of} ${tr.o} ${fmt(tr.angle)}`;
    case 'shift': return `перенос ${of} ${tr.ref.join('')}`;
    case 'scale': return `гомотетия ${of} ${tr.o} ${fmtFull(tr.ratio)}`;
    default: return '';
  }
}

function trPretty(tr) {
  const P = prettyName;
  switch (tr?.k) {
    case 'axis': return `симметрия относительно ${lineRefPretty(tr.ref)}`;
    case 'center': return `симметрия относительно ${P(tr.o)}`;
    case 'rotate': return `поворот вокруг ${P(tr.o)} на ${fmt(tr.angle)}°`;
    case 'shift': return `перенос на вектор ${tr.ref.map(P).join('')}`;
    case 'scale': return `гомотетия с центром ${P(tr.o)}, k = ${fmt(tr.ratio)}`;
    default: return '?';
  }
}

/** Человеческое описание шага журнала. */
export function describeOp(op) {
  const P = prettyName;
  const names = (arr) => (arr || []).map(P).join('');
  const more = describeMore(op);
  if (more != null) return more;
  switch (op?.type) {
    case 'point': return `Точка ${P(op.name)} (${fmt(op.x)}; ${fmt(op.y)})`;
    case 'pointOnLine': {
      const base = `${P(op.name)} ∈ ${lineRefPretty(op.ref)}`;
      if (op.ratio && Array.isArray(op.ref)) {
        if (op.ratio[0] === op.ratio[1]) return `${P(op.name)} — середина ${names(op.ref)}`;
        const [a, b] = op.ref;
        return `${base}, ${P(a)}${P(op.name)} : ${P(op.name)}${P(b)} = ${fmt(op.ratio[0])} : ${fmt(op.ratio[1])}`;
      }
      if (Array.isArray(op.ref) && Math.abs(op.t - 0.5) < 1e-9) return `${P(op.name)} — середина ${names(op.ref)}`;
      if (Array.isArray(op.ref) && (op.t < 0 || op.t > 1)) return `${base} (на продолжении)`;
      return base;
    }
    case 'pointOnCircle': return `${P(op.name)} на: ${circleRefPretty(op.circle)}`;
    case 'intersect': return `${P(op.name)} = ${lineRefPretty(op.l1)} ∩ ${lineRefPretty(op.l2)}`;
    case 'lineCircle': return `${P(op.name)} = ${lineRefPretty(op.ref)} ∩ ${circleRefPretty(op.circle)}`;
    case 'circleCircle': return `${P(op.name)} — точка пересечения окружностей`;
    case 'foot': return `${P(op.name)} — основание перпендикуляра из ${P(op.from)} на ${lineRefPretty(op.ref)}`;
    case 'center': return `${P(op.name)} — центр: ${circleRefPretty(op.circle)}`;
    case 'tangent': return `${P(op.name)} — точка касания из ${P(op.from)}`;
    case 'commonTangent': return `${P(op.name)} — касание общей ${op.k >= 2 ? 'внутренней' : 'внешней'} касательной`;
    case 'centroid': return `${P(op.name)} — точка пересечения медиан △${names(op.pts)}`;
    case 'image': return `${P(op.name)} — образ ${P(op.of)}: ${trPretty(op.tr)}`;
    case 'tangentLine': return `Касательная в точке ${P(op.through)}`;
    case 'metric': return `${op.what === 'perimeter' ? 'Периметр' : 'Площадь'} ${names(op.pts)}`;
    case 'parmark': return `Параллельны: ${(op.segs || []).map(names).join(' ∥ ')}`;
    case 'segment': return `Отрезок ${names(op.ref)}`;
    case 'vector': return `Вектор ${names(op.ref)}`;
    case 'axes': return `Координатные оси${op.step ? `, деления через ${fmt(op.step)}${op.numbers === false ? ' без чисел' : ''}` : ''}`;
    case 'line': return `Прямая ${names(op.ref)}`;
    case 'ray': return `Луч ${names(op.ref)}`;
    case 'parallel': return `Прямая через ${P(op.through)} ∥ ${lineRefPretty(op.ref)}`;
    case 'perp': return `Прямая через ${P(op.through)} ⊥ ${lineRefPretty(op.ref)}`;
    case 'bisector': return `Биссектриса ${op.ext ? 'внешнего угла' : ''}∠${names(op.pts)}`.replace('угла∠', 'угла к ∠');
    case 'polygon': return `${op.pts?.length === 3 ? 'Треугольник' : op.pts?.length === 4 ? 'Четырёхугольник' : 'Многоугольник'} ${names(op.pts)}`;
    case 'circle': {
      const s = circleRefPretty(op.circle);
      return s.charAt(0).toUpperCase() + s.slice(1);
    }
    case 'arc': return `${({ arc: 'Дуга', sector: 'Сектор', segment: 'Круговой сегмент' })[op.region || 'arc']} ${circleRefPretty(op.circle)}: ${fmt(op.start)}° → ${fmt(op.end)}°`;
    case 'angle': {
      const extra = [op.arcs > 1 ? `${op.arcs} дуги` : '', op.auto ? 'величина' : op.label || ''].filter(Boolean).join(', ');
      return `${op.right ? 'Прямой угол' : op.ext ? 'Внешний угол' : 'Угол'} ${names(op.pts)}${extra ? ` (${extra})` : ''}`;
    }
    case 'tick': return `Равные отрезки: ${(op.segs || []).map(names).join(' = ')}`;
    case 'measure': return op.auto ? `Длина ${names(op.ref)}` : `${names(op.ref)} = ${op.text}`;
    case 'text': return `Надпись «${op.text}»`;
    default: return String(op?.type || '?');
  }
}

/** Операция обратно в строку команды (правка шага и блок ```planim). */
export function opToCommand(op) {
  const n = (arr) => (Array.isArray(arr) ? arr.join('') : '');
  const L = lineRefText;
  const C = circleRefText;
  const more = moreToCommand(op);
  if (more != null) return more;
  switch (op?.type) {
    case 'point': return `${op.name} = (${fmt(op.x)}; ${fmt(op.y)})`;
    case 'pointOnLine': {
      if (!L(op.ref)) return '';
      const pos = op.ratio && Array.isArray(op.ref) ? `${op.ratio[0]}:${op.ratio[1]}` : fmt(op.t);
      return `${op.name} на ${L(op.ref)} ${pos}`;
    }
    case 'pointOnCircle': return C(op.circle) ? `${op.name} на ${C(op.circle)} ${fmt(op.angle)}` : '';
    case 'intersect': return L(op.l1) && L(op.l2) ? `${op.name} = ${L(op.l1)} ∩ ${L(op.l2)}` : '';
    case 'lineCircle': return L(op.ref) && C(op.circle) ? `${op.name} = ${L(op.ref)} ∩ ${C(op.circle)} ${op.k ? 2 : 1}` : '';
    case 'circleCircle': return C(op.c1) && C(op.c2) ? `${op.name} = ${C(op.c1)} ∩ ${C(op.c2)} ${op.k ? 2 : 1}` : '';
    case 'foot': return L(op.ref) ? `${op.name} = основание ${op.from} ${L(op.ref)}` : '';
    case 'center': return C(op.circle) ? `${op.name} = центр ${C(op.circle)}` : '';
    case 'tangent': return C(op.circle) ? `${op.name} = касание ${op.from} ${C(op.circle)} ${op.k ? 2 : 1}` : '';
    case 'commonTangent': return C(op.c1) && C(op.c2) ? `${op.name} = общее касание ${C(op.c1)} ${C(op.c2)} ${(op.k || 0) + 1} ${op.on}` : '';
    case 'centroid': return `${op.name} = центроид ${n(op.pts)}`;
    case 'image': return trText(op.tr) ? `${op.name} = ${trText(op.tr, op.of)}` : '';
    case 'tangentLine': return C(op.circle) ? `касательная в ${op.through} ${C(op.circle)}` : '';
    case 'metric': return `${op.what === 'perimeter' ? 'периметр' : 'площадь'} ${n(op.pts)}${op.auto === 'dec' ? ' ≈' : ''}${atText(op.at)}`;
    case 'parmark': return `параллельны ${(op.segs || []).map(n).join(' ')} ${op.n || 1}`;
    case 'segment': return `отрезок ${n(op.ref)}`;
    case 'vector': return `вектор ${n(op.ref)}`;
    case 'axes': return `оси${op.step ? ` ${fmt(op.step)}${op.numbers === false ? ' без чисел' : ''}` : ''}`;
    case 'line': return `прямая ${n(op.ref)}`;
    case 'ray': return `луч ${n(op.ref)}`;
    case 'parallel': return L(op.ref) ? `прямая ${op.through} || ${L(op.ref)}` : '';
    case 'perp': return L(op.ref) ? `прямая ${op.through} ⊥ ${L(op.ref)}` : '';
    case 'bisector': return `${op.ext ? 'внешняя биссектриса' : 'биссектриса угла'} ${n(op.pts)}`;
    case 'polygon': return `многоугольник ${n(op.pts)}`;
    case 'circle': return C(op.circle) || '';
    case 'arc': return `${({ arc: 'дуга', sector: 'сектор', segment: 'сегмент' })[op.region || 'arc']} ${C(op.circle)} ${fmt(op.start)} ${fmt(op.end)}${op.clockwise ? ' по часовой' : ''}`;
    case 'angle': {
      const label = op.auto ? '=' : op.label ? String(op.label) : '';
      const arcs = op.arcs > 1 || /^[123]$/.test(label.split(/\s+/)[0] || '') ? ` ${op.arcs || 1}` : '';
      return `${op.right ? 'прямой угол' : op.ext ? 'внешний угол' : 'угол'} ${n(op.pts)}${arcs}${label ? ` ${label}${atText(op.at)}` : ''}`;
    }
    case 'tick': return `равны ${(op.segs || []).map(n).join(' ')} ${op.n || 1}`;
    case 'measure': return `длина ${n(op.ref)}${op.auto ? (op.auto === 'dec' ? ' ≈' : '') : ` ${op.text}`}${atText(op.at)}`;
    case 'text': return `текст (${fmt(op.x)}; ${fmt(op.y)}) ${op.text}`;
    default: return '';
  }
}

// --- правка шага командой -------------------------------------------------------

/**
 * Заменить шаг журнала новой командой — на том же месте. Команда разбирается
 * на чертеже ДО этого шага; составная («H = высота B AC») встаёт несколькими
 * шагами подряд. Первый новый шаг получает id старого, подпись к шагу,
 * цвет, пунктир и сдвинутую подпись пометки — они не теряются.
 *
 * Имя точки, которое учитель в новой команде не написал, остаётся прежним
 * (автоимя на чертеже «до шага» могло бы дать другую букву). Написал другое —
 * точка переименовывается во всём дальнейшем журнале и оформлении, так что
 * построения на ней не рвутся.
 *
 * @returns {{ scene, broken: number[] } | { error }} broken — номера (с 1)
 *   дальнейших шагов, которые после правки перестали строиться
 */
export function editStepCommand(scene, opId, text) {
  const ops = scene?.ops || [];
  const idx = ops.findIndex((o) => o.id === opId);
  if (idx < 0) return { error: 'Нет такого шага' };
  const r = parseCommand(text, evaluateScene(scene, { upTo: idx }));
  if (r.error) return { error: r.error };
  const fresh = r.ops || (r.op ? [r.op] : []);
  if (!fresh.length) {
    return { error: 'Шаг — это построение; цвет, пунктир, имя и отмена делаются отдельно' };
  }
  const old = ops[idx];
  const repl = fresh.map((o, i) => (i === 0 ? { ...o, id: old.id } : o));
  const first = repl[0];
  if (old.note) first.note = old.note;
  if (first.type === old.type) {
    for (const f of ['color', 'dash', 'weight', 'at', 'hidden', 'labelHidden']) if (old[f] != null && first[f] == null) first[f] = old[f];
  }

  // Шаг, который ставит точку: прежнее имя остаётся, если другое не написано.
  let renameTo = null;
  const main = old.name ? repl.find((o) => o.name) : null;
  if (main && main.name !== old.name) {
    const typed = normalizeCommand(text);
    const written = new RegExp(`(^|[^A-Z0-9])${main.name}(?![0-9'])`).test(typed);
    if (written) renameTo = main.name;
    main.name = old.name;
  }

  let next = { ...scene, ops: [...ops.slice(0, idx), ...repl, ...ops.slice(idx + 1)] };
  if (renameTo) {
    const rn = renamePoint(next, old.name, renameTo);
    if (rn.error) return { error: rn.error };
    next = rn.scene;
  }

  // Явная правка координат командой может превратить шаблон в произвольную
  // фигуру. Снимаем связь размеров, если она больше не описывает геометрию.
  next = { ...next, ops: next.ops.map((op) => {
    if (!op.figure || figureMatches(next, op, op.figure)) return op;
    const changed = { ...op }; delete changed.figure; return changed;
  }) };

  const now = evaluateScene(next).steps;
  const own = now.slice(idx, idx + repl.length).find((st) => !st.ok);
  if (own) return { error: own.error };
  const wasOk = new Map(evaluateScene(scene).steps.map((st) => [st.op.id, st.ok]));
  const broken = now
    .filter((st, i) => i >= idx + repl.length && !st.ok && wasOk.get(st.op.id))
    .map((st) => st.index + 1);
  return { scene: next, broken };
}
