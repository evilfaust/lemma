// Строка команд редактора ⇄ операции журнала.
//
// Учитель строит на уроке, поэтому разбор прощающий: русская раскладка
// («М» кириллицей = M), знаки ∩ / × / x, отношение «1:2», дробь «1/3»,
// «середина». Эта же грамматика — будущий текстовый DSL для теории и листов.
//
//   M на AA1 1:2        точка на ребре (AM : MA1 = 1 : 2)
//   M на AA1            середина
//   MN | отрезок MN     отрезок
//   прямая MN           прямая
//   X = MN ∩ AC         пересечение прямых (или «MN x AC» — имя подберётся)
//   X = MN ∩ (ABC)      след прямой на плоскости; «след MN ABCD»
//   прямая K || AB      параллельная через точку
//   H = M ⊥ AB          перпендикуляр из точки на прямую (основание H)
//   H = M ⊥ (ABC)       перпендикуляр из точки на плоскость; «перпендикуляр M ABC»
//   A ⊥ (ABC)           из точки самой плоскости — прямая, дальше «(A⊥ABC)»
//   M ⊥ AC в ABC        из точки на прямой — в плоскости, дальше «(M⊥AC в ABC)»
//   сечение M ⊥ BD1     сечение плоскостью через M перпендикулярно BD1
//   плоскость AB ⊥ (SCD) плоскость через AB перпендикулярно (SCD);
//                        дальше на неё ссылаются «(M⊥BD1)», «(AB⊥SCD)»
//   сечение K || (ABC)  плоскость через K параллельно (ABC); «(K||ABC)»
//   сечение BD || AC1   плоскость через BD параллельно AC1; «(BD||AC1)»
//   (BC1D) ∩ (AB1C)     линия пересечения плоскостей; дальше «(BC1D∩AB1C)»
//   двугранный угол AB  линейный угол при ребре AB; «двугранный угол SABC»
//   угол (SAB) (ABC) φ  угол между плоскостями
//   общий перпендикуляр AB1 BC1   к скрещивающимся; «EF = …» — свои имена
//   вектор AB, оси A    стрелка от A к B; оси координат из вершины A
//   угол SA (ABC)       угол между прямой и плоскостью: проекция, дуга
//   угол ABC α          отметить ∠ABC (вершина B): дуга, подпись, «2 дуги»
//   угол AB CD          отметить угол между пересекающимися прямыми
//   скрыть M / показать M  спрятать точку с чертежа (построения остаются)
//   сечение MND         сечение плоскостью по трём точкам
//   грань ABCD          подсветить грань / «плоскость AA1C1C»
//   заливка KLMN        закрасить многоугольник
//   отмена              убрать последний шаг
//   переименовать M K   переименовать точку

import { prettyName } from './bodies';
import {
  newOpId, refName, planeName, pointInPlane, pointOnLineRef, makeAngleOp, makeDihedralOp, makeCommonPerpOp,
  axesFromVertex, evaluateScene, lengthPosition,
} from './scene';
import { colorKeyFromWord, COLOR_WORDS } from './render';
import { nextFreeName, nextFootName } from './naming';
import { makeMeasure, makeVertexAngle, makeAreaMeasure } from './measure';
import { circlePlane } from './revolution';
import { dimensionValue } from './dimensions';
import { dist as distance } from './vec3';

const CYR_TO_LAT = {
  А: 'A', В: 'B', С: 'C', Е: 'E', Н: 'H', К: 'K', М: 'M', О: 'O', Р: 'P', Т: 'T', Х: 'X', У: 'Y',
};

// Латинские служебные слова; всё остальное латиницей — имена точек.
const LATIN_WORDS = new Set([
  'seg', 'segment', 'line', 'par', 'perp', 'angle', 'section', 'plane', 'face', 'fill', 'rename',
  'undo', 'on', 'in', 'mid', 'midpoint', 't', 'x', 'measure', 'hide', 'show', 'all',
  'color', 'red', 'blue', 'green', 'orange', 'violet', 'purple', 'black',
  'cyan', 'pink', 'yellow', 'brown', 'gray', 'grey', 'level', 'water', 'vector', 'axes', 'coords', 'normal',
]);

/**
 * Кириллица-двойник → латиница (только заглавные — строчные это слова),
 * имена точек, набранные строчными, — заглавными («mn» → «MN»).
 */
export function normalizeCommand(text) {
  return tightMeet(String(text || '')
    .replace(/[АВСЕНКМОРТХУ]/g, (c) => CYR_TO_LAT[c])
    .replace(/[₀-₉]/g, (c) => String('₀₁₂₃₄₅₆₇₈₉'.indexOf(c)))
    .replace(/\b[a-z][a-z0-9]*\b/g, (w) => (LATIN_WORDS.has(w) ? w : w.toUpperCase()))
    .replace(/∥/g, '||')
    .replace(/\s*\|\|\s*/g, '||') // «(P || AB)» → «(P||AB)»: ссылка на параллельную — одним словом
    .replace(/\s*⊥\s*/g, '⊥') // «M ⊥ (ABC)» → «M⊥(ABC)»
    // Ссылка «(M⊥AC в ABC)» — тоже одним словом: «(M⊥ACвABC)».
    .replace(/\(\s*([A-Z][0-9]*⊥(?:\([^()]*\)|[^()\s])+)\s+в\s+\(?([A-Z0-9]+)\)?\s*\)/g, '($1в$2)')
    .replace(/\(\s+/g, '(')
    .replace(/\s+\)/g, ')')
    .replace(/\s+/g, ' ')
    .trim());
}

/** Ссылка «(BC1D ∩ AB1C)» — одним словом; знак ∩ вне скобок (сама команда) не трогаем. */
function tightMeet(text) {
  if (!text.includes('∩')) return text;
  let depth = 0;
  let out = '';
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (c === '(') depth += 1;
    if (c === ')') depth -= 1;
    if (depth > 0 && c === ' ' && (text[i + 1] === '∩' || text[i - 1] === '∩')) continue;
    out += c;
  }
  return out;
}

/** «(BC1D∩AB1C)» → две плоскости текстом (в скобках); null — не такая запись. */
function splitMeet(tok) {
  const t = String(tok || '');
  if (!/^\(.*\)$/.test(t)) return null;
  const inner = t.slice(1, -1);
  let depth = 0;
  let at = -1;
  for (let i = 0; i < inner.length; i += 1) {
    if (inner[i] === '(') depth += 1;
    if (inner[i] === ')') depth -= 1;
    if (depth < 0) return null;
    if (inner[i] === '∩' && depth === 0) at = i;
  }
  if (at <= 0 || at >= inner.length - 1) return null;
  return [inner.slice(0, at), inner.slice(at + 1)].map((x) => (x.startsWith('(') ? x : `(${x})`));
}

// --- ссылка на прямую текстом -------------------------------------------------
//
// Прямая — пара точек («AB») или параллельная, построенная шагом: её пишем
// выражением «(P||AB)» — «прямая через P, параллельная AB» (вложенно:
// «(Q||(P||AB))»). Так точка на параллельной, пересечение с ней и след
// выгружаются в текст и читаются обратно. Перпендикуляр к плоскости,
// восставленный из её точки, — «(P⊥ABC)», перпендикуляр к прямой из её
// точки в плоскости — «(M⊥AC в ABC)».
//
// Плоскость — три и больше точек («ABC», «(ABC)») или перпендикулярная
// плоскость, построенная шагом: «(M⊥BD1)» — через M перпендикулярно BD1,
// «(AB⊥SCD)» — через AB перпендикулярно (SCD). Что за «⊥» — прямая или
// плоскость, — видно по сторонам: точка ⊥ плоскость = прямая, точка ⊥
// прямая = плоскость, прямая ⊥ плоскость = плоскость (refKind). Так же с
// параллельностью: «(P||AB)» — прямая, «(K||ABC)» и «(BD||AC1)» — плоскости.
// Линия пересечения плоскостей — «(BC1D∩AB1C)».

/** «(X⊥Y)» с этим ⊥ в начале; null — не такая запись. */
const PAR_TOK = /^\(((?:[A-Z][0-9]*)+)\|\|(.+)\)$/;
const PERP_TOK = /^\(((?:[A-Z][0-9]*)+)⊥(.+)\)$/;

/**
 * Что обозначает текст: прямую или плоскость.
 * @returns {'line' | 'plane' | null}
 */
export function refKind(tok) {
  const t = String(tok || '');
  if (splitMeet(t)) return 'line';
  const mp = PAR_TOK.exec(t);
  if (mp) {
    const head = splitNames(mp[1])?.length || 0;
    if (head === 2) return 'plane';
    return head === 1 && kindOf(mp[2]) !== 'plane' ? 'line' : head === 1 ? 'plane' : null;
  }
  const m = PERP_TOK.exec(t);
  if (m) {
    const head = splitNames(m[1])?.length || 0;
    if (head === 2) return 'plane';
    if (head !== 1) return null;
    // «(M⊥AC в ABC)» — прямая в плоскости.
    if (/^(?:(?:[A-Z][0-9]*){2}|\([^()]*\))в/.test(m[2])) return 'line';
    return kindOf(m[2]) === 'plane' ? 'line' : 'plane';
  }
  const n = splitNames(t)?.length || 0;
  if (n === 2) return 'line';
  return n >= 3 ? 'plane' : null;
}

/** Ссылка на плоскость → текст (имена — без скобок); null — не выражается. */
export function planeRefText(ref, opsById = {}) {
  // Основание тела вращения — по центру, всегда в скобках: «(O)».
  if (Array.isArray(ref)) return ref.length === 1 ? `(${ref[0]})` : ref.join('');
  const op = opsById[ref];
  if (op?.type === 'parPlane') {
    const base = op.from ? planeRefText(op.plane, opsById) : lineRefText(op.ref, opsById);
    const head = op.from || (Array.isArray(op.line) ? op.line.join('') : '');
    return base && head ? `(${head}||${base})` : null;
  }
  if (op?.type === 'sheet') return op.label ? `(${op.label})` : null;
  if (op?.type !== 'perpPlane') return null;
  if (op.from) {
    const base = lineRefText(op.ref, opsById);
    return base ? `(${op.from}⊥${base})` : null;
  }
  const pl = planeRefText(op.plane, opsById);
  return Array.isArray(op.line) && pl ? `(${op.line.join('')}⊥${pl})` : null;
}

/** Плоскость в скобках для команды: «(ABC)», «(M⊥BD1)». */
const planeTokText = (ref, opsById) => {
  const t = planeRefText(ref, opsById);
  if (!t) return null;
  return t.startsWith('(') ? t : `(${t})`;
};

/** Ссылка на прямую → текст; null — не выражается. */
export function lineRefText(ref, opsById = {}) {
  if (Array.isArray(ref)) return ref.length === 2 ? ref.join('') : null;
  const op = opsById[ref];
  if (op?.type === 'perp' && op.plane) {
    const pl = planeRefText(op.plane, opsById);
    return pl ? `(${op.from}⊥${pl})` : null;
  }
  if (op?.type === 'perp' && op.within) {
    const base = lineRefText(op.ref, opsById);
    const pl = planeRefText(op.within, opsById);
    return base && pl ? `(${op.from}⊥${base} в ${pl})` : null;
  }
  if (op?.type === 'planeLine') {
    const a = planeRefText(op.plane, opsById);
    const b = planeRefText(op.plane2, opsById);
    return a && b ? `(${a}∩${b})` : null;
  }
  if (op?.type !== 'parallel') return null;
  const base = lineRefText(op.ref, opsById);
  return base ? `(${op.through}||${base})` : null;
}

const sameLineRef = (a, b) => (Array.isArray(a) && Array.isArray(b)
  ? a.length === 2 && b.length === 2 && ((a[0] === b[0] && a[1] === b[1]) || (a[0] === b[1] && a[1] === b[0]))
  : a === b);

