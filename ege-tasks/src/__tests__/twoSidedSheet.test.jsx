import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { App } from 'antd';
import WorkPrintPreview from '../components/worksheet/WorkPrintPreview';
import {
  buildSheet, isTwoSided, layoutSections, normalizeLayout, parseStatement, planSide, sheetFigure, sheetPages,
  shrinkRow, solutionFigures, splitAnswers,
} from '../utils/twoSidedSheet';
import {
  boundaryLimits, dropOwnView, entryGrow, hasBoundary, moveBoundary, ownViewNumbers, packRows, resetSide,
  setFigureHeight, setView, setWide, sideBlocks, viewOf,
} from '../utils/twoSidedPlace';
import { SCHOOL_CAMERA, bestView, evaluateScene, parseStereoBlock, sectionWidth } from '../utils/stereo';

const CUBE = '```stereo\nкуб 4 по часовой\nN на CC1 1:1\nвид 23 19\n```';
const INLINE = '`stereo: куб 4 по часовой; N на CC1 1:1; вид 23 19`';
const ANSWER = 'Пусть $a$ — длина ребра куба.\n\n3) $90^\\circ$, 4) $\\operatorname{arctg}\\frac12$.\n\n5) Прямоугольник $ABNP$. 6) $E$ на $BC$, $CE=\\frac a2$.';
const SOLUTION = `**I. Доказательства**\n\n**1.** Очевидно.\n\n${CUBE}\n\n**III. Построения**\n\n**5.** Строим.\n\n\`\`\`stereo\nкуб 4 по часовой\nN на CC1 1:1\nсечение ABN\nцвет сечения ABN зелёный\nцвет\nвид 60 20\nразмер 400 340\n\`\`\`\n\n**6.** Точка.`;

// Одна задача: пункты абзацами, чертежи — галереей в конце раздела
const ONE = {
  id: 't1', answer: ANSWER, solution_md: SOLUTION,
  statement_md: `Дан куб $ABCDA_1B_1C_1D_1$.\n\n${CUBE}\n\n**I. Докажите, что**\n\n**1.** $KN\\parallel A_1D$.\n\n**2.** прямые скрещиваются.\n\n---\n\n**II. Найдите угол**\n\n**3.** $A_1B$ и $C_1D$.\n\n**4.** $KN$ и $DD_1$.\n\n{галерея, поровну}\n|${INLINE}|${INLINE}|\n\n**III. Постройте**\n\n**5.** сечение $(ABN)$.\n\n**6.** точку $E$.\n\n{галерея}\n|${INLINE}|${INLINE}|`,
};
// То же двумя задачами: пункты в ячейках таблиц, линейки подчёркиваниями
const TWO = [
  { id: 'a', answer: 'См. доказательства в решении.', solution_md: '', statement_md: `Дан куб $ABCDA_1B_1C_1D_1$.\n\n${CUBE}\n\n**I. Докажите, что**\n\n**1.** $KN\\parallel A_1D$.  \n \u00a0\n\n**2.** прямые скрещиваются.` },
  { id: 'b', answer: ANSWER, solution_md: SOLUTION, statement_md: `**II. Найдите угол**\n\n{галерея}\n| **3.** $A_1B$ и $C_1D$.  ____________________ | **4.** $KN$ и $DD_1$.  ____________________ |\n| :---: | :---: |\n\n**III. Постройте**\n\n{галерея, без линий}\n| **5.** сечение $(ABN)$. | **6.** точку $E$. |\n| :---: | :---: |\n|   |   |\n| ${INLINE} | ${INLINE} |` },
];

const outline = (sheet) => sheet.sections.map((s) => [s.title, s.items.map((it) => `${it.no} ${it.text}`)]);

