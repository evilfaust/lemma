// Команды, добавленные в v3.9.648: построения по размерам, дуги по точкам,
// вписанные и описанные фигуры, пометки (стрелки, радиус, отношение,
// штриховка), координаты, уравнения, векторы, след точки и ползунок ученику.
//
//   прямая A под углом 30 к AC · K на AC AK=2 · D: AD=3 BD=4 · отрезок AB 5
//   окружность на диаметре AC · окружность O касается AC · окружность в угол ABC радиус 1
//   дуга AB окр(O) · большая дуга AB окр(O) · дуга ACB · W = середина дуги AB окр(O)
//   вписанный четырёхугольник ABCD 3 · описанный четырёхугольник ABCD 2 · диагонали ABCD
//   стрелка AB 5 · расстояние D AC h · радиус окр(O) 30 R · мера дуги AB окр(O)
//   равные углы ABC BCA · отношение AD DC · имя прямой AB a
//   заливка ABC без окр(O) красный штриховка · толстая AB
//   координаты A, B · координаты вектора AB · уравнение AB · прямая y = 2x + 1
//   вектор AB a · вектор AB + AC · разложить вектор AD по AB AC
//   след M по K · ползунок K

import {
  prettyName, splitNames, parseLineRef, parseCircleRef, isCircleTok, lineRefText, circleRefText,
  lineRefPretty, circleRefPretty,
} from './refs';
import { newOpId } from './scene';
import { NAME, NUM, toNum, fmt, takeAt, atText, liveMode } from './commandParts';
import { altitudeOps, normalizeCommand } from './commands';
import { parseLineEquation, parseCircleEquation, lineEquationText } from './equation';
import { arcSpan, arcSweep, angleFrom } from './curves';
import { circleCircle, intersectLines, angleDeg } from './geometry';
import { dist } from './vec2';
import { colorKeyFromWord } from '../stereo/render';

const P = prettyName;
const id = (op) => ({ id: newOpId(), ...op });
const wrap = (ops, after) => ({ ...(ops.length === 1 ? { op: ops[0] } : { ops }), ...(after ? { after } : {}) });

// Окружность в необработанной строке: «окр(O; 3)», «окр(O, (A || BC))».
const CIRC_RAW = '(?:окр|впис|вневпис|диам)[а-яё]*\\s*\\((?:[^()]|\\([^()]*\\))*\\)';
const ARC_HINT = 'Дуга по точкам: «дуга AB окр(O)» — меньшая, «большая дуга AB окр(O)», «дуга ACB» — через C, «дуга AB без C»';

const pointAt = (model, pos) => Object.values(model?.points || {})
  .find((p) => !p.alias && dist(p.pos, pos) <= (model.tol || 1e-6) * 10)?.name || null;

const isOn = (model, circle, name) => {
  const A = model?.points?.[name]?.pos;
  return !!A && Math.abs(dist(A, circle.c) - circle.r) <= Math.max((model.tol || 1e-6) * 10, 1e-3 * circle.r);
};

/** «AB», «ACB» + окружность + «без C» / «большая» → { circle, pts, other? }. */
function arcBy(names, circleTok, { big = false, without = null } = {}, model) {
  const pts = splitNames(names);
  if (!pts || ![2, 3].includes(pts.length) || new Set(pts).size !== pts.length) throw new Error(ARC_HINT);
  let circle = circleTok ? parseCircleRef(normalizeCommand(circleTok), model) : null;
  if (!circle) {
    const own = [...(model?.circles || [])].reverse().find((c) => pts.every((n) => isOn(model, c, n)));
    if (own) circle = own.ref;
    else if (pts.length === 3) circle = { k: 'circum', pts };
    else throw new Error(`Нет окружности, на которой лежат ${pts.map(P).join(' и ')}. ${ARC_HINT}`);
  }
  const out = { circle, pts };
  if (pts.length === 3) return out;
  let other = big;
  if (without) {
    const C = model?.circleOf?.(circle);
    const pos = [...pts, without].map((n) => model?.points?.[n]?.pos);
    if (pos.some((p) => !p)) throw new Error(`Нет точки ${P(without)}`);
    const span = arcSpan(C.c, pos.slice(0, 2));
    const at = Math.abs(arcSweep(span.start, angleFrom(C.c, pos[2]), span.clockwise));
    other = at < Math.abs(arcSweep(span.start, span.end, span.clockwise));
  }
  if (other) out.other = true;
  return out;
}

const arcText = (op, [word, big]) => `${op.other ? `${big} ` : ''}${word} ${(op.pts || []).join('')} ${circleRefText(op.circle)}`;

/** Имя центра окружности; безымянный — ставим точкой. */
function centerOf(circle, ctx, ops) {
  if (circle.o) return circle.o;
  const C = ctx.model?.circleOf?.(circle);
  const there = C && pointAt(ctx.model, C.c);
  if (there) return there;
  const name = ctx.auto(null, 'center');
  ops.push(id({ type: 'center', name, circle }));
  return name;
}

const needPoints = (model, names) => {
  const lost = names.filter((n) => !model?.points?.[n]);
  if (lost.length) throw new Error(`Нет точки ${lost.map(P).join(', ')}`);
};
const needFree = (model, names) => {
  const have = names.filter((n) => model?.points?.[n]);
  if (have.length) throw new Error(`Точки ${have.map(P).join(', ')} уже есть — фигура с размерами строится на новых буквах`);
};

// --- команды с подписью (разбираются до «нормализации») -----------------------------

