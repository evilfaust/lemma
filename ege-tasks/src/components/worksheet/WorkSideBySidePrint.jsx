import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import SheetTask from '../print-sheet/SheetTask';
import AnswerKeyPage from '../print-sheet/AnswerKeyPage';
import { filterTaskText } from '../../utils/filterTaskText';
import { sheetOptions, sheetSpacingStyle } from '../trig/sheetOptions';
import { sidePages, stripDrawingHeights } from '../../utils/workSideLayout';
import { planimPrintSvgFromSpec } from '../../utils/planim/dsl';
import { psLetterMm } from '../../utils/kimImageSize';
import '../print-sheet/printSheet.css';
import './WorkSideBySidePrint.css';

const MAX_FIT_PASSES = 12;
const FIT_PRECISION = 1000;
const MM_PX = 96 / 25.4;
// Полоса: содержимое 91 × 280 мм (CSS). «По месту»: чертёж задачи получает
// ширину полосы условия без поля под ответ (там пишут «x = 14»; при чертеже
// слева поле справа, справа — слева) и равную долю высоты полосы под шапкой.
const STRIP_W_MM = 91;
const STRIP_H_MM = 279;
const NUM_COL_MM = 7.5;        // .ps-task-num 6 мм + зазор 1,5 мм
const ANSWER_ROOM_MM = 25;
const TASK_PAD_MM = 3;         // отступы задачи сверху и снизу с запасом
const HEADER_FALLBACK_MM = 24; // до первого замера шапки

const DRAWING_W_MM = STRIP_W_MM - NUM_COL_MM - ANSWER_ROOM_MM;

// Высота чертежа при всей ширине места — тем же построением, что на листе.
function planimNaturalMm(spec, letterMm) {
  try {
    const svg = planimPrintSvgFromSpec(spec, { widthMm: DRAWING_W_MM, heightMm: 400, letterMm });
    const m = /height="([\d.]+)mm"/.exec(svg);
    return m ? Number(m[1]) : null;
  } catch {
    return null;
  }
}

/** Места чертежей «по месту» по задачам под шапкой высотой headerMm. */
export function stripDrawingPlaces(tasks, headerMm, letterMm, extraMm = 0) {
  const avail = STRIP_H_MM - headerMm + extraMm;
  const heights = stripDrawingHeights(tasks, {
    availMm: avail, padMm: TASK_PAD_MM, naturalMm: spec => planimNaturalMm(spec, letterMm),
  });
  const even = Math.max(14, avail / Math.max(1, tasks.length) - TASK_PAD_MM);
  return heights.map(h => ({ widthMm: DRAWING_W_MM, heightMm: h ?? Math.round(even * 10) / 10 }));
}

// В сохранённой работе каждый пример может начинаться одной и той же фразой.
// Убираем её только в печатной копии. Неравенство остаётся неравенством:
// не добавляем к нему «=» или «x =», как к вычислению или уравнению.
function compactStatement(text, hidePrefixes) {
  if (!hidePrefixes) return text;
  return filterTaskText((text || '').replace(/^\s*Решите неравенство\s*:?\s*/i, ''));
}

// Высота содержимого без растяжки. В режиме «по высоте» колонка — flex
// фиксированной высоты, свободное место забирают распорки между задачами;
// сами задачи и шапка остаются своей высоты, поэтому складываем их.
function naturalHeight(content, spread) {
  if (!spread) return content.offsetHeight;
  let sum = 0;
  [...content.children].forEach((el) => {
    if (el.classList.contains('work-side-spacer')) return;
    const st = typeof getComputedStyle === 'function' ? getComputedStyle(el) : null;
    sum += el.offsetHeight + (parseFloat(st?.marginTop) || 0) + (parseFloat(st?.marginBottom) || 0);
  });
  return sum;
}

