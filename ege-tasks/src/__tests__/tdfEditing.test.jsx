import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import TDFItemModal from '../components/tdf/TDFItemModal';
import TDFVariantBuilder from '../components/tdf/TDFVariantBuilder';
import TDFManager from '../components/tdf/TDFManager';
import TDFEditor from '../components/tdf/TDFEditor';

const mocks = vi.hoisted(() => ({
  updateItem: vi.fn(), createVariant: vi.fn(), updateVariant: vi.fn(), openPlanim: vi.fn(), openStereo: vi.fn(),
  canEdit: true,
  includeSecond: false, reorder: vi.fn(),
}));
const drawing = '```planim\nтреугольник ABC 3 4 5\n```';
const source = {
  id: 'item', type: 'theorem', name: 'Теорема', order: 0,
  formulation_md: 'Эталон', drawing_md: drawing, drawing_control_md: drawing,
  print_layout: { position: 'below', drawingPercent: 50, pageBreakBefore: true },
};
const variant = { id: 'v', number: 3, title: 'Проверка', item_ids: ['item'], item_settings: { item: { mode: 'drawing', answerMm: 40 } }, print_settings: { font: 'serif', textPt: 14 } };

vi.mock('../services/pocketbase', () => ({ api: {
  updateTdfItem: (...args) => mocks.updateItem(...args),
  getTdfSet: async () => ({ id: 'set', title: 'Геометрия' }),
  getTdfItems: async () => mocks.includeSecond ? [source, { id: 'second', type: 'definition', name: 'Определение', order: 1 }] : [source],
  reorderTdfItems: (...args) => mocks.reorder(...args),
  getTdfVariants: async () => [variant],
  createTdfVariant: (...args) => mocks.createVariant(...args),
  updateTdfVariant: (...args) => mocks.updateVariant(...args),
  getTdfOverview: async () => ({ sets: [{ id: 'set', title: 'Геометрия' }], itemsBySet: { set: [source] }, variantsBySet: { set: [variant] } }),
} }));
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ canEdit: mocks.canEdit, canDelete: false }) }));
vi.mock('../hooks/useFieldInserts', () => ({ default: () => ({
  openPlanim: mocks.openPlanim, openStereo: mocks.openStereo,
  onCaret: () => () => {}, fieldCaret: () => null, tableMenu: () => ({ items: [] }), modals: null,
}) }));
vi.mock('../components/GeoGebraApplet', () => ({ default: () => <div>GeoGebra</div> }));
vi.mock('../components/shared/LatexField', async () => {
  const React = await import('react');
  return { default: React.forwardRef(({ value, onChange, onTextChange, onCaret, ...props }, ref) => <textarea {...props} ref={ref} value={value || ''} onChange={e => { onChange?.(e); onTextChange?.(e.target.value); }} />) };
});
vi.mock('../components/tdf/TDFSheetFlow', () => ({ default: ({ variantNumber, variantTitle, items }) => <div data-testid="sheet-preview">Вариант {variantNumber}: {variantTitle}, пунктов {items.length}</div> }));

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  mocks.canEdit = true;
  mocks.includeSecond = false;
  mocks.reorder.mockResolvedValue(undefined);
  mocks.updateItem.mockResolvedValue(source);
  mocks.updateVariant.mockResolvedValue(variant);
});

describe('ТДФ: редактирование без потери прежнего содержимого', () => {
  it('сохраняет чертежи и вёрстку, даже если их вкладки не открывали', async () => {
    const onSaved = vi.fn();
    render(<TDFItemModal open item={source} setId="set" nextOrder={1} onClose={() => {}} onSaved={onSaved} />);
    await waitFor(() => expect(screen.getByDisplayValue('Теорема')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));
    await waitFor(() => expect(mocks.updateItem).toHaveBeenCalled());
    const data = mocks.updateItem.mock.calls[0][1];
    expect(data.get('drawing_md')).toBe(drawing);
    expect(data.get('drawing_control_md')).toBe(drawing);
    expect(JSON.parse(data.get('print_layout'))).toEqual(source.print_layout);
    expect(data.get('formulation_md')).toBe('Эталон');
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(source, false));
  });
  it('открывает наши редакторы отдельно для эталона и заготовки', async () => {
    render(<TDFItemModal open item={source} setId="set" onClose={() => {}} onSaved={() => {}} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Чертёж' }));
    const stereoButtons = await screen.findAllByRole('button', { name: /Стерео/ });
    fireEvent.click(stereoButtons.at(-1));
    expect(mocks.openStereo).toHaveBeenLastCalledWith('drawing_control_md');
    const planimButtons = screen.getAllByRole('button', { name: /Планиметрия/ });
    fireEvent.click(planimButtons.at(-2));
    expect(mocks.openPlanim).toHaveBeenLastCalledWith('drawing_md');
    expect(screen.queryByText('GeoGebra')).toBeNull();
  });
  it('сохраняет сравнение эталона, формулы и контрольного чертежа', async () => {
    const { container } = render(<TDFItemModal open item={{ ...source, type: 'geometry_formula', short_notation_md: '$S = 42$' }} setId="set" onClose={() => {}} onSaved={() => {}} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Предпросмотр' }));
    await waitFor(() => expect(container.ownerDocument.querySelectorAll('.tdf-preview-table .tdf-drawing svg').length).toBe(2));
    expect(container.ownerDocument.querySelector('.tdf-preview-table').textContent).toContain('42');
  });
});

describe('ТДФ: сохранение варианта и доступ к материалам', () => {
  it('переставляет пункты кнопками и сохраняет фактический прежний порядок', async () => {
    mocks.includeSecond = true;
    render(<TDFEditor setId="set" onBack={() => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Поднять Определение' }));
    await waitFor(() => expect(mocks.reorder).toHaveBeenCalled());
    expect(mocks.reorder.mock.calls[0][0].map(it => [it.id, it.order])).toEqual([['second', 0], ['item', 1]]);
    expect(mocks.reorder.mock.calls[0][1]).toEqual({ item: 0, second: 1 });
  });
  it('сохраняет настройки заданий и печати, показывает номер и название в предпросмотре', async () => {
    render(<TDFVariantBuilder setId="set" onBack={() => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Редактировать вариант 3' }));
    await waitFor(() => expect(screen.getByTestId('sheet-preview').textContent).toContain('Вариант 3: Проверка'));
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));
    await waitFor(() => expect(mocks.updateVariant).toHaveBeenCalled());
    const [id, data] = mocks.updateVariant.mock.calls[0];
    expect(id).toBe('v');
    expect(data.item_settings.item).toEqual({ mode: 'drawing', answerMm: 40 });
    expect(data.print_settings).toMatchObject({ font: 'serif', textPt: 14 });
    expect(source.formulation_md).toBe('Эталон');
  });
  it('не показывает экранные карточки, viewer открывает материал для печати', async () => {
    mocks.canEdit = false;
    render(<TDFManager onOpenEditor={vi.fn()} onOpenVariants={vi.fn()} />);
    fireEvent.click(await screen.findByRole('button', { name: /Материал и печать/ }));
    await waitFor(() => expect(screen.getByTestId('sheet-preview')).toBeTruthy());
    expect(screen.queryByText('Карточки')).toBeNull();
  });
  it('не сохраняет пустой вариант опросника', async () => {
    render(<TDFVariantBuilder setId="set" onBack={() => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: /Новый вариант/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));
    await screen.findByText('Выберите хотя бы один пункт');
    expect(mocks.createVariant).not.toHaveBeenCalled();
  });
});
