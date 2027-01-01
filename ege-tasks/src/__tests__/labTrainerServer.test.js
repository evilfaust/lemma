// @vitest-environment node
// Копии правил тренажёров: браузер (trainerGame.js, реестр trainers.js,
// модули тренажёров) и хук (pb_hooks/lab_trainer_lib.js) обязаны совпадать.
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import * as game from '../utils/lab/trainerGame';
import { TRAINERS, trainerFromPath, trainerPath } from '../utils/lab/trainers';
import * as interval from '../utils/lab/intervalTrainer';
import * as extremum from '../utils/lab/extremumTrainer';
import * as base18 from '../utils/lab/base18Trainer';
import * as roots from '../utils/lab/rootsTrainer';
import * as lognum from '../utils/lab/lognumTrainer';
import * as logprop from '../utils/lab/logpropTrainer';
import * as logeq from '../utils/lab/logeqTrainer';
import * as logineq from '../utils/lab/logineqTrainer';
import * as logeq13 from '../utils/lab/logeq13Trainer';
import * as logineq15 from '../utils/lab/logineq15Trainer';
import * as derivgraph from '../utils/lab/derivgraphTrainer';
import * as wordprob from '../utils/lab/wordprobTrainer';
import * as trigeq from '../utils/lab/trigeqTrainer';
import * as expeq from '../utils/lab/expeqTrainer';
import * as expsub from '../utils/lab/expsubTrainer';
import { applyTaskResult as intervalApply, INTERVAL_CONFIG } from '../utils/lab/intervalGame';

const lib = createRequire(import.meta.url)('../../../pocketbase/pb_hooks/lab_trainer_lib.js');
const CORES = { interval, extremum, base18, roots, lognum, logprop, logeq, logineq, logeq13, logineq15, derivgraph, wordprob, trigeq, expeq, expsub };

function seeded(seed) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 2 ** 32; };
}
const record = (id, data = {}, collection = '') => ({
  id, collection: () => ({ name: collection }),
  getString: k => (typeof data[k] === 'object' ? JSON.stringify(data[k]) : String(data[k] ?? '')),
  getStringSlice: k => data[k] || [],
});

describe('реестр тренажёров: сервер, клиент, модули', () => {
  it('ключи, шаги, уровни и задания совпадают', () => {
    expect(Object.keys(lib.TRAINERS)).toEqual(TRAINERS.map(t => t.key));
    for (const t of TRAINERS) {
      const core = CORES[t.key], cfg = lib.TRAINERS[t.key];
      expect(cfg.title).toBe(t.title);
      expect(cfg.steps).toEqual(core.STEP_KEYS);
      expect(cfg.levels).toBe(core.LEVEL_COUNT);
      expect(t.levelCount).toBe(core.LEVEL_COUNT);
      expect(cfg.tasks).toBe(core.TASKS_PER_LEVEL);
      expect(t.tasksPerLevel).toBe(core.TASKS_PER_LEVEL);
    }
    expect(INTERVAL_CONFIG.steps).toEqual(lib.TRAINERS.interval.steps);
  });
  it('адреса ученика', () => {
    expect(trainerPath('extremum')).toBe('/student/lab/extremum');
    expect(trainerFromPath('/student/lab/extremum')).toBe('extremum');
    expect(trainerFromPath('/student/lab/interval/')).toBe('interval');
    expect(trainerFromPath('/student/lab-interval')).toBe('interval');
    expect(trainerFromPath('/student/lab-interval/abcdefghij12345')).toBe('interval');
    expect(trainerFromPath('/student/lab/nope')).toBeNull();
    expect(trainerFromPath('/student/')).toBeNull();
  });
});

