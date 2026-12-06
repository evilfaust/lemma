import { describe, it, expect } from 'vitest';
import { render, renderHook, waitFor } from '@testing-library/react';
import MathRenderer from '../shared/components/MathRenderer';
import { useMarkdownProcessor } from '../hooks/useMarkdownProcessor';
import { parseTableDirective } from '../utils/remarkTableModifiers';
import { normalizeTableDirectives, prepareMarkdownTables, TABLE_SNIPPETS } from '../utils/markdownTables';

const ANSWER_BLANK = '| А | Б | В | Г |\n| --- | --- | --- | --- |\n|   |   |   |   |';
const MATCHING = [
  '| ВЕЛИЧИНЫ | ЗНАЧЕНИЯ |',
  '| --- | --- |',
  '| А) длительность урока | 1) 17,6 секунды |',
  '| Б) норматив ГТО | 2) 45 минут |',
  '| В) время в пути | 3) 30 685 суток |',
].join('\n');

const TITLED_GALLERY = [
  '{галерея}',
  '{заголовок: Графики, вариант 2}',
  '| `plot: x -3 3; f x^2` | `plot: x -3 3; f x` |',
  '| :---: | :---: |',
  '| `plot: x -3 3; f -x` | `plot: x -3 3; f 2x` |',
].join('\n');

describe('Общий заголовок и выравнивание ячеек', () => {
  it('ставит общий заголовок над галереей и центрирует все четыре графика', () => {
    const { container } = render(<MathRenderer text={TITLED_GALLERY} />);
    const table = container.querySelector('table.md-table--gallery');
    const title = table.rows[0].cells[0];
    expect(title).toHaveTextContent('Графики, вариант 2');
    expect(title.colSpan).toBe(2);
    expect(table.rows[0].cells).toHaveLength(1);
    expect(table.querySelectorAll('.md-cell--align-center svg')).toHaveLength(4);
  });

  it('сохраняет шапку с номерами под общим заголовком на четыре столбца', () => {
    const md = TABLE_SNIPPETS.find((s) => s.key === 'titled').md;
    const { container } = render(<MathRenderer text={md} />);
    const rows = container.querySelector('table').rows;
    expect(rows[0].cells[0].colSpan).toBe(4);
    expect(rows[0]).toHaveTextContent('Значения производной');
    expect(rows[1].cells).toHaveLength(4);
    expect(rows[2].cells).toHaveLength(4);
  });

  it('отдельно помечает заголовок, чтобы «без шапки» скрывала только исходную шапку', () => {
    const { container } = render(<MathRenderer text={`{без шапки}\n${TITLED_GALLERY}`} />);
    const table = container.querySelector('table.md-table--titled.md-table--noheader');
    expect(table.querySelector('thead > .md-table__title-row')).toHaveTextContent('Графики');
    expect(table.querySelectorAll('thead > tr:not(.md-table__title-row)')).toHaveLength(1);
  });

  it('показывает общий заголовок как текст и сохраняет colspan в теории', async () => {
    const md = TITLED_GALLERY.replace('Графики, вариант 2', '<em>Графики</em>');
    const { result } = renderHook(() => useMarkdownProcessor(md));
    await waitFor(() => expect(result.current).toContain('colspan="2"'));
    const template = document.createElement('template');
    template.innerHTML = result.current;
    expect(template.content.querySelector('.md-table__title').textContent).toBe('<em>Графики</em>');
    expect(template.content.querySelectorAll('.md-cell--align-center svg')).toHaveLength(4);
  });
});

