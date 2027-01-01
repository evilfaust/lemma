import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import { render, screen, fireEvent, within, act, waitFor } from '@testing-library/react';
import { App as AntApp } from 'antd';
import PlanimEditor from '../components/planim/PlanimEditor';
import MathRenderer from '../shared/components/MathRenderer';
import {
  COMMAND_HELP, KEY_HELP, DSL_HELP, TOOLS, parseCommand, evaluateScene, tryAppendOps, applyAction,
  parsePlanimBlock, renderPlanim, fitView,
} from '../utils/planim';
import { findPlanimAtCursor } from '../utils/plotSnippet';
import { splitSideFigure } from '../components/print-sheet/sideFigure';
import { hasFigure } from '../components/print-sheet/SheetTask';

// Сцена, на которой справка «живёт»: треугольник ABC, четырёхугольник ABCD,
// окружность с центром O, точка вне её, подвижная точка W и середина S.
const BASE = [
  'A = (0; 0)', 'B = (2; 4)', 'C = (6; 0)', 'D = (5; 5)', 'многоугольник ABC',
  'AB', 'BD', 'AC', 'O = (2; 1)', 'окружность O 2', 'E = (6; 3)',
  'W на AC 0,3', 'S = середина BW',
];
function baseScene() {
  let scene = { ops: [] };
  for (const cmd of BASE) {
    const r = parseCommand(cmd, evaluateScene(scene));
    scene = tryAppendOps(scene, r.ops || [r.op]).scene;
  }
  return scene;
}

describe('справка планиметрического редактора — сторож', () => {
  it('каждая команда из справки разбирается и строится', () => {
    const scene = baseScene();
    const all = COMMAND_HELP.flatMap((s) => s.items);
    expect(all.length).toBeGreaterThan(40);
    for (const { cmd } of all) {
      const m = evaluateScene(scene);
      const r = parseCommand(cmd, m);
      expect({ cmd, error: r.error }).toEqual({ cmd, error: undefined });
      if (r.action === 'undo') continue;
      if (r.action) {
        expect({ cmd, error: applyAction(scene, r).error }).toEqual({ cmd, error: undefined });
        continue;
      }
      const res = tryAppendOps(scene, r.ops || [r.op]);
      expect({ cmd, error: res.error }).toEqual({ cmd, error: null });
    }
  });

  it('каждая строка блока ```planim из справки читается без ошибок', () => {
    for (const { line } of DSL_HELP) {
      const r = parsePlanimBlock(`треугольник ABC 5 6 7\n${line}`);
      expect({ line, errors: r.errors }).toEqual({ line, errors: [] });
    }
  });

  it('буквы инструментов в справке совпадают с горячими клавишами', () => {
    const row = KEY_HELP.flatMap((s) => s.items).find((r) => r.keys === 'Буква инструмента');
    const letters = row.what.match(/\(([^)]+)\)/)[1].split(/,\s*/);
    expect(letters).toEqual(TOOLS.map((t) => t.hot).filter(Boolean));
  });
});

describe('блок ```planim в тексте задачи', () => {
  it('блок и строка в ячейке таблицы рисуются чертежом', () => {
    const md = 'Найдите высоту.\n\n```planim\nтреугольник ABC 5 6 7\nH = высота B AC\n```\n\n'
      + '| Рисунок |\n| --- |\n| `planim: квадрат ABCD 4; AC` |';
    const { container } = render(<MathRenderer text={md} />);
    expect(container.querySelectorAll('svg.planim-svg')).toHaveLength(2);
    expect(container.querySelector('.mr-figure .stereo-figure')).toBeTruthy();
    expect(container.querySelector('td .stereo-inline')).toBeTruthy();
    expect(container.querySelector('.stereo-svg-errors')).toBeFalsy();
  });

  it('курсор внутри блока — правка его; печатные листы считают его чертежом', () => {
    const text = 'Условие.\n\n```planim\nквадрат ABCD 4\nAC\n```\n\nОтвет: 4';
    expect(findPlanimAtCursor(text, text.indexOf('AC'))).toMatchObject({
      start: text.indexOf('```planim'), spec: 'квадрат ABCD 4\nAC', format: 'block',
    });
    const inline = '| `planim: A = (0; 0); B = (3; 0); AB` |';
    expect(findPlanimAtCursor(inline, 12)).toMatchObject({ spec: 'A = (0; 0)\nB = (3; 0)\nAB', format: 'inline' });
    expect(findPlanimAtCursor(text, 2)).toBeNull();
    expect(hasFigure({ statement_md: text })).toBe(true);
    expect(splitSideFigure(text).figure).toMatchObject({ kind: 'drawing' });
  });
});

