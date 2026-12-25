import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { App as AntApp } from 'antd';
import {
  parseCommand, evaluateScene, tryAppendOp, buildStereoBlock, DEFAULT_CAMERA, opToCommand,
  evaluateMeasure, toolClick, TOOLS, stereoSvgString, renderStereo, removeOpCascade,
} from '../utils/stereo';
import { parseStereoBlock } from '../utils/stereo/dsl';
import StereoEditor from '../components/stereo/StereoEditor';

// Параллельные плоскости, линия плоскостей, двугранный угол, общий
// перпендикуляр, векторы, оси, площадь сечения (3.9.611).

const build = (body, cmds) => {
  let { scene } = parseStereoBlock(body);
  for (const cmd of cmds) {
    const r = parseCommand(cmd, evaluateScene(scene));
    expect({ cmd, error: r.error }).toEqual({ cmd, error: undefined });
    const a = tryAppendOp(scene, r.op);
    expect({ cmd, error: a.error || undefined }).toEqual({ cmd, error: undefined });
    scene = a.scene;
  }
  return scene;
};
const errorOf = (body, cmd) => {
  const { scene } = parseStereoBlock(body);
  const r = parseCommand(cmd, evaluateScene(scene));
  return r.error || tryAppendOp(scene, r.op).error;
};
const last = (scene) => evaluateScene(scene).steps.at(-1);
/** Величина линейного угла (рад): три имени, которые вернул шаг. */
const angle = (body, cmds) => {
  const scene = build(body, cmds);
  const [a, h, b] = last(scene).created.angle.map((n) => P(scene, n));
  const [u, v] = [sub(a, h), sub(b, h)];
  return Math.acos(dot(u, v) / len(u) / len(v));
};
const deg = (r) => (r * 180) / Math.PI;
const P = (scene, n) => evaluateScene(scene).points[n].pos;
const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const len = (a) => Math.sqrt(dot(a, a));

const area = (scene, cmd) => {
  const m = evaluateScene(scene);
  const r = parseCommand(cmd, m);
  expect(r.error).toBeUndefined();
  return evaluateMeasure(m, r.measure);
};

describe('параллельные плоскости', () => {
  it('через точку ∥ плоскости: след делит ребро в том же отношении', () => {
    const s = build('куб 4', ['K на AA1 1:3', 'сечение K || (ABC)', 'X = CC1 ∩ (K||ABC)']);
    expect(P(s, 'X').z).toBeCloseTo(P(s, 'K').z, 9);
    expect(area(s, 'измерить площадь (K||ABC)').rows[0].value).toBeCloseTo(16, 9);
  });

  it('через прямую ∥ прямой: сечение пирамиды через AC ∥ SB проходит через середину SD', () => {
    const s = build('пирамида 4 4 4 S', ['сечение AC || SB', 'X = SD ∩ (AC||SB)']);
    const [X, S, D] = ['X', 'S', 'D'].map((n) => P(s, n));
    expect(len(sub(X, S))).toBeCloseTo(len(sub(X, D)), 9);
  });

  it('невозможное объясняется', () => {
    expect(errorOf('куб 4', 'сечение A || BC')).toMatch(/много плоскостей/);
    expect(errorOf('куб 4', 'сечение A || (ABC)')).toMatch(/лежит в плоскости/);
    expect(errorOf('куб 4', 'прямая A1 || (ABC)')).toMatch(/много прямых/);
    expect(errorOf('куб 4', 'сечение AB || A1B1')).toMatch(/параллельны/);
  });
});

describe('линия пересечения плоскостей', () => {
  it('точка линии лежит в обеих плоскостях; параллельные не пересекаются', () => {
    const s = build('куб 4', ['прямая (BC1D) ∩ (AB1C)', 'T на (BC1D∩AB1C) 1']);
    const m = evaluateScene(s);
    for (const pl of ['(BC1D)', '(AB1C)']) {
      const r = evaluateMeasure(m, parseCommand(`измерить T ${pl}`, m).measure);
      expect(r.rows[0]?.value ?? 0).toBeCloseTo(0, 9);
    }
    expect(errorOf('куб 4', '(ABC) ∩ (A1B1C1)')).toMatch(/параллельны/);
    expect(errorOf('куб 4', 'T = (ABC) ∩ (AB1C)')).toMatch(/по прямой/);
  });
});

