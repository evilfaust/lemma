import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { createRequire } from 'node:module';

const mockApi = vi.hoisted(() => ({ getStereoRooms: vi.fn(), updateStereoRoom: vi.fn(), deleteStereoRoom: vi.fn() }));
vi.mock('../shared/services/pocketbase', () => ({ api: mockApi, default: {} }));

// eslint-disable-next-line import/first
import useStereoLive from '../hooks/useStereoLive';

const { cutoff, closeStale, STALE_MS } = createRequire(import.meta.url)('../../../pocketbase/pb_hooks/stereo_live_lib.js');

const scene = (n) => ({ body: { kind: 'cube', a: 4 }, ops: Array.from({ length: n }, (_, i) => ({ id: `o${i}` })) });
const flushAll = () => act(async () => { await vi.advanceTimersByTimeAsync(0); });

describe('эфир при сбое сети', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    mockApi.getStereoRooms.mockResolvedValue([{ id: 'r1', live: true }]);
    mockApi.updateStereoRoom.mockReset();
  });
  afterEach(() => vi.useRealTimers());

  const start = async () => {
    const h = renderHook(({ s }) => useStereoLive({ scene: s }), { initialProps: { s: scene(0) } });
    await flushAll();
    return h;
  };

  it('правка не теряется: повтор уходит с последней сценой', async () => {
    const h = await start();
    mockApi.updateStereoRoom.mockRejectedValueOnce(Object.assign(new Error('net'), { status: 0 }));
    mockApi.updateStereoRoom.mockImplementation(async (id, p) => ({ id, live: true, ...p }));
    h.rerender({ s: scene(1) });
    await flushAll();
    expect(h.result.current.error).toMatch(/Нет связи/);
    h.rerender({ s: scene(2) });
    await flushAll();
    expect(mockApi.updateStereoRoom).toHaveBeenCalledTimes(1); // ждём, а не долбим
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    expect(mockApi.updateStereoRoom.mock.calls.at(-1)[1].scene.ops).toHaveLength(2);
    expect(h.result.current.error).toBe('');
  });

  it('«Стоп» без сети доходит, когда она появилась', async () => {
    const h = await start();
    mockApi.updateStereoRoom.mockRejectedValueOnce(Object.assign(new Error('net'), { status: 0 }));
    mockApi.updateStereoRoom.mockImplementation(async (id, p) => ({ id, live: true, ...p }));
    act(() => h.result.current.stop());
    await flushAll();
    await act(async () => { window.dispatchEvent(new Event('online')); await vi.advanceTimersByTimeAsync(0); });
    expect(mockApi.updateStereoRoom).toHaveBeenLastCalledWith('r1', expect.objectContaining({ live: false }));
    expect(h.result.current.isLive).toBe(false);
  });

  it('отказ сервера (403) не повторяется', async () => {
    const h = await start();
    mockApi.updateStereoRoom.mockRejectedValue(Object.assign(new Error('нет прав'), { status: 403 }));
    h.rerender({ s: scene(1) });
    await flushAll();
    await act(async () => { await vi.advanceTimersByTimeAsync(60000); });
    expect(mockApi.updateStereoRoom).toHaveBeenCalledTimes(1);
    expect(h.result.current.error).toBe('нет прав');
  });

  it('сервер погасил забытый эфир — учитель видит почему', async () => {
    const h = await start();
    mockApi.updateStereoRoom.mockImplementation(async (id, p) => ({ id, live: false, ...p }));
    h.rerender({ s: scene(1) });
    await flushAll();
    expect(h.result.current.isLive).toBe(false);
    expect(h.result.current.error).toMatch(/выключился сам/);
  });
});

describe('забытый эфир на сервере', () => {
  it('граница — в формате дат PocketBase, комнаты только выключаются', () => {
    const now = Date.parse('2026-12-26T12:00:00.000Z');
    expect(STALE_MS).toBe(3 * 3600 * 1000);
    expect(cutoff(now)).toBe('2026-12-26 09:00:00.000Z');
    const set = vi.fn();
    const app = { findRecordsByFilter: vi.fn(() => [{ set }]), save: vi.fn() };
    expect(closeStale(app, now)).toBe(1);
    expect(app.findRecordsByFilter.mock.calls[0][5]).toEqual({ cut: '2026-12-26 09:00:00.000Z' });
    expect(set).toHaveBeenCalledWith('live', false);
    expect(app.save).toHaveBeenCalledTimes(1);
  });
});