function VariantColumn({ variant, index, title, classLabel, fontSize, hideTaskPrefixes,
  lineSpacing, taskSeparators, showName, showDate, showClass, showVariant, figureSize,
  spread, onEditTask }) {
  const areaRef = useRef(null);
  const contentRef = useRef(null);
  const headerRef = useRef(null);
  const fitFigures = figureSize === 'fit';
  const [headerMm, setHeaderMm] = useState(HEADER_FALLBACK_MM);
  const measureKey = useMemo(() => ({}), [variant.tasks, title, classLabel, fontSize,
    hideTaskPrefixes, lineSpacing, taskSeparators, showName, showDate, showClass, showVariant,
    figureSize, spread, headerMm]);
  const [fit, setFit] = useState({ key: null, scale: 1 });
  const fitPasses = useRef({ key: null, count: 0 });
  // При смене оформления начинаем с полного кегля; в рамках одного замера
  // масштаб только уменьшается, чтобы расширение строки не создавало качелей.
  const scale = fit.key === measureKey ? fit.scale : 1;
  const number = variant.number || index + 1;

  const measure = useCallback(() => {
    const area = areaRef.current;
    const content = contentRef.current;
    const height = content ? naturalHeight(content, spread) : 0;
    if (!area?.clientHeight || !height) return;
    // Логическая ширина компенсирует zoom, поэтому шапка, ФИО и линии всегда
    // доходят до правого поля. Высоту после расширения строки меряем заново.
    const current = Number(content.style.zoom) || 1;
    // У экранных кнопок правки right:-2mm. Общий scrollWidth с ними всегда
    // шире страницы: уменьшение zoom расширяло строку и запускало новый шаг
    // без конца. Проверяем переполнение только печатаемого текста/шапки.
    let widthFit = current;
    content.querySelectorAll('.ps-task-text, .work-side-header').forEach(el => {
      if (el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1) {
        const required = content.offsetWidth + el.scrollWidth - el.clientWidth;
        widthFit = Math.min(widthFit, area.clientWidth / required);
      }
    });
    const fitted = Math.min(current, (area.clientHeight - 2) / height, widthFit);
    // Не теряем 0,001 на двоичном округлении уже установленного масштаба.
    const next = Math.max(0.01, Math.floor((fitted + 1e-8) * FIT_PRECISION) / FIT_PRECISION);
    if (!Number.isFinite(next) || current - next < 0.0005) return;
    if (fitPasses.current.key !== measureKey) fitPasses.current = { key: measureKey, count: 0 };
    if (fitPasses.current.count >= MAX_FIT_PASSES) return;
    fitPasses.current.count += 1;
    setFit((prev) => prev.key === measureKey && prev.scale === next ? prev : { key: measureKey, scale: next });
  }, [measureKey, spread]);

  useLayoutEffect(() => {
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    if (areaRef.current) observer.observe(areaRef.current);
    if (contentRef.current) {
      observer.observe(contentRef.current);
      // У растянутой колонки высота задана — следим за самими задачами.
      if (spread) [...contentRef.current.children].forEach(el => observer.observe(el));
    }
    return () => observer.disconnect();
  }, [measure, scale, spread]);

  // Высота шапки — для места чертежей «по месту». Меряется при масштабе 1
  // (новый замер начинается с полного кегля); место от масштаба не зависит,
  // иначе уменьшение колонки растило бы чертежи и наоборот.
  useLayoutEffect(() => {
    if (!fitFigures || scale !== 1) return;
    const px = headerRef.current?.offsetHeight;
    if (!px) return;
    const mm = px / MM_PX + 3; // + margin-bottom шапки
    setHeaderMm(prev => (Math.abs(prev - mm) < 0.5 ? prev : Math.round(mm * 10) / 10));
  }, [measureKey, fitFigures, scale]);

  useEffect(() => {
    let active = true;
    document.fonts?.ready?.then(() => { if (active) measure(); });
    return () => { active = false; };
  }, [measure, variant.tasks]);

  const options = {
    // «По месту» — XL в CSS (рамка во всю полосу), размер даёт drawingPlace.
    fontScale: fontSize / 11, showFigures: true, figureSize: fitFigures ? 'xl' : figureSize, figurePlacement: 'below',
    answerStyle: 'none', solutionSpace: 'none', showAnswersInline: false, showTaskCode: false,
  };
  const tasks = variant.tasks || [];
  // Запас на отступы в расчёте мест — с избытком. После замера свободный
  // остаток полосы отдаётся высоким чертежам (несколько шагов, только пока
  // колонка не уменьшена: место растёт, а масштаб 1).
  const [extra, setExtra] = useState({ key: null, mm: 0, passes: 0 });
  const extraMm = extra.key === measureKey ? extra.mm : 0;
  const places = useMemo(
    () => (fitFigures ? stripDrawingPlaces(tasks, headerMm, psLetterMm(fontSize / 11), extraMm) : null),
    [fitFigures, tasks, headerMm, fontSize, extraMm],
  );
  useLayoutEffect(() => {
    if (!fitFigures || scale !== 1) return;
    const area = areaRef.current;
    const content = contentRef.current;
    if (!area?.clientHeight || !content) return;
    const used = naturalHeight(content, spread);
    if (!used) return;
    const slackMm = (area.clientHeight - 2 - used) / MM_PX;
    const passes = extra.key === measureKey ? extra.passes : 0;
    if (slackMm < 3 || passes >= 4) return;
    setExtra({ key: measureKey, mm: extraMm + slackMm * 0.9, passes: passes + 1 });
  }, [fitFigures, scale, measureKey, extraMm, extra, spread, places]);

  return (
    <article className="work-side-column" data-variant={number} data-fit-scale={scale}>
      <div className="work-side-area" ref={areaRef}>
        <div className={`work-side-content${spread ? ' work-side-content--spread' : ''}`} ref={contentRef}
          // Растянутая колонка — во всю полосу (279 мм с запасом на округление):
          // свободное место расходится между задачами, а не копится внизу.
          style={{ zoom: scale, width: `${91 / scale}mm`, ...(spread ? { height: `${279 / scale}mm` } : {}) }}
          onLoadCapture={measure}>
          <header className="work-side-header" ref={headerRef}>
            <div className="work-side-title">{title}</div>
            {showVariant && <strong>Вариант {number}</strong>}
            {showName && <div className="work-side-field">ФИО: <span /></div>}
            {(showClass || showDate) && <div className="work-side-info">
              {showClass && <span>Класс: {classLabel || '________'}</span>}
              {showDate && <span>Дата: __________</span>}
            </div>}
          </header>
          {tasks.flatMap((task, ti) => {
            const item = (
              <SheetTask
                key={`${ti}-${task.id || ''}`}
                task={{ ...task, statement_md: compactStatement(task.statement_md, hideTaskPrefixes), solutionSpace: undefined }}
                number={ti + 1}
                taskIndex={ti}
                options={options}
                solutionMm={0}
                contentWidthMm={91 / scale}
                drawingPlace={places ? places[ti] : null}
                editing={onEditTask ? { onEditTask, variantIndex: index } : null}
              />
            );
            // Распорка после каждой задачи: место под ответ и решение рядом с
            // чертежом; разделитель (если включён) — посередине распорки.
            return spread
              ? [item, <div key={`gap-${ti}`} className="work-side-spacer" aria-hidden="true" />]
              : [item];
          })}
        </div>
      </div>
      {scale < 0.65 && <div className="work-side-small-warning no-print" role="status">
        Вариант {number}: много содержимого, масштаб {Math.round(scale * 100)}%. Для крупного текста выберите обычный лист.
      </div>}
    </article>
  );
}

