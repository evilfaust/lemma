import {
  describe, it, expect, beforeEach, vi,
} from 'vitest';
import {
  render, screen, fireEvent, waitFor,
} from '@testing-library/react';
import { App as AntApp } from 'antd';
import StereoEditor from '../components/stereo/StereoEditor';
import StereoDraftModal from '../components/stereo/StereoDraftModal';
import { toolClick, appendOp, evaluateScene, toolHint } from '../utils/stereo';
import { parseStereoBlock } from '../utils/stereo/dsl';
import { draftStereo } from '../utils/stereo/draft';
import { svgSize } from '../utils/drawingImage';
import { api } from '../shared/services/pocketbase';

const scene0 = parseStereoBlock('куб 4\nвектор AB\nвектор AD').scene;
const model0 = evaluateScene(scene0);
const edge = (a, b, t) => ({ line: { id: `edge:${a}-${b}`, ref: [a, b], t } });
const arrow = (i) => ({ line: { id: scene0.ops[i].id, ref: scene0.ops[i].ref, t: 0.5 } });

describe('новые инструменты', () => {
  it('точка по длине — от ближнего к клику конца', () => {
    expect(toolClick('point', [], edge('A', 'A1', 0.2), model0, { pointLength: '3' }).op).toMatchObject({ dist: '3', t: 0.75 });
    const far = toolClick('point', [], edge('A', 'A1', 0.9), model0, { pointLength: '√3' }).op;
    expect(far).toMatchObject({ dist: '√3', distFrom: 1 });
    expect(far.t).toBeCloseTo(1 - Math.sqrt(3) / 4, 9);
    expect(toolClick('point', [], edge('A', 'A1', 0.2), model0, { pointLength: '9' }).error).toMatch(/больше отрезка/);
    expect(toolClick('point', [], edge('A', 'A1', 0.2), model0, { pointLength: 'abc' }).error).toMatch(/положительное/);
  });

  it('симметрия: точка → центр, прямая или грань', () => {
    const first = toolClick('symmetry', [], { point: 'A' }, model0);
    expect(toolHint('symmetry', first.pending)).toBeTruthy();
    const byPoint = appendOp(scene0, toolClick('symmetry', first.pending, { point: 'C' }, model0).op);
    expect(byPoint.ok).toBe(true);
    expect(toolClick('symmetry', first.pending, edge('B', 'C', 0.5), model0).op).toMatchObject({ type: 'image', of: 'A', ref: ['B', 'C'] });
  });

  it('перенос: точка и вектор двумя точками или готовой стрелкой', () => {
    let r = toolClick('shift', [], { point: 'A1' }, model0);
    const viaArrow = toolClick('shift', r.pending, arrow(0), model0);
    expect(viaArrow.op).toMatchObject({ of: 'A1', by: [{ k: '1', ref: ['A', 'B'] }] });
    r = toolClick('shift', r.pending, { point: 'A' }, model0);
    r = toolClick('shift', r.pending, { point: 'C' }, model0);
    expect(r.op).toMatchObject({ of: 'A1', by: [{ k: '1', ref: ['A', 'C'] }] });
  });

  it('две стрелки — сумма или разность', () => {
    const { pending } = toolClick('vector', [], arrow(0), model0);
    const sum = appendOp(scene0, toolClick('vector', pending, arrow(1), model0).op);
    expect(sum.scene.ops.at(-1)).toMatchObject({ type: 'vector', ref: ['A', 'C'] });
    const diff = toolClick('vector', pending, arrow(1), model0, { vectorSign: '-' }).op;
    expect(diff.by[1].k).toBe('-1');
    expect(appendOp(scene0, diff).ok).toBe(true);
    expect(toolClick('vector', pending, edge('B', 'C', 0.5), model0).error).toBeTruthy();
  });
});

