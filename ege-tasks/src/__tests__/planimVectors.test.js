import { describe, it, expect } from 'vitest';
import {
  evaluateScene, tryAppendOps, parseCommand, describeOp, opToCommand,
  renderPlanim, fitView, COMMAND_HELP,
} from '../utils/planim';
import { planimSvgString } from '../utils/planim/render';
import { measureInfo } from '../utils/planim/workspace';

function build(...cmds) {
  let scene = { ops: [] };
  for (const cmd of cmds) {
    const r = parseCommand(cmd, evaluateScene(scene));
    expect({ cmd, error: r.error }).toEqual({ cmd, error: undefined });
    const res = tryAppendOps(scene, r.ops || [r.op]);
    expect({ cmd, error: res.error }).toEqual({ cmd, error: null });
    scene = res.scene;
  }
  return scene;
}
const frameOf = (model) => renderPlanim(model, fitView(model, { width: 600, height: 400 }, { padding: 40 }), { width: 600, height: 400 });

describe('вектор и координатные оси', () => {
  it('команды разбираются и собираются обратно', () => {
    const vec = parseCommand('вектор AB', evaluateScene(build('A = (0; 0)', 'B = (1; 1)'))).op;
    expect(vec.type).toBe('vector');
    expect(describeOp(vec)).toBe('Вектор AB');
    expect(opToCommand(vec)).toBe('вектор AB');
    expect(parseCommand('оси').op.type).toBe('axes');
    const ax = parseCommand('оси 2 без чисел').op;
    expect(ax).toMatchObject({ type: 'axes', step: 2, numbers: false });
    expect(describeOp(ax)).toBe('Координатные оси, деления через 2 без чисел');
    expect(parseCommand(opToCommand(ax)).op).toMatchObject({ type: 'axes', step: 2, numbers: false });
  });

  it('вектор — отрезок с наконечником на конце', () => {
    const model = evaluateScene(build('A = (1; 1)', 'B = (4; 5)', 'вектор AB'));
    const frame = frameOf(model);
    expect(frame.arrows).toHaveLength(1);
    const tip = frame.project({ x: 4, y: 5 });
    const near = frame.arrows[0].pts.some((p) => Math.hypot((p.x ?? p[0]) - tip.x, (p.y ?? p[1]) - tip.y) < 1);
    expect(near).toBe(true);
    expect(planimSvgString(frame)).toMatch(/<polygon/);
  });

  it('оси проходят через начало координат, подписаны; вторые не ставятся', () => {
    const scene = build('A = (1; 1)', 'B = (4; 5)', 'оси 1');
    const model = evaluateScene(scene);
    expect(model.axes).toHaveLength(1);
    expect(tryAppendOps(scene, [parseCommand('оси').op]).error).toBeTruthy();
    const frame = frameOf(model);
    expect(frame.arrows.length).toBeGreaterThanOrEqual(2);
    const texts = frame.texts.map((t) => t.text);
    expect(texts).toEqual(expect.arrayContaining(['x', 'y', '4']));
    const bare = frameOf(evaluateScene(build('A = (1; 1)', 'B = (4; 5)', 'оси 1 без чисел')));
    expect(bare.texts.map((t) => t.text)).not.toContain('4');
  });

  it('размеры для учителя: координаты точки, длина, координаты вектора', () => {
    const model = evaluateScene(build('A = (1; 1)', 'B = (4; 5)', 'C = (0; 3)', 'AC', 'вектор AB'));
    expect(measureInfo(model, { kind: 'point', name: 'A' })).toEqual(['A(1; 1)']);
    const segOp = model.steps.find((s) => s.op.type === 'segment').op;
    expect(measureInfo(model, { kind: 'line', ref: ['A', 'C'], opId: segOp.id })[0]).toMatch(/^AC = 2,24/);
    const vecOp = model.steps.find((s) => s.op.type === 'vector').op;
    expect(measureInfo(model, { kind: 'line', ref: ['A', 'B'], opId: vecOp.id })).toEqual(['AB = 5', 'координаты {3; 4}']);
  });

  it('справка знает новые команды', () => {
    const text = JSON.stringify(COMMAND_HELP);
    expect(text).toContain('вектор AB');
    expect(text).toContain('оси 1');
  });
});
