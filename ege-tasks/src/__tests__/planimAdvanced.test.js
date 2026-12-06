import { describe, it, expect } from 'vitest';
import { parsePlanimBlock, buildPlanimBlock, evaluateScene, setOpPosition, planimFrame, planimSvgString, planimPrintFrame, editStepCommand } from '../utils/planim';
import { planimInlineFromSpec, planimSpecFromInline } from '../utils/planim/inline';
import { moveConstrainedPoint, setFigureSpec } from '../utils/planim/constraints';
import { transformSelection, selectionClosure } from '../utils/planim/transform';
import { updateObject } from '../utils/planim/workspace';

const sceneOf = (spec) => {
  const parsed = parsePlanimBlock(spec);
  expect(parsed.errors).toEqual([]);
  return parsed.scene;
};
const pos = (scene, name) => evaluateScene(scene).points[name].pos;
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
function rectangleIsValid(scene) {
  const p = ['A', 'B', 'C', 'D'].map((n) => pos(scene, n));
  for (let i = 0; i < 4; i++) {
    const a = p[i]; const b = p[(i + 1) % 4]; const c = p[(i + 2) % 4];
    expect((b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y)).toBeCloseTo(0, 7);
  }
}

describe('дуги и области круга', () => {
  it.each(['дуга', 'сектор', 'сегмент'])('%s: текст, инлайн и печать сохраняют геометрию и оформление', (word) => {
    const scene = sceneOf(`O = (1; 2)\nокружность O 3\n${word} окр(O) 30 150 по часовой`);
    scene.ops.at(-1).color = 'blue'; scene.ops.at(-1).dash = true;
    const text = buildPlanimBlock(scene).text;
    for (const spec of [text, planimSpecFromInline(planimInlineFromSpec(text))]) {
      const restored = sceneOf(spec); const curve = evaluateScene(restored).curves[0];
      expect(curve.r).toBe(3); expect(curve.sweep).toBe(-240);
      expect(curve.color).toBe('blue'); expect(curve.dash).toBe(true);
      const frame = planimFrame(restored);
      expect(frame.curves[0].d).toContain('A');
      const svg = planimSvgString(frame, { crop: true, mono: true });
      expect(svg).not.toMatch(/NaN|Infinity|undefined/);
      expect(svg).toContain('stroke="#000000"');
      expect(svg.indexOf('<path d=')).toBeGreaterThan(svg.indexOf('<circle cx=')); // окружность не перекрывает цветную дугу
      expect(planimPrintFrame(restored, { widthMm: 70, heightMm: 55, letterMm: 3.2 }).svg).toContain('<path');
    }
  });
  it('дуга следует радиусу исходной окружности и скрывается при печати', () => {
    const scene = sceneOf('O = (0; 0)\nокружность O 2\nсектор окр(O) 0 90');
    const circle = scene.ops[1];
    const changed = updateObject(scene, circle.id, { circle: { ...circle.circle, r: 4 } }).scene;
    expect(evaluateScene(changed).curves[0].r).toBe(4);
    changed.ops.at(-1).hidden = true;
    expect(planimFrame(changed).curves).toHaveLength(0);
    expect(planimFrame(scene).curves).toHaveLength(1);
  });
  it('нулевая дуга отклоняется, полный круг задаётся разницей в 360°', () => {
    expect(parsePlanimBlock('O = (0; 0)\nдуга окр(O;2) 30 30').errors).toHaveLength(1);
    const full = sceneOf('O = (0; 0)\nсектор окр(O;2) 0 360');
    expect(evaluateScene(full).curves[0].sweep).toBe(360);
    expect(planimFrame(full).curves[0].d).not.toContain('L'); // без лишнего радиуса внутри круга
  });
});