describe('parseTableDirective', () => {
  it('понимает русские и английские ключи', () => {
    expect(parseTableDirective('{без линий}')).toEqual(['plain']);
    expect(parseTableDirective('{plain}')).toEqual(['plain']);
    expect(parseTableDirective('{бланк}')).toEqual(['answers']);
    expect(parseTableDirective('{ Сетка }')).toEqual(['grid']);
    expect(parseTableDirective('{галерея}')).toEqual(['gallery']);
    expect(parseTableDirective('{варианты}')).toEqual(['gallery']);
  });

  it('понимает несколько модификаторов через запятую', () => {
    expect(parseTableDirective('{без линий, без шапки}')).toEqual(['plain', 'noheader']);
  });

  it('понимает «равные колонки» и синонимы', () => {
    expect(parseTableDirective('{равные колонки}')).toEqual(['equalcols']);
    expect(parseTableDirective('{одинаковая ширина}')).toEqual(['equalcols']);
    expect(parseTableDirective('{equalcols}')).toEqual(['equalcols']);
    expect(parseTableDirective('{поровну}')).toEqual(['equalcols']);
  });

  it('обычный текст в скобках директивой не считается', () => {
    expect(parseTableDirective('{x + 1}')).toBeNull();
    expect(parseTableDirective('{без линий, чепуха}')).toBeNull();
    expect(parseTableDirective('текст')).toBeNull();
    expect(parseTableDirective('{}')).toBeNull();
  });
});

describe('normalizeTableDirectives', () => {
  it('отделяет директиву пустыми строками от соседей', () => {
    const md = 'Текст\n{без линий}\n| A | B |\n| --- | --- |\n| 1 | 2 |';
    expect(normalizeTableDirectives(md)).toBe(
      'Текст\n\n{без линий}\n\n| A | B |\n| --- | --- |\n| 1 | 2 |',
    );
  });

  it('не трогает фигурные скобки вне контекста таблицы', () => {
    const md = 'Множество {1; 2; 3}\nобычный текст';
    expect(normalizeTableDirectives(md)).toBe(md);
  });
});

describe('autofixTableDelimiters — таблица в одну строку', () => {
  it('после директивы одинокая строка становится таблицей', () => {
    const md = '{галерея}\n| А) a | Б) b |';
    expect(normalizeTableDirectives(md)).toContain('{галерея}');
    expect(prepareMarkdownTables(md)).toContain('| --- | --- |');
  });

  it('без директивы одинокую строку с палками не трогаем', () => {
    expect(prepareMarkdownTables('текст\n| А | Б |\nдальше')).not.toContain('---');
  });
});

