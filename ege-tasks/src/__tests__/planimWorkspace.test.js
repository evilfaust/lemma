import { describe, expect, it } from 'vitest';
import { parsePlanimBlock, buildPlanimBlock, evaluateScene, renderPlanim, fitView } from '../utils/planim';
import { previewConstruction, updateObject, selectionAt, targetForStep } from '../utils/planim/workspace';

const triangle = () => parsePlanimBlock('A = (0; 0)\nB = (2; 4)\nC = (6; 0)\nмногоугольник ABC').scene;

describe('свойства и предварительное построение планиметрии', () => {
  it('высота под курсором пересчитывается, исходная сцена и печатный блок не меняются', () => {
    const scene = triangle();
    const original = JSON.stringify(scene);
    const block = buildPlanimBlock(scene).text;
    const model = evaluateScene(scene);
    const side = model.lines.find((l) => l.ref.includes('A') && l.ref.includes('C'));
    const hit = { line: { id: side.id, ref: side.ref, pos: { x: 3, y: 0 } } };
    const preview = previewConstruction(scene, 'altitude', [{ kind: 'point', name: 'B' }], hit);
    expect(preview.error).toBeUndefined();
    expect(preview.fromStep).toBe(scene.ops.length);
    const foot = preview.model.steps.find((s) => s.op.type === 'foot');
    expect(preview.model.points[foot.op.name].pos).toEqual({ x: 2, y: 0 });
    expect(preview.model.angles).toHaveLength(1);
    expect(JSON.stringify(scene)).toBe(original);
    expect(buildPlanimBlock(scene).text).toBe(block);
    expect(previewConstruction(scene, 'altitude', [{ kind: 'point', name: 'A' }], hit).error).toMatch(/лежит на прямой/);
  });

  it('следующая сторона незамкнутого многоугольника видна до клика', () => {
    const scene = triangle();
    const preview = previewConstruction(scene, 'polygon', [{ kind: 'point', name: 'A' }], { pos: { x: 3, y: 2 } });
    expect(preview.model.lines.some((l) => l.step >= scene.ops.length)).toBe(true);
    expect(scene.ops).toHaveLength(4);
  });

  it('изменение координат пересчитывает середину, правка отношения сохраняется в тексте', () => {
    const scene = parsePlanimBlock('A = (0; 0)\nB = (6; 0)\nM на AB 1:1').scene;
    const moved = updateObject(scene, scene.ops[1].id, { x: 12, y: 0 });
    expect(evaluateScene(moved.scene).points.M.pos.x).toBe(6);
    const changed = updateObject(moved.scene, scene.ops[2].id, { t: 1 / 3, ratio: [1, 2] });
    const reloaded = parsePlanimBlock(buildPlanimBlock(changed.scene).text);
    expect(reloaded.errors).toEqual([]);
    expect(evaluateScene(reloaded.scene).points.M.pos.x).toBe(4);
  });

  it('не применяет радиус, который разрушает зависимое пересечение', () => {
    const scene = parsePlanimBlock('O = (0; 0)\nA = (-3; 1,5)\nB = (3; 1,5)\nокружность O 2\nX = AB ∩ окр(O) 1').scene;
    const circle = scene.ops.find((o) => o.type === 'circle');
    const result = updateObject(scene, circle.id, { circle: { ...circle.circle, r: 1 } });
    expect(result.error).toMatch(/не пересекает окружность/);
    expect(circle.circle.r).toBe(2);
    expect(result.scene).toBeUndefined();
    const valid = updateObject(scene, circle.id, { circle: { ...circle.circle, r: 3 } });
    const reloaded = parsePlanimBlock(buildPlanimBlock(valid.scene).text);
    expect(reloaded.errors).toEqual([]);
    const point = evaluateScene(reloaded.scene).points.X.pos;
    expect(Math.hypot(point.x, point.y)).toBeCloseTo(3, 8);
    expect(point.y).toBeCloseTo(1.5, 8);
  });

  it('в перекрестье предлагает обе линии, точка пересечения имеет приоритет', () => {
    const scene = parsePlanimBlock('A = (-2; 0)\nB = (2; 0)\nC = (0; -2)\nD = (0; 2)\nAB\nCD').scene;
    const model = evaluateScene(scene);
    const size = { width: 600, height: 500 };
    const frame = renderPlanim(model, fitView(model, size), size);
    const at = frame.project({ x: 0, y: 0 });
    const targets = selectionAt(frame, model, at.x, at.y);
    expect(targets).toHaveLength(2);
    expect(targets.map((t) => t.ref)).toEqual(expect.arrayContaining([['A', 'B'], ['C', 'D']]));
    expect(targetForStep(model.steps[0])).toMatchObject({ kind: 'point', name: 'A' });
    const point = frame.project({ x: -2, y: 0 });
    expect(selectionAt(frame, model, point.x, point.y)).toEqual([expect.objectContaining({ kind: 'point', name: 'A' })]);
  });

  it('контур треугольника выбирается кликом внутри фигуры', () => {
    const scene = triangle();
    const model = evaluateScene(scene);
    const size = { width: 600, height: 500 };
    const frame = renderPlanim(model, fitView(model, size), size);
    const at = frame.project({ x: 2, y: 1 });
    expect(selectionAt(frame, model, at.x, at.y)).toEqual([expect.objectContaining({ kind: 'polygon', opId: scene.ops[3].id })]);
  });
});
