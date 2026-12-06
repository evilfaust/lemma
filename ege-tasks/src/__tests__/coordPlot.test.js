import { describe, it, expect } from 'vitest';
import {
  parseCoordPlot, coordPlotSvg, coordPlotSvgFromSpec, compileExpr, plotToSpec, specToPlotState,
} from '../utils/coordPlot';
import { buildPlotSnippet } from '../components/shared/PlotModal';
import { measureMathSvg } from '../utils/mathSvgText';

const at = (src, x) => compileExpr(src).fn(x);

describe('compileExpr', () => {
  it('арифметика и приоритет операций', () => {
    expect(at('2+3*4', 0)).toBe(14);
    expect(at('(2+3)*4', 0)).toBe(20);
  });

  it('неявное умножение: 2x, 3(x+1)', () => {
    expect(at('2x', 3)).toBe(6);
    expect(at('3(x+1)', 2)).toBe(9);
  });

  it('степень правоассоциативна, унарный минус слабее степени', () => {
    expect(at('2^3^2', 0)).toBe(512);
    expect(at('-x^2', 3)).toBe(-9);
  });

  it('школьные функции', () => {
    expect(at('sqrt(x)', 9)).toBe(3);
    expect(at('abs(x)', -4)).toBe(4);
    expect(at('log(2,x)', 8)).toBe(3);
    expect(at('lg(x)', 100)).toBe(2);
  });

  it('десятичная запятая не мешает аргументам функции', () => {
    expect(at('0,5x', 4)).toBe(2);
    expect(at('log(2, x)', 4)).toBe(2);
  });

  it('снимает префикс «y =»', () => {
    expect(at('y = 3x + 3', 1)).toBe(6);
  });

  it('вне области определения — NaN (график рвётся)', () => {
    expect(Number.isNaN(at('sqrt(x-1)', 0))).toBe(true);
  });

  it('ошибки: неизвестная переменная и незакрытая скобка', () => {
    expect(compileExpr('z+1').error).toMatch(/Неизвестное обозначение/);
    expect(compileExpr('(x').error).toBeTruthy();
    expect(compileExpr('').error).toBeTruthy();
    expect(compileExpr('zzz(x)').error).toMatch(/Неизвестная функция/);
  });

  it('не выполняет посторонний код (нет eval)', () => {
    expect(compileExpr('process.exit(1)').error).toBeTruthy();
    expect(compileExpr('alert(1)').error).toBeTruthy();
  });
});