describe('двугранный угол и угол с плоскостью', () => {
  it('величины сходятся с формулами', () => {
    expect(deg(angle('куб 4', ['двугранный угол AB']))).toBeCloseTo(90, 6);
    // правильная пирамида: сторона 4, высота 4 → tg = 4 / 2
    expect(angle('пирамида 4 4 4 S', ['двугранный угол AB'])).toBeCloseTo(Math.atan(2), 9);
    // правильный тетраэдр → arccos 1/3
    expect(Math.cos(angle('тетраэдр 4 D', ['двугранный угол DABC']))).toBeCloseTo(1 / 3, 9);
    // (A1BD) и (ABC) в кубе → tg = √2
    expect(Math.tan(angle('куб 4', ['угол (A1BD) (ABC) α']))).toBeCloseTo(Math.SQRT2, 9);
    // при боковом ребре — тупой, а угол между плоскостями — острый
    expect(deg(angle('пирамида 4 4 4 S', ['двугранный угол SA']))).toBeGreaterThan(90);
    expect(deg(angle('пирамида 4 4 4 S', ['угол (SAB) (SAD)']))).toBeLessThan(90);
  });

  it('в пирамиде линейный угол при ребре основания — из середины ребра', () => {
    const s = build('пирамида 4 4 4 S', ['двугранный угол AB']);
    const [, h] = last(s).created.angle;
    expect(len(sub(P(s, h), P(s, 'A')))).toBeCloseTo(2, 9);
  });

  it('подпись у угла прямой с плоскостью', () => {
    const s = build('куб 4', ['угол A1C (ABC) φ 2 дуги']);
    expect(s.ops[0]).toMatchObject({ type: 'angle', label: 'φ', arcs: 2 });
    expect(stereoSvgString(renderStereo(evaluateScene(s), DEFAULT_CAMERA, { width: 400, height: 300 }))).toContain('φ');
  });
});

describe('общий перпендикуляр', () => {
  it('перпендикулярен обеим прямым, длина — расстояние', () => {
    const s = build('куб 4', ['EF = общий перпендикуляр AB1 BC1']);
    const d = sub(P(s, 'E'), P(s, 'F'));
    expect(len(d)).toBeCloseTo(4 / Math.sqrt(3), 9);
    expect(dot(d, sub(P(s, 'A'), P(s, 'B1')))).toBeCloseTo(0, 9);
    expect(dot(d, sub(P(s, 'B'), P(s, 'C1')))).toBeCloseTo(0, 9);
  });

  it('у пересекающихся и параллельных — объяснение', () => {
    expect(errorOf('куб 4', 'общий перпендикуляр AB AD')).toMatch(/пересекаются/);
    expect(errorOf('куб 4', 'общий перпендикуляр AB A1B1')).toMatch(/параллельны/);
  });
});

describe('оси и векторы', () => {
  it('оси из вершины идут по рёбрам, вектор знает координаты', () => {
    const s = build('параллелепипед 4 3 2', ['оси A', 'вектор AC1']);
    expect(s.ops[0].pts).toEqual(['B', 'D', 'A1']);
    expect(last(s).created.value.replace(/[^\d;,-]/g, '')).toBe('4;3;2');
    const svg = stereoSvgString(renderStereo(evaluateScene(s), DEFAULT_CAMERA, { width: 400, height: 300 }));
    for (const l of ['x', 'y', 'z']) expect(svg).toMatch(new RegExp(`>${l}<`));
  });
});

describe('площадь', () => {
  it('сечение, треугольник по точкам, тело вращения', () => {
    const s = build('куб 4', ['M = середина AA1', 'сечение MBD']);
    expect(area(s, 'измерить площадь MBD').rows[0].value).toBeCloseTo(4 * Math.sqrt(6), 9);
    expect(area(s, 'измерить площадь ABC').rows[0].value).toBeCloseTo(8, 9);
    expect(area(s, 'измерить площадь сечения ABC1').rows[0].value).toBeCloseTo(16 * Math.SQRT2, 9);
    const cyl = build('цилиндр 2 5 с буквами', ['K на OO1 1:1', 'сечение K || (O)']);
    expect(area(cyl, 'измерить площадь (K||(O))').error).toMatch(/многогранник/);
  });

  it('двойной клик «Измерить» по грани', () => {
    const m = evaluateScene(parseStereoBlock('куб 4').scene);
    const face = m.body.faces[0];
    const hit = { face: { id: 0, verts: face.verts ?? face.v ?? face } };
    const a = toolClick('measure', [], hit, m);
    const b = toolClick('measure', a.pending, hit, m);
    expect(evaluateMeasure(m, b.measure).rows[0].value).toBeCloseTo(16, 9);
  });
});

