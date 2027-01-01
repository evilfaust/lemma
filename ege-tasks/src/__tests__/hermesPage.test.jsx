import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { App } from 'antd';

// Раздел «Гермес»: доступ, вопрос с вложением, ожидание ответа, черновик → работа.
const api = vi.hoisted(() => Object.fromEntries([
  'isHermesAvailable', 'getHermesOverview', 'getHermesChat', 'sendHermesMessage', 'stopHermes', 'retryHermes', 'renameHermesChat',
  'removeHermesChat', 'acceptHermesDraft', 'getTasksByIds', 'getShownTaskImages', 'getTaskImageUrl', 'getWorks', 'getTeachingGroups', 'getStudents',
].map((name) => [name, vi.fn()])));
vi.mock('../services/pocketbase', () => ({ api }));
vi.mock('../components/MathRenderer', () => ({ default: ({ text }) => <span>{text}</span> }));
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ teacher: { id: 'me' } }) }));

// eslint-disable-next-line import/first
import HermesPage from '../components/hermes/HermesPage';
// eslint-disable-next-line import/first
import { useHermesAccess } from '../hooks/useHermesChat';
// eslint-disable-next-line import/first
import { isOffline, waitedFor } from '../utils/hermesChat';

const AT = '2027-01-01 10:00:00.000Z';
const q = (text, extra) => ({ id: `q-${text}`, role: 'user', status: 'sent', text, attachments: [], drafts: [], error: '', created: AT, updated: AT, ...extra });
const a = (status, text = '', extra = {}) => ({ id: 'a1', role: 'assistant', status, text, attachments: [], drafts: [], error: '', created: AT, updated: AT, ...extra });
const talk = (...messages) => ({ seen: Date.now(), chat: { id: 'c1', title: 'Логарифмы' }, messages });
const overview = (extra) => ({ available: true, seen: Date.now(), chats: [], jobs: [], ...extra });
const DRAFT = { title: 'Повторение', grade: 11, level: 'base', missing: ['Б16-999'], variants: [[{ id: 't1', code: 'Б16-001' }, { id: 't2', code: 'Б16-002' }]] };

const Where = () => { const { pathname, search } = useLocation(); return <i>{pathname + search}</i>; };
const setup = async (path = '/app/hermes') => {
  render(
    <App><MemoryRouter initialEntries={[path]}><Where />
      <Routes><Route path="/app/hermes" element={<HermesPage />} /><Route path="*" element={<p>Другая страница</p>} /></Routes>
    </MemoryRouter></App>,
  );
  await act(async () => {});
};
const field = () => screen.getByLabelText('Вопрос Гермесу');
const button = (name) => screen.getByRole('button', { name });