describe('двусторонний лист: разбор', () => {
  it('обе формы записи дают один и тот же лист', () => {
    const one = buildSheet({ number: 1, tasks: [ONE] });
    const two = buildSheet({ number: 1, tasks: TWO });
    expect(outline(one)).toEqual([
      ['I. Докажите, что', ['1 $KN\\parallel A_1D$.', '2 прямые скрещиваются.']],
      ['II. Найдите угол', ['3 $A_1B$ и $C_1D$.', '4 $KN$ и $DD_1$.']],
      ['III. Постройте', ['5 сечение $(ABN)$.', '6 точку $E$.']],
    ]);
    expect(outline(two)).toEqual(outline(one));
    expect(two.intro).toBe('Дан куб $ABCDA_1B_1C_1D_1$.');
    expect(two.figure).toContain('N на CC1');
    // копии общего чертежа не повторяются
    expect(two.sections.flatMap((s) => s.items).every((it) => !it.figure)).toBe(true);
  });

  it('ответы расходятся по своим номерам, формулы не режутся', () => {
    const { note, answers } = splitAnswers(ANSWER, [1, 2, 3, 4, 5, 6]);
    expect(note).toBe('Пусть $a$ — длина ребра куба.');
    expect([...answers]).toEqual([
      [3, '$90^\\circ$'], [4, '$\\operatorname{arctg}\\frac12$'], [5, 'Прямоугольник $ABNP$'], [6, '$E$ на $BC$, $CE=\\frac a2$'],
    ]);
  });

  it('оговорка — у раздела с ответами, «См. решение» в ключ не идёт, ответ без номеров не теряется', () => {
    const two = buildSheet({ number: 1, tasks: TWO });
    expect(two.sections.map((s) => s.note)).toEqual(['', 'Пусть $a$ — длина ребра куба.', '']);
    const raw = buildSheet({ number: 1, tasks: [{ ...ONE, answer: '90°; 45°' }] });
    expect(raw.sections[0].note).toBe('90°; 45°');
  });

  it('построение берётся из решения своего пункта, чертёж другого раздела не прилипает', () => {
    const figs = solutionFigures(SOLUTION, [1, 2, 3, 4, 5, 6]);
    expect([...figs.keys()]).toEqual([1, 5]);
    expect(figs.get(5)).toContain('сечение ABN');
  });

  it('варианты ответа внутри обычных задач — не пункты листа', () => {
    const tasks = [1, 2, 3].map((n) => ({ id: `t${n}`, statement_md: `Верно ли? ${n}\n\n1) да\n2) нет`, answer: String(n) }));
    const sheet = buildSheet({ number: 2, tasks });
    expect(sheet.sections.map((s) => s.items.map((it) => it.no))).toEqual([[1, 2], [3]]);
    expect(sheet.sections[0].items[0].text).toContain('1) да\n2) нет');
    expect(sheet.sections[1].items[0].answer).toBe('3');
  });

  it('список «1) 2)» внутри пункта «**1.**» остаётся текстом, таблица с данными — тоже', () => {
    const doc = parseStatement('**I. Раздел**\n\n**1.** Выберите:\n1) а\n2) б\n3) в\n\n| x | 1 |\n| --- | --- |\n| y | 5 |\n\n**2.** Дальше.');
    expect(doc.sections[0].items.map((it) => it.no)).toEqual([1, 2]);
    expect(doc.sections[0].items[0].text).toContain('3) в');
    expect(doc.sections[0].items[0].text).toContain('| y | 5 |');
  });
});

