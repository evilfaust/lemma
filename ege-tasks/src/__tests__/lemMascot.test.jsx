import { describe, it, expect } from 'vitest';
import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { render } from '@testing-library/react';
import { LEM_POSES, LEM_MOODS, moodForPercent, pickLemPose, startMood, HURRY_MS } from '../utils/lemMascot';
import LemMascot from '../components/student/LemMascot';

const ASSETS = resolve(__dirname, '../assets/lem');

describe('маскот Лем', () => {
  it('у каждой позы есть файл, каждое настроение ссылается на существующие позы', () => {
    const files = new Set(readdirSync(ASSETS).filter((f) => f.endsWith('.webp')).map((f) => f.replace('.webp', '')));
    for (const pose of Object.keys(LEM_POSES)) expect(files.has(pose), pose).toBe(true);
    for (const [mood, list] of Object.entries(LEM_MOODS)) {
      expect(list.length, mood).toBeGreaterThan(0);
      for (const pose of list) expect(LEM_POSES[pose], `${mood}: ${pose}`).toBeTruthy();
    }
  });

  it('новые позы 33–38 не лежат без дела: каждая есть хотя бы в одном настроении', () => {
    const used = new Set(Object.values(LEM_MOODS).flat());
    for (const pose of ['tangled', 'eager', 'peek', 'calm', 'proud', 'moved']) expect(used.has(pose), pose).toBe(true);
  });

  it('настроение по проценту: пороги 100 / 90 / 70 / 40 / 20', () => {
    expect(moodForPercent(100)).toBe('perfect');
    expect(moodForPercent(99.9)).toBe('excellent');
    expect(moodForPercent(90)).toBe('excellent');
    expect(moodForPercent(89.9)).toBe('good');
    expect(moodForPercent(70)).toBe('good');
    expect(moodForPercent(69)).toBe('almost');
    expect(moodForPercent(40)).toBe('almost');
    expect(moodForPercent(39)).toBe('low');
    expect(moodForPercent(20)).toBe('low');
    expect(moodForPercent(19)).toBe('veryLow');
    expect(moodForPercent(0)).toBe('veryLow');
    expect(moodForPercent(NaN)).toBe('almost');
  });

  it('хороший результат — только радостные позы, слабый — не радостные', () => {
    const happy = new Set(['joy', 'success', 'relief', 'discovery', 'perfect', 'laughter', 'wink', 'proud', 'moved']);
    for (const pose of [...LEM_MOODS.perfect, ...LEM_MOODS.excellent, ...LEM_MOODS.good]) expect(happy.has(pose)).toBe(true);
    for (const pose of [...LEM_MOODS.low, ...LEM_MOODS.veryLow]) expect(happy.has(pose)).toBe(false);
    expect(LEM_MOODS.perfect).toEqual(['perfect']);
    expect(LEM_MOODS.veryLow).toEqual(expect.arrayContaining(['sad', 'displeased']));
    expect(LEM_MOODS.submitted).toEqual(['waiting', 'hope', 'gratitude', 'peek']);
    // Хохот, подмигивание, гордость, умиление — только за хороший результат, не за слабый.
    for (const pose of [...LEM_MOODS.almost, ...LEM_MOODS.low, ...LEM_MOODS.veryLow]) {
      expect(['laughter', 'wink', 'proud', 'moved']).not.toContain(pose);
    }
  });

  it('экран «Начать работу»: спешка, если срок в ближайшие сутки или прошёл', () => {
    const now = Date.parse('2026-12-16T12:00:00Z');
    expect(startMood(null, now)).toBe('start');
    expect(startMood('ерунда', now)).toBe('start');
    expect(startMood(new Date(now + HURRY_MS + 60000).toISOString(), now)).toBe('start');
    expect(startMood(new Date(now + 3 * 3600000).toISOString(), now)).toBe('hurry');
    expect(startMood(new Date(now - 3600000).toISOString(), now)).toBe('hurry');
    expect(LEM_MOODS.start).toContain('greeting');
  });

  it('с seed поза устойчива, без seed — из списка настроения', () => {
    const a = pickLemPose('start', { seed: 'att123' });
    for (let i = 0; i < 5; i += 1) expect(pickLemPose('start', { seed: 'att123' })).toBe(a);
    expect(pickLemPose('excellent', { random: () => 0 })).toBe(LEM_MOODS.excellent[0]);
    expect(pickLemPose('excellent', { random: () => 0.999 })).toBe(LEM_MOODS.excellent.at(-1));
    expect(LEM_MOODS.low).toContain(pickLemPose('low', { seed: 'x' }));
  });

  it('рисует картинку выбранной позы без подписи для скринридера', () => {
    const { container } = render(<LemMascot mood="excellent" seed="a1" size={100} />);
    const img = container.querySelector('img.lem-mascot');
    expect(img).toBeTruthy();
    expect(LEM_MOODS.excellent).toContain(img.dataset.pose);
    expect(img.getAttribute('alt')).toBe('');
    expect(img.style.height).toBe('100px');
    expect(img.getAttribute('src')).toBeTruthy();
  });
});
