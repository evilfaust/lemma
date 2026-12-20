import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { App } from 'antd';
import WorkSideBySidePrint from '../components/worksheet/WorkSideBySidePrint';
import WorkPrintPreview from '../components/worksheet/WorkPrintPreview';
import { sidePages, sidePagesHint, stripDrawingHeights, planimOfStatement } from '../utils/workSideLayout';

const tasks = [
  { id: 'a', statement_md: 'Вычислите:\n\n$125^{\\tfrac23}$.', answer: '25' },
  { id: 'b', statement_md: 'Решите неравенство:\n\n$5^x>625$.', answer: '(4;+∞)' },
];
const variants = [2, 4, 7].map(number => ({ number, tasks }));
const open = (props = {}) => render(<WorkSideBySidePrint variants={variants} title="Устный счёт" {...props} />);

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe('Работы: два варианта рядом на A4', () => {
  it('не зацикливает подгонку из-за выступающей экранной кнопки правки', () => {
    let measures = 0;
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function () { return this.classList.contains('work-side-area') ? 1058 : 0; });
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function () {
      if (!this.classList.contains('work-side-content')) return 0;
      measures += 1;
      return 800;
    });
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(344);
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function () {
      return this.classList.contains('work-side-content') ? Math.round(parseFloat(this.style.width) * 96 / 25.4) : 344;
    });
    // У .ps-task-controls right:-2mm: общий scrollWidth всегда шире условия.
    vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockImplementation(function () {
      return this.offsetWidth + (this.classList.contains('work-side-content') ? 8 : 0);
    });
    let view;
    expect(() => { view = open({ variants: [{ number: 1, tasks }], onEditTask: () => {}, showAnswersPage: false }); }).not.toThrow();
    expect([...view.container.querySelectorAll('[data-fit-scale]')].every(e => e.dataset.fitScale === '1')).toBe(true);
    expect(measures).toBeLessThan(20);
  });

  it('показывает ФИО, класс и дату независимо, не оставляя пустую строку шапки', () => {
    const { container, rerender } = open({ showName: false, showClass: true, showDate: false, showAnswersPage: false });
    const column = () => container.querySelector('[data-variant="2"]');
    expect(column().textContent).not.toContain('ФИО:');
    expect(column().textContent).toContain('Класс:');
    expect(column().textContent).not.toContain('Дата:');
    rerender(<WorkSideBySidePrint variants={variants} title="Устный счёт" showName showClass={false} showDate={false} showAnswersPage={false} />);
    expect(column().textContent).toContain('ФИО:');
    expect(column().querySelector('.work-side-info')).toBeNull();
    rerender(<WorkSideBySidePrint variants={variants} title="Устный счёт" showName={false} showClass={false} showDate showAnswersPage={false} />);
    expect(column().textContent).toContain('Дата:');
    expect(column().textContent).not.toContain('Класс:');
    expect(column().textContent).not.toContain('ФИО:');
  });

  it('переносит прежнее выключение шапки в отдельные поля и сохраняет интервал после открытия', () => {
    localStorage.setItem('workPrint.v2', JSON.stringify({ printLayout: 'side', showStudentInfo: false, sideLineSpacing: 1.5 }));
    const props = { work: { title: 'Показательная функция' }, variants, onClose: () => {}, loadStatementImages: false };
    const { container, unmount } = render(<App><WorkPrintPreview {...props} /></App>);
    expect(screen.getByRole('switch', { name: 'Поле ФИО' })).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByRole('switch', { name: 'Поле класса' })).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByRole('switch', { name: 'Поле даты' })).toHaveAttribute('aria-checked', 'false');
    expect(container.querySelector('.work-side-root').style.getPropertyValue('--sheet-line-scale')).toBe('1.5');
    fireEvent.click(screen.getByRole('switch', { name: 'Поле даты' }));
    fireEvent.click(screen.getByRole('switch', { name: 'Разделять примеры' }));
    unmount();
    const next = render(<App><WorkPrintPreview {...props} /></App>);
    expect(next.container.querySelector('.work-side-column').textContent).toContain('Дата:');
    expect(next.container.querySelector('.work-side-column').textContent).not.toContain('ФИО:');
    expect(next.container.querySelector('.work-side-root--separators')).toBeNull();
    expect(next.container.querySelector('.work-side-root').style.getPropertyValue('--sheet-line-scale')).toBe('1.5');
  });

  it('повторяет нечётный набор полностью, сохраняя номера и одинаковый тираж вариантов', () => {
    const { container } = open();
    const pages = container.querySelectorAll('.work-side-page');
    expect(pages).toHaveLength(3);
    expect([...pages[0].querySelectorAll('[data-variant]')].map(e => e.dataset.variant)).toEqual(['2','4']);
    expect([...pages[1].querySelectorAll('[data-variant]')].map(e => e.dataset.variant)).toEqual(['7','2']);
    expect([...pages[2].querySelectorAll('[data-variant]')].map(e => e.dataset.variant)).toEqual(['4','7']);
    expect(container.querySelector('.work-side-column--blank')).toBeNull();
    expect(container.querySelectorAll('.ps-key-block')).toHaveLength(3);
    expect(container.querySelector('.ps-page--key')).not.toBeNull();
  });

  it('один вариант занимает обе половины, сохраняя номер и один блок ответов', () => {
    const { container } = open({ variants: [{ tasks }] });
    expect(container.querySelectorAll('.work-side-page')).toHaveLength(1);
    expect([...container.querySelectorAll('[data-variant]')].map(e => e.dataset.variant)).toEqual(['1','1']);
    expect(container.querySelectorAll('.ps-key-block')).toHaveLength(1);
  });

  it('чётный набор печатает один раз, без дополнительных копий', () => {
    const { container } = open({ variants: [1,2,3,4].map(number => ({ number, tasks })) });
    expect(container.querySelectorAll('.work-side-page')).toHaveLength(2);
    expect([...container.querySelectorAll('[data-variant]')].map(e => e.dataset.variant)).toEqual(['1','2','3','4']);
  });

  it('печатает все 22 задания каждого варианта, а ответы размещает только в отдельном ключе', () => {
    const long = Array.from({ length: 22 }, (_, i) => ({ id: `t${i}`, statement_md: `$2^{${i}}$.`, answer: 'секретный ответ' }));
    const { container } = open({ variants: [{ number: 1, tasks: long }, { number: 2, tasks: long }] });
    const student = container.querySelector('.work-side-page');
    expect(student.querySelectorAll('.ps-task')).toHaveLength(44);
    expect(student.textContent).not.toContain('секретный ответ');
    expect(container.querySelector('.ps-page--key').textContent).toContain('секретный ответ');
  });

  it('скрывает только вступления в печатной копии и сохраняет знаки неравенства', () => {
    const before = JSON.stringify(variants);
    const { container, rerender } = open({ showAnswersPage: false });
    const column = () => container.querySelector('[data-variant="2"]');
    expect(column().textContent).not.toContain('Вычислите');
    expect(column().textContent).not.toContain('Решите неравенство');
    expect(column().querySelectorAll('.katex')).toHaveLength(2);
    expect(column().textContent).toContain('>');
    expect(JSON.stringify(variants)).toBe(before);
    rerender(<WorkSideBySidePrint variants={variants} title="Устный счёт" hideTaskPrefixes={false} showAnswersPage={false} />);
    expect(column().textContent).toContain('Решите неравенство');
  });

  it('сохраняет рисунки и таблицы, а кнопка правки передаёт исходную задачу', () => {
    const onEditTask = vi.fn();
    const t = { id: 'figure', statement_md: 'Рисунок:\n\n```planim\nтреугольник ABC 5 6 7\n```\n\n| А | Б |\n| --- | --- |\n| 1 | 2 |', answer: '1' };
    const { container } = open({ variants: [{ number: 3, tasks: [t] }], onEditTask, showAnswersPage: false });
    const col = container.querySelector('[data-variant="3"]');
    expect(col.querySelector('svg')).not.toBeNull();
    expect(col.querySelector('table')).not.toBeNull();
    fireEvent.click(within(col).getByRole('button', { name: 'edit' }));
    expect(onEditTask.mock.calls[0][0]).toMatchObject({ id: 'figure', statement_md: t.statement_md });
  });

  it('подгоняет переполненный вариант по измеренной высоте, не удаляя задания', () => {
    let height = 1500;
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function () { return this.classList.contains('work-side-area') ? 1000 : 0; });
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function () { return this.classList.contains('work-side-content') ? height : 0; });
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(340);
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(340);
    vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(340);
    const { container, rerender } = open({ showAnswersPage: false });
    const scale = Number(container.querySelector('[data-fit-scale]').dataset.fitScale);
    expect(scale).toBe(0.665);
    expect(parseFloat(container.querySelector('.work-side-content').style.width) * scale).toBeCloseTo(91);
    expect(container.querySelectorAll('.ps-task')).toHaveLength(12);
    height = 800;
    rerender(<WorkSideBySidePrint variants={variants} title="Устный счёт" lineSpacing={0.75} showAnswersPage={false} />);
    expect(container.querySelector('[data-fit-scale]').dataset.fitScale).toBe('1');
  });

  it('останавливает повторные замеры при несходящемся переполнении печатного текста', () => {
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(1058);
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(800);
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(344);
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function () {
      return this.classList.contains('work-side-content') ? Math.round(parseFloat(this.style.width) * 96 / 25.4) : 344;
    });
    // Даже при повторяющемся переполнении вложенного текста React не падает.
    vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(352);
    let view;
    expect(() => { view = open({ variants: [{ tasks }], showAnswersPage: false }); }).not.toThrow();
    const scales = [...view.container.querySelectorAll('[data-fit-scale]')].map(e => Number(e.dataset.fitScale));
    expect(scales.every(scale => scale > 0.7 && scale < 1)).toBe(true);
  });

  it('позволяет выбрать режим в печати работ и запоминает выбор, сохраняя настройки обычного листа', () => {
    localStorage.setItem('workPrint.v2', JSON.stringify({ columns: 2, fontScale: 1.2, tasksPerPage: 5 }));
    const props = { work: { title: 'Показательная функция', class: 10 }, variants, onClose: () => {}, loadStatementImages: false };
    const { container, unmount } = render(<App><WorkPrintPreview {...props} /></App>);
    fireEvent.click(screen.getByText('Вертикальные полосы'));
    expect(container.querySelectorAll('.work-side-page')).toHaveLength(3);
    expect(screen.queryByText('Оформление')).toBeNull();
    const saved = JSON.parse(localStorage.getItem('workPrint.v2'));
    expect(saved).toMatchObject({ printLayout: 'side', columns: 2, fontScale: 1.2, tasksPerPage: 5 });
    unmount();
    const next = render(<App><WorkPrintPreview {...props} /></App>);
    expect(next.container.querySelector('.work-side-page')).not.toBeNull();
    fireEvent.click(screen.getByText('Обычный лист'));
    expect(next.container.querySelector('.work-side-page')).toBeNull();
    expect(next.container.querySelector('.ps-root')).not.toBeNull();
  });

  it('«один вариант дважды» кладёт каждый вариант на свой лист слева и справа', () => {
    const { container } = open({ pairing: 'same' });
    const pages = [...container.querySelectorAll('.work-side-page')];
    expect(pages.map(p => [...p.querySelectorAll('[data-variant]')].map(e => e.dataset.variant)))
      .toEqual([['2', '2'], ['4', '4'], ['7', '7']]);
    // Ответы — по разу на вариант.
    expect(container.querySelectorAll('.ps-key-block')).toHaveLength(3);
  });

  it('подписывает вариант только при нескольких вариантах (или по явной настройке)', () => {
    const { container, rerender } = open({ showAnswersPage: false });
    expect(container.querySelector('[data-variant="2"]').textContent).toContain('Вариант 2');
    rerender(<WorkSideBySidePrint variants={[{ number: 1, tasks }]} title="Окружности" showAnswersPage={false} />);
    expect(container.querySelector('[data-variant="1"]').textContent).not.toContain('Вариант');
    rerender(<WorkSideBySidePrint variants={[{ number: 1, tasks }]} title="Окружности" showVariantLabel showAnswersPage={false} />);
    expect(container.querySelector('[data-variant="1"]').textContent).toContain('Вариант 1');
  });

  it('«по высоте» ставит распорку после каждой задачи и растягивает колонку на всю полосу', () => {
    const { container } = open({ spread: true, showAnswersPage: false });
    const content = container.querySelector('[data-variant="2"] .work-side-content');
    expect(content.classList.contains('work-side-content--spread')).toBe(true);
    expect(content.style.height).toBe('279mm');
    expect(content.querySelectorAll('.work-side-spacer')).toHaveLength(tasks.length);
    expect(content.lastElementChild.classList.contains('work-side-spacer')).toBe(true);
  });

  it('в растянутой колонке подгоняет масштаб по задачам, а не по высоте полосы', () => {
    // Колонка растянута до 1054 px, но сами задачи и шапка — 300 px: уменьшать нечего.
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function () { return this.classList.contains('work-side-area') ? 1058 : 0; });
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function () {
      if (this.classList.contains('work-side-content')) return 1054;
      if (this.classList.contains('work-side-spacer')) return 300;
      return 100;
    });
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(344);
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(344);
    vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(344);
    const { container, rerender } = open({ spread: true, showAnswersPage: false });
    expect([...container.querySelectorAll('[data-fit-scale]')].every(e => e.dataset.fitScale === '1')).toBe(true);
    // 20 задач по 100 px не помещаются — колонка уменьшается целиком.
    const many = Array.from({ length: 20 }, (_, i) => ({ id: `m${i}`, statement_md: `$${i}+1$`, answer: '1' }));
    rerender(<WorkSideBySidePrint variants={[{ number: 1, tasks: many }]} title="Т" spread showAnswersPage={false} />);
    const scale = Number(container.querySelector('[data-fit-scale]').dataset.fitScale);
    expect(scale).toBeLessThan(0.6);
    expect(scale).toBeGreaterThan(0.4);
  });

  it('передаёт размер чертежа полосы задачам', () => {
    const t = { id: 'g', statement_md: '```planim\nразмер 370 235\nтреугольник ABC 5 6 7\n```', answer: '1' };
    const { container } = open({ variants: [{ number: 1, tasks: [t] }], figureSize: 'l', showAnswersPage: false });
    expect(container.querySelector('.ps-task').style.getPropertyValue('--ps-fig-w')).toBe('70%');
  });

  it('выравнивает чертёж слева, по центру или справа', () => {
    const { container, rerender } = open({ showAnswersPage: false });
    const root = () => container.querySelector('.work-side-root');
    expect(root().classList.contains('work-side-root--fig-left')).toBe(true);
    rerender(<WorkSideBySidePrint variants={variants} title="Т" figureAlign="right" showAnswersPage={false} />);
    expect(root().classList.contains('work-side-root--fig-right')).toBe(true);
    rerender(<WorkSideBySidePrint variants={variants} title="Т" figureAlign="center" showAnswersPage={false} />);
    expect(root().className).not.toMatch(/--fig-/);
  });

  it('«по месту» строит чертёж в мм под долю полосы, шире половины полосы', () => {
    const t = (id) => ({ id, statement_md: '```planim\nразмер 370 235\nтреугольник ABC 5 6 7\n```', answer: '1' });
    const { container } = open({ variants: [{ number: 1, tasks: [t('a'), t('b')] }], figureSize: 'fit', showAnswersPage: false });
    const svgs = [...container.querySelectorAll('.drawing-print svg')];
    expect(svgs).toHaveLength(4); // один вариант — слева и справа
    // XL в CSS: рамка во всю полосу, размер — от места.
    expect(container.querySelector('.ps-task').style.getPropertyValue('--ps-fig-w')).toBe('100%');
    expect(parseFloat(svgs[0].getAttribute('width'))).toBeGreaterThan(45);
  });

  it('настройки полос запоминаются в печати работы', () => {
    const props = { work: { title: 'Окружности' }, variants, onClose: () => {}, loadStatementImages: false };
    localStorage.setItem('workPrint.v2', JSON.stringify({ printLayout: 'side' }));
    const { container, unmount } = render(<App><WorkPrintPreview {...props} /></App>);
    expect(screen.getByText(/Комплект — 3 листа, по 2 полосы на вариант/)).toBeInTheDocument();
    fireEvent.click(screen.getByText('Один вариант дважды'));
    fireEvent.click(screen.getByText('справа'));
    fireEvent.click(screen.getByRole('switch', { name: 'Растянуть по высоте' }));
    expect(container.querySelector('.work-side-content--spread')).not.toBeNull();
    unmount();
    expect(JSON.parse(localStorage.getItem('workPrint.v2'))).toMatchObject({ sidePairing: 'same', sideSpread: true, sideFigureSize: 'fit', sideFigureAlign: 'right' });
    const next = render(<App><WorkPrintPreview {...props} /></App>);
    expect([...next.container.querySelector('.work-side-page').querySelectorAll('[data-variant]')].map(e => e.dataset.variant))
      .toEqual(['2', '2']);
  });
});

