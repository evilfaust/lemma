import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { App as AntApp } from 'antd';
import StereoEditor from '../components/stereo/StereoEditor';
import StereoSectionView from '../components/stereo/StereoSectionView';
import StereoStepsModal from '../components/stereo/StereoStepsModal';
import { DEFAULT_CAMERA } from '../utils/stereo/camera';
import { evaluateScene } from '../utils/stereo/scene';
import { renderStereo } from '../utils/stereo/render';
import { sectionCuts, splitSection } from '../utils/stereo/splitSection';
import { cross, dot } from '../utils/stereo/vec3';

const scene = {
  body: { kind: 'cube', a: 4 },
  ops: [
    { id: 'point', type: 'pointOnLine', name: 'M', ref: ['A', 'A1'], t: 0.5 },
    { id: 'diagonal', type: 'section', pts: ['A', 'C', 'C1'] },
    { id: 'oblique', type: 'section', pts: ['M', 'B', 'D'] },
  ],
  polyColors: { oblique: 'green' },
};

function volume(body) {
  let sum = 0;
  for (const face of body.faces) {
    const [a, ...rest] = face.verts.map((v) => body.vertices[v]);
    for (let i = 1; i < rest.length; i += 1) sum += dot(a, cross(rest[i - 1], rest[i]));
  }
  return sum / 6;
}

