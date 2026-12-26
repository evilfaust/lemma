// Рейтинг экзамена / зачёта (v3.9.618) — чистая логика, тесты —
// `__tests__/examRating.test.js`.
//
// Экзамен в журнале — блок колонок (`journal_blocks`, kind exam|credit). Здесь
// по его частям считается СУММА баллов и МЕСТО ученика, в одном классе или в
// нескольких сразу: у экзаменов разных классов, связанных в один рейтинг,
// одинаковый ключ `rating.key`.
//
// Настройка — `journal_blocks.rating` (json, миграция 1796700000):
//   { on, key, skip: [id колонок], cuts: { 5, 4, 3 } | null, classes: [{ group, name }] }
//   skip    — части, которые в сумму не идут (новая часть идёт сама);
//   cuts    — с какой суммы ставится оценка; нет — подсказка итога прежняя,
//             средняя по частям;
//   classes — классы рейтинга: по ним видно, что второй класс учителю закрыт.
//
// Сумма и место в базу НЕ пишутся: их считают из отметок при каждом показе.
//
// Правила (решение пользователя 26.12.2026, ведомость «Экзамен Геометрия»):
//   • в сумму идут баллы и оценка 2–5; тест в процентах и зачёт — нет;
//   • «4+» = 4,5, «5−» = 5: плюс добавляет полбалла, минус не отнимает;
//   • пусто, «—», «н», «w» = 0; без единой отметки ученик в рейтинг не входит;
//   • при равной сумме место общее: «5–6».

import {
  columnScale, formatNumber, GRADE_TONE, isExamBlock, markKey, resolveCell,
} from './classJournal';

const GRADES = [5, 4, 3];
const round2 = (n) => Math.round(n * 100) / 100;

/** Границы оценок в баллах: только полный убывающий набор, иначе null. */
export function normalizeCuts(cuts) {
  if (!cuts || typeof cuts !== 'object') return null;
  const [five, four, three] = GRADES.map((g) => (cuts[g] == null || cuts[g] === '' ? NaN : Number(cuts[g])));
  if (![five, four, three].every((n) => Number.isFinite(n) && n >= 0)) return null;
  return five > four && four > three ? { 5: five, 4: four, 3: three } : null;
}

/** Что не так с границами в форме: '' — всё в порядке или не заданы вовсе. */
export function cutsError(cuts) {
  const filled = GRADES.filter((g) => cuts?.[g] != null && cuts[g] !== '');
  if (!filled.length) return '';
  if (filled.length < GRADES.length) return 'Заполните все три границы или оставьте все пустыми';
  return normalizeCuts(cuts) ? '' : 'Граница «5» должна быть выше «4», а «4» — выше «3»';
}

/** Настройка рейтинга блока; null — рейтинга нет. */
export function ratingOf(block) {
  const r = block?.rating;
  if (!isExamBlock(block) || !r || typeof r !== 'object' || !r.on) return null;
  return {
    on: true,
    key: typeof r.key === 'string' ? r.key : '',
    skip: Array.isArray(r.skip) ? r.skip : [],
    cuts: normalizeCuts(r.cuts),
    classes: Array.isArray(r.classes) ? r.classes.filter((c) => c?.group) : [],
  };
}

/** Может ли часть войти в сумму: ручная, в баллах или с оценкой 2–5. */
export function canSumPart(col) {
  return !!col && !col.online && col.role === 'work' && ['points', 'grade'].includes(columnScale(col));
}

export const cutsText = (cuts) => (cuts
  ? GRADES.map((g) => `«${g}» от ${formatNumber(cuts[g])}`).join(' · ') : '');

export function gradeBySum(sum, cuts) {
  if (sum == null || !cuts) return null;
  return GRADES.find((g) => sum >= cuts[g] - 1e-9) || 2;
}

/** Баллы клетки в сумму; null — отметки нет. У пересдачи — лучшая попытка. */
export function partPoints(col, cell) {
  if (cell?.value == null) return null;
  if (columnScale(col) !== 'grade') return cell.value;
  return Math.min(5, cell.value + (cell.mod === '+' ? 0.5 : 0));
}

/** Название части без регистра, «ё» и лишних пробелов — части классов сводятся по нему. */
export const partKey = (title) => String(title || '').toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ').trim();