const sameNameSet = (a, b) => a.length === b.length && [...a].sort().join(' ') === [...b].sort().join(' ');

const samePlaneRef = (a, b) => (Array.isArray(a) && Array.isArray(b) ? sameNameSet(a, b) : a === b);

/**
 * Текст плоскости → имена точек или id шага «перпендикулярная плоскость».
 * @param what — текст ошибки, если это не плоскость
 */
export function parsePlaneRef(tok, model, what = 'Плоскость — три точки: «(ABC)»') {
  const t = String(tok || '');
  if (GREEK_PLANE_RE.test(t)) {
    const letter = t.replace(/[()]/g, '');
    const op = Object.values(model?.opsById || {}).find((o) => o.type === 'sheet' && o.label === letter && model.planes?.[o.id]);
    if (!op) throw new Error(`Нет плоскости ${letter} — сначала «лист ${letter} …»`);
    return op.id;
  }
  const mk = PAR_TOK.exec(t);
  if (mk && refKind(t) === 'plane') {
    const head = splitNames(mk[1]);
    const ops = Object.values(model?.opsById || {}).filter((o) => o.type === 'parPlane' && model.planes?.[o.id]);
    let op;
    if (head.length === 1) {
      const pl = parsePlaneRef(mk[2], model, what);
      op = ops.find((o) => o.from === head[0] && samePlaneRef(o.plane, pl));
    } else {
      const ref = parseLineRef(mk[2], model);
      op = ops.find((o) => sameLineRef(o.line, head) && sameLineRef(o.ref, ref));
    }
    if (!op) throw new Error(`Нет плоскости через ${head.map(prettyName).join('')} ∥ ${mk[2]} — сначала «сечение ${head.join('')} || ${mk[2]}»`);
    return op.id;
  }
  const m = PERP_TOK.exec(t);
  if (m && refKind(t) === 'plane') {
    const head = splitNames(m[1]);
    const ops = Object.values(model?.opsById || {}).filter((o) => o.type === 'perpPlane' && model.planes?.[o.id]);
    let op;
    if (head.length === 1) {
      const ref = parseLineRef(m[2], model, what);
      op = ops.find((o) => o.from === head[0] && sameLineRef(o.ref, ref));
      if (!op) throw new Error(`Нет плоскости через ${prettyName(head[0])} ⊥ ${m[2]} — сначала «сечение ${head[0]} ⊥ ${m[2]}»`);
    } else {
      const pl = parsePlaneRef(m[2], model, what);
      op = ops.find((o) => sameLineRef(o.line, head) && samePlaneRef(o.plane, pl));
      if (!op) throw new Error(`Нет плоскости через ${head.map(prettyName).join('')} ⊥ ${m[2]} — сначала «плоскость ${head.join('')} ⊥ ${/^\(/.test(m[2]) ? m[2] : `(${m[2]})`}»`);
    }
    return op.id;
  }
  const n = PERP_TOK.test(t) || mk || splitMeet(t) ? null : splitNames(t);
  // «(O)» — плоскость основания тела вращения (окружности с центром O)
  if (n?.length === 1 && /^\(.+\)$/.test(t) && circlePlane(model?.body, n[0])) return n;
  if (!n || n.length < 3) throw new Error(what);
  return n;
}

/** Текст ссылки на прямую → пара имён или id шага («параллельная», «перпендикуляр к плоскости»). */
export function parseLineRef(tok, model, what = 'Прямая — две точки: «AB» или параллельная «(P||AB)»') {
  const t = String(tok || '');
  const meet = splitMeet(t);
  if (meet) {
    const [a, b] = meet.map((x) => parsePlaneRef(x, model));
    const op = Object.values(model?.opsById || {}).find((o) => o.type === 'planeLine' && model.lines.some((l) => l.id === o.id)
      && ((samePlaneRef(o.plane, a) && samePlaneRef(o.plane2, b)) || (samePlaneRef(o.plane, b) && samePlaneRef(o.plane2, a))));
    if (!op) throw new Error(`Нет линии пересечения ${t} — сначала «прямая ${meet[0]} ∩ ${meet[1]}»`);
    return op.id;
  }
  const mw = /^\(([A-Z][0-9]*)⊥(.+)в\(?((?:[A-Z][0-9]*){3,})\)?\)$/.exec(t);
  if (mw) {
    const base = parseLineRef(mw[2], model, what);
    const within = splitNames(mw[3]);
    const op = Object.values(model?.opsById || {}).find((o) => o.type === 'perp' && o.within && o.from === mw[1]
      && sameLineRef(o.ref, base) && sameNameSet(o.within, within) && model.lines.some((l) => l.id === o.id));
    if (!op) {
      const bt = Array.isArray(base) ? base.join('') : mw[2];
      throw new Error(`Нет перпендикуляра к ${bt} через ${prettyName(mw[1])} в (${within.map(prettyName).join('')}) — сначала «${mw[1]} ⊥ ${bt} в ${within.join('')}»`);
    }
    return op.id;
  }
  const mp = PERP_TOK.exec(t);
  if (mp && refKind(t) === 'line' && splitNames(mp[1]).length === 1) {
    // Прямая есть только у восставленного перпендикуляра (точка в плоскости);
    // опущенный — обычный отрезок «MH».
    const plane = parsePlaneRef(mp[2], model);
    const op = Object.values(model?.opsById || {}).find((o) => o.type === 'perp' && o.plane && o.from === mp[1]
      && samePlaneRef(o.plane, plane) && model.lines.some((l) => l.id === o.id && l.ref === o.id));
    if (!op) {
      const pt = Array.isArray(plane) ? `(${plane.join('')})` : mp[2];
      throw new Error(`Нет перпендикуляра через ${prettyName(mp[1])} к ${pt} — сначала «${mp[1]} ⊥ ${pt}»`);
    }
    return op.id;
  }
  if ((mp || PAR_TOK.test(t)) && refKind(t) === 'plane') throw new Error(`${t} — это плоскость, а нужна прямая`);
  if (!t.includes('||')) {
    const n = splitNames(t);
    if (!n || n.length !== 2) throw new Error(what);
    return n;
  }
  const m = /^\(([A-Z][0-9]*)\|\|(.+)\)$/.exec(t);
  if (!m) throw new Error('Параллельная прямая пишется так: «(P||AB)» — через P параллельно AB');
  const base = parseLineRef(m[2], model, what);
  const op = Object.values(model?.opsById || {}).find((o) => o.type === 'parallel' && o.through === m[1] && sameLineRef(o.ref, base));
  if (!op) {
    const bt = Array.isArray(base) ? base.map(prettyName).join('') : m[2];
    throw new Error(`Нет прямой через ${prettyName(m[1])} ∥ ${bt} — сначала «прямая ${m[1]} || ${Array.isArray(base) ? base.join('') : m[2]}»`);
  }
  return op.id;
}

/** Плоскость в команде: «(ABC)», три и больше точек или «(M⊥BD1)» (но не «(P||AB)»). */
const isPlaneTok = (t) => refKind(t) === 'plane' || /^\((?:[A-Z][0-9]*)+\)$/.test(String(t)) || GREEK_PLANE_RE.test(String(t));

/** Прямая или плоскость — с учётом «(α)» и «(O)», которых refKind не различает. */
function kindOf(t) {
  return refKind(t) || (isPlaneTok(t) ? 'plane' : null);
}

/** «α», «(α)» — плоскость-лист по подписи. */
const GREEK_PLANE_RE = /^\(?[α-ωΑ-Ω]\)?$/;

/** Имя точки, набранное как угодно («м», «m1», «К») → «M», «M1», «K». */
export function normalizePointName(text) {
  return String(text || '')
    .trim()
    .toUpperCase()
    .replace(/[АВСЕНКМОРТХУ]/g, (c) => CYR_TO_LAT[c])
    .replace(/[₀-₉]/g, (c) => String('₀₁₂₃₄₅₆₇₈₉'.indexOf(c)));
}

/** «AA1C1C» → ['A','A1','C1','C']; null, если это не список имён. */
export function splitNames(s) {
  const str = String(s || '').replace(/[()]/g, '');
  if (!/^(?:[A-Z][0-9]*)+$/.test(str)) return null;
  return str.match(/[A-Z][0-9]*/g);
}

/** Положение точки на отрезке: «1:2», «1/3», «0,25», «середина». */
export function parsePosition(raw) {
  const s = String(raw || '').trim().toLowerCase().replace(',', '.');
  if (!s || /^(середина|сер|mid|midpoint|½)$/.test(s)) return { t: 0.5, ratio: [1, 1] };
  let m = /^(-?\d+(?:\.\d+)?)\s*:\s*(\d+(?:\.\d+)?)$/.exec(s);
  if (m) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    if (a + b === 0) return null;
    return { t: a / (a + b), ratio: [a, b] };
  }
  m = /^(-?\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/.exec(s);
  if (m) {
    const b = Number(m[2]);
    return b ? { t: Number(m[1]) / b } : null;
  }
  m = /^(?:t\s*=\s*)?(-?\d+(?:\.\d+)?)$/.exec(s);
  if (m) return { t: Number(m[1]) };
  return null;
}

// Подпись угла словом → буква: «альфа», «alpha», «\\alpha» → α.
const GREEK = {
  альфа: 'α', alpha: 'α', бета: 'β', beta: 'β', гамма: 'γ', gamma: 'γ', дельта: 'δ', delta: 'δ',
  фи: 'φ', phi: 'φ', varphi: 'φ', тета: 'θ', theta: 'θ', пси: 'ψ', psi: 'ψ', омега: 'ω', omega: 'ω',
  эпсилон: 'ε', epsilon: 'ε', varepsilon: 'ε',
};

/** Подпись угла: греческое слово → буква, остальное — как написано. */
export function angleLabelText(raw) {
  return String(raw || '').trim().split(/\s+/)
    .map((w) => GREEK[w.replace(/^\\/, '').toLowerCase()] || w).join(' ');
}

/** Ссылки в скобках — одним словом: «(M ⊥ AC в ABC)» → «(M⊥ACвABC)»; остальной текст как есть. */
function tightGroups(text) {
  let depth = 0;
  let from = 0;
  let out = '';
  for (let i = 0; i < text.length; i += 1) {
    if (text[i] === '(' && depth++ === 0) { out += text.slice(from, i); from = i; }
    if (text[i] === ')' && depth > 0 && --depth === 0) {
      const g = text.slice(from, i + 1);
      out += /[|⊥∥∩]/.test(g) ? normalizeCommand(g) : g;
      from = i + 1;
    }
  }
  return out + text.slice(from);
}

/**
 * «угол ABC α», «∠ABC 2 дуги», «угол между AB и CD φ» — отметка угла
 * (шаг angleMark). Разбирается по исходному тексту: подпись («alpha»,
 * «x») нормализация превратила бы в имена точек. null — это не отметка
 * (например, угол между прямой и плоскостью «угол SA (ABC)»).
 */
