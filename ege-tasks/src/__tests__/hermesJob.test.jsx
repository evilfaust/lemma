import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from 'antd';

// Поручение Гермесу в результатах работы: кому видна кнопка, ожидание, черновик, подтверждение.
// Серверная часть и исполнитель — pocketbase/tests/hermes-jobs.integration.mjs.

const api = vi.hoisted(() => Object.fromEntries([
  'getHermesJob', 'createHermesJob', 'acceptHermesJob', 'dismissHermesJob', 'getTasksByIds', 'getShownTaskImages', 'getTaskImageUrl',
].map((name) => [name, vi.fn()])));
vi.mock('../services/pocketbase', () => ({ api }));
vi.mock('../components/MathRenderer', () => ({ default: ({ text }) => <span>{text}</span> }));

// eslint-disable-next-line import/first
import HermesJob from '../components/results/HermesJob';
// eslint-disable-next-line import/first
import { isSilent, jobButtonLabel } from '../utils/hermesJob';

const JOB = { id: 'j1', status: 'queued', error: '', wishes: '', result: null, created: '2027-01-01 10:00:00.000Z', created_work: '' };
const READY = { ...JOB, status: 'ready', result: {
  title: 'Логарифмы: знаки', summary: 'Теряют знак.',
  groups: [{ source: 's1', mistake: 'Потерян минус', tasks: [{ id: 't1', why: 'проще' }, { id: 't2', why: 'сложнее' }] }],
} };
const state = (job = null, extra = {}) => ({ available: true, seen: Date.now(), job, ...extra });
const setup = () => render(<App><HermesJob work="w1" sessionIds={['e1']} /></App>);
const openWith = async (job, name) => {
  api.getHermesJob.mockResolvedValue(state(job));
  setup();
  fireEvent.click(await screen.findByRole('button', { name }));
};