/**
 * Ученики одного класса с суммой.
 * exam — { block, group: { id, name }, columns (как из mergeColumns), students,
 *          marksIndex, attendance? }
 * → { rating, parts, rows: [{ student, group, blockId, cells: [{ text, points, tip }],
 *     sum, total, waiting: [названия], missing: [названия] }] }
 */
export function classRating({ block, group, columns = [], students = [], marksIndex = new Map(), attendance = new Map() }) {
  const rating = ratingOf(block);
  const own = columns.filter((c) => c.blockId === block.id && !c.hidden);
  const skip = new Set(rating?.skip || []);
  const parts = own.filter((c) => canSumPart(c) && !skip.has(c.id));
  const totalCol = own.find((c) => c.role === 'total');
  const cellOf = (col, student) => resolveCell(col, marksIndex.get(markKey(col.id, student.id)), undefined, {
    views: false,
    attendance: col.lessonId ? attendance.get(`${col.lessonId}|${student.id}`) : undefined,
  });
  const rows = students.filter((s) => !s.former).map((student) => {
    let sum = 0;
    let marked = 0;
    const waiting = [];
    const missing = [];
    const cells = parts.map((col) => {
      const cell = cellOf(col, student);
      const points = partPoints(col, cell);
      if (points != null) { sum += points; marked += 1; }
      else if (cell.wait || cell.absent) waiting.push(col.title);
      else if (!cell.skip) missing.push(col.title);
      return { text: cell.text, points, tip: cell.tip || '' };
    });
    return {
      student, group, blockId: block.id, cells,
      sum: marked ? round2(sum) : null,
      total: totalCol ? cellOf(totalCol, student) : null,
      waiting, missing,
    };
  });
  return { block, group, rating, parts, rows };
}

/**
 * Места по убыванию суммы. Равные суммы делят место: from–to.
 * → Map<ключ строки, { from, to, of }>; строки без суммы места не получают.
 */
export function rankPlaces(rows, keyOf = (r) => r.key) {
  const ranked = rows.filter((r) => r.sum != null).sort((a, b) => b.sum - a.sum);
  const places = new Map();
  for (let i = 0; i < ranked.length;) {
    let j = i;
    while (j + 1 < ranked.length && ranked[j + 1].sum === ranked[i].sum) j += 1;
    for (let k = i; k <= j; k += 1) places.set(keyOf(ranked[k]), { from: i + 1, to: j + 1, of: ranked.length });
    i = j + 1;
  }
  return places;
}

export const placeText = (place) => (!place ? ''
  : place.from === place.to ? String(place.from) : `${place.from}–${place.to}`);

/**
 * Общий рейтинг классов.
 * lists — результаты `classRating`, первым — открытый класс.
 * Колонки частей сводятся по названию (одинаковые названия — по порядку);
 * части, которых нет в каком-то классе, перечислены в `mismatched`.
 * → { parts: [{ key, title }], rows, classes, mismatched, max }
 *   строка: { key, student, group, blockId, cells, sum, total, grade, place,
 *             classPlace, waiting, missing }
 */
export function mergeRatings(lists = []) {
  const parts = [];
  const at = new Map();
  const keysOf = lists.map(({ parts: own }) => {
    const seen = new Map();
    return own.map((col) => {
      const base = partKey(col.title);
      const n = (seen.get(base) || 0) + 1;
      seen.set(base, n);
      const key = `${base}#${n}`;
      if (!at.has(key)) { at.set(key, parts.length); parts.push({ key, title: col.title }); }
      return key;
    });
  });
  const mismatched = lists.length < 2 ? [] : parts
    .filter((p) => keysOf.some((keys) => !keys.includes(p.key))).map((p) => p.title);

  // Ученик двух классов сдавал один экзамен — в рейтинге он один раз, с
  // лучшей суммой.
  const byStudent = new Map();
  lists.forEach((list, l) => list.rows.forEach((row) => {
    const cells = parts.map(() => null);
    row.cells.forEach((cell, i) => { cells[at.get(keysOf[l][i])] = cell; });
    const next = { ...row, key: row.student.id, cells, grade: gradeBySum(row.sum, list.rating?.cuts) };
    const prev = byStudent.get(next.key);
    if (!prev || (next.sum ?? -1) > (prev.sum ?? -1)) byStudent.set(next.key, next);
  }));

  const all = [...byStudent.values()];
  const places = rankPlaces(all);
  const inClass = new Map(lists.map((l) => [l.block.id, rankPlaces(all.filter((r) => r.blockId === l.block.id))]));
  const rows = all
    .map((r) => ({ ...r, place: places.get(r.key) || null, classPlace: inClass.get(r.blockId)?.get(r.key) || null }))
    .sort((a, b) => (b.sum ?? -1) - (a.sum ?? -1)
      || String(a.student.name || '').localeCompare(String(b.student.name || ''), 'ru'));
  return {
    parts, rows, mismatched,
    classes: lists.map((l) => ({ id: l.group?.id || '', name: l.group?.name || '', blockId: l.block.id })),
    max: rows.length && rows[0].sum != null ? rows[0].sum : null,
  };
}

