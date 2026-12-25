import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { App as AntApp } from 'antd';
import StereoEditor from '../components/stereo/StereoEditor';
import {
  COMMAND_HELP, KEY_HELP, DSL_HELP, TOOLS, parseCommand, evaluateScene,
} from '../utils/stereo';
import { parseStereoBlock } from '../utils/stereo/dsl';

// Сцена, на которой справка «живёт»: есть P на AA1, прямая через P ∥ AB,
// перпендикуляр к основанию, восставленный из A, и перпендикуляр к AC из
// её середины M в плоскости основания, сечение через M перпендикулярно BD1,
// плоскость-лист α, оси координат из A.
const scene = {
  body: { kind: 'cube', a: 4 },
  ops: [
    { id: 'p', type: 'pointOnLine', name: 'P', ref: ['A', 'A1'], t: 0.3 },
    { id: 'par', type: 'parallel', through: 'P', ref: ['A', 'B'] },
    { id: 'perp', type: 'perp', from: 'A', plane: ['A', 'B', 'C'] },
    { id: 'm', type: 'pointOnLine', name: 'M', ref: ['A', 'C'], t: 0.5 },
    { id: 'perpIn', type: 'perp', from: 'M', ref: ['A', 'C'], within: ['A', 'B', 'C'] },
    { id: 'pp', type: 'perpPlane', from: 'M', ref: ['B', 'D1'], style: 'section' },
    { id: 'sh', type: 'sheet', label: 'α', z: 0 },
    { id: 'ax', type: 'axes', center: 'A', pts: ['B', 'D', 'A1'] },
  ],
};

describe('справка стереоредактора — сторож', () => {
  it('каждая команда из справки разбирается', () => {
    const m = evaluateScene(scene);
    const all = COMMAND_HELP.flatMap((s) => s.items);
    expect(all.length).toBeGreaterThan(20);
    for (const { cmd } of all) {
      const r = parseCommand(cmd, m);
      expect({ cmd, error: r.error }).toEqual({ cmd, error: undefined });
    }
  });

  it('каждая строка блока ```stereo из справки читается без ошибок', () => {
    for (const { line } of DSL_HELP) {
      const isBody = /^(куб|параллелепипед|призма|пирамида|тетраэдр|октаэдр|многогранник|ступенчат|пространство|цилиндр|конус|шар|наклонн|усеч[её]нн|правильн|произвольн)/.test(line);
      const blocksLine = /^вершины \S+\(/.test(line);
      const r = parseStereoBlock(isBody ? line : blocksLine ? `ступенчатый многогранник (0 0 0 4 3 1) (0 0 1 2 3 2)\n${line}` : /^и /.test(line) ? `куб 4 каркас\n${line}` : `куб 4\n${line}`);
      expect({ line, errors: r.errors }).toEqual({ line, errors: [] });
    }
  });

  it('буквы инструментов в справке совпадают с горячими клавишами', () => {
    const row = KEY_HELP.flatMap((s) => s.items).find((r) => r.keys === 'Буква инструмента');
    const letters = row.what.match(/\(([^)]+)\)/)[1].split(/,\s*/);
    expect(letters).toEqual(TOOLS.map((t) => t.hot));
  });
});

describe('справка в редакторе', () => {
  it('кнопка «?» открывает, клик по команде вставляет её в строку', async () => {
    localStorage.clear();
    render(<AntApp><StereoEditor /></AntApp>);
    fireEvent.click(screen.getByLabelText('Справка по командам'));
    const dlg = await screen.findByRole('dialog');
    expect(within(dlg).getByText('Справка: стереочертежи')).toBeTruthy();
    fireEvent.click(within(dlg).getByText('середина AC1'));
    expect(screen.getByLabelText('Строка команд').value).toBe('середина AC1');
  });

  it('клавиша «?» тоже открывает', async () => {
    localStorage.clear();
    render(<AntApp><StereoEditor /></AntApp>);
    fireEvent.keyDown(window, { key: '?', code: 'Slash', shiftKey: true });
    expect(await screen.findByText('Справка: стереочертежи')).toBeTruthy();
  });
});
