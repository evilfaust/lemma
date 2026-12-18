// Печать работы «Копии на листе»: один и тот же вариант несколько раз на A4,
// горизонтальными полосами во всю ширину листа, между полосами — линия отреза.
//
// 🚨 Все полосы ОДНОЙ высоты — та же схема, что у экзаменационных билетов
// (utils/examTickets.js): лист делится на k равных полос, k подбирается по
// САМОМУ ДЛИННОМУ из печатаемых вариантов (замер в скрытой зоне той же
// ширины). Линии отреза стоят на всех листах в одних местах — пачку режут
// резаком за раз, а у короткого варианта свободное место остаётся внутри
// его полосы (под задачами или между ними).

import { CUT_MM, MM_PX } from './examTickets';

export { CUT_MM, MM_PX };

/** Лист A4: высота 296, а не 297 — округления печати выдавливали пустую страницу. */
export const COPIES_PAGE_MM = { w: 210, h: 296 };

/** Поля листа: у принтеров край 4–5 мм не печатается. */
export const COPIES_PAGE_PAD_MM = 6;

/** Внутренние отступы полосы от линий отреза и краёв листа. */
export const COPY_PAD_MM = { top: 3, bottom: 2, side: 4 };

export const MAX_COPIES_PER_PAGE = 8;
export const COPIES_PER_PAGE_OPTIONS = [2, 3, 4, 5, 6, 8];
export const COPIES_FONT_OPTIONS = [9, 10, 11, 12, 13, 14];

/** Ширина содержимого полосы: лист минус поля и боковые отступы полосы. */
export const copyContentWidthMm = () => COPIES_PAGE_MM.w - 2 * COPIES_PAGE_PAD_MM - 2 * COPY_PAD_MM.side;

/** Высота полосы при k копиях на листе. */
export function copyHeightMm(perPage) {
  const k = Math.max(1, perPage);
  return (COPIES_PAGE_MM.h - 2 * COPIES_PAGE_PAD_MM - CUT_MM * (k - 1)) / k;
}

/** Место под содержимое внутри полосы. */
export const copyRoomMm = (perPage) => copyHeightMm(perPage) - COPY_PAD_MM.top - COPY_PAD_MM.bottom;

/** Полмиллиметра запаса: замер в пикселях, округления печати — в точках. */
const SAFETY_MM = 0.5;

/** Сколько копий влезает на лист, если самый длинный вариант занимает contentMm. */
export function fitCopiesPerPage(contentMm) {
  for (let k = MAX_COPIES_PER_PAGE; k > 1; k -= 1) {
    if (copyRoomMm(k) >= contentMm + SAFETY_MM) return k;
  }
  return 1;
}

/** Выбор учителя → 'auto' или допустимое число. */
export function normalizePerPage(value) {
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 && n <= MAX_COPIES_PER_PAGE ? n : 'auto';
}

/**
 * Какие варианты печатаются: 'each' — каждый на своём листе, 'mix' —
 * вперемешку (1, 2, 1, 2 — соседи по парте получают разные), число —
 * только вариант с этим индексом. Несуществующий индекс → 'each'.
 */
export function normalizeVariantMode(value, count) {
  if (value === 'mix') return count > 1 ? 'mix' : 'each';
  if (Number.isInteger(value) && value >= 0 && value < count) return value;
  return 'each';
}

const gcd = (a, b) => (b ? gcd(b, a % b) : a);

/**
 * Листы: массив страниц, на каждой — индексы вариантов по полосам.
 * Лист всегда заполнен целиком. Вперемешку — столько листов, чтобы каждый
 * вариант получил одинаковое число копий (n / НОД(n, k)).
 */
export function copiesPages(count, perPage, mode) {
  const n = Math.max(0, count);
  const k = Math.max(1, perPage);
  if (!n) return [];
  const m = normalizeVariantMode(mode, n);
  if (Number.isInteger(m)) return [Array(k).fill(m)];
  if (m === 'each') return Array.from({ length: n }, (_, v) => Array(k).fill(v));
  const pages = n / gcd(n, k);
  return Array.from({ length: pages }, (_, p) => (
    Array.from({ length: k }, (_, i) => (p * k + i) % n)
  ));
}

/** Индексы вариантов, которые попадут на печать (в порядке работы). */
export function printedVariantIndexes(count, mode) {
  const m = normalizeVariantMode(mode, count);
  if (Number.isInteger(m)) return [m];
  return Array.from({ length: count }, (_, i) => i);
}

/**
 * Раскладка: k на листе, высота полосы, какие варианты не помещаются.
 * `heights` — `{ [индекс варианта]: мм }`, замер содержимого в скрытой зоне;
 * `indexes` — какие варианты печатаются.
 */
export function planCopies(heights, indexes, perPage) {
  const measured = indexes.map(i => heights?.[i]).filter(h => Number.isFinite(h));
  const maxContentMm = measured.length ? Math.max(...measured) : 0;
  const choice = normalizePerPage(perPage);
  const k = choice === 'auto' ? fitCopiesPerPage(maxContentMm) : choice;
  const room = copyRoomMm(k);
  const overflow = indexes.filter(i => Number.isFinite(heights?.[i]) && heights[i] > room + SAFETY_MM);
  return { perPage: k, copyMm: copyHeightMm(k), roomMm: room, maxContentMm, overflow };
}