describe('экран', () => {
  beforeEach(() => localStorage.clear());
  const mount = () => {
    render(<AntApp><StereoEditor /></AntApp>);
    const input = screen.getByLabelText('Строка команд');
    return (value) => {
      fireEvent.change(input, { target: { value } });
      fireEvent.keyDown(input, { key: 'Enter', code: 'Enter', keyCode: 13 });
      fireEvent.keyUp(input, { key: 'Enter', code: 'Enter', keyCode: 13 });
    };
  };

  it('готовое сечение — по шагам одной кнопкой, Ctrl+Z возвращает', () => {
    const enter = mount();
    enter('M на AA1, AM = 3');
    enter('N на B1C1 1:1');
    enter('K на CD 1:2');
    enter('сечение MNK');
    const rows = () => document.querySelectorAll('.stereo-step').length;
    expect(rows()).toBe(4);
    fireEvent.click(screen.getByRole('button', { name: 'Построить сечение по шагам' }));
    expect(rows()).toBeGreaterThan(6);
    fireEvent.keyDown(window, { key: 'z', code: 'KeyZ', ctrlKey: true });
    expect(rows()).toBe(4);
  });

  it('угол между скрещивающимися — одной командой, одной отменой', () => {
    const enter = mount();
    enter('угол A1B B1D1');
    const rows = () => document.querySelectorAll('.stereo-step').length;
    expect(rows()).toBeGreaterThan(1);
    fireEvent.keyDown(window, { key: 'z', code: 'KeyZ', ctrlKey: true });
    expect(rows()).toBe(0);
  });

  it('доля больше единицы — подсказка про длину', () => {
    mount()('M на AA1 3');
    expect(document.body.textContent).toMatch(/AM = 3/);
  });

  it('поле длины у «Точки», выбор у «Сечения», «Удачный» ракурс', () => {
    mount();
    fireEvent.keyDown(window, { key: 'p', code: 'KeyP' });
    expect(screen.getByLabelText('Расстояние от конца отрезка')).toBeTruthy();
    fireEvent.keyDown(window, { key: 'c', code: 'KeyC' });
    fireEvent.click(screen.getByText('По шагам'));
    expect(document.body.textContent).toContain('отдельными шагами');
    fireEvent.click(screen.getByRole('button', { name: 'Удачный' }));
    expect(screen.queryByText('По условию')).toBeNull(); // без входа учителя ИИ не предлагаем
  });
});

describe('чертёж по условию', () => {
  const statement = 'В правильной четырёхугольной пирамиде SABCD сторона основания равна 4, а боковое ребро равно 6. SK : KA = 1 : 2.';
  const good = 'пирамида 4 4 2√7 S\nK на SA 1:2';
  const bad = 'пирамида 4 4 6 S\nK на AS 1:2\nцентр масс';

  it('ошибки движка и сверки уходят модели одним повтором', async () => {
    const request = vi.fn().mockResolvedValueOnce({ block: bad }).mockResolvedValueOnce({ block: good });
    const r = await draftStereo({ statement, request });
    expect(r.block.startsWith(good)).toBe(true);
    expect(r.block).toMatch(/\nвид -?\d+ -?\d+$/);
    const { errors, previous } = request.mock.calls[1][0];
    expect(previous).toBe(bad);
    expect(errors.join(' ')).toMatch(/центр масс.*SK : KA.*на чертеже 6,63/);
  });

  it('верный с первого раза — без повтора; сбой и ухудшение повтора не портят первый', async () => {
    const one = vi.fn().mockResolvedValue({ block: good });
    await draftStereo({ statement, request: one });
    expect(one).toHaveBeenCalledTimes(1);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fail = vi.fn().mockResolvedValueOnce({ block: bad }).mockRejectedValueOnce(new Error('сеть'));
    expect((await draftStereo({ statement, request: fail })).block).toContain('K на AS 1:2');
    const worse = vi.fn().mockResolvedValueOnce({ block: bad }).mockResolvedValueOnce({ block: 'а\nб\nв\nг' });
    expect((await draftStereo({ statement, request: worse })).block).toContain('K на AS 1:2');
    expect(await draftStereo({ statement, request: async () => ({ refuse: 'нет тела' }) })).toEqual({ refuse: 'нет тела' });
  });

  it('окно: показывает расхождение, правка текста его убирает, чертёж открывается', async () => {
    vi.spyOn(api, 'draftStereoBlock').mockResolvedValue({ block: 'пирамида 4 4 2√7 S\nK на AS 1:2' });
    const onLoad = vi.fn();
    render(<AntApp><StereoDraftModal open onClose={() => {}} statement={statement} onLoad={onLoad} /></AntApp>);
    fireEvent.click(screen.getByRole('button', { name: 'Начертить' }));
    await waitFor(() => expect(screen.getByText('Не сходится с условием')).toBeTruthy());
    fireEvent.change(screen.getByLabelText('Текст чертежа'), { target: { value: good } });
    expect(screen.queryByText('Не сходится с условием')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Открыть в редакторе' }));
    expect(onLoad.mock.calls[0][0].ops).toHaveLength(1);
  });

  it('окно: ошибка сервиса — словами', async () => {
    vi.spyOn(api, 'draftStereoBlock').mockRejectedValue(new Error('Чертёж по условию ещё не установлен на сервере'));
    render(<AntApp><StereoDraftModal open onClose={() => {}} statement={statement} onLoad={() => {}} /></AntApp>);
    fireEvent.click(screen.getByRole('button', { name: 'Начертить' }));
    await waitFor(() => expect(screen.getByText(/ещё не установлен/)).toBeTruthy());
  });
});

it('размер картинки — из viewBox', () => {
  expect(svgSize('<svg viewBox="-3.5 10.0 320.0 240.5">')).toEqual({ width: 320, height: 240.5 });
  expect(svgSize('<svg>')).toBeNull();
});
