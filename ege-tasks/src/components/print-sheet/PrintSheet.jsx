import { useState, useRef, useMemo, useLayoutEffect, useEffect } from 'react';
import SheetHeader from './SheetHeader';
import SheetTask from './SheetTask';
import AnswerKeyPage from './AnswerKeyPage';
import { figureSizeVars } from '../../utils/kimImageSize';
import {
  MM, TASK_GAP_PX, SOLUTION_GAP_MM, SOLUTION_SPACE_MM, COLUMN_GAP_MM,
  attachTail, bodyFirstMm, bodyRestMm, bodyWidthMm, columnWidthMm, marginsOf,
  isHalfSheet, minFirstCapMm, pageClassName, pageHeightMm,
  paginateByHeight, paginateFixedCount, paginateIntoColumns, taskSolutionMm,
} from './geometry';
import './printSheet.css';

export { paginateByHeight, paginateFixedCount, paginateIntoColumns };

const DEFAULT_OPTIONS = {
  answerStyle: 'line',      // 'none' | 'line' | 'box'
  solutionSpace: 'none',    // 'none' | 's' | 'm' | 'l' | 'xl' | 'fit'
  solutionFill: 'grid',
  tasksPerPage: 6,          // для solutionSpace='fit'
  fitFigures: false,       // уменьшать рисунки ради заданного числа задач
  hideTaskPrefixes: false,
  showTaskCode: false,
  showAnswersInline: false,
  fontScale: 1,
  fontFamily: 'sans',
  showFooter: true,
  figureSize: 'm',          // общий размер чертежей: s | m | l | xl
  showFigures: true,
  figurePlacement: 'below', // below | right | left — чертёж сбоку, текст обтекает
  italic: false,            // условия курсивом (формулы KaTeX не трогает)
  solutionFrame: true,      // рамка зоны решения; false — чистое место
  gridTone: 'dark',         // линии клетки/линейки: 'dark' | 'light' | 'dots'
};

// Меньше этой доли остальные чертежи ради заданных вручную не ужимаем
const OWN_FIT_MIN = 0.55;

