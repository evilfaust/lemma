import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import MathRenderer from '../components/MathRenderer';
import { keepListNumbers } from '../utils/listNumbers';

/** Номера пунктов, как их напечатает браузер. */
const numbers = (md) => {
  const { container } = render(<MathRenderer text={md} />);
  return [...container.querySelectorAll('ol')].flatMap((ol) => [...ol.children].map((_, i) => (Number(ol.getAttribute('start')) || 1) + i));
};

describe('номера пунктов в тексте', () => {
  it('пропуск в нумерации сохраняется: 5, 9, 10, а не 5, 6, 7', () => {
    expect(numbers('Пусть $a$ — ребро.\n\n5) $90^\\circ$, 6) $45^\\circ$.\n\n9) точка $E$\n\n10) прямоугольник')).toEqual([5, 9, 10]);
    expect(numbers('5) а\n9) б\n10) в\n14) г')).toEqual([5, 9, 10, 14]);
    expect(numbers('5. а\n7. б\n9. в')).toEqual([5, 7, 9]);
  });

  it('обычные списки не трогаем', () => {
    for (const md of ['1. а\n2. б\n3. в', '1. а\n1. б\n1. в', '1) а\n\nабзац\n\n5) б', 'цена 2.5 руб.\n2. б', '- а\n- б']) {
      expect(keepListNumbers(md)).toBe(md);
    }
  });

  it('внутри блоков кода и чертежей ничего не меняется', () => {
    const md = '```\n1) а\n5) б\n```';
    expect(keepListNumbers(md)).toBe(md);
  });
});
