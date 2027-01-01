// Инструменты редактора: клик по чертежу → операция журнала.
//
// Чистая логика без DOM: компонент находит под курсором точку/линию/грань
// (pickPoint/pickLine/pickFace из render.js) и передаёт сюда «попадание»,
// а назад получает новое «набранное» (pending) и, когда хватает кликов,
// готовую операцию.

import {
  newOpId, lineColorKey, segmentAt, pointInPlane, pointOnLineRef, makeAngleOp, makeDihedralOp, makeCommonPerpOp, axesFromVertex,
  lineCircleHits,
} from './scene';
import { nextFreeName, nextFootName } from './naming';
import { makeMeasure, makeAreaMeasure } from './measure';
import { prettyName } from './bodies';
import { paramOnLine, distToLine, add, mul, sub, len } from './vec3';
import { dimensionValue } from './dimensions';
import {
  intersectLinePlane, planeFromPoints, affineCoords, pointInConvexPolygon,
} from './geometry';
import { bodySurfaceParams, circlePlane } from './revolution';
import { pickFace } from './render';
import { flatKeyOf } from './flat';

/** Чертёж без тела: точки ставятся в пустоту, плоскости — листами. */
export const isEmptySpace = (model) => !model.body.faces.length && !model.body.parts;

const SHEET_LABELS = ['α', 'β', 'γ', 'δ', 'ε', 'φ', 'ψ', 'ω'];
/** Следующая свободная буква листа. */
export function nextSheetLabel(model) {
  const used = new Set(Object.values(model.opsById || {}).filter((o) => o.type === 'sheet').map((o) => o.label));
  return SHEET_LABELS.find((l) => !used.has(l)) || null;
}

/** Имя точки без тела: как в учебнике — A, B, C…, а не M, N (те — для построений на теле). */
function spaceName(model) {
  const used = new Set(Object.keys(model.points || {}));
  const n = 'ABCDEFGHKLMNPQRSTUVWXYZ'.split('').find((l) => !used.has(l));
  return n || nextFreeName(model);
}

/** Координата с прилипанием к 0,5. */
const snapCoord = (x) => {
  const h = Math.round(x * 2) / 2;
  return Math.abs(h - x) <= 0.08 ? h : Math.round(x * 100) / 100;
};

/** Луч взгляда ∩ плоскость «пола» z = 0 (взгляд вдоль пола — вертикальная плоскость через начало). */
function groundPoint(ray, size) {
  let r = intersectLinePlane(ray, { n: { x: 0, y: 0, z: 1 }, d: 0 }, size);
  if (r.kind !== 'point' || Math.abs(r.t) > 50 * size) {
    const h = Math.hypot(ray.u.x, ray.u.y) || 1;
    r = intersectLinePlane(ray, { n: { x: ray.u.x / h, y: ray.u.y / h, z: 0 }, d: 0 }, size);
  }
  return r.kind === 'point' ? r.point : null;
}

/**
 * Инструменты по местам на полосе: `main` — частые, всегда на виду; группы —
 * списком по клику (TOOL_GROUPS); `end` — внизу полосы. Порядок — как на экране.
 * `name` — полное название для списка группы и справки, если `label` короткий.
 */
export const TOOLS = [
  { key: 'rotate', label: 'Вращать', glyph: '⟳', hot: 'V', group: 'main' },
  { key: 'point', label: 'Точка', glyph: '•', hot: 'P', group: 'main' },
  { key: 'segment', label: 'Отрезок', glyph: '—', hot: 'S', group: 'main' },
  { key: 'line', label: 'Прямая', glyph: '↔', hot: 'L', group: 'main' },
  { key: 'intersect', label: 'Пересечь', glyph: '∩', hot: 'I', group: 'main' },
  { key: 'section', label: 'Сечение', glyph: '▱', hot: 'C', group: 'main' },
  { key: 'mid', label: 'Середина', glyph: '½', hot: 'M', group: 'Построения' },
  { key: 'parallel', label: 'Параллельная', glyph: '∥', hot: 'A', group: 'Построения' },
  { key: 'perp', label: 'Перпендикуляр', glyph: '⊥', hot: 'H', group: 'Построения' },
  { key: 'commonPerp', label: 'Общий ⊥', glyph: '⊥⊥', hot: '1', group: 'Построения', name: 'Общий перпендикуляр' },
  { key: 'trace', label: 'След', glyph: '↧', hot: 'T', group: 'Построения', name: 'След прямой на грани' },
  { key: 'circle', label: 'Окружность', glyph: '○', hot: 'B', group: 'Построения' },
  { key: 'symmetry', label: 'Симметрия', glyph: '•|•', hot: 'Z', group: 'Построения' },
  { key: 'shift', label: 'Перенос', glyph: '•→•', hot: '0', group: 'Построения' },
  { key: 'plane', label: 'Плоскость', glyph: '◧', hot: 'G', group: 'Плоскости' },
  { key: 'parPlane', label: 'Плоскость ∥', glyph: '◧∥', hot: 'J', group: 'Плоскости', name: 'Параллельная плоскость' },
  { key: 'perpPlane', label: 'Плоскость ⊥', glyph: '◧⊥', hot: 'N', group: 'Плоскости', name: 'Перпендикулярная плоскость' },
  { key: 'planeLine', label: 'Линия плоскостей', glyph: '◧∩', hot: 'X', group: 'Плоскости', name: 'Линия пересечения плоскостей' },
  { key: 'extract', label: 'Вынести', glyph: '▱→', hot: '9', group: 'Плоскости', name: 'Вынести плоскость рядом' },
  { key: 'angle', label: 'Угол', glyph: '∠', hot: 'E', group: 'Величины' },
  { key: 'dihedral', label: 'Двугранный угол', glyph: '◣', hot: '2', group: 'Величины' },
  { key: 'length', label: 'Длина', glyph: '↦', hot: 'Y', group: 'Величины', name: 'Подписать длину' },
  { key: 'measure', label: 'Измерить', glyph: '⟷', hot: 'U', group: 'Величины', name: 'Измерить (видно только вам)' },
  { key: 'axes', label: 'Оси', glyph: '⊹', hot: '4', group: 'Координаты', name: 'Оси координат' },
  { key: 'vector', label: 'Вектор', glyph: '↗', hot: '3', group: 'Координаты' },
  { key: 'coords', label: 'Координаты', glyph: '(x;y)', hot: '5', group: 'Координаты', name: 'Координаты точки' },
  { key: 'vecCoords', label: 'Координаты вектора', glyph: '{x;y}', hot: '8', group: 'Координаты' },
  { key: 'planeEq', label: 'Уравнение плоскости', glyph: 'ax=0', hot: '6', group: 'Координаты' },
  { key: 'normal', label: 'Нормаль', glyph: 'n', hot: '7', group: 'Координаты' },
  { key: 'color', label: 'Цвет', glyph: '◉', hot: 'O', group: 'Вид' },
  { key: 'fill', label: 'Закрасить', glyph: '◆', hot: 'F', group: 'Вид' },
  { key: 'hide', label: 'Скрыть', glyph: '◌', hot: 'K', group: 'Вид' },
  { key: 'rename', label: 'Имя', glyph: 'Aa', hot: 'R', group: 'Вид', name: 'Имя точки' },
  { key: 'level', label: 'Жидкость', glyph: '≋', hot: 'Q', group: 'Вид' },
  { key: 'erase', label: 'Удалить', glyph: '⌫', hot: 'D', group: 'end' },
  { key: 'attention', label: 'Внимание', glyph: '!', hot: 'W', group: 'end' },
];

