// @vitest-environment jsdom
import { App } from 'antd';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import TextTaskGenerator from '../components/text-tasks/TextTaskGenerator';
import { sheetGeneratorRoute, getSheetGenerator } from '../utils/sheetRegistry';
import { TASK_GENERATORS } from '../utils/taskGeneratorCatalog';

function mount() {
  return render(
    <MemoryRouter initialEntries={[sheetGeneratorRoute('base18_matching')]}>
      <App><TextTaskGenerator generator="base18_matching" examNumber={18} /></App>
    </MemoryRouter>,
  );
}

afterEach(() => vi.restoreAllMocks());

it('маршрут и каталог: генератор №18 базы', () => {
  expect(sheetGeneratorRoute('base18_matching')).toBe(TASK_GENERATORS.BASE18.path);
  expect(TASK_GENERATORS.BASE18.examNumber).toBe(18);
  expect(getSheetGenerator('base18_matching').workTopic).toBe('ЕГЭ-База. №18 Неравенства');
});

it('собирает лист: таблица соответствия, прямая с точками, ответы и экспорт в тему №18', () => {
  const { container } = mount();
  // Кроме первого типа (числа и отрезки) — точки на прямой и неравенства с ответом на прямой
  fireEvent.click(screen.getByRole('checkbox', { name: 'Число m на прямой' }));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Неравенства разных видов, ответ на прямой' }));
  const count = screen.getByRole('spinbutton', { name: 'Заданий в варианте' });
  fireEvent.change(count, { target: { value: '3' } });
  fireEvent.blur(count);
  fireEvent.click(screen.getByRole('button', { name: /Сформировать/ }));

  const tasks = container.querySelectorAll('.ps-page:not(.ps-page--key) .ps-task-text');
  expect(tasks).toHaveLength(3);
  const texts = [...tasks].map(t => t.textContent);
  expect(texts.some(t => t.includes('ОТРЕЗКИ'))).toBe(true);
  expect(texts.some(t => t.includes('ТОЧКИ'))).toBe(true);
  expect(texts.some(t => t.includes('РЕШЕНИЯ'))).toBe(true);
  // Прямая с m и точками A–D и решения-прямые в ячейках — svg, а не текст DSL
  expect(container.querySelectorAll('.ps-page:not(.ps-page--key) .numline svg').length).toBeGreaterThanOrEqual(5);
  expect(texts.join(' ')).not.toMatch(/numline:|scale |mark /);

  fireEvent.click(screen.getByRole('checkbox', { name: 'Лист ответов' }));
  const answers = [...container.querySelectorAll('.ps-key-answer')].map(a => a.textContent.trim());
  expect(answers).toHaveLength(3);
  for (const a of answers) expect(a).toMatch(/^[1-4]{4}$/);

  fireEvent.click(screen.getByRole('button', { name: /Экспорт .md/ }));
  const md = within(screen.getByRole('dialog')).getByRole('textbox').value;
  expect(md).toMatch(/контекст: ege_base\nтема: ЕГЭ-База. №18 Неравенства/);
  expect(md).toContain('подтема: Решение неравенств');
  expect(md).toContain('подтема: Числовые промежутки');
  expect(md).toMatch(/ответ: [1-4]{4}/);
});
