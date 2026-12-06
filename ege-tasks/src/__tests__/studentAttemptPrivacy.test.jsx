import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';

// Аудит 25.10.2026, шаг 2: ученику не видны чужие попытки. Варианты по кругу
// раздаются по раскладке выдачи (только variant/mc_variant), а запросы к
// попыткам несут `device` — по нему правило узнаёт попытки этого устройства.

const mockApi = vi.hoisted(() => ({
  getSession: vi.fn(),
  getAttemptsByStudent: vi.fn(),
  getAttemptsByDevice: vi.fn(),
  getAttemptsBySession: vi.fn(),
  getSessionVariantLoad: vi.fn(),
  getVariantsByWork: vi.fn(),
  getVariant: vi.fn(),
  createAttempt: vi.fn(),
  updateAttempt: vi.fn(),
  getMCTest: vi.fn(),
}));
vi.mock('../services/pocketbase', () => ({ api: mockApi }));

const { useStudentSession } = await import('../hooks/useStudentSession');

const variant = (id, n) => ({ id, number: n, tasks: ['t1'], expand: { tasks: [{ id: 't1', statement_md: '1+1' }] } });

describe('useStudentSession — раздача вариантов без чужих попыток', () => {
  beforeEach(() => {
    Object.values(mockApi).forEach((f) => f.mockReset());
    mockApi.getSession.mockResolvedValue({ id: 'sess', work: 'w1', is_open: true });
    mockApi.getAttemptsByDevice.mockResolvedValue([]);
    mockApi.getAttemptsByStudent.mockResolvedValue([]);
    mockApi.getVariantsByWork.mockResolvedValue([variant('v1', 1), variant('v2', 2), variant('v3', 3)]);
    mockApi.createAttempt.mockImplementation(async (d) => ({ id: 'new', created: new Date().toISOString(), ...d }));
  });

  it('гость получает наименее выданный вариант, попытки выдачи не читаются', async () => {
    mockApi.getSessionVariantLoad.mockResolvedValue([
      { variant: 'v1', mc_variant: 0 }, { variant: 'v1', mc_variant: 0 },
      { variant: 'v2', mc_variant: 0 }, { variant: 'v3', mc_variant: 0 },
      { variant: 'v3', mc_variant: 0 },
    ]);
    const { result } = renderHook(() => useStudentSession('sess', 'dev-1', null));
    await waitFor(() => expect(result.current.loading).toBe(false));
    await act(async () => { await result.current.startAttempt('Иванов'); });

    expect(mockApi.createAttempt).toHaveBeenCalledWith(expect.objectContaining({ variant: 'v2', device_id: 'dev-1' }));
    expect(mockApi.getSessionVariantLoad).toHaveBeenCalledWith('sess');
    expect(mockApi.getAttemptsBySession).not.toHaveBeenCalled();
    expect(result.current.attempt.issueNumber).toBe(1);
  });

  it('строгий срок запрещает старт новой попытки', async () => {
    mockApi.getSession.mockResolvedValue({ id: 'sess', work: 'w1', strict_deadline: true, deadline: '2020-01-01T00:00:00Z' });
    const { result } = renderHook(() => useStudentSession('sess', 'dev-1', null));
    await waitFor(() => expect(result.current.loading).toBe(false));
    await act(async () => { await result.current.startAttempt('Иванов'); });
    expect(result.current.deadlineExpired).toBe(true);
    expect(mockApi.createAttempt).not.toHaveBeenCalled();
  });

  it('первое открытие заранее выданной попытки фиксирует старт', async () => {
    const mine = { id: 'issued', session: 'sess', variant: 'v1', status: 'started', started_at: '', created: '2026-10-01T10:00:00Z' };
    mockApi.getAttemptsByDevice.mockResolvedValue([mine]);
    mockApi.updateAttempt.mockImplementation(async (id, patch) => ({ ...mine, ...patch }));
    mockApi.getVariant.mockResolvedValue(variant('v1', 1));
    const { result } = renderHook(() => useStudentSession('sess', 'dev-1', null));
    await waitFor(() => expect(result.current.attempt?.id).toBe('issued'));
    expect(mockApi.updateAttempt).toHaveBeenCalledWith('issued', { started_at: expect.any(String) });
  });

  it('продолжение начатой попытки — номер по своим попыткам, чужие не нужны', async () => {
    const mine = { id: 'a1', session: 'sess', device_id: 'dev-1', variant: 'v1', status: 'started', created: '2026-10-01T10:00:00Z' };
    mockApi.getAttemptsByDevice.mockResolvedValue([mine]);
    mockApi.getVariant.mockResolvedValue(variant('v1', 1));
    const { result } = renderHook(() => useStudentSession('sess', 'dev-1', null));
    await waitFor(() => expect(result.current.attempt?.id).toBe('a1'));
    expect(result.current.attempt.issueNumber).toBe(1);
    expect(mockApi.getAttemptsBySession).not.toHaveBeenCalled();
  });

  it('на старте и при продолжении задачи идут по позициям варианта', async () => {
    const orderedVariant = {
      ...variant('v1', 1),
      tasks: ['t1', 't2', 't3'],
      order: [{ taskId: 't2', position: 2 }, { taskId: 't3', position: 0 }, { taskId: 't1', position: 1 }],
      expand: { tasks: [{ id: 't1' }, { id: 't2' }, { id: 't3' }] },
    };
    mockApi.getVariantsByWork.mockResolvedValue([orderedVariant]);
    mockApi.getSessionVariantLoad.mockResolvedValue([]);
    const { result, unmount } = renderHook(() => useStudentSession('sess', 'dev-1', null));
    await waitFor(() => expect(result.current.loading).toBe(false));
    await act(async () => { await result.current.startAttempt('Иванов'); });
    expect(result.current.tasks.map(task => task.id)).toEqual(['t3', 't1', 't2']);

    mockApi.getAttemptsByDevice.mockResolvedValue([result.current.attempt]);
    mockApi.getVariant.mockResolvedValue(orderedVariant);
    unmount();
    const resumed = renderHook(() => useStudentSession('sess', 'dev-1', null));
    await waitFor(() => expect(resumed.result.current.tasks.map(task => task.id)).toEqual(['t3', 't1', 't2']));
  });
});

describe('pb.beforeSend — параметр device', () => {
  it('только к попыткам и ответам, только при известном устройстве', async () => {
    vi.doUnmock('../shared/services/pb/client.js');
    const { pb } = await vi.importActual('../shared/services/pb/client.js');
    localStorage.setItem('ege_device_id', 'uuid-123');
    const a = await pb.beforeSend('https://x/api/collections/attempts/records', { query: { filter: 'f' } });
    expect(a.options.query).toEqual({ filter: 'f', device: 'uuid-123' });
    const b = await pb.beforeSend('https://x/api/collections/attempt_answers/records/abc', {});
    expect(b.options.query).toEqual({ device: 'uuid-123' });
    const c = await pb.beforeSend('https://x/api/collections/tasks/records', {});
    expect(c.options.query).toBeUndefined();
    localStorage.removeItem('ege_device_id');
    const d = await pb.beforeSend('https://x/api/collections/attempts/records', {});
    expect(d.options.query).toBeUndefined();
  });
});