/** Группы полосы инструментов — в порядке показа. */
export const TOOL_GROUPS = ['Построения', 'Плоскости', 'Величины', 'Координаты', 'Вид'];

/** Что работает во время показа по шагам: построения там не меняются. */
export const REPLAY_TOOLS = ['rotate', 'extract', 'measure', 'attention', 'view'];

const SNAPS = [
  { t: 0.5, ratio: [1, 1] },
  { t: 1 / 3, ratio: [1, 2] },
  { t: 2 / 3, ratio: [2, 1] },
  { t: 0.25, ratio: [1, 3] },
  { t: 0.75, ratio: [3, 1] },
  { t: -0.5 }, { t: 1.5 }, { t: 2 }, { t: -1 },
];
const SNAP_PX = 7;
const SNAP_MAX_T = 0.06;

/**
 * Доля вдоль прямой с «прилипанием» к ½, ⅓, ⅔, ¼, ¾.
 * @param t — доля от первой точки прямой
 * @param pxPerUnit — сколько пикселей экрана в единице доли (длина AB на экране)
 */
export function snapPosition(t, pxPerUnit) {
  // Ближайшая «красивая» доля — и не дальше 7 px и 0,06 от курсора: на
  // коротком ребре иначе всё тянуло бы к середине.
  let best = null;
  for (const s of SNAPS) {
    const d = Math.abs(t - s.t);
    if (d * pxPerUnit <= SNAP_PX && d <= SNAP_MAX_T && (!best || d < best.d)) best = { d, s };
  }
  if (best) return best.s.ratio ? { t: best.s.t, ratio: best.s.ratio } : { t: best.s.t };
  return { t: Math.round(t * 100) / 100 };
}

/** Доля попадания по прямой-ссылке линии + пикселей на единицу доли. */
export function lineHitParam(hit, project) {
  const { line, pos } = hit;
  const t = paramOnLine(pos, line.p, line.u);
  const a = project(line.p);
  const b = project(add(line.p, mul(line.u, 1)));
  return { t, pxPerUnit: Math.hypot(b.x - a.x, b.y - a.y) };
}

/** Подсказка над чертежом: что сделать дальше. */
export function toolHint(tool, pending = [], circleMode = 'through') {
  const names = pending.filter((p) => p.kind === 'point').map((p) => prettyName(p.name));
  switch (tool) {
    case 'point': return 'Кликните по ребру, прямой, внутри грани или сечения; у цилиндра, конуса, шара — по поверхности или основанию; на чертеже без тела — в любое место (точка встанет на «пол» z = 0) или на лист. Точку можно тянуть, с Shift — по высоте';
    case 'mid':
      return names.length
        ? `Середина ${names[0]}… — выберите вторую точку`
        : 'Кликните по отрезку — появится его середина (или выберите две точки)';
    case 'segment':
    case 'line':
      return names.length
        ? `${tool === 'line' ? 'Прямая' : 'Отрезок'} ${names[0]}… — выберите вторую точку`
        : `Выберите две точки${tool === 'line' ? ' (или кликните по ребру — продолжить его)' : ''}`;
    case 'intersect':
      if (pending[0]?.kind === 'circle') return 'Выберите прямую для пересечения с окружностью';
      return pending.length ? 'Выберите вторую прямую или окружность около нужной точки пересечения'
        : 'Выберите две прямые или прямую и окружность';
    case 'trace':
      return pending.length ? 'Теперь грань, на плоскости которой ищем след (Shift — задняя грань)' : 'Выберите прямую, затем грань';
    case 'parallel':
      return pending.length ? 'Выберите вторую часть: точку или прямую' : 'Выберите точку и прямую, которой параллельна новая';
    case 'perp':
      if (pending.some((p) => p.kind === 'line')) {
        return `${names[0]} лежит на прямой — выберите плоскость (грань или сечение), в которой провести перпендикуляр`;
      }
      return names.length
        ? `Перпендикуляр из ${names[0]}… — кликните по прямой или по грани / сечению (Shift — задняя грань)`
        : 'Выберите точку, из которой проводим перпендикуляр, затем прямую или плоскость';
    case 'angle':
      if (names.length) {
        return names.length === 1
          ? `∠${names[0]}… — теперь вершину угла, затем точку второй стороны`
          : `∠${names.join('')}… — точку второй стороны`;
      }
      return pending.length
        ? 'Теперь вторую прямую (отметим угол между ними) или плоскость — грань / сечение (построим проекцию; Shift — задняя грань)'
        : 'Три точки — ∠ABC (вершина вторая); две прямые — угол между ними (скрещивающиеся — с параллельным переносом); прямая и грань — угол с плоскостью';
    case 'length':
      return names.length
        ? `Подпись ${names[0]}… — выберите вторую точку`
        : 'Кликните по ребру или отрезку (между двумя точками) или выберите две точки — у отрезка встанет подпись из поля ниже';
    case 'perpPlane': {
      const line = pending.find((p) => p.kind === 'line');
      if (line) return 'Плоскость пройдёт через эту прямую — выберите плоскость (грань или сечение), которой она перпендикулярна';
      if (names.length) return `Сечение через ${names[0]}… — выберите прямую, которой оно перпендикулярно`;
      return 'Точка, затем прямая — сечение через точку ⊥ прямой; или прямая, затем грань — плоскость через прямую ⊥ грани';
    }
    case 'parPlane':
      if (pending.some((p) => p.kind === 'line')) return 'Плоскость пройдёт через эту прямую — выберите прямую, которой она параллельна';
      if (names.length) return `Плоскость через ${names[0]}… — выберите грань или сечение, которым она параллельна (Shift — задняя грань)`;
      return 'Точка, затем грань или сечение — плоскость через точку ∥ ей; или две скрещивающиеся прямые — через первую ∥ второй';
    case 'planeLine':
      return pending.length
        ? 'Теперь вторая плоскость — построим линию пересечения (Shift — задняя грань)'
        : 'Выберите две плоскости: грани, сечения или построенные плоскости';
    case 'dihedral':
      return pending.length
        ? 'Теперь вторая плоскость — построим линейный угол (Shift — задняя грань)'
        : 'Кликните по ребру — двугранный угол при нём; или выберите две плоскости (грани, сечения) — угол между ними';
    case 'commonPerp':
      return pending.length ? 'Теперь вторая прямая, скрещивающаяся с первой' : 'Выберите две скрещивающиеся прямые';
    case 'vector':
      if (pending[0]?.kind === 'line') return 'Теперь вторая стрелка — построим сумму или разность векторов';
      return names.length ? `Вектор ${names[0]}… — выберите конец` : 'Выберите начало, затем конец вектора; сложить два вектора — кликните по двум готовым стрелкам';
    case 'symmetry':
      return names.length
        ? `Точка, симметричная ${names[0]}, — относительно чего? Кликните по точке, прямой или по грани / сечению (Shift — задняя грань)`
        : 'Выберите точку, затем центр, ось или плоскость симметрии';
    case 'shift':
      if (names.length === 2) return `Перенос ${names[0]} на вектор ${names[1]}… — выберите конец вектора`;
      return names.length
        ? `Перенос ${names[0]} на вектор… — кликните по стрелке или по двум точкам: началу и концу`
        : 'Выберите точку, которую переносим, затем вектор: готовую стрелку или две точки';
    case 'axes': return 'Выберите начало координат: из вершины прямого угла оси пойдут по рёбрам, из другой точки — вправо, вглубь и вверх';
    case 'coords': return 'Кликните по точке — рядом с буквой встанут её координаты в выбранной системе; «Все точки» — подписать сразу все';
    case 'planeEq': return 'Кликните по грани или сечению — на чертеже появится уравнение этой плоскости (Shift — задняя грань)';
    case 'vecCoords': return names.length ? `Вектор ${names[0]}… — выберите конец` : 'Начало и конец вектора (или клик по готовой стрелке) — у стрелки встанут её координаты в выбранной системе';
    case 'normal': return 'Кликните по грани или сечению — построим вектор нормали с координатами (Shift — задняя грань)';
    case 'section':
      return names.length ? `Сечение ${names.join('')}… — ещё ${3 - names.length}` : 'Выберите три точки секущей плоскости';
    case 'circle':
      if (circleMode === 'radius') return 'Введите радиус и выберите центр горизонтальной окружности';
      if (circleMode === 'center') {
        if (names.length === 2) return 'Выберите третью точку в плоскости окружности или нажмите «Горизонтальная окружность» (Enter)';
        return names.length ? 'Выберите точку на окружности' : 'Выберите центр окружности';
      }
      return names.length ? `Выбрано точек: ${names.length} из 3` : 'Выберите три точки на окружности';
    case 'plane':
      return names.length
        ? `Плоскость ${names.join('')}… — ещё ${3 - names.length} (без тела: повторный клик по точке или Enter — горизонтальная плоскость через неё)`
        : 'Кликните по грани или выберите три точки. Без тела — плоскость-лист: три точки, одна точка (дважды) — горизонтально через неё, клик в пустоту — «пол» z = 0';
    case 'fill':
      return names.length >= 3
        ? `${names.join('')} — кликните по первой точке или Enter, чтобы закрасить`
        : 'Выберите вершины многоугольника по порядку';
    case 'level': return 'Кликните по боковому ребру или стенке на нужной высоте (или по точке) — сосуд наполнится до этого уровня; в двух сосудах — у каждого свой';
    case 'attention': return 'Кликните по точке или прямой — она замигает у всех учеников (кнопка есть только во время эфира)';
    case 'measure': {
      const first = pending[0];
      if (first) {
        const what = first.kind === 'point' ? `точка ${prettyName(first.name)}` : first.kind === 'line' ? 'прямая' : 'плоскость';
        return `Выбрана ${what} — теперь второй объект: точка, прямая, грань или сечение (Shift — задняя грань)`;
      }
      return 'Две точки — длина; точка и прямая / плоскость — расстояние; две прямые, прямая и плоскость, две плоскости — угол (∠ABC — командой «измерить ABC»); дважды по сечению или грани — площадь. Видно только вам';
    }
    case 'view': return 'Кликните по грани или сечению — чертёж повернётся перпендикулярно этой плоскости (Esc — отмена)';
    case 'extract': return 'Кликните по грани или сечению — рядом откроется эта плоскость в натуральной форме (Shift — задняя грань)';
    case 'color': return 'Клик по точке, отрезку или внутри сечения — окрасится выбранным цветом, Shift+клик по линии — прямая целиком (повторный клик снимает)';
    case 'rename': return 'Кликните по точке, чтобы дать ей другое имя (вершины тоже). Или двойной клик по точке';
    case 'hide': return 'Клик по точке или отрезку (кусок между соседними точками) — пропадёт с чертежа у учеников и в печати, построения останутся; Shift+клик по линии — прямая целиком. Здесь скрытое видно бледным, повторный клик вернёт';
    case 'erase': return 'Кликните по точке, прямой, окружности или сечению — уберётся шаг, который их построил (вместе с зависящими от него). Ctrl+Z вернёт';
    default: return 'Тяните мышью — чертёж поворачивается. Точку на ребре можно перетащить. Колёсико — масштаб';
  }
}

