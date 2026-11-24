import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import { checkAnswer } from '../utils/answerChecker';
import { remediationScore, remediationAnswer, currentAnswer, currentScore } from '../utils/workRemediation';
import { buildResultsTable, resultsSheets } from '../utils/resultsExport';
import { sessionSettingsChanged } from '../utils/attemptRetake';
const server = createRequire(import.meta.url)('../../../pocketbase/pb_hooks/work_answer_check_lib.js');
const remediation = { submitted_at: '2026-11-24', original_score: 1, total: 3, score: 2,
  answers: { t2: { answer_raw: '0,5', is_correct: true }, t3: { answer_raw: '', is_correct: false } },
  original_answers: { t2: { answer_raw: '2', is_correct: false }, t3: { answer_raw: '', is_correct: false } } };
describe('РНО: сохранение двух результатов', () => {
  it('форматирует снимок исходного ответа, включая пропуски', () => {
    expect(remediationScore({ score: 3, remediation })).toBe('1 / 2');
    expect(remediationAnswer({ remediation }, { task: 't2', answer_raw: 'изменён учителем' })).toBe('2 / 0,5');
    expect(remediationAnswer({ remediation }, { task: 't3' })).toBe('(пусто) / (пусто)');
    expect(remediationAnswer({ remediation }, { task: 't1' })).toBeNull();
  });
  it('выгружает историю, считая статистику по результату РНО', () => {
    const table = buildResultsTable({ attempts: [{ id: 'a1', status: 'submitted', student_name: 'Ученик', score: 1, total: 3,
      remediation, expand: { variant: { tasks: ['t1', 't2', 't3'] } } }], answersByAttempt: { a1: [
      { task: 't1', answer_raw: '3', is_correct: true }, { task: 't2', answer_raw: '2', is_correct: false }, { task: 't3', answer_raw: '', is_correct: false },
    ] } });
    expect(table.rows[0]).toMatchObject({ displayScore: '1 / 2', score: 2, pct: 67 });
    expect(table.summary.avgScore).toBe(2);
    expect(table.rows[0].items[2].correct).toBe(true);
    const sheets = resultsSheets(table, {}, { withTasks: true, withAnswers: true });
    expect(JSON.stringify(sheets)).toContain('2 / 0,5');
    expect(JSON.stringify(sheets)).toContain('1 / 2');
    expect(JSON.stringify(sheets)).toContain('0 / 1');
  });
  it('после переноса учитывает ручную правку учителя, сохраняя оба снимка', () => {
    const attempt = { score: 1, remediation: { ...remediation, applied: true } };
    const answer = { task: 't2', answer_raw: 'проверено учителем', is_correct: false };
    expect(currentScore(attempt)).toBe(1);
    expect(currentAnswer(attempt, answer)).toBe(answer);
    expect(remediationAnswer(attempt, answer)).toBe('2 / проверено учителем');
    expect(remediationScore(attempt)).toBe('1 / 1');
    expect(attempt.remediation.score).toBe(2);
  });
  it('обновляет настройку РНО при опросе сервера', () => {
    expect(sessionSettingsChanged({ allow_remediation: false }, { allow_remediation: true })).toBe(true);
  });
  it('сервер использует ту же проверку ответа, что и первоначальная сдача', () => {
    const raw = ['', ' ', '0', '-0,04', '0.5', '1/2', '$x = 5$', '$-\\frac{3}{4}$', '$10\\dfrac{1}{4}$', 'нет', 'x = 8', '1/0'];
    const correct = ['', '0', '1/2', '$0{,}5$', '$-\\frac{3}{4}$', '$10\\dfrac{1}{4}$', 'нет|да', '5|8'];
    for (const a of raw) for (const b of correct) expect(server.checkAnswer(a, b)).toEqual(checkAnswer(a, b));
  });
});
