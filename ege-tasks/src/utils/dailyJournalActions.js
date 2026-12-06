/**
 * Домашний тест в журнале класса: «Отметить контрольным» и «Зачесть за работу»
 * (этап 5 DAILY_TESTS_REDESIGN.md). Чистая логика без сети.
 *
 * Контрольный — та же колонка ЕДТ, закреплённая с `ref.control = true`, порогами
 * и весом; идёт в средний и видна в режиме «Без домашних тестов».
 * Зачёт — обычные отметки журнала в колонке выбранной работы со ссылкой на ЕДТ
 * в комментарии. Попыток не создаётся (решение D2 и решение пользователя 06.12.2026).
 */
import {
  ABSENT, WAIT, columnScale, columnWeight, formatNumber, gradeFromPercent, normalizeThresholds,
} from './classJournal';
import { isDailyControlColumn, isDailyJournalColumn } from './journalDailyFilter';

export const CONTROL_CATEGORY = 'Контрольная';
const SUBMITTED = new Set(['passed', 'late', 'failed']);

/** Ссылка колонки ЕДТ с отметкой «контрольный»: тип и id теста не меняются. */
export function controlRef(column, control) {
  const base = column?.ref && typeof column.ref === 'object' ? column.ref : {};
  return { ...base, type: 'daily_test', id: base.id || column?.dailyTestId, control: !!control };
}

/** Начальные значения окна «Контрольный тест». */
export function controlDefaults(column) {
  const on = isDailyControlColumn(column);
  const t = normalizeThresholds(column?.thresholds);
  // Отметку ставят этим же окном, поэтому по умолчанию «да» и вес ×2.
  return { control: true, weight: on ? columnWeight(column) || 1 : 2, t5: t[5], t4: t[4], t3: t[3] };
}

/** Изменения колонки: отметка, пороги, вес; контрольная всегда идёт в средний. */
export function controlPatch(column, { control, weight, t5, t4, t3 }) {
  const patch = { ref: controlRef(column, control) };
  if (!control) return patch;
  const t = normalizeThresholds({ 5: t5, 4: t4, 3: t3 });
  return {
    ...patch,
    weight: Number(weight) > 0 ? Number(weight) : 1,
    thresholds: t,
    no_avg: false,
    ...(column?.category ? {} : { category: CONTROL_CATEGORY }),
  };
}

/** Процент ученика в колонке ЕДТ: ручная правка главнее результата сдачи. */
export function dailyPercent(cell) {
  if (!cell || cell.absent || cell.wait || cell.skip) return null;
  if (cell.kind === 'override' || cell.kind === 'manual') return Number.isFinite(cell.value) ? cell.value : null;
  if (cell.kind === 'online' && SUBMITTED.has(cell.status?.kind) && Number.isFinite(cell.status?.pct)) return cell.status.pct;
  return null;
}

/** Куда можно зачесть ЕДТ: колонки работ класса, кроме ЕДТ, аттестаций и подсказок блоков. */
export function creditTargets(columns = []) {
  return columns.filter(col => !isDailyJournalColumn(col) && !col.period
    && !(col.blockId && ['day', 'final'].includes(col.role)));
}

/** Процент в шкале колонки-цели (значение хранится текстом, как ввёл бы учитель). */
export function valueFromPercent(col, pct) {
  const p = Math.max(0, Math.min(100, pct));
  const scale = columnScale(col);
  if (scale === 'grade') return String(gradeFromPercent(p, col.thresholds));
  if (scale === 'pass') return p + 1e-9 >= normalizeThresholds(col.thresholds)[3] ? '1' : '0';
  if (scale === 'points' && Number(col.max_score) > 0) return String(Math.round((p * Number(col.max_score)) / 50) / 2);
  return String(Math.round(p));
}

/** Есть ли у ученика собственный результат в колонке-цели. */
export function targetState(cell) {
  if (!cell) return 'empty';
  if (cell.skip) return 'skip';
  if ((cell.kind === 'manual' || cell.kind === 'override') && !cell.absent && !cell.wait && cell.value != null) return 'own';
  if (cell.kind === 'online' && SUBMITTED.has(cell.status?.kind)) return 'own';
  return 'empty';
}

const STATE_REASON = { own: 'есть свой результат', skip: 'не писал по уважительной причине' };

/**
 * План зачёта: строки учеников с решением.
 * rows — [{ student, daily, target }] (клетки колонки ЕДТ и цели, `buildGrid(…, { views: false })`).
 * → [{ student, write: bool, reason, pct, value, comment }]
 */
export function planDailyCredit(rows, { dailyColumn, targetColumn }) {
  const title = dailyColumn?.title || 'домашний тест';
  return rows.map(({ student, daily, target }) => {
    const pct = dailyPercent(daily);
    if (pct == null) return { student, write: false, reason: 'нет результата ЕДТ', pct: null };
    const state = targetState(target);
    if (state !== 'empty') return { student, write: false, reason: STATE_REASON[state], pct };
    const value = valueFromPercent(targetColumn, pct);
    const was = target?.stored === ABSENT || target?.absent ? 'было: н' : target?.stored === WAIT || target?.wait ? 'было: w' : '';
    const comment = [`Зачтено по ЕДТ «${title}»: ${formatNumber(Math.round(pct))} %`, was, target?.comment || '']
      .filter(Boolean).join(' · ');
    return { student, write: true, reason: '', pct, value, comment };
  });
}