describe('связанные фигуры', () => {
  it('перетаскивание угла прямоугольника сохраняет четыре прямых угла и середину', () => {
    const scene = sceneOf('прямоугольник ABCD 7 4\nM на BC 1:1');
    const moved = setOpPosition(scene, scene.ops.find((o) => o.name === 'B').id, { x: -1, y: 6 });
    rectangleIsValid(moved);
    expect(pos(moved, 'D')).toEqual(pos(scene, 'D'));
    const b = pos(moved, 'B'); const c = pos(moved, 'C');
    expect(pos(moved, 'M')).toEqual({ x: (b.x + c.x) / 2, y: (b.y + c.y) / 2 });
    expect(moved.ops.find((o) => o.figure).figure).toMatchObject({ a: 8, b: 6 });
    const restored = sceneOf(planimSpecFromInline(planimInlineFromSpec(buildPlanimBlock(moved).text)));
    rectangleIsValid(restored); expect(restored.ops.find((o) => o.figure).figure.kind).toBe('rectangle');
  });
  it('квадрат остаётся квадратом при повороте и изменении масштаба за вершину', () => {
    const scene = sceneOf('квадрат ABCD 5');
    const moved = moveConstrainedPoint(scene, 'C', { x: 8, y: 2 });
    rectangleIsValid(moved);
    const p = ['A', 'B', 'C', 'D'].map((n) => pos(moved, n));
    for (let i = 0; i < 4; i++) expect(distance(p[i], p[(i + 1) % 4])).toBeCloseTo(distance(p[0], p[1]), 7);
    expect(moveConstrainedPoint(scene, 'C', pos(scene, 'A'))).toBe(scene);
  });
  it('размеры редактируются в повернутой системе и невозможный треугольник не принимается', () => {
    const scene = sceneOf('прямоугольник ABCD 7 4');
    const polygon = scene.ops.find((o) => o.figure);
    const turned = transformSelection(scene, [polygon.id], { kind: 'rotate', angle: 37 }).scene;
    const resized = setFigureSpec(turned, polygon.id, { kind: 'rectangle', a: 9, b: 3 }).scene;
    rectangleIsValid(resized);
    expect(distance(pos(resized, 'A'), pos(resized, 'D'))).toBeCloseTo(9, 7);
    expect(distance(pos(resized, 'A'), pos(resized, 'B'))).toBeCloseTo(3, 7);
    const triangle = sceneOf('треугольник ABC 5 6 7');
    expect(setFigureSpec(triangle, triangle.ops.find((o) => o.figure).id, { kind: 'triangleSss', a: 1, b: 1, c: 5 }).error).toBeTruthy();
  });
  it('явная правка координат, нарушающая тип, снимает связь размеров в тексте и журнале', () => {
    const scene = sceneOf('прямоугольник ABCD 7 4');
    const editedText = buildPlanimBlock(scene).text.replace('B = (0; 4)', 'B = (1; 4)');
    expect(sceneOf(editedText).ops.find((o) => o.type === 'polygon').figure).toBeUndefined();
    const edited = editStepCommand(scene, scene.ops.find((o) => o.name === 'B').id, 'B = (1; 4)');
    expect(edited.error).toBeUndefined();
    expect(edited.scene.ops.find((o) => o.type === 'polygon').figure).toBeUndefined();
    expect(scene.ops.find((o) => o.type === 'polygon').figure.kind).toBe('rectangle');
  });
});

describe('преобразование конструкций', () => {
  it('копия треугольника с высотой независима и сохраняет структуру зависимостей', () => {
    const scene = sceneOf('треугольник ABC 5 6 7\nH = высота B AC');
    const original = JSON.stringify(scene); const polygon = scene.ops.find((o) => o.type === 'polygon');
    expect(selectionClosure(scene, [polygon.id]).length).toBe(scene.ops.length);
    const result = transformSelection(scene, [polygon.id], { copy: true, dx: 10, dy: 2 });
    expect(result.error).toBeUndefined(); expect(JSON.stringify(scene)).toBe(original);
    const copies = result.scene.ops.slice(scene.ops.length);
    const foot = copies.find((o) => o.type === 'foot');
    expect(foot.from).not.toBe('B'); expect(foot.ref).not.toContain('A');
    const all = evaluateScene(result.scene); expect(all.steps.every((s) => s.ok)).toBe(true);
    expect(all.points[foot.name].pos.x).toBeCloseTo(pos(scene, 'H').x + 10, 7);
    const copyA = copies.find((o) => o.type === 'point');
    const moved = setOpPosition(result.scene, copyA.id, { x: copyA.x + 1, y: copyA.y + 1 });
    expect(pos(moved, 'A')).toEqual(pos(scene, 'A'));
  });
  it('отражение сохраняет ветви пересечений, касательных и направление дуги', () => {
    const scene = sceneOf('O = (0; 0)\nP = (3; 0)\nT = (5; 3)\nокружность O 2\nокружность P 2\nX = окр(O) ∩ окр(P) 1\nQ на окр(O) 30\nK = касание T окр(O) 1\nдуга окр(O) 30 150');
    const result = transformSelection(scene, scene.ops.map((o) => o.id), { kind: 'reflect', axis: ['O', 'P'] });
    expect(result.error).toBeUndefined();
    for (const n of ['X', 'Q', 'K', 'T']) {
      expect(pos(result.scene, n).x).toBeCloseTo(pos(scene, n).x, 7);
      expect(pos(result.scene, n).y).toBeCloseTo(-pos(scene, n).y, 7);
    }
    expect(evaluateScene(result.scene).curves[0].sweep).toBe(-120);
  });
  it('скрывается только буква точки, сама точка и зависимости остаются', () => {
    const scene = sceneOf('A = (0; 0)\nB = (3; 0)\nAB');
    scene.ops[0].labelHidden = true;
    const restored = sceneOf(buildPlanimBlock(scene).text); const frame = planimFrame(restored);
    expect(frame.labels.some((l) => l.name === 'A')).toBe(false);
    expect(frame.dots.some((p) => p.name === 'A')).toBe(true);
    expect(evaluateScene(restored).lines).toHaveLength(1);
  });
});