describe('две копии правил очков и прогресса', () => {
  it('константы совпадают', () => {
    expect(lib.LIVES).toBe(game.LIVES);
    expect(lib.LOG_LIMIT).toBe(game.LOG_LIMIT);
    for (let e = 0; e < 6; e++) for (let s = 0; s < 6; s++) expect(lib.scoreTask(e, s)).toEqual(game.scoreTask(e, s));
    for (let e = 0; e < 20; e++) expect(lib.starsFor(e)).toBe(game.starsFor(e));
    expect(lib.emptyProgress()).toEqual(game.emptyProgress());
  });
  for (const t of TRAINERS) {
    it(`случайная история «${t.title}» даёт одинаковый прогресс`, () => {
      const cfg = lib.TRAINERS[t.key];
      const rnd = seeded(42);
      let a = game.emptyProgress(), b = lib.emptyProgress();
      for (let k = 0; k < 400; k++) {
        const level = 1 + Math.floor(rnd() * cfg.levels);
        const taskNo = a.run[level]?.taskNo ?? 0;
        const errors = {};
        for (const key of cfg.steps) if (rnd() < 0.15) errors[key] = 1 + Math.floor(rnd() * 2);
        const payload = { level, taskNo, tex: `t${k}`, errors, shown: rnd() < 0.1 ? [cfg.steps[cfg.steps.length - 1]] : [], steps: cfg.steps.filter(() => rnd() < 0.7) };
        const now = new Date(Date.UTC(2026, 11, 18, 0, k)).toISOString();
        const x = game.applyTaskResult(a, payload, cfg, now), y = lib.applyTaskResult(b, lib.cleanPayload(payload, cfg), cfg, now);
        expect(y).toEqual(x);
        a = x.progress; b = y.progress;
      }
      expect(a.log).toHaveLength(game.LOG_LIMIT);
    });
  }
  it('метод интервалов: прежняя обёртка — то же правило', () => {
    const payload = { level: 1, taskNo: 0, tex: 'x>0', errors: { signs: 1 }, shown: [], steps: ['order', 'signs'] };
    const now = '2026-12-18T00:00:00.000Z';
    expect(intervalApply(game.emptyProgress(), payload, now)).toEqual(lib.applyTaskResult(lib.emptyProgress(), payload, lib.TRAINERS.interval, now));
  });
  it('несовпадение номера задания — 409 в обеих копиях', () => {
    const cfg = lib.TRAINERS.extremum;
    expect(() => lib.applyTaskResult(lib.emptyProgress(), { level: 1, taskNo: 3, errors: {} }, cfg)).toThrow(expect.objectContaining({ status: 409 }));
    expect(() => game.applyTaskResult(game.emptyProgress(), { level: 1, taskNo: 3, errors: {} }, cfg)).toThrow(expect.objectContaining({ status: 409 }));
  });
});

describe('сервер не верит клиенту', () => {
  const cfg = lib.TRAINERS.interval;
  const ok = { level: 2, taskNo: 0, tex: 'x>0', errors: { signs: 1 }, shown: ['signs'], steps: ['order', 'signs'] };
  it('чистит итог задания', () => {
    expect(lib.cleanPayload({ ...ok, extra: 'x', points: 9999 }, cfg)).toEqual(ok);
    expect(lib.cleanPayload({ ...ok, errors: { signs: 0 } }, cfg).errors).toEqual({});
    for (const bad of [{ level: 0 }, { level: 11 }, { taskNo: 5 }, { taskNo: 1.5 }, { tex: '' }, { tex: 'x'.repeat(2000) },
      { errors: { hack: 1 } }, { errors: { signs: -1 } }, { errors: { signs: 99 } }, { shown: ['nope'] }, { steps: 'signs' }]) {
      expect(() => lib.cleanPayload({ ...ok, ...bad }, cfg), JSON.stringify(bad)).toThrow();
    }
  });
  it('шаги и уровни — своего тренажёра', () => {
    const ext = lib.TRAINERS.extremum;
    expect(() => lib.cleanPayload(ok, ext)).toThrow(); // шаг order — чужой
    expect(lib.cleanPayload({ ...ok, steps: ['zeros', 'signs'], shown: [], errors: { zeros: 1 } }, ext).steps).toEqual(['zeros', 'signs']);
    expect(() => lib.cleanPayload({ ...ok, level: 10, steps: [], shown: [], errors: {} }, ext)).toThrow();
    expect(() => lib.cleanPayload({ ...ok, errors: { deriv: 1 } }, cfg)).toThrow();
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