/**
 * «Вертикальные полосы»: A4 режется вдоль, в каждой половине — вариант
 * целиком. Слева и справа — два разных варианта или один и тот же дважды;
 * листов всегда целое число (utils/workSideLayout.sidePages), индекс
 * источника сохраняется и у повторной копии.
 */
export default function WorkSideBySidePrint({ variants, title, classLabel = '', fontSize = 10,
  hideTaskPrefixes = true, showStudentInfo = true, showName = showStudentInfo,
  showDate = showStudentInfo, showClass = showStudentInfo, lineSpacing = 1,
  taskSeparators = true, showAnswersPage = true, pairing = 'pairs', figureSize = 's',
  spread = false, figureAlign = 'left', showVariantLabel = null, onEditTask }) {
  const align = ['left', 'center', 'right'].includes(figureAlign) ? figureAlign : 'left';
  const size = Math.max(8, Math.min(14, Number(fontSize) || 10));
  const spacing = sheetOptions({ lineSpacing }).lineSpacing;
  const showVariant = showVariantLabel ?? variants.length > 1;
  const pairs = sidePages(variants.length, pairing)
    .map(page => page.map(index => ({ variant: variants[index], index })));
  return (
    <div className={`ps-root work-side-root${taskSeparators ? ' work-side-root--separators' : ''}${align === 'center' ? '' : ` work-side-root--fig-${align}`}`}
      style={sheetSpacingStyle(spacing, { '--work-side-font-size': `${size}pt` })}>
      {pairs.map((pair, pi) => (
        <section className="work-side-page" key={pi} aria-label={`Лист ${pi + 1}`}>
          {pair.map(({ variant, index }, j) => <VariantColumn key={j} variant={variant} index={index}
            title={title} classLabel={classLabel} fontSize={size} hideTaskPrefixes={hideTaskPrefixes}
            lineSpacing={spacing} taskSeparators={taskSeparators}
            showName={showName} showDate={showDate} showClass={showClass} showVariant={showVariant}
            figureSize={figureSize} spread={spread} onEditTask={onEditTask} />)}
        </section>
      ))}
      {showAnswersPage && <AnswerKeyPage variants={variants} variantLabel="Вариант"
        meta={{ title, classLabel }} brand="Lemma" pageNumber={pairs.length + 1} showFooter />}
    </div>
  );
}
