import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { App as AntApp } from 'antd';
import { regradeAnswer } from '../utils/answerChecker';

// Панель результатов: учитель исправляет сам ответ ученика (неверно
// распознанный бланк) — ответ перепроверяется, балл попытки пересчитывается.

const mockApi = vi.hoisted(() => ({
  getAttemptsBySession: vi.fn(),
  getAttemptsBySessionsFull: vi.fn(),
  getSession: vi.fn(),
  getMCTest: vi.fn(),
  getAchievements: vi.fn(),
  getSessionsByIds: vi.fn(),
  getAnswersForHeatmap: vi.fn(),
  getLessonsByMaterialId: vi.fn(async () => []),
  getResultTasks: vi.fn(async () => []),
  getShownTaskImages: vi.fn(async () => []), getTaskImageUrl: vi.fn(() => null),
  getBlankPhotoUrl: vi.fn(() => 'https://files.test/blank.jpg'),
  updateAttemptAnswer: vi.fn(),
  updateAttempt: vi.fn(),
}));
vi.mock('../services/pocketbase', () => ({ api: mockApi, default: {} }));
vi.mock('../components/MathRenderer', () => ({ default: ({ text }) => <span>{text}</span> }));
vi.mock('../components/worksheet/ClassRemediationModal', () => ({ default: () => null }));

// eslint-disable-next-line import/first
import TeacherResultsDashboard from '../components/worksheet/TeacherResultsDashboard';

const SESSION = { id: 's1', work: 'w1', expand: { work: { id: 'w1', title: 'Контрольная', class: 10 } } };
const VARIANT = { id: 'v1', number: 1, tasks: ['t1', 't2'], order: [] };
const ATTEMPT = {
  id: 'a1', session: 's1', student: 'st1', student_name: 'Белова Анна', status: 'submitted',
  score: 1, total: 2, source: 'scan', created: '2026-10-07T09:00:00Z', expand: { variant: VARIANT },
};
const T1 = { id: 't1', code: '1-001', answer: '12' };
const T2 = { id: 't2', code: '2-001', answer: '0,5' };

let answers;

function setup() {
  return render(<AntApp><TeacherResultsDashboard sessionId="s1" /></AntApp>);
}

const cell = (label) => screen.findByRole('button', { name: `Белова Анна, задание ${label}` });

// Панель задания, открытая с клетки ученика: в ней правится и верный ответ.
async function openCell(label) {
  setup();
  fireEvent.click(await cell(label));
  return screen.findByRole('dialog');
}