/** Классы рейтинга, которых нет среди загруженных: удалены или закрыты учителю. */
export function missingClasses(rating, loadedGroupIds = []) {
  const have = new Set(loadedGroupIds);
  return (rating?.classes || []).filter((c) => !have.has(c.group));
}

function rowTip(row, common) {
  const lines = [];
  if (row.place) lines.push(`Место ${placeText(row.place)} из ${row.place.of}${common ? ' в общем рейтинге' : ''}`);
  if (common && row.classPlace) lines.push(`В классе — ${placeText(row.classPlace)} из ${row.classPlace.of}`);
  if (row.waiting.length) lines.push(`Не сдано: ${row.waiting.join(', ')} — в сумме 0`);
  if (row.missing.length) lines.push(`Нет отметки: ${row.missing.join(', ')} — в сумме 0`);
  return lines.join('\n');
}

const SUM_COL = 'sum';
const PLACE_COL = 'place';

/**
 * «Сумма» и «Место» перед «Итогом» — поверх готовой сетки (после buildGrid и
 * свёртки тем): в средние, долги, отзывы и настройки колонок они не попадают.
 * Подсказка пустого итога при заданных границах — по сумме.
 * ratings — Map<id блока, { rating, merged, loading? }>.
 */
export function projectExamRatings(columns, grid, ratings = new Map()) {
  if (!ratings.size) return { columns, grid };
  const plan = []; // { index } — исходная колонка, { computed, blockId, day } — новая
  columns.forEach((col, index) => {
    const own = col.blockId && ratings.has(col.blockId);
    if (own) {
      const isTotal = col.role === 'total';
      const placed = plan.some((p) => p.computed && p.blockId === col.blockId);
      const add = () => [SUM_COL, PLACE_COL].forEach((computed) => plan.push({ computed, blockId: col.blockId, day: col.day }));
      if (isTotal && !placed) add();
      plan.push({ index });
      const next = columns[index + 1];
      if (!isTotal && !placed && next?.blockId !== col.blockId) add(); // блок без «Итога»
    } else plan.push({ index });
  });
  if (!plan.some((p) => p.computed)) return { columns, grid };

  const rowsOf = new Map([...ratings].map(([id, r]) => [
    id, new Map(r.merged.rows.filter((x) => x.blockId === id).map((x) => [x.key, x])),
  ]));
  const isCommon = (id) => ratings.get(id).merged.classes.length > 1;

  const rows = grid.rows.map((row) => ({
    ...row,
    cells: plan.map((p) => {
      if (p.computed) {
        const own = rowsOf.get(p.blockId)?.get(row.student.id);
        const text = !own || own.sum == null ? ''
          : p.computed === SUM_COL ? formatNumber(own.sum)
            // Второй класс ещё грузится: место по одному классу не показываем.
            : ratings.get(p.blockId).loading ? '…' : placeText(own.place);
        return {
          kind: 'computed', stored: '', value: null, grade: null, tone: null, comment: '',
          textTone: own?.waiting.length ? 'wait' : null, text, tip: text ? rowTip(own, isCommon(p.blockId)) : '',
        };
      }
      const cell = row.cells[p.index];
      const col = columns[p.index];
      const r = ratings.get(col.blockId);
      if (!r?.rating.cuts || col.role !== 'total' || columnScale(col) !== 'grade'
        || !['empty', 'hint'].includes(cell.kind)) return cell;
      const own = rowsOf.get(col.blockId)?.get(row.student.id);
      // Не сдавал: средняя по одному тесту итогом экзамена не притворяется.
      if (!own || own.sum == null) return { ...cell, kind: 'empty', text: '', textTone: null, pending: false, tip: cell.comment || '' };
      const tip = `Сумма ${formatNumber(own.sum)} → ${own.grade} (${cutsText(r.rating.cuts)}) — подсказка, итог ставит учитель`;
      return own.waiting.length
        ? { ...cell, kind: 'hint', text: 'w?', textTone: 'hint', pending: true, tip: `${tip}\nНе сдано: ${own.waiting.join(', ')} — итог после пересдачи` }
        : { ...cell, kind: 'hint', text: `≈${own.grade}`, textTone: 'hint', pending: false, tip };
    }),
  }));
  const current = rows.filter((r) => !r.student.former);
  return {
    columns: plan.map((p) => (p.computed ? {
      key: `rating:${p.computed}:${p.blockId}`, id: null, computed: p.computed, readOnly: true,
      title: p.computed === SUM_COL ? 'Сумма' : 'Место', blockId: p.blockId, role: p.computed, day: p.day,
      scale: p.computed, no_avg: true, category: '', note: '',
      commonWith: ratings.get(p.blockId).merged.classes.length,
    } : columns[p.index])),
    grid: {
      rows,
      colStats: plan.map((p, i) => {
        if (!p.computed) return grid.colStats[p.index];
        const sums = p.computed === SUM_COL
          ? current.map((r) => rowsOf.get(p.blockId)?.get(r.student.id)?.sum).filter((x) => x != null) : [];
        return {
          filled: current.filter((r) => r.cells[i].text).length, total: current.length, retaken: 0,
          avg: sums.length ? sums.reduce((s, x) => s + x, 0) / sums.length : null,
        };
      }),
    },
  };
}

