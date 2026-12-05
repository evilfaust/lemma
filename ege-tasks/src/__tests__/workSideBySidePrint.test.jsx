import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { App } from 'antd';
import WorkSideBySidePrint from '../components/worksheet/WorkSideBySidePrint';
import WorkPrintPreview from '../components/worksheet/WorkPrintPreview';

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
    fireEvent.click(screen.getByText('2 варианта рядом'));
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
});