function parseAngleMark(text, model) {
  const m = /^\s*(двугранный\s+)?(?:угол|∠|angle)\s*(.*)$/i.exec(String(text || ''));
  if (!m) return null;
  let rest = ` ${tightGroups(m[2])} `;
  // Имена новых точек — в конце: «… основание O след X», «… вершина H начало M конец K».
  const given = {};
  for (;;) {
    const nm = /\s(основание|след|вершина|начало|конец)\s+(\S+)\s*$/i.exec(rest);
    const one = nm && splitNames(normalizeCommand(nm[2]));
    if (one?.length !== 1) break;
    given[nm[1].toLowerCase()] = one[0];
    rest = `${rest.slice(0, nm.index)} `;
  }
  let arcs = 1;
  const am = /\s([1-3])\s*(?:дуг[а-яё]*|arcs?)(?=\s)/i.exec(rest);
  if (am) { arcs = Number(am[1]); rest = rest.replace(am[0], ' '); }
  const words = rest.trim().split(/\s+/).filter((w) => w && !/^(между|при|прям[а-яё]*|плоскост[а-яё]*|ребр[а-яё]*|и|and|between)$/i.test(w));
  const refs = [];
  const label = [];
  for (const w of words) {
    const isWord = GREEK[w.replace(/^\\/, '').toLowerCase()] || /^\\/.test(w);
    const t = normalizeCommand(w);
    if (!isWord && (/^[A-Za-zА-Яа-яЁё0-9₀-₉()|⊥∩]+$/.test(w) || /^\(.*[|⊥∩].*\)$|^\([α-ωΑ-Ω]\)$/.test(t))
      && (splitNames(t) || /^\(.*\)$/.test(t))) refs.push(t);
    else label.push(w);
  }
  let op = null;
  const kinds = refs.map(kindOf);
  const dihedral = (spec) => {
    const d = makeDihedralOp(model, spec, newOpId());
    if (given.вершина) d.at = given.вершина;
    if (given.начало) d.name = given.начало;
    if (given.конец) d.foot = given.конец;
    return d;
  };
  if (m[1] && refs.length === 1) {
    const n = splitNames(refs[0]);
    if (n?.length === 2) op = dihedral({ edge: n });
    else if (n?.length === 4) op = dihedral({ pts: n });
    else throw new Error('Двугранный угол: «двугранный угол AB» (при ребре), «двугранный угол SABC» (ребро AB) или «двугранный угол (SAB) (ABC)»');
  } else if (refs.length === 2 && kinds.every((k) => k === 'plane')) {
    op = dihedral({ plane: parsePlaneRef(refs[0], model), plane2: parsePlaneRef(refs[1], model) });
  } else if (m[1]) {
    throw new Error('Двугранный угол: «двугранный угол AB» (при ребре), «двугранный угол SABC» (ребро AB) или «двугранный угол (SAB) (ABC)»');
  } else if (refs.length === 2 && kinds.includes('line') && kinds.includes('plane')) {
    const [l, p] = kinds[0] === 'line' ? refs : [refs[1], refs[0]];
    op = makeAngleOp(model, parseLineRef(l, model, 'Угол между прямой и плоскостью: «угол SA (ABC)»'), parsePlaneRef(p, model), newOpId());
    if (given.основание) op.foot = given.основание;
    if (given.след) op.at = given.след;
  } else if (refs.length === 1 && !/[()]/.test(refs[0]) && splitNames(refs[0])?.length === 3) {
    op = { id: newOpId(), type: 'angleMark', pts: splitNames(refs[0]) };
  } else if (refs.length === 2 && refKind(refs[0]) === 'line' && refKind(refs[1]) === 'line') {
    const what = 'Угол между прямыми: «угол AB CD»';
    op = { id: newOpId(), type: 'angleMark', l1: parseLineRef(refs[0], model, what), l2: parseLineRef(refs[1], model, what) };
  }
  if (!op) return null;
  if (label.length) op.label = angleLabelText(label.join(' '));
  if (arcs > 1) op.arcs = arcs;
  return op;
}

/**
 * Подпись длины словом → как на рисунке: «\\sqrt{17}», «sqrt17», «корень 17»
 * → «√17», «\\pi» → «π», «\\frac{a}{2}» → «a/2».
 */