/** @param ctx — { model, auto, pair, again } (again — разбор другой команды) */
export function parseLabeledMore(raw, ctx) {
  const { model, auto, pair } = ctx;

  // Уравнение — самой строкой: «y = 2x + 1», «прямая 2x + 3y = 6».
  const bare = raw.replace(/^(?:прямая|окружность|line|circle)\s+(?=.*=)/i, '');
  const line = /[xyхуXYХУ]/.test(bare) ? parseLineEquation(bare) : null;
  if (line) return { op: id({ type: 'eqLine', ref: line }) };
  const round = parseCircleEquation(bare);
  if (round) {
    const ops = [];
    let o = pointAt(model, round);
    if (!o) {
      o = auto(null, 'center');
      ops.push(id({ type: 'point', name: o, x: round.x, y: round.y }));
    }
    return wrap([...ops, id({ type: 'circle', circle: { k: 'cr', o, r: round.r } })]);
  }

  const labelOf = (rest, type, data) => {
    const t = takeAt(rest);
    const live = liveMode(t.rest);
    return id({ type, ...data, ...(live ? { auto: live } : { text: t.rest }), ...(t.at ? { at: t.at } : {}) });
  };

  let m = new RegExp(`^(?:градусная\\s+)?(мера|величина|длина)\\s+(?:(больш|мал)[а-яё]*\\s+)?дуги\\s+(\\S+)(?:\\s+(${CIRC_RAW}))?(?:\\s+без\\s+(\\S+))?(?:\\s+(.+))?$`, 'i').exec(raw);
  if (m) {
    const arc = arcBy(normalizeCommand(m[3]), m[4], { big: /^больш/i.test(m[2] || ''), without: m[5] && normalizeCommand(m[5]) }, model);
    return { op: labelOf(m[6], 'arcLabel', { ...arc, what: /^длина/i.test(m[1]) ? 'len' : 'deg' }) };
  }

  m = new RegExp(`^(площадь|длина|периметр)\\s+(?:круга\\s+|окружности\\s+)?(${CIRC_RAW})(?:\\s+(.+))?$`, 'i').exec(raw);
  if (m) {
    const op = labelOf(m[3], 'metric', { what: /^площадь/i.test(m[1]) ? 'area' : 'perimeter', circle: parseCircleRef(normalizeCommand(m[2]), model) });
    if (!op.auto) throw new Error('Площадь круга и длина окружности считаются сами: «площадь окр(O)», «длина окр(O) ≈» — десятичной');
    return { op };
  }

  m = /^(?:стрелка|размер|размерная(?:\s+(?:стрелка|линия))?)\s+(\S+)(?:\s+(.+))?$/i.exec(raw);
  if (m) {
    const ref = pair(normalizeCommand(m[1]), 'Размерная стрелка — у отрезка: «стрелка AB 5» (без числа — настоящая длина)');
    return { op: labelOf(m[2], 'measure', { ref, dim: true }) };
  }

  m = /^расстояние\s+(?:от\s+)?(\S+)\s+(?:до\s+)?(\([^)]*\)|\S+)(?:\s+(.+))?$/i.exec(raw);
  if (m) {
    const from = splitNames(normalizeCommand(m[1]));
    if (from?.length !== 1) throw new Error('Расстояние от точки до прямой: «расстояние D AC», с подписью — «расстояние D AC h»');
    const to = normalizeCommand(m[2]);
    if (splitNames(to)?.length === 1) return { op: labelOf(m[3], 'measure', { ref: [from[0], to] }) };
    const ops = altitudeOps(auto(null, 'foot'), from[0], parseLineRef(to, undefined, model), model);
    return { ops: [...ops, labelOf(m[3], 'measure', { ref: [from[0], ops[0].name] })] };
  }

  m = new RegExp(`^(радиус|диаметр)\\s+(${CIRC_RAW})(?:\\s+(${NUM})°?)?(?:\\s+(.+))?$`, 'i').exec(raw);
  if (m) {
    const circle = parseCircleRef(normalizeCommand(m[2]), model);
    const angle = m[3] ? toNum(m[3]) : 30;
    const ops = [];
    const on = (a) => {
      const name = auto(null, 'point');
      ops.push(id({ type: 'pointOnCircle', name, circle, angle: a }));
      return name;
    };
    const a = /^радиус/i.test(m[1]) ? centerOf(circle, ctx, ops) : on(angle + 180);
    const ref = [a, on(angle)];
    ops.push(id({ type: 'segment', ref }));
    if (m[4]) ops.push(labelOf(m[4], 'measure', { ref }));
    return { ops };
  }

  m = /^(?:отношение)\s+(\S+?)\s*(?:\s|:|к)\s*(\S+)(?:\s+(.+))?$/i.exec(raw) || /^(\S+)\s*:\s*(\S+)\s*=\s*(\S+\s*:\s*\S+)$/.exec(raw);
  const segs = m && [m[1], m[2]].map((t) => splitNames(normalizeCommand(t)));
  if (m && (/^отношение/i.test(raw) || segs.every((s) => s?.length === 2))) {
    const hint = 'Отношение — двух отрезков: «отношение AD DC», «отношение AD DC 2:1» или «отношение AD DC x» (2x и x)';
    if (!segs.every((s) => s?.length === 2)) throw new Error(hint);
    const rest = (m[3] || '').trim();
    const said = /^([^:\s]+)\s*:\s*([^:\s]+)$/.exec(rest);
    if (rest && !said && !/^[a-zа-яё]$/i.test(rest)) throw new Error(hint);
    return { op: id({ type: 'ratio', segs, ...(said ? { text: [said[1], said[2]] } : rest ? { unit: rest } : {}) }) };
  }

  m = new RegExp(`^(?:имя|подпись|назвать)\\s+прям(?:ой|ую)\\s+(\\([^)]*\\)|\\S+)\\s+(.+)$`, 'i').exec(raw);
  if (m) {
    const { rest, at } = takeAt(m[2]);
    return { op: id({ type: 'lineLabel', ref: parseLineRef(normalizeCommand(m[1]), undefined, model), text: rest, ...(at ? { at } : {}) }) };
  }

  m = new RegExp(`^(?:(общее)\\s+)?уравнение\\s+(?:прямой\\s+|окружности\\s+)?(${CIRC_RAW}|\\([^)]*\\)|\\S+)(\\s+общее)?(\\s+@.+)?$`, 'i').exec(raw);
  if (m) {
    const tok = normalizeCommand(m[2]);
    const at = takeAt(m[4]).at;
    const data = isCircleTok(tok) ? { circle: parseCircleRef(tok, model) } : { ref: parseLineRef(tok, undefined, model), ...(m[1] || m[3] ? { form: 'general' } : {}) };
    return { op: id({ type: 'equation', ...data, ...(at ? { at } : {}) }) };
  }

  m = /^координаты\s+вектора\s+(\S+)(\s+@.+)?$/i.exec(raw);
  if (m) {
    const at = takeAt(m[2]).at;
    return { op: id({ type: 'vecCoords', ref: pair(normalizeCommand(m[1]), 'Вектор — начало и конец: «координаты вектора AB»'), ...(at ? { at } : {}) }) };
  }

  // «вектор AB a» — вектор с именем a⃗.
  m = /^(?:вектор|vector|vec)\s+(\S+)\s+([^\s+\-−].*)$/i.exec(raw);
  if (m && splitNames(normalizeCommand(m[1]))?.length === 2 && !/^по\s/i.test(m[2])) {
    const ref = splitNames(normalizeCommand(m[1]));
    return { ops: [id({ type: 'vector', ref }), id({ type: 'measure', ref, text: /^[a-z]\d?$/i.test(m[2]) ? `\\vec{${m[2]}}` : m[2] })] };
  }

  // Равные углы: «равные углы ABC BCA 2», «угол ABC = угол BCA».
  m = /^(?:равны(?:е)?\s+углы|углы\s+равны)\s+(.+?)(?:\s+([123]))?$/i.exec(raw);
  const same = m ? m[1] : /^(?:угол\s+|∠\s*)\S+(?:\s*=\s*(?:угол\s+|∠\s*)\S+)+$/i.test(raw) ? raw.replace(/угол|∠/gi, ' ') : null;
  if (same) {
    const angles = same.split(/[\s,=]+/).filter(Boolean).map((t) => splitNames(normalizeCommand(t)));
    if (angles.length < 2 || angles.some((a) => a?.length !== 3)) throw new Error('Равные углы: «равные углы ABC BCA» (в конце можно число дуг: 1–3)');
    const top = Math.max(0, ...(model?.angles || []).filter((a) => !a.right).map((a) => a.arcs || 1));
    const arcs = m?.[2] ? Number(m[2]) : (top % 3) + 1;
    return { ops: angles.map((pts) => id({ type: 'angle', pts, ...(arcs > 1 ? { arcs } : {}) })) };
  }

  // «AB = 5» — подпись стороны, «∠ABC = 30» — угла (точки уже стоят).
  m = /^(∠\s*)?(\S+?)\s*=\s*([^=∩].*)$/.exec(raw);
  const known = m && splitNames(normalizeCommand(m[2]));
  if (known && known.length === (m[1] ? 3 : 2) && known.every((n) => model?.points?.[n]) && /^[\d√]|^[a-zа-яёα-ω]$/i.test(m[3])) {
    const r = ctx.again(`${m[1] ? 'угол' : 'длина'} ${known.join('')} ${m[3]}`);
    if (r.error) throw new Error(r.error);
    return r;
  }

  m = /^углы\s+(.+)$/i.exec(raw);
  const several = m && m[1].split(/[\s,]+/).filter(Boolean).map((t) => splitNames(normalizeCommand(t)));
  if (several?.every((a) => a?.length === 3)) return wrap(several.map((pts) => id({ type: 'angle', pts })));

  // Угол между прямыми: «угол AC BD» — в точке их пересечения.
  m = /^угол\s+(\S+)\s+(\S+)(?:\s+(.+))?$/i.exec(raw);
  const two = m && [m[1], m[2]].map((t) => splitNames(normalizeCommand(t)));
  if (m && two.every((s) => s?.length === 2) && /^[^a-zа-яё]+$/.test(m[2])) {
    needPoints(model, two.flat());
    const [L1, L2] = two.map((r) => model.lineOf(r));
    const X = L1 && L2 && intersectLines(L1, L2);
    const pos = X?.point || (X?.x != null ? X : null);
    if (!pos) throw new Error(`Прямые ${two.map((s) => s.map(P).join('')).join(' и ')} не пересекаются — угла между ними нет`);
    const ops = [];
    let x = pointAt(model, pos);
    if (!x) {
      x = auto(null, 'cross');
      ops.push(id({ type: 'intersect', name: x, l1: two[0], l2: two[1] }));
    }
    const at = (n) => model.points[n].pos;
    const ends = two.map((s) => [s[1], s[0]].filter((n) => dist(at(n), pos) > (model.tol || 1e-6) * 10));
    const combos = ends[0].flatMap((a) => ends[1].map((b) => [a, b]));
    const [a, b] = combos.find(([p, q]) => angleDeg(at(p), pos, at(q)) <= 90 + 1e-6) || combos[0];
    const r = ctx.again(`угол ${a}${x}${b}${m[3] ? ` ${m[3]}` : ''}`);
    if (r.error) throw new Error(r.error);
    return wrap([...ops, r.op]);
  }
  return null;
}

