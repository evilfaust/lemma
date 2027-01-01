// Полоса инструментов стереоредактора, строка настроек и меню по правому клику.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { App as AntApp } from 'antd';
import StereoEditor from '../components/stereo/StereoEditor';
import StereoToolRail from '../components/stereo/StereoToolRail';
import {
  TOOLS, TOOL_GROUPS, contextActions, evaluateScene, renderStereo, DEFAULT_CAMERA,
} from '../utils/stereo';

const W = 600;
const H = 480;
const cube = { kind: 'cube', a: 4 };
const ops = [
  { id: 'm', type: 'pointOnLine', name: 'M', ref: ['A', 'A1'], t: 0.5 },
  { id: 'n', type: 'pointOnLine', name: 'N', ref: ['C', 'C1'], t: 0.5 },
  { id: 's', type: 'section', pts: ['M', 'N', 'B'] },
];

beforeEach(() => {
  localStorage.clear();
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
    x: 0, y: 0, left: 0, top: 0, right: W, bottom: H, width: W, height: H,
  });
  vi.spyOn(SVGElement.prototype, 'getBoundingClientRect').mockReturnValue({
    x: 0, y: 0, left: 0, top: 0, right: W, bottom: H, width: W, height: H,
  });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const rail = () => screen.getByRole('navigation', { name: 'Инструменты построения' });
const railBtn = (name) => within(rail()).getByRole('button', { name });

describe('группы инструментов', () => {
  it('каждый инструмент на своём месте, ни один не потерян', () => {
    const places = ['main', ...TOOL_GROUPS, 'end'];
    expect(TOOLS.every((t) => places.includes(t.group))).toBe(true);
    expect(TOOLS).toHaveLength(36);
    expect(new Set(TOOLS.map((t) => t.key)).size).toBe(36);
    expect(TOOLS.filter((t) => t.group === 'main').map((t) => t.key))
      .toEqual(['rotate', 'point', 'segment', 'line', 'intersect', 'section']);
  });

  it('до любого инструмента, кроме «Внимания», можно дойти мышью', () => {
    const onSelect = vi.fn();
    render(<StereoToolRail tool="rotate" onSelect={onSelect} />);
    for (const t of TOOLS.filter((x) => x.key !== 'attention')) {
      if (TOOL_GROUPS.includes(t.group)) {
        fireEvent.click(railBtn(t.group));
        fireEvent.click(within(screen.getByRole('toolbar')).getByText(t.name || t.label));
        expect(screen.queryByRole('toolbar')).toBeNull();
      } else fireEvent.click(railBtn(new RegExp(t.label)));
      expect(onSelect).toHaveBeenLastCalledWith(t.key);
    }
  });

  it('группа помнит инструмент — и выбранный клавишей, и после перезагрузки', () => {
    const { rerender, unmount } = render(<StereoToolRail tool="perpPlane" onSelect={() => {}} />);
    rerender(<StereoToolRail tool="rotate" onSelect={() => {}} />);
    expect(railBtn('Плоскости').title).toContain('Перпендикулярная плоскость');
    unmount();
    const onSelect = vi.fn();
    render(<StereoToolRail tool="rotate" onSelect={onSelect} />);
    fireEvent.click(railBtn('Плоскости'));
    expect(onSelect).toHaveBeenCalledWith('perpPlane');
  });

  it('«Внимание» — только в эфире; во время показа по шагам строить нельзя', () => {
    const { rerender } = render(<StereoToolRail tool="rotate" onSelect={() => {}} />);
    expect(screen.queryByText('Внимание')).toBeNull();
    rerender(<StereoToolRail tool="rotate" onSelect={() => {}} live replay />);
    expect(railBtn(/Внимание/).disabled).toBe(false);
    expect(railBtn(/Точка/).disabled).toBe(true);
    expect(railBtn('Построения').disabled).toBe(true);
    fireEvent.click(railBtn('Величины'));
    const list = within(screen.getByRole('toolbar'));
    expect(list.getByText(/Измерить/).closest('button').disabled).toBe(false);
    expect(list.getByText('Угол').closest('button').disabled).toBe(true);
  });
});