/** Какие попадания инструмент принимает сейчас (для подсветки под курсором). */
export function acceptedKinds(tool, pending = []) {
  switch (tool) {
    case 'point': return ['line', 'poly', 'face', 'empty'];
    case 'segment': return ['point'];
    case 'mid': return pending.length ? ['point'] : ['point', 'line'];
    case 'length': return pending.length ? ['point'] : ['point', 'line'];
    case 'line': return pending.length ? ['point'] : ['point', 'line'];
    case 'intersect': return pending[0]?.kind === 'circle' ? ['line'] : ['line', 'circle'];
    case 'trace': return pending.length ? ['face'] : ['line'];
    case 'parallel': {
      const hasP = pending.some((p) => p.kind === 'point');
      const hasL = pending.some((p) => p.kind === 'line');
      if (hasP) return ['line'];
      if (hasL) return ['point'];
      return ['point', 'line'];
    }
    case 'perp':
      if (pending.length > 1) return ['poly', 'face']; // точка на прямой — нужна плоскость
      return pending.length ? ['line', 'poly', 'face'] : ['point'];
    case 'angle':
      if (!pending.length) return ['point', 'line'];
      return pending[0].kind === 'point' ? ['point'] : ['line', 'poly', 'face'];
    case 'perpPlane':
      if (!pending.length) return ['point', 'line'];
      return pending[0].kind === 'point' ? ['line'] : ['poly', 'face'];
    case 'parPlane':
      if (!pending.length) return ['point', 'line'];
      return pending[0].kind === 'point' ? ['poly', 'face'] : ['line'];
    case 'planeLine': return ['poly', 'face'];
    case 'dihedral': return pending.length ? ['poly', 'face'] : ['line', 'poly', 'face'];
    case 'commonPerp': return ['line'];
    case 'vector':
      if (!pending.length) return ['point', 'line'];
      return pending[0].kind === 'line' ? ['line'] : ['point'];
    case 'symmetry': return pending.length ? ['point', 'line', 'poly', 'face'] : ['point'];
    case 'shift': return pending.length === 1 ? ['point', 'line'] : ['point'];
    case 'axes': case 'coords': return ['point'];
    case 'vecCoords': return pending.length ? ['point'] : ['point', 'line'];
    case 'planeEq': case 'normal': return ['poly', 'face'];
    case 'section': case 'circle': return ['point'];
    case 'plane': return pending.length ? ['point'] : ['face', 'point', 'empty'];
    case 'fill': return ['point'];
    case 'level': return ['point', 'line', 'face'];
    case 'attention': return ['point', 'line'];
    case 'measure': return ['point', 'line', 'poly', 'face'];
    case 'color': return ['point', 'line', 'poly', 'face'];
    case 'view': case 'extract': return ['poly', 'face'];
    case 'rename': return ['point'];
    case 'hide': return ['point', 'line'];
    case 'erase': return ['point', 'line', 'poly', 'circle'];
    default: return [];
  }
}

/**
 * Выбрать из попадания то, что инструмент принимает (точка важнее линии,
 * линия важнее грани — как видит глаз).
 */
export function chooseHit(tool, pending, hit) {
  const ok = acceptedKinds(tool, pending);
  if (hit.point && ok.includes('point')) return { kind: 'point', name: hit.point };
  if (hit.circleTarget && ok.includes('circle')) {
    const circle = hit.circleTarget;
    if (!hit.line || pending[0]?.id === hit.line.id || circle.distance <= hit.line.distance) {
      return { ...circle, kind: 'circle' };
    }
  }
  if (hit.circle && ok.includes('circle')) return { kind: 'circle', id: hit.circle };
  if (hit.line && ok.includes('line')) return { kind: 'line', ...hit.line };
  if (hit.poly && ok.includes('poly')) return { kind: 'poly', id: hit.poly.id };
  if (hit.face && ok.includes('face')) {
    return {
      kind: 'face', id: hit.face.id, verts: hit.face.verts, pos: hit.face.pos, surface: hit.face.surface, center: hit.face.center,
    };
  }
  if (hit.ray && ok.includes('empty')) return { kind: 'empty', ray: hit.ray };
  return null;
}

