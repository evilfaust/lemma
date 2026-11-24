import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Alert, Button, Segmented, Space, Switch, Tooltip, Typography } from 'antd';
import { ArrowLeftOutlined, PrinterOutlined, EditOutlined } from '@ant-design/icons';
import TDFItemBody from './TDFItemBody';
import TdfDrawing from './TdfDrawing';
import { tdfQuestionSettings, paginateTdfFlow } from '../../utils/tdfContent';
import PrintFill, { PRINT_FILL_TONE_OPTIONS } from '../shared/PrintFill';
import MathText from '../shared/MathText';
import { tdfTypeLabel } from './tdfTypes';
import { printPaged } from '../../utils/printPage';
import { MM_PX, pluralRu } from '../../utils/tdfSheet';
import {
  FLOW_DRAWING_SHARE, SPACE_FACTORS, TEXT_PT_OPTIONS,
  answerSpaceMm, flowContentHeightMm, flowContentWidthMm, flowSummary, hasOwnNumber,
  itemView, normalizeFlowSettings, readFlowSettings, writeFlowSettings,
} from '../../utils/tdfFlowSheet';
import './TDFSheetFlow.css';

const { Text } = Typography;

const MODE_OPTIONS = [
  { value: 'etalon', label: 'Эталон' },
  { value: 'gaps', label: 'С пропусками' },
  { value: 'headers', label: 'Только заголовки' },
];
const MODE_TITLES = { etalon: 'Конспект', gaps: 'Лист с пропусками', headers: 'Лист для записи' };
const FILL_OPTIONS = [
  { value: 'grid', label: 'Клетка' },
  { value: 'lines', label: 'Линейка' },
  { value: 'blank', label: 'Пусто' },
];
const FONT_OPTIONS = [
  { value: 'sans', label: 'Гротеск' },
  { value: 'serif', label: 'Антиква' },
];

function Row({ label, hint, children }) {
  const text = <Text style={{ fontSize: 13 }}>{label}</Text>;
  return (
    <Space size={6}>
      {hint ? <Tooltip title={hint}>{text}</Tooltip> : text}
      {children}
    </Space>
  );
}

/**
 * «Лист» ТДФ: пункты набора потоком на A4 книжном — номер, название, под ним
 * текст пункта (формулы, свойства, графики). Три вида: эталон, с пропусками,
 * только заголовки (место для записи по высоте эталона).
 *
 * Двухфазный рендер, как у конспекта: measure-зона шириной с полосу набора →
 * высоты блоков → `paginateTdfFlow`. 🚨 Перемер — после `document.fonts.ready`
 * и загрузки каждого чертежа (незагруженный <img> имеет высоту 0).
 */
