// Клетки «А Б В Г» для ответа на соответствие: ученик ставит по цифре под
// буквой, а не догадывается, как записать их одной строкой. Пустая клетка
// хранится как «_» («2_31»), полностью пустой ответ — ''.
import { answerDigits, answerFormat } from './answerChecker';
import { splitAnswerTable } from './kimAnswerTable';

const LISTED = ['А', 'Б', 'В', 'Г', 'Д', 'Е'];
const hasItem = (text, letter) => new RegExp(`(^|[^а-яё])[*_$]*${letter}[*_$]*\\)`, 'im').test(text);

function listedLetters(statement) {
  for (let last = LISTED.length - 1; last >= 2; last -= 1) {
    if (hasItem(statement, LISTED[last]) && hasItem(statement, LISTED[last - 1])) return LISTED.slice(0, last + 1);
  }
  if (/(^|[^a-z])A([^a-z][^.]*[^a-z])D([^a-z]|$)/i.test(statement)) return ['A', 'B', 'C', 'D'];
  return /четыр/i.test(statement) ? LISTED.slice(0, 4) : null;
}

/**
 * @param {string} statement — условие
 * @returns {null | { letters: string[], text: string }} — буквы клеток и условие
 *   без пустой таблицы под ответ; null — ответ пишется строкой.
 */
export function answerCells(statement) {
  if (answerFormat(statement) !== 'match') return null;
  const table = splitAnswerTable(statement);
  if (table) return table;
  // Таблицы нет: буквы — по подписанным пунктам «Б) … Г)» или точкам A, B, C, D.
  const letters = listedLetters(statement);
  return letters && { letters, text: statement };
}

/** Ответ → содержимое клеток; null — он записан не цифрами по числу клеток. */
export function cellValues(value, count) {
  const raw = String(value ?? '').trim();
  if (!raw) return Array(count).fill('');
  if (raw.length === count && /^[\d_]+$/.test(raw)) return [...raw].map(ch => (ch === '_' ? '' : ch));
  const digits = answerDigits(raw);
  return digits.length === count ? [...digits] : null;
}

export function joinCells(cells) {
  return cells.some(Boolean) ? cells.map(ch => ch || '_').join('') : '';
}

/** Ответ записан полностью: у клеток — ни одной пустой. */
export function isAnswerFilled(value, cells) {
  return !!String(value ?? '').trim() && !(cells && String(value).includes('_'));
}
