import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import MathRenderer from '../shared/components/MathRenderer';

const drawings = [
  '```plot\nx -2 2\ny -2 2\nf x\n```',
  '`chart: x 1 3; values 2 4 3`',
  '`numline: domain 0 2; ray left 1 open`',
  '`grid: 10x6`',
  '`planim: треугольник ABC 5 6 7`',
  '`stereo: куб 4`',
].join('\n\n');

describe('рисунки ученика в тёмной теме — регрессия 3.9.440 → 3.9.489', () => {
  it.each(['task-item', 'error-task', 'sp-answer-item'])(
    'сохраняет светлую бумагу у всех рисунков в %s, не затрагивая формулы и аватары', className => {
      const styles = readFileSync(resolve(__dirname, '../StudentApp.css'), 'utf8');
      const { container } = render(<>
        <style>{styles}</style>
        <div className="student-theme-dark"><div className={className}>
          <MathRenderer text={`${drawings}\n\n![Рисунок](/figure.svg)\n\n$\\sqrt{x}$`} />
        </div><img src="/avatar.png" alt="Аватар" /></div>
        <MathRenderer text={drawings} />
      </>);
      const rules = [...container.querySelector('style').sheet.cssRules]
        .filter(rule => rule.media?.mediaText === 'screen').flatMap(rule => [...rule.cssRules]);
      const paper = rules.find(rule => rule.selectorText?.includes('.coordplot-svg'));
      expect(paper, 'Нет правила подложки для тёмной темы').toBeDefined();
      expect(paper.style.getPropertyValue('background-color')).toBe('#fff');
      const expected = [...container.querySelector(`.${className}`).querySelectorAll('svg, img')]
        .filter(element => !element.closest('.katex'));
      expect(expected).toHaveLength(7);
      expect([...container.querySelectorAll(paper.selectorText)]).toEqual(expected);
    },
  );
});