describe('двусторонний лист: раскладка', () => {
  const sheet = buildSheet({ number: 1, tasks: [ONE] });
  const layout = normalizeLayout(null, sheet.sections);

  it('по заголовкам: доказать — место, найти — линейки, построить — чертежи', () => {
    expect(layout.sections.map((s) => [s.side, s.kind])).toEqual([['front', 'work'], ['back', 'lines'], ['back', 'grid']]);
    expect(layout.view).toBe('school');
  });

  it('сохранённое сильнее умолчаний, мусор отбрасывается', () => {
    const l = normalizeLayout({ fontSize: 99, view: 'own', sections: [{ kind: 'each' }, { side: 'front', kind: 'что-то' }] }, sheet.sections);
    expect(l.fontSize).toBe(11.5);
    expect(l.view).toBe('own');
    expect(l.sections.map((s) => [s.side, s.kind])).toEqual([['front', 'each'], ['front', 'lines'], ['back', 'grid']]);
  });

  it('у каждого варианта ровно две страницы; без оборота лист односторонний', () => {
    const sheets = [sheet, buildSheet({ number: 2, tasks: TWO })];
    expect(layoutSections(sheets)).toHaveLength(3);
    const both = sheetPages(sheets, layout, [0, 1]);
    expect(both.duplex).toBe(true);
    expect(both.pages.map((p) => `${p.index}${p.side}`)).toEqual(['0front', '0back', '1front', '1back']);
    expect(both.keyPages.map((p) => p.side)).toEqual(['back', 'back']); // доказательства в ключ не идут
    const front = { ...layout, sections: layout.sections.map((s) => ({ ...s, side: 'front' })) };
    expect(sheetPages(sheets, front, [0, 1])).toMatchObject({ duplex: false, pages: [{ side: 'front' }, { side: 'front' }] });
  });

  it('чертёж в школьном виде; в ключе — без цвета и с ракурсом листа; шар не искажаем', () => {
    expect(sheetFigure(CUBE)).toContain('вид школьный');
    expect(sheetFigure(CUBE)).not.toContain('вид 23 19');
    const solved = solutionFigures(SOLUTION, [5]).get(5);
    const key = sheetFigure(solved, { view: 'own', key: true, like: CUBE });
    expect(key).toContain('вид 23 19');
    expect(key).not.toMatch(/цвет|размер|вид 60/);
    expect(key).toContain('сечение ABN');
    expect(sheetFigure('```stereo\nшар 2\nвид 30 20\n```')).toContain('вид 30 20');
  });

  it('свободная высота делится между рядами чертежей, нехватка — предупреждение', () => {
    expect(planSide({ freeMm: 140, rows: 2 })).toMatchObject({ figureMm: 70, overflow: false });
    expect(planSide({ freeMm: 400, rows: 2 }).figureMm).toBe(95);
    expect(planSide({ freeMm: 40, rows: 2 }).overflow).toBe(true);
    expect(planSide({ freeMm: -5, rows: 0 }).overflow).toBe(true);
  });
});