describe('Полосы: раскладка вариантов по листам', () => {
  it('всегда целое число листов и одинаковый тираж каждого варианта', () => {
    for (let n = 1; n <= 7; n += 1) {
      for (const pairing of ['pairs', 'same']) {
        const pages = sidePages(n, pairing);
        expect(pages.every(p => p.length === 2)).toBe(true);
        const counts = Array(n).fill(0);
        pages.flat().forEach(i => { counts[i] += 1; });
        expect(new Set(counts).size).toBe(1);
      }
    }
  });

  it('разные варианты: чётные — по одному разу, нечётные — набор дважды по кругу', () => {
    expect(sidePages(2)).toEqual([[0, 1]]);
    expect(sidePages(4)).toEqual([[0, 1], [2, 3]]);
    expect(sidePages(3)).toEqual([[0, 1], [2, 0], [1, 2]]);
    expect(sidePages(1)).toEqual([[0, 0]]);
    expect(sidePages(0)).toEqual([]);
  });

  it('один вариант дважды — лист на вариант, неизвестный режим — разные', () => {
    expect(sidePages(3, 'same')).toEqual([[0, 0], [1, 1], [2, 2]]);
    expect(sidePages(2, 'что-то')).toEqual([[0, 1]]);
  });

  it('подпись говорит число листов и полос на вариант', () => {
    expect(sidePagesHint(3, 'pairs')).toBe('Комплект — 3 листа, по 2 полосы на вариант.');
    expect(sidePagesHint(4, 'pairs')).toBe('Комплект — 2 листа, по 1 полосе на вариант.');
    expect(sidePagesHint(5, 'same')).toBe('Комплект — 5 листов, по 2 полосы на вариант.');
    expect(sidePagesHint(1)).toBe('1 лист: вариант слева и справа.');
  });
});

