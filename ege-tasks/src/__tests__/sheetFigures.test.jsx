import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { App } from 'antd';
import MathRenderer from '../shared/components/MathRenderer';
import WorkPrintPreview from '../components/worksheet/WorkPrintPreview';
import {
  dropFigureSizes, figureOf, figurePeers, figureSolution, markFigures, normalizeFigures, patchFigure, variantsWithFigures,
} from '../utils/sheetFigures';
import { takeFigureMark } from '../utils/figureMark';
import { splitSideFigure } from '../components/print-sheet/sideFigure';

const CUBE = '```stereo\nкуб 4\nM на AA1 1:1\nвид 23 19\n```';
const MIXED = `Дан куб.\n\n${CUBE}\n\n| 1) \`numline: domain 0 5; ray left 1 open\` | 2) \`stereo: куб 4; вид 30 20\` |\n| --- | --- |\n| \`stereo: куб 4; (P\\|\\|AB)\` | ![вид](data:image/png;base64,AA){M} |\n\n\`\`\`js\n\`stereo: не чертёж\`\n\`\`\``;

describe('чертежи листа: метки', () => {
  it('каждый чертёж получает номер по порядку; код и текст не трогаем', () => {
    const { md, list } = markFigures(MIXED);
    expect(list.map((f) => [f.key, f.kind, f.inline])).toEqual([
      ['0', 'stereo', false], ['1', 'numline', true], ['2', 'stereo', true], ['3', 'stereo', true], ['4', 'image', true],
    ]);
    expect(md).toContain('```stereo\n%fig 0\nкуб 4');
    expect(md).toContain('`numline:%fig 1; domain 0 5; ray left 1 open`');
    expect(md).toContain('![%fig 4 вид](data:image/png;base64,AA){M}');
    expect(md).toContain('`stereo: не чертёж`');
    expect(md.replace(/%fig \d+(?:\n|; ?| )/g, '').replace(/(numline|stereo):(?=\S)/g, '$1: ')).toBe(MIXED);
    expect(markFigures('Без чертежей: $a|b$ и `код`').md).toBe('Без чертежей: $a|b$ и `код`');
  });

  it('ракурс ставится только своему чертежу, в строке — с экранированной палкой', () => {
    const { md } = markFigures(MIXED, { 0: { view: 'school' }, 3: { view: { yaw: 40, pitch: 25 } } });
    expect(md).toContain('M на AA1 1:1\nвид школьный\n```');
    expect(md).toContain('`stereo:%fig 2; куб 4; вид 30 20`');
    expect(md).toContain('`stereo:%fig 3; куб 4; (P\\|\\|AB); вид 40 25`');
  });

  it('метка снимается при чтении, вынос чертежа вбок её сохраняет', () => {
    expect(takeFigureMark('%fig 2; куб 4')).toEqual({ key: '2', spec: 'куб 4' });
    expect(takeFigureMark('%fig 0\nкуб 4')).toEqual({ key: '0', spec: 'куб 4' });
    expect(takeFigureMark('куб 4')).toEqual({ key: null, spec: 'куб 4' });
    expect(splitSideFigure(markFigures(`Текст.\n\n${CUBE}`).md).figure.md).toContain('%fig 0');
  });

  it('помеченный текст рисуется так же, как исходный', () => {
    const html = (text) => render(<MathRenderer text={text} />).container.innerHTML.replace(/\b(?:id|url|href)=?["(#][^")]*[")]/g, '');
    expect(html(markFigures(MIXED).md)).toBe(html(MIXED));
  });
});

describe('чертежи листа: настройки', () => {
  const variants = [
    { number: 1, tasks: [{ id: 'a', statement_md: CUBE }, { id: 'same', statement_md: CUBE }] },
    { number: 2, tasks: [{ id: 'b', statement_md: `Куб.\n${CUBE}` }, { id: 'same', statement_md: CUBE }] },
    { number: 3, tasks: [{ id: 'c', statement_md: 'Без чертежа' }] },
  ];

  it('чужое и битое отсекается, пустое не хранится', () => {
    expect(normalizeFigures({
      a: { 0: { view: { yaw: 400, pitch: 20 }, sheet: 9999, side: '40', copies: 3 }, x: { sheet: 40 } }, b: { 1: { view: 'own' } }, c: 5,
    })).toEqual({ a: { 0: { view: { yaw: 40, pitch: 20 }, sheet: 270, copies: 15 } } });
    expect(normalizeFigures(null)).toEqual({});
  });

  it('размер — свой у режима, ракурс — общий; до листа доходит только свой режим', () => {
    let f = patchFigure({}, ['a', 'b'], '0', { sheet: 70 });
    f = patchFigure(f, ['a'], '0', { view: 'school', side: 40 });
    expect(f).toEqual({ a: { 0: { view: 'school', sheet: 70, side: 40 } }, b: { 0: { sheet: 70 } } });
    const [task] = variantsWithFigures(variants, f, 'copies')[0].tasks;
    expect(task.figures).toEqual({ at: '0:0', items: {} });
    expect(task.statement_md).toContain('вид школьный');
    expect(variantsWithFigures(variants, f, 'side')[0].tasks[0].figures.items).toEqual({ 0: { size: 40 } });
    expect(variants[0].tasks[0].statement_md).toBe(CUBE);
    expect(dropFigureSizes(f, 'a', 'sheet').a).toEqual({ 0: { view: 'school', side: 40 } });
    expect(patchFigure(f, ['b'], '0', { sheet: null })).not.toHaveProperty('b');
  });

  it('«во всех вариантах» — задачи на том же месте с таким же чертежом, без повторов', () => {
    expect(figurePeers(variants, 0, 0, '0').map((t) => t.id)).toEqual(['a', 'b']);
    expect(figurePeers(variants, 0, 1, '0').map((t) => t.id)).toEqual(['same']);
    expect(figureOf(variants[2].tasks[0], '0')).toBe(null);
  });

  it('построение берётся из решения своего пункта, иначе — единственное', () => {
    const cut = (s) => `\`\`\`stereo\nкуб 4\nсечение ${s}\n\`\`\``;
    const many = {
      statement_md: `Куб.\n\n${CUBE}\n\n**I. Постройте**\n\n**1.** одно.\n\n**2.** другое.\n\n{галерея}\n| \`stereo: куб 4\` | \`stereo: куб 4\` |`,
      solution_md: `**1.** Так.\n\n${cut('A1BD')}\n\n**2.** Так.\n\n${cut('ACB1')}`,
    };
    expect(figureSolution(many, '1')).toContain('A1BD');
    expect(figureSolution(many, '2')).toContain('ACB1');
    expect(figureSolution(many, '0')).toBe(null);
    expect(figureSolution({ ...many, statement_md: many.statement_md.split('{галерея}')[0] }, '0')).toBe(null);
    expect(figureSolution({ statement_md: CUBE, solution_md: `Вот:\n${cut('A1BD')}\nи` }, '0')).toContain('A1BD');
  });
});

describe('чертежи листа: окно печати', () => {
  const work = { id: 'w', title: 'Куб' };
  const variants = [1, 2].map((number) => ({ number, tasks: [{ id: `t${number}`, statement_md: `Дан куб.\n\n${CUBE}`, answer: '1' }] }));
  const show = (props = {}) => render(
    <App><WorkPrintPreview work={work} variants={variants} loadStatementImages={false} onClose={() => {}} {...props} /></App>,
  );
  const wait = (ms = 900) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
  const figures = (c, at) => [...c.querySelectorAll(`[data-fig="${at}"]`)].filter((el) => !el.closest('.ps-measure, .wcp-measure'));
  const inPanel = (text) => [...document.querySelectorAll('.tss-panel button')].find((b) => b.textContent === text);
  beforeEach(() => { localStorage.clear(); vi.useFakeTimers(); });
  afterEach(() => vi.useRealTimers());

  it.each(['sheet', 'side', 'copies'])('режим %s: щелчок открывает панель, ракурс уходит во все варианты и в работу', async (printLayout) => {
    localStorage.setItem('workPrint.v2', JSON.stringify({ printLayout }));
    const onSaveLayout = vi.fn(() => Promise.resolve());
    const { container } = show({ onSaveLayout });
    await wait(50);
    const before = figures(container, '1:0:0')[0].innerHTML;
    fireEvent.click(figures(container, '0:0:0')[0].querySelector('svg'));
    await wait(300);
    fireEvent.click(inPanel('Как в тетради'));
    await wait();
    expect(onSaveLayout.mock.calls.at(-1)[0]).toMatchObject({ mode: '', figures: { t1: { 0: { view: 'school' } }, t2: { 0: { view: 'school' } } } });
    expect(figures(container, '1:0:0')[0].innerHTML).not.toBe(before);
    fireEvent.click(screen.getByText('Только в этом'));
    fireEvent.click(inPanel('Как в задаче'));
    await wait();
    expect(onSaveLayout.mock.calls.at(-1)[0].figures).toEqual({ t2: { 0: { view: 'school' } } });
    fireEvent.click(screen.getByText('Сбросить настройки чертежей'));
    await wait();
    expect(onSaveLayout.mock.calls.at(-1)[0].figures).toEqual({});
  }, 20000);

  it('сохранённая величина строит чертёж под неё; двусторонний лист настройку не теряет', async () => {
    const onSaveLayout = vi.fn(() => Promise.resolve());
    const saved = { t1: { 0: { sheet: 60 } } };
    const { container } = show({ onSaveLayout, work: { ...work, print_layout: { figures: saved } } });
    await wait(50);
    const height = (at) => Number(/height="([\d.]+)mm"/.exec(figures(container, at)[0].innerHTML)[1]);
    expect(height('0:0:0')).toBeGreaterThan(height('1:0:0') + 10);
    expect(height('0:0:0')).toBeLessThanOrEqual(60.5);
    fireEvent.click(screen.getByText('Двусторонний лист'));
    fireEvent.click(screen.getByLabelText('Дата'));
    await wait();
    expect(onSaveLayout.mock.calls.at(-1)[0]).toMatchObject({ mode: 'two-sided', showDate: false, figures: saved });
    expect(container.innerHTML).not.toContain('%fig');
  }, 20000);
});
