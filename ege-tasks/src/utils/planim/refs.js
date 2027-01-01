// Ссылки на прямые и окружности — выражениями, а не id шагов.
//
// Прямая:
//   ['A', 'B']                          через две точки
//   { k: 'par',  p: 'P', ref }          через P параллельно ref
//   { k: 'perp', p: 'P', ref }          через P перпендикулярно ref
//   { k: 'bis',  pts: ['A', 'V', 'B'] } биссектриса угла AVB (вершина V)
//   { k: 'bisx', pts: ['A', 'V', 'B'] } биссектриса внешнего угла при V
//   { k: 'tan',  p: 'A', circle }       касательная к окружности в её точке A
//   { k: 'ang',  p: 'A', ref, angle }   через A под углом к ref (ref: null — к горизонтали)
//   { k: 'eq',   a, b, c }              по уравнению ax + by = c
// Окружность:
//   { k: 'cp', o: 'O', a: 'A' }         центр O, проходит через A
//   { k: 'cr', o: 'O', r: 3 }           центр O, радиус 3
//   { k: 'circum', pts: [A, B, C] }     описанная около треугольника
//   { k: 'in', pts: [A, B, C] }         вписанная в треугольник
//   { k: 'ex', pts: [A, B, C] }         вневписанная: в угле B, касается AC
//   { k: 'dia', pts: [A, B] }           построена на диаметре AB
//   { k: 'tl', o: 'O', ref }            центр O, касается прямой ref
//   { k: 'ina', pts: [A, B, C], r }     радиуса r, вписана в угол ABC
//   { k: 'cs', o: 'O', seg: [A, B] }    центр O, радиус равен отрезку AB (циркулем)
//
// Выражение самодостаточно: шаг ссылается только на ИМЕНА ТОЧЕК, поэтому
// удаление с зависимыми, переименование и выгрузка в текст не знают об id.
// Текстом: «AB», «(P||AB)», «(P⊥AB)», «(бис AVB)», «окр(O,A)», «окр(O,3)»,
// «окр(ABC)», «впис(ABC)»; «окр(O)» — уже нарисованная окружность с центром O;
// «(A∠30AC)», «(y=2x+1)», «диам(AB)», «окр(O,AC)» — касается прямой AC,
// «впис(ABC;1)» — в угол, «окр(O;R=AB)».

import { parseLineEquation, lineEquationText } from './equation';

// Имя точки: латинская буква, цифры индекса и штрихи (A, A1, A', A1'').
export const NAME_RE = /^[A-Z][0-9]*'{0,3}$/;
const NAME = "[A-Z][0-9]*'{0,3}";

export const isPairRef = (r) => Array.isArray(r) && r.length === 2;
export const isCircleRef = (r) => !!r && !Array.isArray(r) && ['cp', 'cr', 'circum', 'in', 'ex', 'dia', 'tl', 'ina', 'cs'].includes(r.k);

