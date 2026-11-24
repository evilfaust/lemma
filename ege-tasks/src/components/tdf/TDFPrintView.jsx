import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Alert, Button, Space } from 'antd';
import { ArrowLeftOutlined, PrinterOutlined } from '@ant-design/icons';
import MathRenderer from '../../shared/components/MathRenderer';
import TdfText from './TdfText';
import TdfDrawing from './TdfDrawing';
import { tdfDrawing } from '../../utils/tdfContent';
import MathText from '../shared/MathText';
import PrintFill from '../shared/PrintFill';
import TDFSheetSettings from './TDFSheetSettings';
import HeadEditable from './HeadEditable';
import { tdfTypeShort } from './tdfTypes';
import { printPaged } from '../../utils/printPage';
import {
  MM_PX, PAD, PAGE,
  columnPercents, columnWidthMm, contentHeightMm, contentWidthMm, drawingHeightMm,
  normalizeTdfSheetSettings, pluralRu, paginateRows, parseFormulas,
  planBlankPages, readTdfSheetSettings, writeTdfSheetSettings,
} from '../../utils/tdfSheet';
import {
  defaultSheetHead, hasHeadOverrides, isHeadFieldEdited, patchSheetHead,
  readSheetHead, resetSheetHead, resolveSheetHead, writeSheetHead,
} from '../../utils/tdfSheetHead';
import './TDFPrintView.css';

const FOOT_MM = 8;          // резерв под колонтитул и поле оценки (отступ 2.5 + строка ~5.1, замер)
const CELL_PAD_MM = 3;      // вертикальные поля ячейки (1.5 мм сверху и снизу)
const WRITE_MIN_MM = 8;     // бланк: сколько места для записи пункт получает сверх своей строки
const FORMULA_WORDS = ['формулу', 'формулы', 'формул'];
// Подписи для кнопок «Вернуть: …» у строк шапки, которые учитель стёр.
const HEAD_FIELD_NAMES = {
  kind: 'надзаголовок', title: 'название', variant: 'вариант',
  fioLabel: '«Фамилия, имя»', dateLabel: '«Дата»', note: 'инструкцию',
};

/**
 * Печатный лист ТДФ: эталонный конспект (`mode="etalon"`) и бланк устного
 * опроса (`mode="blank"`).
 *
 * Оформление — язык движка `print-sheet` (монохром, миллиметры, четыре толщины
 * линеек); геометрия и пагинация считаются в чистом `utils/tdfSheet.js`.
 *
 * Двухфазный рендер:
 *  1. measure-зона шириной ровно с полосу набора: из неё берутся высоты строк
 *     и высота шапки, а `pxPerMm` — из реальной ширины контейнера;
 *  2. строки раскладываются по страницам A4.
 *
 * 🚨 Перемер идёт после `document.fonts.ready` и после загрузки КАЖДОГО
 * чертежа: незагруженный `<img>` имеет высоту 0, строка меряется короче
 * реальной, и хвост страницы уезжает (класс багов из ege-tasks/CLAUDE.md).
 */