describe('двусторонний лист: место и размер', () => {
  const items = (...nos) => nos.map((no) => ({ no }));
  const sheet = { sections: [items(1, 2), items(3, 4), items(5, 6, 7, 8)].map((list) => ({ title: '', items: list })) };
  const place = (kind) => ({ side: 'back', kind, figure: 'l' });
  const layoutOf = (over = {}) => ({ view: 'school', items: {}, views: {}, sections: [place('work'), place('work'), place('grid')], ...over });
  const blocksOf = (layout) => sideBlocks(sheet.sections.map((section, index) => ({ section, place: layout.sections[index], index })), layout);

  it('ряды: по два, «во всю ширину» и оставшийся без пары — отдельно', () => {
    expect(packRows(items(9, 10, 11, 12))).toEqual([[9, 10], [11, 12]]);
    expect(packRows(items(9, 10, 11, 12), { 11: { wide: true } })).toEqual([[9, 10], [11], [12]]);
    expect(packRows(items(9, 10, 11), { 9: { wide: true } })).toEqual([[9], [10, 11]]);
  });

  it('чужие и битые значения отсекаются, раскладка переживает запись и чтение', () => {
    const raw = {
      items: { 9: { wide: true, area: 80, h: 45, x: 1 }, 10: { area: '80', h: NaN }, foo: { area: 50 }, 11: { h: 5000 } },
      views: { s0: 'own', 9: { yaw: 400, pitch: 20.4 }, '6:11': { yaw: 30, pitch: 15 }, 12: { yaw: 1 }, bad: 'own' },
      sections: [{ size: 60, below: true, room: 3 }, { size: 'x' }],
    };
    const once = normalizeLayout(raw, sheet.sections);
    expect(once.items).toEqual({ 9: { wide: true, area: 80, h: 45 }, 11: { h: 270 } });
    expect(once.views).toEqual({ s0: 'own', 9: { yaw: 40, pitch: 20 }, '6:11': { yaw: 30, pitch: 15 } });
    expect(once.sections[0]).toMatchObject({ size: 60, below: true, room: 3 });
    expect(once.sections[1]).not.toHaveProperty('size');
    expect(normalizeLayout(JSON.parse(JSON.stringify(once)), sheet.sections)).toEqual(once);
    expect(normalizeLayout({}, sheet.sections)).toMatchObject({ items: {}, views: {} });
  });

  it('граница между рядами переносит место, сумма не меняется; меньше минимума не отдать', () => {
    const layout = layoutOf({ sections: [{ ...place('work'), side: 'front' }, place('lines'), place('grid')] });
    const blocks = blocksOf(layout).filter((b) => b.type === 'row');
    const moved = moveBoundary(layout, blocks, [50, 50], 0, 15, 0);
    expect(moved.items).toEqual({ 5: { area: 65 }, 6: { area: 65 }, 7: { area: 35 }, 8: { area: 35 } });
    expect(boundaryLimits(blocks, [50, 50], 0, 0)).toEqual([-30, 30]);
    expect(moveBoundary(layout, blocks, [50, 50], 0, 500, 0).items[7].area).toBe(20);
    expect(hasBoundary(blocks, 1)).toBe(true);
    expect(boundaryLimits(blocks, [50, 50], 1, 12)).toEqual([-30, 12]);
    expect(resetSide(moved, blocks).items).toEqual({ 5: {}, 6: {}, 7: {}, 8: {} });
  });

  it('граница между разделами меняет их доли, а раздел и ряд делят место с оглядкой на все варианты', () => {
    const layout = layoutOf();
    const blocks = blocksOf(layout);
    expect(blocks.map((b) => b.type)).toEqual(['room', 'room', 'row', 'row']);
    const moved = moveBoundary(layout, blocks, [44, 44, 50, 50], 0, 10, 40);
    expect(moved.sections[0].room / moved.sections[1].room).toBeCloseTo(3, 1); // 30 мм сверх минимума против 10
    expect(moved.items).toEqual({});
    // Ряд растёт вверх за счёт места для решения, но не больше запаса самого тесного варианта
    expect(boundaryLimits(blocks, [44, 44, 50, 50], 1, 8)).toEqual([-8, 30]);
    expect(moveBoundary(layout, blocks, [44, 44, 50, 50], 1, -20, 8).items[5].area).toBe(58);
    expect(hasBoundary(blocks, 3)).toBe(false);
  });

  it('место после каждого пункта: доли в разделе всегда заполняют его целиком', () => {
    const layout = layoutOf({ items: { 1: { room: 0.1 }, 2: { room: 0.3 } } });
    const grow = [1, 2].map((no) => entryGrow(sheet.sections[0], layout, no));
    expect(grow[0] + grow[1]).toBeCloseTo(2);
    expect(grow[1] / grow[0]).toBeCloseTo(3);
  });

  it('чертёж независим от места: меньше ряда — ряд прежний, больше — ряд растёт в пределах запаса', () => {
    const layout = layoutOf();
    const blocks = blocksOf(layout);
    const mm = [44, 44, 50, 50];
    expect(setFigureHeight(layout, blocks, mm, 5, 35, 10).items).toEqual({ 5: { h: 35 } });
    const grown = setFigureHeight(layout, blocks, mm, 5, 90, 10).items;
    expect(grown[5]).toEqual({ h: 60, area: 60 });
    expect(grown[7]).toEqual({ area: 50 });
    expect(setWide(layout, 7, true).items[7]).toEqual({ wide: true });
  });

  it('заданные высоты не помещаются — ужимаются вместе, а не вылезают со страницы', () => {
    expect(planSide({ freeMm: 100, rows: 0, fixed: [60, 40] })).toMatchObject({ scale: 1, overflow: false });
    const tight = planSide({ freeMm: 80, rows: 0, fixed: [60, 40] });
    expect(tight.overflow).toBe(false);
    expect([60, 40].map((h) => shrinkRow(h, tight.scale))).toEqual([46.6, 33.3]);
    expect(shrinkRow(60, 1)).toBe(60);
    expect(planSide({ freeMm: 140, rows: 1, fixed: [60] })).toMatchObject({ figureMm: 80, scale: 1, overflow: false });
    expect(planSide({ freeMm: 30, rows: 0, fixed: [60, 40] }).overflow).toBe(true);
  });
});