/** Заливка суммы: доля от лучшей, 0…1 (для окна «Рейтинг»). */
export const sumHeat = (sum, max) => (sum == null || !(max > 0) ? 0 : Math.max(0, Math.min(1, sum / max)));

export const gradeTone = (grade) => GRADE_TONE[grade] || null;

// ─── Связь экзаменов разных классов ─────────────────────────────────────────

/** Классы, куда можно завести такой же экзамен: тот же год, не архив, не курс. */
export function targetGroups(groups = [], group, yearOf = (g) => g.year) {
  return groups.filter((g) => g.id !== group?.id && !g.archived && g.kind !== 'course'
    && yearOf(g) === yearOf(group));
}

/** Название для другого класса: «… 10 Профиль» → «… 10 юг». */
export function titleForGroup(title, from, to) {
  const t = String(title || '');
  return from && t.includes(from) ? t.split(from).join(to || '') : t;
}

/**
 * Колонки такого же экзамена. columns — записи `journal_columns` блока по
 * порядку. Отметок, урока и онлайн-колонок (попытки у классов свои) не берём.
 * → { specs: [{ sourceId, data }], skipped: [названия] }
 */
export function copyExamColumns(columns = []) {
  const FIELDS = ['title', 'date', 'category', 'scale', 'max_score', 'thresholds', 'weight', 'no_avg', 'role', 'format', 'note', 'view'];
  const manual = columns.filter((c) => (c.source || 'manual') === 'manual' && c.ref?.type !== 'daily_test');
  return {
    specs: manual.map((c) => ({
      sourceId: c.id,
      data: Object.fromEntries(FIELDS.filter((f) => c[f] != null && c[f] !== '').map((f) => [f, c[f]])),
    })),
    skipped: columns.filter((c) => !manual.includes(c)).map((c) => c.title),
  };
}

/** Не входящие в сумму части другого класса — по названиям частей исходного. */
export function mapSkip(skip = [], fromColumns = [], toColumns = []) {
  const titles = new Set(fromColumns.filter((c) => skip.includes(c.id)).map((c) => partKey(c.title)));
  return toColumns.filter((c) => titles.has(partKey(c.title))).map((c) => c.id);
}

/** Объединение списков классов рейтинга без повторов. */
export function mergeClasses(...lists) {
  const byId = new Map();
  lists.flat().forEach((c) => { if (c?.group) byId.set(c.group, { group: c.group, name: c.name || '' }); });
  return [...byId.values()];
}

/** Ключ нового рейтинга: только буквы и цифры — идёт в фильтр запроса. */
export function newRatingKey() {
  return Array.from(crypto.getRandomValues(new Uint8Array(10)), (b) => b.toString(36).padStart(2, '0')).join('');
}