// --- остальные команды --------------------------------------------------------------

const SHAPE = '(?:треуг|четыр[её]х?уг|пятиуг|шестиуг|семиуг|восьмиуг|многоуг)[а-яё]*';

/** Вписанный многоугольник: окружность и вершины на ней. */
function inscribedOps(names, r, circleTok, ctx) {
  const { model, auto } = ctx;
  needFree(model, names);
  const ops = [];
  let circle = circleTok ? parseCircleRef(circleTok, model) : null;
  if (!circle) {
    const o = auto(null, 'center');
    const c = ctx.origin();
    circle = { k: 'cr', o, r };
    ops.push(id({ type: 'point', name: o, x: c.x + Math.ceil(r), y: c.y + Math.ceil(r) }));
  }
  if (!(model?.circles || []).some((c) => circleRefText(c.ref) === circleRefText(circle))) ops.push(id({ type: 'circle', circle }));
  const n = names.length;
  const angles = n === 3 ? [215, 105, 325] : n === 4 ? [212, 115, 45, 328]
    : names.map((_, k) => (270 - 180 / n - (k * 360) / n + (k % 2 ? 7 : -3) + 360) % 360);
  names.forEach((name, i) => ops.push(id({ type: 'pointOnCircle', name, circle, angle: Math.round(angles[i]) })));
  return [...ops, id({ type: 'polygon', pts: names })];
}