beforeEach(() => {
  vi.resetAllMocks();
  api.getShownTaskImages.mockResolvedValue([]);
  api.getTaskImageUrl.mockReturnValue('');
  api.getTasksByIds.mockResolvedValue(['s1', 't1', 't2'].map((id) => ({ id, code: `Б16-${id}`, statement_md: `Условие ${id}`, answer: '5' })));
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('поручение Гермесу', () => {
  it('кнопки нет, пока сервер не разрешил: не владелец, нет хука, нет связи', async () => {
    api.getHermesJob.mockResolvedValueOnce({ available: false }).mockRejectedValueOnce(new Error('404'));
    for (let i = 0; i < 2; i += 1) {
      const view = setup();
      await act(async () => {});
      expect(screen.queryByRole('button')).toBeNull();
      view.unmount();
    }
    expect(api.getHermesJob).toHaveBeenCalledTimes(2);
  });

  it('передаёт выдачи и пожелание, затем показывает ожидание', async () => {
    api.createHermesJob.mockResolvedValue(JOB);
    await openWith(null, 'Поручить Гермесу');
    expect(screen.getByText(/уходят в OpenAI/)).toBeVisible();
    fireEvent.change(screen.getByLabelText('Пожелания, если есть'), { target: { value: ' начать с простых ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Поручить' }));
    expect(await screen.findByText(/Гермес скоро его возьмёт/)).toBeVisible();
    expect(api.createHermesJob).toHaveBeenCalledWith({ work: 'w1', sessions: ['e1'], wishes: 'начать с простых' });
    expect(screen.getByRole('button', { name: 'Гермес подбирает…' })).toBeVisible();
  });

  it('отказ сервера показан его словами, пожелание остаётся', async () => {
    api.createHermesJob.mockRejectedValue({ status: 400, response: { message: 'В сданных работах нет ошибок.' } });
    await openWith(null, 'Поручить Гермесу');
    fireEvent.change(screen.getByLabelText('Пожелания, если есть'), { target: { value: 'простые' } });
    fireEvent.click(screen.getByRole('button', { name: 'Поручить' }));
    expect(await screen.findByText('В сданных работах нет ошибок.')).toBeVisible();
    expect(screen.getByLabelText('Пожелания, если есть')).toHaveValue('простые');
  });

  it('готовность видна на кнопке без перезагрузки', async () => {
    vi.useFakeTimers();
    api.getHermesJob.mockResolvedValueOnce(state(JOB)).mockResolvedValue(state(READY));
    setup();
    await act(async () => {});
    expect(screen.getByRole('button', { name: 'Гермес подбирает…' })).toBeInTheDocument();
    await act(async () => { await vi.advanceTimersByTimeAsync(10000); });
    expect(screen.getByRole('button', { name: 'Черновик Гермеса' })).toBeInTheDocument();
    await act(async () => { await vi.advanceTimersByTimeAsync(60000); });
    expect(api.getHermesJob).toHaveBeenCalledTimes(2);
  });

  it('из черновика берутся только отмеченные задачи, дальше — ссылка на работу', async () => {
    api.acceptHermesJob.mockResolvedValue({ ...READY, status: 'accepted', created_work: 'w9' });
    await openWith(READY, 'Черновик Гермеса');
    expect(await screen.findByText('Условие t2')).toBeVisible();
    expect(screen.getByText(/Потерян минус/)).toBeVisible();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Взять задачу Б16-t2' }));
    fireEvent.change(screen.getByLabelText('Название работы'), { target: { value: 'Ошибки' } });
    fireEvent.click(screen.getByRole('button', { name: 'Создать работу (1)' }));
    expect(await screen.findByRole('link', { name: 'Открыть работу' })).toHaveAttribute('href', '/app/works/w9/edit');
    expect(api.acceptHermesJob).toHaveBeenCalledWith('j1', { title: 'Ошибки', tasks: ['t1'] });
  });

  it('удалённая из банка задача в работу не идёт', async () => {
    api.getTasksByIds.mockResolvedValue(['s1', 't1'].map((id) => ({ id, code: id, statement_md: id, answer: '5' })));
    await openWith(READY, 'Черновик Гермеса');
    expect(await screen.findByText('Задачу уже удалили из банка.')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Создать работу (1)' })).toBeEnabled();
  });

  it('условия не загрузились: создать вслепую нельзя', async () => {
    api.getTasksByIds.mockRejectedValueOnce(new Error('нет связи'));
    await openWith(READY, 'Черновик Гермеса');
    fireEvent.click(await screen.findByRole('button', { name: 'Повторить' }));
    expect(await screen.findByRole('button', { name: 'Создать работу (2)' })).toBeVisible();
  });

  it('неудача объяснена, черновик можно убрать', async () => {
    await openWith({ ...JOB, status: 'failed', error: 'Гермес не ответил.', wishes: 'простые' }, 'Поручить Гермесу');
    expect(screen.getByText('Гермес не ответил.')).toBeVisible();
    expect(screen.getByLabelText('Пожелания, если есть')).toHaveValue('простые');
    cleanup();
    api.dismissHermesJob.mockResolvedValue({});
    await openWith(READY, 'Черновик Гермеса');
    fireEvent.click(await screen.findByRole('button', { name: 'Убрать черновик' }));
    await waitFor(() => expect(api.dismissHermesJob).toHaveBeenCalledWith('j1'));
    expect(await screen.findByRole('button', { name: 'Поручить' })).toBeVisible();
  });

  it('молчание Гермеса отличается от обычного ожидания', () => {
    const now = Date.parse('2027-01-01T10:10:00Z');
    expect(isSilent({ seen: null, job: JOB }, now)).toBe(true);
    expect(isSilent({ seen: now - 20000, job: JOB }, now)).toBe(false);
    expect(isSilent({ seen: null, job: { ...JOB, created: '2027-01-01 10:09:00.000Z' } }, now)).toBe(false);
    expect(isSilent({ seen: null, job: { ...JOB, status: 'running' } }, now)).toBe(false);
    expect(jobButtonLabel({ status: 'accepted' })).toBe('Поручить Гермесу');
  });
});
