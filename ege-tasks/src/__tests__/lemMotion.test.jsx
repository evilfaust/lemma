import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, act, fireEvent } from '@testing-library/react';
import {
  LEM_ANIMATED, LEM_PLAY_DELAY_MS, motionAllowed, motionEnv, canAnimate, playedToday, markPlayed, shouldAutoplay,
} from '../utils/lemMotion';
import { LEM_POSES } from '../utils/lemMascot';
import LemMascot from '../components/student/LemMascot';

const ANIM = resolve(__dirname, '../assets/lem/anim');

function memoryStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
}

describe('анимированный Лем: правила', () => {
  it('у каждой анимации есть файл и статичная поза с тем же ключом', () => {
    const files = new Set(readdirSync(ANIM).filter((f) => f.endsWith('.webp')).map((f) => f.replace('.webp', '')));
    for (const pose of Object.keys(LEM_ANIMATED)) {
      expect(files.has(pose), pose).toBe(true);
      expect(LEM_POSES[pose], pose).toBeTruthy();
    }
    for (const f of files) expect(LEM_ANIMATED[f], `лишний файл ${f}`).toBeTruthy();
  });

  it('«уменьшить движение» и экономия трафика — только статика', () => {
    expect(motionAllowed({})).toBe(true);
    expect(motionAllowed({ reducedMotion: true })).toBe(false);
    expect(motionAllowed({ saveData: true })).toBe(false);
    expect(canAnimate('greeting', {})).toBe(true);
    expect(canAnimate('tired', {})).toBe(false);
    expect(canAnimate('greeting', { reducedMotion: true })).toBe(false);
  });

  it('окружение читается из matchMedia и navigator.connection', () => {
    const win = {
      matchMedia: (q) => ({ matches: q.includes('reduce') }),
      navigator: { connection: { saveData: true } },
    };
    expect(motionEnv(win)).toEqual({ reducedMotion: true, saveData: true });
    expect(motionEnv({})).toEqual({ reducedMotion: false, saveData: false });
  });

  it('«раз в день»: сыграла сегодня — завтра снова можно', () => {
    const storage = memoryStorage();
    const today = new Date(2026, 11, 19, 10).getTime();
    const later = new Date(2026, 11, 19, 21).getTime();
    const tomorrow = new Date(2026, 11, 20, 8).getTime();
    expect(playedToday('home:s1:greeting', { now: today, storage })).toBe(false);
    markPlayed('home:s1:greeting', { now: today, storage });
    expect(playedToday('home:s1:greeting', { now: later, storage })).toBe(true);
    expect(playedToday('home:s1:greeting', { now: tomorrow, storage })).toBe(false);
    expect(playedToday('home:s1:question', { now: later, storage })).toBe(false);
    // Без хранилища — не помним, но и не падаем.
    expect(playedToday('x', {})).toBe(false);
    expect(() => markPlayed('x', {})).not.toThrow();
  });

  it('автозапуск: только где разрешено, у позы с анимацией и не повторно за день', () => {
    const storage = memoryStorage();
    const env = { reducedMotion: false, saveData: false };
    expect(shouldAutoplay({ pose: 'success', animate: true, env, storage })).toBe(true);
    expect(shouldAutoplay({ pose: 'success', animate: false, env, storage })).toBe(false);
    expect(shouldAutoplay({ pose: 'joy', animate: true, env, storage })).toBe(false);
    expect(shouldAutoplay({ pose: 'success', animate: true, env: { reducedMotion: true }, storage })).toBe(false);
    markPlayed('k', { storage });
    expect(shouldAutoplay({ pose: 'success', animate: true, once: 'k', env, storage })).toBe(false);
    expect(shouldAutoplay({ pose: 'success', animate: true, once: 'другой', env, storage })).toBe(true);
  });
});

describe('анимированный Лем: компонент', () => {
  let created;
  beforeEach(() => {
    vi.useFakeTimers();
    created = 0;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(new Blob(['webp']), { status: 200 }));
    URL.createObjectURL = vi.fn(() => `blob:lem-${++created}`);
    URL.revokeObjectURL = vi.fn();
    localStorage.clear();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const settle = async (ms) => {
    await act(async () => { await vi.advanceTimersByTimeAsync(ms); });
  };

  it('сначала статика, потом анимация один раз и снова статика', async () => {
    const { container } = render(<LemMascot pose="success" animate />);
    const img = container.querySelector('img');
    const still = img.getAttribute('src');
    expect(still).not.toMatch(/^blob:/);
    await settle(LEM_PLAY_DELAY_MS + 10);
    expect(img.getAttribute('src')).toBe('blob:lem-1');
    expect(img.dataset.playing).toBe('true');
    await settle(LEM_ANIMATED.success + 300);
    expect(img.getAttribute('src')).toBe(still);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:lem-1');
  });

  it('без animate и у позы без анимации — ничего не качается', async () => {
    render(<LemMascot pose="success" />);
    render(<LemMascot pose="joy" animate />);
    await settle(3000);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('«уменьшить движение» — только статика', async () => {
    const mm = vi.spyOn(window, 'matchMedia').mockImplementation((q) => ({
      matches: q.includes('reduce'), media: q, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {},
    }));
    const { container } = render(<LemMascot pose="greeting" animate />);
    await settle(3000);
    expect(container.querySelector('img').getAttribute('src')).not.toMatch(/^blob:/);
    expect(fetch).not.toHaveBeenCalled();
    mm.mockRestore();
  });

  it('once: на главной второй раз за день не играет, нажатие — повторяет', async () => {
    const first = render(<LemMascot pose="greeting" animate once="home:s1:greeting" />);
    await settle(LEM_PLAY_DELAY_MS + 10);
    expect(first.container.querySelector('img').getAttribute('src')).toMatch(/^blob:/);
    await settle(3000);
    first.unmount();

    const again = render(<LemMascot pose="greeting" animate once="home:s1:greeting" />);
    const img = again.container.querySelector('img');
    await settle(3000);
    expect(img.getAttribute('src')).not.toMatch(/^blob:/);

    fireEvent.click(img);
    await settle(10);
    expect(img.getAttribute('src')).toMatch(/^blob:/);
  });

  it('файл не скачался — Лем остаётся статичным', async () => {
    fetch.mockImplementation(async () => new Response('', { status: 404 }));
    const { container } = render(<LemMascot pose="idea" animate />);
    await settle(3000);
    expect(container.querySelector('img').getAttribute('src')).not.toMatch(/^blob:/);
  });
});