/** Описанный многоугольник: касательные в точках окружности. */
function circumscribedOps(names, r, ctx) {
  const { auto } = ctx;
  needFree(ctx.model, names);
  names.forEach((n) => auto(n));
  const n = names.length;
  const o = auto(null, 'center');
  const c = ctx.origin();
  const circle = { k: 'cr', o, r };
  // Точки касания сторон AB, BC, CD…: соседние — ближе 180°, иначе касательные не встретятся.
  const angles = n === 4 ? [172, 82, 8, 270] : names.map((_, k) => (270 - ((k + 1) * 360) / n + (k % 2 ? 5 : 0) + 360) % 360);
  angles[n - 1] = 270;
  const touch = names.map(() => auto(null, 'point'));
  const tan = (i) => ({ k: 'tan', p: touch[(i + n) % n], circle });
  return [
    id({ type: 'point', name: o, x: c.x + Math.ceil(r * 2), y: c.y + r }),
    id({ type: 'circle', circle }),
    ...touch.map((name, i) => id({ type: 'pointOnCircle', name, circle, angle: Math.round(angles[i]) })),
    ...names.map((name, i) => id({ type: 'intersect', name, l1: tan(i - 1), l2: tan(i) })),
    id({ type: 'polygon', pts: names }),
  ];
}

const sameVector = (o, ref) => o.kind === 'vector' && o.ref?.join() === ref.join();
/** Векторы, которых на чертеже ещё нет. */
const drawVectors = (model, refs) => refs.filter((ref) => !(model?.lines || []).some((o) => sameVector(o, ref)))
  .map((ref) => id({ type: 'vector', ref }));
const dashed = (segments) => [{ action: 'style', segments, circles: [], patch: { dash: true } }];

/** Сумма или разность векторов: новый вектор и (из одной точки) параллелограмм. */
function vectorSumOps(name, a, b, minus, ctx) {
  const { model, auto } = ctx;
  needPoints(model, [...a, ...b]);
  const base = drawVectors(model, [a, b]);
  if (minus && a[0] === b[0]) return wrap([...base, id({ type: 'vector', ref: [b[1], a[1]] })]);
  if (!minus && a[1] === b[0] && a[0] !== b[1]) return wrap([...base, id({ type: 'vector', ref: [a[0], b[1]] })]);
  const end = auto(name, 'point');
  const ops = [...base,
    id({ type: 'image', name: end, of: a[1], tr: { k: 'shift', ref: minus ? [b[1], b[0]] : b } }),
    id({ type: 'vector', ref: [a[0], end] })];
  const sides = !minus && a[0] === b[0] ? [[a[1], end], [b[1], end]] : [[a[1], end]];
  return wrap([...ops, ...sides.map((ref) => id({ type: 'segment', ref }))], dashed(sides));
}

const colorOf = (word) => { const c = colorKeyFromWord(word); return c == null ? undefined : c; };

/** «заливка ABC без окр(O) красный штриховка» → шаг fill. */
function parseFill(word, rest, ctx) {
  const op = { type: 'fill' };
  if (/^(штрих|заштрих)/i.test(word)) op.hatch = true;
  const holes = [];
  let hole = false;
  const region = (t) => {
    if (isCircleTok(t)) return { circle: parseCircleRef(t, ctx.model) };
    const pts = splitNames(t);
    if (!pts || pts.length < 3) throw new Error('Заливка — не меньше трёх точек или окружность: «заливка ABC», «заливка окр(O)», «заливка ABC без окр(O)»');
    return { pts };
  };
  for (const t of rest.split(/[\s,]+(?![^()]*\))/).filter(Boolean)) {
    if (/^(без|минус|кроме)$/i.test(t)) hole = true;
    else if (/^штрих/i.test(t)) op.hatch = true;
    else if (/^(круг[а-яё]*|окружност[а-яё]*|[а-яё]*угольник[а-яё]*)$/i.test(t)) continue;
    else if (/^[а-яё]+$/i.test(t) && colorOf(t) !== undefined) { if (colorOf(t)) op.color = colorOf(t); } else if (hole) holes.push(region(t));
    else if (op.pts || op.circle) throw new Error(`Не понял «${t}». Вырез — со словом «без»: «заливка ABC без окр(O)»`);
    else Object.assign(op, region(t));
  }
  if (!op.pts && !op.circle) throw new Error('Что залить: «заливка ABC» или «заливка окр(O)»');
  if (holes.length) op.holes = holes;
  return { op: id(op) };
}

const CIRCLE_TOK = '(?:окр|впис|вневпис|диам)[а-яё]*\\([^\\s]*\\)';