const NOT_ARROW = 'Это не вектор — кликните по стрелке или по двум точкам: началу и концу';

/** Вектор под курсором: [начало, конец]; null — линия не стрелка. */
function arrowRef(model, target) {
  const l = model.lines.find((x) => x.id === target.id);
  if (l?.arrow && l.kind === 'segment' && Array.isArray(l.ref)) return l.ref;
  // Стрелка поверх ребра или отрезка: попали в них — вектор тот же
  const same = l && model.lines.find((x) => x.arrow && x.kind === 'segment' && Array.isArray(x.ref)
    && [x.a, x.b].every((p) => distToLine(p, l.p, l.u) <= 1e-6 * model.body.size)
    && (!target.pos || onSegment(target.pos, x)));
  return same ? same.ref : null;
}

const onSegment = (p, l) => {
  const t = paramOnLine(p, l.a, sub(l.b, l.a));
  return t >= -0.02 && t <= 1.02;
};

/** Точка по длине: расстояние — от ближнего к клику конца отрезка. */
function placeByLength(model, op, text) {
  const raw = String(text).trim();
  const d = dimensionValue(raw);
  if (!(d > 0)) return { pending: [], error: 'Длина — положительное число: 3, 2√3 или 5/2' };
  if (!Array.isArray(op.ref)) return { pending: [], error: 'По длине точка ставится на ребро или отрезок из двух точек' };
  const [A, B] = op.ref.map((n) => model.points[n].pos);
  const total = len(sub(B, A));
  if (d > total * (1 + 1e-9)) {
    return { pending: [], error: `Длина ${raw} больше отрезка ${op.ref.map(prettyName).join('')} (${String(Math.round(total * 100) / 100).replace('.', ',')}) — точка на него не попадёт` };
  }
  const { ratio, ...rest } = op;
  void ratio;
  const next = { ...rest, dist: raw, ...(op.t > 0.5 ? { distFrom: 1 } : {}) };
  next.t = next.distFrom ? 1 - d / total : d / total;
  return { pending: [], op: next };
}

/**
 * Клик инструмента.
 * @param hit — { point?: name, line?: { id, ref, t, ratio?, pos?, p?, u? }, face?: { id, verts }, poly?: { id }, shift? }
 * @returns {{ pending, op?, error?, attention?, paint?, rename?, hide?, view?, erase?, measure? }}
 */