describe('редактор', () => {
  const W = 600;
  const H = 500;
  let restoreRect;
  beforeAll(() => {
    const orig = Element.prototype.getBoundingClientRect;
    Element.prototype.getBoundingClientRect = function rect() {
      return { x: 0, y: 0, left: 0, top: 0, width: W, height: H, right: W, bottom: H, toJSON() {} };
    };
    restoreRect = () => { Element.prototype.getBoundingClientRect = orig; };
    if (!window.PointerEvent) {
      window.PointerEvent = class extends MouseEvent {
        constructor(type, init = {}) { super(type, init); this.pointerId = init.pointerId ?? 1; this.pointerType = init.pointerType ?? 'mouse'; }
      };
    }
  });
  afterAll(() => restoreRect());
  beforeEach(() => localStorage.clear());

  const mount = (props) => render(<AntApp><PlanimEditor {...props} /></AntApp>);
  // Панель свойств и шагов теперь видна всегда; вкладка выбирается явно.
  const openTab = (name) => fireEvent.click(screen.getByRole('tab', { name: new RegExp(`^${name}`) }));
  const openInspector = () => {};
  const runCmd = async (text) => {
    const input = screen.getByLabelText('Строка команд');
    fireEvent.change(input, { target: { value: text } });
    // antd держит «замок» Enter до отпускания клавиши — отпускаем, как настоящая клавиатура.
    await act(async () => {
      fireEvent.keyDown(input, { key: 'Enter', code: 'Enter', keyCode: 13 });
      fireEvent.keyUp(input, { key: 'Enter', code: 'Enter', keyCode: 13 });
    });
  };
  const ev = (x, y, extra = {}) => ({ clientX: x, clientY: y, pointerId: 1, button: 0, pointerType: 'mouse', ...extra });
  const click = async (svg, x, y, extra = {}) => {
    await act(async () => {
      fireEvent.pointerDown(svg, ev(x, y, extra));
      fireEvent.pointerUp(svg, ev(x, y, extra));
    });
  };

  it('кнопка «?» открывает справку, клик по команде вставляет её в строку', async () => {
    mount();
    fireEvent.click(screen.getByLabelText('Справка по командам'));
    const dlg = await screen.findByRole('dialog');
    expect(within(dlg).getByText('Справка: планиметрические чертежи')).toBeTruthy();
    fireEvent.click(within(dlg).getByText('середина AC'));
    expect(screen.getByLabelText('Строка команд').value).toBe('середина AC');
  });

  it('правка построения: команда шага открывается в журнале и заменяет шаг на месте', async () => {
    mount();
    await runCmd('треугольник ABC 5 6 7');
    await runCmd('O = (2; 1)');
    await runCmd('окружность O 2');
    const journal = () => document.querySelector('.stereo-steps').textContent;
    const stepLi = (text) => [...document.querySelectorAll('.stereo-step')].find((li) => li.textContent.includes(text));
    expect(journal()).toContain('Окружность (O; 2)');
    const step = stepLi('Окружность (O; 2)');
    fireEvent.click(within(step).getByLabelText('Изменить построение'));
    const field = screen.getByLabelText('Команда шага');
    expect(field.value).toBe('окр(O;2)');
    fireEvent.change(field, { target: { value: 'окружность O 3' } });
    await act(async () => {
      fireEvent.keyDown(field, { key: 'Enter', code: 'Enter', keyCode: 13 });
      fireEvent.keyUp(field, { key: 'Enter', code: 'Enter', keyCode: 13 });
    });
    expect(screen.queryByLabelText('Команда шага')).toBeNull();
    expect(journal()).toContain('Окружность (O; 3)');
    expect(journal()).not.toContain('Окружность (O; 2)');
    // ошибка остаётся в поле, шаг не меняется
    fireEvent.click(within(stepLi('Окружность (O; 3)')).getByLabelText('Изменить построение'));
    const again = screen.getByLabelText('Команда шага');
    fireEvent.change(again, { target: { value: 'пунктир AC' } });
    await act(async () => {
      fireEvent.keyDown(again, { key: 'Enter', code: 'Enter', keyCode: 13 });
      fireEvent.keyUp(again, { key: 'Enter', code: 'Enter', keyCode: 13 });
    });
    expect(screen.getByText(/Шаг — это построение/)).toBeTruthy();
    expect(screen.getByLabelText('Команда шага').value).toBe('пунктир AC');
  });

  it('строка команд: фигура, построение, ошибка с объяснением, отмена', async () => {
    mount();
    await runCmd('треугольник ABC 5 6 7');
    expect(screen.getByText('Треугольник ABC')).toBeTruthy();
    await runCmd('H = высота B AC');
    expect(screen.getByText(/H — основание перпендикуляра из B на AC/)).toBeTruthy();
    expect(screen.getByText('Прямой угол BHC')).toBeTruthy();
    await runCmd('X = AH ∩ HC');
    expect(screen.getByText(/совпадают/)).toBeTruthy(); // шага нет, ошибка под строкой
    expect(screen.queryByText(/X = /)).toBeNull();
    await act(async () => { fireEvent.keyDown(window, { key: 'z', code: 'KeyZ', ctrlKey: true }); });
    expect(screen.queryByText('Прямой угол BHC')).toBeNull(); // высота ушла целиком — одним действием
    expect(screen.getByText('Треугольник ABC')).toBeTruthy();
  });

  it('черновик переживает перезагрузку', async () => {
    vi.useFakeTimers();
    try {
      const first = mount();
      await runCmd('квадрат ABCD 4');
      await act(async () => { vi.advanceTimersByTime(400); });
      first.unmount();
      mount();
      expect(screen.getByText('Четырёхугольник ABCD')).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });

  it('«Новый чертёж»: выбор фигуры создаёт её шаги', async () => {
    mount();
    fireEvent.click(screen.getByText('Новый чертёж'));
    const dlg = await screen.findByRole('dialog');
    fireEvent.click(within(dlg).getByText('Ромб'));
    await act(async () => { fireEvent.click(within(dlg).getByText('Создать')); });
    expect(screen.getByText('Четырёхугольник ABCD')).toBeTruthy();
    expect(screen.getByText(/Точка A \(0; 0\)/)).toBeTruthy();
  });

  it('«По размерам» (Z): способ и числа — над чертежом; составная команда — со своим пунктиром', async () => {
    mount();
    await act(async () => { fireEvent.keyDown(window, { key: 'z', code: 'KeyZ' }); });
    expect(screen.getAllByLabelText('Что построить').length).toBeGreaterThan(0);
    expect(screen.getByLabelText('Угол к прямой').value).toBe('30');
    for (const c of ['A = (0; 0)', 'B = (4; 0)', 'C = (1; 3)', 'вектор AB + AC']) await runCmd(c);
    expect(document.querySelectorAll('[stroke-dasharray]').length).toBeGreaterThan(1);
    await runCmd('K на AB 1:2');
    await runCmd('ползунок K');
    expect(JSON.stringify(screen.queryByText(/Не понял/))).toBe('null');
    await act(async () => { fireEvent.keyDown(window, { key: 'z', code: 'KeyZ', ctrlKey: true }); });
  });

  it('инструмент «Отрезок»: два клика по пустому месту — две точки и отрезок', async () => {
    mount();
    const svg = document.querySelector('.planim-canvas svg');
    await act(async () => { fireEvent.keyDown(window, { key: 's', code: 'KeyS' }); });
    await click(svg, 200, 300);
    await click(svg, 400, 200);
    expect(screen.getByText('Отрезок AB')).toBeTruthy();
    expect(screen.getAllByText(/^Точка [AB] /)).toHaveLength(2);
  });

  it('свободная точка тянется мышью и прилипает к сетке; Ctrl+Z возвращает', async () => {
    const scene = { ops: [
      { id: 'a', type: 'point', name: 'A', x: 0, y: 0 },
      { id: 'b', type: 'point', name: 'B', x: 4, y: 0 },
      { id: 'c', type: 'point', name: 'C', x: 0, y: 3 },
      { id: 'p', type: 'polygon', pts: ['A', 'B', 'C'] },
    ] };
    localStorage.setItem('planim.editor.v1', JSON.stringify({ scene }));
    mount();
    const svg = document.querySelector('.planim-canvas svg');
    const model = evaluateScene(scene);
    const frame = renderPlanim(model, fitView(model, { width: W, height: H }, { padding: 56 }), { width: W, height: H });
    const from = frame.project({ x: 4, y: 0 });
    const to = frame.project({ x: 5.1, y: 1.05 });
    expect(screen.getByText('Точка B (4; 0)')).toBeTruthy();
    await act(async () => {
      fireEvent.pointerDown(svg, ev(from.x, from.y));
      fireEvent.pointerMove(svg, ev((from.x + to.x) / 2, (from.y + to.y) / 2));
      fireEvent.pointerMove(svg, ev(to.x, to.y));
      fireEvent.pointerUp(svg, ev(to.x, to.y));
    });
    expect(screen.getByText('Точка B (5; 1)')).toBeTruthy();
    await act(async () => { fireEvent.keyDown(window, { key: 'z', code: 'KeyZ', ctrlKey: true }); });
    expect(screen.getByText('Точка B (4; 0)')).toBeTruthy();
  });

  it('двойной клик по точке: свойства справа, курсор в имени', async () => {
    const scene = { ops: [{ id: 'a', type: 'point', name: 'A', x: 0, y: 0 }, { id: 'b', type: 'point', name: 'B', x: 4, y: 0 }, { id: 's', type: 'segment', ref: ['A', 'B'] }] };
    localStorage.setItem('planim.editor.v1', JSON.stringify({ scene }));
    mount();
    const svg = document.querySelector('.planim-canvas svg');
    const model = evaluateScene(scene);
    const frame = renderPlanim(model, fitView(model, { width: W, height: H }, { padding: 56 }), { width: W, height: H });
    const a = frame.project({ x: 0, y: 0 });
    await act(async () => { fireEvent.doubleClick(svg, { clientX: a.x, clientY: a.y }); });
    const name = screen.getByLabelText('Имя точки');
    await waitFor(() => expect(document.activeElement).toBe(name));
    fireEvent.change(name, { target: { value: 'к' } });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Применить свойства' })); });
    expect(screen.getByText('Отрезок KB')).toBeTruthy();
  });

  it('«Скрыть» (0): клик по отрезку прячет кусок, глаз в журнале — шаг целиком', async () => {
    const scene = { ops: [
      { id: 'a', type: 'point', name: 'A', x: 0, y: 0 },
      { id: 'b', type: 'point', name: 'B', x: 4, y: 0 },
      { id: 's', type: 'segment', ref: ['A', 'B'] },
      { id: 'o', type: 'point', name: 'O', x: 2, y: 3 },
      { id: 'c', type: 'circle', circle: { k: 'cr', o: 'O', r: 1 } },
    ] };
    localStorage.setItem('planim.editor.v1', JSON.stringify({ scene }));
    mount();
    const svg = document.querySelector('.planim-canvas svg');
    const model = evaluateScene(scene);
    const frame = renderPlanim(model, fitView(model, { width: W, height: H }, { padding: 56 }), { width: W, height: H });
    const mid = frame.project({ x: 2, y: 0 });
    const ghosts = () => svg.querySelectorAll('[opacity="0.3"]').length;
    expect(ghosts()).toBe(0);
    await act(async () => { fireEvent.keyDown(window, { key: '0', code: 'Digit0' }); });
    await click(svg, mid.x, mid.y);
    expect(svg.querySelector('line[opacity="0.3"]')).toBeTruthy(); // в редакторе — бледный
    await click(svg, mid.x, mid.y);
    expect(ghosts()).toBe(0); // повторный клик — снова виден

    expect(screen.getAllByLabelText('Скрыть шаг')).toHaveLength(2); // отрезок и окружность
    fireEvent.click(screen.getAllByLabelText('Скрыть шаг')[1]);
    expect(svg.querySelector('circle[opacity="0.3"]')).toBeTruthy();
    expect(screen.getByLabelText('Показать шаг')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Показать шаг'));
    expect(ghosts()).toBe(0);
  });

  it('в окне задачи: «Вставить» отдаёт сцену и настройки вида', async () => {
    const onApply = vi.fn();
    mount({ embedded: true, onApply, initialScene: parsePlanimBlock('квадрат ABCD 4').scene, initialGrid: true });
    expect(screen.getByText('Четырёхугольник ABCD')).toBeTruthy();
    fireEvent.click(screen.getByText('Вставить'));
    expect(onApply).toHaveBeenCalledTimes(1);
    const [scene, opts] = onApply.mock.calls[0];
    expect(scene.ops).toHaveLength(5);
    expect(opts).toEqual({ color: false, grid: true });
    expect(localStorage.getItem('planim.editor.v1')).toBeNull(); // черновик страницы не тронут
  });

  const selectObject = (text) => {
    openInspector();
    fireEvent.click(screen.getByRole('tab', { name: 'Объекты' }));
    fireEvent.click(within(document.querySelector('.planim-object-list')).getByRole('button', { name: text }));
    return within(screen.getByRole('region', { name: 'Свойства объекта' }));
  };

  it('клик по окружности открывает форму: радиус меняется, отменяется и повторяется', async () => {
    const scene = parsePlanimBlock('O = (0; 0)\nокружность O 2').scene;
    const onApply = vi.fn();
    mount({ embedded: true, initialScene: scene, onApply });
    const model = evaluateScene(scene);
    const frame = renderPlanim(model, fitView(model, { width: W, height: H }, { padding: 56 }), { width: W, height: H });
    const at = frame.project({ x: 2, y: 0 });
    await click(document.querySelector('.planim-canvas svg'), at.x, at.y);
    openInspector();
    const properties = within(screen.getByRole('region', { name: 'Свойства объекта' }));
    fireEvent.change(properties.getByLabelText('Радиус'), { target: { value: '3' } });
    fireEvent.click(properties.getByRole('button', { name: 'Применить свойства' }));
    fireEvent.click(screen.getByText('Вставить'));
    expect(onApply.mock.lastCall[0].ops.find((o) => o.type === 'circle').circle.r).toBe(3);
    fireEvent.click(screen.getByLabelText('Отменить'));
    expect(properties.getByLabelText('Радиус').value).toBe('2');
    await act(async () => { fireEvent.keyDown(window, { code: 'KeyZ', ctrlKey: true, shiftKey: true }); });
    expect(properties.getByLabelText('Радиус').value).toBe('3');
    expect(screen.getByLabelText('Повторить').disabled).toBe(true);
  });

  it('координаты и имя точки меняются через форму вместе с зависимым отрезком', async () => {
    const onApply = vi.fn();
    mount({ embedded: true, initialScene: parsePlanimBlock('A = (0; 0)\nB = (4; 0)\nAB').scene, onApply });
    const properties = selectObject('Точка A (0; 0)');
    fireEvent.change(properties.getByLabelText('Имя точки'), { target: { value: 'K' } });
    fireEvent.change(properties.getByLabelText('Координата X'), { target: { value: '1' } });
    fireEvent.click(properties.getByRole('button', { name: 'Применить свойства' }));
    fireEvent.click(screen.getByText('Вставить'));
    const scene = onApply.mock.lastCall[0];
    expect(evaluateScene(scene).points.K.pos).toEqual({ x: 1, y: 0 });
    expect(scene.ops.find((o) => o.type === 'segment').ref).toEqual(['K', 'B']);
    fireEvent.click(screen.getByLabelText('Отменить'));
    expect(screen.getByLabelText('Повторить').disabled).toBe(false);
    const again = within(screen.getByRole('region', { name: 'Свойства объекта' }));
    fireEvent.change(again.getByLabelText('Координата Y'), { target: { value: '1' } });
    fireEvent.click(again.getByRole('button', { name: 'Применить свойства' }));
    expect(screen.getByLabelText('Повторить').disabled).toBe(true);
  });

  it('высота из свойств треугольника строится одним действием и сохраняет зависимость', () => {
    const onApply = vi.fn();
    mount({ embedded: true, initialScene: parsePlanimBlock('треугольник ABC 5 6 7').scene, onApply });
    const properties = selectObject('Треугольник ABC');
    fireEvent.click(properties.getByRole('button', { name: 'Высота', exact: true }));
    fireEvent.click(screen.getByText('Вставить'));
    const scene = onApply.mock.lastCall[0];
    expect(scene.ops.find((o) => o.type === 'foot')).toMatchObject({ from: 'A', ref: ['B', 'C'] });
    expect(evaluateScene(scene).steps.every((s) => s.ok)).toBe(true);
    fireEvent.click(screen.getByLabelText('Отменить'));
    fireEvent.click(screen.getByText('Вставить'));
    expect(onApply.mock.lastCall[0].ops).toHaveLength(4);
  });

  it('форма отношения частей перемещает точку и зависимый отрезок', () => {
    const onApply = vi.fn();
    mount({ embedded: true, initialScene: parsePlanimBlock('A = (0; 0)\nB = (6; 0)\nC = (0; 3)\nM на AB 1:1\nCM').scene, onApply });
    const properties = selectObject('M — середина AB');
    fireEvent.change(properties.getByLabelText('Вторая часть'), { target: { value: '2' } });
    fireEvent.click(properties.getByRole('button', { name: 'Применить свойства' }));
    fireEvent.click(screen.getByText('Вставить'));
    const model = evaluateScene(onApply.mock.lastCall[0]);
    expect(model.points.M.pos).toEqual({ x: 2, y: 0 });
    expect(model.lines[0].b).toEqual({ x: 2, y: 0 });
    expect(onApply.mock.lastCall[0].ops.find((o) => o.name === 'M').ratio).toEqual([1, 2]);
  });

  it('ошибка зависимого пересечения остаётся в форме, исходная окружность сохраняется', () => {
    const onApply = vi.fn();
    const scene = parsePlanimBlock('O = (0; 0)\nA = (-3; 1,5)\nB = (3; 1,5)\nокружность O 2\nX = AB ∩ окр(O) 1').scene;
    mount({ embedded: true, initialScene: scene, onApply });
    const properties = selectObject('Окружность (O; 2)');
    fireEvent.change(properties.getByLabelText('Радиус'), { target: { value: '1' } });
    fireEvent.click(properties.getByRole('button', { name: 'Применить свойства' }));
    expect(properties.getByRole('alert').textContent).toMatch(/не пересекает окружность/);
    fireEvent.click(screen.getByText('Вставить'));
    expect(onApply.mock.lastCall[0]).toEqual(scene);
    expect(screen.getByLabelText('Отменить').disabled).toBe(false); // исходный чертёж можно откатить по шагам
  });

  it('скрытый шаг доступен в объектах и возвращается на чертёж через свойства', () => {
    const onApply = vi.fn();
    mount({ embedded: true, initialScene: parsePlanimBlock('A = (0; 0)\nB = (4; 0)\nAB\nскрыть шаг').scene, onApply });
    const properties = selectObject(/Отрезок AB.*Скрыт/);
    const hidden = properties.getByLabelText('Скрыть отрезок');
    expect(hidden.checked).toBe(true);
    fireEvent.click(hidden);
    fireEvent.click(properties.getByRole('button', { name: 'Применить свойства' }));
    fireEvent.click(screen.getByText('Вставить'));
    const scene = onApply.mock.lastCall[0];
    expect(evaluateScene(scene).lines[0].hidden).not.toBe(true);
    expect(scene.segStyles?.['A-B']?.hide).not.toBe(true);
  });

  it('предпросмотр высоты не попадает во вставляемую сцену и исчезает при уходе курсора', async () => {
    const scene = parsePlanimBlock('A = (0; 0)\nB = (2; 4)\nC = (6; 0)\nмногоугольник ABC').scene;
    const onApply = vi.fn();
    mount({ embedded: true, initialScene: scene, onApply });
    const model = evaluateScene(scene);
    const frame = renderPlanim(model, fitView(model, { width: W, height: H }, { padding: 56 }), { width: W, height: H });
    const svg = document.querySelector('.planim-canvas svg');
    const b = frame.project({ x: 2, y: 4 });
    const side = frame.project({ x: 3, y: 0 });
    fireEvent.keyDown(window, { code: 'KeyH' });
    await click(svg, b.x, b.y);
    fireEvent.pointerMove(svg, ev(side.x, side.y));
    const preview = screen.getByLabelText('Предварительное построение');
    expect(preview.querySelector('line')).toBeTruthy();
    expect(preview.querySelector('polyline')).toBeTruthy();
    fireEvent.click(screen.getByText('Вставить'));
    expect(onApply.mock.lastCall[0]).toEqual(scene);
    fireEvent.pointerLeave(svg);
    expect(screen.queryByLabelText('Предварительное построение')).toBeNull();
    await click(svg, side.x, side.y);
    fireEvent.click(screen.getByText('Вставить'));
    expect(onApply.mock.lastCall[0].ops.some((o) => o.type === 'foot')).toBe(true);
  });

  it('полоса инструментов: группа показывает состав, помнит выбор и не мешает горячим клавишам', () => {
    const first = mount();
    const group = (name) => screen.getByRole('button', { name, exact: true });
    fireEvent.click(group('Линии'));
    expect(group('Линии').getAttribute('aria-expanded')).toBe('true');
    const flyout = screen.getByRole('toolbar', { name: 'Инструменты: Линии' });
    expect(within(flyout).getByText('Вектор')).toBeTruthy();
    fireEvent.click(within(flyout).getByText('Луч'));
    expect(screen.queryByRole('toolbar', { name: 'Инструменты: Линии' })).toBeNull();
    expect(group('Линии').getAttribute('title')).toMatch(/Луч/);
    expect(screen.getByText(/^Луч: две точки/)).toBeTruthy();
    fireEvent.keyDown(window, { code: 'KeyS' });
    expect(group('Линии').getAttribute('title')).toMatch(/Отрезок/);
    fireEvent.click(group('Окружности'));
    fireEvent.keyDown(window, { key: 'Escape', code: 'Escape' });
    expect(screen.queryByRole('toolbar', { name: 'Инструменты: Окружности' })).toBeNull();
    first.unmount(); mount();
    // после перезагрузки группа предлагает последний выбранный инструмент
    expect(group('Линии').getAttribute('title')).toMatch(/Отрезок/);
  });

  it('сектор строится тремя кликами, показывается до последнего клика и меняется через свойства', async () => {
    const scene = parsePlanimBlock('O = (0; 0)\nокружность O 2').scene;
    const onApply = vi.fn(); mount({ embedded: true, initialScene: scene, onApply });
    const model = evaluateScene(scene);
    const frame = renderPlanim(model, fitView(model, { width: W, height: H }, { padding: 56 }), { width: W, height: H });
    const svg = document.querySelector('.planim-canvas svg');
    const a = frame.project({ x: 2, y: 0 }); const b = frame.project({ x: 0, y: 2 });
    fireEvent.keyDown(window, { code: 'Digit2' });
    await click(svg, a.x, a.y); await click(svg, a.x, a.y);
    fireEvent.pointerMove(svg, ev(b.x, b.y));
    expect(screen.getByLabelText('Предварительное построение').querySelector('path')).toBeTruthy();
    await click(svg, b.x, b.y);
    fireEvent.click(screen.getByText('Вставить'));
    expect(evaluateScene(onApply.mock.lastCall[0]).curves[0]).toMatchObject({ start: 0, end: 90, region: 'sector' });
    const objectButton = onApply.mock.lastCall[0].ops.at(-1);
    const properties = selectObject(/Сектор/);
    fireEvent.change(properties.getByLabelText('Конечный угол, °'), { target: { value: '120' } });
    fireEvent.click(properties.getByRole('button', { name: 'Применить свойства' }));
    fireEvent.click(screen.getByText('Вставить'));
    expect(onApply.mock.lastCall[0].ops.find((o) => o.id === objectButton.id).end).toBe(120);
  });

  it('несколько объектов выбираются через Shift и переносятся одним действием', async () => {
    const scene = parsePlanimBlock('A = (0; 0)\nB = (4; 0)\nAB').scene;
    const onApply = vi.fn(); mount({ embedded: true, initialScene: scene, onApply });
    const model = evaluateScene(scene);
    const frame = renderPlanim(model, fitView(model, { width: W, height: H }, { padding: 56 }), { width: W, height: H });
    const a = frame.project({ x: 0, y: 0 }); const b = frame.project({ x: 4, y: 0 });
    const svg = document.querySelector('.planim-canvas svg');
    await click(svg, a.x, a.y); await click(svg, b.x, b.y, { shiftKey: true });
    const panel = within(screen.getByRole('region', { name: 'Преобразование объектов' }));
    fireEvent.change(panel.getByLabelText('Сдвиг X'), { target: { value: '3' } });
    fireEvent.change(panel.getByLabelText('Сдвиг Y'), { target: { value: '2' } });
    fireEvent.click(panel.getByRole('button', { name: 'Применить преобразование' }));
    fireEvent.click(screen.getByText('Вставить'));
    expect(evaluateScene(onApply.mock.lastCall[0]).points.A.pos).toEqual({ x: 3, y: 2 });
    expect(evaluateScene(onApply.mock.lastCall[0]).points.B.pos).toEqual({ x: 7, y: 2 });
    fireEvent.click(screen.getByLabelText('Отменить')); fireEvent.click(screen.getByText('Вставить'));
    expect(onApply.mock.lastCall[0]).toEqual(scene);
  });

  it('параметры связанного прямоугольника меняются формой, копия сохраняет свою конструкцию', () => {
    const scene = parsePlanimBlock('прямоугольник ABCD 7 4').scene;
    const onApply = vi.fn(); mount({ embedded: true, initialScene: scene, onApply });
    const properties = selectObject('Четырёхугольник ABCD');
    fireEvent.change(properties.getByLabelText('Размер фигуры: AD'), { target: { value: '9' } });
    fireEvent.click(properties.getByRole('button', { name: 'Применить свойства' }));
    fireEvent.click(properties.getByRole('button', { name: 'Копировать', exact: true }));
    fireEvent.click(screen.getByText('Вставить'));
    const copied = onApply.mock.lastCall[0];
    expect(copied.ops.filter((o) => o.figure)).toHaveLength(2);
    expect(copied.ops.filter((o) => o.figure).every((o) => o.figure.a === 9)).toBe(true);
    expect(new Set(copied.ops.filter((o) => o.name).map((o) => o.name)).size).toBe(8);
  });

  it('фигуру можно перетащить за внутреннюю область, вся операция отменяется одним действием', async () => {
    const scene = parsePlanimBlock('прямоугольник ABCD 7 4').scene;
    const onApply = vi.fn(); mount({ embedded: true, initialScene: scene, onApply });
    const model = evaluateScene(scene);
    const frame = renderPlanim(model, fitView(model, { width: W, height: H }, { padding: 56 }), { width: W, height: H });
    const from = frame.project({ x: 3.5, y: 2 }); const to = frame.project({ x: 4.5, y: 3 });
    const svg = document.querySelector('.planim-canvas svg');
    await act(async () => { fireEvent.pointerDown(svg, ev(from.x, from.y)); fireEvent.pointerMove(svg, ev(to.x, to.y)); fireEvent.pointerUp(svg, ev(to.x, to.y)); });
    fireEvent.click(screen.getByText('Вставить'));
    const moved = evaluateScene(onApply.mock.lastCall[0]);
    expect(moved.points.A.pos.x).toBeCloseTo(1, 7); expect(moved.points.A.pos.y).toBeCloseTo(1, 7);
    expect(moved.points.D.pos.x - moved.points.A.pos.x).toBeCloseTo(7, 7);
    fireEvent.click(screen.getByLabelText('Отменить')); fireEvent.click(screen.getByText('Вставить'));
    expect(onApply.mock.lastCall[0]).toEqual(scene);
  });

  it('предпросмотр бумаги использует физические размеры и не изменяет чертёж', async () => {
    const scene = parsePlanimBlock('квадрат ABCD 4').scene;
    const onApply = vi.fn(); mount({ embedded: true, initialScene: scene, onApply });
    fireEvent.click(screen.getByText('Вид на бумаге'));
    const preview = await screen.findByLabelText('Предпросмотр печати');
    expect(preview.querySelector('svg').getAttribute('width')).toMatch(/mm$/);
    fireEvent.change(screen.getByLabelText('Ширина на бумаге, мм'), { target: { value: '100' } });
    expect(scene.ops).toHaveLength(5);
    const dialog = screen.getByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
    fireEvent.click(screen.getByText('Вставить'));
    expect(onApply.mock.lastCall[0]).toEqual(scene);
  });

  it.each([false, true])('инструменты слева, свойства и шаги справа всегда видны; embedded=%s', async (embedded) => {
    const scene = parsePlanimBlock('A = (0; 0)\nB = (4; 0)\nAB').scene;
    localStorage.setItem('planim.editor.v1', JSON.stringify({ scene }));
    mount({ embedded, initialScene: scene });
    const root = document.querySelector('.planim-editor');
    expect([...root.children].map((el) => el.className)).toEqual(['planim-rail', 'planim-main', 'planim-panel']);
    expect(root.querySelector('.planim-main .planim-cmdline input[aria-label="Строка команд"]')).toBeTruthy();
    const model = evaluateScene(scene);
    const frame = renderPlanim(model, fitView(model, { width: W, height: H }, { padding: 56 }), { width: W, height: H });
    const svg = document.querySelector('.planim-canvas svg');
    const a = frame.project({ x: 0, y: 0 });
    await click(svg, a.x, a.y);
    // один клик — свойства сразу на экране, с настоящими размерами
    expect(screen.getByRole('region', { name: 'Свойства объекта' })).toBeTruthy();
    expect(screen.getByLabelText('Координата X').value).toBe('0');
    expect(within(screen.getByLabelText('Размеры объекта')).getByText('A(0; 0)')).toBeTruthy();
    // наведение на отрезок — его длина над холстом
    const mid = frame.project({ x: 2, y: 0 });
    await act(async () => { fireEvent.pointerMove(svg, ev(mid.x, mid.y)); });
    expect(document.querySelector('.planim-measure-hint').textContent).toMatch(/AB = 4/);
    // размеры — во второй строчке с зарезервированным местом: строка над холстом не меняет высоту
    expect(document.querySelector('.planim-contextbar__status .planim-measure-hint')).toBeTruthy();
    // правый клик — меню действий; «Скрыть» прячет отрезок
    await act(async () => { fireEvent.contextMenu(svg, { clientX: mid.x, clientY: mid.y }); });
    const menu = screen.getByRole('menu', { name: 'Действия с объектом' });
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Скрыть' }));
    await act(async () => { fireEvent.pointerLeave(svg); });
    expect(svg.querySelector('[opacity="0.3"]')).toBeTruthy();
    // выбрать отрезок и удалить клавишей Delete
    await click(svg, mid.x, mid.y);
    await act(async () => { fireEvent.keyDown(window, { key: 'Delete', code: 'Delete' }); });
    expect(screen.queryByText('Отрезок AB')).toBeNull();
    expect(screen.getAllByText(/^Точка [AB] /)).toHaveLength(2);
  });

  it('вектор и оси: команды, инструменты, свойства осей', async () => {
    mount();
    await runCmd('A = (1; 1)');
    await runCmd('B = (3; 2)');
    await runCmd('вектор AB');
    expect(screen.getByText('Вектор AB')).toBeTruthy();
    const svg = document.querySelector('.planim-canvas svg');
    expect(svg.querySelectorAll('polygon').length).toBeGreaterThanOrEqual(1); // наконечник
    await act(async () => { fireEvent.keyDown(window, { key: '5', code: 'Digit5' }); });
    await click(svg, 50, 50);
    expect(screen.getByText('Координатные оси, деления через 1')).toBeTruthy();
    await click(svg, 60, 60);
    expect(screen.getByText(/Оси уже есть/)).toBeTruthy();
    openTab('Объекты');
    fireEvent.click(within(document.querySelector('.planim-object-list')).getByRole('button', { name: 'Координатные оси, деления через 1' }));
    const props = within(screen.getByRole('region', { name: 'Свойства объекта' }));
    fireEvent.change(props.getByLabelText('Деления через'), { target: { value: '2' } });
    fireEvent.click(props.getByRole('button', { name: 'Применить свойства' }));
    expect(screen.getByText('Координатные оси, деления через 2')).toBeTruthy();
  });
});

describe('строка над холстом не прыгает', () => {
  it('высота постоянна, текст в одну строку с многоточием', async () => {
    const fs = await import('node:fs');
    const css = fs.readFileSync('src/components/planim/planim.css', 'utf8');
    const rule = (sel) => css.match(new RegExp(`${sel.replace(/[.]/g, '\\.')}\\s*\\{([^}]*)\\}`))?.[1] || '';
    expect(rule('.planim-contextbar')).toMatch(/flex-wrap:\s*nowrap/);
    expect(rule('.planim-contextbar')).toMatch(/\bheight:\s*\d+px/);
    expect(rule('.planim-contextbar__status')).toMatch(/\bheight:\s*\d+px/);
    expect(css).toMatch(/\.planim-contextbar__status > \*\s*\{[^}]*white-space:\s*nowrap[^}]*text-overflow:\s*ellipsis/);
  });
});

describe('живые числа и ползунок в редакторе (3.9.614)', () => {
  const SPEC = 'треугольник ABC AB=5 AC=7 A=60\nдлина AC\nплощадь ABC';
  const open = () => {
    const onApply = vi.fn();
    render(<AntApp><PlanimEditor embedded initialScene={parsePlanimBlock(SPEC).scene} onApply={onApply} /></AntApp>);
    const saved = () => { fireEvent.click(screen.getByRole('button', { name: /Вставить/ })); return JSON.stringify(onApply.mock.calls.at(-1)); };
    return { saved };
  };

  it('ползунок меняет размер; одна отмена возвращает всё', () => {
    const { saved } = open();
    const start = saved();
    fireEvent.click(screen.getByRole('button', { name: /Ползунок/ }));
    const handle = screen.getByRole('slider');
    const was = handle.getAttribute('aria-valuenow');
    for (let i = 0; i < 3; i++) fireEvent.keyDown(handle, { key: 'ArrowRight', keyCode: 39, which: 39 });
    fireEvent.keyUp(handle, { key: 'ArrowRight', keyCode: 39, which: 39 });
    expect(Number(screen.getByRole('slider').getAttribute('aria-valuenow'))).toBeGreaterThan(Number(was));
    expect(saved()).not.toBe(start);
    fireEvent.click(screen.getByRole('button', { name: /Отменить/ }));
    expect(screen.getByRole('slider').getAttribute('aria-valuenow')).toBe(was);
  });

  it('команда преобразования строит образ точки', async () => {
    const { saved } = open();
    const input = screen.getByLabelText('Строка команд');
    fireEvent.change(input, { target: { value: 'D = поворот B A 90' } });
    await act(async () => {
      fireEvent.keyDown(input, { key: 'Enter', code: 'Enter', keyCode: 13 });
      fireEvent.keyUp(input, { key: 'Enter', code: 'Enter', keyCode: 13 });
    });
    expect(saved()).toContain('"tr":{"k":"rotate","o":"A","angle":90}');
  });
});