describe('двусторонний лист: ракурс', () => {
  const base = { view: 'school', views: {} };
  it('общий — для всех, свой — только у варианта; совпавшее с общим не хранится', () => {
    const all = setView(base, { number: 6, target: 11 }, { yaw: 40, pitch: 25 });
    expect(all.views).toEqual({ 11: { yaw: 40, pitch: 25 } });
    const one = setView(all, { number: 6, target: 11, only: true }, 'own');
    expect(viewOf(one, 6, 11)).toBe('own');
    expect(viewOf(one, 5, 11)).toEqual({ yaw: 40, pitch: 25 });
    expect(ownViewNumbers(one, 11)).toEqual(['6']);
    expect(ownViewNumbers(one, 1)).toEqual([]);
    expect(dropOwnView(one, 6, 11).views).toEqual(all.views);
    expect(setView(all, { number: 6, target: 11, only: true }, { yaw: 40, pitch: 25 }).views).toEqual(all.views);
    expect(setView(one, { number: 5, target: 11 }, 'school').views).toEqual({ '6:11': 'own' });
  });

  it('поворот доходит до чертежа и до построения в ключе', () => {
    const view = { yaw: 40, pitch: 25 };
    expect(sheetFigure(CUBE, { view })).toContain('вид 40 25');
    expect(sheetFigure(CUBE, { view, key: true, like: CUBE })).toContain('вид 40 25');
    expect(sheetFigure(CUBE, { view })).not.toContain('вид 23 19');
  });

  it('«Подобрать» разворачивает сечение, видное ребром', () => {
    const model = evaluateScene(parseStereoBlock('куб 4 по часовой\nсечение A1BCD1').scene);
    // Плоскость содержит луч зрения: сечение вырождается в линию
    const edge = { yaw: 0, pitch: 45 };
    const found = bestView([model]);
    expect(sectionWidth(model, found)).toBeGreaterThan(0.35);
    expect(sectionWidth(model, found)).toBeGreaterThan(sectionWidth(model, edge));
    expect(Number.isFinite(sectionWidth(model, SCHOOL_CAMERA))).toBe(true);
    expect(bestView([])).toBe(null);
  });
});

