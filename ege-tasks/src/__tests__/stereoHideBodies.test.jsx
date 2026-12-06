import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { App as AntApp } from 'antd';
import StereoEditor from '../components/stereo/StereoEditor';
import {
  buildStereoBlock, DEFAULT_CAMERA, evaluateScene, parseStereoBlock, renderStereo, setBodyHidden,
  stereoDrawingSvg, stereoSpecFromSvg,
} from '../utils/stereo';

const VP = { width: 400, height: 400 };
const CUBE_AND_SPHERE = 'куб 4\nи шар 2 описано\nN на окружности O 45\nAN\nсечение ABC1';

function readScene(text) {
  const { scene, errors } = parseStereoBlock(text);
  expect(errors).toEqual([]);
  return scene;
}

describe('видимость тел в стереочертеже', () => {
  it('описанный шар исчезает вместе со своим перекрытием, построения на нём сохраняются', () => {
    const before = readScene(CUBE_AND_SPHERE);
    const after = setBodyHidden(before, 1);
    const full = evaluateScene(before);
    const hidden = evaluateScene(after);
    expect(hidden.points).toEqual(full.points);
    expect(hidden.polys).toEqual(full.polys);
    expect(hidden.steps).toEqual(full.steps);

    const fullFrame = renderStereo(full, DEFAULT_CAMERA, VP);
    const edges = (frame) => frame.strokes.filter((s) => s.objId.startsWith('edge:'));
    expect(edges(fullFrame).every((s) => s.hidden)).toBe(true);
    for (const showHidden of [false, true]) {
      const frame = renderStereo(hidden, DEFAULT_CAMERA, VP, { showHidden });
      expect(edges(frame).some((s) => !s.hidden)).toBe(true);
      expect(frame.strokes.some((s) => /^(curve|sil):/.test(s.objId))).toBe(false);
      expect(frame.strokes.some((s) => s.objId === after.ops[1].id)).toBe(true);
      expect(frame.dots.map((d) => d.name)).toContain('N');
      expect(frame.dots.map((d) => d.name)).not.toContain('O');
      expect(frame.hits.faces).toHaveLength(6);
      expect(frame.polys).toHaveLength(fullFrame.polys.length);
    }
  });

  it('общее основание остаётся видимым у второго конуса после скрытия первого', () => {
    const scene = readScene('конус 2 3\nи конус 2 3 вершиной вниз снизу\nскрыть тело 1');
    const frame = renderStereo(evaluateScene(scene), DEFAULT_CAMERA, VP, { showHidden: true });
    const curves = frame.strokes.filter((s) => s.objId.startsWith('curve:'));
    expect(curves.length).toBeGreaterThan(0);
    expect(curves.every((s) => s.objId.startsWith('curve:1:') && s.circleRef[0] === 'O2')).toBe(true);
    expect(frame.dots.map((d) => d.name)).not.toContain('S');
  });

  it('скрывает рёбра, точки и цели клика одиночного тела, сохраняя отрезок', () => {
    const scene = readScene('куб 4\nAC1\nскрыть тело 1');
    const frame = renderStereo(evaluateScene(scene), DEFAULT_CAMERA, VP, { showHidden: true });
    expect(frame.dots).toEqual([]);
    expect(frame.hits.faces).toEqual([]);
    expect(frame.hits.lines.map((l) => l.id)).toEqual([scene.ops[0].id]);
    expect(frame.strokes).toMatchObject([{ objId: scene.ops[0].id, hidden: false }]);
  });

  it('сохраняет скрытое тело в тексте и исходнике SVG, а команда показа его возвращает', () => {
    const scene = readScene(`${CUBE_AND_SPHERE}\nскрыть тело 2`);
    const { text } = buildStereoBlock(scene);
    expect(text).toContain('\nскрыть тело 2\n');
    expect(readScene(text).hiddenBodies).toEqual([1]);
    expect(readScene(stereoSpecFromSvg(stereoDrawingSvg(scene, DEFAULT_CAMERA))).hiddenBodies).toEqual([1]);
    expect(readScene(`${text}\nпоказать тело 2`).hiddenBodies).toBeUndefined();
    expect(readScene(`${text}\nпоказать все`).hiddenBodies).toBeUndefined();
    expect(parseStereoBlock(`${text}\nскрыть тело 3`).errors[0].message).toMatch(/Нет тела 3/);
    expect(parseStereoBlock('пространство\nскрыть тело 1').errors[0].message).toMatch(/Нет тела 1/);
  });

  it('переключает одно тело в редакторе и передаёт его видимость при вставке', () => {
    const initialScene = readScene(CUBE_AND_SPHERE);
    const onApply = vi.fn();
    render(<AntApp><StereoEditor embedded initialScene={initialScene} onApply={onApply} /></AntApp>);
    const cube = screen.getByRole('checkbox', { name: '1. Куб' });
    const sphere = screen.getByRole('checkbox', { name: '2. Шар' });
    fireEvent.click(sphere);
    expect(cube.checked).toBe(true);
    expect(sphere.checked).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Вставить' }));
    expect(onApply.mock.calls[0][0]).toEqual({ ...initialScene, hiddenBodies: [1] });
    fireEvent.keyDown(window, { key: 'z', code: 'KeyZ', ctrlKey: true });
    expect(sphere.checked).toBe(true);
  });
});
