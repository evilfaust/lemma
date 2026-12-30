import { createRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import katex from 'katex';
import LatexField from '../components/shared/LatexField';
import { LATEX_SECTIONS, plainTex, searchLatex } from '../utils/latexReference';
import { insertTex, insideMath } from '../utils/latexInsert';

afterEach(cleanup);

const all = LATEX_SECTIONS.flatMap((section) => section.items);
const names = (query) => searchLatex(query).map((item) => item.name);
/** «…[выделено]…» → вставка → то же с отметкой выделения. */
const insert = (marked, tex) => {
  const start = marked.indexOf('[');
  const end = marked.indexOf(']') - 1;
  const text = marked.replace('[', '').replace(']', '');
  const out = insertTex(text, { start, end }, tex);
  return `${out.text.slice(0, out.start)}[${out.text.slice(out.start, out.end)}]${out.text.slice(out.end)}`;
};

describe('справочник LaTeX — сторож', () => {
  it('каждую команду рисует наш KaTeX, без повторов', () => {
    const broken = all.map((item) => plainTex(item.tex)).filter((tex) => {
      try { katex.renderToString(tex, { strict: 'ignore' }); return false; } catch { return true; }
    });
    expect(broken).toEqual([]);
    expect(new Set(all.map((item) => item.tex)).size).toBe(all.length);
    expect(all.filter((item) => /[‹›]/.test(plainTex(item.tex)))).toEqual([]);
  });

  it('у строк есть название', () => {
    const rows = LATEX_SECTIONS.filter((section) => section.view === 'rows').flatMap((section) => section.items);
    expect(rows.filter((item) => !item.name)).toEqual([]);
  });
});

describe('поиск', () => {
  it('по-русски, в любой форме слова', () => {
    expect(names('систему уравнений')[0]).toBe('система уравнений');
    expect(names('параллельные прямые')[0]).toBe('параллельные прямые');
    expect(names('параллельны')).toContain('параллельные прямые');
    expect(names('совокупность')[0]).toBe('совокупность');
    expect(names('логарифм')[0]).toBe('логарифм');
    // «угол» — сначала сам угол, а не «треУГОЛьник»
    expect(names('угол')[0]).toBe('угол');
  });

  it('по команде, с «\\» и без', () => {
    expect(searchLatex('\\parallel')[0].tex).toBe('a \\parallel b');
    expect(names('leq')).toContain('меньше или равно');
    expect(searchLatex('pitchfork')).toHaveLength(1);
  });

  it('пусто и бессмыслица', () => {
    expect(searchLatex('  ')).toEqual([]);
    expect(searchLatex('ъъъъ')).toEqual([]);
  });
});

describe('вставка', () => {
  it('вне формулы ставит доллары и выделяет образец', () => {
    expect(insert('Найдите [].', '\\sqrt{‹x›}')).toBe('Найдите $\\sqrt{[x]}$.');
    expect(insert('Пусть []', '\\alpha')).toBe('Пусть $\\alpha[]$');
  });

  it('внутри формулы долларов не добавляет', () => {
    expect(insert('$x + []$', '\\frac{‹a›}{b}')).toBe('$x + \\frac{[a]}{b}$');
    expect(insert('$$x + []$$', '\\pi')).toBe('$$x + \\pi[]$$');
  });

  it('выделенное встаёт внутрь команды', () => {
    expect(insert('$[x + 1]$', '\\sqrt{‹x›}')).toBe('$\\sqrt{x + 1}[]$');
    expect(insert('от [x + 1] до', '\\sqrt{‹x›}')).toBe('от $\\sqrt{x + 1}[]$ до');
    expect(insert('от [$x + 1$] до', '\\sqrt{‹x›}')).toBe('от $\\sqrt{x + 1}[]$ до');
  });

  it('текст с формулами внутрь не помещается — остаётся, команда идёт следом', () => {
    expect(insert('[где $a$ и $b$] числа', '\\sqrt{‹x›}')).toBe('где $a$ и $b$ $\\sqrt{[x]}$ числа');
  });

  it('символ заменяет выделенный образец', () => {
    expect(insert('$\\sqrt{[x]}$', '\\pi')).toBe('$\\sqrt{\\pi[]}$');
  });

  it('команда не слипается с буквой, формулы — друг с другом', () => {
    expect(insert('$[]x$', '\\alpha')).toBe('$\\alpha []x$');
    expect(insert('$\\alpha[]$', 'x_{‹1›}')).toBe('$\\alpha x_{[1]}$');
    expect(insert('$a$[]$b$', '\\pi')).toBe('$a$ $\\pi[]$ $b$');
  });

  it('в чертеже долларов нет', () => {
    expect(insert('```numline\ntick 1 []\n```', '\\sqrt{‹2›}')).toBe('```numline\ntick 1 \\sqrt{[2]}\n```');
    expect(insert('| `numline: tick 1 []` |', '\\pi')).toBe('| `numline: tick 1 \\pi[]` |');
  });

  it('курсор неизвестен или от другого текста — в конец', () => {
    expect(insertTex('Ответ: ', null, '\\pi').text).toBe('Ответ: $\\pi$');
    expect(insertTex('Да ', { start: 90, end: 90 }, '\\pi').text).toBe('Да $\\pi$');
    expect(insertTex(undefined, null, '\\pi').text).toBe('$\\pi$');
  });

  it('экранированный доллар формулу не открывает', () => {
    expect(insideMath('цена 5\\$ и ', 10)).toBe(false);
    expect(insideMath('$a$ и $b', 8)).toBe(true);
  });
});

describe('поле «Код»', () => {
  it('после вставки курсор стоит там, где просили, а не в начале', async () => {
    const ref = createRef();
    const onCaret = vi.fn();
    const { rerender } = render(<LatexField ref={ref} mode="code" value="Дано" onCaret={onCaret} />);
    await waitFor(() => expect(ref.current?.select).toBeTypeOf('function'), { timeout: 10000 });
    await waitFor(() => expect(screen.getByRole('textbox')).toHaveTextContent('Дано'));
    rerender(<LatexField ref={ref} mode="code" value="Дано $\sqrt{x}$" onCaret={onCaret} />);
    act(() => ref.current.select(12, 13));
    expect(onCaret).toHaveBeenLastCalledWith({ start: 12, end: 13 });
    act(() => ref.current.select(999, 999));
    expect(onCaret).toHaveBeenLastCalledWith({ start: 15, end: 15 });
  });
});
