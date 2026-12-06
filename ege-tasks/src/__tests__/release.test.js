// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { decideGuard } from '../../release.mjs';

// Регрессия 3.9.489: ученический сайт собрали из исходника, где не было уже
// опубликованных правок. Теперь прод = коммит, и выкладка разрешена только
// поверх его потомка.
const head = 'b'.repeat(40);
const live = { releaseId: '3.9.541-1', commit: 'a'.repeat(40) };

describe('decideGuard — нельзя откатить опубликованное', () => {
  it('потомок опубликованного коммита — можно', () => {
    expect(decideGuard({ live, head, pushed: true, isAncestor: true })).toEqual({ ok: true, mode: 'forward' });
  });
  it('опубликованного коммита нет в истории — стоп', () => {
    const d = decideGuard({ live, head, pushed: true, isAncestor: false });
    expect(d.ok).toBe(false);
    expect(d.reason).toMatch(/откатила бы/);
  });
  it('не отправленный в origin/main коммит — стоп', () => {
    expect(decideGuard({ live, head, pushed: false, isAncestor: true }).ok).toBe(false);
  });
  it('повторная выкладка того же коммита — можно', () => {
    expect(decideGuard({ live: { ...live, commit: head }, head, pushed: true, isAncestor: true }).mode).toBe('same');
  });
  it('прод без коммита — только явным --adopt', () => {
    const old = { releaseId: '3.9.540-x' };
    expect(decideGuard({ live: old, head, pushed: true, isAncestor: false }).ok).toBe(false);
    expect(decideGuard({ live: old, head, pushed: true, isAncestor: false, adopt: true })).toEqual({ ok: true, mode: 'adopt' });
  });
});