/** Разбор нормализованной строки; null — команда не отсюда. */
export function parseMore(src, ctx) {
  const { model, auto, pair } = ctx;
  let m;

  // --- прямые и отрезки по размерам -------------------------------------------
  const ANG = `под\\s+углом\\s+(${NUM})°?(?:\\s+к\\s+(горизонтали|\\S+))?(\\s+по\\s+часовой(?:\\s+стрелке)?)?`;
  const angle = (deg, ref, cw) => ({
    angle: toNum(deg) * (cw ? -1 : 1),
    ref: ref && !/^гориз/i.test(ref) ? parseLineRef(ref, undefined, model) : null,
  });
  m = new RegExp(`^(прямая|луч)\\s+(?:(?:через|из)\\s+)?(?:точк[уи]\\s+)?(${NAME})\\s+${ANG}$`, 'i').exec(src);
  if (m) return { op: id({ type: 'inclined', through: m[2], ...angle(m[3], m[4], m[5]), ...(/^луч/i.test(m[1]) ? { ray: true } : {}) }) };
  m = new RegExp(`^(прямая|луч)\\s+${ANG}\\s+(?:через|из)\\s+(${NAME})$`, 'i').exec(src);
  if (m) return { op: id({ type: 'inclined', through: m[5], ...angle(m[2], m[3], m[4]), ...(/^луч/i.test(m[1]) ? { ray: true } : {}) }) };

  m = new RegExp(`^(?:отрезок\\s+)?(${NAME})(${NAME})\\s+(${NUM})(?:\\s+${ANG})?$`, 'i').exec(src);
  if (m) {
    const [, a0, b0, size] = m;
    if (!(toNum(size) > 0)) throw new Error('Длина отрезка — положительное число: «отрезок AB 5»');
    let [a, b] = [a0, b0];
    if (model?.points?.[b] && !model?.points?.[a]) [a, b] = [b, a];
    if (model?.points?.[b]) throw new Error(`Обе точки уже есть, их длину задать нельзя. Подпись длины — «длина ${a0}${b0} ${size}»`);
    const ops = [];
    if (!model?.points?.[a]) {
      const c = ctx.origin();
      ops.push(id({ type: 'point', name: a, x: c.x, y: c.y }));
    }
    const k = m[4] ? angle(m[4], m[5], m[6]) : { angle: 0, ref: null };
    return { ops: [...ops, id({ type: 'pointOnLine', name: b, ref: { k: 'ang', p: a, ...k }, d: toNum(size) }), id({ type: 'segment', ref: [a, b] })] };
  }

  // Точка на расстоянии: «K на AC AK=2», «K на AC от A 2».
  m = new RegExp(`^(?:точка\\s+)?(?:(${NAME})\\s+)?на\\s+(?:(?:прямой|отрезке|луче|стороне)\\s+)?(\\S+)\\s+от\\s+(${NAME})\\s+(${NUM})$`, 'i').exec(src);
  let from = m && { name: m[1], line: m[2], end: m[3], d: m[4] };
  if (!m) {
    m = new RegExp(`^(?:точка\\s+)?(${NAME})\\s+на\\s+(?:(?:прямой|отрезке|луче|стороне)\\s+)?(\\S+)\\s+(${NAME})(${NAME})\\s*=\\s*(${NUM})$`, 'i').exec(src);
    if (m) {
      const end = m[3] === m[1] ? m[4] : m[4] === m[1] ? m[3] : null;
      if (!end) throw new Error(`Расстояние — от точки ${P(m[1])}: «${m[1]} на ${m[2]} ${m[2][0]}${m[1]}=2»`);
      from = { name: m[1], line: m[2], end, d: m[5] };
    }
  }
  if (from) {
    let ref = parseLineRef(from.line, undefined, model);
    if (Array.isArray(ref)) {
      if (!ref.includes(from.end)) throw new Error(`Расстояние откладывается от конца отрезка ${ref.map(P).join('')}: «${from.name || 'K'} на ${ref.join('')} от ${ref[0]} 2»`);
      if (ref[1] === from.end) ref = [ref[1], ref[0]];
    } else if (ref.p !== from.end) throw new Error(`Откладывать можно от точки, через которую проведена прямая${ref.p ? `: от ${P(ref.p)}` : ''}`);
    return { op: id({ type: 'pointOnLine', name: auto(from.name), ref, d: toNum(from.d) }) };
  }

  // Точка на дуге — посередине, дальше её двигают.
  m = new RegExp(`^(?:точка\\s+)?(?:(${NAME})\\s+)?на\\s+(?:(больш|мал)[а-яё]*\\s+)?дуге\\s+((?:${NAME}){2,3})(?:\\s+(${CIRCLE_TOK}))?(?:\\s+без\\s+(${NAME}))?$`, 'i').exec(src);
  if (m) {
    const arc = arcBy(m[3], m[4], { big: /^больш/i.test(m[2] || ''), without: m[5] }, model);
    const C = model?.circleOf?.(arc.circle);
    const pos = arc.pts.map((n) => model?.points?.[n]?.pos);
    if (!C || pos.some((p) => !p)) throw new Error(ARC_HINT);
    const span = arcSpan(C.c, pos, arc.other);
    const angle = span.start + arcSweep(span.start, span.end, span.clockwise) * 0.5;
    return { op: id({ type: 'pointOnCircle', name: auto(m[1]), circle: arc.circle, angle: Math.round(((angle % 360) + 360) % 360) }) };
  }
  m = new RegExp(`^(?:точка\\s+)?(?:(${NAME})\\s+)?на\\s+(?:прямой|отрезке|луче|стороне)\\s+(.+)$`, 'i').exec(src);
  if (m) {
    const r = ctx.again(`${m[1] ? `${m[1]} ` : ''}на ${m[2]}`);
    if (r.error) throw new Error(r.error);
    return r;
  }

  // Точка по двум расстояниям: «D: AD=3 BD=4».
  m = new RegExp(`^(?:точка\\s+)?(${NAME})\\s*[:=]?\\s*(${NAME})(${NAME})\\s*=\\s*(${NUM})\\s*(?:,|и)?\\s*(${NAME})(${NAME})\\s*=\\s*(${NUM})(?:\\s+([12]|друг[а-яё]+))?$`).exec(src);
  if (m) {
    const name = m[1];
    const [o1, o2] = [[m[2], m[3]], [m[5], m[6]]].map((s) => (s.includes(name) ? s.find((n) => n !== name) : null));
    if (!o1 || !o2 || o1 === o2) throw new Error('Точка по двум расстояниям: «D: AD=3 BD=4»');
    const [c1, c2] = [{ k: 'cr', o: o1, r: toNum(m[4]) }, { k: 'cr', o: o2, r: toNum(m[7]) }];
    const other = /^друг/.test(m[8] || '');
    let k = m[8] && !other ? Number(m[8]) - 1 : null;
    if (k == null) {
      // Какая из двух: та, где точки ещё нет; из свободных — верхняя.
      const C = [c1, c2].map((c) => model?.circleOf?.(c));
      const r = C.every(Boolean) ? circleCircle(C[0], C[1], model.tol) : null;
      const free = (r?.points || []).map((p, i) => ({ p, i })).filter((h) => !pointAt(model, h.p)).sort((a, b) => b.p.y - a.p.y);
      k = (other ? free[free.length - 1] : free[0])?.i || 0;
    }
    return { op: id({ type: 'circleCircle', name, c1, c2, k }) };
  }

  // --- окружности -----------------------------------------------------------------
  m = new RegExp(`^(?:(${NAME})\\s*=\\s*)?окружность\\s+(.+)$`, 'i').exec(src);
  if (m) {
    const say = m[2];
    let circle = null;
    let q = /^(?:построенная\s+)?(?:на\s+диаметре|на\s+отрезке|с\s+диаметром|диаметр[а-яё]*)\s+(\S+)(?:\s+как\s+на\s+диаметре)?$/i.exec(say);
    if (q) circle = { k: 'dia', pts: pair(q[1], 'Окружность на диаметре: «окружность на диаметре AC»') };
    q = !circle && new RegExp(`^(?:с\\s+центром\\s+)?(${NAME})\\s+каса[а-яё]*\\s+(?:(?:прямой|стороны|отрезка)\\s+)?(\\S+)$`, 'i').exec(say);
    if (q) circle = { k: 'tl', o: q[1], ref: parseLineRef(q[2], undefined, model) };
    q = !circle && new RegExp(`^(?:вписанная\\s+)?в\\s+(?:угол|угле)\\s+(\\S+)\\s+(?:радиус[а-яё]*\\s+)?(${NUM})$`, 'i').exec(say);
    if (q) {
      const pts = splitNames(q[1]);
      if (pts?.length !== 3) throw new Error('Угол — тремя точками, вершина посередине: «окружность в угол ABC радиус 1»');
      circle = { k: 'ina', pts, r: toNum(q[2]) };
    }
    q = !circle && new RegExp(`^(?:с\\s+центром\\s+)?(${NAME})\\s+(?:и\\s+)?(?:радиус[а-яё]*\\s+)((?:${NAME}){2}|${NUM})$`, 'i').exec(say);
    if (q) circle = splitNames(q[2]) ? { k: 'cs', o: q[1], seg: splitNames(q[2]) } : { k: 'cr', o: q[1], r: toNum(q[2]) };
    q = !circle && new RegExp(`^(?:с\\s+центром\\s+)?(${NAME})\\s+(?:через\\s+(?:точку\\s+)?)(${NAME})$`, 'i').exec(say);
    if (q) circle = { k: 'cp', o: q[1], a: q[2] };
    q = !circle && new RegExp(`^((?:${NAME}){3})$`).exec(say);
    if (q) circle = { k: 'circum', pts: splitNames(q[1]) };
    if (circle) {
      const ops = [id({ type: 'circle', circle })];
      if (m[1] && !circle.o) ops.push(id({ type: 'center', name: auto(m[1], 'center'), circle }));
      return wrap(ops);
    }
  }

  // --- дуги по точкам ---------------------------------------------------------------
  m = new RegExp(`^(?:(${NAME})\\s*=\\s*)?середина\\s+(?:(больш|мал)[а-яё]*\\s+)?дуги\\s+(\\S+)(?:\\s+(${CIRCLE_TOK}))?(?:\\s+без\\s+(${NAME}))?$`, 'i').exec(src);
  if (m) {
    const arc = arcBy(m[3], m[4], { big: /^больш/i.test(m[2] || ''), without: m[5] }, model);
    return { op: id({ type: 'arcMid', name: auto(m[1], 'mid'), ...arc }) };
  }
  m = new RegExp(`^(?:(больш|мал)[а-яё]*\\s+)?(дуга|сектор|сегмент)\\s+((?:${NAME}){2,3})(?:\\s+(${CIRCLE_TOK}))?(?:\\s+без\\s+(${NAME}))?$`, 'i').exec(src);
  if (m) {
    const arc = arcBy(m[3], m[4], { big: /^больш/i.test(m[1] || ''), without: m[5] }, model);
    return { op: id({ type: 'arc', ...arc, region: ({ дуга: 'arc', сектор: 'sector', сегмент: 'segment' })[m[2].toLowerCase()] }) };
  }

  // --- вписанные и описанные фигуры ---------------------------------------------------
  m = new RegExp(`^(вписанн|описанн)[а-яё]+\\s+${SHAPE}\\s+(\\S+)(?:\\s+(?:в\\s+)?(?:радиус[а-яё]*\\s+)?(${NUM}|${CIRCLE_TOK}))?$`, 'i').exec(src);
  if (m) {
    const names = splitNames(m[2]);
    if (!names || names.length < 3 || new Set(names).size !== names.length) throw new Error('Вершины — разными буквами: «вписанный четырёхугольник ABCD 3»');
    const r = m[3] && !isCircleTok(m[3]) ? toNum(m[3]) : 3;
    if (!(r > 0)) throw new Error('Радиус — положительное число');
    const inside = /^впис/i.test(m[1]);
    if (!inside && isCircleTok(m[3])) throw new Error('Описанный многоугольник — с радиусом: «описанный четырёхугольник ABCD 2»');
    return { ops: inside ? inscribedOps(names, r, isCircleTok(m[3]) ? m[3] : null, ctx) : circumscribedOps(names, m[3] ? r : 2, ctx) };
  }
  m = new RegExp(`^${SHAPE}\\s+((?:${NAME}){3,})\\s+вписан[а-яё]*\\s+в\\s+(${CIRCLE_TOK})$`, 'i').exec(src);
  if (m) return { ops: inscribedOps(splitNames(m[1]), 3, m[2], ctx) };

  m = new RegExp(`^(?:(${NAME})\\s*=\\s*)?диагонали\\s+((?:${NAME}){4})$`, 'i').exec(src);
  if (m) {
    const [a, b, c, d] = splitNames(m[2]);
    needPoints(model, [a, b, c, d]);
    const ops = [id({ type: 'segment', ref: [a, c] }), id({ type: 'segment', ref: [b, d] })];
    const X = intersectLines(model.lineOf([a, c]), model.lineOf([b, d]));
    const there = X && pointAt(model, X.point || X);
    if (!there || m[1]) ops.push(id({ type: 'intersect', name: auto(m[1], 'cross'), l1: [a, c], l2: [b, d] }));
    return { ops };
  }
  m = /^диагональ\s+(\S+)$/i.exec(src);
  if (m) return { op: id({ type: 'segment', ref: pair(m[1], 'Диагональ — двумя вершинами: «диагональ AC»') }) };

  // --- оформление ------------------------------------------------------------------------
  m = /^(заливка|залить|закрасить|fill|штриховка|заштриховать)\s+(.+)$/i.exec(src);
  if (m) return parseFill(m[1], m[2], ctx);

  m = /^(?:отрезок|сторона)\s+(\S+)\s+(жирн|толст|тонк)[а-яё]*$/i.exec(src);
  if (m) return { action: 'style', circles: [], segments: [pair(m[1], 'Толщина — для отрезка: «толстая AB»')], patch: { weight: /^тонк/i.test(m[2]) ? 'thin' : 'bold' } };
  m = /^(толст|жирн|тонк|обычн)[а-яё]*\s+(?:(?:лини|отрез|сторон)[а-яё]*\s+)?(.+)$/i.exec(src);
  if (m) {
    const weight = /^(толст|жирн)/i.test(m[1]) ? 'bold' : /^тонк/i.test(m[1]) ? 'thin' : null;
    const toks = m[2].split(/[\s,]+(?![^()]*\))/).filter(Boolean);
    return {
      action: 'style',
      circles: toks.filter(isCircleTok).map((t) => parseCircleRef(t, model)),
      segments: toks.filter((t) => !isCircleTok(t)).map((t) => pair(t, 'Толщина — для отрезка или окружности: «толстая AB», «тонкая окр(O)»')),
      patch: { weight },
    };
  }

  // --- координаты и векторы --------------------------------------------------------------
  m = /^координаты(?:\s+(?:точ[а-яё]+\s+)?(.+))?$/i.exec(src);
  if (m) {
    if (!m[1] || /^(вс[а-яё]+|точ[а-яё]+|вершин[а-яё]*)$/i.test(m[1])) return { op: id({ type: 'coords', all: true }) };
    const pts = splitNames(m[1].replace(/[\s,]+/g, ''));
    if (!pts) throw new Error('Координаты — у букв: «координаты A, B», «координаты всех»');
    return { op: id({ type: 'coords', pts: [...new Set(pts)] }) };
  }

  const VEC = `((?:${NAME}){2})`;
  m = new RegExp(`^(?:(${NAME})\\s*=\\s*)?(?:(сумма|разность)\\s+векторов\\s+${VEC}\\s*(?:,|и|\\+|-)?\\s*${VEC}|вектор\\s+${VEC}\\s*([+-])\\s*${VEC})$`, 'i').exec(src);
  if (m) {
    return vectorSumOps(m[1], splitNames(m[3] || m[5]), splitNames(m[4] || m[7]), m[6] ? m[6] === '-' : /^разн/i.test(m[2]), ctx);
  }

  m = new RegExp(`^(?:разложить|разложение)\\s+(?:вектора?\\s+)?${VEC}\\s+по\\s+(?:векторам\\s+)?${VEC}\\s*(?:,|и)?\\s*${VEC}$`, 'i').exec(src);
  if (m) {
    const [v, a, b] = [m[1], m[2], m[3]].map(splitNames);
    needPoints(model, [...v, ...a, ...b]);
    if (a[0] !== v[0] || b[0] !== v[0]) throw new Error('Разложение — для векторов из одной точки: «разложить вектор AD по AB AC»');
    const side = (p, q) => {
      const name = auto(null, 'point');
      return { name, op: id({ type: 'intersect', name, l1: p, l2: { k: 'par', p: v[1], ref: q } }) };
    };
    const [K, L] = [side(a, b), side(b, a)];
    const sides = [[K.name, v[1]], [L.name, v[1]]];
    return wrap([
      ...drawVectors(model, [v]), K.op, L.op,
      id({ type: 'vector', ref: [v[0], K.name] }), id({ type: 'vector', ref: [v[0], L.name] }),
      ...sides.map((ref) => id({ type: 'segment', ref })),
    ], dashed(sides));
  }

  // --- движение ---------------------------------------------------------------------------
  m = new RegExp(`^(?:след|гмт|траектория)\\s+(?:точки\\s+)?(${NAME})\\s+(?:[а-яё\\s]*\\s)?(${NAME})$`, 'i').exec(src);
  if (m) return { op: id({ type: 'locus', of: m[1], by: m[2] }) };
  if (/^(след|гмт|траектория)(\s|$)/i.test(src)) throw new Error('След: «след M по K» — линия, которую рисует M, пока K едет по своей прямой или окружности');

  m = /^(без\s+|убрать\s+)?ползунк?о?к?а?(?:\s+(.+?))?(\s+нет)?$/i.exec(src);
  if (m) {
    const names = m[2] ? splitNames(m[2].replace(/[\s,]+/g, '')) : null;
    const off = !!(m[1] || m[3]);
    if (!names && !off) throw new Error('Ползунок ученику: «ползунок K» — точка K на отрезке, прямой или окружности');
    return { action: 'play', names: names || [], on: !off };
  }
  return null;
}

