// Тепловая карта результатов работы (v3.9.623): порядок «лесенкой», доли по
// классу и вариантам, кто неожиданно не решил. Без сети и React — тест
// resultsHeat.test.js. Строки и клетки берёт готовыми из buildResults.
import { solvedOf, sortRows } from './workResults';

const MIN_MAP = 3;        // меньше трёх сдавших — на карте не на что смотреть
const MIN_ROWS = 5;       // выводы «лёгкое / трудное для класса» — от пяти
const EASY = 0.75;        // лёгкое: решили три четверти остальных
const GAP = 0.25;         // заметно труднее — решивших меньше на четверть …
const GAP_PEOPLE = 2;     // … и хотя бы на двух человек: в группе из пяти четверть — это один
const HARDER = 3;         // столько более трудных должен решить сам
const HARD = 0.3;         // трудное: решили меньше трети остальных
const VARIANT_ROWS = 4;   // вариант сравниваем, если его писали хотя бы четверо
const VARIANT_GAP = 0.6;  // при таких малых числах меньшая разница — случайность

const filled = (results) => results.rows.filter((r) => r.cells);

export const canHeat = (results) => results.taskCount > 1 && filled(results).length >= MIN_MAP;

/** Ступень цвета доли решивших: 1 — почти все … 5 — почти никто; null — задания не было. */
export function heatLevel({ solved, of }) {
  if (!of) return null;
  const share = solved / of;
  return [0.9, 0.7, 0.5, 0.3].findIndex((edge) => share >= edge) + 1 || 5;
}

export const percentOf = ({ solved, of }) => (of ? Math.round((solved / of) * 100) : null);

const flagKey = (row, position) => `${row.id}|${position}`;
export const flagOf = (heat, row, position) => heat.flags.get(flagKey(row, position)) || '';

/**
 * «Неожиданно не решил» лёгкое — только тот, кто справился с чем-то заметно
 * труднее: иначе в работе, которую все написали на 90%, пометились бы все
 * ошибки подряд, а у слабого ученика — вся строка. Доля — по остальным ученикам.
 */
function findFlags(rows, positions, columns) {
  const flags = new Map();
  if (rows.filter((r) => r.cells).length < MIN_ROWS) return flags;
  for (const row of rows) {
    const mine = positions.filter((p) => row.cells?.[p]).map((position) => {
      const { solved, of } = columns.get(position);
      const { correct } = row.cells[position];
      return { position, correct, rest: of - 1, others: of > 1 ? (solved - (correct ? 1 : 0)) / (of - 1) : null };
    }).filter((x) => x.others != null);
    for (const x of mine) {
      if (x.correct && x.others <= HARD) flags.set(flagKey(row, x.position), 'hard');
      const harder = x.others - Math.max(GAP, GAP_PEOPLE / x.rest) + 1e-9;
      if (!x.correct && x.others >= EASY && mine.filter((y) => y.correct && y.others <= harder).length >= HARDER) {
        flags.set(flagKey(row, x.position), 'slip');
      }
    }
  }
  return flags;
}

/** Порядок заданий на карте. */
export const HEAT_ORDERS = [
  { value: 'easy', label: 'Сначала лёгкие' },
  { value: 'hard', label: 'Сначала трудные' },
  { value: 'number', label: 'По номерам' },
];

/**
 * Карта. order — easy | hard: по доле решивших, сильные ученики сверху;
 * number: по номерам и по фамилии. Задание без ответов — всегда в конце.
 * → { rows, positions, columns, variants, flags, slips, hard, skews }
 */
export function buildHeat(results, order = 'easy') {
  const byNumber = order === 'number';
  const rows = sortRows(results.rows, byNumber ? 'name' : 'score');
  const numbers = Array.from({ length: results.taskCount }, (_, i) => i + 1);
  const count = (variant) => new Map(numbers.map((p) => [p, solvedOf(results, p, variant)]));
  const columns = count();
  const rank = (p) => { // чем меньше, тем левее
    const { solved, of } = columns.get(p);
    return of ? (order === 'hard' ? solved : -solved) / of : 2;
  };
  const positions = byNumber ? numbers : [...numbers].sort((a, b) => rank(a) - rank(b) || a - b);

  const big = results.variants.map((variant) => ({ variant, rows: filled(results).filter((r) => r.variant === variant) }))
    .filter((v) => v.variant != null && v.rows.length >= VARIANT_ROWS);
  const variants = big.length < 2 ? [] : big.map(({ variant, rows: list }) => {
    const known = list.filter((r) => r.pct != null);
    return {
      variant, count: list.length, columns: count(variant),
      pct: known.length ? Math.round(known.reduce((sum, r) => sum + r.score / r.total, 0) / known.length * 100) : null,
    };
  });

  const flags = findFlags(rows, numbers, columns);
  const flagged = (row, kind) => numbers.filter((p) => flags.get(flagKey(row, p)) === kind);
  return {
    rows, positions, columns, variants, flags,
    slips: rows.map((row) => ({ row, positions: flagged(row, 'slip') })).filter((x) => x.positions.length),
    hard: numbers.map((position) => ({ position, rows: rows.filter((r) => flags.get(flagKey(r, position)) === 'hard') }))
      .filter((x) => x.rows.length),
    skews: numbers.flatMap((position) => {
      const parts = variants.map((v) => ({ variant: v.variant, ...v.columns.get(position) })).filter((x) => x.of >= VARIANT_ROWS);
      const shares = parts.map((x) => x.solved / x.of);
      return parts.length > 1 && Math.max(...shares) - Math.min(...shares) >= VARIANT_GAP - 1e-9 ? [{ position, parts }] : [];
    }),
  };
}

/** Кому и какие задачи дать на отработку задания — для окна «Работа над ошибками». */
export function fixSelection(results, position) {
  const tasks = new Map();
  const recipients = [];
  for (const row of results.rows) {
    const item = row.cells?.[position];
    const task = item && results.tasks.get(row.variant)?.get(position);
    if (!task?.taskId) continue;
    if (!tasks.has(task.taskId)) tasks.set(task.taskId, { taskId: task.taskId, code: task.code || '', fail: 0, total: 0, affected: new Set() });
    const known = tasks.get(task.taskId);
    known.total += 1;
    if (item.correct) continue;
    known.fail += 1;
    known.affected.add(row.key);
    recipients.push({ key: row.key, name: row.name });
  }
  return {
    title: `Задание №${position}`, recipients,
    tasks: [...tasks.values()].filter((t) => t.fail).map((t) => ({ ...t, rate: Math.round((t.fail / t.total) * 100) })),
  };
}