/** «A1» → «A₁», «A'» → «A′» */
export function prettyName(name) {
  const SUB = '₀₁₂₃₄₅₆₇₈₉';
  return String(name).replace(/\d/g, (d) => SUB[Number(d)]).replace(/'/g, '′');
}

/** «AA1C1C» → ['A','A1','C1','C']; null — это не список имён. */
export function splitNames(s) {
  const str = String(s || '').replace(/[()]/g, '');
  if (!new RegExp(`^(?:${NAME})+$`).test(str)) return null;
  return str.match(new RegExp(NAME, 'g'));
}

/** Все имена точек, на которые опирается выражение. */
export function refNames(ref) {
  if (!ref) return [];
  if (Array.isArray(ref)) return [...ref];
  switch (ref.k) {
    case 'par':
    case 'perp':
    case 'ang': return [ref.p, ...refNames(ref.ref)];
    case 'tan': return [ref.p, ...refNames(ref.circle)];
    case 'bis':
    case 'bisx':
    case 'circum':
    case 'ex':
    case 'dia':
    case 'ina':
    case 'in': return [...(ref.pts || [])];
    case 'tl': return [ref.o, ...refNames(ref.ref)];
    case 'cs': return [ref.o, ...ref.seg];
    case 'cp': return [ref.o, ref.a];
    case 'cr': return [ref.o];
    default: return [];
  }
}

/** Выражение с переименованными точками. */
export function mapRefNames(ref, fn) {
  if (!ref) return ref;
  if (Array.isArray(ref)) return ref.map(fn);
  switch (ref.k) {
    case 'par':
    case 'perp':
    case 'ang': return { ...ref, p: fn(ref.p), ref: mapRefNames(ref.ref, fn) };
    case 'tan': return { ...ref, p: fn(ref.p), circle: mapRefNames(ref.circle, fn) };
    case 'bis':
    case 'bisx':
    case 'circum':
    case 'ex':
    case 'dia':
    case 'ina':
    case 'in': return { ...ref, pts: ref.pts.map(fn) };
    case 'tl': return { ...ref, o: fn(ref.o), ref: mapRefNames(ref.ref, fn) };
    case 'cs': return { ...ref, o: fn(ref.o), seg: ref.seg.map(fn) };
    case 'cp': return { ...ref, o: fn(ref.o), a: fn(ref.a) };
    case 'cr': return { ...ref, o: fn(ref.o) };
    default: return ref;
  }
}

/** Ссылка (прямая или окружность) с заменёнными окружностями внутри. */
export function mapRefCircles(ref, fn) {
  if (!ref || Array.isArray(ref)) return ref;
  if (isCircleRef(ref)) return fn(ref);
  if (ref.k === 'tan') return { ...ref, circle: fn(ref.circle) };
  return ref.ref ? { ...ref, ref: mapRefCircles(ref.ref, fn) } : ref;
}

/** Шаг с заменёнными окружностями — где бы они ни стояли. */
export function mapOpCircles(op, fn) {
  const next = { ...op };
  for (const f of ['circle', 'c1', 'c2', 'ref', 'l1', 'l2']) if (op[f]) next[f] = mapRefCircles(op[f], fn);
  if (op.holes) next.holes = op.holes.map((h) => (h.circle ? { ...h, circle: fn(h.circle) } : h));
  if (op.tr?.ref) next.tr = { ...op.tr, ref: mapRefCircles(op.tr.ref, fn) };
  return next;
}

// Преобразование точки (шаг «образ»):
//   { k: 'axis', ref }            осевая симметрия
//   { k: 'center', o }            центральная симметрия
//   { k: 'rotate', o, angle }     поворот, градусы против часовой стрелки
//   { k: 'shift', ref: [A, B] }   перенос на вектор AB
//   { k: 'scale', o, ratio }      гомотетия
export const TRANSFORM_KINDS = {
  axis: 'Осевая симметрия', center: 'Центральная симметрия', rotate: 'Поворот', shift: 'Перенос', scale: 'Гомотетия',
};
export const trNames = (tr) => (tr?.o ? [tr.o] : refNames(tr?.ref));
export const mapTrNames = (tr, fn) => (tr?.o ? { ...tr, o: fn(tr.o) } : { ...tr, ref: mapRefNames(tr.ref, fn) });

const num = (x) => String(Math.round(Number(x) * 10000) / 10000);

/** Пройти все прямые «под углом» внутри выражения: fn(ref) → замена. */
export function mapAngRefs(ref, fn) {
  if (!ref || Array.isArray(ref) || typeof ref !== 'object') return ref;
  const next = { ...ref };
  if (next.ref) next.ref = mapAngRefs(next.ref, fn);
  if (next.circle) next.circle = mapAngRefs(next.circle, fn);
  return next.k === 'ang' ? fn(next) : next;
}

/** Радиус: корень из целого — корнем («√5»), чтобы текст не терял точность. */
const radius = (r) => {
  const sq = Math.round(r * r);
  return Math.abs(r - Math.round(r * 1e4) / 1e4) > 1e-9 && sq > 1 && Math.abs(r * r - sq) < 1e-9 * sq ? `√${sq}` : num(r).replace('.', ',');
};

/** Канонический ключ прямой: «AB» и «BA» — одна прямая. */
export function lineRefKey(ref) {
  if (Array.isArray(ref)) return [...ref].sort().join('-');
  switch (ref?.k) {
    case 'par': return `par(${ref.p},${lineRefKey(ref.ref)})`;
    case 'perp': return `perp(${ref.p},${lineRefKey(ref.ref)})`;
    case 'bis':
    case 'bisx': return `${ref.k}(${[ref.pts[0], ref.pts[2]].sort().join(',')};${ref.pts[1]})`;
    case 'tan': return `tan(${ref.p},${circleRefKey(ref.circle)})`;
    // Угол отсчитывается от направления, поэтому порядок букв здесь важен.
    case 'ang': return `ang(${ref.p},${Array.isArray(ref.ref) ? ref.ref.join('-') : ref.ref ? lineRefKey(ref.ref) : ''},${num(ref.angle)})`;
    case 'eq': { const s = Math.hypot(ref.a, ref.b) * (ref.a < 0 || (!ref.a && ref.b < 0) ? -1 : 1); return `eq(${[ref.a, ref.b, ref.c].map((v) => num(v / s)).join(',')})`; }
    default: return '?';
  }
}

/** Канонический ключ окружности. */
export function circleRefKey(ref) {
  switch (ref?.k) {
    case 'cp': return `cp(${ref.o},${ref.a})`;
    case 'cr': return `cr(${ref.o},${num(ref.r)})`;
    case 'circum': return `circum(${[...ref.pts].sort().join(',')})`;
    case 'in': return `in(${[...ref.pts].sort().join(',')})`;
    case 'ex': return `ex(${[ref.pts[0], ref.pts[2]].sort().join(',')};${ref.pts[1]})`;
    case 'dia': return `dia(${[...ref.pts].sort().join(',')})`;
    case 'tl': return `tl(${ref.o},${lineRefKey(ref.ref)})`;
    case 'ina': return `ina(${[ref.pts[0], ref.pts[2]].sort().join(',')};${ref.pts[1]};${num(ref.r)})`;
    case 'cs': return `cs(${ref.o},${[...ref.seg].sort().join(',')})`;
    default: return '?';
  }
}

/** Прямая → текст команды; null — не выражается. */
export function lineRefText(ref) {
  if (Array.isArray(ref)) return ref.length === 2 ? ref.join('') : null;
  switch (ref?.k) {
    case 'par': { const b = lineRefText(ref.ref); return b ? `(${ref.p}||${b})` : null; }
    case 'perp': { const b = lineRefText(ref.ref); return b ? `(${ref.p}⊥${b})` : null; }
    case 'bis': return `(бис ${ref.pts.join('')})`;
    case 'bisx': return `(внеш ${ref.pts.join('')})`;
    case 'tan': { const c = circleRefText(ref.circle); return c ? `(кас ${ref.p} ${c})` : null; }
    case 'ang': {
      const b = ref.ref ? lineRefText(ref.ref) : '';
      return b == null ? null : `(${ref.p}∠${num(ref.angle).replace('.', ',')}${b})`;
    }
    case 'eq': return `(${lineEquationText(ref)})`;
    default: return null;
  }
}

/** Окружность → текст команды. */
export function circleRefText(ref) {
  switch (ref?.k) {
    case 'cp': return `окр(${ref.o},${ref.a})`;
    case 'cr': return `окр(${ref.o};${radius(ref.r)})`;
    case 'circum': return `окр(${ref.pts.join('')})`;
    case 'in': return `впис(${ref.pts.join('')})`;
    case 'ex': return `вневпис(${ref.pts.join('')})`;
    case 'dia': return `диам(${ref.pts.join('')})`;
    case 'tl': { const b = lineRefText(ref.ref); return b ? `окр(${ref.o},${b})` : null; }
    case 'ina': return `впис(${ref.pts.join('')};${num(ref.r).replace('.', ',')})`;
    case 'cs': return `окр(${ref.o};R=${ref.seg.join('')})`;
    default: return null;
  }
}

/** Прямая по-человечески: «AB», «через P ∥ AB». */
export function lineRefPretty(ref) {
  const P = prettyName;
  if (Array.isArray(ref)) return ref.map(P).join('');
  switch (ref?.k) {
    case 'par': return `через ${P(ref.p)} ∥ ${lineRefPretty(ref.ref)}`;
    case 'perp': return `через ${P(ref.p)} ⊥ ${lineRefPretty(ref.ref)}`;
    case 'bis': return `биссектриса ∠${ref.pts.map(P).join('')}`;
    case 'bisx': return `биссектриса внешнего угла при ${P(ref.pts[1])}`;
    case 'tan': return `касательная в ${P(ref.p)}`;
    case 'ang': return `через ${P(ref.p)} под углом ${num(Math.abs(ref.angle)).replace('.', ',')}° к ${ref.ref ? lineRefPretty(ref.ref) : 'горизонтали'}`;
    case 'eq': return lineEquationText(ref).replace(/=/, ' = ').replace(/(?<=[\dxy])([+-])/g, ' $1 ').replace(/-/g, '−');
    default: return '?';
  }
}

/** Окружность по-человечески. */
export function circleRefPretty(ref) {
  const P = prettyName;
  switch (ref?.k) {
    case 'cp': return `окружность (${P(ref.o)}; ${P(ref.o)}${P(ref.a)})`;
    case 'cr': return `окружность (${P(ref.o)}; ${radius(ref.r)})`;
    case 'circum': return `описанная окружность △${ref.pts.map(P).join('')}`;
    case 'in': return `вписанная окружность △${ref.pts.map(P).join('')}`;
    case 'ex': return `вневписанная окружность △${ref.pts.map(P).join('')} (в угле ${P(ref.pts[1])})`;
    case 'dia': return `окружность на диаметре ${ref.pts.map(P).join('')}`;
    case 'tl': return `окружность с центром ${P(ref.o)}, касается: ${lineRefPretty(ref.ref)}`;
    case 'ina': return `окружность радиуса ${num(ref.r).replace('.', ',')} в угле ${ref.pts.map(P).join('')}`;
    case 'cs': return `окружность (${P(ref.o)}; ${ref.seg.map(P).join('')})`;
    default: return '?';
  }
}

/** Похоже ли слово на ссылку на окружность. */
export const isCircleTok = (tok) => /^(?:окр|впис|вневпис|диам)[а-яё]*\(/i.test(String(tok || ''));

/**
 * Текст → прямая. Пробелы внутри скобок к этому моменту убраны
 * (normalizeCommand): «(бисAVB)», «(P||AB)».
 */
export function parseLineRef(tok, what = 'Прямая — две точки: «AB», параллельная «(P||AB)», перпендикуляр «(P⊥AB)» или биссектриса «(бис ABC)»', model = null) {
  const t = String(tok || '');
  let m = new RegExp(`^\\(бис[а-яё]*((?:${NAME}){3})\\)$`, 'i').exec(t);
  if (m) return { k: 'bis', pts: splitNames(m[1]) };
  m = new RegExp(`^\\(внеш[а-яё]*((?:${NAME}){3})\\)$`, 'i').exec(t);
  if (m) return { k: 'bisx', pts: splitNames(m[1]) };
  m = new RegExp(`^\\(кас[а-яё]*(${NAME})((?:окр|впис|вневпис|диам).+)\\)$`).exec(t);
  if (m) return { k: 'tan', p: m[1], circle: parseCircleRef(m[2], model) };
  m = new RegExp(`^\\((${NAME})(\\|\\||⊥)(.+)\\)$`).exec(t);
  if (m) return { k: m[2] === '⊥' ? 'perp' : 'par', p: m[1], ref: parseLineRef(m[3], what, model) };
  m = new RegExp(`^\\((${NAME})∠(-?\\d+(?:[.,]\\d+)?)°?(.*)\\)$`).exec(t);
  if (m) return { k: 'ang', p: m[1], angle: Number(m[2].replace(',', '.')), ref: m[3] ? parseLineRef(m[3], what, model) : null };
  const eq = /^\(.*=.*\)$/.test(t) ? parseLineEquation(t.slice(1, -1)) : null;
  if (eq) return eq;
  const n = splitNames(t);
  if (!n || n.length !== 2) throw new Error(what);
  return n;
}

/**
 * Текст → окружность. «окр(O)» ищет уже нарисованную окружность с центром O
 * (последнюю), поэтому нужен model.
 */
export function parseCircleRef(tok, model) {
  const t = String(tok || '');
  let m = /^вневпис[а-яё]*\((.+)\)$/i.exec(t);
  if (m) {
    const n = splitNames(m[1]);
    if (!n || n.length !== 3) throw new Error('Вневписанная окружность — по трём вершинам: «вневпис(ABC)» — в угле B');
    return { k: 'ex', pts: n };
  }
  m = /^диам[а-яё]*\((.+)\)$/i.exec(t);
  if (m) {
    const n = splitNames(m[1]);
    if (!n || n.length !== 2) throw new Error('Окружность на диаметре — по двум точкам: «диам(AB)»');
    return { k: 'dia', pts: n };
  }
  m = /^впис[а-яё]*\(([^;]+?)(?:;(\d+(?:[.,]\d+)?))?\)$/i.exec(t);
  if (m) {
    const n = splitNames(m[1]);
    if (!n || n.length !== 3) throw new Error('Вписанная окружность — по трём вершинам: «впис(ABC)»; в угол — с радиусом: «впис(ABC;1)»');
    return m[2] ? { k: 'ina', pts: n, r: Number(m[2].replace(',', '.')) } : { k: 'in', pts: n };
  }
  m = /^окр[а-яё]*\((.+)\)$/i.exec(t);
  if (!m) throw new Error('Окружность пишется так: «окр(O,A)», «окр(O;3)», «окр(ABC)» или «окр(O)»');
  const inner = m[1];
  let q = new RegExp(`^(${NAME})[,;](${NAME})$`).exec(inner);
  if (q) return { k: 'cp', o: q[1], a: q[2] };
  q = new RegExp(`^(${NAME})[,;]√(\\d+)$`).exec(inner);
  if (q) return { k: 'cr', o: q[1], r: Math.sqrt(Number(q[2])) };
  q = new RegExp(`^(${NAME})[,;](\\d+(?:[.,]\\d+)?)$`).exec(inner);
  if (q) return { k: 'cr', o: q[1], r: Number(q[2].replace(',', '.')) };
  q = new RegExp(`^(${NAME})[,;]R=((?:${NAME}){2})$`, 'i').exec(inner);
  if (q) return { k: 'cs', o: q[1], seg: splitNames(q[2]) };
  q = new RegExp(`^(${NAME})[,;]((?:${NAME}){2}|\\(.+\\))$`).exec(inner);
  if (q) return { k: 'tl', o: q[1], ref: parseLineRef(q[2], undefined, model) };
  const n = splitNames(inner);
  if (n && n.length === 3) return { k: 'circum', pts: n };
  if (n && n.length === 1) {
    const found = [...(model?.circles || [])].reverse().find((c) => c.centerName === n[0]);
    if (!found) throw new Error(`Нет окружности с центром ${prettyName(n[0])}`);
    return found.ref;
  }
  throw new Error('Окружность пишется так: «окр(O,A)», «окр(O;3)», «окр(ABC)» или «окр(O)»');
}
