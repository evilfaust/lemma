import { remediationScore } from './workRemediation';
export const RESULT_SOURCES = { daily: 'ЕДТ', paper: 'Бумажный ввод', ordinary: 'Обычная выдача', scan: 'Сканированный бланк', mc: 'Тест с выбором', drill: 'Тренировка', trig: 'Тригонометрия' };
export function resultRows(rows) {
  return rows.map(a => {
    const kind = a.record_kind || (a.link?.kind === 'daily' || a.test ? 'daily' : 'ordinary');
    const known = !a.needs_review && a.state === 'submitted' && a.grading_state === 'graded' && Number.isFinite(a.score) && Number.isFinite(a.max_score) && a.max_score > 0 && a.score >= 0 && a.score <= a.max_score;
    return { ...a, record_kind: kind, rowKey: `${kind}:${a.id}`, percent: known ? Math.round(a.score / a.max_score * 100) : null,
      execution: a.execution || (a.credit_kind ? `${a.credit_kind}:${a.credit_id}` : `${kind}:${a.id}`),
      delivery: a.session ? `session:${a.session}` : `daily:${a.test}`, group_names: a.group_names || [],
      link: a.link || (kind === 'daily' ? { kind: 'daily', id: a.id, series: a.series } : { kind: 'session', id: a.session, attempt: a.id }) };
  });
}
export function resultState(a) {
  if (a.exempt) return 'Освобождён';
  if (a.test_state === 'draft') return 'Черновик';
  if (a.test_state === 'cancelled') return 'Отменено · история сохранена';
  if (a.needs_review) return 'Требуется пересмотр зачёта';
  if (a.state === 'submitted') return a.grading_state === 'graded' ? 'Проверено' : a.grading_state === 'incomplete' ? 'Результат не уточнён' : 'Ожидает проверки';
  return a.attempt_blocked ? 'Ожидает допуска' : a.state === 'started' ? 'Начат' : 'Не сдан';
}
const completeness = a => ({ score: 'Только общий балл', marks: 'Баллы по заданиям', answers: 'Ответы', credited_answers: 'Подробный зачёт', legacy: 'Обычная попытка' })[a.entry_mode] || 'Не уточнена';
export function resultTableData(rows) {
  const header = ['Ученик', 'Класс', 'Источник', 'Выдача', 'Вариант', 'Состояние', 'Балл', 'Максимум', 'Процент', 'Полнота', 'Выполнено', 'Точность даты', 'Зафиксировано', 'Своевременность', 'Видимость', 'Выполнение', 'Примечание'];
  return { header, rows: rows.map(a => [a.student_name, a.group_names?.join(', ') || '', RESULT_SOURCES[a.source], a.title, a.variant, resultState(a),
    a.percent === null ? '' : remediationScore(a), a.max_score ?? '', a.percent ?? '', completeness(a),
    a.time_precision === 'unknown' ? '' : a.performed_at || a.submitted_at || '', ({ unknown: 'Неизвестна', day: 'День', exact: 'Дата и время' })[a.time_precision] || 'Прежняя запись',
    a.graded_at || '', ({ on_time: 'Вовремя', late: 'После срока' })[a.timeliness] || 'Не уточнена', a.results_hidden ? 'Скрыто от ученика' : 'По правилам исходной выдачи', a.execution, a.content_note || '']) };
}
export function resultsCsv(rows) {
  const { header, rows: data } = resultTableData(rows);
  const cell = value => '"' + String(value ?? '').replace(/^[\s\uFEFF]*[=+@\-]/, "'$&").replaceAll('"', '""') + '"';
  return '\uFEFF' + [header, ...data].map(row => row.map(cell).join(';')).join('\r\n');
}
