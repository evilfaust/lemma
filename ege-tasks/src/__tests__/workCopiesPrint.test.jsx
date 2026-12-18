import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { App } from 'antd';
import WorkCopiesPrint from '../components/worksheet/WorkCopiesPrint';
import WorkPrintPreview from '../components/worksheet/WorkPrintPreview';
import {
  COPIES_PAGE_MM, COPIES_PAGE_PAD_MM, CUT_MM, MM_PX, copiesPages, copyHeightMm, copyRoomMm,
  fitCopiesPerPage, normalizePerPage, normalizeVariantMode, planCopies, printedVariantIndexes,
} from '../utils/workCopies';

const tasks = [
  { id: 'a', statement_md: 'В ромбе $ABCD$ диагонали 5 и 12. Найдите площадь.', answer: '30' },
  { id: 'b', statement_md: 'Найдите площадь трапеции.', answer: '24' },
  { id: 'c', statement_md: 'Найдите площадь треугольника $AOB$.', answer: '16' },
];
const variants = [1, 2].map(number => ({ number, tasks }));

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

/** Содержимое каждого варианта в зоне замера — `mm` миллиметров. */
function mockContentHeight(mm) {
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function () {
    return this.parentElement?.classList.contains('wcp-measure') ? mm * MM_PX : 0;
  });
}

describe('Копии на листе: раскладка', () => {
  it('k полос одной высоты заполняют лист вместе с линиями отреза', () => {
    [1, 2, 3, 4, 6, 8].forEach((k) => {
      const total = k * copyHeightMm(k) + (k - 1) * CUT_MM + 2 * COPIES_PAGE_PAD_MM;
      expect(total).toBeCloseTo(COPIES_PAGE_MM.h, 6);
    });
  });

  it('«Авто» берёт столько копий, сколько помещается самый длинный вариант', () => {
    expect(fitCopiesPerPage(0)).toBe(8);
    expect(fitCopiesPerPage(60)).toBe(4);
    expect(copyRoomMm(4)).toBeGreaterThanOrEqual(60.5);
    expect(copyRoomMm(5)).toBeLessThan(60.5);
    expect(fitCopiesPerPage(500)).toBe(1);
    const plan = planCopies({ 0: 40, 1: 60 }, [0, 1], 'auto');
    expect(plan.perPage).toBe(4);
    expect(plan.overflow).toEqual([]);
    // Выбор учителя сильнее замера — и честно сообщает о переполнении.
    expect(planCopies({ 0: 30, 1: 60 }, [0, 1], 6).overflow).toEqual([1]);
    // Не печатаемый вариант на раскладку не влияет.
    expect(planCopies({ 0: 40, 1: 200 }, [0], 'auto').perPage).toBe(fitCopiesPerPage(40));
  });

  it('листы: каждый вариант на своём, вперемешку поровну, только выбранный', () => {
    expect(copiesPages(2, 3, 'each')).toEqual([[0, 0, 0], [1, 1, 1]]);
    expect(copiesPages(2, 4, 'mix')).toEqual([[0, 1, 0, 1]]);
    const mixed = copiesPages(3, 4, 'mix');
    expect(mixed).toHaveLength(3);
    const counts = mixed.flat().reduce((m, v) => ({ ...m, [v]: (m[v] || 0) + 1 }), {});
    expect(counts).toEqual({ 0: 4, 1: 4, 2: 4 });
    expect(copiesPages(3, 5, 1)).toEqual([[1, 1, 1, 1, 1]]);
    expect(copiesPages(0, 4, 'each')).toEqual([]);
  });

  it('настройки из localStorage приводятся к допустимым', () => {
    expect(normalizePerPage('auto')).toBe('auto');
    expect(normalizePerPage(5)).toBe(5);
    expect(normalizePerPage(42)).toBe('auto');
    expect(normalizeVariantMode(3, 2)).toBe('each');
    expect(normalizeVariantMode('mix', 1)).toBe('each');
    expect(normalizeVariantMode(1, 2)).toBe(1);
    expect(printedVariantIndexes(3, 2)).toEqual([2]);
  });
});

