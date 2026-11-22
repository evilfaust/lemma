import { expect, it } from 'vitest';
import { dailyLibraryResults, dailyResultsCsv } from '../utils/dailyLibraryResults';
it('сохраняет источник, максимум, неизвестные оценки и один ID реального выполнения', () => {
  const rows = dailyLibraryResults({ tests: [{ id: 't', title: 'Домашняя', series: 's' }], assignments: [{ id: 'a', test: 't', student_name: '=cmd', state: 'submitted', grading_state: 'graded', score: 0, max_score: 21, entry_mode: 'score', result_source: 'teacher' },
    { id: 'b', test: 't', state: 'submitted', grading_state: 'awaiting_review', score: 10, max_score: 21, credit_kind: 'ordinary', credit_id: 'o', needs_review: true }],
    source_results: [{ id: 'o', source: 'scan', state: 'submitted', grading_state: 'graded', score: 10, max_score: 30 }] });
  expect(rows[0]).toMatchObject({ source: 'paper', percent: 0, execution: 'daily:a' });
  expect(rows[1]).toMatchObject({ percent: null, execution: 'ordinary:o' }); expect(rows[2]).toMatchObject({ max_score: 30, percent: 33, execution: 'ordinary:o' });
  const csv = dailyResultsCsv(rows); expect(csv).toContain("'=cmd"); expect(csv).toContain('Только общий балл'); expect(csv).toContain('Требуется пересмотр зачёта');
});