export function lengthLabelText(raw) {
  // LaTeX остаётся LaTeX'ом (\frac — дробью столбиком, utils/drawingLabel);
  // словами набранное — в знаки: «корень из 17» → √17, «пи» → π.
  return String(raw || '').trim()
    .replace(/\$/g, '')
    .replace(/(?<!\\)sqrt\s*\{([^{}]*)\}/gi, '√$1')
    .replace(/\\sqrt\s*\{([^{}]*)\}/g, (m, x) => (/^[0-9A-Za-z.,]+$/.test(x) ? `√${x}` : m))
    .replace(/(?<!\\)sqrt\s*\(([^()]*)\)/gi, '√$1')
    .replace(/(?<![\\A-Za-z])sqrt\s*/gi, '√')
    .replace(/корень\s+(?:из\s+)?/gi, '√')
    .replace(/\\pi\b(?!\s*\{)|(?<![A-Za-zА-Яа-яЁё])пи(?![А-Яа-яЁё])/g, 'π')
    .replace(/\\cdot/g, '·')
    .replace(/\s+/g, ' ')
    .slice(0, 80);
}

/**
 * «подпись AB 4», «длина SO h», «AB = 4√2» — подпись длины у отрезка;
 * «стрелка AA1 h», «размер AW h» — размерной стрелкой рядом. Разбирается по
 * исходному тексту: подпись («h», «a√3») нормализация сделала бы именами.
 * null — это не подпись.
 */
function parseLengthMark(text) {
  const src = String(text || '');
  let m = /^\s*(подпись|подписать|длина|размер|стрелка|label|length|dim)\s+(\S+)\s+(.+)$/i.exec(src);
  let ref = null;
  let label = '';
  let dim = false;
  if (m) {
    ref = splitNames(normalizeCommand(m[2]).replace(/^\|(.*)\|$/, '$1'));
    if (!ref || ref.length !== 2) throw new Error('Подпись ставится у отрезка из двух точек: «подпись AB 4»');
    label = m[3];
    dim = /^(размер|стрелка|dim)$/i.test(m[1]);
  } else {
    m = /^\s*\|?([A-Za-zА-Яа-яЁё][0-9₀-₉]*[A-Za-zА-Яа-яЁё][0-9₀-₉]*)\|?\s*=\s*(.+)$/.exec(src);
    if (!m || /[∩×⊥]|\|\||середин|mid|пересеч|перпенд/i.test(m[2])) return null;
    ref = splitNames(normalizeCommand(m[1]));
    if (!ref || ref.length !== 2) return null;
    label = m[2];
  }
  const t = lengthLabelText(label);
  if (!t) throw new Error('Нет подписи: «подпись AB 4»');
  const op = { id: newOpId(), type: 'lengthMark', ref, text: t };
  if (dim) op.dim = true;
  return op;
}

/**
 * «текст (1; 2; 3) \frac{a}{2}», «текст у M h», «надпись у S вершина» —
 * надпись на чертеже: в точке пространства (z — вверх) или рядом с точкой.
 * Текст — как в формулах (LaTeX: дробь, корень, индексы; доллары не нужны).
 * Разбирается по исходному тексту. null — это не надпись.
 */
function parseText(text) {
  const mm = /^\s*(?:текст|надпись|text|label)\s+(.+)$/i.exec(String(text || ''));
  if (!mm) return null;
  const rest = mm[1].replace(/−/g, '-').trim();
  const NUMS = '(-?\\d+(?:[.,]\\d+)?)';
  let r = new RegExp(`^\\(\\s*${NUMS}\\s*[;\\s]\\s*${NUMS}\\s*[;\\s]\\s*${NUMS}\\s*\\)\\s+(.+)$`).exec(rest);
  if (r) {
    return { id: newOpId(), type: 'text', at: [r[1], r[2], r[3]].map((x) => Number(x.replace(',', '.'))), text: r[4].trim() };
  }
  r = /^(?:у|около|возле|near|at)\s+(\S+)\s+(.+)$/i.exec(rest);
  if (r) {
    const n = splitNames(normalizeCommand(r[1]));
    if (!n || n.length !== 1) throw new Error('Надпись у точки: «текст у M h»');
    return { id: newOpId(), type: 'text', near: n[0], text: r[2].trim() };
  }
  throw new Error('Надпись: «текст у M h» (рядом с точкой) или «текст (0; 0; 3) \\frac{a}{2}» (в точке пространства)');
}

/**
 * «лист α ABC», «лист β через M 10 6», «лист z=0» — плоскость-лист. Подпись
 * (α, «альфа») разбирается по исходному тексту.
 */
function parseSheet(text) {
  const mm = /^\s*(?:лист|sheet)\s+(.+)$/i.exec(String(text || ''));
  if (!mm) return null;
  let words = mm[1].trim().split(/\s+/);
  const op = { id: newOpId(), type: 'sheet' };
  const first = words[0];
  if (first && !splitNames(normalizeCommand(first)) && !/^(через|z=)/i.test(first) && !/^-?\d/.test(first)) {
    op.label = angleLabelText(first).slice(0, 4);
    words = words.slice(1);
  }
  const nums = [];
  while (words.length && /^\d+(?:[.,]\d+)?$/.test(words[words.length - 1])) nums.unshift(Number(words.pop().replace(',', '.')));
  if (nums.length === 2) op.size = nums;
  else if (nums.length) words.push(...nums.map(String));
  const rest = words.join(' ');
  let r = /^через\s+(\S+)$/i.exec(rest);
  if (r) {
    const n = splitNames(normalizeCommand(r[1]));
    if (!n || n.length !== 1) throw new Error('Горизонтальный лист через точку: «лист α через M»');
    op.through = n[0];
    return op;
  }
  r = /^z\s*=\s*(-?\d+(?:[.,]\d+)?)$/i.exec(rest);
  if (r) { op.z = Number(r[1].replace(',', '.')); return op; }
  const n = splitNames(normalizeCommand(rest));
  if (!n || n.length < 3) throw new Error('Лист: «лист α ABC» (через три точки), «лист α через M» (горизонтально) или «лист α z=0»');
  op.pts = n;
  return op;
}

const OP_RE = '(?:∩|×|\\^|(?<![A-Za-z0-9])[xх](?![A-Za-z0-9])|пересеч[а-яё]*(?:\\s+с)?)';
const circleStepIds = (opsById = {}) => Object.keys(opsById).filter((id) => opsById[id].type === 'circle');

function circleRefText(ref, opsById, pointName = (name) => name) {
  if (Array.isArray(ref)) return `окр(${pointName(ref[0])})`;
  const index = circleStepIds(opsById).indexOf(ref);
  return index < 0 ? '' : `окр(#${index + 1})`;
}

/**
 * Разбирает команду в операцию.
 * @returns {{ op } | { action: 'undo' } | { action: 'rename', from, to }
 *   | { action: 'color', names, lines?, segments?, planes?, color }
 *   | { action: 'measure', measure } | { error }}
 */
export function parseCommand(text, model) {
  const src = normalizeCommand(text);
  if (!src) return { error: 'Пустая команда' };
  const low = src.toLowerCase();
  const auto = (name) => name || nextFreeName(model);
  const need = (names, n, what) => {
    if (!names || names.length !== n) throw new Error(what);
    return names;
  };

  try {
    if (/^(отмена|отменить|undo|назад)$/.test(low)) return { action: 'undo' };

    if (/^(?:окружность|oкружность|circle)(?:\s|$)/i.test(src)) {
      const args = src.replace(/^\S+\s*/, '');
      const id = newOpId();
      const through = /^с центром ([A-Z][0-9]*) через ([A-Z][0-9]*)(?: в плоскости (\S+))?$/i.exec(args);
      if (through) {
        const [, center, point, planeText] = through;
        const plane = planeText && need(splitNames(planeText), 3, 'Укажите три точки плоскости окружности');
        return { op: { id, type: 'circle', center, through: point, ...(plane ? { plane } : {}) } };
      }
      const radius = /^с центром ([A-Z][0-9]*) радиуса (.+)$/i.exec(args);
      if (radius) return { op: { id, type: 'circle', center: radius[1], radius: radius[2].toLowerCase() } };
      const pts = need(splitNames(args), 3, 'Окружность: «окружность ABC» или «окружность с центром O через A»');
      return { op: { id, type: 'circle', pts } };
    }

    // «измерить AB», «измерить ABC», «измерить AB CD» — не шаг: измерение видит
    // только учитель (utils/stereo/measure.js).
    let m = /^(?:измерить|измерь|measure)\s+(.+)$/i.exec(src);
    if (m) return { action: 'measure', measure: parseMeasure(m[1], model) };

    // «скрыть тело 2», «показать тело 2» — номера в порядке задания тел.
    m = /^(скрыть|спрятать|hide|показать|show)\s+(?:тело|body)(?:\s+(.+))?$/i.exec(src);
    if (m) {
      if (!/^[1-9]\d*$/.test(m[2] || '')) throw new Error('Укажите номер тела: «скрыть тело 2»');
      return { action: 'hide', bodyPart: Number(m[2]) - 1, hidden: /^(скрыть|спрятать|hide)$/i.test(m[1]) };
    }

    // «скрыть прямую AB», «скрыть отрезки AM, BK», «показать отрезок AM».
    m = /^(скрыть|спрятать|hide|показать|show)\s+(прям|отрез|лини|line|seg)[а-яёa-z]*\s+(.+)$/i.exec(src);
    if (m) {
      const hidden = /^(скрыть|спрятать|hide)$/i.test(m[1]);
      const isSeg = /^(отрез|seg)/i.test(m[2]);
      const pairs = m[3].split(/[\s,;]+/).filter(Boolean).map(splitNames);
      if (!pairs.length || pairs.some((n) => !n || n.length !== 2)) {
        throw new Error(isSeg ? 'Отрезок — двумя точками: «скрыть отрезок AM»' : 'Прямая — двумя точками: «скрыть прямую AB»');
      }
      return { action: 'hide', names: [], hidden, ...(isSeg ? { segments: pairs } : { lines: pairs }) };
    }

    // «скрыть M, N», «показать M», «показать все» — оформление, не шаг.
    m = /^(скрыть|спрятать|hide|показать|show)\s+(?:точк[а-яё]*\s+)?(.+)$/i.exec(src);
    if (m) {
      const hidden = /^(скрыть|спрятать|hide)$/i.test(m[1]);
      if (!hidden && /^(вс[её]|all)$/i.test(m[2].trim())) return { action: 'hide', names: 'all', hidden: false };
      const groups = m[2].split(/[\s,;]+/).filter(Boolean).map(splitNames);
      if (!groups.length || groups.some((g) => !g)) throw new Error('Скрыть точки: «скрыть M» или «скрыть M, N»; вернуть — «показать M»');
      return { action: 'hide', names: groups.flat(), hidden };
    }

    // «подпись AB 4», «AB = 4», «стрелка AA1 h» — по исходному тексту.
    const lengthMark = parseLengthMark(text);
    if (lengthMark) return { op: lengthMark };

    // «текст у M h», «текст (0; 0; 3) a» — надпись (по исходному тексту).
    const textOp = parseText(text);
    if (textOp) return { op: textOp };

    // «A = (0; 0; 0)», «точка A (0 0 0)» — точка по координатам (z — вверх).
    m = /^(?:точка\s+)?([A-Z][0-9]*)\s*=?\s*\(\s*(-?\d+(?:[.,]\d+)?)\s*[;\s]\s*(-?\d+(?:[.,]\d+)?)\s*[;\s]\s*(-?\d+(?:[.,]\d+)?)\s*\)$/.exec(src);
    if (m) {
      return { op: { id: newOpId(), type: 'freePoint', name: m[1], at: [m[2], m[3], m[4]].map((x) => Number(x.replace(',', '.'))) } };
    }

    // «K на поверхности O 30 0,5» (боковая: угол, доля высоты), «K в круге
    // O1 30 0,5» (основание: угол, доля радиуса), «K на сфере O 30 45»
    // (долгота, широта) — точка на теле вращения.
    m = /^(?:точка\s+)?(?:([A-Z][0-9]*)\s+)?(на\s+(?:боковой\s+)?поверхност[а-яё]*|в\s+круге|на\s+сфере|на\s+шаре)\s+([A-Z][0-9]*)\s+(-?\d+(?:[.,]\d+)?)°?\s+(-?\d+(?:[.,]\d+)?)°?$/i.exec(src);
    if (m) {
      const surface = /круг/i.test(m[2]) ? 'disk' : /сфер|шар/i.test(m[2]) ? 'sphere' : 'side';
      const v = Number(m[5].replace(',', '.'));
      const op = { id: newOpId(), type: 'pointOnBody', name: auto(m[1]), surface, center: m[3], angle: Number(m[4].replace(',', '.')) };
      if (surface === 'side') op.t = v; else if (surface === 'disk') op.rho = v; else op.lat = v;
      return { op };
    }

    // «K на окружности O 120» — точка окружности тела вращения по углу.
    m = /^(?:точка\s+)?(?:([A-Z][0-9]*)\s+)?на\s+окружност[а-яё]*\s+(?:с\s+центром\s+)?([A-Z][0-9]*)\s+(-?\d+(?:[.,]\d+)?)\s*°?$/i.exec(src);
    if (m) {
      return { op: { id: newOpId(), type: 'pointOnCircle', name: auto(m[1]), center: m[2], angle: Number(m[3].replace(',', '.')) } };
    }

    // «лист α ABC», «лист α через M», «лист α z=0» (+ «10 6» — размер).
    const sheet = parseSheet(text);
    if (sheet) return { op: sheet };

    m = /^(?:переименовать|rename)\s+([A-Z][0-9]*)\s+(?:в\s+)?([A-Z][0-9]*)$/.exec(src);
    if (m) return { action: 'rename', from: m[1], to: m[2] };

    // «цвет сечения MNB зелёный», «цвет плоскостей MNB, KLP …» — заливка и
    // контур сечения/плоскости через эти точки.
    m = /^(?:цвет|color)\s+(?:сечен|плоск|закраск|гран|plane|section|face)[а-яёa-z]*\s+(.+?)\s+(\S+)$/i.exec(src);
    if (m) {
      const groups = m[1].split(/[\s,;]+/).filter(Boolean)
        .map((t) => (/[|⊥]/.test(t) ? parsePlaneRef(t, model) : splitNames(t)));
      if (!groups.length || groups.some((n) => !n || (Array.isArray(n) && n.length < 3))) {
        throw new Error('Сечение — тремя точками: «цвет сечения MNB зелёный»');
      }
      const color = colorKeyFromWord(m[2]);
      if (color == null) throw new Error(`Цвета: ${COLOR_WORDS}; «нет» — снять`);
      return { action: 'color', names: [], planes: groups, color };
    }

    // «цвет прямой AB красный» — прямая целиком (с продолжениями);
    // «цвет отрезка AM синий», «цвет отрезков AM, BK …» — только кусок.
    m = /^(?:цвет|color)\s+(прям|отрез|лини|line|seg)[а-яёa-z]*\s+(.+?)\s+(\S+)$/i.exec(src);
    if (m) {
      const isSeg = /^(отрез|seg)/i.test(m[1]);
      const pairs = m[2].split(/[\s,;]+/).filter(Boolean).map(splitNames);
      if (!pairs.length || pairs.some((n) => !n || n.length !== 2)) {
        throw new Error(isSeg ? 'Отрезок — двумя точками: «цвет отрезка AM красный»' : 'Прямая — двумя точками: «цвет прямой AB красный»');
      }
      const color = colorKeyFromWord(m[3]);
      if (color == null) throw new Error(`Цвета: ${COLOR_WORDS}; «нет» — снять`);
      return isSeg
        ? { action: 'color', names: [], segments: pairs, color }
        : { action: 'color', names: [], lines: pairs, color };
    }

    // «цвет MNB красный» — выделить точки (оформление, не шаг); «… нет» — снять.
    m = /^(?:цвет|color)\s+(?:точ[а-яё]*\s+)?(\S+)\s+(\S+)$/i.exec(src);
    if (m) {
      const names = splitNames(m[1]);
      if (!names) throw new Error('Цвет: «цвет MNB красный»');
      const color = colorKeyFromWord(m[2]);
      if (color == null) throw new Error(`Цвета: ${COLOR_WORDS}; «нет» — снять`);
      return { action: 'color', names, color };
    }

    // «середина AB», «K = середина AB» — точка посередине двух точек.
    m = /^(?:([A-Z][0-9]*)\s*=\s*)?(?:середина|mid(?:point)?)\s+(?:отрезка\s+)?(\S+)$/i.exec(src);
    if (m) {
      const n = need(splitNames(m[2]), 2, 'Середина — двух точек: «середина AB»');
      return { op: { id: newOpId(), type: 'pointOnLine', name: auto(m[1]), ref: n, t: 0.5, ratio: [1, 1] } };
    }

    m = /^(?:отрезок|seg(?:ment)?)\s+(\S+)$/i.exec(src);
    if (m) {
      const n = need(splitNames(m[1]), 2, 'Отрезок задаётся двумя точками: «отрезок MN»');
      return { op: { id: newOpId(), type: 'segment', ref: n } };
    }

    // «A2 = симметрия A относительно O | AB | (ABC)»
    m = /^(?:([A-Z][0-9]*)\s*=\s*)?(?:симметри[яи]|отражение)\s+(?:точки\s+)?([A-Z][0-9]*)\s+(?:относительно|в)\s+(точки\s+|прямой\s+|плоскости\s+|центра\s+)?(\S+)$/i.exec(src)
      || /^([A-Z][0-9]*)\s+симметричн[аоы]\s+(?:точке\s+)?([A-Z][0-9]*)\s+(?:относительно)\s+(точки\s+|прямой\s+|плоскости\s+|центра\s+)?(\S+)$/i.exec(src);
    if (m) {
      const op = { id: newOpId(), type: 'image', name: auto(m[1]), of: m[2] };
      const names = splitNames(m[4]);
      const word = (m[3] || '').toLowerCase();
      if (names?.length === 1) op.center = names[0];
      else if (!/^плоск/.test(word) && !isPlaneTok(m[4]) && (names?.length === 2 || /\|\||⊥|∩/.test(m[4]))) {
        op.ref = parseLineRef(m[4], model);
      } else op.plane = parsePlaneRef(m[4], model, 'Симметрия: «A2 = симметрия A относительно O», «… AB», «… (ABC)»');
      return { op };
    }

    // «X = перенос A на BC», «X = перенос A на 1/2 AB + AD»
    m = /^(?:([A-Z][0-9]*)\s*=\s*)?(?:параллельный\s+)?перенос\s+(?:точки\s+)?([A-Z][0-9]*)\s+на\s+(?:вектор\s+)?(.+)$/i.exec(src);
    if (m) {
      const by = parseVectorTerms(m[3]);
      if (!by) throw new Error('Перенос точки на вектор: «X = перенос A на BC», «X = перенос A на 1/2 AB + AD»');
      return { op: { id: newOpId(), type: 'image', name: auto(m[1]), of: m[2], by } };
    }

    // «вектор AB + AD», «вектор 1/2 AB - AD из C» — перенос конца и стрелка (expand.js)
    m = /^(?:([A-Z][0-9]*)\s*=\s*)?(?:вектор|vector)\s+(.+?)(?:\s+(?:из|от)\s+(?:точки\s+)?([A-Z][0-9]*))?$/i.exec(src);
    if (m && (m[1] || m[3] || splitNames(m[2])?.length !== 2)) {
      const by = parseVectorTerms(m[2]);
      if (!by) throw new Error('Сумма векторов: «вектор AB + AD», «вектор AB - AD», «вектор 1/2 AB + 2/3 AD из C»');
      return { op: { id: newOpId(), type: 'vectorSum', by, ...(m[1] ? { name: m[1] } : {}), ...(m[3] ? { from: m[3] } : {}) } };
    }

    m = /^(?:вектор|vector)\s+(\S+)$/i.exec(src);
    if (m) {
      const n = need(splitNames(m[1]), 2, 'Вектор — начало и конец: «вектор AB»');
      return { op: { id: newOpId(), type: 'vector', ref: n } };
    }

    // «оси A» — по рёбрам прямого угла при вершине A; «оси A B D A1» — начало и
    // точки на осях x, y, z; «оси O» — вправо, вглубь и вверх.
    m = /^(?:[оo]си|axes)(?:\s+координат)?(?:\s+(?:из|в)(?:\s+точк[а-яё]*)?)?(?:\s+(.+))?$/i.exec(src);
    if (m) {
      const n = splitNames((m[1] || '').replace(/[\s,;]+/g, ''));
      if (n?.length !== 1 && n?.length !== 4) {
        throw new Error('Оси: «оси A» (из вершины прямого угла или любой точки) или «оси A B D A1» — начало и точки на осях x, y, z');
      }
      const pts = n.length === 4 ? n.slice(1) : axesFromVertex(model, n[0]);
      return { op: { id: newOpId(), type: 'axes', center: n[0], ...(pts ? { pts } : {}) } };
    }

    // «координаты C1, M», «координаты всех», «уравнение (A1BD)», «нормаль
    // (A1BD) из B» — в последней системе координат или «… в системе A».
    m = /^(координат[а-яё]*|coords|уравнени[ея]|нормаль|normal)\s+(.+)$/i.exec(src);
    if (m) {
      const { rest, frame } = splitFrame(m[2], model);
      const sys = frame ? { frame } : {};
      if (/^(координат|coords)/i.test(m[1])) {
        const vec = /^вектор[а-яё]*(?:\s+(.*))?$/i.exec(rest);
        if (vec) {
          const pair = need(splitNames((vec[1] || '').trim()), 2, 'Координаты вектора: начало и конец — «координаты вектора AC1»');
          return { op: { id: newOpId(), type: 'vecCoords', ref: pair, ...sys } };
        }
        const arg = rest.replace(/^точ[а-яё]*\s+/i, '').trim();
        if (/^(вс[её]х?|all)(\s+точ[а-яё]*)?$/i.test(arg)) return { op: { id: newOpId(), type: 'coords', all: true, ...sys } };
        const groups = arg.split(/[\s,;]+/).filter(Boolean).map(splitNames);
        if (!groups.length || groups.some((g) => !g)) throw new Error('Координаты: «координаты C1», «координаты C1, M» или «координаты всех»');
        return { op: { id: newOpId(), type: 'coords', pts: groups.flat(), ...sys } };
      }
      const isNormal = /^(норм|norm)/i.test(m[1]);
      const what = isNormal ? 'Нормаль: «нормаль (A1BD)» или «нормаль (A1BD) из B»' : 'Уравнение плоскости: «уравнение (A1BD)»';
      const from = isNormal ? /^(.+?)\s+из\s+(?:точки\s+)?([A-Z][0-9]*)$/i.exec(rest) : null;
      const tok = (from ? from[1] : rest).replace(/^(?:к\s+)?(?:(?:плоскост|сечени|гран)[а-яё]*\s+)?/i, '').trim();
      return {
        op: {
          id: newOpId(), type: isNormal ? 'normal' : 'planeEq', plane: parsePlaneRef(tok, model, what), ...(from ? { from: from[2] } : {}), ...sys,
        },
      };
    }

    // «общий перпендикуляр AB1 BC1», «EF = общий перпендикуляр к AB1 и BC1».
    m = /^(?:(\S+)\s*=\s*)?[оo]бщий\s+перпендикуляр\s+(.+)$/i.exec(src);
    if (m) {
      const what = 'Общий перпендикуляр: «общий перпендикуляр AB1 BC1» или «EF = общий перпендикуляр AB1 BC1»';
      const names = m[1] ? need(splitNames(m[1]), 2, what) : [];
      const rest = m[2].replace(/\s(первое|второе)\s+([A-Z][0-9]*)/gi, (_, key, nm) => {
        names[/^п/i.test(key) ? 0 : 1] = nm;
        return '';
      });
      const toks = rest.split(/\s+/).filter((w) => w && !/^(к|и|между|прям[а-яё]*|скрещ[а-яё]*)$/i.test(w));
      need(toks, 2, what);
      const [l1, l2] = toks.map((t) => parseLineRef(t, model, what));
      return { op: makeCommonPerpOp(model, l1, l2, newOpId(), names) };
    }

    // «сечение K || (ABC)» — через точку ∥ плоскости; «сечение BD || AC1» —
    // через прямую ∥ прямой.
    const PAR_WORD = '(?:\\|\\||\\s+(?:параллельн[а-яё]*|par)\\s+)';
    m = new RegExp(`^(сечение|плоскость|section|plane)\\s+(?:через\\s+)?(?:(?:прям|точк)[а-яё]*\\s+)?((?:[A-Z][0-9]*)+)${PAR_WORD}(?:(?:прям|плоскост)[а-яё]*\\s+)?(\\S+)$`, 'i').exec(src);
    if (m) {
      const style = /^(сечение|section)$/i.test(m[1]) ? 'section' : 'plane';
      const head = splitNames(m[2]);
      const kind = kindOf(m[3]);
      if (head?.length === 1) {
        if (kind !== 'plane') {
          throw new Error(`Через точку параллельно прямой проходит много плоскостей — задайте плоскость «сечение ${head[0]} || (ABC)» или прямую «сечение ${head[0]}${head[0] === 'M' ? 'N' : 'M'} || ${m[3]}»`);
        }
        return { op: { id: newOpId(), type: 'parPlane', from: head[0], plane: parsePlaneRef(m[3], model), style } };
      }
      if (head?.length === 2) {
        if (kind !== 'line') {
          throw new Error(`Плоскость через прямую ${head.join('')} параллельно плоскости бывает, только если они параллельны — возьмите точку: «сечение ${head[0]} || ${m[3]}»`);
        }
        return { op: { id: newOpId(), type: 'parPlane', line: head, ref: parseLineRef(m[3], model), style } };
      }
      throw new Error('Параллельная плоскость — через точку «сечение K || (ABC)» или через прямую «сечение BD || AC1»');
    }

    // «прямая (BC1D) ∩ (AB1C)», «линия пересечения (BC1D) и (AB1C)».
    m = new RegExp(`^(?:(?:линия|прямая|line)\\s+(?:пересечения\\s+)?(?:плоскост[а-яё]*\\s+)?)(\\S+?)\\s*(?:${OP_RE}|\\s(?:и\\s+)?)\\s*(\\S+)$`, 'i').exec(src);
    if (m && kindOf(m[1]) === 'plane' && kindOf(m[2]) === 'plane') {
      return { op: { id: newOpId(), type: 'planeLine', plane: parsePlaneRef(m[1], model), plane2: parsePlaneRef(m[2], model) } };
    }

    m = /^(?:прямая|line)\s+(?:через\s+)?([A-Z][0-9]*)\s*(?:\|\||∥|параллельно|par)\s*(\S+)$/i.exec(src)
      || /^(?:через\s+)?([A-Z][0-9]*)\s*(?:\|\||∥|параллельно)\s*(\S+)$/i.exec(src);
    if (m) {
      if (kindOf(m[2]) === 'plane') {
        if (/^(?:прямая|line)/i.test(src)) {
          throw new Error(`Через ${prettyName(m[1])} параллельно плоскости проходит много прямых — постройте плоскость: «сечение ${m[1]} || ${m[2]}»`);
        }
        return { op: { id: newOpId(), type: 'parPlane', from: m[1], plane: parsePlaneRef(m[2], model), style: 'section' } };
      }
      const n = parseLineRef(m[2], model, 'Параллельно прямой из двух точек: «прямая K || AB»');
      return { op: { id: newOpId(), type: 'parallel', through: m[1], ref: n } };
    }

    // «угол ABC α», «угол AB CD» — отметка угла (по исходному тексту).
    const mark = parseAngleMark(text, model);
    if (mark) return { op: mark };

    // «угол SA (ABC)», «угол между SA и ABC» — угол между прямой и плоскостью.
    // Имена новых точек можно задать: «… основание O след X».
    m = /^(?:угол|angle)\s+(?:между\s+)?(?:прям[а-яё]*\s+)?(\S+)\s+(?:и\s+)?(?:плоскост[а-яё]*\s+)?(\S+)((?:\s+(?:основание|след)\s+[A-Z][0-9]*)*)$/i.exec(src);
    if (m) {
      let [, a, b] = m;
      if (isPlaneTok(a) && !isPlaneTok(b)) [a, b] = [b, a];
      if (!isPlaneTok(b)) throw new Error('Угол: «угол ABC» (вершина посередине), «угол AB CD» (между прямыми) или «угол SA (ABC)» (прямая и плоскость)');
      const ref = parseLineRef(a, model, 'Угол между прямой и плоскостью: «угол SA (ABC)»');
      const plane = parsePlaneRef(b, model);
      const op = makeAngleOp(model, ref, plane, newOpId());
      for (const [, key, nm] of m[3].matchAll(/(основание|след)\s+([A-Z][0-9]*)/gi)) {
        op[/^осн/i.test(key) ? 'foot' : 'at'] = nm;
      }
      return { op };
    }

    // «сечение M ⊥ BD1» — через точку перпендикулярно прямой; «плоскость
    // AB ⊥ (SCD)» — через прямую перпендикулярно плоскости. «Сечение» рисует
    // сечение тела, «плоскость» — полупрозрачную плоскость.
    m = /^(сечение|плоскость|section|plane)\s+(?:через\s+)?((?:[A-Z][0-9]*)+)(?:⊥|\s+(?:перпендикулярн[а-яё]*|perp)\s+)(?:(?:к\s+)?(?:прям[а-яё]*|плоскост[а-яё]*)\s+)?(\S+)$/i.exec(src);
    if (m) {
      const style = /^(сечение|section)$/i.test(m[1]) ? 'section' : 'plane';
      const head = splitNames(m[2]);
      const kind = refKind(m[3]) || (isPlaneTok(m[3]) ? 'plane' : null);
      if (head.length === 1) {
        if (kind === 'plane') {
          throw new Error(`Через точку перпендикулярных плоскости ${m[3]} плоскостей много — задайте прямую: «плоскость ${head[0]}K ⊥ ${m[3]}» или «${head[0]} ⊥ ${m[3]}» (перпендикуляр)`);
        }
        const ref = parseLineRef(m[3], model, 'Перпендикулярно прямой: «сечение M ⊥ BD1»');
        return { op: { id: newOpId(), type: 'perpPlane', from: head[0], ref, style } };
      }
      if (head.length === 2) {
        if (kind !== 'plane') {
          throw new Error(`Через прямую ${head.join('')} перпендикулярно прямой — только если они перпендикулярны; задайте плоскость: «плоскость ${head.join('')} ⊥ (SCD)»`);
        }
        const plane = parsePlaneRef(m[3], model);
        return { op: { id: newOpId(), type: 'perpPlane', line: head, plane, style } };
      }
      throw new Error('Перпендикулярная плоскость — через точку «сечение M ⊥ BD1» или через прямую «плоскость AB ⊥ (SCD)»');
    }

    // «H = M ⊥ AB», «H = M ⊥ (ABC)», «перпендикуляр из M на ABC»;
    // из точки на прямой — с плоскостью: «M ⊥ AC в ABC».
    const WITHIN = '(?:\\s+в\\s+(?:плоскост[а-яё]*\\s+)?(\\S+))?';
    m = new RegExp(`^(?:([A-Z][0-9]*)\\s*=\\s*)?([A-Z][0-9]*)⊥(\\S+)${WITHIN}$`).exec(src)
      || new RegExp(`^(?:([A-Z][0-9]*)\\s*=\\s*)?(?:перпендикуляр|перп\\.?|perp)\\s+(?:(?:из|от)\\s+)?(?:точки\\s+)?([A-Z][0-9]*)\\s+(?:(?:на|к)\\s+)?(?:(?:прям|плоскост)[а-яё]*\\s+)?(\\S+)${WITHIN}$`, 'i').exec(src);
    if (m) {
      const [, name, from, target, withinTok] = m;
      const pts = isPlaneTok(target) ? parsePlaneRef(target, model) : null;
      if (pts) {
        // Из точки самой плоскости перпендикуляр восставляется — это прямая,
        // основания (и имени) у неё нет.
        const op = { id: newOpId(), type: 'perp', from, plane: pts };
        if (pointInPlane(model, from, pts) !== true) op.name = name || nextFootName(model);
        return { op };
      }
      const ref = parseLineRef(target, model, 'Перпендикуляр — к прямой «M ⊥ AB» или к плоскости «M ⊥ (ABC)»');
      // Точка на самой прямой — перпендикуляр строится в плоскости «в ABC»
      // и выходит прямой без основания. Плоскость без нужды не сохраняем.
      if (withinTok && pointOnLineRef(model, from, ref) !== false) {
        const within = parsePlaneRef(withinTok, model, 'Плоскость построения — три точки: «M ⊥ AC в ABC»');
        return { op: { id: newOpId(), type: 'perp', from, ref, within } };
      }
      return { op: { id: newOpId(), type: 'perp', name: name || nextFootName(model), from, ref } };
    }

    m = /^(?:прямая|line)\s+(\S+)$/i.exec(src);
    if (m) {
      const n = need(splitNames(m[1]), 2, 'Прямая задаётся двумя точками: «прямая MN»');
      return { op: { id: newOpId(), type: 'line', ref: n } };
    }

    // «уровень 3» — жидкость на высоте 3 от дна; «уровень 60%», «уровень 3/5» —
    // доля высоты сосуда; «уровень через W» — через точку.
    // «отметка уровня 3» — только пунктирное кольцо (куда поднимется вода);
    // «… в теле 2» — уровень во втором сосуде чертежа из нескольких тел.
    m = /^(?:(отметка\s+уровня|линия\s+уровня|отметка|mark)|уровень|вода|жидкость|level|water)\s+(?:жидкости\s+)?(?:на\s+высоте\s+)?(.+)$/i.exec(src);
    if (m) {
      let arg = m[2].trim();
      const op = { id: newOpId(), type: 'level', ...(m[1] ? { mark: true } : {}) };
      const inPart = /\s+(?:в\s+)?(?:теле|тело|сосуде|сосуд|body)\s+(\d+)$/i.exec(arg);
      if (inPart) {
        const k = Number(inPart[1]);
        if (k < 1) throw new Error('Тела нумеруются с 1: «уровень 2 в теле 2»');
        op.part = k - 1;
        arg = arg.slice(0, inPart.index).trim();
      }
      let mm = /^(?:через\s+)?([A-Z][0-9]*)$/.exec(arg);
      if (mm) return { op: { ...op, through: mm[1] } };
      mm = /^(\d+(?:[.,]\d+)?)\s*%$/.exec(arg);
      if (mm) return { op: { ...op, t: Number(mm[1].replace(',', '.')) / 100 } };
      mm = /^(\d+)\s*\/\s*(\d+)$/.exec(arg);
      if (mm && Number(mm[2])) return { op: { ...op, t: Number(mm[1]) / Number(mm[2]) } };
      mm = /^(?:H\s*=\s*)?(\d+(?:[.,]\d+)?)$/i.exec(arg);
      if (mm) return { op: { ...op, h: Number(mm[1].replace(',', '.')) } };
      throw new Error('Уровень жидкости: «уровень 3» (высота от дна), «уровень 60%», «уровень 3/5», «уровень через W»; во втором сосуде — «уровень 3 в теле 2»');
    }

    m = /^(?:(?:построить\s+)?сечение|section)\s+(\S+?),?(\s+по\s+шагам)?$/i.exec(src);
    if (m) {
      const n = splitNames(m[1]);
      if (!n || n.length < 3) throw new Error('Сечение задаётся тремя точками: «сечение MND»');
      return { op: { id: newOpId(), type: 'section', pts: n, ...(m[2] ? { bySteps: true } : {}) } };
    }

    m = /^(?:плоскость|грань|plane|face)\s+(\S+)$/i.exec(src);
    if (m) {
      const n = splitNames(m[1]);
      if (!n || n.length < 3) throw new Error('Плоскость задаётся тремя точками: «плоскость AA1C»');
      return { op: { id: newOpId(), type: 'plane', pts: n } };
    }

    m = /^(?:заливка|залить|многоугольник|fill)\s+(\S+)$/i.exec(src);
    if (m) {
      const n = splitNames(m[1]);
      if (!n || n.length < 3) throw new Error('Многоугольник — не меньше трёх точек: «заливка KLMN»');
      return { op: { id: newOpId(), type: 'fill', pts: n } };
    }

    m = /^(?:след)\s+(?:прямой\s+)?(\S+)\s+(?:на\s+)?(?:плоскости\s+)?(\S+)$/i.exec(src);
    if (m) {
      const l = parseLineRef(m[1], model, 'След: «след MN ABCD»');
      const pl = parsePlaneRef(m[2], model, 'Плоскость следа — три точки: «след MN ABCD»');
      return { op: { id: newOpId(), type: 'trace', name: auto(null), ref: l, plane: pl } };
    }

    const OPERAND = '(\\([A-Z0-9α-ωΑ-Ω|⊥∩в()]+\\)|\\([α-ωΑ-Ω]\\)|[α-ωΑ-Ω]|[A-Z0-9]+)';
    const CIRCLE = '[оO]кр\\(([A-Z][0-9]*|#[1-9][0-9]*)\\)';
    const LINE_CIRCLE = `(?:${OPERAND}\\s*${OP_RE}\\s*${CIRCLE}|${CIRCLE}\\s*${OP_RE}\\s*${OPERAND})`;
    m = new RegExp(`^(?:([A-Z][0-9]*)\\s*=\\s*)?${LINE_CIRCLE}(?:\\s+([12]))?$`).exec(src);
    if (m) {
      const ref = parseLineRef(m[2] || m[5], model, 'Укажите прямую для пересечения с окружностью');
      const key = m[3] || m[4];
      const circle = key.startsWith('#') ? circleStepIds(model?.opsById)[Number(key.slice(1)) - 1] : [key];
      if (!circle) throw new Error(`Нет построенной окружности ${key}`);
      return { op: { id: newOpId(), type: 'lineCircle', name: auto(m[1]), ref, circle, ...(m[6] === '2' ? { branch: 2 } : {}) } };
    }
    m = new RegExp(`^(?:([A-Z][0-9]*)\\s*=\\s*)?${OPERAND}\\s*${OP_RE}\\s*${OPERAND}$`).exec(src);
    if (m) {
      const rightPlane = isPlaneTok(m[3]);
      const leftPlane = isPlaneTok(m[2]);
      if (leftPlane && rightPlane) {
        if (m[1]) throw new Error('Плоскости пересекаются по прямой, а не в точке — пишите без имени: «(BC1D) ∩ (AB1C)»');
        return { op: { id: newOpId(), type: 'planeLine', plane: parsePlaneRef(m[2], model), plane2: parsePlaneRef(m[3], model) } };
      }
      if (leftPlane && !rightPlane) {
        const left = parsePlaneRef(m[2], model, 'Плоскость — три точки: «(ABC) ∩ MN»');
        const ref = parseLineRef(m[3], model, 'Прямая — две точки');
        return { op: { id: newOpId(), type: 'trace', name: auto(m[1]), ref, plane: left } };
      }
      const l1 = parseLineRef(m[2], model, 'Прямая — две точки: «MN ∩ AC»');
      if (rightPlane) {
        const right = parsePlaneRef(m[3], model, 'Плоскость — три точки: «MN ∩ (ABC)»');
        return { op: { id: newOpId(), type: 'trace', name: auto(m[1]), ref: l1, plane: right } };
      }
      const l2 = parseLineRef(m[3], model, 'Прямая — две точки: «MN ∩ AC»');
      return { op: { id: newOpId(), type: 'intersect', name: auto(m[1]), l1, l2 } };
    }

    m = /^(?:точка\s+)?(?:([A-Z][0-9]*)\s+)?(?:в\s+грани|в\s+плоскости|on\s+face)\s+(\S+)\s+(-?\d+(?:[.,]\d+)?)\s+(-?\d+(?:[.,]\d+)?)$/i.exec(src);
    if (m) {
      const face = splitNames(m[2]);
      if (!face || face.length < 3) throw new Error('Грань — не меньше трёх точек: «K в грани ABB1A1 0,3 0,4»');
      return {
        op: {
          id: newOpId(), type: 'pointOnFace', name: auto(m[1]), face,
          s: Number(m[3].replace(',', '.')), t: Number(m[4].replace(',', '.')),
        },
      };
    }

    m = /^(?:точка\s+)?(?:([A-Z][0-9]*)\s+)?(?:на|∈|on|in)\s+(\S+)\s*(.*)$/i.exec(src);
    if (m) {
      const ref = parseLineRef(m[2].replace(/,$/, ''), model, 'Точка на отрезке из двух точек: «M на AA1 1:2»');
      if (m[3].includes('=') && !/^t\s*=/i.test(m[3])) {
        return { op: pointByLength(text, m[3], auto(m[1]), ref, model) };
      }
      const pos = parsePosition(m[3]);
      if (!pos) throw new Error('Положение: «1:2», «1/3», «0,25», «середина» или длина «AM = 3»');
      const op = { id: newOpId(), type: 'pointOnLine', name: auto(m[1]), ref, t: pos.t };
      // Отношение — к двум точкам; на параллельной (без второй точки) — только доля.
      if (pos.ratio && Array.isArray(ref)) op.ratio = pos.ratio;
      // «M на AA1 3» — точка далеко за телом: почти всегда хотели длину.
      if (!pos.ratio && Array.isArray(ref) && pos.t > 1) {
        const [a] = ref;
        return {
          op,
          hint: `Число без «=» — доля отрезка, точка стоит на продолжении. Длина пишется так: ${op.name} на ${ref.join('')}, ${a}${op.name} = ${m[3].trim()}`,
        };
      }
      return { op };
    }

    const names = splitNames(src);
    if (names && names.length === 2) return { op: { id: newOpId(), type: 'segment', ref: names } };
    if (names && names.length >= 3) {
      throw new Error(`Что сделать с ${names.map(prettyName).join('')}? Например: «сечение ${src}» или «грань ${src}»`);
    }
    throw new Error('Не понял команду. Примеры: «M на AA1 1:2», «MN», «X = MN ∩ AC», «сечение MND»');
  } catch (e) {
    return { error: e.message };
  }
}

/**
 * «M на AA1, AM = 3» — точка по длине от конца отрезка. Величина берётся из
 * исходного текста: нормализация сделала бы из «sqrt» имя точки. Вместе с длиной
 * пишется и доля t — её читают экраны, открытые до обновления.
 */
function pointByLength(text, tail, name, ref, model) {
  if (!Array.isArray(ref)) throw new Error('Длину можно задать на отрезке из двух точек: «M на AA1, AM = 3»');
  const [a, b] = ref;
  const sample = `«${name} на ${ref.join('')}, ${a}${name} = 3»`;
  const pair = splitNames(tail.slice(0, tail.indexOf('=')).replace(/[,;\s]/g, ''));
  const end = pair?.length === 2 && pair.includes(name) ? pair.find((n) => n !== name) : null;
  if (end !== a && end !== b) throw new Error(`Длина — от конца отрезка до точки: ${sample}`);
  const raw = String(text).slice(String(text).indexOf('=') + 1);
  const dist = lengthLabelText(raw.replace(/\\[dt]?frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, '($1)/($2)').replace(/\((\d+)\)\/\((\d+)\)/g, '$1/$2'));
  if (!(dimensionValue(dist) > 0)) throw new Error(`Длина — положительное число: ${sample}, можно 2√3 или 5/2`);
  const op = {
    id: newOpId(), type: 'pointOnLine', name, ref, dist, ...(end === b ? { distFrom: 1 } : {}),
  };
  const A = model?.points?.[a]?.pos;
  const B = model?.points?.[b]?.pos;
  if (!A || !B) throw new Error(`Нет точки ${prettyName(A ? b : a)}`);
  op.t = lengthPosition(op, distance(A, B));
  return op;
}

/** «AB + 1/2 AD − AA1» → [{ k: '1', ref }, …]; null — не сумма векторов. */
function parseVectorTerms(text) {
  const by = [];
  let rest = String(text).replace(/[−–]/g, '-').replace(/[()]/g, ' ').trim();
  while (rest) {
    const m = /^([+-])?\s*(\d+(?:[.,]\d+)?(?:\s*\/\s*\d+)?)?\s*[*·]?\s*([A-Z][0-9]*)([A-Z][0-9]*)(?![A-Z0-9])\s*/.exec(rest);
    if (!m || (by.length && !m[1])) return null;
    const k = (m[2] || '1').replace(/\s/g, '').replace(',', '.');
    if (!(dimensionValue(k) > 0) || m[3] === m[4]) return null;
    by.push({ k: m[1] === '-' ? `-${k}` : k, ref: [m[3], m[4]] });
    rest = rest.slice(m[0].length);
  }
  return by.length ? by : null;
}

/** Сумма векторов текстом: «AB + 1/2 AD − AA1» (show — имена с индексами). */
function vectorTermsText(by, show = (x) => x) {
  return (by || []).map(({ k = '1', ref }, i) => {
    const minus = String(k).startsWith('-');
    const abs = String(k).replace(/^-/, '');
    const sign = i ? (minus ? ' - ' : ' + ') : (minus ? '-' : '');
    return `${sign}${abs === '1' ? '' : `${abs} `}${ref.map(show).join('')}`;
  }).join('');
}

/** Хвост «в системе A» (начало координат) или «в системе 2» (номер по порядку). */
const FRAME_TAIL_RE = /^(.+?)\s+в\s+(?:систем[а-яё]*|осях)(?:\s+координат)?\s+([A-Z][0-9]*|\d+)$/i;

/** Отделить систему координат от команды: { rest, frame? } (frame — id шага осей). */
function splitFrame(text, model) {
  const m = FRAME_TAIL_RE.exec(text);
  if (!m) return { rest: text };
  const all = model?.frames || [];
  const f = /^\d+$/.test(m[2]) ? all[Number(m[2]) - 1] : [...all].reverse().find((x) => x.center === m[2]);
  if (!f) throw new Error(/^\d+$/.test(m[2]) ? `Систем координат на чертеже ${all.length}` : `Нет системы координат с началом ${prettyName(m[2])} — сначала «оси ${m[2]}»`);
  return { rest: m[1], frame: f.id };
}

/** Система координат текстом: начало, а если оно у нескольких осей — номер. */
function frameTail(op, opsById) {
  if (!op.frame) return '';
  const all = Object.values(opsById).filter((o) => o.type === 'axes');
  const at = all.findIndex((o) => o.id === op.frame);
  if (at < 0) return '';
  const alone = all.filter((o) => o.center === all[at].center).length === 1;
  return ` в системе ${alone ? all[at].center : at + 1}`;
}

/** Для людей: « в системе с началом A» — когда систему выбрали явно. */
const frameSaid = (op, opsById) => (opsById[op.frame] ? ` в системе с началом ${prettyName(opsById[op.frame].center)}` : '');

const fmt = (x) => {
  const r = Math.round(x * 1000) / 1000;
  return String(r).replace('.', ',');
};

/** Плоскость-лист словами: « через M», « (ABC)», « z = 0». */
function sheetArg(op, name) {
  if (op.through) return ` через ${name(op.through)} (горизонтальная)`;
  if (Array.isArray(op.pts)) return ` (${op.pts.map(name).join('')})`;
  return ` z = ${fmt(op.z)}`;
}

/** Уровень жидкости словами: «через W», «60%», «3» (+ «в теле 2»). */
function levelArg(op, name) {
  const part = op.part != null ? ` в теле ${Number(op.part) + 1}` : '';
  if (op.through) return `через ${name(op.through)}${part}`;
  if (Number.isFinite(Number(op.t))) return `${fmt(Number(op.t) * 100)}%${part}`;
  return `${fmt(Number(op.h))}${part}`;
}

/** Человеческое описание шага журнала. */
export function describeOp(op, opsById = {}) {
  const P = prettyName;
  const names = (arr) => (arr || []).map(P).join('');
  switch (op?.type) {
    case 'circle': return op.center
      ? `Окружность с центром ${P(op.center)}${op.through ? ` через ${P(op.through)}` : ` радиуса ${op.radius}`}`
      : `Окружность через ${names(op.pts)}`;
    case 'pointOnLine': {
      const [a, b] = op.ref || [];
      const base = `${P(op.name)} ∈ ${Array.isArray(op.ref) ? names(op.ref) : refName(op.ref, opsById)}`;
      if (op.dist && Array.isArray(op.ref)) {
        return `${base}, ${op.distFrom === 1 ? `${P(op.name)}${P(b)}` : `${P(a)}${P(op.name)}`} = ${op.dist}`;
      }
      if (op.ratio && Array.isArray(op.ref)) {
        if (op.ratio[0] === op.ratio[1]) return `${base}, середина`;
        return `${base}, ${P(a)}${P(op.name)} : ${P(op.name)}${P(b)} = ${fmt(op.ratio[0])} : ${fmt(op.ratio[1])}`;
      }
      if (Math.abs(op.t - 0.5) < 1e-9) return `${base}, середина`;
      if (op.t < 0 || op.t > 1) return `${base} (на продолжении)`;
      return base;
    }
    case 'image': {
      if (op.by) return `${P(op.name)} — перенос ${P(op.of)} на ${vectorTermsText(op.by, P)}`;
      const about = op.plane ? planeName(op.plane, opsById) : op.ref ? refName(op.ref, opsById) : P(op.center);
      return `${P(op.name)} симметрична ${P(op.of)} относительно ${about}`;
    }
    case 'pointOnFace': return `${P(op.name)} ∈ (${names(op.face)})`;
    case 'segment': return `Отрезок ${names(op.ref)}`;
    case 'line': return `Прямая ${names(op.ref)}`;
    case 'parallel': return `Прямая через ${P(op.through)} ∥ ${refName(op.ref, opsById)}`;
    case 'perp': {
      const to = op.plane ? planeName(op.plane, opsById) : refName(op.ref, opsById);
      if (op.name) return `${P(op.from)}${P(op.name)} ⊥ ${to}`;
      return `Прямая через ${P(op.from)} ⊥ ${to}${op.within ? ` в ${planeName(op.within, opsById)}` : ''}`;
    }
    case 'angle': return `Угол между ${refName(op.ref, opsById)} и ${planeName(op.plane, opsById)}${op.label ? ` = ${op.label}` : ''}`;
    case 'parPlane': {
      const what = op.style === 'plane' ? 'Плоскость' : 'Сечение';
      return op.from
        ? `${what} через ${P(op.from)} ∥ ${planeName(op.plane, opsById)}`
        : `${what} через ${refName(op.line, opsById)} ∥ ${refName(op.ref, opsById)}`;
    }
    case 'planeLine': return `Прямая ${planeName(op.plane, opsById)} ∩ ${planeName(op.plane2, opsById)}`;
    case 'dihedral': {
      const tail = `${op.label ? ` = ${op.label}` : ''}${op.arcs > 1 ? ` (${op.arcs} дуги)` : ''}`;
      if (op.edge) return `Двугранный угол при ребре ${names(op.edge)}${tail}`;
      if (op.pts) return `Двугранный угол ${names(op.pts)}${tail}`;
      return `Угол между плоскостями ${planeName(op.plane, opsById)} и ${planeName(op.plane2, opsById)}${tail}`;
    }
    case 'commonPerp': return `Общий перпендикуляр к ${refName(op.l1, opsById)} и ${refName(op.l2, opsById)}`;
    case 'vector': return `Вектор ${names(op.ref)}`;
    case 'axes': return `Оси координат из ${P(op.center)}${op.pts ? `: ${op.pts.map((q, i) => `${'xyz'[i]} — ${P(op.center)}${P(q)}`).join(', ')}` : ''}`;
    case 'coords': return `Координаты ${op.all ? 'всех точек' : (op.pts || []).map(P).join(', ')}${frameSaid(op, opsById)}`;
    case 'vecCoords': return `Координаты вектора ${names(op.ref)}${frameSaid(op, opsById)}`;
    case 'planeEq': return `Уравнение плоскости ${planeName(op.plane, opsById)}${frameSaid(op, opsById)}`;
    case 'normal': return `Вектор нормали к ${planeName(op.plane, opsById)}${op.from ? ` из ${P(op.from)}` : ''}${frameSaid(op, opsById)}`;
    case 'angleMark': {
      const tail = `${op.label ? ` = ${op.label}` : ''}${op.arcs > 1 ? ` (${op.arcs} дуги)` : ''}`;
      if (Array.isArray(op.pts)) return `Угол ∠${names(op.pts)}${tail}`;
      return `Угол между ${refName(op.l1, opsById)} и ${refName(op.l2, opsById)}${tail}`;
    }
    case 'lengthMark': return `${op.dim ? 'Размер' : 'Подпись'} ${names(op.ref)} = ${op.text}`;
    case 'text': return op.near ? `Надпись у ${P(op.near)}: ${op.text}` : `Надпись (${(op.at || []).map(fmt).join('; ')}): ${op.text}`;
    case 'perpPlane': {
      const what = op.style === 'plane' ? 'Плоскость' : 'Сечение';
      return op.from
        ? `${what} через ${P(op.from)} ⊥ ${refName(op.ref, opsById)}`
        : `${what} через ${refName(op.line, opsById)} ⊥ ${planeName(op.plane, opsById)}`;
    }
    case 'intersect': return `${P(op.name)} = ${refName(op.l1, opsById)} ∩ ${refName(op.l2, opsById)}`;
    case 'lineCircle': return `${P(op.name)} = ${refName(op.ref, opsById)} ∩ ${circleRefText(op.circle, opsById, P)}`;
    case 'trace': return `${P(op.name)} = ${refName(op.ref, opsById)} ∩ ${planeName(op.plane, opsById)}`;
    case 'section': return `Сечение (${names(op.pts)})`;
    case 'plane': return `Плоскость (${names(op.pts)})`;
    case 'fill': return `Многоугольник ${names(op.pts)}`;
    case 'level': return `${op.mark ? 'Отметка уровня' : 'Уровень жидкости'} ${levelArg(op, P)}`;
    case 'freePoint': return `${P(op.name)} = (${(op.at || []).map(fmt).join('; ')})`;
    case 'pointOnCircle': return `${P(op.name)} на окружности с центром ${P(op.center)}, ${fmt(op.angle)}°`;
    case 'pointOnBody':
      if (op.surface === 'disk') return `${P(op.name)} в круге с центром ${P(op.center)}`;
      if (op.surface === 'sphere') return `${P(op.name)} на сфере с центром ${P(op.center)}`;
      return `${P(op.name)} на боковой поверхности`;
    case 'sheet': return `Плоскость${op.label ? ` ${op.label}` : ''}${sheetArg(op, P)}`;
    default: return String(op?.type || '?');
  }
}

const fmtDot = (x) => String(Math.round(Number(x) * 1000) / 1000);

/** Подпись и дуги угла для команды: « φ 2 дуги». */
const angleTail = (op) => `${op.label ? ` ${op.label}` : ''}${op.arcs > 1 ? ` ${op.arcs} дуги` : ''}`;

/** Операция обратно в строку команды (для правки шага и будущего DSL). */
export function opToCommand(op, opsById = {}) {
  // Ссылка на прямую — пара имён или параллельная «(P||AB)»; что текстом не
  // выражается, отдаётся пустой строкой (а не падает).
  const n = (arr) => (Array.isArray(arr) ? arr.join('') : '');
  const r = (ref) => lineRefText(ref, opsById);
  switch (op?.type) {
    case 'circle':
      if (!op.center) return `окружность ${n(op.pts)}`;
      return op.through
        ? `окружность с центром ${op.center} через ${op.through}${op.plane ? ` в плоскости ${n(op.plane)}` : ''}`
        : `окружность с центром ${op.center} радиуса ${op.radius}`;
    case 'pointOnLine': {
      if (!r(op.ref)) return '';
      if (op.dist && Array.isArray(op.ref)) {
        const [a, b] = op.ref;
        return `${op.name} на ${n(op.ref)}, ${op.distFrom === 1 ? `${op.name}${b}` : `${a}${op.name}`} = ${op.dist}`;
      }
      const pos = op.ratio && Array.isArray(op.ref) ? `${op.ratio[0]}:${op.ratio[1]}` : fmt(op.t);
      return `${op.name} на ${r(op.ref)} ${pos}`;
    }
    case 'image': {
      if (op.by) return `${op.name} = перенос ${op.of} на ${vectorTermsText(op.by)}`;
      const about = op.plane ? planeTokText(op.plane, opsById) : op.ref ? r(op.ref) : op.center;
      return about ? `${op.name} = симметрия ${op.of} относительно ${about}` : '';
    }
    case 'pointOnFace': return `${op.name} в грани ${n(op.face)} ${fmtDot(op.s)} ${fmtDot(op.t)}`;
    case 'segment': return Array.isArray(op.ref) ? `отрезок ${n(op.ref)}` : '';
    case 'line': return Array.isArray(op.ref) ? `прямая ${n(op.ref)}` : '';
    case 'parallel': return r(op.ref) ? `прямая ${op.through} || ${r(op.ref)}` : '';
    case 'perp': {
      const to = op.plane ? planeTokText(op.plane, opsById) : r(op.ref);
      if (!to) return '';
      if (op.name) return `${op.name} = ${op.from} ⊥ ${to}`;
      if (!op.within) return `${op.from} ⊥ ${to}`;
      const w = planeRefText(op.within, opsById);
      return w ? `${op.from} ⊥ ${to} в ${w}` : '';
    }
    case 'angle': {
      const pl = planeTokText(op.plane, opsById);
      if (!r(op.ref) || !pl) return '';
      return `угол ${r(op.ref)} ${pl}${angleTail(op)}${op.foot ? ` основание ${op.foot}` : ''}${op.at ? ` след ${op.at}` : ''}`;
    }
    case 'parPlane': {
      const what = op.style === 'plane' ? 'плоскость' : 'сечение';
      if (!op.from) return Array.isArray(op.line) && r(op.ref) ? `${what} ${n(op.line)} || ${r(op.ref)}` : '';
      const pl = planeTokText(op.plane, opsById);
      return pl ? `${what} ${op.from} || ${pl}` : '';
    }
    case 'planeLine': {
      const a = planeTokText(op.plane, opsById);
      const b = planeTokText(op.plane2, opsById);
      return a && b ? `прямая ${a} ∩ ${b}` : '';
    }
    case 'dihedral': {
      const tail = `${angleTail(op)}${op.at ? ` вершина ${op.at}` : ''}${op.name ? ` начало ${op.name}` : ''}${op.foot ? ` конец ${op.foot}` : ''}`;
      if (op.edge || op.pts) return `двугранный угол ${n(op.edge || op.pts)}${tail}`;
      const a = planeTokText(op.plane, opsById);
      const b = planeTokText(op.plane2, opsById);
      return a && b ? `угол ${a} ${b}${tail}` : '';
    }
    case 'commonPerp': {
      if (!r(op.l1) || !r(op.l2)) return '';
      const cmd = `общий перпендикуляр ${r(op.l1)} ${r(op.l2)}`;
      if (op.name && op.name2) return `${op.name}${op.name2} = ${cmd}`;
      return `${cmd}${op.name ? ` первое ${op.name}` : ''}${op.name2 ? ` второе ${op.name2}` : ''}`;
    }
    case 'vector': return `вектор ${n(op.ref)}`;
    case 'axes': return `оси ${[op.center, ...(op.pts || [])].join(' ')}`;
    case 'coords': return `координаты ${op.all ? 'всех' : (op.pts || []).join(', ')}${frameTail(op, opsById)}`;
    case 'vecCoords': return `координаты вектора ${n(op.ref)}${frameTail(op, opsById)}`;
    case 'planeEq': case 'normal': {
      const pl = planeTokText(op.plane, opsById);
      if (!pl) return '';
      return `${op.type === 'normal' ? 'нормаль' : 'уравнение'} ${pl}${op.from ? ` из ${op.from}` : ''}${frameTail(op, opsById)}`;
    }
    case 'angleMark': {
      const tail = angleTail(op);
      if (Array.isArray(op.pts)) return `угол ${n(op.pts)}${tail}`;
      return r(op.l1) && r(op.l2) ? `угол ${r(op.l1)} ${r(op.l2)}${tail}` : '';
    }
    case 'lengthMark': return Array.isArray(op.ref) ? `${op.dim ? 'стрелка' : 'подпись'} ${n(op.ref)} ${op.text}` : '';
    case 'text': return op.near ? `текст у ${op.near} ${op.text}` : `текст (${(op.at || []).map(fmt).join('; ')}) ${op.text}`;
    case 'perpPlane': {
      const what = op.style === 'plane' ? 'плоскость' : 'сечение';
      if (op.from) return r(op.ref) ? `${what} ${op.from} ⊥ ${r(op.ref)}` : '';
      const pl = planeTokText(op.plane, opsById);
      return Array.isArray(op.line) && pl ? `${what} ${n(op.line)} ⊥ ${pl}` : '';
    }
    case 'intersect':
      return r(op.l1) && r(op.l2) ? `${op.name} = ${r(op.l1)} ∩ ${r(op.l2)}` : '';
    case 'lineCircle': {
      const line = r(op.ref);
      const circle = circleRefText(op.circle, opsById);
      return line && circle ? `${op.name} = ${line} ∩ ${circle}${op.branch === 2 ? ' 2' : ''}` : '';
    }
    case 'trace': {
      const pl = planeTokText(op.plane, opsById);
      return r(op.ref) && pl ? `${op.name} = ${r(op.ref)} ∩ ${pl}` : '';
    }
    case 'section': return `сечение ${n(op.pts)}`;
    case 'plane': return `плоскость ${n(op.pts)}`;
    case 'fill': return `заливка ${n(op.pts)}`;
    case 'level': return `${op.mark ? 'отметка уровня' : 'уровень'} ${levelArg(op, (x) => x)}`;
    case 'freePoint': return `${op.name} = (${(op.at || []).map(fmt).join('; ')})`;
    case 'pointOnCircle': return `${op.name} на окружности ${op.center} ${fmt(op.angle)}`;
    case 'pointOnBody': {
      const where = op.surface === 'disk' ? 'в круге' : op.surface === 'sphere' ? 'на сфере' : 'на поверхности';
      const v = op.surface === 'disk' ? op.rho : op.surface === 'sphere' ? op.lat : op.t;
      return `${op.name} ${where} ${op.center} ${fmt(op.angle)} ${fmt(v)}`;
    }
    case 'sheet': {
      const where = op.through ? `через ${op.through}` : Array.isArray(op.pts) ? n(op.pts) : `z=${fmtDot(op.z)}`;
      return `лист ${op.label ? `${op.label} ` : ''}${where}${op.size ? ` ${op.size.map(fmtDot).join(' ')}` : ''}`;
    }
    default: return '';
  }
}

// --- правка шага командой -------------------------------------------------------

const NAME_FIELDS = ['name', 'name2', 'at', 'foot'];

/**
 * Заменить шаг журнала новой командой — на том же месте и с тем же id
 * (прямые и плоскости по id шага, подпись и цвет не теряются). Команда
 * разбирается на чертеже ДО этого шага. Имя, которое учитель в новой команде
 * не написал, остаётся прежним — иначе автоимя могло совпасть с точкой
 * дальнейшего шага.
 * @returns {{ scene, broken: number[] } | { error }} broken — номера (с 1)
 *   дальнейших шагов, которые после правки перестали строиться
 */
export function editStepCommand(scene, opId, text) {
  const ops = scene?.ops || [];
  const idx = ops.findIndex((o) => o.id === opId);
  if (idx < 0) return { error: 'Нет такого шага' };
  const r = parseCommand(text, evaluateScene(scene, { upTo: idx }));
  if (r.error) return { error: r.error };
  if (!r.op) return { error: 'Шаг — это построение; цвет, имя и отмена делаются отдельно' };
  if (r.op.type === 'vectorSum' || r.op.bySteps) {
    return { error: 'Эта команда добавляет несколько шагов — введите её в строке команд, а лишний шаг удалите' };
  }
  const old = ops[idx];
  const typed = normalizeCommand(text);
  const op = { ...r.op, id: old.id };
  for (const f of NAME_FIELDS) {
    if (!old[f] || !op[f] || op[f] === old[f]) continue;
    const written = new RegExp(`(^|[^A-Z0-9])${op[f]}(?![0-9])`).test(typed);
    if (!written) op[f] = old[f];
  }
  if (old.note) op.note = old.note;
  if (old.color) op.color = old.color;
  const next = { ...scene, ops: ops.map((o, i) => (i === idx ? op : o)) };
  const was = evaluateScene(scene).steps;
  const now = evaluateScene(next).steps;
  if (!now[idx].ok) return { error: now[idx].error };
  const broken = now.filter((st, i) => i > idx && !st.ok && was[i]?.ok).map((st) => st.index + 1);
  return { scene: next, broken };
}


// --- «измерить …» ---------------------------------------------------------------

const MEASURE_HELP = 'Измерить: «измерить AB» — длина, «измерить ABC» — угол ∠ABC, «измерить AB CD» — угол и расстояние между прямыми, «измерить M (ABC)», «измерить AB (ABC)», «измерить (ABC) (A1BD)», «измерить площадь MND»';

/** Объект измерения из слова: точка, прямая («AB», «(P||AB)») или плоскость («(ABC)», «ABC»). */
function measureObject(tok, model) {
  const known = (names) => {
    const miss = names.find((n) => !model?.points?.[n]);
    if (miss) throw new Error(`Нет точки ${prettyName(miss)}`);
    return names;
  };
  if (isPlaneTok(tok)) {
    const ref = parsePlaneRef(tok, model);
    if (Array.isArray(ref)) known(ref);
    return { kind: 'plane', ref };
  }
  if (/\|\||⊥|∩/.test(tok)) return { kind: 'line', ref: parseLineRef(tok, model) };
  const names = splitNames(tok);
  if (!names) throw new Error(MEASURE_HELP);
  known(names);
  if (names.length === 1) return { kind: 'point', name: names[0] };
  if (names.length === 2) return { kind: 'line', ref: names };
  return { kind: 'plane', ref: names };
}

/** «AB» → длина, «ABC» → ∠ABC, два слова → по видам объектов. */
export function parseMeasure(text, model) {
  const area = /^площад[а-яё]*\s+(?:(сечени[а-яё]*)\s+)?(\S+)$/i.exec(String(text || '').trim());
  if (area) {
    const obj = isPlaneTok(area[2]) ? measureObject(area[2], model) : null;
    if (obj?.kind !== 'plane') throw new Error('Площадь: «измерить площадь MND» — сечения или многоугольника по точкам');
    return makeAreaMeasure(model, obj.ref, { section: !!area[1] });
  }
  const toks = String(text || '').trim().split(/\s+/).filter((t) => !/^(и|между|and|от|до)$/i.test(t));
  if (toks.length === 1) {
    const names = /^\(/.test(toks[0]) ? null : splitNames(toks[0]);
    if (names?.length === 2 || names?.length === 3) {
      names.forEach((n) => { if (!model?.points?.[n]) throw new Error(`Нет точки ${prettyName(n)}`); });
      return names.length === 2
        ? makeMeasure({ kind: 'point', name: names[0] }, { kind: 'point', name: names[1] })
        : makeVertexAngle(names);
    }
    throw new Error(MEASURE_HELP);
  }
  if (toks.length !== 2) throw new Error(MEASURE_HELP);
  return makeMeasure(measureObject(toks[0], model), measureObject(toks[1], model));
}