describe('текст ↔ чертёж', () => {
  it('все новые шаги переживают круговой перевод вместе с цветом', () => {
    let s = build('куб 4', [
      'K на AA1 1:3', 'сечение K || (ABC)', 'плоскость BD || AC1', 'прямая (BC1D) ∩ (AB1C)',
      'двугранный угол A1BDA φ', 'угол (A1BD) (ABC) α 2 дуги', 'угол A1C (ABC) β',
      'EF = общий перпендикуляр AB1 BC1', 'оси A', 'вектор AC1',
    ]);
    const colored = parseCommand('цвет сечения (K||ABC) зелёный', evaluateScene(s));
    expect(colored.error).toBeUndefined();
    s = { ...s, polyColors: { [s.ops[1].id]: 'green' } };
    const { text } = buildStereoBlock(s, DEFAULT_CAMERA, { color: true });
    const back = parseStereoBlock(text);
    expect(back.errors).toEqual([]);
    const cmds = (sc) => sc.ops.map((o) => opToCommand(o, evaluateScene(sc).opsById));
    expect(cmds(back.scene)).toEqual(cmds(s));
    expect(back.scene.polyColors).toEqual({ [back.scene.ops[1].id]: 'green' });
  });

  it('удаление опоры убирает зависимые шаги', () => {
    const s = build('куб 4', ['K на AA1 1:3', 'сечение K || (ABC)', 'X = CC1 ∩ (K||ABC)', 'прямая (K||ABC) ∩ (BC1D)']);
    const r = removeOpCascade(s, s.ops[0].id);
    expect((r.scene || r).ops).toHaveLength(0);
  });
});

describe('инструменты', () => {
  it('клавиши не повторяются', () => {
    const hots = TOOLS.map((t) => t.hot);
    expect(new Set(hots).size).toBe(hots.length);
  });

  it('клики дают те же шаги', () => {
    const m = evaluateScene(parseStereoBlock('куб 4').scene);
    const line = (a, b) => ({ line: { id: a + b, ref: [a, b], t: 0.5, distance: 0 } });
    const pt = (n) => ({ point: n });
    const run = (tool, ...hits) => hits.reduce((r, h) => toolClick(tool, r.pending, h, m), { pending: [] }).op;
    const face = (v) => ({ face: { id: m.body.faces.findIndex((f) => [...v].every((x) => f.verts.includes(x))), verts: [...v] } });
    expect(run('parPlane', pt('A1'), face('ABCD'))).toMatchObject({ type: 'parPlane', from: 'A1' });
    expect(run('parPlane', line('B', 'D'), line('A', 'C1'))).toMatchObject({ type: 'parPlane', line: ['B', 'D'], ref: ['A', 'C1'] });
    expect(run('dihedral', line('A', 'B'))).toMatchObject({ type: 'dihedral', edge: ['A', 'B'] });
    expect(run('commonPerp', line('A', 'B1'), line('B', 'C1'))).toMatchObject({ type: 'commonPerp' });
    expect(run('vector', pt('A'), pt('C1'))).toMatchObject({ type: 'vector', ref: ['A', 'C1'] });
    expect(run('axes', pt('A'))).toMatchObject({ type: 'axes', center: 'A', pts: ['B', 'D', 'A1'] });
  });
});

describe('редактор: повторить', () => {
  beforeEach(() => localStorage.clear());
  const type = (cmd) => {
    const input = screen.getByLabelText('Строка команд');
    fireEvent.change(input, { target: { value: cmd } });
    fireEvent.keyDown(input, { key: 'Enter', code: 'Enter', keyCode: 13 });
    fireEvent.keyUp(input, { key: 'Enter', code: 'Enter', keyCode: 13 });
  };
  const steps = () => document.querySelectorAll('.stereo-step').length;

  it('отменить → повторить; новый шаг стирает отменённое', () => {
    render(<AntApp><StereoEditor /></AntApp>);
    const redo = () => screen.getByLabelText('Повторить');
    type('M на AA1 1:2');
    type('MC');
    expect(steps()).toBe(2);
    expect(redo().disabled).toBe(true);
    fireEvent.click(screen.getByLabelText('Отменить'));
    fireEvent.click(screen.getByLabelText('Отменить'));
    expect(steps()).toBe(0);
    fireEvent.click(redo());
    expect(steps()).toBe(1);
    fireEvent.keyDown(window, { code: 'KeyZ', key: 'z', ctrlKey: true, shiftKey: true });
    expect(steps()).toBe(2);
    fireEvent.click(screen.getByLabelText('Отменить'));
    type('середина AB');
    expect(redo().disabled).toBe(true);
  });
});