export default function TDFPrintView({ tdfSet, items, mode, variantNumber, variantTitle, onBack }) {
  const isBlank = mode === 'blank';
  // «Ключ» — тот же конспект, но составом одного варианта: учитель проверяет
  // ответы, не перебирая весь набор.
  const isKey = mode === 'key';

  const [settings, setSettings] = useState(() => readTdfSheetSettings());
  const patch = useCallback((p) => {
    setSettings(prev => {
      const next = normalizeTdfSheetSettings({ ...prev, ...p });
      writeTdfSheetSettings(next);
      return next;
    });
  }, []);

  // Шапка листа правится прямо на листе; правки — по набору и виду листа.
  const setId = tdfSet?.id;
  const [headEdits, setHeadEdits] = useState(() => readSheetHead(setId, mode));
  useEffect(() => { setHeadEdits(readSheetHead(setId, mode)); }, [setId, mode]);
  const headDefaults = defaultSheetHead({
    mode, tdfSet, variantNumber, variantTitle,
    columns: {
      formulation: settings.showFormulation,
      drawing: settings.showDrawing,
      notation: settings.showNotation,
    },
  });
  const head = resolveSheetHead(headDefaults, headEdits, variantNumber);
  const commitHead = (field) => (value) => {
    setHeadEdits(prev => {
      const next = patchSheetHead(prev, field, value, headDefaults, variantNumber);
      writeSheetHead(setId, mode, next);
      return next;
    });
  };
  const resetHead = () => {
    const next = resetSheetHead(headEdits, variantNumber);
    writeSheetHead(setId, mode, next);
    setHeadEdits(next);
  };
  const restoreHeadField = (field) => commitHead(field)(headDefaults[field]);
  const showsField = (f) => {
    if (f === 'variant') return isBlank || isKey;
    if (f === 'fioLabel' || f === 'dateLabel') return isBlank && settings.showFio;
    if (f === 'note') return isBlank;
    return true;
  };
  const hiddenHeadFields = Object.keys(HEAD_FIELD_NAMES)
    .filter(f => showsField(f) && !head[f] && headDefaults[f]);

  const measureRef = useRef(null);
  const headRef = useRef(null);
  const theadRef = useRef(null);
  const rowRefs = useRef({});
  const [layout, setLayout] = useState({ key: null, pages: [[]], rowHeights: null, fit: null });
  const [bump, setBump] = useState(0);

  const nonHeaderItems = useMemo(() => items.filter(i => !i.is_section_header), [items]);

  // Вариант целиком из геометрических формул печатается компактными полосками:
  // ученику достаётся узкая лента «чертёж → формула», а не лист-таблица.
  const geoMode = isBlank
    && nonHeaderItems.length > 0
    && nonHeaderItems.every(i => i.type === 'geometry_formula');

  const orientation = geoMode ? 'portrait' : settings.orientation;
  const sheet = { ...settings, orientation };

  const widthMm = contentWidthMm(sheet);
  const percents = columnPercents(sheet);
  const figHeightMm = drawingHeightMm(sheet);

  const measureKey = useMemo(() => [
    items.map(i => i.id).join(','),
    mode,
    orientation,
    settings.drawingSize,
    settings.font,
    settings.showType,
    settings.showFormulation,
    settings.showDrawing,
    settings.showNotation,
    settings.showFio,
    settings.showFooter,
    settings.showScore,
    settings.pages,
    JSON.stringify(head),
  ].join('|'), [items, mode, orientation, settings, head]);

  // Перемер после загрузки шрифтов и чертежей.
  useEffect(() => {
    if (geoMode) return undefined;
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
  }, [measureKey, geoMode]);

  useLayoutEffect(() => {
    if (geoMode) return;
    const root = measureRef.current;
    if (!root) return;

    const pxPerMm = root.offsetWidth ? root.offsetWidth / widthMm : MM_PX;
    const footMm = (settings.showFooter || (isBlank && settings.showScore)) ? FOOT_MM : 0;
    const bodyPx = (contentHeightMm(sheet) - footMm) * pxPerMm;
    // Высота шапки — вместе с нижним отступом: offsetHeight его не видит, и
    // первая страница переливалась на 3 мм.
    const headEl = headRef.current;
    const headPx = headEl
      ? headEl.offsetHeight + (parseFloat(getComputedStyle(headEl).marginBottom) || 0)
      : 0;
    // Шапка таблицы повторяется на каждом листе — её высота не достаётся строкам.
    const theadPx = theadRef.current ? theadRef.current.offsetHeight : 0;
    const firstCap = bodyPx - headPx - theadPx;
    const restCap = bodyPx - theadPx;

    const heights = {};
    items.forEach(item => {
      const el = rowRefs.current[item.id];
      if (el) heights[item.id] = el.offsetHeight;
    });

    let pages;
    let rowHeights = null;
    let fit = null;

    if (isBlank) {
      // Бланк: строки измерены без места для записи; свободное место листа
      // раздаётся пунктам поровну. Не влезает на 1 лист — уходит на 2.
      const plan = planBlankPages(items, heights, {
        pageCount: settings.pages,
        firstCapPx: firstCap,
        restCapPx: restCap,
        writeMinPx: WRITE_MIN_MM * pxPerMm,
        safetyPx: Math.ceil(2 * pxPerMm),
      });
      pages = plan.pages;
      rowHeights = plan.rowHeights;
      fit = { grew: plan.grew, tight: plan.tight, overflow: plan.overflow };
    } else {
      pages = paginateRows(items, heights, firstCap, restCap);
    }

    setLayout(prev => {
      const same = prev.key === measureKey
        && prev.pages.length === pages.length
        && prev.pages.every((p, i) => p.length === pages[i].length)
        && JSON.stringify(prev.rowHeights) === JSON.stringify(rowHeights)
        && JSON.stringify(prev.fit) === JSON.stringify(fit);
      return same ? prev : { key: measureKey, pages, rowHeights, pxPerMm, fit };
    });
    // settings/sheet намеренно вне зависимостей: всё, что меняет раскладку,
    // входит в measureKey, а объект настроек пересоздаётся каждый рендер и
    // гонял бы замеры DOM вхолостую.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [measureKey, bump, geoMode, isBlank, items]);

  const handlePrint = () => {
    printPaged({ size: `A4 ${orientation}`, margin: '0' });
  };

  const pxPerMm = layout.pxPerMm || MM_PX;

  /* ── Части листа ──────────────────────────────────────────────────────── */

  const colgroup = (
    <colgroup>
      <col style={{ width: '10mm' }} />
      {sheet.showFormulation && <col style={{ width: `${percents.formulation}%` }} />}
      {sheet.showDrawing && <col style={{ width: `${percents.drawing}%` }} />}
      {sheet.showNotation && <col style={{ width: `${percents.notation}%` }} />}
    </colgroup>
  );

  const colCount = 1 + [sheet.showFormulation, sheet.showDrawing, sheet.showNotation].filter(Boolean).length;

  /** `editable` — шапка на листе (щелчок правит); в measure-зоне — просто текст. */
  const sheetHead = (refCb, editable = false) => {
    const ed = (field, opts = {}) => (
      <HeadEditable
        value={head[field]}
        onCommit={editable ? commitHead(field) : undefined}
        edited={isHeadFieldEdited(headEdits, field, variantNumber)}
        {...opts}
      />
    );
    return (
      <div className="tdfp-head" ref={refCb}>
        <div className="tdfp-head__top">
          <div className="tdfp-head__main">
            {head.kind && <div className="tdfp-head__kind">{ed('kind')}</div>}
            {head.title && <div className="tdfp-head__title">{ed('title')}</div>}
          </div>
          {(isBlank || isKey) && head.variant && (
            <div className="tdfp-head__variant">{ed('variant')}</div>
          )}
        </div>

        {isBlank && settings.showFio && (head.fioLabel || head.dateLabel) && (
          <div className="tdfp-head__fields">
            {head.fioLabel && (
              <div className="tdfp-head__field">
                <span>{ed('fioLabel')}</span>
                <span className="tdfp-head__field-line" />
              </div>
            )}
            {head.dateLabel && (
              <div className="tdfp-head__field tdfp-head__field--date">
                <span>{ed('dateLabel')}</span>
                <span className="tdfp-head__field-line" />
              </div>
            )}
          </div>
        )}

        {isBlank && head.note && (
          <div className="tdfp-head__note">{ed('note', { multiline: true })}</div>
        )}
      </div>
    );
  };

  const tableHead = (ref) => (
    <thead className="tdfp-thead" ref={ref}>
      <tr>
        <th>№</th>
        {sheet.showFormulation && <th>{isBlank ? 'Пункт и формулировка' : 'Формулировка'}</th>}
        {sheet.showDrawing && <th>Чертёж</th>}
        {sheet.showNotation && <th>Краткая запись</th>}
      </tr>
    </thead>
  );

  /**
   * Высота поля для записи. `null` — зона измерения бланка: строка меряется
   * без места для записи (его потом раздаёт planBlankPages), поэтому поле
   * схлопывается до содержимого.
   */
  const fieldStyle = (heightMm) => {
    if (heightMm) return { height: `${heightMm}mm`, minHeight: 0 };
    return isBlank ? { minHeight: 0 } : undefined;
  };

  /** Поле для записи: разлиновка считается точно под размер ячейки. */
  const writeField = (column, heightMm) => (
    <div className="tdfp-field" style={fieldStyle(heightMm)}>
      {(heightMm || !isBlank) && (
        <PrintFill
          fill={settings.fill}
          tone={settings.fillTone}
          heightMm={heightMm || 12}
          widthMm={Math.max(0, columnWidthMm(sheet, column) - 4)}
        />
      )}
    </div>
  );

  const renderRow = (item, num, refCb, rowHeightPx) => {
    const rowStyle = rowHeightPx ? { height: `${rowHeightPx}px` } : undefined;
    const fieldMm = rowHeightPx ? Math.max(0, rowHeightPx / pxPerMm - CELL_PAD_MM) : 0;

    if (item.is_section_header) {
      return (
        <tr key={item.id} ref={refCb} className="tdfp-row" style={rowStyle}>
          <td className="tdfp-cell" colSpan={colCount}>
            <div className="tdfp-head__kind">{item.section_title}</div>
          </td>
        </tr>
      );
    }

    const isGeoFormula = item.type === 'geometry_formula';
    const hideFormula = isBlank && isGeoFormula && item.formula_control_hidden !== false;

    // 🚨 В бланке обычный пункт чертежа НЕ получает — его рисует ученик, это
    // часть ответа. Исключение — гео-формула: там печатается контрольный
    // чертёж (фигура без обозначений), по нему и пишется формула.
    const hasDrawing = tdfDrawing(item, isBlank).exists;

    return (
      <tr key={item.id} ref={refCb} className="tdfp-row" style={rowStyle}>
        <td className="tdfp-cell tdfp-cell--num">
          <span className="tdfp-num">{num}</span>
          {!isBlank && settings.showType && item.type && (
            // Короткая подпись: полное слово «Определение» в колонке 10 мм
            // разваливается переносом на три строки.
            <span className="tdfp-type">{tdfTypeShort(item.type)}</span>
          )}
        </td>

        {sheet.showFormulation && (
          <td className="tdfp-cell">
            {isBlank ? (
              <div className="tdfp-field" style={fieldStyle(fieldMm)}>
                {fieldMm > 0 && (
                  <PrintFill
                    fill={settings.fill}
                    tone={settings.fillTone}
                    heightMm={fieldMm}
                    widthMm={Math.max(0, columnWidthMm(sheet, 'formulation') - 4)}
                  />
                )}
                <div className="tdfp-name">
                  {/* В бланке тип пункта — в строке названия, а не под номером:
                      там он делал каждую строку выше на 4 мм, и на альбомный
                      лист помещалось вдвое меньше пунктов. */}
                  {settings.showType && item.type && (
                    <span className="tdfp-type tdfp-type--inline">{tdfTypeShort(item.type)}</span>
                  )}
                  <MathText text={item.question_md || item.name || '—'} />
                </div>
              </div>
            ) : (
              <>
                <div className="tdfp-name"><MathText text={item.name || '—'} /></div>
                <div className="tdfp-text">
                  {item.formulation_md
                    ? <TdfText md={item.formulation_md} seed={item.id} />
                    : <span className="tdfp-empty">—</span>}
                </div>
              </>
            )}
          </td>
        )}

        {sheet.showDrawing && (
          <td className="tdfp-cell">
            {hasDrawing ? (
              <div className="tdfp-fig">
                <TdfDrawing item={item} control={isBlank} maxHeightMm={figHeightMm} widthMm={Math.max(10, columnWidthMm(sheet, 'drawing') - 4)} textPt={settings.orientation === 'portrait' ? 9 : 10} />
              </div>
            ) : isBlank ? (
              writeField('drawing', fieldMm)
            ) : (
              <span className="tdfp-empty">—</span>
            )}
          </td>
        )}

        {sheet.showNotation && (
          <td className="tdfp-cell">
            {(isBlank && (hideFormula || !isGeoFormula))
              ? writeField('notation', fieldMm)
              : (
                <div className="tdfp-text">
                  {item.short_notation_md
                    ? <TdfText md={item.short_notation_md} seed={item.id} />
                    : <span className="tdfp-empty">—</span>}
                </div>
              )}
          </td>
        )}
      </tr>
    );
  };

  const footer = (pageIdx, pageCount) => {
    const showScore = isBlank && settings.showScore && pageIdx === pageCount - 1;
    if (!settings.showFooter && !showScore) return null;
    return (
      <div className="tdfp-foot">
        {showScore ? (
          <span className="tdfp-foot__score">
            Оценка
            <span className="tdfp-foot__line" />
          </span>
        ) : <span />}
        {settings.showFooter && (
          <span className="tdfp-foot__page">
            {tdfSet?.title} · лист {pageIdx + 1} из {pageCount}
          </span>
        )}
      </div>
    );
  };

  /* ── Гео-формат: компактные полоски ───────────────────────────────────── */

  const geoStrips = () => {
    const title = (variantTitle || tdfSet?.title || '').trim();
    return Array.from({ length: settings.geoStrips }, (_, stripIdx) => (
      <div key={stripIdx} className="tdfp-strip">
        <div className="tdfp-strip__head">
          <span className="tdfp-strip__title">{title}</span>
          <span className="tdfp-strip__fio">
            ФИ
            <span className="tdfp-strip__fio-line" />
          </span>
        </div>
        <ol className="tdfp-strip__list">
          {nonHeaderItems.map((item, i) => {
            const showFormula = item.formula_control_hidden === false;
            const formulas = parseFormulas(item.short_notation_md);
            return (
              <li key={item.id} className="tdfp-strip__item">
                <span className="tdfp-strip__num">{i + 1}.</span>
                <div className="tdfp-strip__fig">
                  {tdfDrawing(item, true).exists
                    ? <TdfDrawing item={item} control widthMm={45} maxHeightMm={35} />
                    : <div className="tdfp-strip__fig--empty" />}
                </div>
                <div className="tdfp-strip__formulas">
                  {item.name && <div className="tdfp-strip__name"><MathText text={item.name} /></div>}
                  {formulas.length > 1 && (
                    <div className="tdfp-strip__hint">
                      Запишите {formulas.length} {pluralRu(formulas.length, FORMULA_WORDS)}:
                    </div>
                  )}
                  {showFormula && item.short_notation_md ? (
                    <div className="tdfp-text"><TdfText md={item.short_notation_md} seed={item.id} /></div>
                  ) : (
                    formulas.map((f, idx) => (
                      <div key={idx} className="tdfp-strip__row">
                        <span className="tdfp-strip__lhs"><MathRenderer content={f.lhs} /></span>
                        <span className="tdfp-strip__line" />
                      </div>
                    ))
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      </div>
    ));
  };

  /* ── Сборка ───────────────────────────────────────────────────────────── */

  const rootClass = [
    'tdfp-root',
    `tdfp-root--${orientation}`,
    settings.font === 'serif' ? 'tdfp-root--serif' : '',
  ].filter(Boolean).join(' ');

  const pages = layout.key === measureKey ? layout.pages : null;
  const pageClass = `tdfp-page${orientation === 'portrait' ? ' tdfp-page--portrait' : ''}`;

  let globalNum = 0;

  return (
    <div className={rootClass}>
      <div className="tdfp-toolbar no-print">
        <div className="tdfp-toolbar__row">
          <Button icon={<ArrowLeftOutlined />} onClick={onBack}>Назад</Button>
          <span className="tdfp-toolbar__title">
            {isBlank
              ? `Бланк опроса · вариант ${variantNumber}${variantTitle ? ` — ${variantTitle}` : ''}`
              : isKey
                ? `Ключ учителя · вариант ${variantNumber}`
                : 'Эталонный конспект'}
          </span>
          <span className="tdfp-toolbar__hint">
            {pages ? `${pages.length} ${pluralRu(pages.length, ['лист', 'листа', 'листов'])} A4` : 'считаем раскладку…'}
          </span>
          <Button type="primary" icon={<PrinterOutlined />} onClick={handlePrint}>Печать</Button>
        </div>
        <div className="tdfp-toolbar__row">
          <TDFSheetSettings settings={settings} patch={patch} isBlank={isBlank} geoMode={geoMode} />
        </div>
        {isBlank && !geoMode && layout.key === measureKey && layout.fit && (
          layout.fit.overflow ? (
            <Alert
              type="error" showIcon
              message="Не влезает даже на 2 листа: названия пунктов занимают всё место. Выключите лишние колонки, уменьшите чертёж или разделите вариант."
            />
          ) : layout.fit.tight ? (
            <Alert
              type="warning" showIcon
              message="Влезает впритык: места для записи мало. Попробуйте книжный лист, меньший чертёж или меньше пунктов в варианте."
            />
          ) : layout.fit.grew ? (
            <Alert
              type="info" showIcon
              message="На один лист пункты не помещаются с местом для записи — бланк разложен на 2 листа. Хотите на один — попробуйте книжный лист или меньше пунктов."
            />
          ) : null
        )}
        {!geoMode && (
          <div className="tdfp-toolbar__row tdfp-toolbar__head">
            <span className="tdfp-toolbar__hint">
              Шапку можно править прямо на листе — щёлкните по тексту. Пустая строка не печатается.
            </span>
            {hiddenHeadFields.length > 0 && (
              <span className="tdfp-toolbar__hint">
                Вернуть:{' '}
                {hiddenHeadFields.map(f => (
                  <Button key={f} size="small" type="link" onClick={() => restoreHeadField(f)}>
                    {HEAD_FIELD_NAMES[f]}
                  </Button>
                ))}
              </span>
            )}
            {hasHeadOverrides(headEdits) && (
              <Button size="small" onClick={resetHead}>Сбросить шапку</Button>
            )}
          </div>
        )}
        {geoMode && (
          <div className="tdfp-toolbar__hint">
            Вариант целиком из геометрических формул — печатается компактными полосками: чертёж и место для формулы.
          </div>
        )}
      </div>

      {/* Зона измерения: ширина ровно с полосу набора */}
      {!geoMode && (
        <div className="tdfp-measure" ref={measureRef} style={{ width: `${widthMm}mm` }}>
          {sheetHead(headRef)}
          <table className="tdfp-table">
            {colgroup}
            {tableHead(theadRef)}
            <tbody>
              {items.map(item => renderRow(item, 0, el => { rowRefs.current[item.id] = el; }))}
            </tbody>
          </table>
        </div>
      )}

      <div className="tdfp-pages">
        {geoMode ? (
          <div className={`${pageClass} tdfp-page--geo`}>{geoStrips()}</div>
        ) : pages ? (
          pages.map((pageItems, pageIdx) => (
            <div key={pageIdx} className={pageClass}>
              {pageIdx === 0 && sheetHead(undefined, true)}
              <table className="tdfp-table">
                {colgroup}
                {tableHead()}
                <tbody>
                  {pageItems.map(item => {
                    if (!item.is_section_header) globalNum++;
                    const rowH = layout.rowHeights ? layout.rowHeights[item.id] : undefined;
                    return renderRow(item, globalNum, undefined, rowH);
                  })}
                </tbody>
              </table>
              {footer(pageIdx, pages.length)}
            </div>
          ))
        ) : (
          <div className={pageClass} />
        )}
      </div>
    </div>
  );
}