describe('двусторонний лист: окно печати', () => {
  const work = { id: 'w', title: 'Куб', class: 10 };
  const variants = [{ number: 1, tasks: [ONE] }, { number: 2, tasks: TWO }];
  const show = (props = {}) => render(
    <App><WorkPrintPreview work={work} variants={variants} loadStatementImages={false} onClose={() => {}} {...props} /></App>,
  );
  const pages = (c, key = false) => c.querySelectorAll(`.tss-set .tss-page${key ? '[data-key]' : ':not([data-key])'}`);
  beforeEach(() => { localStorage.clear(); vi.useFakeTimers(); });
  afterEach(() => vi.useRealTimers());

  it('работа с сохранённой раскладкой открывается сразу двусторонней; ответы — только в ключе', () => {
    const { container } = show({ work: { ...work, print_layout: { mode: 'two-sided' } } });
    expect(pages(container)).toHaveLength(4);
    expect(pages(container, true)).toHaveLength(2);
    pages(container).forEach((p) => expect(p.textContent).not.toContain('Прямоугольник'));
    expect(pages(container, true)[0].textContent).toContain('Прямоугольник');
    expect(container.querySelector('.tss-page [data-side], .tss-page').textContent).toContain('Вариант 1');
    expect(isTwoSided({ mode: 'two-sided' })).toBe(true);
  });

  it('выбор режима и раскладки сохраняется в работе одним запросом, другая работа его не наследует', async () => {
    const onSaveLayout = vi.fn(() => Promise.resolve());
    const { container, unmount } = show({ onSaveLayout });
    expect(pages(container)).toHaveLength(0);
    fireEvent.click(screen.getByText('Двусторонний лист'));
    fireEvent.click(screen.getByLabelText('Дата'));
    expect(onSaveLayout).not.toHaveBeenCalled();
    await act(async () => { await vi.advanceTimersByTimeAsync(800); });
    expect(onSaveLayout).toHaveBeenCalledTimes(1);
    expect(onSaveLayout.mock.calls[0][0]).toMatchObject({ mode: 'two-sided', showDate: false });
    expect(screen.getByText('Раскладка сохранена в работе')).toBeTruthy();
    unmount();
    expect(pages(show().container)).toHaveLength(0);
  });

  it('нижний колонтитул по умолчанию есть; выключается на листах, в ключе и в замере, выбор хранится в работе', async () => {
    const onSaveLayout = vi.fn(() => Promise.resolve());
    const { container } = show({ onSaveLayout, work: { ...work, print_layout: { mode: 'two-sided', showDate: false } } });
    expect(container.querySelectorAll('.tss-set .tss-footer')).toHaveLength(6);
    fireEvent.click(screen.getByLabelText('Нижний колонтитул'));
    expect(container.querySelectorAll('.tss-footer')).toHaveLength(0);
    expect(pages(container)).toHaveLength(4);
    await act(async () => { await vi.advanceTimersByTimeAsync(800); });
    expect(onSaveLayout.mock.calls[0][0]).toMatchObject({ mode: 'two-sided', showDate: false, showFooter: false });
  });

  it('уход с экрана не теряет последнюю правку, сбой сохранения виден', async () => {
    const onSaveLayout = vi.fn(() => Promise.reject(new Error('нет связи')));
    const { unmount } = show({ onSaveLayout, work: { ...work, print_layout: { mode: 'two-sided' } } });
    fireEvent.click(screen.getByLabelText('Дата'));
    await act(async () => { await vi.advanceTimersByTimeAsync(800); });
    expect(screen.getByText(/не сохранилась в работе/)).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Класс'));
    await act(async () => { unmount(); });
    expect(onSaveLayout).toHaveBeenCalledTimes(2);
    expect(onSaveLayout.mock.calls[1][0].showClass).toBe(false);
  });

  it('копии появляются только на время печати, комплектами и до ключа', () => {
    const { container } = show({ work: { ...work, print_layout: { mode: 'two-sided' } } });
    fireEvent.change(screen.getByLabelText('Число копий'), { target: { value: '3' } });
    act(() => { window.dispatchEvent(new Event('beforeprint')); });
    expect(pages(container)).toHaveLength(12);
    const order = [...container.querySelectorAll('.tss-set .tss-page')].map((p) => (p.dataset.key ? 'key' : p.dataset.side));
    expect(order.slice(-2)).toEqual(['key', 'key']);
    act(() => { window.dispatchEvent(new Event('afterprint')); });
    expect(pages(container)).toHaveLength(4);
  });

  it('щелчок по чертежу: ракурс во всех вариантах или в одном, размер; ключ не правится', async () => {
    const onSaveLayout = vi.fn(() => Promise.resolve());
    const { container } = show({ onSaveLayout, work: { ...work, print_layout: { mode: 'two-sided' } } });
    const saved = async () => { await act(async () => { await vi.advanceTimersByTimeAsync(900); }); return onSaveLayout.mock.calls.at(-1)[0]; };
    expect(container.querySelectorAll('[data-key] .tss-edit, [data-key] .tss-boundary, .tss-measure .tss-edit')).toHaveLength(0);

    // «Как в тетради» есть и в настройках режима — ищем в панели
    const inPanel = (text) => [...document.querySelectorAll('.tss-panel button')].find((b) => b.textContent === text);
    const target = pages(container)[1].querySelector('[aria-label="Настроить чертёж: №5"]');
    fireEvent.click(target);
    await act(async () => { await vi.advanceTimersByTimeAsync(300); });
    fireEvent.click(inPanel('Как в задаче'));
    expect((await saved()).views).toEqual({ 5: 'own' });
    fireEvent.click(screen.getByText('Только в этом'));
    fireEvent.click(inPanel('Как в тетради'));
    expect((await saved()).views).toEqual({ 5: 'own', '1:5': 'school' });
    fireEvent.click(screen.getByText('Во всех вариантах'));
    expect((await saved()).views).toEqual({ 5: 'own' });
    fireEvent.click(screen.getByLabelText('Задание во всю ширину листа'));
    expect((await saved()).items).toEqual({ 5: { wide: true } });
    fireEvent.click(inPanel('Подобрать'));
    expect((await saved()).views[5]).toMatchObject({ yaw: expect.any(Number), pitch: expect.any(Number) });

    // Чертёж раздела уезжает под список, панель при этом остаётся
    fireEvent.click(pages(container)[0].querySelector('.tss-edit'));
    await act(async () => { await vi.advanceTimersByTimeAsync(300); });
    fireEvent.click(screen.getByLabelText('Под списком, а не справа'));
    expect((await saved()).sections[0].below).toBe(true);
    expect(pages(container)[0].querySelector('.tss-below .tss-figure')).toBeTruthy();
    expect(screen.getByLabelText('Под списком, а не справа')).toBeTruthy();
  }, 20000);
});
