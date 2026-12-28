/** Несданная работа у учителя: введённые ответы и «Принять как сданную» (3.9.638). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { App } from 'antd';

const api = vi.hoisted(() => Object.fromEntries([
  'getSession', 'getSessionsByIds', 'getMCTest', 'getAttemptsBySession', 'getAttempt', 'updateAttempt', 'getVariant', 'getAttemptAnswers',
  'batchCreateAttemptAnswers', 'batchUpdateAttemptAnswers', 'getAnswersForHeatmap', 'getResultTasks', 'getShownTaskImages', 'getTaskImageUrl',
  'getLessonsByMaterialId',
].map(k => [k, vi.fn()])));
const auth = vi.hoisted(() => ({ canEdit: true }));
vi.mock('../services/pocketbase', () => ({ api }));
vi.mock('../shared/services/pocketbase', () => ({ api }));
vi.mock('../contexts/AuthContext', () => ({ useOptionalAuth: () => auth }));
vi.mock('../components/MathRenderer', () => ({ default: ({ text }) => <span>{text}</span> }));
vi.mock('../components/worksheet/ClassRemediationModal', () => ({ default: () => null }));

import TeacherResultsDashboard from '../components/worksheet/TeacherResultsDashboard';
import { packDraft } from '../utils/attemptDraft';
import { draftResults, stillSolving } from '../utils/draftResults';
import { drillStudentTasks, isDrillTest } from '../utils/drillTest';
import { loadMCVariantTasks } from '../utils/attemptSubmission';

const tasks = [
  { id: 't1', statement_md: 'Найдите сумму', answer: '4' },
  { id: 't2', statement_md: 'Найдите разность', answer: '6' },
  { id: 't3', statement_md: 'Найдите частное', answer: '8' },
];
// Порядок на листе обратный порядку записи: номера берутся из order.
const order = [{ taskId: 't2', position: 0 }, { taskId: 't1', position: 1 }, { taskId: 't3', position: 2 }];
const variant = { id: 'v', number: 2, tasks: ['t1', 't2', 't3'], order };
const full = { ...variant, expand: { tasks } };
const draft = packDraft({ t1: ['4', 5], t2: ['7', 6] });
const attempt = {
  id: 'a1', session: 's', student: 'st', student_name: 'Белова Анна', status: 'started', total: 3, score: 0, variant: 'v',
  started_at: '2026-12-27 15:00:00.000Z', created: '2026-12-27 15:00:00.000Z', updated: '2026-12-27 15:42:00.000Z', draft, expand: { variant },
};
let stored;

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  auth.canEdit = true;
  stored = attempt;
  Object.values(api).forEach(f => f.mockReset().mockResolvedValue([]));
  api.getSession.mockResolvedValue({ id: 's', work: 'w', is_open: true });
  api.getSessionsByIds.mockResolvedValue([{ id: 's', work: 'w', is_open: true }]);
  api.getVariant.mockResolvedValue(full);
  api.getAttemptsBySession.mockImplementation(async () => [stored]);
  api.getAttempt.mockImplementation(async () => stored);
  api.updateAttempt.mockImplementation(async (id, data) => { stored = { ...stored, ...data, updated: '2026-12-29 10:00:00.000Z' }; return stored; });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

async function open() {
  render(<App><TeacherResultsDashboard sessionId="s" showMissing={false} initialExpandedAttemptId="a1" /></App>);
  return within(await screen.findByRole('dialog'));
}

describe('введено, но не отправлено', () => {
  it('ответы по номерам листа: верный, неверный с правильным, пустой', async () => {
    const panel = await open();
    expect(await panel.findByRole('heading', { name: 'Ответы: сейчас верно 1' })).toBeInTheDocument();
    expect(panel.getByText('Введено, но не отправлено: 2 из 3')).toBeInTheDocument();
    const rows = [...document.querySelectorAll('.wr-dr')].map(r => r.textContent);
    expect(rows[0]).toMatch(/^17, верный 6.*Найдите разность/);
    expect(rows[1]).toMatch(/^24 ✓.*Найдите сумму/);
    expect(rows[2]).toMatch(/^3не заполнено/);
    expect(screen.getByText('Пока никто не сдал')).toBeInTheDocument(); // в таблицу не попало
  });

  it('приём: вопрос, затем ответы, балл и время последнего сохранения', async () => {
    const panel = await open();
    fireEvent.click(await panel.findByRole('button', { name: 'Принять как сданную' }));
    expect(api.updateAttempt).not.toHaveBeenCalled();
    expect(panel.getByText('Принять работу с результатом 1 из 3?')).toBeInTheDocument();
    api.getAnswersForHeatmap.mockImplementation(async () => api.batchCreateAttemptAnswers.mock.calls[0][0]
      .map(r => ({ ...r, id: `ans-${r.task}`, expand: { task: tasks.find(t => t.id === r.task) } })));
    fireEvent.click(panel.getByRole('button', { name: 'Принять' }));
    expect(await panel.findByRole('heading', { name: 'Ошибки: 2' })).toBeInTheDocument();
    expect(api.updateAttempt).toHaveBeenCalledTimes(1);
    expect(api.updateAttempt.mock.calls[0][1]).toMatchObject({
      status: 'submitted', score: 1, total: 3, draft: null, submitted_at: attempt.updated, duration_seconds: 42 * 60,
    });
    expect(api.batchCreateAttemptAnswers.mock.calls[0][0].map(r => [r.task, r.answer_raw, r.is_correct]))
      .toEqual([['t2', '7', false], ['t1', '4', true], ['t3', '', false]]);
    expect(panel.queryByText(/не отправлено/)).toBeNull();
  });

  it('пишется то, что на сервере сейчас, а не то, что было на экране', async () => {
    const panel = await open();
    fireEvent.click(await panel.findByRole('button', { name: 'Принять как сданную' }));
    stored = { ...attempt, draft: packDraft({ t1: ['4', 5], t2: ['6', 9] }) };
    fireEvent.click(panel.getByRole('button', { name: 'Принять' }));
    await waitFor(() => expect(api.updateAttempt).toHaveBeenCalled());
    expect(api.updateAttempt.mock.calls[0][1].score).toBe(2);
  });

  it('ученик успел отправить сам — ничего не перезаписываем', async () => {
    const panel = await open();
    fireEvent.click(await panel.findByRole('button', { name: 'Принять как сданную' }));
    stored = { ...attempt, status: 'submitted', score: 3, draft: null };
    fireEvent.click(panel.getByRole('button', { name: 'Принять' }));
    expect(await screen.findByText('Ученик уже отправил работу сам')).toBeInTheDocument();
    expect(api.batchCreateAttemptAnswers).not.toHaveBeenCalled();
    expect(api.updateAttempt).not.toHaveBeenCalled();
  });

  it('ответы не записались — работа остаётся несданной', async () => {
    api.batchCreateAttemptAnswers.mockRejectedValue(new Error('x'));
    const panel = await open();
    fireEvent.click(await panel.findByRole('button', { name: 'Принять как сданную' }));
    fireEvent.click(panel.getByRole('button', { name: 'Принять' }));
    expect(await screen.findByText(/Не удалось принять работу/)).toBeInTheDocument();
    expect(api.updateAttempt).not.toHaveBeenCalled();
    expect(panel.getByRole('button', { name: 'Принять' })).toBeInTheDocument();
  });

  it('без права правки ответы видны, кнопки нет', async () => {
    auth.canEdit = false;
    const panel = await open();
    expect(await panel.findByRole('heading', { name: /сейчас верно 1/ })).toBeInTheDocument();
    expect(panel.queryByRole('button', { name: 'Принять как сданную' })).toBeNull();
  });

  it('нет связи — «Повторить», вариант удалён — так и сказано', async () => {
    api.getVariant.mockRejectedValueOnce(Object.assign(new Error('x'), { status: 0 }));
    const panel = await open();
    fireEvent.click(await panel.findByRole('button', { name: 'Повторить' }));
    expect(await panel.findByRole('heading', { name: /сейчас верно 1/ })).toBeInTheDocument();
    cleanup();
    stored = { ...attempt, expand: {} };
    expect(await (await open()).findByText(/Вариант этой работы удалён/)).toBeInTheDocument();
  });
});

describe('тренировка из генератора', () => {
  const option = (text, ok) => ({ text, is_correct: ok });
  const mcTest = {
    id: 'm', shuffle_mode: 'per_student', answer_mode: 'choice',
    variants: [{ number: 1, tasks: [1, 2, 3, 4].map(n => ({ key: `v1-q${n}`, question: `${n}+1`, answer: `${n + 1}`,
      options: [option(`${n + 1}`, true), option('70', false), option('80', false), option('90', false)] })) }],
  };
  const drill = { ...attempt, id: 'd8', variant: '', mc_variant: 1, total: 4, expand: {} };

  it('варианты перемешаны у каждого — проверяется то, что видел ученик', async () => {
    expect(isDrillTest(mcTest)).toBe(true);
    const content = { ...await loadMCVariantTasks(mcTest, 1, drill.id), mcTest };
    expect(content.tasks).toEqual(drillStudentTasks(mcTest.variants[0], { shuffleMode: 'per_student', seedBase: 'd8', variantNumber: 1 }));
    const right = content.tasks.map(t => t.mc_options.findIndex(o => o.is_correct));
    expect(right.some(i => i !== 0)).toBe(true); // иначе перемешивание не проверено
    const answers = Object.fromEntries(content.tasks.slice(0, 3).map((t, i) => [t.id, [i === 2 ? (right[i] + 1) % 4 : right[i], 1]]));
    const result = draftResults({ ...drill, draft: packDraft(answers) }, content);
    expect(result).toMatchObject({ score: 2, total: 4, filled: 3 });
    expect(result.items.map(i => i.correct)).toEqual([true, true, false, false]);
    expect(result.items[0].full.text).toMatch('2');
    expect(result.items[3].blank).toBe(true);
  });
});

it('«ещё решает» — сохраняли меньше десяти минут назад', () => {
  const at = Date.parse('2026-12-27T15:42:00Z');
  expect(stillSolving(attempt, at + 9 * 60000)).toBe(true);
  expect(stillSolving(attempt, at + 11 * 60000)).toBe(false);
});
