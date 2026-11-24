import { describe, it, expect } from 'vitest';
import {
  paginateTdfFlow, tdfHasDrawing, tdfDrawing, tdfItemLayout,
  tdfQuestionSettings, tdfVariantSettings, tdfVariantItems,
} from '../utils/tdfContent';
import { itemView } from '../utils/tdfFlowSheet';
import { tdfStats } from '../components/tdf/tdfTypes';

describe('ТДФ: совместимость содержимого', () => {
  it('учитывает прежний PNG, самостоятельный чертёж и рисунки внутри текста', () => {
    const items = [
      { drawing_image: 'old.png' },
      { drawing_md: '```stereo\nкуб 4\n```' },
      { formulation_md: '```planim\nтреугольник ABC 3 4 5\n```' },
      { short_notation_md: '`plot: x -2 2; y -2 2; f x`' },
      { formulation_md: 'Обычный текст' },
    ];
    expect(items.map(tdfHasDrawing)).toEqual([true, true, true, true, false]);
    expect(tdfStats(items).withDrawing).toBe(4);
  });

  it('контрольный рисунок не подменяется эталоном', () => {
    const item = { drawing_md: 'полный ответ', drawing_image: 'old.png' };
    expect(tdfDrawing(item).md).toBe('полный ответ');
    expect(tdfDrawing(item, true).exists).toBe(false);
  });

  it('нормализует необязательные настройки старых записей и JSON из FormData', () => {
    expect(tdfItemLayout({ print_layout: '{"position":"below","drawingPercent":50,"pageBreakBefore":true}' }))
      .toEqual({ position: 'below', drawingPercent: 50, pageBreakBefore: true });
    expect(tdfItemLayout({ print_layout: { position: 'broken', drawingPercent: 1000 } }))
      .toEqual({ position: 'right', drawingPercent: null, pageBreakBefore: false });
    expect(tdfQuestionSettings({ answerMm: 37 })).toEqual({ mode: 'auto', answerMm: 35 });
    expect(tdfQuestionSettings({ answerMm: -100, mode: 'broken' })).toEqual({ mode: 'auto', answerMm: null });
  });

  it('порядок варианта независим от эталона, пропавшие id и повторы отбрасываются', () => {
    const items = [{ id: 'a' }, { id: 'section', is_section_header: true }, { id: 'b' }];
    expect(tdfVariantItems(items, ['b', 'missing', 'a', 'section', 'b']).map(x => x.id)).toEqual(['b', 'a']);
    expect(items.map(x => x.id)).toEqual(['a', 'section', 'b']);
  });

  it('копия настроек не содержит снятые с выбора задания и не меняет исходник', () => {
    const original = { a: { mode: 'drawing', answerMm: 40 }, b: { mode: 'headers' } };
    const settings = tdfVariantSettings(['a'], original);
    settings.a.answerMm = 80;
    expect(Object.keys(settings)).toEqual(['a']);
    expect(original.a.answerMm).toBe(40);
  });

  it('ключ всегда показывает эталон, независимо от настроек опросника', () => {
    const item = { id: 'a', formulation_md: 'Ответ' };
    expect(itemView(item, { mode: 'etalon' }, { a: { mode: 'drawing' } })).toBe('etalon');
    expect(itemView(item, { mode: 'headers' }, { a: { mode: 'full' } })).toBe('etalon');
    expect(itemView(item, { mode: 'headers' }, { a: { mode: 'gaps' } })).toBe('gaps');
    expect(itemView({ type: 'geometry_formula' }, { mode: 'gaps', plainItems: 'full' })).toBe('gaps');
  });
});

describe('ТДФ: раскладка печатных листов', () => {
  const ids = pages => pages.map(page => page.map(x => x.id));
  it('не оставляет заголовок последней строкой страницы', () => {
    const items = [{ id: 'a' }, { id: 's', is_section_header: true }, { id: 'b' }];
    expect(ids(paginateTdfFlow(items, { a: 70, s: 15, b: 25 }, 100, 100))).toEqual([['a'], ['s', 'b']]);
  });
  it('сохраняет цепочку заголовков с первым пунктом', () => {
    const items = [{ id: 'a' }, { id: 's', is_section_header: true }, { id: 't', is_section_header: true }, { id: 'b' }];
    expect(ids(paginateTdfFlow(items, { a: 75, s: 10, t: 10, b: 20 }, 100, 100))).toEqual([['a'], ['s', 't', 'b']]);
  });
  it('учитывает ручной разрыв перед пунктом и перед разделом', () => {
    const items = [{ id: 'a' }, { id: 'b', print_layout: { pageBreakBefore: true } }];
    expect(ids(paginateTdfFlow(items, { a: 10, b: 10 }, 100, 100))).toEqual([['a'], ['b']]);
    expect(ids(paginateTdfFlow([{ id: 's', is_section_header: true, print_layout: { pageBreakBefore: true } }, { id: 'a' }], { s: 10, a: 10 }, 100, 100))).toEqual([['s', 'a']]);
  });
  it('не теряет и не дублирует блоки, даже если один выше страницы', () => {
    const items = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
    expect(ids(paginateTdfFlow(items, { a: 250, b: 10, c: 10 }, 80, 100))).toEqual([['a'], ['b', 'c']]);
    expect(paginateTdfFlow([], {}, 80, 100)).toEqual([[]]);
  });
});