describe('Копии на листе: вёрстка', () => {
  it('лист заполнен копиями одной высоты, между ними — линия отреза', () => {
    mockContentHeight(60);
    const { container } = render(<WorkCopiesPrint variants={variants} title="Экзамен" showAnswersPage={false} />);
    const pages = container.querySelectorAll('.wcp-page');
    expect(pages).toHaveLength(2);
    pages.forEach((page, pi) => {
      const copies = page.querySelectorAll('.wcp-copy');
      expect(copies).toHaveLength(4);
      expect(new Set([...copies].map(c => c.style.height))).toEqual(new Set([`${copyHeightMm(4)}mm`]));
      expect([...copies].map(c => c.dataset.variant)).toEqual(Array(4).fill(String(pi + 1)));
      expect(page.querySelectorAll('.cut-line')).toHaveLength(3);
    });
    expect(container.querySelector('.wcp-copy--over')).toBeNull();
  });

  it('без линий отреза полосы стоят на тех же местах', () => {
    mockContentHeight(60);
    const { container } = render(<WorkCopiesPrint variants={variants} title="Экзамен" cutLines={false} showAnswersPage={false} />);
    expect(container.querySelector('.cut-line')).toBeNull();
    expect(container.querySelector('.wcp-page').querySelectorAll('.wcp-copy')).toHaveLength(4);
  });

  it('шапка: вариант при нескольких вариантах, поля по выбору; ключ — по разу на вариант', () => {
    mockContentHeight(60);
    const { container } = render(
      <WorkCopiesPrint variants={variants} title="Экзамен" showName showClass={false} showDate classLabel="8" />,
    );
    const copy = container.querySelector('.wcp-page .wcp-copy');
    expect(copy.textContent).toContain('Экзамен');
    expect(copy.textContent).toContain('Вариант 1');
    expect(copy.textContent).toContain('Фамилия, имя');
    expect(copy.textContent).toContain('Дата');
    expect(copy.textContent).not.toContain('Класс');
    expect(container.querySelectorAll('.ps-key-block')).toHaveLength(2);
  });

  it('переполнение при ручном выборе видно на экране', () => {
    mockContentHeight(60);
    const onPlan = vi.fn();
    const { container } = render(
      <WorkCopiesPrint variants={variants} title="Экзамен" perPage={6} variantMode={0} onPlan={onPlan} showAnswersPage={false} />,
    );
    expect(container.querySelectorAll('.wcp-page')).toHaveLength(1);
    expect(container.querySelectorAll('.wcp-copy--over')).toHaveLength(6);
    expect(onPlan).toHaveBeenLastCalledWith(expect.objectContaining({ perPage: 6, overflow: [0], pages: 1 }));
  });
});

describe('Копии на листе в окне печати работы', () => {
  it('режим выбирается и запоминается вместе с числом копий', () => {
    mockContentHeight(60);
    const props = { work: { title: 'Геометрия. Экзамен' }, variants, onClose: () => {}, loadStatementImages: false };
    const { container, unmount } = render(<App><WorkPrintPreview {...props} /></App>);
    fireEvent.click(screen.getByText('Копии на листе'));
    expect(container.querySelectorAll('.wcp-page')).toHaveLength(2);
    expect(screen.getByText(/По 4 на листе/)).toBeInTheDocument();
    fireEvent.click(within(container.querySelector('[aria-label="Копий на листе"]')).getByText('3'));
    expect(container.querySelector('.wcp-page').querySelectorAll('.wcp-copy')).toHaveLength(3);
    unmount();
    const next = render(<App><WorkPrintPreview {...props} /></App>);
    expect(next.container.querySelector('.wcp-page').querySelectorAll('.wcp-copy')).toHaveLength(3);
  });
});
