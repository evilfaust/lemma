// @vitest-environment node
// Копии очков и прогресса тренажёра: браузер (intervalGame.js) и хук
// (pb_hooks/lab_interval_lib.js) обязаны считать одинаково.
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import * as game from '../utils/lab/intervalGame';
import { STEP_KEYS, TASKS_PER_LEVEL, LEVEL_COUNT } from '../utils/lab/intervalTrainer';

const lib = createRequire(import.meta.url)('../../../pocketbase/pb_hooks/lab_interval_lib.js');

function seeded(seed) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 2 ** 32; };
}
const record = (id, data = {}, collection = '') => ({
  id, collection: () => ({ name: collection }),
  getString: k => (typeof data[k] === 'object' ? JSON.stringify(data[k]) : String(data[k] ?? '')),
  getStringSlice: k => data[k] || [],
});

describe('две копии правил тренажёра', () => {
  it('константы совпадают', () => {
    expect(lib.STEP_KEYS).toEqual(STEP_KEYS);
    expect(lib.TASKS_PER_LEVEL).toBe(TASKS_PER_LEVEL);
    expect(lib.LEVEL_COUNT).toBe(LEVEL_COUNT);
    for (let e = 0; e < 6; e++) for (let s = 0; s < 6; s++) expect(lib.scoreTask(e, s)).toEqual(game.scoreTask(e, s));
    for (let e = 0; e < 20; e++) expect(lib.starsFor(e)).toBe(game.starsFor(e));
    expect(lib.emptyProgress()).toEqual(game.emptyProgress());
  });
  it('случайная история прохождения даёт одинаковый прогресс', () => {
    const rnd = seeded(42);
    let a = game.emptyProgress(), b = lib.emptyProgress();
    for (let k = 0; k < 400; k++) {
      const level = 1 + Math.floor(rnd() * LEVEL_COUNT);
      const taskNo = a.run[level]?.taskNo ?? 0;
      const errors = {};
      for (const key of STEP_KEYS) if (rnd() < 0.15) errors[key] = 1 + Math.floor(rnd() * 2);
      const payload = { level, taskNo, tex: `t${k}`, errors, shown: rnd() < 0.1 ? ['signs'] : [], steps: STEP_KEYS.filter(() => rnd() < 0.7) };
      const now = new Date(Date.UTC(2026, 11, 18, 0, k)).toISOString();
      const x = game.applyTaskResult(a, payload, now), y = lib.applyTaskResult(b, lib.cleanPayload(payload), now);
      expect(y).toEqual(x);
      a = x.progress; b = y.progress;
    }
    expect(a.log).toHaveLength(game.LOG_LIMIT);
  });
  it('несовпадение номера задания — 409 в обеих копиях', () => {
    expect(() => lib.applyTaskResult(lib.emptyProgress(), { level: 1, taskNo: 3, errors: {} })).toThrow(expect.objectContaining({ status: 409 }));
    expect(() => game.applyTaskResult(game.emptyProgress(), { level: 1, taskNo: 3, errors: {} })).toThrow(expect.objectContaining({ status: 409 }));
  });
});

describe('сервер не верит клиенту', () => {
  const ok = { level: 2, taskNo: 0, tex: 'x>0', errors: { signs: 1 }, shown: ['signs'], steps: ['order', 'signs'] };
  it('чистит итог задания', () => {
    expect(lib.cleanPayload({ ...ok, extra: 'x', points: 9999 })).toEqual(ok);
    expect(lib.cleanPayload({ ...ok, errors: { signs: 0 } }).errors).toEqual({});
    for (const bad of [{ level: 0 }, { level: 11 }, { taskNo: 5 }, { taskNo: 1.5 }, { tex: '' }, { tex: 'x'.repeat(2000) },
      { errors: { hack: 1 } }, { errors: { signs: -1 } }, { errors: { signs: 99 } }, { shown: ['nope'] }, { steps: 'signs' }]) {
      expect(() => lib.cleanPayload({ ...ok, ...bad }), JSON.stringify(bad)).toThrow();
    }
  });
  it('права учителя и ученика', () => {
    const teacher = (role, sections = ['lab']) => record('t', { role, allowed_sections: sections }, 'teachers');
    expect(() => lib.teacher(teacher('editor'))).not.toThrow();
    expect(() => lib.teacher(teacher('superadmin', []))).not.toThrow();
    expect(() => lib.teacher(teacher('editor', []))).toThrow('лаборатории');
    expect(() => lib.editor(teacher('viewer'))).toThrow('прав');
    expect(() => lib.teacher(record('s', {}, 'students'))).toThrow();
    expect(() => lib.student(record('t', {}, 'teachers'))).toThrow();
    const group = record('g', { owner: 'a', co_teachers: ['b'] });
    expect(lib.groupAccess(record('a', { role: 'editor' }), group)).toBe(true);
    expect(lib.groupAccess(record('b', { role: 'editor' }), group)).toBe(true);
    expect(lib.groupAccess(record('c', { role: 'editor' }), group)).toBe(false);
    expect(lib.groupAccess(record('c', { role: 'superadmin' }), group)).toBe(true);
  });
});