describe('разрез стереочертежа', () => {
  it('даёт два замкнутых тела с общим сечением и сохраняет объём', () => {
    const model = evaluateScene(scene);
    const cuts = sectionCuts(model);
    expect(cuts.map(({ polygon }) => polygon.id)).toEqual(['diagonal', 'oblique']);
    for (const cut of cuts) {
      const [first, second] = splitSection(model, cut);
      expect(first.polys[0].pts).toEqual([...second.polys[0].pts].reverse());
      expect(first.radius).toBe(second.radius);
      expect(volume(first.body) + volume(second.body)).toBeCloseTo(64, 8);
      for (const part of [first, second]) {
        expect(volume(part.body)).toBeGreaterThan(0);
        const edgeUse = new Map();
        for (const face of part.body.faces) {
          face.verts.forEach((v, i) => {
            const key = [v, face.verts[(i + 1) % face.verts.length]].sort().join('-');
            edgeUse.set(key, (edgeUse.get(key) || 0) + 1);
          });
        }
        expect([...edgeUse.values()].every((count) => count === 2)).toBe(true);
      }
    }
    const parts = splitSection(model, cuts[1]);
    for (const part of parts) {
      const frame = renderStereo(part, DEFAULT_CAMERA, { width: 400, height: 300 });
      expect(frame.polys[0]).toMatchObject({ id: 'oblique', kind: 'section' });
      expect(frame.labels.map((label) => label.name)).toEqual(expect.arrayContaining(['M', 'B', 'D']));
    }
  });

  it('не предлагает разрез по грани куба или для тела вращения', () => {
    const face = { type: 'section', pts: ['A', 'B', 'C'] };
    expect(sectionCuts(evaluateScene({ ...scene, ops: [face] }))).toEqual([]);
    const cylinder = evaluateScene({
      body: { kind: 'cylinder', r: 2, h: 4 },
      ops: [{ type: 'perpPlane', from: 'O', ref: ['O', 'O1'], style: 'section' }],
    });
    expect(cylinder.polys[0].kind).toBe('section');
    expect(sectionCuts(cylinder)).toEqual([]);
    expect(sectionCuts(evaluateScene({ ...scene, hiddenBodies: [0] }))).toEqual([]);
  });

  it('разрезает пирамиду параллельно основанию с правильным отношением объёмов', () => {
    const model = evaluateScene({
      body: { kind: 'pyramid', n: 3, a: 4, h: 6 },
      ops: [
        ...['A', 'B', 'C'].map((v, i) => ({
          type: 'pointOnLine', name: ['M', 'N', 'P'][i], ref: [v, 'S'], t: 0.5,
        })),
        { type: 'section', pts: ['M', 'N', 'P'] },
      ],
    });
    const [cut] = sectionCuts(model);
    const [small, large] = splitSection(model, cut).map((part) => volume(part.body)).sort((a, b) => a - b);
    expect(small + large).toBeCloseTo(volume(model.body), 8);
    expect(large / small).toBeCloseTo(7, 8);
  });

  it('масштабирует только ту часть, над которой прокручивают колесо', () => {
    const originalRect = Element.prototype.getBoundingClientRect;
    const rect = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function () {
      return this.classList.contains('stereo-canvas')
        ? { width: 300, height: 300 }
        : originalRect.call(this);
    });
    try {
      render(<StereoSectionView model={evaluateScene(scene)} camera={DEFAULT_CAMERA} />);
      fireEvent.click(screen.getByRole('button', { name: /Раздвинуть части/ }));
      const first = screen.getByRole('img', { name: 'Первая часть тела' }).querySelector('polygon');
      const second = screen.getByRole('img', { name: 'Вторая часть тела' }).querySelector('polygon');
      const firstBefore = first.getAttribute('points');
      const secondBefore = second.getAttribute('points');
      fireEvent.wheel(first.ownerSVGElement, { deltaY: -100 });
      expect(first.getAttribute('points')).not.toBe(firstBefore);
      expect(second.getAttribute('points')).toBe(secondBefore);
    } finally {
      rect.mockRestore();
    }
  });

  it('анимирует раздвижение и соединение, учитывая настройку уменьшения движения', () => {
    const originalRect = Element.prototype.getBoundingClientRect;
    const rect = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function () {
      return this.classList.contains('stereo-section-view__stage')
        ? { width: 640, height: 400 }
        : originalRect.call(this);
    });
    const originalMatchMedia = window.matchMedia;
    let reduced = false;
    const media = vi.spyOn(window, 'matchMedia').mockImplementation((query) => ({
      ...originalMatchMedia(query),
      matches: reduced && query === '(prefers-reduced-motion: reduce)',
    }));
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
    try {
      const { container } = render(<StereoSectionView model={evaluateScene(scene)} camera={DEFAULT_CAMERA} />);
      const motion = () => container.querySelector('.stereo-section-view__motion');
      const toggle = (label) => fireEvent.click(screen.getByRole('button', { name: label }));
      toggle(/Раздвинуть части/);
      expect(motion()).toBeInTheDocument();
      act(() => vi.advanceTimersByTime(240));
      expect(motion().querySelectorAll('g[transform]')).toHaveLength(2);
      act(() => vi.advanceTimersByTime(300));
      expect(motion()).toBeNull();

      toggle(/Соединить части/);
      expect(motion().querySelectorAll('g[transform]')).toHaveLength(2);
      act(() => vi.advanceTimersByTime(540));
      expect(motion()).toBeNull();
      expect(screen.getByRole('img', { name: 'Стереометрический чертёж' })).toBeInTheDocument();

      reduced = true;
      toggle(/Раздвинуть части/);
      expect(motion()).toBeNull();
      expect(screen.getByRole('img', { name: 'Первая часть тела' })).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
      rect.mockRestore();
      media.mockRestore();
    }
  });

  it('переключает сечение и возвращает исходный чертёж в редакторе', () => {
    const onApply = vi.fn();
    render(<AntApp><StereoEditor embedded initialScene={scene} onApply={onApply} /></AntApp>);
    fireEvent.click(screen.getByRole('button', { name: /Раздвинуть части/ }));
    const select = screen.getByRole('combobox', { name: 'Секущая плоскость' });
    expect(select.value).toBe('oblique');
    expect(screen.getByRole('img', { name: 'Первая часть тела' })).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Вторая часть тела' })).toBeTruthy();
    fireEvent.change(select, { target: { value: 'diagonal' } });
    expect(select.value).toBe('diagonal');
    fireEvent.click(screen.getByRole('button', { name: /Соединить части/ }));
    expect(screen.getByRole('img', { name: 'Стереометрический чертёж' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Вставить' }));
    expect(onApply.mock.calls[0].slice(0, 2)).toEqual([scene, DEFAULT_CAMERA]);
  });

  it('в пошаговом просмотре открывается после построения и закрывается при шаге назад', () => {
    render(<StereoStepsModal open scene={scene} firstStep={1} />);
    expect(screen.queryByRole('button', { name: /Раздвинуть части/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Следующий шаг' }));
    fireEvent.click(screen.getByRole('button', { name: /Раздвинуть части/ }));
    expect(screen.getByRole('img', { name: 'Вторая часть тела' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Предыдущий шаг' }));
    expect(screen.queryByRole('button', { name: /Соединить части/ })).toBeNull();
    expect(screen.getByRole('img', { name: 'Стереометрический чертёж' })).toBeTruthy();
  });
});