export function toolClick(tool, pending, hit, model, {
  circleMode = 'through', circleRadius, frame = null, pointLength = '', vectorSign = '+', bySteps = false,
} = {}) {
  const target = chooseHit(tool, pending, hit);
  if (!target) {
    if (tool === 'point' && hit.point) return { pending, error: `Здесь уже есть точка ${prettyName(hit.point)}` };
    return { pending };
  }
  // Часть грани ступенчатого тела, у которой не все углы — вершины с
  // именами: плоскость по ней не назвать.
  // Круг основания тела вращения — плоскость: ссылка на неё по центру «(O)».
  if (target.kind === 'face' && !target.verts && target.surface === 'disk' && target.center && tool !== 'point') {
    target.verts = [target.center];
  }
  if (target.kind === 'face' && !target.verts && !(tool === 'point' && target.surface)
    && ['point', 'trace', 'perp', 'symmetry', 'angle', 'perpPlane', 'parPlane', 'planeLine', 'dihedral', 'plane', 'planeEq', 'normal'].includes(tool)) {
    return {
      pending,
      error: target.surface
        ? 'Боковая поверхность тела вращения — не плоскость: кликните по основанию или задайте плоскость тремя точками'
        : 'У этой части грани нет вершин с именами — задайте плоскость тремя точками (или дайте вершинам имена)',
    };
  }
  const name = () => nextFreeName(model);
  const pts = [...pending, target].filter((p) => p.kind === 'point').map((p) => p.name);
  const same = (a, b) => a.kind === b.kind && (a.kind === 'point' ? a.name === b.name : a.id === b.id);
  // Без тела: повторный клик по единственной точке «Плоскостью» — горизонтальный лист через неё
  if (tool === 'plane' && isEmptySpace(model) && pending.length === 1 && target.kind === 'point' && pending[0].name === target.name) {
    return { pending: [], op: { id: newOpId(), type: 'sheet', through: target.name, label: nextSheetLabel(model) } };
  }
  // Дважды по одной плоскости «Измерить» — её площадь.
  if (tool === 'measure' && pending.length === 1 && ['poly', 'face'].includes(target.kind) && same(pending[0], target)) {
    const ref = planeOfTarget(model, target);
    return ref ? { pending: [], measure: makeAreaMeasure(model, ref) } : { pending: [] };
  }
  if (pending.some((p) => same(p, target)) && !(tool === 'fill' && target.kind === 'point' && pending[0]?.name === target.name)) {
    return { pending };
  }

  switch (tool) {
    case 'point': {
      if (target.kind === 'empty') {
        // Без тела — точка на «пол» z = 0; у тела клик мимо ничего не ставит
        if (!isEmptySpace(model)) return { pending: [] };
        const P = groundPoint(target.ray, model.body.size);
        if (!P) return { pending: [] };
        return { pending: [], op: { id: newOpId(), type: 'freePoint', name: spaceName(model), at: [P.x, P.y, P.z].map(snapCoord) } };
      }
      if (target.kind === 'poly') {
        // Внутри листа, сечения, плоскости — точка в её плоскости
        const pg = model.polys.find((p) => p.id === target.id);
        const opId = pg?.base || target.id;
        const pop = model.opsById[opId];
        const plane = model.planes?.[opId] || (Array.isArray(pop?.pts) ? planeOfPts(model, pop.pts) : null);
        if (!plane || !hit.ray) return { pending: [] };
        const r = intersectLinePlane(hit.ray, plane, model.body.size);
        if (r.kind !== 'point') return { pending: [] };
        if (Array.isArray(pop?.pts) && pop.pts.length >= 3 && pop.type !== 'sheet') {
          const [A, B, C] = pop.pts.slice(0, 3).map((v) => model.points[v]?.pos);
          const st = A && B && C ? affineCoords(A, B, C, r.point) : null;
          if (st) {
            return {
              pending: [],
              op: {
                id: newOpId(), type: 'pointOnFace', name: name(), face: pop.pts.slice(0, 3),
                s: Math.round(st.s * 1000) / 1000, t: Math.round(st.t * 1000) / 1000,
              },
            };
          }
        }
        return { pending: [], op: { id: newOpId(), type: 'freePoint', name: isEmptySpace(model) ? spaceName(model) : name(), at: [r.point.x, r.point.y, r.point.z].map((x) => Math.round(x * 100) / 100) } };
      }
      if (target.kind === 'face' && target.surface) {
        // Поверхность тела вращения: боковая, круг основания, сфера
        const circle = model.body.circles?.[target.center];
        if (!circle || !target.pos) return { pending: [] };
        return {
          pending: [],
          op: {
            id: newOpId(), type: 'pointOnBody', name: name(), surface: target.surface, center: target.center,
            ...bodySurfaceParams(circle, target.surface, target.pos),
          },
        };
      }
      if (target.kind === 'face') {
        const [A, B, C] = target.verts.slice(0, 3).map((v) => model.points[v]?.pos);
        const st = target.pos && A && B && C ? affineCoords(A, B, C, target.pos) : null;
        if (!st) return { pending: [] };
        return {
          pending: [],
          op: {
            id: newOpId(), type: 'pointOnFace', name: name(), face: target.verts,
            s: Math.round(st.s * 1000) / 1000, t: Math.round(st.t * 1000) / 1000,
          },
        };
      }
      const op = { id: newOpId(), type: 'pointOnLine', name: name(), ref: target.ref, t: target.t };
      if (target.ratio) op.ratio = target.ratio;
      if (String(pointLength).trim()) return placeByLength(model, op, pointLength);
      return { pending: [], op };
    }
    case 'mid': {
      // Середина куска прямой под курсором (между соседними точками) или
      // двух выбранных точек. Шаг — обычная «точка на прямой, 1:1».
      const mid = (ref) => ({ pending: [], op: { id: newOpId(), type: 'pointOnLine', name: name(), ref, t: 0.5, ratio: [1, 1] } });
      if (target.kind === 'line') {
        const seg = segmentAt(model, target, target.pos);
        return seg ? mid(seg) : { pending: [], error: 'Кликните между двумя точками на прямой — или выберите две точки' };
      }
      if (!pending.length) return { pending: [target] };
      return mid([pending[0].name, target.name]);
    }
    case 'length': {
      // Подпись длины: кусок прямой под курсором или две точки. Текст и вид
      // (у отрезка / стрелкой) ставит редактор — из поля под панелью.
      const mark = (ref) => ({ pending: [], op: { id: newOpId(), type: 'lengthMark', ref, text: '' } });
      if (target.kind === 'line') {
        const seg = segmentAt(model, target, target.pos);
        return seg ? mark(seg) : { pending: [], error: 'Кликните между двумя точками на прямой — или выберите две точки' };
      }
      if (!pending.length) return { pending: [target] };
      return mark([pending[0].name, target.name]);
    }
    case 'segment':
    case 'line': {
      if (tool === 'line' && target.kind === 'line') {
        if (!Array.isArray(target.ref)) return { pending: [], error: 'Это уже прямая' };
        return { pending: [], op: { id: newOpId(), type: 'line', ref: target.ref } };
      }
      if (pts.length < 2) return { pending: [target] };
      return { pending: [], op: { id: newOpId(), type: tool, ref: [pts[0], pts[1]] } };
    }
    case 'intersect': {
      if (!pending.length) return { pending: [target] };
      const first = pending[0];
      const circle = first.kind === 'circle' ? first : target.kind === 'circle' ? target : null;
      if (circle) {
        const line = first.kind === 'line' ? first : target;
        const hits = lineCircleHits(model, line.ref, circle.ref);
        const distanceToClick = ({ point }) => {
          const p = circle.project(point);
          return Math.hypot(p.x - circle.x, p.y - circle.y);
        };
        const second = hits.length === 2 && circle.project && distanceToClick(hits[1]) < distanceToClick(hits[0]);
        return {
          pending: [],
          op: { id: newOpId(), type: 'lineCircle', name: name(), ref: line.ref, circle: circle.ref, ...(second ? { branch: 2 } : {}) },
        };
      }
      return { pending: [], op: { id: newOpId(), type: 'intersect', name: name(), l1: pending[0].ref, l2: target.ref } };
    }
    case 'trace': {
      if (!pending.length) return { pending: [target] };
      return { pending: [], op: { id: newOpId(), type: 'trace', name: name(), ref: pending[0].ref, plane: target.verts } };
    }
    case 'parallel': {
      const all = [...pending, target];
      const p = all.find((x) => x.kind === 'point');
      const l = all.find((x) => x.kind === 'line');
      if (!p || !l) return { pending: all };
      return { pending: [], op: { id: newOpId(), type: 'parallel', through: p.name, ref: l.ref } };
    }
    case 'perp': {
      // Точка, затем прямая или плоскость (грань, сечение, закраска).
      if (!pending.length) return { pending: [target] };
      const from = pending[0].name;
      if (target.kind === 'line') {
        // Точка на самой прямой — перпендикуляр строится в плоскости: ждём
        // третий клик.
        if (pointOnLineRef(model, from, target.ref)) return { pending: [...pending, target] };
        return { pending: [], op: { id: newOpId(), type: 'perp', name: nextFootName(model), from, ref: target.ref } };
      }
      const plane = planeOfTarget(model, target);
      if (!plane) return { pending };
      const onLine = pending.find((p) => p.kind === 'line');
      if (onLine) {
        return { pending: [], op: { id: newOpId(), type: 'perp', from, ref: onLine.ref, within: plane } };
      }
      // Из точки самой плоскости перпендикуляр восставляется — прямая без основания.
      const op = { id: newOpId(), type: 'perp', from, plane };
      if (pointInPlane(model, from, plane) !== true) op.name = nextFootName(model);
      return { pending: [], op };
    }
    case 'angle': {
      // Три точки — ∠ABC; прямая и прямая — угол между ними; прямая и
      // плоскость — угол с проекцией.
      if (!pending.length) return { pending: [target] };
      if (pending[0].kind === 'point') {
        if (pts.length < 3) return { pending: [...pending, target] };
        return { pending: [], op: { id: newOpId(), type: 'angleMark', pts: pts.slice(0, 3) } };
      }
      if (target.kind === 'line') {
        return { pending: [], op: { id: newOpId(), type: 'angleMark', l1: pending[0].ref, l2: target.ref } };
      }
      const plane = planeOfTarget(model, target);
      if (!plane) return { pending };
      return { pending: [], op: makeAngleOp(model, pending[0].ref, plane, newOpId()) };
    }
    case 'perpPlane': {
      // Точка → прямая: сечение через точку ⊥ прямой. Прямая → плоскость:
      // плоскость через прямую ⊥ плоскости (рисуется тоже сечением тела).
      if (!pending.length) {
        if (target.kind === 'line' && !Array.isArray(target.ref)) {
          return { pending: [], error: 'Плоскость проводится через прямую из двух точек — выберите ребро или отрезок' };
        }
        return { pending: [target] };
      }
      const first = pending[0];
      if (first.kind === 'point') {
        return { pending: [], op: { id: newOpId(), type: 'perpPlane', from: first.name, ref: target.ref, style: 'section' } };
      }
      const plane = planeOfTarget(model, target);
      if (!plane) return { pending };
      return { pending: [], op: { id: newOpId(), type: 'perpPlane', line: first.ref, plane, style: 'section' } };
    }
    case 'parPlane': {
      // Точка → плоскость или прямая → скрещивающаяся с ней прямая.
      if (!pending.length) {
        if (target.kind === 'line' && !Array.isArray(target.ref)) {
          return { pending: [], error: 'Плоскость проводится через прямую из двух точек — выберите ребро или отрезок' };
        }
        return { pending: [target] };
      }
      const first = pending[0];
      if (first.kind === 'line') {
        return { pending: [], op: { id: newOpId(), type: 'parPlane', line: first.ref, ref: target.ref, style: 'section' } };
      }
      const plane = planeOfTarget(model, target);
      if (!plane) return { pending };
      return { pending: [], op: { id: newOpId(), type: 'parPlane', from: first.name, plane, style: 'section' } };
    }
    case 'planeLine':
    case 'dihedral': {
      if (target.kind === 'line') {
        if (!Array.isArray(target.ref)) return { pending: [], error: 'Выберите ребро тела или две плоскости' };
        return { pending: [], op: makeDihedralOp(model, { edge: target.ref }, newOpId()) };
      }
      const plane2 = planeOfTarget(model, target);
      if (!plane2) return { pending };
      if (!pending.length) return { pending: [target] };
      const plane = planeOfTarget(model, pending[0]);
      return {
        pending: [],
        op: tool === 'dihedral'
          ? makeDihedralOp(model, { plane, plane2 }, newOpId())
          : { id: newOpId(), type: 'planeLine', plane, plane2 },
      };
    }
    case 'commonPerp':
      if (!pending.length) return { pending: [target] };
      return { pending: [], op: makeCommonPerpOp(model, pending[0].ref, target.ref, newOpId()) };
    case 'symmetry': {
      if (!pending.length) return { pending: [target] };
      const op = { id: newOpId(), type: 'image', name: name(), of: pending[0].name };
      if (target.kind === 'point') return { pending: [], op: { ...op, center: target.name } };
      if (target.kind === 'line') return { pending: [], op: { ...op, ref: target.ref } };
      const plane = planeOfTarget(model, target);
      return plane ? { pending: [], op: { ...op, plane } } : { pending };
    }
    case 'shift': {
      if (!pending.length) return { pending: [target] };
      let ref = pts.slice(1, 3);
      if (target.kind === 'line') {
        ref = arrowRef(model, target);
        if (!ref) return { pending, error: NOT_ARROW };
      } else if (pts.length < 3) return { pending: [...pending, target] };
      if (ref[0] === ref[1]) return { pending: pending.slice(0, 1), error: 'Начало и конец вектора — разные точки' };
      return { pending: [], op: { id: newOpId(), type: 'image', name: name(), of: pts[0], by: [{ k: '1', ref }] } };
    }
    case 'vector':
      if (target.kind === 'line') {
        const ref = arrowRef(model, target);
        if (!ref) return { pending, error: NOT_ARROW };
        if (!pending.length) return { pending: [target] };
        const first = arrowRef(model, pending[0]);
        return {
          pending: [],
          op: { id: newOpId(), type: 'vectorSum', from: first[0], by: [{ k: '1', ref: first }, { k: vectorSign === '-' ? '-1' : '1', ref }] },
        };
      }
      if (pts.length < 2) return { pending: [target] };
      return { pending: [], op: { id: newOpId(), type: 'vector', ref: [pts[0], pts[1]] } };
    case 'axes': {
      const ends = axesFromVertex(model, target.name);
      return { pending: [], op: { id: newOpId(), type: 'axes', center: target.name, ...(ends ? { pts: ends } : {}) } };
    }
    case 'coords': case 'vecCoords': case 'planeEq': case 'normal': {
      // frame — выбранная учителем система координат (id шага осей)
      if (!model.frames.length) return { pending: [], error: 'Сначала постройте систему координат — инструмент «Оси» или команда «оси A»' };
      const sys = frame ? { frame } : {};
      if (tool === 'vecCoords') {
        if (target.kind === 'line') {
          const ref = arrowRef(model, target);
          if (!ref) return { pending: [], error: NOT_ARROW };
          return { pending: [], op: { id: newOpId(), type: 'vecCoords', ref, ...sys } };
        }
        if (pts.length < 2) return { pending: [target] };
        return { pending: [], op: { id: newOpId(), type: 'vecCoords', ref: pts.slice(0, 2), ...sys } };
      }
      if (tool !== 'coords') {
        const plane = planeOfTarget(model, target);
        if (!plane) return { pending: [], error: 'По этой поверхности плоскость не назвать — кликните по грани или сечению' };
        return { pending: [], op: { id: newOpId(), type: tool, plane, ...sys } };
      }
      const now = frame || model.frames[model.frames.length - 1].id;
      if (model.points[target.name]?.coords?.frame === now) {
        return { pending: [], error: `Координаты ${prettyName(target.name)} уже подписаны` };
      }
      return { pending: [], op: { id: newOpId(), type: 'coords', pts: [target.name], ...sys } };
    }
    case 'section':
      if (pts.length < 3) return { pending: [...pending, target] };
      return { pending: [], op: { id: newOpId(), type: 'section', ...(bySteps ? { bySteps: true } : {}), pts: pts.slice(0, 3) } };
    case 'circle':
      if (circleMode === 'radius') {
        return { pending: [], op: { id: newOpId(), type: 'circle', center: target.name, radius: circleRadius } };
      }
      if (pts.length < 3) return { pending: [...pending, target] };
      return {
        pending: [],
        op: circleMode === 'center'
          ? { id: newOpId(), type: 'circle', center: pts[0], through: pts[1], plane: pts }
          : { id: newOpId(), type: 'circle', pts },
      };
    case 'plane':
      if (isEmptySpace(model)) {
        // Без тела плоскость — лист: три точки, «пол» (клик в пустоту)
        if (target.kind === 'empty') return pending.length ? { pending } : { pending: [], op: { id: newOpId(), type: 'sheet', z: 0, label: nextSheetLabel(model) } };
        if (pts.length < 3) return { pending: [...pending, target] };
        return { pending: [], op: { id: newOpId(), type: 'sheet', pts: pts.slice(0, 3), label: nextSheetLabel(model) } };
      }
      if (target.kind === 'empty') return { pending };
      if (target.kind === 'face') {
        if (!target.verts) return { pending: [], error: 'У этой части грани нет вершин с именами — выберите три точки' };
        return { pending: [], op: { id: newOpId(), type: 'plane', pts: target.verts } };
      }
      if (pts.length < 3) return { pending: [...pending, target] };
      return { pending: [], op: { id: newOpId(), type: 'plane', pts: pts.slice(0, 3) } };
    case 'level': {
      // Жидкость до высоты точки (через неё) или места клика на ребре /
      // стенке (у цилиндра и конуса рёбер нет — кликают по поверхности).
      // Несколько тел: уровень — в том сосуде, по которому кликнули.
      const body = model.body;
      const part = target.kind === 'face' ? body.faces.find((f) => f.id === target.id)?.part
        : target.kind === 'line' ? model.lines.find((l) => l.id === target.id)?.part
          : target.kind === 'point' ? model.points[target.name]?.part : undefined;
      const inPart = body.parts && part != null ? { part } : {};
      if (target.kind === 'point') return { pending: [], op: { id: newOpId(), type: 'level', through: target.name, ...inPart } };
      let pos = target.pos;
      if (Array.isArray(target.ref) && Number.isFinite(target.t)) {
        const A = model.points[target.ref[0]]?.pos;
        const B = model.points[target.ref[1]]?.pos;
        if (A && B) pos = add(A, mul(sub(B, A), target.t));
      }
      if (!pos) return { pending: [] };
      const vessel = inPart.part != null ? body.parts[part].body : body;
      const zs = vessel.extent ? vessel.extent.map((p) => p.z) : vessel.order.map((v) => vessel.vertices[v].z);
      const zmin = Math.min(...zs);
      const h = Math.round((pos.z - zmin) * 100) / 100;
      if (h <= 0) return { pending: [], error: 'Кликните по стенке сосуда выше дна' };
      return { pending: [], op: { id: newOpId(), type: 'level', h, ...inPart } };
    }
    case 'rename':
      return { pending: [], rename: { name: target.name } };
    case 'hide':
      // Не операция журнала: скрытие — оформление, решает редактор. Клик по
      // линии — кусок между соседними точками, Shift — прямая целиком.
      if (target.kind === 'point') return { pending: [], hide: { name: target.name } };
      if (!hit.shift) {
        const seg = segmentAt(model, target, target.pos);
        if (seg) return { pending: [], hide: { segment: lineColorKey(seg) } };
      }
      return { pending: [], hide: { line: lineColorKey(target.ref) } };
    case 'measure': {
      // Не операция журнала: измерение видит только учитель.
      if (!pending.length) return { pending: [target] };
      const a = measureObject(model, pending[0]);
      const b = measureObject(model, target);
      if (!a || !b) return { pending: [] };
      return { pending: [], measure: makeMeasure(a, b) };
    }
    case 'erase': {
      // Не операция журнала: редактор удаляет шаг, построивший объект.
      const opId = stepOfTarget(model, target);
      if (opId) return { pending: [], erase: { opId } };
      const what = target.kind === 'point' ? 'Вершина' : 'Ребро';
      return { pending: [], error: `${what} — часть самого тела, её не удалить (тело меняется кнопкой «Новый чертёж»)` };
    }
    case 'color':
      // Цвет — оформление, не шаг журнала: решает редактор. Клик по линии —
      // кусок между соседними точками, Shift — прямая целиком (и когда с
      // одной стороны точек нет).
      if (target.kind === 'point') return { pending: [], paint: { name: target.name } };
      if (target.kind === 'poly') return { pending: [], paint: { poly: target.id } };
      if (target.kind === 'face') {
        // Грань красится, если по ней построена плоскость (инструмент «Плоскость»).
        const pg = model.polys.find((p) => p.faceId === target.id);
        if (pg) return { pending: [], paint: { poly: pg.id } };
        return { pending: [], error: 'Чтобы закрасить грань, сначала постройте по ней плоскость (инструмент «Плоскость», клик по грани)' };
      }
      if (!hit.shift) {
        const seg = segmentAt(model, target, target.pos);
        if (seg) return { pending: [], paint: { segment: lineColorKey(seg) } };
      }
      return { pending: [], paint: { line: lineColorKey(target.ref) } };
    case 'view': {
      // Не операция журнала: повернуть чертёж перпендикулярно плоскости.
      const normal = target.kind === 'poly' ? polyNormal(model, target.id) : model.body.faces.find((f) => f.id === target.id)?.n;
      return normal ? { pending: [], view: { normal } } : { pending: [] };
    }
    case 'extract': {
      // Не операция журнала: второе окно рядом с чертежом.
      const key = flatKeyOf(model, target);
      return key ? { pending: [], extract: key } : { pending: [], error: 'Эта поверхность не плоская — кликните по основанию или сечению' };
    }
    case 'attention':
      // Не операция журнала: «смотрите сюда» уходит в эфир отдельно.
      return target.kind === 'point'
        ? { pending: [], attention: { points: [target.name], lines: [] } }
        : { pending: [], attention: { points: [], lines: [target.id] } };
    case 'fill': {
      if (pending.length >= 3 && pending[0].name === target.name) {
        return { pending: [], op: { id: newOpId(), type: 'fill', pts: pending.map((p) => p.name) } };
      }
      return { pending: [...pending, target] };
    }
    default:
      return { pending: [] };
  }
}