export default function TDFSheetFlow({ tdfSet, items, variantNumber, variantTitle, onBack, embedded = false, initialMode, itemSettings = {}, onEditItem, persistSettings = true, initialSettings, onSettingsChange, allowPrint = true, fixedMode = false }) {
  const [settings, setSettings] = useState(() => normalizeFlowSettings({ ...readFlowSettings(), ...initialSettings, ...(initialMode ? { mode: initialMode } : {}) }));
  const patch = (p) => {
    const next = normalizeFlowSettings({ ...settings, ...p });
    setSettings(next);
    if (persistSettings) writeFlowSettings(next);
    onSettingsChange?.(next);
  };

  const widthMm = flowContentWidthMm();
  const measureRef = useRef(null);
  const headRef = useRef(null);
  const blockRefs = useRef({});
  const bodyRefs = useRef({});
  const [bump, setBump] = useState(0);
  const [layout, setLayout] = useState({ key: null, pages: null, spaces: {}, oversized: [], pxPerMm: MM_PX });

  const summary = useMemo(() => flowSummary(items, settings, itemSettings), [items, settings, itemSettings]);

  const measureKey = useMemo(() => [
    JSON.stringify(items.map(({ geogebra_base64, geogebra_base64_control, ...content }) => content)), JSON.stringify(itemSettings),
    tdfSet?.title, tdfSet?.class_number, variantTitle, variantNumber,
    settings.mode, settings.plainItems, settings.spaceFactor, settings.font,
    settings.textPt, settings.drawingSize, settings.showFio, settings.showFooter, settings.showType,
  ].join('|'), [items, settings, itemSettings, tdfSet?.title, tdfSet?.class_number, variantTitle, variantNumber]);

  useEffect(() => {
    let alive = true;
    const trigger = () => { if (alive) setBump(b => b + 1); };
    document.fonts?.ready?.then(trigger).catch(() => {});
    const root = measureRef.current;
    if (!root) return () => { alive = false; };
    const pending = Array.from(root.querySelectorAll('img')).filter(img => !img.complete);
    pending.forEach(img => {
      img.addEventListener('load', trigger, { once: true });
      img.addEventListener('error', trigger, { once: true });
    });
    return () => {
      alive = false;
      pending.forEach(img => {
        img.removeEventListener('load', trigger);
        img.removeEventListener('error', trigger);
      });
    };
  }, [measureKey]);

  useLayoutEffect(() => {
    const root = measureRef.current;
    if (!root) return;
    const pxPerMm = root.offsetWidth ? root.offsetWidth / widthMm : MM_PX;
    const bodyCap = flowContentHeightMm(settings) * pxPerMm;
    const headPx = headRef.current ? headRef.current.offsetHeight : 0;

    const heights = {};
    const spaces = {};
    for (const item of items) {
      const block = blockRefs.current[item.id];
      if (!block) continue;
      let h = block.offsetHeight;
      if (!item.is_section_header && itemView(item, settings, itemSettings) === 'header') {
        // В measure-зоне у такого пункта нарисован ЭТАЛОН — по нему и место.
        const body = bodyRefs.current[item.id];
        const bodyPx = body ? body.offsetHeight : 0;
        const question = tdfQuestionSettings(itemSettings[item.id]);
        const space = question.answerMm || answerSpaceMm(bodyPx / pxPerMm, settings.spaceFactor);
        spaces[item.id] = space;
        h = h - bodyPx + space * pxPerMm;
      }
      heights[item.id] = h;
    }
    const oversized = items.filter(it => heights[it.id] > bodyCap).map(it => it.name || it.section_title || 'Без названия');
    const pages = paginateTdfFlow(items, heights, bodyCap - headPx, bodyCap);

    setLayout(prev => {
      const same = prev.key === measureKey
        && prev.pages?.length === pages.length
        && prev.pages.every((p, i) => p.map(x => x.id).join(',') === pages[i].map(x => x.id).join(','))
        && JSON.stringify(prev.spaces) === JSON.stringify(spaces)
        && JSON.stringify(prev.oversized) === JSON.stringify(oversized);
      return same ? prev : { key: measureKey, pages, spaces, oversized, pxPerMm };
    });
    // settings входят в measureKey
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [measureKey, bump, items]);

  const drawingShare = FLOW_DRAWING_SHARE[settings.drawingSize];

  /* ── Части листа ──────────────────────────────────────────────────────── */

  const sheetTitle = (() => {
    const t = (variantTitle || tdfSet?.title || '').trim();
    const cls = tdfSet?.class_number ? ` ${tdfSet.class_number} класс.` : '';
    return `ТДФ «${t}».${cls}`;
  })();

  const sheetHead = (refCb) => (
    <div className="tdfs-head" ref={refCb}>
      {settings.showFio ? (
        <div className="tdfs-head__fio">
          <span>ФИ</span>
          <span className="tdfs-head__line" />
        </div>
      ) : <span />}
      <div className="tdfs-head__title">
        {sheetTitle}
        {variantNumber ? <span className="tdfs-head__variant"> Вариант {variantNumber}</span> : null}
      </div>
    </div>
  );

  const itemBody = (item, view) => (
    <TDFItemBody item={item} view={view} drawingPercent={drawingShare * 100} widthMm={widthMm - 9} textPt={settings.textPt} />
  );

  /**
   * Блок пункта. В measure-зоне (`measure`) у пункта «только заголовок»
   * рисуется эталон — по его высоте считается место для записи.
   */
  const renderBlock = (item, num, { measure = false } = {}) => {
    if (item.is_section_header) {
      return (
        <div key={item.id} className="tdfs-section" ref={measure ? (el => { blockRefs.current[item.id] = el; }) : undefined}>
          {item.section_title}
          {!measure && onEditItem && <Button className="no-print" size="small" type="text" icon={<EditOutlined />} aria-label={`Редактировать раздел ${item.section_title}`} onClick={() => onEditItem(item)} />}
        </div>
      );
    }
    const view = itemView(item, settings, itemSettings);
    const displayName = view === 'header' ? (item.question_md || item.name || '') : (item.name || '');
    const ownNum = hasOwnNumber(displayName);
    const typeLabel = settings.showType && item.type ? `${tdfTypeLabel(item.type)}. ` : '';
    const spaceMm = layout.spaces[item.id];
    const question = tdfQuestionSettings(itemSettings[item.id]);
    const withDrawing = view === 'header' && question.mode === 'drawing';

    let body;
    if (view === 'header') {
      const h = spaceMm || 20;
      body = (
        <>
          {withDrawing && <TdfDrawing item={item} control widthMm={60} textPt={settings.textPt} />}
          {measure ? (
            <div ref={el => { bodyRefs.current[item.id] = el; }}>
              {itemBody(item, 'etalon')}
            </div>
          ) : (
            <div className="tdfs-space" style={{ height: `${h}mm` }}>
              <PrintFill fill={settings.fill} tone={settings.fillTone} heightMm={h} widthMm={widthMm - 10} />
            </div>
          )}
        </>
      );
    } else {
      body = itemBody(item, view);
    }

    return (
      <div
        key={item.id}
        className="tdfs-item"
        ref={measure ? (el => { blockRefs.current[item.id] = el; }) : undefined}
      >
        <div className="tdfs-item__head">
          {!ownNum && <span className="tdfs-item__num">{num}.</span>}
          <span className="tdfs-item__name">{typeLabel}<MathText text={displayName} /></span>
          {!measure && onEditItem && <Button className="no-print" size="small" type="text" icon={<EditOutlined />} aria-label={`Редактировать ${item.name || 'пункт'}`} onClick={() => onEditItem(item)} /> }
        </div>
        {body && (
          <div className="tdfs-item__body">
            {body}
          </div>
        )}
      </div>
    );
  };

  const numbered = useMemo(() => {
    let n = 0;
    const map = {};
    for (const item of items) {
      if (!item.is_section_header) { n += 1; map[item.id] = n; }
    }
    return map;
  }, [items]);

  const pages = layout.key === measureKey ? layout.pages : null;

  const rootClass = [
    'tdfs-root', embedded ? 'tdfs-root--embedded' : '',
    settings.font === 'serif' ? 'tdfs-root--serif' : '',
  ].filter(Boolean).join(' ');

  const summaryText = [
    summary.etalon && `целиком: ${summary.etalon}`,
    summary.gaps && `с пропусками: ${summary.gaps}`,
    summary.header && `только заголовок: ${summary.header}`,
  ].filter(Boolean).join(' · ');

  return (
    <div className={rootClass} style={{ '--tdfs-pt': `${settings.textPt}pt` }}>
      <div className="tdfs-toolbar no-print">
        {layout.oversized.length > 0 && <Alert type="warning" showIcon message="Есть пункты выше страницы" description={`Уменьшите размер текста или чертежа либо разделите пункт: ${layout.oversized.join(' · ')}. Содержимое не обрезается.`} />}
        <div className="tdfs-toolbar__row">
          {onBack && <Button icon={<ArrowLeftOutlined />} onClick={onBack}>Назад</Button>}
          <span className="tdfs-toolbar__title">
            {MODE_TITLES[settings.mode]}{variantNumber ? ` · вариант ${variantNumber}` : ''}
          </span>
          <span className="tdfs-toolbar__hint">
            {pages ? `${pages.length} ${pluralRu(pages.length, ['лист', 'листа', 'листов'])} A4` : 'считаем раскладку…'}
          </span>
          {allowPrint && <Button type="primary" disabled={!items.length || !pages} icon={<PrinterOutlined />} onClick={() => printPaged({ size: 'A4 portrait', margin: '0' })}>
            Печать / PDF
          </Button>}
        </div>
        <div className="tdfs-toolbar__row">
          {!fixedMode && <Segmented value={settings.mode} onChange={v => patch({ mode: v })} options={MODE_OPTIONS} />}
          {settings.mode === 'gaps' && (
            <Row
              label="Пункты без пропусков:"
              hint="В тексте пункта нет ни одного пропуска [[…]] — печатать его целиком (как образец) или оставить место для записи."
            >
              <Segmented
                size="small"
                value={settings.plainItems}
                onChange={v => patch({ plainItems: v })}
                options={[{ value: 'full', label: 'целиком' }, { value: 'header', label: 'место для записи' }]}
              />
            </Row>
          )}
          {(settings.mode === 'headers' || (settings.mode === 'gaps' && settings.plainItems === 'header')) && (
            <>
              <Row label="Место:" hint="Высота места для записи = высота эталонного ответа × множитель (почерк крупнее печати).">
                <Segmented
                  size="small"
                  value={settings.spaceFactor}
                  onChange={v => patch({ spaceFactor: v })}
                  options={SPACE_FACTORS.map(f => ({ value: f, label: `×${String(f).replace('.', ',')}` }))}
                />
              </Row>
              <Row label="Разлиновка:">
                <Segmented size="small" value={settings.fill} onChange={v => patch({ fill: v })} options={FILL_OPTIONS} />
              </Row>
              {settings.fill !== 'blank' && (
                <Row label="Линии:" hint="Насколько заметна клетка/линейка при печати. Светлая и точки не спорят с почерком.">
                  <Segmented size="small" value={settings.fillTone} onChange={v => patch({ fillTone: v })} options={PRINT_FILL_TONE_OPTIONS} />
                </Row>
              )}
            </>
          )}
        </div>
        <div className="tdfs-toolbar__row">
          <Row label="Кегль:">
            <Segmented size="small" value={settings.textPt} onChange={v => patch({ textPt: v })} options={TEXT_PT_OPTIONS.map(v => ({ value: v, label: `${v}` }))} />
          </Row>
          <Row label="Шрифт:">
            <Segmented size="small" value={settings.font} onChange={v => patch({ font: v })} options={FONT_OPTIONS} />
          </Row>
          <Row label="Чертёж:">
            <Segmented size="small" value={settings.drawingSize} onChange={v => patch({ drawingSize: v })} options={['s', 'm', 'l'].map(v => ({ value: v, label: v.toUpperCase() }))} />
          </Row>
          <Row label="ФИ"><Switch size="small" checked={settings.showFio} onChange={v => patch({ showFio: v })} /></Row>
          <Row label="Тип пункта"><Switch size="small" checked={settings.showType} onChange={v => patch({ showType: v })} /></Row>
          <Row label="Колонтитул"><Switch size="small" checked={settings.showFooter} onChange={v => patch({ showFooter: v })} /></Row>
          {summaryText && <span className="tdfs-toolbar__hint">{summaryText}</span>}
        </div>
      </div>

      {/* Зона измерения: ширина ровно с полосу набора */}
      <div className="tdfs-measure" ref={measureRef} style={{ width: `${widthMm}mm` }}>
        {sheetHead(headRef)}
        {items.map(item => renderBlock(item, numbered[item.id], { measure: true }))}
      </div>

      <div className="tdfs-pages">
        {pages ? pages.map((pageItems, pageIdx) => (
          <div key={pageIdx} className="tdfs-page">
            <div className="tdfs-page__body">
              {pageIdx === 0 && sheetHead()}
              {pageItems.map(item => renderBlock(item, numbered[item.id]))}
            </div>
            {settings.showFooter && (
              <div className="tdfs-foot">
                <span>{tdfSet?.title}</span>
                <span>лист {pageIdx + 1} из {pages.length}</span>
              </div>
            )}
          </div>
        )) : <div className="tdfs-page" />}
      </div>
    </div>
  );
}
