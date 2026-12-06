/**
 * Фильтр домашних тестов в журнале класса (этап 4 DAILY_TESTS_REDESIGN.md).
 * Вид журнала, а не данные: колонки ЕДТ прячутся или остаются одни, средний
 * считается по видимым колонкам — как у фильтра периода. Контрольный домашний
 * тест (этап 5) — оценка наравне с работами, поэтому виден и «без домашних тестов».
 */

export const DAILY_FILTERS = [
  { value: 'all', label: 'Все' },
  { value: 'no_daily', label: 'Без домашних тестов' },
  { value: 'only_daily', label: 'Только домашние тесты' },
];
const VALUES = new Set(DAILY_FILTERS.map(f => f.value));

/** Колонка домашнего теста: найденная по назначениям или закреплённая в БД. */
export function isDailyJournalColumn(column) {
  return !!(column?.dailyTestId || column?.daily_test || column?.ref?.type === 'daily_test');
}

/** Домашний тест, отмеченный контрольным (этап 5): ссылка колонки несёт `control`. */
export function isDailyControlColumn(column) {
  return isDailyJournalColumn(column) && (column.ref?.control === true || column.dailyControl === true);
}

export function normalizeDailyFilter(value) {
  return VALUES.has(value) ? value : 'all';
}

/** Оставить ли колонку при выбранном фильтре. */
export function keepForDailyFilter(column, mode) {
  const filter = normalizeDailyFilter(mode);
  if (filter === 'all') return true;
  const daily = isDailyJournalColumn(column);
  if (filter === 'only_daily') return daily;
  return !daily || isDailyControlColumn(column);
}

export function filterDailyColumns(columns, mode) {
  return (columns || []).filter(column => keepForDailyFilter(column, mode));
}

const storageKey = groupId => `journal.dailyFilter.${groupId}`;

/** Выбор запоминается для класса в этом браузере; сбой хранилища — «Все». */
export function readDailyFilter(groupId) {
  if (!groupId) return 'all';
  try { return normalizeDailyFilter(localStorage.getItem(storageKey(groupId))); } catch { return 'all'; }
}

export function writeDailyFilter(groupId, mode) {
  if (!groupId) return;
  const filter = normalizeDailyFilter(mode);
  try {
    if (filter === 'all') localStorage.removeItem(storageKey(groupId));
    else localStorage.setItem(storageKey(groupId), filter);
  } catch { /* Выбор действует до перезагрузки. */ }
}