/** Id шага, который построил точку / линию / многоугольник; null — это тело. */
export function stepOfTarget(model, target) {
  if (target.kind === 'circle') return target.id;
  let step = -1;
  if (target.kind === 'point') step = model.points[target.name]?.step ?? -1;
  else if (target.kind === 'line') step = model.lines.find((l) => l.id === target.id)?.step ?? -1;
  else if (target.kind === 'poly') step = model.polys.find((pg) => pg.id === target.id)?.step ?? -1;
  return step >= 0 ? model.steps[step]?.op.id || null : null;
}

/**
 * Правый клик: что под курсором и что с этим можно сделать. Действия — те же,
 * что у инструментов «Цвет», «Скрыть», «Имя», «Удалить», «Вынести» (их и
 * спрашиваем), только инструмент менять не нужно.
 * @returns {null | {
 *   kind, name?, segment?: [string, string], polyId?,
 *   paint?, paintLine?, hide?, hideLine?, rename?, erase?, view?, extract?,
 * }} null — пустое место
 */
export function contextActions(model, hit) {
  const kind = ['point', 'circle', 'line', 'poly', 'face'].find((k) => hit[k]);
  if (!kind) return null;
  // Только выбранный объект: иначе инструмент взял бы то, что за ним.
  const only = (shift = false) => ({ [kind]: hit[kind], ray: hit.ray, shift });
  const ask = (tool, shift) => toolClick(tool, [], only(shift), model);
  const out = {
    kind,
    paint: ask('color').paint,
    hide: ask('hide').hide,
    erase: ask('erase').erase,
    view: ask('view').view,
    extract: ask('extract').extract,
  };
  if (kind === 'point') {
    out.name = hit.point;
    out.rename = ask('rename').rename;
  }
  if (kind === 'line') {
    out.segment = segmentAt(model, hit.line, hit.line.pos);
    out.paintLine = ask('color', true).paint;
    out.hideLine = ask('hide', true).hide;
  }
  if (kind === 'poly') out.polyId = hit.poly.id;
  return out;
}

