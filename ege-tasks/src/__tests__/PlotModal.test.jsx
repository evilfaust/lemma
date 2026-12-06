import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { App } from 'antd';
import PlotModal from '../components/shared/PlotModal';

const wrapper = ({ children }) => <App>{children}</App>;

function open(props = {}) {
  const onInsert = vi.fn();
  render(<PlotModal open onCancel={() => {}} onInsert={onInsert} {...props} />, { wrapper });
  return onInsert;
}

describe('PlotModal', () => {
  it('режим «график»: рисует превью и вставляет блок ```plot', () => {
    const onInsert = open({ kind: 'function' });
    // «График функции» — и заголовок модала, и пункт переключателя
    expect(screen.getAllByText('График функции').length).toBeGreaterThan(0);
    // живое превью — inline-svg координатной плоскости
    expect(document.querySelector('svg.coordplot-svg')).toBeTruthy();

    fireEvent.click(screen.getByText('Вставить'));
    expect(onInsert).toHaveBeenCalledTimes(1);
    const snippet = onInsert.mock.calls[0][0];
    expect(snippet).toContain('```plot');
    expect(snippet).toContain('f x^2-4');
  });

  it('шаблон добавляет вторую кривую', () => {
    const onInsert = open({ kind: 'function' });
    fireEvent.click(screen.getByText('Гипербола'));
    fireEvent.click(screen.getByText('Вставить'));
    expect(onInsert.mock.calls[0][0]).toContain('f 2/x');
  });

  it('битая формула показывает ошибку и не роняет превью', () => {
    open({ kind: 'function' });
    const input = screen.getByDisplayValue('x^2-4');
    fireEvent.change(input, { target: { value: 'x^^' } });
    expect(screen.getByText(/Лишний символ|Ожидалось|Выражение оборвалось/)).toBeInTheDocument();
    expect(document.querySelector('svg.coordplot-svg')).toBeTruthy();
  });

  it('режим «векторы»: вставляет команду vec', () => {
    const onInsert = open({ kind: 'vectors' });
    expect(screen.getByText('Векторы на плоскости')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Вставить'));
    expect(onInsert.mock.calls[0][0]).toContain('vec a 0 0 3 2');
  });

  it('выключает сетку отдельно от осей, возвращает прежний шаг и сохраняет grid off', () => {
    const onInsert = open({ kind: 'vectors', initialSpec: 'grid 2\nvec a 0 0 3 2' });
    const checkbox = screen.getByRole('checkbox', { name: 'Сетка' });
    const grid = () => document.querySelector('svg.coordplot-svg line[stroke="#d6dae0"]');
    expect(checkbox).toBeChecked();
    expect(grid()).toBeInTheDocument();

    fireEvent.click(checkbox);
    expect(grid()).toBeNull();
    expect(screen.getByRole('checkbox', { name: 'Оси', exact: true })).toBeChecked();
    fireEvent.click(checkbox);
    expect(screen.getByRole('spinbutton', { name: 'Шаг сетки' })).toHaveAttribute('aria-valuenow', '2');
    expect(grid()).toBeInTheDocument();

    fireEvent.click(checkbox);
    fireEvent.click(screen.getByText('Сохранить'));
    expect(onInsert.mock.calls[0][0]).toContain('grid off\n');
  });

  it('дорисовывает проекции начала и конца у обоих векторов из П2-033', () => {
    const onInsert = open({
      kind: 'vectors',
      initialSpec: 'x -1 11\ny -1 11\ngrid 2\nvec a 2 4 4 10 color orange project\nvec b 2 2 10 6 color blue project',
    });
    for (const name of ['X конца', 'Y конца']) {
      screen.getAllByRole('checkbox', { name }).forEach((box) => expect(box).toBeChecked());
    }
    for (const name of ['X начала', 'Y начала']) {
      screen.getAllByRole('checkbox', { name }).forEach((box) => fireEvent.click(box));
    }
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Шаг сетки' }), { target: { value: '0' } });
    expect(screen.getByRole('checkbox', { name: 'Сетка' })).not.toBeChecked();
    fireEvent.click(screen.getByRole('switch', { name: 'Единичные отметки' }));
    expect(screen.getByRole('switch', { name: 'Начало координат O' })).toBeChecked();

    const svg = document.querySelector('svg.coordplot-svg');
    expect(svg.querySelectorAll('line[stroke-dasharray]').length).toBe(7);
    expect(svg.querySelector('line[stroke="#d6dae0"]')).toBeNull();
    const texts = Array.from(svg.querySelectorAll('text'), (node) => node.textContent);
    expect(texts).toEqual(expect.arrayContaining(['O', '2', '4', '6']));
    expect(svg.textContent.match(/10/g)).toHaveLength(2);
    expect(texts.filter((text) => text === '2')).toHaveLength(2);
    fireEvent.click(screen.getByText('Сохранить'));
    expect(onInsert.mock.calls[0][0]).toContain([
      'grid off', 'units off', 'origin on',
      'vec a 2 4 4 10 color orange project x1 y1 x2 y2', 'vec b 2 2 10 6 color blue project x1 y1 x2 y2',
    ].join('\n'));
  });

  it('в режиме векторов редактирует отрезок, отметку оси и угол', () => {
    const onInsert = open({ kind: 'vectors', initialSpec: 'vec a 0 0 3 2\nxtick 2' });
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Координата отметки на X' }), { target: { value: '3' } });
    fireEvent.click(screen.getByRole('button', { name: 'Отрезок', exact: true }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Пунктир' }));
    fireEvent.click(screen.getByRole('button', { name: 'Угол', exact: true }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Подпись угла' }), { target: { value: '90°' } });
    fireEvent.click(screen.getByRole('checkbox', { name: 'Оси', exact: true }));
    expect(document.querySelector('svg.coordplot-svg').textContent).not.toContain('O');
    fireEvent.click(screen.getByText('Сохранить'));
    const snippet = onInsert.mock.calls[0][0];
    expect(snippet).toContain('axes off');
    expect(snippet).toContain('seg 0 0 2 0 dash');
    expect(snippet).toContain('angle 2 0 0 0 0 2 90°');
    expect(snippet).toContain('xtick 3\n');
  });

  it('правка: открывается на готовой спеке и возвращает её же', () => {
    const spec = 'x -5 5\ny -5 5\nf 2-2x\npoint 0 2 fill\nlabel 0 2 A at nw';
    const onInsert = open({ kind: 'function', initialSpec: spec });
    expect(screen.getByText('Правка: График функции')).toBeInTheDocument();
    // поля подняты из DSL, а не дефолтные
    expect(screen.getByDisplayValue('2-2x')).toBeInTheDocument();
    expect(screen.getByDisplayValue('A')).toBeInTheDocument();
    expect(screen.queryByDisplayValue('x^2-4')).toBeNull();

    fireEvent.click(screen.getByText('Сохранить'));
    const snippet = onInsert.mock.calls[0][0];
    expect(snippet).toContain('label 0 2 A at nw');
    expect(snippet).toContain('f 2-2x');
    expect(snippet).not.toContain('vec '); // дефолтный вектор не приезжает
  });

  it('правка: смена направления подписи попадает в спеку', () => {
    const onInsert = open({ kind: 'function', initialSpec: 'x -5 5\npoint 0 2 fill\nlabel 0 2 A' });
    fireEvent.mouseDown(screen.getByTitle('↗ вправо-вверх'));
    fireEvent.click(screen.getByText('↓ вниз'));
    fireEvent.click(screen.getByText('Сохранить'));
    expect(onInsert.mock.calls[0][0]).toContain('label 0 2 A at s');
  });

  it('правка: вид и размер точки попадают в спеку', () => {
    const onInsert = open({ kind: 'function', initialSpec: 'x -5 5\npoint 0 2 fill' });
    fireEvent.mouseDown(screen.getByTitle('● закрашенная'));
    fireEvent.click(screen.getByText('✕ крестик'));
    fireEvent.mouseDown(screen.getByTitle('обычная'));
    fireEvent.click(screen.getByText('мелкая'));
    fireEvent.click(screen.getByText('Сохранить'));
    expect(onInsert.mock.calls[0][0]).toContain('point 0 2 cross small');
  });

  it('«ещё кусок» копирует формулу другим цветом — для раскраски по промежуткам', () => {
    const onInsert = open({ kind: 'function' });
    fireEvent.click(document.querySelector('.anticon-copy').closest('button'));
    // Поля границ идут парами «от / до» по строкам: первому куску — правая
    // половина параболы, второй остаётся на всём окне, но своим цветом.
    const edges = screen.getAllByPlaceholderText('—');
    fireEvent.change(edges[0], { target: { value: '0' } });
    fireEvent.click(screen.getByText('Вставить'));
    const snippet = onInsert.mock.calls[0][0];
    expect(snippet).toContain('f x^2-4 from 0');
    expect(snippet).toMatch(/f x\^2-4 color \w+/); // второй кусок — своим цветом
  });

  it('inline-формат отдаёт код-спан для ячейки таблицы', () => {
    const onInsert = open({ kind: 'function', defaultFormat: 'inline' });
    fireEvent.click(screen.getByText('Вставить'));
    const snippet = onInsert.mock.calls[0][0];
    expect(snippet.startsWith('`plot:')).toBe(true);
    expect(snippet).not.toContain('\n');
  });
});
