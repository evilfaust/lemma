import { expect, it } from 'vitest';
import { resultRows, resultTableData, resultsCsv } from '../utils/resultAdapters';
import { editDrillAnswer } from '../utils/drillTest';
import { workbookParts } from '../utils/xlsxWriter';
it('различает совпавшие ID разных хранилищ и не выдумывает процент неизвестной оценки', () => {
  const rows = resultRows([{ id: 'same', record_kind: 'daily', source: 'paper', state: 'submitted', grading_state: 'graded', score: 0, max_score: 21 }, { id: 'same', record_kind: 'ordinary', source: 'paper', state: 'submitted', grading_state: 'incomplete', score: null, max_score: null }]);
  expect(rows.map(a => a.rowKey)).toEqual(['daily:same', 'ordinary:same']);expect(rows.map(a => a.percent)).toEqual([0, null]);
});
it('экспорт сохраняет видимость, неизвестную дату и полноту, Excel пишет строки безопасно', () => {
  const rows = resultRows([{ id: 'a', student_name: '  =SUM(A1)', source: 'drill', title: 'Тренировка', state: 'submitted', grading_state: 'graded', score: 1, max_score: 2, entry_mode: 'score', time_precision: 'unknown', submitted_at: '2026-11-22', results_hidden: true }]);
  const data = resultTableData(rows);expect(data.rows[0][10]).toBe('');expect(data.rows[0][9]).toBe('Только общий балл');expect(data.rows[0][14]).toBe('Скрыто от ученика');
  expect(resultsCsv(rows)).toContain("'  =SUM(A1)");
  const parts = workbookParts([{ name: 'Результаты', rows: [data.header, ...data.rows] }]);expect(parts['xl/worksheets/sheet1.xml']).toContain('inlineStr');expect(parts['xl/worksheets/sheet1.xml']).not.toContain('<f>');
});
it('правка выбранного ответа тренировки хранит исходный индекс 0 и сохраняет соседние ручные решения', () => {
  const attempt = { mc_variant: 1, drill_answers: [{ key: 'q1', given: 1, correct: false, manual: true }, { key: 'q2', given: 1, correct: true, manual: true }] };
  const test = { answer_mode: 'choice', variants: [{ number: 1, tasks: [{ key: 'q1', options: [{ text: 'Да', is_correct: true }, { text: 'Нет', is_correct: false }] }] }] };
  const patch = editDrillAnswer(attempt, test, 'q1', '0');expect(patch.score).toBe(2);expect(patch.drill_answers[0]).toEqual({ key: 'q1', given: 0, correct: true, edited_by_teacher: true });expect(patch.drill_answers[1]).toEqual(attempt.drill_answers[1]);
  expect(() => editDrillAnswer(attempt, test, 'q1', '99')).toThrow();expect(() => editDrillAnswer(attempt, test, 'missing', '0')).toThrow();
});