beforeEach(() => {
  vi.resetAllMocks();
  api.getHermesOverview.mockResolvedValue(overview());
  api.getShownTaskImages.mockResolvedValue([]);
  api.getTaskImageUrl.mockReturnValue('');
  api.getTasksByIds.mockResolvedValue(['t1', 't2'].map((id) => ({ id, code: id, statement_md: `Условие ${id}`, answer: '5' })));
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('доступ', () => {
  it('сервер не разрешил — раздел не открывается', async () => {
    api.getHermesOverview.mockResolvedValue({ available: false });
    await setup();
    expect(screen.getByText('Другая страница')).toBeVisible();
  });
  it('нет связи — не «нет доступа», а повтор', async () => {
    api.getHermesOverview.mockRejectedValueOnce(new Error('offline'));
    await setup();
    fireEvent.click(button('Повторить'));
    expect(await screen.findByText('О чём спросить Гермеса')).toBeVisible();
  });
  it('пункт меню: обычных учителей сервер не спрашивает, сбой — пункта нет', async () => {
    const hook = renderHook(({ ask }) => useHermesAccess(ask), { initialProps: { ask: false } });
    expect(api.isHermesAvailable).not.toHaveBeenCalled();
    api.isHermesAvailable.mockRejectedValueOnce(new Error('404')).mockResolvedValueOnce(true);
    await act(async () => hook.rerender({ ask: true }));
    expect(hook.result.current).toBe(false);
    hook.rerender({ ask: false });
    await act(async () => hook.rerender({ ask: true }));
    expect(hook.result.current).toBe(true);
  });
});

describe('переписка', () => {
  it('вопрос с вложением уходит, ответ появляется сам', async () => {
    api.getWorks.mockResolvedValue([{ id: 'w1', title: 'Степени', owner: 'me' }, { id: 'w2', title: 'Чужая', owner: 'other' }]);
    api.sendHermesMessage.mockResolvedValue(talk(q('Разбери'), a('queued', '', { updated: new Date().toISOString() })));
    api.getHermesChat.mockResolvedValue(talk(q('Разбери'), a('ready', 'Ошибались в знаках')));
    await setup();
    expect(screen.getByText(/уходят в OpenAI, в том числе имена/)).toBeVisible();
    fireEvent.change(field(), { target: { value: ' Разбери ' } });
    fireEvent.click(button(/Приложить/));
    fireEvent.click(await screen.findByRole('button', { name: 'Степени' }));
    expect(screen.queryByText('Чужая')).toBeNull();
    vi.useFakeTimers();
    await act(async () => { fireEvent.keyDown(field(), { key: 'Enter' }); });
    expect(api.sendHermesMessage).toHaveBeenCalledWith({ chat: undefined, text: 'Разбери', attachments: [{ type: 'work', id: 'w1' }] });
    expect(screen.getByText('/app/hermes?chat=c1')).toBeVisible();
    expect(screen.getByRole('status')).toHaveTextContent('Гермес отвечает');
    expect(button('Отправить')).toBeDisabled();
    await act(async () => { await vi.advanceTimersByTimeAsync(2600); });
    expect(screen.getByText('Ошибались в знаках')).toBeVisible();
    const asked = api.getHermesChat.mock.calls.length;
    await act(async () => { await vi.advanceTimersByTimeAsync(20000); });
    expect(api.getHermesChat).toHaveBeenCalledTimes(asked);
  });

  it('не отправилось — текст остаётся, отказ показан словами сервера', async () => {
    api.sendHermesMessage.mockRejectedValue({ status: 400, response: { message: 'Это не ваш класс.' } });
    await setup();
    fireEvent.change(field(), { target: { value: 'Кто болел?' } });
    await act(async () => { fireEvent.click(button('Отправить')); });
    expect(await screen.findByText('Это не ваш класс.')).toBeVisible();
    expect(field()).toHaveValue('Кто болел?');
  });

  it('остановить и спросить ещё раз', async () => {
    api.getHermesChat.mockResolvedValue(talk(q('Долго'), a('running')));
    api.stopHermes.mockResolvedValue(talk(q('Долго'), a('stopped')));
    api.retryHermes.mockResolvedValue(talk(q('Долго'), a('queued')));
    await setup('/app/hermes?chat=c1');
    await act(async () => { fireEvent.click(button('Остановить')); });
    expect(screen.getByText(/Ответ остановлен/)).toBeVisible();
    await act(async () => { fireEvent.click(button('Спросить ещё раз')); });
    expect(api.retryHermes).toHaveBeenCalledWith('c1');
  });

  it('список: новый ответ и поручения со ссылкой на результаты', async () => {
    api.getHermesOverview.mockResolvedValue(overview({
      chats: [{ id: 'c1', title: 'Логарифмы', unread: true, busy: false }],
      jobs: [{ id: 'j1', status: 'ready', work: 'w9', title: 'Контрольная', created_work: '' }],
    }));
    await setup();
    const list = within(screen.getByRole('navigation'));
    expect(list.getByText('новый ответ')).toBeVisible();
    expect(list.getByRole('link', { name: /Контрольная.*черновик готов/ })).toHaveAttribute('href', '/app/works/w9/results');
  });

  it('переписки нет — сказано прямо, поля вопроса нет', async () => {
    api.getHermesChat.mockRejectedValue({ status: 404 });
    await setup('/app/hermes?chat=gone');
    expect(screen.getByText('Переписка не найдена.')).toBeVisible();
    expect(screen.queryByLabelText('Вопрос Гермесу')).toBeNull();
  });
});

describe('черновик работы', () => {
  it('снять задачу, переименовать, создать; после — ссылка на работу', async () => {
    api.getHermesChat.mockResolvedValue(talk(q('Собери'), a('ready', 'Вот', { drafts: [DRAFT] })));
    api.acceptHermesDraft.mockResolvedValue(talk(q('Собери'), a('ready', 'Вот', { drafts: [{ ...DRAFT, created_work: 'w5' }] })));
    await setup('/app/hermes?chat=c1');
    expect(screen.getByText('Нет в банке: Б16-999.')).toBeVisible();
    expect(api.getTasksByIds).not.toHaveBeenCalled();
    fireEvent.click(button('Посмотреть задачи'));
    expect(await screen.findByText('Условие t2')).toBeVisible();
    fireEvent.click(screen.getByLabelText('Взять задачу Б16-002'));
    fireEvent.change(screen.getByLabelText('Название работы'), { target: { value: 'Моя' } });
    await act(async () => { fireEvent.click(button('Создать работу (1)')); });
    expect(api.acceptHermesDraft).toHaveBeenCalledWith('c1', { message: 'a1', draft: 0, title: 'Моя', tasks: ['t1'] });
    await waitFor(() => expect(screen.getByRole('link', { name: 'Открыть работу' })).toHaveAttribute('href', '/app/works/w5/edit'));
  });
});

it('ожидание: время и «не на связи»', () => {
  const now = Date.parse('2027-01-01T10:01:25Z');
  expect(waitedFor(a('running'), now)).toBe('1:25');
  expect(waitedFor(a('running'), now - 200000)).toBe('0:00');
  expect(isOffline({ seen: null, messages: [a('queued')] }, now)).toBe(false);
  expect(isOffline({ seen: null, messages: [a('queued')] }, now + 6 * 60000)).toBe(true);
});
