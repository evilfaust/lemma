import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import TDFSheetFlow from '../components/tdf/TDFSheetFlow';
import TDFItemBody from '../components/tdf/TDFItemBody';
import TDFPrintView from '../components/tdf/TDFPrintView';
import TDFCardsPrint from '../components/tdf/TDFCardsPrint';

vi.mock('../services/pocketbase', () => ({ api: {
  getTdfItemDrawingUrl: item => `https://example.test/${item.drawing_image}`,
  getTdfItemControlDrawingUrl: item => `https://example.test/${item.drawing_image_control}`,
} }));

const tdfSet = { id: 'set', title: 'Геометрия', class_number: 10 };
const planim = '```planim\nтреугольник ABC 3 4 5\n```';
const stereo = '```stereo\nкуб 4\n```';

beforeEach(() => localStorage.clear());

describe('ТДФ: единый блок на печати', () => {
  it('рисует планиметрию и стереометрию вектором, сохраняет заданную вёрстку', () => {
    const { container } = render(<TDFItemBody item={{ id: 'a', drawing_md: `${planim}\n${stereo}`, formulation_md: 'Теорема', print_layout: { position: 'above', drawingPercent: 60 } }} />);
    expect(container.querySelectorAll('svg').length).toBe(2);
    expect(container.querySelector('.tdfs-item__content--above')).toBeTruthy();
    expect(container.querySelector('.tdfs-item__fig').style.width).toBe('60%');
  });
  it('в опроснике скрывает полную формулу и использует только контрольный чертёж', () => {
    const { container } = render(<TDFItemBody view="gaps" item={{ id: 'a', type: 'geometry_formula', short_notation_md: '$S = 12345$', drawing_md: stereo, drawing_control_md: planim }} />);
    expect(container.textContent).not.toContain('12345');
    expect(container.querySelectorAll('.tdfs-formula-slot').length).toBe(1);
    expect(container.querySelector('.planim-figure-svg')).toBeTruthy();
    expect(container.querySelector('.stereo-figure:not(.planim-figure-svg)')).toBeFalsy();
  });
  it('сохраняет режим явно видимой формулы в контрольном листе', () => {
    const { container } = render(<TDFItemBody view="gaps" item={{ id: 'a', type: 'geometry_formula', short_notation_md: '$S = 12345$', formula_control_hidden: false }} />);
    expect(container.textContent).toContain('12345');
  });
  it('таблица-конспект и печатные карточки поддерживают новый чертёж', async () => {
    const item = { id: 'a', name: 'Треугольник', type: 'theorem', drawing_md: planim, formulation_md: 'Теорема' };
    const table = render(<TDFPrintView tdfSet={tdfSet} items={[item]} mode="etalon" onBack={() => {}} />);
    await waitFor(() => expect(table.container.querySelector('.tdfp-fig .planim-figure-svg svg')).toBeTruthy());
    table.unmount();
    const cards = render(<TDFCardsPrint tdfSet={tdfSet} items={[item]} onBack={() => {}} />);
    expect(cards.container.querySelector('.tdfc-fig .planim-figure-svg svg')).toBeTruthy();
  });
  it('прежние PNG остаются доступны в эталоне и контроле', () => {
    const { container } = render(<TDFItemBody view="gaps" item={{ id: 'a', drawing_image: 'etalon.png', drawing_image_control: 'control.png' }} />);
    expect(container.querySelector('img').src).toBe('https://example.test/control.png');
  });
});

describe('ТДФ: бланк и ключ одного варианта', () => {
  const items = [{ id: 'a', name: 'Площадь', question_md: 'Запишите формулу площади', formulation_md: 'Секретный эталон', drawing_md: stereo, drawing_control_md: planim }];
  it('печатает вопрос, заготовку и выбранное место для письменного ответа', async () => {
    const { container } = render(<TDFSheetFlow tdfSet={tdfSet} items={items} initialMode="headers" itemSettings={{ a: { mode: 'drawing', answerMm: 45 } }} persistSettings={false} />);
    await waitFor(() => expect(container.querySelector('.tdfs-pages .tdfs-space')).toBeTruthy());
    const pages = container.querySelector('.tdfs-pages');
    expect(pages.textContent).toContain('Запишите формулу площади');
    expect(pages.textContent).not.toContain('Секретный эталон');
    expect(pages.querySelector('.tdfs-space').style.height).toBe('45mm');
    expect(pages.querySelector('.planim-figure-svg')).toBeTruthy();
    expect(pages.querySelector('.stereo-figure:not(.planim-figure-svg)')).toBeFalsy();
  });
  it('в ключе показывает полный материал, а не настройки скрытия из опросника', async () => {
    const { container } = render(<TDFSheetFlow tdfSet={tdfSet} items={items} initialMode="etalon" itemSettings={{ a: { mode: 'drawing', answerMm: 45 } }} persistSettings={false} />);
    await waitFor(() => expect(container.querySelector('.tdfs-pages').textContent).toContain('Секретный эталон'));
    expect(container.querySelector('.tdfs-pages .stereo-figure:not(.planim-figure-svg)')).toBeTruthy();
    expect(container.querySelector('.tdfs-pages .tdfs-space')).toBeFalsy();
  });
  it('нумерует вопрос, даже если название эталонного пункта уже содержит номер', async () => {
    const { container } = render(<TDFSheetFlow tdfSet={tdfSet} items={[{ ...items[0], name: '7. Площадь' }]} initialMode="headers" persistSettings={false} />);
    await waitFor(() => expect(container.querySelector('.tdfs-pages .tdfs-item__num')?.textContent).toBe('1.'));
    expect(container.querySelector('.tdfs-pages').textContent).toContain('Запишите формулу площади');
  });
  it('предпросмотр в окне не предлагает печатать скрытый порталом лист', async () => {
    render(<TDFSheetFlow tdfSet={tdfSet} items={items} allowPrint={false} initialSettings={{ textPt: 14, font: 'serif' }} />);
    expect(screen.queryByRole('button', { name: 'Печать / PDF' })).toBeNull();
    expect(document.querySelector('.tdfs-root--serif').style.getPropertyValue('--tdfs-pt')).toBe('14pt');
  });
});
