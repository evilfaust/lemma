/**
 * «У Lemma новый значок» (v3.9.560): iOS не обновляет значок с экрана «Домой»,
 * поэтому ученику на iPhone со СТАРОЙ установкой один раз показываем плашку.
 * Сторожит, что свежая установка (значок уже новый) плашку не получает,
 * а Android и браузер — вообще никогда.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import {
  bootIconGeneration, needsIconRefresh,
  ICON_GENERATION, ICON_GEN_KEY, AUTH_KEY,
} from '../student/pwa/iconRefresh';
import { isIosDevice } from '../student/pwa/install';

const memoryStorage = (init = {}) => {
  const m = new Map(Object.entries(init));
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    dump: () => Object.fromEntries(m),
  };
};

// модуль ниже подменён для карточки — чистое правило записи берём настоящим
const { markIconRefreshed } = await vi.importActual('../student/pwa/iconRefresh');

describe('iconRefresh: чей значок старый', () => {
  it('в хранилище был вход — установка старая, значок прошлого поколения', () => {
    const s = memoryStorage({ [AUTH_KEY]: '{"token":"x"}' });
    expect(bootIconGeneration(s)).toBe(1);
    expect(s.dump()[ICON_GEN_KEY]).toBe('1');
  });

  it('хранилище пустое — свежая установка, значок уже новый', () => {
    const s = memoryStorage();
    expect(bootIconGeneration(s)).toBe(ICON_GENERATION);
    // и решение запомнено: войдёт позже — плашки всё равно не будет
    s.setItem(AUTH_KEY, '{"token":"x"}');
    expect(bootIconGeneration(s)).toBe(ICON_GENERATION);
  });

  it('закрыли плашку — следующий запуск без неё', () => {
    const s = memoryStorage({ [AUTH_KEY]: 'x' });
    expect(bootIconGeneration(s)).toBe(1);
    markIconRefreshed(s);
    expect(bootIconGeneration(s)).toBe(ICON_GENERATION);
  });

  it('хранилище недоступно — не беспокоим', () => {
    const broken = { getItem: () => { throw new Error('private'); }, setItem: () => { throw new Error('private'); } };
    expect(bootIconGeneration(broken)).toBe(ICON_GENERATION);
    expect(() => markIconRefreshed(broken)).not.toThrow();
  });

  it('плашка — только iPhone, открытый значком, со старым значком', () => {
    expect(needsIconRefresh({ ios: true, standalone: true, generation: 1 })).toBe(true);
    expect(needsIconRefresh({ ios: true, standalone: false, generation: 1 })).toBe(false); // Safari
    expect(needsIconRefresh({ ios: false, standalone: true, generation: 1 })).toBe(false); // Android сам обновит
    expect(needsIconRefresh({ ios: true, standalone: true, generation: ICON_GENERATION })).toBe(false);
  });

  it('iPad «под Mac» узнаётся как iOS, Mac — нет', () => {
    expect(isIosDevice({ ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)' })).toBe(true);
    expect(isIosDevice({ ua: 'Macintosh', platform: 'MacIntel', maxTouchPoints: 5 })).toBe(true);
    expect(isIosDevice({ ua: 'Macintosh', platform: 'MacIntel', maxTouchPoints: 0 })).toBe(false);
  });
});

// ── Карточка на главной ──────────────────────────────────────────────────────
const env = vi.hoisted(() => ({ ios: true, standalone: true, generation: 1, marked: 0 }));

vi.mock('../student/pwa/install', async (orig) => ({
  ...(await orig()),
  isStandalone: () => env.standalone,
  currentIsIos: () => env.ios,
  currentInstallPlatform: () => null,
}));
vi.mock('../student/pwa/iconRefresh', async (orig) => ({
  ...(await orig()),
  homeIconGeneration: () => env.generation,
  markIconRefreshed: () => { env.marked += 1; },
}));

const { InstallAppCard } = await import('../student/pwa/InstallApp');

describe('InstallAppCard: плашка «новый значок»', () => {
  beforeEach(() => { Object.assign(env, { ios: true, standalone: true, generation: 1, marked: 0 }); });

  it('iPhone со старым значком — плашка, инструкция с предупреждением про вход', () => {
    render(<InstallAppCard />);
    expect(screen.getByText('У Lemma новый значок')).toBeTruthy();
    fireEvent.click(screen.getByText('Как поменять'));
    expect(screen.getByText(/логин и пароль/)).toBeTruthy();
    expect(screen.getByText(/Старый значок тоже работает/)).toBeTruthy();
    expect(env.marked).toBe(0); // открыть инструкцию — ещё не «закрыть плашку»
    fireEvent.click(screen.getByText('Понятно'));
    expect(env.marked).toBe(1);
    expect(screen.queryByText('У Lemma новый значок')).toBeNull();
  });

  it('крестик — плашка уходит навсегда', () => {
    render(<InstallAppCard />);
    fireEvent.click(screen.getByLabelText('Скрыть'));
    expect(env.marked).toBe(1);
    expect(screen.queryByText('У Lemma новый значок')).toBeNull();
  });

  it('свежая установка, Android, Safari — плашки нет', () => {
    for (const patch of [{ generation: ICON_GENERATION }, { ios: false }, { standalone: false }]) {
      Object.assign(env, { ios: true, standalone: true, generation: 1 }, patch);
      const { unmount } = render(<InstallAppCard />);
      expect(screen.queryByText('У Lemma новый значок')).toBeNull();
      unmount();
    }
  });
});