/**
 * Плоскость под кликом как ссылка: грань — имена вершин, сечение/плоскость/
 * закраска — имена их точек, перпендикулярная или параллельная — id шага.
 */
function planeOfTarget(model, target) {
  if (target.kind === 'face') return target.verts || null;
  const op = model.opsById[model.polys.find((p) => p.id === target.id)?.base || target.id];
  if (['perpPlane', 'parPlane', 'sheet'].includes(op?.type)) return op.id;
  return op?.pts || null;
}

/** Попадание инструмента → объект измерения (measure.js). */
function measureObject(model, target) {
  if (target.kind === 'point') return { kind: 'point', name: target.name };
  if (target.kind === 'line') return { kind: 'line', ref: target.ref };
  const ref = planeOfTarget(model, target);
  return ref ? { kind: 'plane', ref } : null;
}

/** Enter у «Закрасить»: замкнуть многоугольник. */
export function finishPending(tool, pending, model = null, circleMode = 'through') {
  if (tool === 'circle' && circleMode === 'center' && pending.length === 2) {
    return { pending: [], op: { id: newOpId(), type: 'circle', center: pending[0].name, through: pending[1].name } };
  }
  if (tool === 'fill' && pending.length >= 3) {
    return { pending: [], op: { id: newOpId(), type: 'fill', pts: pending.map((p) => p.name) } };
  }
  // Без тела: Enter после одной точки — горизонтальный лист через неё
  if (tool === 'plane' && model && isEmptySpace(model) && pending.length === 1 && pending[0].kind === 'point') {
    return { pending: [], op: { id: newOpId(), type: 'sheet', through: pending[0].name, label: nextSheetLabel(model) } };
  }
  return { pending };
}

/** Плоскость по именам точек модели; null — их нет или на одной прямой. */
function planeOfPts(model, names) {
  if (names.length === 1) return circlePlane(model.body, names[0]);
  const [A, B, C] = names.slice(0, 3).map((n) => model.points[n]?.pos);
  return A && B && C ? planeFromPoints(A, B, C, model.body.size) : null;
}