beforeEach(() => {
  answers = [
    { id: 'x1', attempt: 'a1', task: 't1', answer_raw: '17', is_correct: false, expand: { task: T1 } },
    { id: 'x2', attempt: 'a1', task: 't2', answer_raw: '0,5', is_correct: true, expand: { task: T2 } },
  ];
  mockApi.getAttemptsBySession.mockResolvedValue([ATTEMPT]);
  mockApi.getSession.mockResolvedValue(SESSION);
  mockApi.getAchievements.mockResolvedValue([]);
  mockApi.getSessionsByIds.mockResolvedValue([SESSION]);
  mockApi.getAnswersForHeatmap.mockImplementation(async () => answers.map((a) => ({ ...a })));
  mockApi.updateAttemptAnswer.mockImplementation(async (id, patch) => {
    answers = answers.map((a) => (a.id === id ? { ...a, ...patch } : a));
    return answers.find((a) => a.id === id);
  });
  mockApi.updateAttempt.mockResolvedValue({});
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('regradeAnswer', () => {
  it('перепроверяет ответ по эталону', () => {
    expect(regradeAnswer(' 12 ', { answer: '12' })).toEqual({ answer_raw: '12', answer_normalized: 12, is_correct: true });
    expect(regradeAnswer('1/2', { answer: '0,5' }).is_correct).toBe(true);
    expect(regradeAnswer('2, 1', { answer: '12', statement_md: 'Запишите номера верных утверждений.' }).is_correct).toBe(true);
    expect(regradeAnswer('17', { answer: '12' }).is_correct).toBe(false);
    expect(regradeAnswer('', { answer: '12' })).toEqual({ answer_raw: '', answer_normalized: 0, is_correct: false });
  });
});

describe('TeacherResultsDashboard — правка ответа', { timeout: 20000 }, () => {
  it('показывает ответы из бланка в порядке заданий варианта', async () => {
    const variant = {
      ...VARIANT,
      tasks: ['t2', 't1'],
      order: JSON.stringify([{ taskId: 't2', position: 1 }, { taskId: 't1', position: 0 }]),
    };
    mockApi.getAttemptsBySession.mockResolvedValue([{ ...ATTEMPT, expand: { variant } }]);
    answers.reverse();

    setup();
    expect(await cell('1: ответ 17')).toBeTruthy();
    expect(await cell('2: верно')).toBeTruthy();
  });

  it('исправленный верный ответ засчитывается, балл +1', async () => {
    answers.reverse();
    await openCell('1: ответ 17');
    fireEvent.click(screen.getByRole('button', { name: 'Исправить ответ' }));
    const input = screen.getByLabelText('Исправленный ответ');
    expect(input.value).toBe('17');
    fireEvent.change(input, { target: { value: '12' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить ответ' }));

    await waitFor(() => expect(mockApi.updateAttemptAnswer).toHaveBeenCalledWith('x1', {
      answer_raw: '12', answer_normalized: 12, is_correct: true,
    }));
    await waitFor(() => expect(mockApi.updateAttempt).toHaveBeenCalledWith('a1', { score: 2 }));
    await waitFor(() => expect(screen.queryByLabelText('Исправленный ответ')).toBeNull());
    expect(await cell('1: верно')).toBeTruthy();
  });

  it('верный ответ, исправленный на неверный, — балл −1', async () => {
    await openCell('2: верно');
    fireEvent.click(screen.getByRole('button', { name: 'Исправить ответ' }));
    const input = screen.getByLabelText('Исправленный ответ');
    fireEvent.change(input, { target: { value: '5' } });
    fireEvent.keyDown(input, { key: 'Enter', code: 'Enter', keyCode: 13 });

    await waitFor(() => expect(mockApi.updateAttemptAnswer).toHaveBeenCalledWith('x2',
      expect.objectContaining({ answer_raw: '5', is_correct: false })));
    await waitFor(() => expect(mockApi.updateAttempt).toHaveBeenCalledWith('a1', { score: 0 }));
  });

  it('правка без изменения итога не трогает балл; Esc отменяет только правку', async () => {
    await openCell('1: ответ 17');
    fireEvent.click(screen.getByRole('button', { name: 'Исправить ответ' }));
    let input = screen.getByLabelText('Исправленный ответ');
    fireEvent.keyDown(input, { key: 'Escape', code: 'Escape', keyCode: 27 });
    expect(screen.queryByLabelText('Исправленный ответ')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Исправить ответ' }));
    input = screen.getByLabelText('Исправленный ответ');
    fireEvent.change(input, { target: { value: '13' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить ответ' }));
    await waitFor(() => expect(mockApi.updateAttemptAnswer).toHaveBeenCalledWith('x1',
      expect.objectContaining({ answer_raw: '13', is_correct: false })));
    expect(mockApi.updateAttempt).not.toHaveBeenCalled();
  });

  // Ошибка с 22 ноября: у обычной работы mc_variant равен 0, и экран принимал её за тест.
  it('у обычной работы с mc_variant = 0 ответ правится и в панели ученика', async () => {
    mockApi.getAttemptsBySession.mockResolvedValue([{ ...ATTEMPT, mc_variant: 0 }]);
    setup();
    fireEvent.click(await screen.findByRole('button', { name: 'Белова Анна' }));
    expect(await screen.findByText(/1 из 2, 50% · вариант 1 · с бланка/)).toBeTruthy();
    expect(await screen.findByRole('button', { name: 'Исправить ответ' })).toBeTruthy();
  });

  it('одинаковую ошибку засчитывает всем сразу и честно говорит о сбое', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    mockApi.getAttemptsBySession.mockResolvedValue([
      ATTEMPT, { ...ATTEMPT, id: 'a2', student: 'st2', student_name: 'Волков Борис', score: 0 },
    ]);
    answers.push({ id: 'y1', attempt: 'a2', task: 't1', answer_raw: '17', is_correct: false, expand: { task: T1 } });
    await openCell('1: ответ 17');
    mockApi.updateAttemptAnswer.mockRejectedValueOnce(new Error('Нет связи'));
    fireEvent.click(screen.getByRole('button', { name: 'Засчитать обоим' }));
    expect(await screen.findByText(/Засчитано 1 из 2/)).toBeTruthy();
    expect(mockApi.updateAttempt).toHaveBeenCalledTimes(1);
    log.mockRestore();
  });

  it('опечатка у одного из двоих: «Засчитать» в его строке не трогает второго', async () => {
    mockApi.getAttemptsBySession.mockResolvedValue([
      ATTEMPT, { ...ATTEMPT, id: 'a2', student: 'st2', student_name: 'Волков Борис', score: 0 },
    ]);
    answers.push({ id: 'y1', attempt: 'a2', task: 't1', answer_raw: '17', is_correct: false, expand: { task: T1 } });
    await openCell('1: ответ 17');
    fireEvent.click(screen.getByRole('button', { name: 'Засчитать' }));
    await waitFor(() => expect(mockApi.updateAttempt).toHaveBeenCalledWith('a1', { score: 2 }));
    expect(mockApi.updateAttemptAnswer.mock.calls).toEqual([['x1', { is_correct: true }]]);
    expect(await screen.findByRole('button', { name: 'Не засчитывать' })).toBeTruthy();
  });

  it('пустой ответ засчитывается из задания и из панели ученика, зачёт отменяется', async () => {
    answers[0].answer_raw = '';
    await openCell('1: нет ответа');
    fireEvent.click(screen.getByRole('button', { name: 'Засчитать' }));
    expect(await screen.findAllByText(/засчитано без ответа/)).toBeTruthy();
    expect(await cell('1: верно')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Не засчитывать' }));
    await waitFor(() => expect(mockApi.updateAttempt).toHaveBeenLastCalledWith('a1', { score: 1 }));
    fireEvent.click(screen.getByRole('button', { name: 'Белова Анна', hidden: true, description: 'Белова Анна' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Засчитать' }));
    await waitFor(() => expect(mockApi.updateAttempt).toHaveBeenLastCalledWith('a1', { score: 2 }));
  });

  it('балл не записался — ответ возвращается назад', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    await openCell('1: ответ 17');
    mockApi.updateAttempt.mockRejectedValueOnce(new Error('Нет связи'));
    fireEvent.click(screen.getByRole('button', { name: 'Засчитать' }));
    expect(await screen.findByText('Не удалось засчитать ответ')).toBeTruthy();
    expect(answers.find((a) => a.id === 'x1').is_correct).toBe(false);
    expect(await cell('1: ответ 17')).toBeTruthy();
    log.mockRestore();
  });

  it('фото бланка открывается из панели ученика', async () => {
    mockApi.getAttemptsBySession.mockResolvedValue([{ ...ATTEMPT, blank_photo: 'blank.jpg' }]);
    setup();
    fireEvent.click(await screen.findByRole('button', { name: 'Белова Анна' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Фото бланка' }));
    await waitFor(() => expect(document.querySelector('.ant-image-preview-img')?.getAttribute('src')).toBe('https://files.test/blank.jpg'));
  });
});