/* ── Страницы одного варианта ───────────────────────────────────────────────*/
function VariantPages({
  variant, variantIndex, meta, headerMode, layout, options, variantLabel,
  showVariant, brand, pageOffset, onPageCount, editing, tail, columns, margins,
  pageFormat,
}) {
  const tasks = useMemo(
    () => (variant.tasks || []).map((t, i) => ({
      ...t, __key: `${variant.number}-${i}-${t.id}`, __no: i + 1,
    })),
    [variant.tasks, variant.number]
  );

  const items = tasks;

  // Зона решения: фиксированная (S/M/L/XL) или «N на лист» — тогда высоту
  // считает пагинация из остатка страницы.
  const workbook = layout === 'workbook';
  // «N на лист» — одноколоночный режим: в двух колонках «остаток высоты» делить
  // не на что (см. AppearanceSection — там пункт просто не показывается).
  const fitMode = workbook && options.solutionSpace === 'fit' && columns === 1;
  const fixedSolutionMm = workbook && !fitMode
    ? (SOLUTION_SPACE_MM[options.solutionSpace] ?? 0)
    : 0;
  // Своё место задачи — только там, где лист вообще даёт место (workbook)
  const solutionOf = (task, sheetMm) => (workbook ? taskSolutionMm(task, sheetMm) : 0);

  const [pages, setPages] = useState(null);
  const [tick, setTick] = useState(0);
  const taskRefs = useRef({});
  const headRef = useRef(null);
  const tailRef = useRef(null);

  // Перемер при смене содержимого/настроек — в ключ входит ТЕКСТ, а не только id
  // (правка задачи не меняет id, но меняет высоту).
  const measureKey = useMemo(() => [
    layout, headerMode, columns, margins, pageFormat,
    options.answerStyle, options.solutionSpace, options.solutionFill,
    options.tasksPerPage, options.fitFigures, options.hideTaskPrefixes, options.showTaskCode,
    options.showAnswersInline, options.fontScale, options.fontFamily, options.showFooter,
    options.italic, options.figureSize, options.showFigures, options.figurePlacement,
    meta.instruction, meta.notes, meta.notesTitle, meta.title, meta.subtitle,
    meta.eyebrow, meta.classLabel, meta.dateLabel, meta.duration,
    meta.showStudentFields, meta.showClassField,
    tail ? '1' : '0',
    tasks.map(t => `${t.__key}|${t.statement_md || ''}|${t.answer || ''}|${t.has_image ? 1 : 0}|${t.figureUrl ? t.figureUrl.length : 0}|${t.kimImageSize || 'm'}|${t.figurePlacement || ''}|${t.showFigure === false ? 0 : 1}|${t.solutionSpace ?? ''}|${t.figures ? JSON.stringify(t.figures.items) : ''}`).join('§'),
  ].join('¦'), [tasks, layout, headerMode, options, meta, tail, columns, margins, pageFormat]);

  // Смена оформления начинает подгонку с выбранного учителем размера.
  // Шрифты и картинки при загрузке могут потребовать дополнительного уменьшения.
  // Размеры, заданные у чертежей вручную, подгонка не меняет — ужимаются остальные.
  // Не хватает и этого — оставляем листу обычные размеры, а задачи переходят
  // на следующий (кроме задачи длиннее листа: ей помогает только уменьшение).
  const [figureFit, setFigureFit] = useState({ key: '', scale: 1 });
  const ownSizes = tasks.some((t) => Object.keys(t.figures?.items || {}).length > 0);
  const fitFigures = fitMode && options.fitFigures && options.showFigures !== false;
  const figureScale = fitFigures && figureFit.key === measureKey ? figureFit.scale : 1;

  // Шрифты KaTeX догружаются асинхронно — после готовности меряем заново.
  useEffect(() => {
    if (typeof document === 'undefined' || !document.fonts?.ready) return undefined;
    let alive = true;
    document.fonts.ready.then(() => { if (alive) setTick(t => t + 1); });
    return () => { alive = false; };
  }, []);

  useLayoutEffect(() => {
    if (!tasks.length) { setPages([]); return; }

    const heights = new Map();
    items.forEach((it) => {
      const el = taskRefs.current[it.__key];
      if (el) heights.set(it.__key, el.offsetHeight);
    });

    const headPx = headRef.current?.offsetHeight || 0;
    const tailPx = tail ? (tailRef.current?.offsetHeight || 0) : 0;
    const withFoot = options.showFooter !== false;
    const firstCap = Math.max(
      bodyFirstMm(withFoot, margins, pageFormat) * MM - headPx,
      minFirstCapMm(pageFormat) * MM
    );
    const restCap = bodyRestMm(withFoot, margins, pageFormat) * MM;

    if (fitMode) {
      // Здесь место под хвост уже вычтено из остатка страницы самой
      // пагинацией — остаётся отметить, на какой странице он печатается.
      const raw = paginateFixedCount(
        tasks, heights, options.tasksPerPage, firstCap, restCap, TASK_GAP_PX, tailPx
      );
      const count = Math.max(1, Math.floor(options.tasksPerPage));
      const fits = raw.every((p, i) => {
        const used = p.items.reduce((sum, task) => {
          const ownMm = solutionOf(task, 0);
          return sum + (heights.get(task.__key) || 0) + (ownMm > 0 ? (ownMm + SOLUTION_GAP_MM) * MM : 0);
        }, 0) + TASK_GAP_PX * (p.items.length - 1)
          + (i === raw.length - 1 && tailPx ? tailPx + TASK_GAP_PX : 0);
        return p.items.length === Math.min(count, tasks.length - i * count)
          && used <= (i === 0 ? firstCap : restCap);
      });
      const fit = figureFit.key === measureKey ? figureFit : { scale: 1 };
      if (fitFigures && !fits && !fit.gaveUp && figureScale > 0.1) {
        const long = fit.long ?? tasks.some((t) => (heights.get(t.__key) || 0) > restCap);
        if (ownSizes && !long && figureScale * 0.85 < OWN_FIT_MIN) setFigureFit({ key: measureKey, scale: 1, gaveUp: true });
        else setFigureFit({ key: measureKey, long, scale: Math.max(0.1, Math.round(figureScale * 0.85 * 1000) / 1000) });
        return;
      }
      setPages(raw.map((p, i) => ({
        columns: [p.items], solutionMm: p.solutionMm, tail: !!tail && i === raw.length - 1,
        fitOverflow: !fits,
      })));
      return;
    }

    // Зона решения меряется не в DOM, а прибавляется к измеренной высоте:
    // так в measure-зоне живёт одна «голая» задача на все режимы.
    // Своё место задачи (task.solutionSpace) перебивает лист.
    const withSolution = new Map();
    items.forEach((it) => {
      const mm = solutionOf(it, fixedSolutionMm);
      const extraPx = mm > 0 ? (mm + SOLUTION_GAP_MM) * MM : 0;
      withSolution.set(it.__key, (heights.get(it.__key) || 0) + extraPx);
    });

    const raw = columns > 1
      ? paginateIntoColumns(items, withSolution, firstCap, restCap, TASK_GAP_PX, columns)
        .map(pageCols => ({ columns: pageCols, solutionMm: fixedSolutionMm }))
      : paginateByHeight(items, withSolution, firstCap, restCap)
        .map(pageItems => ({ columns: [pageItems], solutionMm: fixedSolutionMm }));

    setPages(tail
      ? attachTail(raw, tailPx, firstCap, restCap, withSolution, TASK_GAP_PX)
      : raw.map(p => ({ ...p, tail: false })));
  }, [measureKey, tick, figureScale, figureFit.gaveUp]);

  // 🚨 Чертежи грузятся асинхронно. Пока <img> не загружен, его высота — 0
  // (kimImageImgStyle задаёт только max-height), и задача с чертежом меряется
  // на несколько сантиметров короче, чем будет. Пагинация набивает страницу
  // «лишними» задачами, после загрузки картинок хвост выезжает за лист.
  // Поэтому ждём каждую картинку и перемеряем.
  useEffect(() => {
    const pending = Object.values(taskRefs.current)
      .filter(Boolean)
      .flatMap(el => [...el.querySelectorAll('img')])
      .filter(img => !img.complete);
    if (!pending.length) return undefined;

    const bump = () => setTick(t => t + 1);
    pending.forEach(img => {
      img.addEventListener('load', bump);
      img.addEventListener('error', bump);
    });
    return () => pending.forEach(img => {
      img.removeEventListener('load', bump);
      img.removeEventListener('error', bump);
    });
  }, [measureKey, tick]);

  const list = pages || [];

  useEffect(() => { onPageCount?.(variant.number, list.length); }, [list.length, variant.number]);

  const header = (
    <SheetHeader
      meta={meta}
      mode={headerMode}
      variantLabel={variantLabel}
      variantNumber={variant.number}
      tasksCount={tasks.length}
      showVariant={showVariant}
    />
  );

  const colWidthMm = columnWidthMm(margins, columns, pageFormat);

  const renderItem = (item, solutionMm) => (
    <SheetTask
      key={item.__key}
      task={item}
      number={item.__no}
      taskIndex={item.__no - 1}
      options={options}
      solutionMm={solutionOf(item, solutionMm)}
      sheetSolutionMm={solutionMm}
      contentWidthMm={colWidthMm}
      figureScale={figureScale}
      editing={editing ? { ...editing, variantIndex } : null}
    />
  );

  return (
    <>
      {/* Фаза измерения — вне экрана. Шапка меряется шириной листа, задачи —
          шириной колонки, «голыми» (без зоны решения и без кнопок правки). */}
      <div className="ps-measure ps-measure--head" aria-hidden="true">
        {/* flow-root: нижний отступ шапки (4 мм до задач) иначе «проваливается»
            за обёртку и в offsetHeight не попадает — первая страница
            считалась на 4 мм длиннее настоящей, и в режиме «N на лист»
            колонтитул уезжал на отдельный лист. */}
        <div ref={headRef} style={{ display: 'flow-root' }}>{header}</div>
        {tail && <div ref={tailRef}>{tail}</div>}
      </div>

      <div className="ps-measure" aria-hidden="true">
        {items.map(it => (
          <div key={it.__key} ref={(el) => { taskRefs.current[it.__key] = el; }}>
            <SheetTask task={it} number={it.__no} taskIndex={it.__no - 1} options={options} contentWidthMm={colWidthMm} figureScale={figureScale} />
          </div>
        ))}
      </div>

      {fitFigures && list.some(page => page.fitOverflow) && (
        <div className="ps-fit-warning no-print" role="status">
          {ownSizes
            ? `С заданными размерами чертежей ${options.tasksPerPage} задач на листе не помещаются — часть перешла дальше. `
            : `Уменьшения рисунков недостаточно для ${options.tasksPerPage} задач на листе. `}
          Уменьшите {ownSizes ? 'чертежи, ' : ''}кегль, место для решения у отдельных задач или число задач на листе.
        </div>
      )}

      {list.map((page, i) => (
        <section
          className={`${pageClassName(pageFormat, pageOffset + i)}${page.tail ? ' ps-page--tail' : ''}`}
          key={`${variant.number}-p${i}`}
        >
          {i === 0 ? header : (
            <div className="ps-runhead">
              <span>{meta.title}{meta.classLabel ? ` · ${meta.classLabel}` : ''}</span>
              {showVariant && <span>{variantLabel} {variant.number}</span>}
            </div>
          )}

          <div className={columns > 1 ? 'ps-body ps-body--cols' : 'ps-body'}>
            {columns > 1
              ? page.columns.map((colItems, ci) => (
                <div className="ps-col" key={`col-${ci}`}>
                  {colItems.map(item => renderItem(item, page.solutionMm))}
                </div>
              ))
              : (page.columns[0] || []).map(item => renderItem(item, page.solutionMm))}
          </div>

          {page.tail && <div className="ps-tail">{tail}</div>}

          {options.showFooter !== false && (
            <div className="ps-foot">
              <span>{meta.footerNote || brand}</span>
              <span>{pageOffset + i + 1}</span>
            </div>
          )}
        </section>
      ))}
    </>
  );
}