describe('parseCoordPlot', () => {
  it('окно, клетка и размер', () => {
    const m = parseCoordPlot('x -4 4\ny -3 5\ngrid 0.5\nsize 300');
    expect(m.xrange).toEqual([-4, 4]);
    expect(m.yrange).toEqual([-3, 5]);
    expect(m.grid).toBe(0.5);
    expect(m.width).toBe(300);
  });

  it('битое окно (min>=max) игнорируется', () => {
    expect(parseCoordPlot('x 4 -4').xrange).toEqual([-5, 5]);
  });

  it('grid off выключает клетку', () => {
    expect(parseCoordPlot('grid off').grid).toBe(0);
  });

  it('кривая с модификаторами', () => {
    const [c] = parseCoordPlot('f x^2-4 color orange from -2 to 2 dash').curves;
    expect(c.expr).toBe('x^2-4');
    expect(c.color).toBe('orange');
    expect([c.from, c.to]).toEqual([-2, 2]);
    expect(c.dash).toBe(true);
    expect(c.fn(3)).toBe(5);
  });

  it('вектор: подпись + 4 координаты', () => {
    const [v] = parseCoordPlot('vec a 1 4 3 1').vectors;
    expect(v).toMatchObject({ label: 'a', x1: 1, y1: 4, x2: 3, y2: 1, color: 'ink' });
  });

  it('вектор из двух чисел — из начала координат', () => {
    const [v] = parseCoordPlot('vec b 2 3 color blue').vectors;
    expect(v).toMatchObject({ label: 'b', x1: 0, y1: 0, x2: 2, y2: 3, color: 'blue' });
  });

  it('вектор без подписи', () => {
    const [v] = parseCoordPlot('vec 1 1 4 3').vectors;
    expect(v).toMatchObject({ label: '', x1: 1, y1: 1, x2: 4, y2: 3 });
  });

  it('точки, отрезки, подписи и засечки', () => {
    const m = parseCoordPlot('point 1 3 fill\npoint 2 0 open\nseg 0 0 2 3 dash\nlabel 2 3 A\nxtick -5\nytick 3 три');
    expect(m.points).toEqual([
      { x: 1, y: 3, style: 'fill', size: 'normal', color: 'ink' },
      { x: 2, y: 0, style: 'open', size: 'normal', color: 'ink' },
    ]);
    expect(m.segments[0]).toMatchObject({ x1: 0, y1: 0, x2: 2, y2: 3, dash: true });
    expect(m.labels[0]).toMatchObject({ x: 2, y: 3, text: 'A', at: 'ne', dist: 1 });
    expect(m.xticks).toEqual([{ v: -5, label: '−5', bold: false }]);
    expect(m.yticks).toEqual([{ v: 3, label: 'три', bold: false }]);
  });

  it('вид и размер точки: крестик, плюсик, мелкая и крупная', () => {
    const m = parseCoordPlot('point 1 1 cross\npoint 2 2 plus small\npoint 3 3 open big');
    expect(m.points.map((p) => [p.style, p.size])).toEqual([
      ['cross', 'normal'], ['plus', 'small'], ['open', 'big'],
    ]);
    const svg = coordPlotSvg(m);
    // Крестик и плюсик — линии, кружок остаётся <circle>; размер меняет радиус.
    expect((svg.match(/<path d="M[^"]*L[^"]*M[^"]*L/g) || []).length).toBe(2);
    expect(svg).toContain('r="4.6"');
  });

  it('частичный показ графика: границу можно задать с одной стороны', () => {
    expect(parseCoordPlot('f x from 0')).toMatchObject({ curves: [{ from: 0, to: undefined }] });
    expect(parseCoordPlot('f x to -1')).toMatchObject({ curves: [{ from: undefined, to: -1 }] });
    const both = parseCoordPlot('f x^2 from 3 to -1 color blue');
    expect(both.curves[0]).toMatchObject({ from: -1, to: 3, color: 'blue' });
  });

  it('односторонняя граница не выкусывается из текста подписи', () => {
    // «\to» в формуле — стрелка, а не команда «до»
    expect(parseCoordPlot('label 1 1 x \\to 5').labels[0].text).toBe('x \\to 5');
  });

  it('видимая часть графика переживает круг конструктора', () => {
    const spec = plotToSpec({
      view: { xrange: [-4, 4], yrange: [-4, 4] },
      curves: [{ expr: 'x^2-4', color: 'ink', from: '0', to: '' }],
    });
    expect(spec).toContain('f x^2-4 from 0');
    expect(specToPlotState(spec).curves[0]).toMatchObject({ from: '0', to: '' });
  });

  it('подпись: направление at + человеческие синонимы', () => {
    const m = parseCoordPlot('label 2 3 A at nw\nlabel 0 2 B at left\nlabel 1 1 C D');
    expect(m.labels[0]).toMatchObject({ text: 'A', at: 'nw' });
    expect(m.labels[1]).toMatchObject({ text: 'B', at: 'w' }); // left → w
    expect(m.labels[2]).toMatchObject({ text: 'C D', at: 'ne' }); // текст из двух слов цел
  });

  it('подпись: расстояние вторым словом модификатора', () => {
    const m = parseCoordPlot('label 0 2 A at nw 2,5\nlabel 1 1 B at s 99\nlabel 2 2 C 3');
    expect(m.labels[0]).toMatchObject({ text: 'A', at: 'nw', dist: 2.5 });
    expect(m.labels[1]).toMatchObject({ text: 'B', at: 's', dist: 5 }); // clamp
    expect(m.labels[2]).toMatchObject({ text: 'C 3', dist: 1 }); // число в тексте — не модификатор
  });

  it('inline-форма: «;» как разделитель команд', () => {
    const m = parseCoordPlot('x 0 6; y 0 5; vec a 1 4 3 1');
    expect(m.xrange).toEqual([0, 6]);
    expect(m.vectors.length).toBe(1);
  });

  it('комментарии и пустые строки пропускаются', () => {
    expect(parseCoordPlot('# коммент\n\nf x').curves.length).toBe(1);
  });

  it('буквы осей и отключение единичных отрезков', () => {
    const m = parseCoordPlot('axis t s\nunits off');
    expect([m.axisX, m.axisY]).toEqual(['t', 's']);
    expect(m.units).toBe(false);
  });
});

