import { beforeEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from 'antd';
const api = vi.hoisted(() => ({ getAttemptsBySession: vi.fn(), getAttemptsBySessionsFull: vi.fn(), getSession: vi.fn(), getMCTest: vi.fn(), getResultTestData: vi.fn(), getAchievements: vi.fn(), getSessionsByIds: vi.fn(), getAnswersForHeatmap: vi.fn(), getLessonsByMaterialId: vi.fn(), getResultTasks: vi.fn(), getShownTaskImages: vi.fn(), getTaskImageUrl: vi.fn(() => null), updateAttemptAnswer: vi.fn(), updateAttempt: vi.fn() }));
const auth = vi.hoisted(() => ({ canEdit: true }));
vi.mock('../services/pocketbase', () => ({ api }));
vi.mock('../contexts/AuthContext', () => ({ useOptionalAuth: () => auth }));
vi.mock('../components/MathRenderer', () => ({ default: ({ text }) => <span>{text}</span> }));
vi.mock('../components/worksheet/ClassRemediationModal', () => ({ default: () => null }));
import TeacherResultsDashboard from '../components/worksheet/TeacherResultsDashboard';
const session = { id: 'session', mc_test: 'mc' };
let answers;
beforeEach(() => {
  vi.resetAllMocks(); auth.canEdit = true;
  answers = [{ id: 'answer', attempt: 'attempt', task: 'task', answer_raw: '0', is_correct: false, expand: { task: { id: 'task', code: 'Задание из снимка', answer: '1' } } }];
  api.getAnswersForHeatmap.mockImplementation(async () => answers);
  api.getLessonsByMaterialId.mockResolvedValue([]); api.getResultTasks.mockResolvedValue([]); api.getShownTaskImages.mockResolvedValue([]);
  api.updateAttemptAnswer.mockImplementation(async (id, patch) => { answers = answers.map(a => a.id === id ? { ...a, ...patch } : a); });
  api.updateAttempt.mockResolvedValue({});
  api.getAchievements.mockResolvedValue([]);api.getSessionsByIds.mockResolvedValue([session]);api.getSession.mockResolvedValue(session);
  api.getAttemptsBySession.mockResolvedValue([{ id: 'attempt', session: 'session', student_name: 'Ученик', mc_variant: '1', status: 'submitted', score: 0, total: 1 }]);
  api.getMCTest.mockResolvedValue({ variants: [{ number: 1, tasks: [{ id: 'task', options: [{ text: 'Неверный', is_correct: false }, { text: 'Верный', is_correct: true }] }] }] });
});
it('раскрывает выбранную попытку и исправляет MC по исходному индексу, а не как число эталона', async () => {
  render(<App><TeacherResultsDashboard sessionId="session" initialExpandedAttemptId="attempt" /></App>);
  fireEvent.click(await screen.findByRole('button', { name: 'Исправить ответ' }));
  fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Исправленный ответ' }));
  fireEvent.click(await screen.findByText('Верный', { selector: '.ant-select-item-option-content' }));
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить ответ' }));
  await waitFor(() => expect(api.updateAttemptAnswer).toHaveBeenCalledWith('answer', { answer_raw: '1', answer_normalized: 1, is_correct: true }));
  expect(api.updateAttempt).toHaveBeenCalledWith('attempt', { score: 1 });
});
it('правит вписанный ответ тренировки прежней проверкой, сохраняя ручной зачёт соседнего', async () => {
  const rows = [{ key: 'q1', given: '2', correct: false }, { key: 'q2', given: '0', correct: true, manual: true }];
  api.getAttemptsBySession.mockResolvedValue([{ id: 'attempt', session: 'session', student_name: 'Ученик', mc_variant: '1', status: 'submitted', score: 1, total: 2, drill_answers: rows }]);
  api.getMCTest.mockResolvedValue({ answer_mode: 'input', variants: [{ number: 1, tasks: [{ key: 'q1', question: '1+0', answer: '1' }, { key: 'q2', question: '2+0', answer: '2' }] }] });
  render(<App><TeacherResultsDashboard sessionId="session" initialExpandedAttemptId="attempt" /></App>);
  await screen.findByText('$1+0$');fireEvent.click(screen.getByRole('button', { name: 'Исправить ответ' }));
  fireEvent.change(screen.getByRole('textbox', { name: 'Исправленный ответ' }), { target: { value: '1' } });
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить ответ' }));
  await waitFor(() => expect(api.updateAttempt).toHaveBeenCalledWith('attempt', { score: 2, drill_answers: [{ key: 'q1', given: '1', correct: true, edited_by_teacher: true }, rows[1]] }));
  expect(api.getAnswersForHeatmap).not.toHaveBeenCalled();expect(api.updateAttemptAnswer).not.toHaveBeenCalled();
});
it('viewer видит результат тренировки без кнопок изменения', async () => {
  auth.canEdit = false;
  api.getAttemptsBySession.mockResolvedValue([{ id: 'attempt', session: 'session', student_name: 'Ученик', mc_variant: '1', status: 'submitted', score: 0, total: 1, drill_answers: [{ key: 'q1', given: '2', correct: false }] }]);
  api.getMCTest.mockResolvedValue({ answer_mode: 'input', variants: [{ number: 1, tasks: [{ key: 'q1', question: '1+0', answer: '1' }] }] });
  render(<App><TeacherResultsDashboard sessionId="session" initialExpandedAttemptId="attempt" /></App>);
  await screen.findByText('$1+0$');expect(screen.queryByRole('button', { name: 'Исправить ответ' })).not.toBeInTheDocument();expect(screen.queryByRole('button', { name: 'Засчитать', exact: true })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Ещё попытка' })).not.toBeInTheDocument();expect(screen.queryByRole('button', { name: 'Другие действия' })).not.toBeInTheDocument();expect(screen.queryByRole('button', { name: 'Действия' })).not.toBeInTheDocument();
});
it('снимок теста не загрузился: видны имена и баллы, править ответы нельзя', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  api.getMCTest.mockRejectedValue(new Error('Нет связи'));
  render(<App><TeacherResultsDashboard sessionId="session" /></App>);
  expect(await screen.findByText(/Правка ответов теста временно недоступна/)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Ученик' })).toBeInTheDocument();expect(screen.queryByRole('button', { name: /задание 1/ })).not.toBeInTheDocument();
  log.mockRestore();
});