describe('MathRenderer — модификаторы таблиц', () => {
  it('директива {без линий} вешает класс и сама не печатается', () => {
    const { container } = render(<MathRenderer text={`{без линий}\n\n| A | B |\n| --- | --- |\n| 1 | 2 |`} />);
    expect(container.querySelector('table').className).toContain('md-table--plain');
    expect(container.textContent).not.toContain('без линий');
  });

  it('директива работает и без пустой строки перед таблицей', () => {
    const { container } = render(<MathRenderer text={`{бланк}\n| A | B |\n| --- | --- |\n| 1 | 2 |`} />);
    expect(container.querySelector('table').className).toContain('md-table--answers');
  });

  it('таблица А Б В Г с пустой строкой распознаётся как бланк ответа', () => {
    const { container } = render(<MathRenderer text={ANSWER_BLANK} />);
    expect(container.querySelector('table').className).toContain('md-table--answers');
    const cells = container.querySelectorAll('td');
    expect(cells).toHaveLength(4);
    cells.forEach((td) => expect(td.className).toContain('md-cell--blank'));
  });

  it('таблица соответствия («А) …» | «1) …») рендерится без линий', () => {
    const { container } = render(<MathRenderer text={MATCHING} />);
    expect(container.querySelector('table').className).toContain('md-table--plain');
  });

  it('обычная таблица с данными остаётся сеткой', () => {
    const { container } = render(<MathRenderer text={'| A | B |\n| --- | --- |\n| 1 | 2 |'} />);
    const cls = container.querySelector('table').className || '';
    expect(cls).not.toContain('md-table--');
  });

  it('{линии} отключает автоподбор бланка', () => {
    const { container } = render(<MathRenderer text={`{линии}\n\n${ANSWER_BLANK}`} />);
    const cls = container.querySelector('table').className || '';
    expect(cls).not.toContain('md-table--answers');
  });

  it('одиночная пустая ячейка в заполненной таблице не раздувается', () => {
    const md = '| A | B |\n| --- | --- |\n| 1 |  |\n| 2 | 3 |';
    const { container } = render(<MathRenderer text={md} />);
    expect(container.querySelector('.md-cell--blank')).toBeNull();
  });

  it('answerBoxes добавляет рамку-поле только пустым ячейкам', () => {
    const { container } = render(<MathRenderer text={ANSWER_BLANK} answerBoxes />);
    container.querySelectorAll('td').forEach((td) => expect(td.className).toContain('md-cell--box'));
  });

  it('{галерея} вешает класс — первая строка остаётся клеткой с содержимым', () => {
    const md = '{галерея}\n\n| 1. один | 3. три |\n| --- | --- |\n| 2. два | 4. четыре |';
    const { container } = render(<MathRenderer text={md} />);
    expect(container.querySelector('table').className).toContain('md-table--gallery');
    expect(container.querySelector('thead').textContent).toContain('1. один');
  });

  it('директивы можно писать отдельными строками подряд', () => {
    const md = '{галерея}\n{без линий}\n| А | Б |\n| --- | --- |\n| 1 | 2 |';
    const { container } = render(<MathRenderer text={md} />);
    const cls = container.querySelector('table').className;
    expect(cls).toContain('md-table--gallery');
    expect(cls).toContain('md-table--plain');
    expect(container.textContent).not.toContain('{');
  });

  it('три директивы подряд и запись через запятую дают один результат', () => {
    const rows = '| А | Б |\n| --- | --- |\n| 1 | 2 |';
    const a = render(<MathRenderer text={`{галерея}\n{без линий}\n{компактная}\n${rows}`} />);
    const b = render(<MathRenderer text={`{галерея, без линий, компактная}\n${rows}`} />);
    const clsA = a.container.querySelector('table').className.split(' ').sort().join(' ');
    const clsB = b.container.querySelector('table').className.split(' ').sort().join(' ');
    expect(clsA).toBe(clsB);
  });

  it('{галерея} работает и с таблицей в одну строку', () => {
    const md = 'ГРАФИКИ\n{галерея}\n| А) один | Б) два | В) три | Г) четыре |\nЗапишите в ответ цифры:';
    const { container } = render(<MathRenderer text={md} />);
    const table = container.querySelector('table');
    expect(table.className).toContain('md-table--gallery');
    expect(table.querySelectorAll('th')).toHaveLength(4);
    // соседний текст не должен втянуться в таблицу
    expect(table.textContent).not.toContain('Запишите');
    expect(container.textContent).toContain('Запишите в ответ цифры:');
    expect(container.textContent).not.toContain('{галерея}');
  });

  it('заготовка «Рисунки в клетках» рисует 4 чертежа в сетке', () => {
    const snippet = TABLE_SNIPPETS.find((s) => s.key === 'gallery');
    const { container } = render(<MathRenderer text={snippet.md} />);
    expect(container.querySelector('table').className).toContain('md-table--gallery');
    expect(container.querySelectorAll('table svg')).toHaveLength(4);
  });

  it('заготовка «Ряд рисунков» даёт 4 графика в одной строке', () => {
    const snippet = TABLE_SNIPPETS.find((s) => s.key === 'gallery-row');
    const { container } = render(<MathRenderer text={snippet.md} />);
    const table = container.querySelector('table');
    expect(table.className).toContain('md-table--gallery');
    expect(table.querySelectorAll('tr')).toHaveLength(1);
    expect(table.querySelectorAll('svg')).toHaveLength(4);
  });

  it('{равные колонки} вешает класс, но шапку (в отличие от {галерея}) НЕ трогает', () => {
    const md = '{равные колонки}\n\n| Слева | Справа |\n| --- | --- |\n| 1 | 2 |';
    const { container } = render(<MathRenderer text={md} />);
    const table = container.querySelector('table');
    expect(table.className).toContain('md-table--equalcols');
    expect(table.className).not.toContain('md-table--gallery');
    expect(container.querySelector('thead')).not.toBeNull();
  });

  it('{равные колонки} комбинируется с другими модификаторами', () => {
    const md = '{равные колонки, без шапки}\n\n| Слева | Справа |\n| --- | --- |\n| 1 | 2 |';
    const { container } = render(<MathRenderer text={md} />);
    const cls = container.querySelector('table').className;
    expect(cls).toContain('md-table--equalcols');
    expect(cls).toContain('md-table--noheader');
  });
});