describe('coordPlotSvg', () => {
  it('клетка квадратная: одинаковый масштаб по осям', () => {
    const svg = coordPlotSvgFromSpec('x -5 5\ny -2 2', { width: 280 });
    const w = Number(/width="(\d+)"/.exec(svg)[1]);
    const h = Number(/height="(\d+)"/.exec(svg)[1]);
    // 10 клеток по X → 4 по Y; поля (18+14 и 12+18) прибавляются к сторонам
    const cellX = (w - 32) / 10;
    const cellY = (h - 30) / 4;
    expect(Math.abs(cellX - cellY)).toBeLessThan(0.3);
  });

  it('подпись засечки у нуля вытесняет букву «O»', () => {
    // обычный чертёж — «O» на месте
    expect(coordPlotSvgFromSpec('x -4 4\ny -4 4\nf x')).toContain('>O</text>');
    // засечка с подписью в нуле и в −1 встаёт ровно туда же, где стоит «O»
    expect(coordPlotSvgFromSpec('x -4 4\ny -4 4\nf x\nxtick -1 a')).not.toContain('>O</text>');
    expect(coordPlotSvgFromSpec('x -4 4\ny -4 4\nf x\nxtick 0 c')).not.toContain('>O</text>');
    // справа от нуля подпись «O» не задевает
    expect(coordPlotSvgFromSpec('x -4 4\ny -4 4\nf x\nxtick 2 b')).toContain('>O</text>');
    // у засечки без своей подписи печатается её координата — она мешает так же
    expect(coordPlotSvgFromSpec('x -4 4\ny -4 4\nf x\nxtick -1')).not.toContain('>O</text>');
  });

  it('без defs/marker/pattern и ссылок url(#…) — проходит DOMPurify', () => {
    const svg = coordPlotSvgFromSpec('f x^2\nvec a 1 1 3 3\npoint 1 1 fill');
    expect(svg).not.toMatch(/<defs|<marker|<pattern|url\(#/);
  });

  it('рисует график, вектор и точку', () => {
    const svg = coordPlotSvgFromSpec('f x^2-4 color orange\nvec a 1 1 3 3\npoint 2 0 fill');
    expect(svg).toContain('#c8772e');
    expect(svg).toMatch(/<path d="M[\d.,-]+ L/); // путь графика
    expect(svg).toContain('<circle');
  });

  it('проводит проекции от конца вектора к осям и не дублирует засечки', () => {
    const spec = [
      'size 232', 'grid off', 'units off', 'origin on',
      'vec a 1 1 -3 2 project', 'vec b 4 2 project', 'vec c 5 9 project', 'xtick -3 p',
    ].join('\n');
    const svg = coordPlotSvgFromSpec(spec);
    const projections = svg.match(/<line [^>]+stroke-dasharray="4 3"[^>]*>/g);
    expect(projections).toHaveLength(4);
    expect(projections[0]).toContain('x1="58" y1="112" x2="58" y2="72"');
    expect(projections[1]).toContain('x1="118" y1="72" x2="58" y2="72"');
    expect(svg.match(/>2<\/text>/g)).toHaveLength(1);
    expect(svg).toContain('>p</text>');
    expect(svg).not.toContain('>−</text>');
  });

  it('пропускает проекцию на ось вне окна и оставляет засечку конца на самой оси', () => {
    const svg = coordPlotSvgFromSpec('x 1 9\nunits off\nvec a 2 3 project\nvec b 4 0 project');
    expect(svg.match(/stroke-dasharray="4 3"/g)).toHaveLength(1);
    expect(svg).toContain('>2</text>');
    expect(svg).toContain('>4</text>');
    expect(svg).not.toContain('>3</text>');
  });

  it('проецирует только выбранные координаты начала и конца', () => {
    const spec = 'units off\nvec a -3 1 2 4 project x1 y2';
    const svg = coordPlotSvgFromSpec(spec);
    expect(svg.match(/stroke-dasharray="4 3"/g)).toHaveLength(2);
    expect(svg).toContain('>−3</text>');
    expect(svg).toContain('>4</text>');
    expect(svg).not.toContain('>1</text>');
    expect(svg).not.toContain('>2</text>');
    expect(plotToSpec(specToPlotState(spec))).toContain('vec a -3 1 2 4 project x1 y2');
  });

  it('совмещает выноски к одной отметке и оставляет дальнюю линию', () => {
    const spec = 'units off\nsize 232\nvec a 2 2 2 4 project x1 x2\nvec b 2 3 1 4 project x1';
    const svg = coordPlotSvgFromSpec(spec);
    const guides = svg.match(/<line [^>]+stroke-dasharray="4 3"[^>]*>/g);
    expect(guides).toHaveLength(1);
    expect(guides[0]).toContain('x1="158" y1="112" x2="158" y2="32"');
    expect(svg.match(/>2<\/text>/g)).toHaveLength(1);
  });

  it('сдвигает O выше оси, если рядом подписана отрицательная координата Y', () => {
    const spec = 'x -2 22\ny -3 10\ngrid off\nunits off\norigin on\nxtick 13\nvec 13 -1 10 8 project y1';
    const svg = coordPlotSvgFromSpec(spec);
    const captionY = (label) => Number(new RegExp(`<text[^>]* y="([\\d.]+)"[^>]*>${label}</text>`).exec(svg)[1]);
    expect(captionY('−1') - captionY('O')).toBeGreaterThan(11);
  });

  it('рисует сетку, вектор и углы при скрытых осях', () => {
    const spec = [
      'axes off', 'seg 0 0 2 0', 'vec 0 0 2 2 project',
      'angle 2 0 0 0 2 2 \\alpha', 'angle 2 0 0 0 0 2 color orange',
      'angle 0 0 0 0 0 2 invalid', 'xtick 2',
    ].join('\n');
    const svg = coordPlotSvgFromSpec(spec);
    expect(svg).toContain('#d6dae0');
    expect(svg).toMatch(/<path d="M[^"]+ A[^"]+" fill="none"/);
    expect(svg).toMatch(/<path d="M[^"]+ L[^"]+ L[^"]+" fill="none" stroke="#c8772e"/);
    expect(svg).toContain('>α</text>');
    expect(svg).not.toMatch(/>O<\/text>|>x<\/text>|>y<\/text>|>2<\/text>|stroke-dasharray/);
    const state = specToPlotState(spec);
    expect(state.view.axes).toBe(false);
    expect(specToPlotState(plotToSpec(state))).toEqual(state);
  });

  it('учитывает origin отдельно, сохраняя поведение старых блоков с units off', () => {
    expect(coordPlotSvgFromSpec('units off')).not.toContain('>O</text>');
    expect(coordPlotSvgFromSpec('units off\norigin on')).toContain('>O</text>');
    const svg = coordPlotSvgFromSpec('origin off');
    expect(svg).not.toContain('>O</text>');
    expect(svg.match(/>1<\/text>/g)).toHaveLength(2);
  });

  it('высота ограничена maxHeight (узкая колонка печати)', () => {
    const svg = coordPlotSvgFromSpec('x -2 2\ny -20 20', { width: 280, maxHeight: 200 });
    expect(Number(/height="(\d+)"/.exec(svg)[1])).toBeLessThanOrEqual(200);
  });

  it('экранирует подписи (без инъекции разметки)', () => {
    // Подпись раскладывается по глифам, поэтому «<b>» приезжает не одним
    // куском — важно, что угловые скобки экранированы и тега в разметке нет.
    const svg = coordPlotSvgFromSpec('axis <b>x</b> y');
    expect(svg).not.toContain('<b>');
    expect(svg).not.toContain('</b>');
    expect(svg).toContain('&lt;');
    expect(svg).toContain('&gt;');
  });

  it('разрыв в точке асимптоты: путь состоит из двух кусков', () => {
    const svg = coordPlotSvgFromSpec('x -5 5\ny -5 5\nf 1/x');
    const d = /<path d="(M[^"]+)" fill="none"/.exec(svg)[1];
    expect((d.match(/M/g) || []).length).toBe(2);
  });

  it('подпись точки сдвигается по направлению at', () => {
    // Выключки text-anchor у подписи больше нет: формула складывается из
    // нескольких <text>, поэтому её левый край считается по ширине.
    const w = measureMathSvg('A', { size: 12 }).width;
    const at = (dir) => {
      const svg = coordPlotSvgFromSpec(`point 0 2 fill\nlabel 0 2 A${dir ? ` at ${dir}` : ''}`);
      const tag = /<text[^>]*>A<\/text>/.exec(svg)[0];
      return {
        x: Number(/ x="([-\d.]+)"/.exec(tag)[1]),
        y: Number(/ y="([-\d.]+)"/.exec(tag)[1]),
        cx: Number(/<circle cx="([-\d.]+)"/.exec(svg)[1]),
      };
    };
    const base = at(null); // по умолчанию — справа сверху
    expect(at('ne')).toEqual(base);
    expect(base.x).toBeGreaterThan(base.cx); // справа от точки

    const left = at('w');
    expect(left.x).toBeLessThan(base.x);
    expect(left.x + w).toBeLessThanOrEqual(left.cx); // целиком слева от точки

    const below = at('s');
    expect(below.y).toBeGreaterThan(base.y);
    expect(Math.abs(below.x + w / 2 - below.cx)).toBeLessThan(0.5); // по центру

    // расстояние тянет сдвиг, но не сбивает выравнивание по высоте строки
    const near = at('w');
    const far = at('w 3');
    expect(base.x - far.x).toBeGreaterThan(base.x - near.x);
    expect(far.y).toBe(near.y);
  });

  it('подписи набираются формулами (индексы, дроби, корни)', () => {
    const svg = coordPlotSvgFromSpec([
      'x -3 3',
      'y -3 3',
      'label 1 1 M_1',
      'label -2 2 \\frac{\\pi}{2}',
      'xtick 2 \\sqrt{2}',
    ].join('\n'));
    expect(svg).toContain('>M</text>');
    expect(svg).toContain('>1</text>'); // индекс отдельным фрагментом
    expect(svg).toContain('>π</text>');
    expect(svg).toContain('KaTeX_Math'); // переменная — курсивом матшрифта
    expect(svg).toContain('<path'); // знак корня у засечки
  });

  it('флаг bold делает подпись жирной, но слово в тексте не съедается', () => {
    const m = parseCoordPlot([
      'label 1 1 x_1 bold',
      'label 2 2 bold text',
      'label 0 0 bold',
      'xtick 3 bold',
      'ytick 1 всего bold',
      'vec a 0 0 2 2 bold',
    ].join('\n'));
    expect(m.labels[0]).toMatchObject({ text: 'x_1', bold: true });
    expect(m.labels[1]).toMatchObject({ text: 'bold text', bold: false });
    expect(m.labels[2]).toMatchObject({ text: 'bold', bold: false });
    expect(m.xticks[0]).toMatchObject({ v: 3, label: '3', bold: true });
    expect(m.yticks[0]).toMatchObject({ v: 1, label: 'всего', bold: true });
    expect(m.vectors[0]).toMatchObject({ label: 'a', bold: true });

    const svg = coordPlotSvg(parseCoordPlot('x -3 3\ny -3 3\nlabel 1 1 A bold'));
    expect(/<text[^>]*font-weight="bold"[^>]*>A<\/text>/.test(svg)).toBe(true);
  });

  it('жирность переживает круг «конструктор → DSL → конструктор»', () => {
    const spec = plotToSpec({
      view: { xrange: [-3, 3], yrange: [-3, 3] },
      points: [{
        x: 1, y: 1, filled: true, label: 'M_1', labelAt: 'ne', labelDist: 1, labelBold: true,
      }],
      labels: [{ x: 0, y: 2, text: '\\sqrt{2}', at: 'nw', dist: 1, bold: false }],
      vectors: [{ label: 'a', x1: 0, y1: 0, x2: 2, y2: 2, bold: true }],
    });
    const st = specToPlotState(spec);
    expect(st.points[0]).toMatchObject({ label: 'M_1', labelBold: true });
    expect(st.labels[0]).toMatchObject({ text: '\\sqrt{2}', bold: false });
    expect(st.vectors[0]).toMatchObject({ label: 'a', bold: true });
  });

  it('пустая модель всё равно даёт валидный svg с осями', () => {
    const svg = coordPlotSvg(parseCoordPlot(''));
    expect(svg.startsWith('<svg')).toBe(true);
    expect(svg).toContain('</svg>');
  });
});

describe('plotToSpec / buildPlotSnippet', () => {
  it('сериализует окно, кривые и векторы', () => {
    const spec = plotToSpec({
      view: { xrange: [-4, 4], yrange: [-3, 5], grid: 1, axisX: 'x', axisY: 'y', units: true },
      curves: [{ expr: 'x^2-4', color: 'orange', from: '', to: '' }],
      vectors: [{ label: 'a', x1: 1, y1: 4, x2: 3, y2: 1, color: 'ink', side: 'left' }],
      points: [{ x: 2, y: 0, style: 'open', label: 'A' }],
    });
    expect(spec).toContain('x -4 4');
    expect(spec).toContain('y -3 5');
    expect(spec).toContain('f x^2-4 color orange');
    expect(spec).toContain('vec a 1 4 3 1');
    expect(spec).toContain('point 2 0 open');
    expect(spec).toContain('label 2 0 A');
    expect(spec).not.toContain(' at '); // направление по умолчанию не засоряет DSL
    expect(spec).not.toContain('grid');
  });

  it('round-trip: сериализация → разбор даёт ту же картинку', () => {
    const state = {
      view: { xrange: [0, 6], yrange: [0, 5], grid: 1 },
      vectors: [{ label: 'a', x1: 1, y1: 4, x2: 3, y2: 1, color: 'blue', side: 'right' }],
    };
    const m = parseCoordPlot(plotToSpec(state));
    expect(m.xrange).toEqual([0, 6]);
    expect(m.vectors[0]).toMatchObject({ label: 'a', x1: 1, y1: 4, x2: 3, y2: 1, color: 'blue', side: 'right' });
  });

  it('направление подписи точки переживает round-trip', () => {
    const state = {
      view: { xrange: [-5, 5], yrange: [-5, 5] },
      points: [{ x: 0, y: 2, filled: true, label: 'A', labelAt: 'sw' }],
    };
    const spec = plotToSpec(state);
    expect(spec).toContain('label 0 2 A at sw');
    expect(plotToSpec({
      ...state,
      points: [{ ...state.points[0], labelAt: 'ne', labelDist: 2.5 }],
    })).toContain('label 0 2 A at ne 2.5'); // дальний отступ пишется и для направления по умолчанию
    expect(parseCoordPlot(spec).labels[0]).toMatchObject({ text: 'A', at: 'sw' });
  });

  it('specToPlotState: подпись приклеивается к своей точке', () => {
    const st = specToPlotState('point 0 2 open color blue\nlabel 0 2 A at w 1,5\nlabel 3 3 сбоку');
    expect(st.points[0]).toMatchObject({
      x: 0, y: 2, style: 'open', size: 'normal', color: 'blue', label: 'A', labelAt: 'w', labelDist: 1.5,
    });
    expect(st.labels).toHaveLength(1); // свободная подпись остаётся отдельной
    expect(st.labels[0]).toMatchObject({ x: 3, y: 3, text: 'сбоку' });
  });

  it('правка чертежа ничего не теряет: spec → состояние → spec', () => {
    const spec = [
      '# заметка автора',
      'x -6 6',
      'y -4 4',
      'grid 0.5',
      'axis t s',
      'units off',
      'size 300',
      'f 2-2x color blue from -1 to 3 dash',
      'vec a 0 0 3 2 color red side right',
      'point 0 2 fill',
      'label 0 2 A at nw',
      'seg 0 0 2 3 dash',
      'xtick -5',
      'ytick 3 три',
    ].join('\n');
    const back = plotToSpec(specToPlotState(spec));
    // порядок команд может измениться — сравниваем построчно как множество
    expect(back.split('\n').sort()).toEqual(spec.split('\n').sort());
    // и, главное, картинка та же
    expect(coordPlotSvgFromSpec(back)).toBe(coordPlotSvgFromSpec(spec));
  });

  it('без `size` в блоке правка его не дописывает', () => {
    expect(plotToSpec(specToPlotState('x -5 5\nf x'))).not.toContain('size');
  });

  it('настройки проекций и начала координат сохраняются при повторном редактировании', () => {
    const input = 'units off\norigin on\nvec a 2 3 bold project\nvec project 2 4';
    const state = specToPlotState(input);
    expect(state.vectors[1]).toMatchObject({ label: 'project', projections: [] });
    state.vectors[0].x2 = 4;
    const spec = plotToSpec(state);
    expect(spec).toContain('units off\norigin on\nvec a 0 0 4 3 project bold');
    expect(specToPlotState(spec)).toEqual(state);
    expect(coordPlotSvgFromSpec(spec)).toContain('>4</text>');
    expect(coordPlotSvgFromSpec(spec)).not.toContain('>2</text>');
  });

  it('сниппеты: блок и inline', () => {
    expect(buildPlotSnippet('x 0 2\nf x', 'block')).toBe('\n```plot\nx 0 2\nf x\n```\n');
    expect(buildPlotSnippet('x 0 2\nf x', 'inline')).toBe('`plot: x 0 2; f x`');
  });
});