// --- описание шага и обратная запись --------------------------------------------------------

const regionText = (f) => (f.circle ? circleRefText(f.circle) : (f.pts || []).join(''));
const regionPretty = (f) => (f.circle ? circleRefPretty(f.circle) : (f.pts || []).map(P).join(''));

export function describeMore(op) {
  const names = (arr) => (arr || []).map(P).join('');
  switch (op?.type) {
    case 'pointOnLine': {
      if (op.d == null) return null;
      const end = Array.isArray(op.ref) ? op.ref[0] : op.ref?.p;
      return `${P(op.name)} ∈ ${lineRefPretty(op.ref)}${end ? `, ${P(end)}${P(op.name)} = ${fmt(op.d)}` : ''}`;
    }
    case 'inclined': return `${op.ray ? 'Луч' : 'Прямая'} ${lineRefPretty({ k: 'ang', p: op.through, ref: op.ref, angle: op.angle })}${op.angle < 0 ? ' (по часовой)' : ''}`;
    case 'eqLine': return `Прямая ${lineRefPretty(op.ref)}`;
    case 'arcMid': return `${P(op.name)} — середина ${op.other ? 'большей ' : ''}дуги ${names(op.pts)}`;
    case 'arc': return op.pts ? `${({ arc: 'Дуга', sector: 'Сектор', segment: 'Круговой сегмент' })[op.region || 'arc']} ${names(op.pts)}${op.other ? ' (большая)' : ''}: ${circleRefPretty(op.circle)}` : null;
    case 'arcLabel': return `${op.what === 'len' ? 'Длина' : 'Мера'} дуги ${names(op.pts)}${op.auto ? '' : ` = ${op.text}`}`;
    case 'metric': return op.circle ? `${op.what === 'area' ? 'Площадь круга' : 'Длина окружности'}: ${circleRefPretty(op.circle)}` : null;
    case 'ratio': return `Отношение ${(op.segs || []).map(names).join(' : ')}${op.text ? ` = ${op.text.join(' : ')}` : ''}`;
    case 'lineLabel': return `Имя прямой ${lineRefPretty(op.ref)}: ${op.text}`;
    case 'equation': return `Уравнение: ${op.circle ? circleRefPretty(op.circle) : lineRefPretty(op.ref)}`;
    case 'coords': return op.all ? 'Координаты всех точек' : `Координаты: ${(op.pts || []).map(P).join(', ')}`;
    case 'vecCoords': return `Координаты вектора ${names(op.ref)}`;
    case 'locus': return `След ${P(op.of)}, пока едет ${P(op.by)}`;
    case 'measure': return op.dim ? `Размерная стрелка ${names(op.ref)}${op.auto ? '' : ` = ${op.text}`}` : null;
    case 'fill': return `${op.hatch ? 'Штриховка' : 'Заливка'} ${regionPretty(op)}${op.holes?.length ? ` без: ${op.holes.map(regionPretty).join(', ')}` : ''}`;
    default: return null;
  }
}