/**
 * Печатный лист A4 — общий движок «Входной контрольной» и «Листа задач».
 *
 * Монохром — цвета нет намеренно (лист живёт на ч/б принтере), иерархия
 * держится кеглем и толщиной линеек. Пагинация честная: задачи измеряются в
 * скрытой зоне той же ширины, что и лист, и раскладываются по страницам по
 * реальным высотам — с перемером после загрузки шрифтов KaTeX и чертежей.
 *
 * @param {Array} variants — [{ number, tasks: [...] }]
 * @param {Object} meta — шапка листа (заголовок, класс, инструкция, поля)
 * @param {'full'|'compact'} headerMode — полная шапка или строка-заголовок
 * @param {'sheet'|'workbook'} layout — 'workbook' включает зону решения
 * @param {Object} options — см. DEFAULT_OPTIONS
 * @param {Object} editing — правка на экране: { dragDropHandlers, onEditTask,
 *   onReplaceTask }; в печать не идёт
 * @param {Function} renderTail — (variant) => ReactNode, блок в конце варианта
 *   (шифровка). Печатается во всю ширину листа под колонками; в пагинации
 *   участвует своей высотой — не влез под задачами, уезжает на свою страницу
 * @param {number} columns — колонок на листе (1 или 2); раскладку считает
 *   пагинация, задачи меряются шириной колонки
 * @param {'normal'|'narrow'} margins — поля листа (см. MARGIN_PRESETS)
 * @param {'a4'|'half'} pageFormat — 'half' печатает две страницы (варианта) на
 *   одном листе A4: страница становится половиной высоты, лист режется поперёк
 * @param {ReactNode} keyExtra — блок в конце листа ответов (у шифровки —
 *   загаданная фраза)
 * @param {Function} onPageCounts — (map номер варианта → число страниц)
 */
