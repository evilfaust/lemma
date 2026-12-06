import { App } from 'antd';
import { fireEvent, render, screen } from '@testing-library/react';
import katex from 'katex';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import IrrationalEquationsGenerator from '../components/IrrationalEquationsGenerator';
import { generateIrrationalVariants } from '../hooks/useIrrationalEquations';
import { IRRATIONAL_GENERATORS, IRRATIONAL_LABELS } from '../utils/oral/irrationalEquations';
import { sheetGeneratorRoute } from '../utils/sheetRegistry';
import { evalAlg } from './helpers/algTexEval';

const readRoots = tex => tex === '\\varnothing' ? [] : tex.split(';\\; ').map(part => evalAlg(part));

function solves(left, right, x) {
  try {
    const difference = evalAlg(left, { x }) - evalAlg(right, { x });
    return Math.abs(difference) < 1e-8;
  } catch (error) {
    if (error.message.startsWith('корень из отрицательного:')) return false;
    throw error;
  }
}

describe('иррациональные уравнения', () => {
  it.each(Object.keys(IRRATIONAL_GENERATORS))('%s: корни, ОДЗ, KaTeX и варианты ответа', cat => {
    const variants = generateIrrationalVariants({
      variantsCount: 3, questionsCount: 8, categories: { [cat]: true },
    });
    const tasks = variants.flat();
    expect(variants.map(variant => variant.length)).toEqual([8, 8, 8]);
    expect(new Set(tasks.map(task => task.exprLatex)).size).toBe(24);

    for (const { exprLatex, resultLatex, mistakes } of tasks) {
      const [left, right] = exprLatex.split(' = ');
      const roots = readRoots(resultLatex);
      const verified = [];
      // Все шаблоны дают целые или полуцелые корни в этих пределах.
      // Проверяем напечатанное равенство, включая границы ОДЗ.
      for (let i = -160; i <= 160; i++) {
        if (solves(left, right, i / 2)) verified.push(i / 2);
      }
      expect(roots, exprLatex).toEqual(verified);
      expect(new Set(mistakes).size).toBe(3);
      for (const wrong of mistakes) expect(readRoots(wrong)).not.toEqual(verified);
      for (const tex of [exprLatex, resultLatex, ...mistakes]) {
        expect(() => katex.renderToString(tex, { throwOnError: true })).not.toThrow();
      }
    }
  });

  it('открывает лист с краткими ответами и скрывает ввод при добавлении двух корней', () => {
    const { container } = render(
      <MemoryRouter><App><IrrationalEquationsGenerator /></App></MemoryRouter>,
    );
    expect(sheetGeneratorRoute('irrational_equations')).toBe('/app/equations/irrational');
    expect(screen.getByRole('link', { name: /теория и примеры/i }).getAttribute('href'))
      .toBe('/app/theory/articles/hn3k7u9ks24qwb3');

    const variants = screen.getAllByRole('slider')[1];
    fireEvent.keyDown(variants, { key: 'Home', keyCode: 36 });
    expect(variants.getAttribute('aria-valuenow')).toBe('1');

    const generate = screen.getByRole('button', { name: /Сформировать/ });
    fireEvent.click(generate);
    expect(container.querySelector('.katex')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Вписать ответ/ })).toBeTruthy();

    fireEvent.click(screen.getByRole('checkbox', { name: IRRATIONAL_LABELS.sumRadicals }));
    fireEvent.click(generate);
    expect(screen.queryByRole('button', { name: /Вписать ответ/ })).toBeNull();
    expect(screen.getByRole('button', { name: /Тест A\/B\/C\/D/ })).toBeTruthy();
  }, 15000);
});