describe('Полосы: высота чертежей «по месту»', () => {
  const draw = (h) => ({ statement_md: `\`\`\`planim\n${h}\n\`\`\`` });
  const naturalMm = spec => Number(spec);

  it('всё помещается — каждый чертёж своей высоты', () => {
    expect(stripDrawingHeights([draw(30), draw(40)], { availMm: 200, naturalMm, padMm: 0 })).toEqual([30, 40]);
  });

  it('не помещается — низкие своей высоты, высоким поровну остаток', () => {
    // 20 + 30 = 50, остаток 70 на два высоких по 35.
    expect(stripDrawingHeights([draw(20), draw(80), draw(30), draw(60)], { availMm: 120, naturalMm, padMm: 0 }))
      .toEqual([20, 35, 30, 35]);
  });

  it('задача без одного блока planim — без места, но её текст в расчёте', () => {
    const tasks = [draw(50), { statement_md: 'Найдите x' }, draw(50)];
    expect(stripDrawingHeights(tasks, { availMm: 69, naturalMm, padMm: 0, textMm: 9 })).toEqual([30, null, 30]);
    expect(planimOfStatement('```planim\nA\n```\n```planim\nB\n```')).toBeNull();
    expect(planimOfStatement('Текст\n```planim\nA = (0; 0)\n```')).toEqual({ spec: 'A = (0; 0)', withText: true });
  });

  it('не мельче минимума', () => {
    expect(stripDrawingHeights([draw(40), draw(40)], { availMm: 10, naturalMm, padMm: 0 })).toEqual([14, 14]);
  });
});