export default function PrintSheet({
  variants = [],
  meta = {},
  headerMode = 'full',
  layout = 'sheet',
  options = {},
  variantLabel = 'Вариант',
  brand = 'Lemma',
  showAnswersPage = true,
  editing = null,
  renderTail = null,
  columns = 1,
  margins = 'normal',
  pageFormat = 'a4',
  keyExtra = null,
  onPageCounts = null,
}) {
  const [pageCounts, setPageCounts] = useState({});

  // Сколько страниц занял каждый вариант — наружу. По этому числу генератор
  // шифровки понимает, что лист перестал влезать в половину A4, и говорит об
  // этом учителю ДО печати.
  useEffect(() => { onPageCounts?.(pageCounts); }, [pageCounts]);

  const opts = { ...DEFAULT_OPTIONS, ...options };
  // Обратная совместимость: входная контрольная передаёт answerLine.
  if (options.answerStyle === undefined && options.answerLine !== undefined) {
    opts.answerStyle = options.answerLine ? 'line' : 'none';
  }

  // Надпись «Вариант N» в шапке, колонтитуле и ключе. По умолчанию появляется
  // сама, когда вариантов больше одного; meta.showVariant (true/false) —
  // явное решение учителя и перебивает авто-режим в обе стороны.
  const showVariant = meta.showVariant != null
    ? !!meta.showVariant
    : (variants.length > 1 || !!meta.alwaysShowVariant);
  const cols = Math.max(1, Math.min(3, Math.floor(columns) || 1));

  const handlePageCount = (num, count) =>
    setPageCounts(prev => (prev[num] === count ? prev : { ...prev, [num]: count }));

  // Сквозная нумерация страниц по вариантам
  let offset = 0;
  const offsets = variants.map(v => {
    const at = offset;
    offset += pageCounts[v.number] || 1;
    return at;
  });

  if (!variants.length) return null;

  // Геометрия листа и размер чертежей раздаются CSS-переменными: их должны
  // видеть и страницы, и measure-зона (она обязана быть шириной с колонку).
  const m = marginsOf(margins, pageFormat);
  const rootClass = [
    'ps-root',
    opts.fontFamily === 'serif' ? 'ps-root--serif' : '',
    opts.italic ? 'ps-root--italic' : '',
    opts.solutionFrame === false ? 'ps-root--noframe' : '',
    opts.gridTone === 'light' || opts.gridTone === 'dots' ? `ps-root--grid-${opts.gridTone}` : '',
    opts.showFigures === false ? 'ps-root--nofig' : '',
    isHalfSheet(pageFormat) ? 'ps-root--half' : '',
  ].filter(Boolean).join(' ');

  return (
    <div
      className={rootClass}
      style={{
        '--ps-scale': opts.fontScale,
        '--ps-pad-x': `${m.x}mm`,
        '--ps-pad-top': `${m.top}mm`,
        '--ps-pad-bot': `${m.bottom}mm`,
        '--ps-col-gap': `${COLUMN_GAP_MM}mm`,
        '--ps-cols': cols,
        '--ps-page-h': `${pageHeightMm(pageFormat)}mm`,
        '--ps-body-w': `${bodyWidthMm(margins, pageFormat)}mm`,
        '--ps-measure-w': `${columnWidthMm(margins, cols, pageFormat)}mm`,
        ...figureSizeVars(opts.figureSize),
      }}
    >
      {variants.map((v, i) => (
        <VariantPages
          key={v.number}
          variant={v}
          variantIndex={i}
          meta={meta}
          headerMode={headerMode}
          layout={layout}
          options={opts}
          variantLabel={variantLabel}
          showVariant={showVariant}
          brand={brand}
          pageOffset={offsets[i]}
          onPageCount={handlePageCount}
          editing={editing}
          tail={renderTail ? renderTail(v) : null}
          columns={cols}
          margins={margins}
          pageFormat={pageFormat}
        />
      ))}

      {showAnswersPage && (
        <AnswerKeyPage
          variants={variants}
          variantLabel={variantLabel}
          // В ключе заголовок варианта скрываем только когда вариант один:
          // при нескольких без него не понять, чьи это ответы.
          showVariantTitle={showVariant || variants.length > 1}
          meta={meta}
          brand={brand}
          pageNumber={offset + 1}
          showFooter={opts.showFooter}
          pageClass={pageClassName(pageFormat, offset)}
          extra={keyExtra}
        />
      )}
    </div>
  );
}