// --- перемещение поставленных точек --------------------------------------------
//
// Двигать можно только точку, поставленную на прямую (pointOnLine): у неё
// один свободный параметр — доля t. Точки пересечения и следы производные —
// они едут сами, когда двигаются точки, через которые они построены. Это и
// нужно на уроке: неудачно поставил M — след X улетел за куб — сдвинул M.

/** Операция, поставившая точку name, если точку можно двигать. */
export function draggableOp(scene, name) {
  return (scene?.ops || []).find(
    (o) => ['pointOnLine', 'pointOnFace', 'freePoint', 'pointOnBody', 'pointOnCircle'].includes(o.type) && o.name === name,
  ) || null;
}

/**
 * Перетаскивание точки без тела (по горизонтали, с Shift — по высоте), точки
 * на поверхности тела вращения и на его окружности.
 * @returns {object|null} поля шага, которые меняются
 */
export function dragOpPatch(model, op, frame, x, y, { shiftKey = false } = {}) {
  const ray = frame.unproject(x, y);
  const size = model.body.size;
  if (op.type === 'freePoint') {
    const P = { x: op.at[0], y: op.at[1], z: op.at[2] };
    let plane;
    if (shiftKey) {
      const h = Math.hypot(ray.u.x, ray.u.y) || 1;
      const n = { x: ray.u.x / h, y: ray.u.y / h, z: 0 };
      plane = { n, d: n.x * P.x + n.y * P.y };
    } else plane = { n: { x: 0, y: 0, z: 1 }, d: P.z };
    const r = intersectLinePlane(ray, plane, size);
    if (r.kind !== 'point') return null;
    const Q = shiftKey ? { x: P.x, y: P.y, z: r.point.z } : r.point;
    return { at: [Q.x, Q.y, Q.z].map(snapCoord) };
  }
  if (op.type === 'pointOnCircle') {
    const c = model.body.circles?.[op.center];
    if (!c?.axis) return null;
    const r = intersectLinePlane(ray, { n: c.axis, d: c.axis.x * c.c.x + c.axis.y * c.c.y + c.axis.z * c.c.z }, size);
    if (r.kind !== 'point') return null;
    return { angle: bodySurfaceParams(c, 'disk', r.point).angle };
  }
  if (op.type === 'pointOnBody') {
    const f = pickFace(frame, x, y);
    if (!f) return null;
    const bf = model.body.faces.find((q) => q.id === f.id);
    if (!bf || bf.surface !== op.surface || bf.center !== op.center) return null;
    const r = intersectLinePlane(ray, { n: bf.n, d: bf.d }, size);
    if (r.kind !== 'point') return null;
    return bodySurfaceParams(model.body.circles[op.center], op.surface, r.point);
  }
  return null;
}

/** Сцена с новыми полями шага. */
export function setOpFields(scene, opId, patch) {
  return { ...scene, ops: (scene.ops || []).map((o) => (o.id === opId ? { ...o, ...patch } : o)) };
}

/** Точка грани под курсором: луч взгляда ∩ плоскость грани. */
export function facePointAt(model, frame, faceId, x, y) {
  const bf = model.body.faces.find((f) => f.id === faceId);
  if (!bf || !frame.unproject) return null;
  const r = intersectLinePlane(frame.unproject(x, y), { n: bf.n, d: bf.d }, model.body.size);
  return r.kind === 'point' ? r.point : null;
}

/**
 * Цель перетаскивания для точки грани: плоскость по трём первым точкам и,
 * если это грань тела, её многоугольник — за край точка не уедет.
 */
export function faceDragTarget(model, op) {
  const [A, B, C] = op.face.slice(0, 3).map((v) => model.points[v]?.pos);
  if (!A || !B || !C) return null;
  const plane = planeFromPoints(A, B, C, model.body.size);
  if (!plane) return null;
  const isFace = op.face.every((v) => model.body.vertices[v]);
  const poly = isFace ? op.face.map((v) => model.body.vertices[v]) : null;
  return { kind: 'face', A, B, C, plane, poly };
}

/** Новые (s, t) точки грани по курсору; null — курсор вне грани. */
export function dragFacePosition(target, frame, x, y, size = 1) {
  const r = intersectLinePlane(frame.unproject(x, y), target.plane, size);
  if (r.kind !== 'point') return null;
  if (target.poly && !pointInConvexPolygon(target.poly, r.point, target.plane.n, 1e-9 * size)) return null;
  const st = affineCoords(target.A, target.B, target.C, r.point);
  return st ? { s: Math.round(st.s * 1000) / 1000, t: Math.round(st.t * 1000) / 1000 } : null;
}

/** Прямая, по которой ездит точка операции: { p, u } в пространстве. */
export function lineOfOp(model, op) {
  if (Array.isArray(op.ref)) {
    const A = model.points[op.ref[0]]?.pos;
    const B = model.points[op.ref[1]]?.pos;
    return A && B ? { p: A, u: sub(B, A) } : null;
  }
  const l = model.lines.find((x) => x.id === op.ref);
  return l ? { p: l.p, u: l.u } : null;
}

/**
 * Доля t по положению курсора: проекция на экранный образ прямой. Точка,
 * стоявшая на ребре (0 ≤ t ≤ 1), с ребра не съезжает; точка на продолжении
 * ездит свободно (в разумных пределах).
 */
export function dragPosition(line, project, x, y, { onSegment = true } = {}) {
  const a = project(line.p);
  const b = project(add(line.p, line.u));
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const L2 = dx * dx + dy * dy;
  if (L2 < 1e-6) return null;
  let t = ((x - a.x) * dx + (y - a.y) * dy) / L2;
  t = onSegment ? Math.min(1, Math.max(0, t)) : Math.min(4, Math.max(-3, t));
  const snapped = snapPosition(t, Math.sqrt(L2));
  // Концы отрезка — это уже существующие точки; стоять ровно на них незачем.
  if (onSegment && (snapped.t <= 0.005 || snapped.t >= 0.995)) {
    return { t: Math.min(0.99, Math.max(0.01, snapped.t)) };
  }
  return snapped;
}

/** Сцена с новым положением точки (ratio уходит, если его нет в pos). */
export function setOpPosition(scene, opId, pos) {
  return {
    ...scene,
    ops: (scene.ops || []).map((o) => {
      if (o.id !== opId) return o;
      if (o.type === 'pointOnFace') return { ...o, s: pos.s, t: pos.t };
      const next = { ...o, t: pos.t };
      if (pos.ratio) next.ratio = pos.ratio; else delete next.ratio;
      // Точку сдвинули рукой — заданной длины у неё больше нет.
      delete next.dist;
      delete next.distFrom;
      return next;
    }),
  };
}

/** Нормаль многоугольника модели (сечение, плоскость, закраска); null — вырожден. */
export function polyNormal(model, id) {
  const pg = model.polys.find((p) => p.id === id);
  if (!pg || pg.pts.length < 3) return null;
  // Нормаль Ньюэлла — устойчива и для почти вырожденных углов.
  const n = { x: 0, y: 0, z: 0 };
  pg.pts.forEach((a, i) => {
    const b = pg.pts[(i + 1) % pg.pts.length];
    n.x += (a.y - b.y) * (a.z + b.z);
    n.y += (a.z - b.z) * (a.x + b.x);
    n.z += (a.x - b.x) * (a.y + b.y);
  });
  return Math.hypot(n.x, n.y, n.z) > 1e-12 ? n : null;
}
