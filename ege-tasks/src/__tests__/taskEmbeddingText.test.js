import { describe, it, expect } from 'vitest';
import { buildTaskEmbeddingText, stripDrawings } from '../../../pocketbase/task-embedding-text.mjs';

// Текст задачи для эмбеддинга (индексатор на Mac и поиск по смыслу на VPS).
// Чертежи — шум и раздувают текст сверх окна bge-m3: так 7 задач Б12 с
// окружностью из сотни точек годами оставались со старым вектором.
describe('stripDrawings — чертежи не идут в эмбеддинг', () => {
  const points = Array.from({ length: 120 }, (_, i) => `P${i} = (${i}; 0,5)`).join('\n');

  it('вырезает блоки planim/stereo/plot/chart/numline/grid, текст остаётся', () => {
    const md = [
      'На клетчатой бумаге нарисованы два круга.',
      '', '```planim', 'размер 400 300', points, '```', '',
      'Найдите площадь.',
      '```stereo\nкуб 4\n```',
      '```plot\nf(x) = x^2\n```',
      '```chart\nx: 1 2\n```',
      '```numline\n-1 [ 2 ]\n```',
      '```grid\n10 5\n```',
      'Ответ дайте числом.',
    ].join('\n');
    const text = buildTaskEmbeddingText(md, 'Планиметрия');
    expect(text).toBe('Тема: Планиметрия.\nНа клетчатой бумаге нарисованы два круга. Найдите площадь. Ответ дайте числом.');
  });

  it('вырезает инлайн-чертёж в ячейке таблицы', () => {
    expect(stripDrawings('| `planim: A = (0; 0); B = (1; 1)` | 5 |').replace(/\s+/g, ' ')).toBe('| | 5 |');
  });

  it('незакрытый блок чертежа отрезается до конца, формулы и прочее не трогаются', () => {
    expect(stripDrawings('Условие $x^2$.\n```plot\nf(x) = x').trim()).toBe('Условие $x^2$.');
    expect(stripDrawings('Код `x + 1` и ```js\nconst a = 1\n```')).toBe('Код `x + 1` и ```js\nconst a = 1\n```');
  });
});
