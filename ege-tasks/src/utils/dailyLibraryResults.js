// Единое чтение поверх источников. Физические попытки остаются в прежних коллекциях.
export function dailyLibraryResults(detail) {
  const tests = new Map((detail.tests || []).map(t => [t.id, t]));
  return [...(detail.assignments || []).map(a => ({ ...a, source: a.result_source === 'teacher' ? 'paper' : 'daily',
    title: tests.get(a.test)?.title || '', usage: tests.get(a.test)?.usage || 'homework', series: tests.get(a.test)?.series || '',
    execution: a.credit_kind ? `${a.credit_kind}:${a.credit_id}` : `daily:${a.id}` })), ...(detail.source_results || []).map(a => ({ ...a, execution: `ordinary:${a.id}` }))]
    .map(a => ({ ...a, rowKey: `${a.source}:${a.id}`, percent: a.state === 'submitted' && a.grading_state === 'graded' && a.max_score > 0 ? Math.round(a.score / a.max_score * 100) : null }));
}
export const DAILY_RESULT_SOURCES = { daily: 'ЕДТ', paper: 'Бумажный ввод', ordinary: 'Обычная выдача', scan: 'Сканированный бланк' };
export function dailyResultsCsv(rows) {
  // Значения пользователя не становятся формулами при открытии CSV в таблицах.
  const cell = value => '"' + String(value ?? '').replace(/^[=+@\-\t\r]/, "'$&").replaceAll('"', '""') + '"';
  return '\uFEFF' + [['Ученик', 'Источник', 'Выдача', 'Вариант', 'Состояние', 'Балл', 'Максимум', 'Процент', 'Полнота', 'Выполнено', 'Точность даты', 'Зафиксировано', 'Своевременность', 'Выполнение', 'Примечание'],
    ...rows.map(a => [a.student_name, DAILY_RESULT_SOURCES[a.source], a.title, a.variant, a.needs_review ? 'Требуется пересмотр зачёта' : a.state === 'submitted' ? a.grading_state === 'graded' ? 'Проверено' : 'Ожидает проверки' : a.state === 'started' ? 'Начат' : 'Не сдан',
      a.state === 'submitted' && a.grading_state === 'graded' ? a.score : '', a.max_score, a.percent, ({ score: 'Только общий балл', marks: 'Баллы по заданиям', answers: 'Ответы', credited_answers: 'Подробный зачёт', legacy: 'Обычная попытка' })[a.entry_mode] || 'Не уточнена',
      a.time_precision === 'unknown' ? '' : a.performed_at || a.submitted_at, ({ unknown: 'Неизвестна', day: 'День', exact: 'Дата и время' })[a.time_precision] || 'Прежняя запись', a.graded_at || '', ({ on_time: 'Вовремя', late: 'После срока' })[a.timeliness] || 'Не уточнена', a.execution, a.content_note || ''])].map(row => row.map(cell).join(';')).join('\r\n');
}