describe('редактор', () => {
  const mount = (scene = { body: cube, ops }) => {
    localStorage.setItem('stereo.editor.v1', JSON.stringify({ scene, camera: DEFAULT_CAMERA }));
    render(<AntApp><StereoEditor /></AntApp>);
    return document.querySelector('.stereo-canvas svg');
  };
  const frameOf = (scene = { body: cube, ops }) => {
    const model = evaluateScene(scene);
    return { model, frame: renderStereo(model, DEFAULT_CAMERA, { width: W, height: H }) };
  };
  const at = (pos) => frameOf().frame.project(pos);
  const rightClick = (svg, p) => fireEvent.contextMenu(svg, { clientX: p.x, clientY: p.y, button: 2 });
  const posOf = (name) => frameOf().model.points[name].pos;
  const saved = () => within(screen.getByRole('menu'));

  it('настройки инструмента — в строке с подсказкой над чертежом', () => {
    mount();
    fireEvent.click(railBtn(/Сечение/));
    const bar = screen.getByLabelText('Подсказка и настройки инструмента');
    expect(within(bar).getByText('Выберите три точки секущей плоскости')).toBeTruthy();
    expect(within(bar).getByText('По шагам')).toBeTruthy();
    expect(within(bar).getByLabelText('Отменить')).toBeTruthy();
  });

  it('Esc сначала закрывает список группы, потом сбрасывает инструмент', () => {
    mount();
    fireEvent.click(railBtn('Координаты'));
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('toolbar', { name: 'Инструменты: Координаты' })).toBeNull();
    expect(railBtn('Координаты').className).toContain('is-active');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(railBtn(/Вращать/).getAttribute('aria-pressed')).toBe('true');
  });

  it('правый клик по точке: скрыть и вернуть, цвет, переименовать', () => {
    const svg = mount();
    const M = at(posOf('M'));
    rightClick(svg, M);
    expect(saved().getByText('Точка M')).toBeTruthy();
    fireEvent.click(saved().getByText('Скрыть'));
    expect(screen.queryByRole('menu')).toBeNull();
    rightClick(svg, M);
    fireEvent.click(saved().getByText('Показать'));
    rightClick(svg, M);
    fireEvent.click(saved().getByRole('menuitemradio', { name: 'красный' }));
    rightClick(svg, M);
    expect(saved().getByRole('menuitemradio', { name: 'красный — снять' }).getAttribute('aria-checked')).toBe('true');
    fireEvent.click(saved().getByText('Переименовать'));
    expect(screen.getByLabelText('Новое имя точки')).toBeTruthy();
    // Инструмент при этом не сменился.
    expect(railBtn(/Вращать/).getAttribute('aria-pressed')).toBe('true');
  });

  it('вершину и ребро тела удалить нельзя — такого пункта нет; сечение удаляется', () => {
    const svg = mount();
    rightClick(svg, at(posOf('B')));
    expect(saved().queryByText('Удалить')).toBeNull();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();

    const pts = ['M', 'N', 'B'].map(posOf);
    const mid = (k) => pts.reduce((sum, p) => sum + p[k], 0) / 3;
    const before = document.querySelectorAll('.stereo-step').length;
    rightClick(svg, at({ x: mid('x'), y: mid('y'), z: mid('z') }));
    expect(saved().getByText('Построить по шагам')).toBeTruthy();
    expect(saved().getByText('Вынести рядом')).toBeTruthy();
    fireEvent.click(saved().getByText('Удалить'));
    expect(document.querySelectorAll('.stereo-step').length).toBe(before - 1);
  });

  it('в пустом месте и во время показа по шагам меню нет', () => {
    const svg = mount();
    rightClick(svg, { x: 3, y: 3 });
    expect(screen.queryByRole('menu')).toBeNull();
    fireEvent.click(screen.getByText(/Показать по шагам/));
    rightClick(svg, at(posOf('B')));
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('Ctrl+клик на Mac открывает меню и не ставит точку', () => {
    const svg = mount();
    fireEvent.click(railBtn(/Точка/));
    const p = at({ ...posOf('B'), z: posOf('B').z + 1 });
    const init = { clientX: p.x, clientY: p.y, pointerId: 1, button: 0, ctrlKey: true };
    fireEvent.pointerDown(svg, init);
    rightClick(svg, p);
    fireEvent.pointerUp(svg, init);
    expect(screen.getByRole('menu')).toBeTruthy();
    expect(document.querySelectorAll('.stereo-step').length).toBe(ops.length);
  });
});

describe('contextActions', () => {
  const model = evaluateScene({ body: cube, ops });
  it('отрезок: куском и прямой целиком; объект за ним не подставляется', () => {
    const line = model.lines.find((l) => l.ref?.join() === 'A,A1' || l.ref?.join() === 'A1,A');
    const A = model.points.A.pos;
    const hit = {
      line: { id: line.id, ref: line.ref, p: line.p, u: line.u, pos: { ...A, z: A.z + 0.5 } },
      face: { id: model.body.faces[0].id, verts: model.body.faces[0].verts },
    };
    const a = contextActions(model, hit);
    expect(a.kind).toBe('line');
    expect(a.segment).toEqual(expect.arrayContaining(['A', 'M']));
    expect(a.hide.segment).toBeTruthy();
    expect(a.hideLine.line).toBeTruthy();
    expect(a.paintLine.line).toBeTruthy();
    expect(a.erase).toBeUndefined();
    expect(a.extract).toBeUndefined();
  });
  it('пустое место — null', () => expect(contextActions(model, {})).toBeNull());
});
