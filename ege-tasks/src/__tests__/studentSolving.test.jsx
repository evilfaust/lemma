/** Решение работы: ответы на сервере, сбои связи, общий компьютер, строгий срок (3.9.637). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { App } from 'antd';

const api = vi.hoisted(() => Object.fromEntries([
  'getSession', 'getAttemptsByStudent', 'getAttemptsByDevice', 'getVariant', 'getVariantsByWork', 'getSessionVariantLoad', 'getMCTest',
  'getTasksByIds', 'createAttempt', 'getAttempt', 'updateAttempt', 'getAttemptAnswers', 'batchCreateAttemptAnswers', 'batchUpdateAttemptAnswers', 'getAuthStudent',
].map(k => [k, vi.fn()])));
vi.mock('../services/pocketbase', () => ({ api }));
vi.mock('../shared/services/pocketbase', () => ({ api }));

import { useStudentSession } from '../hooks/useStudentSession';
import StudentEntryPage from '../components/student/StudentEntryPage';
import StudentTestPage from '../components/student/StudentTestPage';
import { ResultsSummary } from '../components/results/ResultsSummary';
import { packDraft, readDraft } from '../utils/attemptDraft';

const tasks = [{ id: 't1', statement_md: 'Найдите 2 + 2', answer: '4' }, { id: 't2', statement_md: 'Найдите 3 + 3', answer: '6' }];
const variant = { id: 'v', number: 1, tasks: ['t1', 't2'], expand: { tasks } };
const session = { id: 's', work: 'w', is_open: true };
const mine = { id: 'a1', session: 's', student: 'B', student_name: 'Боря', device_id: 'd', status: 'started', started_at: '2026-12-01', created: '2026-12-01', variant: 'v' };
const offline = Object.assign(new Error('Something went wrong.'), { status: 0 });
const fields = () => screen.getAllByPlaceholderText('Ответ');
const drafts = () => api.updateAttempt.mock.calls.filter(([, data]) => data.draft).map(([, data]) => readDraft(data.draft));
const submits = () => api.updateAttempt.mock.calls.filter(([, data]) => data.status === 'submitted');

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  localStorage.clear();
  Object.values(api).forEach(f => f.mockReset().mockResolvedValue([]));
  api.getSession.mockResolvedValue(session);
  api.getVariant.mockResolvedValue(variant);
  api.getVariantsByWork.mockResolvedValue([variant]);
  api.updateAttempt.mockImplementation(async (id, data) => ({ ...mine, id, ...data }));
  api.getAttempt.mockResolvedValue(mine);
  api.createAttempt.mockImplementation(async data => ({ ...data, id: 'new', created: new Date().toISOString() }));
  api.getAuthStudent.mockReturnValue({ id: 'B', name: 'Боря' });
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); });

async function open(student = 'B') {
  const view = renderHook(({ id }) => useStudentSession('s', 'd', id), { initialProps: { id: student } });
  await waitFor(() => expect(view.result.current.loading).toBe(false));
  return view;
}
function solve(extra = {}, attempt = mine) {
  const state = { attempt, setAttempt: vi.fn(), variant, tasks, session, deadlineExpired: false, ...extra };
  const page = next => <App><StudentTestPage studentSession={{ ...state, ...next }} /></App>;
  const view = render(page());
  return { ...state, update: next => view.rerender(page(next)) };
}

describe('открытие работы', () => {
  it('общий компьютер: попытка другого ученика не открывается', async () => {
    api.getAttemptsByDevice.mockResolvedValue([{ ...mine, id: 'чужая', student: 'A', status: 'submitted' }]);
    const { result } = await open();
    expect(result.current.attempt).toBeNull();
    await act(() => result.current.startAttempt('Боря'));
    expect(result.current.attempt.id).toBe('new');
  });

  it('попытки не прочитались — вторую не создаём, есть «Повторить»', async () => {
    api.getAttemptsByStudent.mockRejectedValue(offline);
    const { result, rerender } = await open();
    render(<StudentEntryPage studentSession={result.current} />);
    expect(screen.getByText(/Проверь интернет/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Начать/ })).toBeNull();
    api.getAttemptsByStudent.mockResolvedValue([mine]);
    fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));
    rerender({ id: 'B' });
    await waitFor(() => expect(result.current.attempt?.id).toBe('a1'));
    expect(result.current.error).toBeNull();
    expect(api.createAttempt).not.toHaveBeenCalled();
  });

  it('связь пропала на кнопке «Начать» — попытка не создаётся', async () => {
    const { result } = await open();
    api.getAttemptsByDevice.mockRejectedValue(offline);
    await act(() => result.current.startAttempt('Боря'));
    expect(api.createAttempt).not.toHaveBeenCalled();
    expect(result.current.error).toMatch('Проверь интернет');
  });

  it('вариант: нет связи — ошибка вместо пустого экрана, удалён — сказано учителю', async () => {
    api.getAttemptsByStudent.mockResolvedValue([mine]);
    api.getVariant.mockRejectedValue(offline);
    const first = await open();
    expect(first.result.current).toMatchObject({ attempt: null, error: expect.stringMatching('Проверь интернет') });
    first.unmount();
    api.getVariant.mockRejectedValue(Object.assign(new Error('x'), { status: 404 }));
    const second = await open();
    expect(second.result.current.error).toMatch('Вариант этой работы удалён');
    second.unmount();
    api.getAttemptsByStudent.mockResolvedValue([{ ...mine, status: 'submitted' }]);
    expect((await open()).result.current.attempt.status).toBe('submitted');
  });

  it('работы нет и нет связи — разные слова', async () => {
    api.getSession.mockRejectedValue(Object.assign(new Error('x'), { status: 404 }));
    const { result, unmount } = await open();
    expect(result.current.error).toMatch('Работа не найдена');
    unmount();
    api.getSession.mockRejectedValue(offline);
    expect((await open()).result.current.error).toMatch('Проверь интернет');
  });

  it('ответ запроса, начатого до входа, не затирает попытку вошедшего', async () => {
    let late;
    api.getAttemptsByDevice.mockReturnValueOnce(new Promise(r => { late = r; }));
    const view = renderHook(({ id }) => useStudentSession('s', 'd', id), { initialProps: { id: null } });
    await waitFor(() => expect(api.getAttemptsByDevice).toHaveBeenCalled());
    api.getAttemptsByStudent.mockResolvedValue([mine]);
    view.rerender({ id: 'B' });
    await waitFor(() => expect(view.result.current.attempt?.id).toBe('a1'));
    await act(async () => late([]));
    expect(view.result.current.attempt?.id).toBe('a1');
  });
});

describe('ответы на сервере', () => {
  it('уходят в попытку через 2 секунды одним запросом', async () => {
    vi.useFakeTimers();
    solve();
    fireEvent.change(fields()[0], { target: { value: '4' } });
    fireEvent.change(fields()[1], { target: { value: '5' } });
    expect(api.updateAttempt).not.toHaveBeenCalled();
    await act(() => vi.advanceTimersByTimeAsync(2100));
    expect(drafts()).toEqual([{ t1: ['4', expect.any(Number)], t2: ['5', expect.any(Number)] }]);
    expect(screen.getByText('Ответы сохранены')).toBeInTheDocument();
    await act(() => vi.advanceTimersByTimeAsync(30000));
    expect(drafts()).toHaveLength(1);
  });

  it('без связи остаются на устройстве, отправка повторяется', async () => {
    vi.useFakeTimers();
    api.updateAttempt.mockRejectedValueOnce(offline);
    solve();
    fireEvent.change(fields()[0], { target: { value: '4' } });
    await act(() => vi.advanceTimersByTimeAsync(2100));
    expect(screen.getByText(/только на этом устройстве/)).toBeInTheDocument();
    expect(readDraft(JSON.parse(localStorage.getItem('ege_student_answers_a1'))).t1[0]).toBe('4');
    await act(() => vi.advanceTimersByTimeAsync(10100));
    expect(screen.getByText('Ответы сохранены')).toBeInTheDocument();
  });

  it('открываются на другом устройстве; черновик прежней версии не теряется', () => {
    localStorage.setItem('ege_student_answers_a1', JSON.stringify({ t1: 'старое', t2: '6' }));
    solve({}, { ...mine, draft: packDraft({ t1: ['4', 100] }) });
    expect(fields().map(f => f.value)).toEqual(['4', '6']);
  });

  it('введённое на втором устройстве появляется на первом, своё новое остаётся', async () => {
    vi.useFakeTimers();
    const page = solve();
    fireEvent.change(fields()[0], { target: { value: '4' } });
    page.update({ attempt: { ...mine, draft: packDraft({ t1: ['1', 5], t2: ['6', 5] }) } });
    expect(fields().map(f => f.value)).toEqual(['4', '6']);
    await act(() => vi.advanceTimersByTimeAsync(2100));
    expect(Object.fromEntries(Object.entries(drafts().at(-1)).map(([k, [v]]) => [k, v]))).toEqual({ t1: '4', t2: '6' });
  });

  it('сворачивание приложения сохраняет сразу', async () => {
    solve();
    fireEvent.change(fields()[0], { target: { value: '4' } });
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
    expect(api.updateAttempt).toHaveBeenCalledWith('a1', { draft: expect.anything() }, { keepalive: true });
  });
});

describe('сдача', () => {
  const send = async () => {
    fireEvent.click(screen.getByRole('button', { name: /Отправить ответы/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Отправить' }));
  };

  it('пишет ответы и балл, черновик очищает', async () => {
    const { setAttempt } = solve({}, { ...mine, draft: packDraft({ t1: ['4', 1], t2: ['5', 1] }) });
    await send();
    await waitFor(() => expect(setAttempt).toHaveBeenCalled());
    expect(api.batchCreateAttemptAnswers.mock.calls[0][0].map(r => [r.task, r.answer_raw, r.is_correct])).toEqual([['t1', '4', true], ['t2', '5', false]]);
    expect(submits()[0][1]).toMatchObject({ score: 1, total: 2, draft: null });
    expect(localStorage.getItem('ege_student_answers_a1')).toBeNull();
  });

  it('работу уже принял учитель, а экран не знает — принятое не перезаписываем', async () => {
    api.getAttempt.mockResolvedValue({ ...mine, status: 'submitted', score: 1 });
    const { setAttempt } = solve({}, { ...mine, draft: packDraft({ t1: ['4', 1], t2: ['6', 1] }) });
    await send();
    expect(await screen.findByText('Работа уже сдана')).toBeInTheDocument();
    expect(setAttempt).toHaveBeenCalledWith(expect.objectContaining({ status: 'submitted', score: 1 }));
    expect(api.batchCreateAttemptAnswers).not.toHaveBeenCalled();
    expect(submits()).toHaveLength(0);
    expect(localStorage.getItem('ege_student_answers_a1')).toBeNull();
  });

  it('прежние ответы не прочитались — второй раз их не записываем', async () => {
    api.getAttemptAnswers.mockRejectedValue(offline);
    solve({}, { ...mine, draft: packDraft({ t1: ['4', 1] }) });
    await send();
    expect(await screen.findByText(/нет связи/)).toBeInTheDocument();
    expect(api.batchCreateAttemptAnswers).not.toHaveBeenCalled();
    expect(submits()).toHaveLength(0);
    expect(fields()[0].value).toBe('4');
  });

  it('учитель закрыл приём — ученик видит это сразу', () => {
    solve({ session: { ...session, is_open: false } });
    expect(screen.getByRole('alert')).toHaveTextContent('Учитель закрыл приём');
    expect(screen.getByRole('button', { name: /Отправить ответы/ })).toBeDisabled();
  });
});

describe('строгий срок', () => {
  const strict = ms => ({ ...session, strict_deadline: true, deadline: new Date(Date.now() + ms).toISOString() });

  it('виден отсчёт; срок вышел — введённое отправляется само, сбой повторяется', async () => {
    vi.useFakeTimers();
    const soon = strict(90000);
    api.getSession.mockResolvedValue(soon);
    const page = solve({ session: soon });
    expect(screen.getByRole('timer')).toHaveTextContent('Осталось 1:30');
    fireEvent.change(fields()[0], { target: { value: '4' } });
    await act(() => vi.advanceTimersByTimeAsync(90000));
    api.getSession.mockRejectedValueOnce(offline);
    page.update({ session: soon, deadlineExpired: true });
    expect(screen.getByText('Время вышло')).toBeInTheDocument();
    await act(() => vi.advanceTimersByTimeAsync(100));
    expect(submits()).toHaveLength(0);
    await act(() => vi.advanceTimersByTimeAsync(5000));
    expect(submits()[0][1]).toMatchObject({ status: 'submitted', score: 1 });
  });

  it('пустая работа сама не сдаётся; вернулся поздно — видит, что ответы сохранены', async () => {
    solve({ session: strict(-1000), deadlineExpired: true });
    expect(screen.getByText('Срок сдачи истёк')).toBeInTheDocument();
    cleanup();
    solve({ session: strict(-3600000), deadlineExpired: true }, { ...mine, draft: packDraft({ t1: ['4', 1] }) });
    expect(await screen.findByText(/Заполнено 1 из 2.*если учитель продлит срок/)).toBeInTheDocument();
    expect(submits()).toHaveLength(0);
  });
});

it('учитель видит, сколько заполнил тот, кто ещё не сдал', () => {
  const attempt = { ...mine, total: 10, draft: packDraft({ t1: ['4', 1] }) };
  const none = { retaking: [], present: [], absent: [], unknown: [], total: null };
  render(<ResultsSummary summary={{ count: 0 }} missing={{ ...none, started: [{ name: 'Боря', attempt }, { name: 'Вера', attempt: { ...mine, id: 'a2' } }] }} />);
  expect(screen.getByText(/Начали, но не сдали/).closest('p')).toHaveTextContent('Боря (заполнено 1 из 10), Вера');
});