/** Текст подписи: пусто — живое значение, «≈» — десятичной. */
const said = (op) => `${op.auto ? (op.auto === 'dec' ? ' ≈' : '') : ` ${op.text}`}${atText(op.at)}`;

export function moreToCommand(op) {
  const n = (arr) => (arr || []).join('');
  const L = lineRefText;
  switch (op?.type) {
    case 'pointOnLine': {
      if (op.d == null || !L(op.ref)) return null;
      return `${op.name} на ${L(op.ref)} от ${Array.isArray(op.ref) ? op.ref[0] : op.ref.p} ${fmt(op.d)}`;
    }
    case 'inclined': return op.ref && !L(op.ref) ? '' : `${op.ray ? 'луч' : 'прямая'} ${op.through} под углом ${fmt(op.angle)}${op.ref ? ` к ${L(op.ref)}` : ''}`;
    case 'eqLine': return `прямая ${lineEquationText(op.ref)}`;
    case 'arcMid': return `${op.name} = середина ${arcText(op, ['дуги', 'большой'])}`;
    case 'arc': return op.pts ? arcText(op, ({ arc: ['дуга', 'большая'], sector: ['сектор', 'большой'], segment: ['сегмент', 'большой'] })[op.region || 'arc']) : null;
    case 'arcLabel': return `${op.what === 'len' ? 'длина' : 'мера'} ${arcText(op, ['дуги', 'большой'])}${said(op)}`;
    case 'metric': return op.circle ? `${op.what === 'area' ? 'площадь' : 'длина'} ${circleRefText(op.circle)}${said(op)}` : null;
    case 'ratio': return `отношение ${(op.segs || []).map(n).join(' ')}${op.text ? ` ${op.text.join(':')}` : op.unit ? ` ${op.unit}` : ''}`;
    case 'lineLabel': return L(op.ref) ? `имя прямой ${L(op.ref)} ${op.text}${atText(op.at)}` : '';
    case 'equation': return `уравнение ${op.circle ? circleRefText(op.circle) : L(op.ref)}${op.form === 'general' ? ' общее' : ''}${atText(op.at)}`;
    case 'coords': return op.all ? 'координаты всех' : `координаты ${(op.pts || []).join(', ')}`;
    case 'vecCoords': return `координаты вектора ${n(op.ref)}${atText(op.at)}`;
    case 'locus': return `след ${op.of} по ${op.by}`;
    case 'measure': return op.dim ? `стрелка ${n(op.ref)}${said(op)}` : null;
    case 'fill': return `${op.hatch ? 'штриховка' : 'заливка'} ${regionText(op)}${op.holes?.length ? ` без ${op.holes.map(regionText).join(' ')}` : ''}`;
    default: return null;
  }
}
