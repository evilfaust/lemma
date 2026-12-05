import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import SheetTask from '../print-sheet/SheetTask';
import AnswerKeyPage from '../print-sheet/AnswerKeyPage';
import { filterTaskText } from '../../utils/filterTaskText';
import { sheetOptions, sheetSpacingStyle } from '../trig/sheetOptions';
import '../print-sheet/printSheet.css';
import './WorkSideBySidePrint.css';

const MAX_FIT_PASSES = 12;
const FIT_PRECISION = 1000;

// В сохранённой работе каждый пример может начинаться одной и той же фразой.
// Убираем её только в печатной копии. Неравенство остаётся неравенством:
// не добавляем к нему «=» или «x =», как к вычислению или уравнению.
function compactStatement(text, hidePrefixes) {
  if (!hidePrefixes) return text;
  return filterTaskText((text || '').replace(/^\s*Решите неравенство\s*:?\s*/i, ''));
}

function VariantColumn({ variant, index, title, classLabel, fontSize, hideTaskPrefixes,
  lineSpacing, taskSeparators, showName, showDate, showClass, onEditTask }) {
  const areaRef = useRef(null);
  const contentRef = useRef(null);
  const measureKey = useMemo(() => ({}), [variant.tasks, title, classLabel, fontSize,
    hideTaskPrefixes, lineSpacing, taskSeparators, showName, showDate, showClass]);
  const [fit, setFit] = useState({ key: null, scale: 1 });
  const fitPasses = useRef({ key: null, count: 0 });
  // При смене оформления начинаем с полного кегля; в рамках одного замера
  // масштаб только уменьшается, чтобы расширение строки не создавало качелей.
  const scale = fit.key === measureKey ? fit.scale : 1;
  const number = variant.number || index + 1;

  const measure = useCallback(() => {
    const area = areaRef.current;
    const content = contentRef.current;
    if (!area?.clientHeight || !content?.offsetHeight) return;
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
    const fitted = Math.min(current, (area.clientHeight - 2) / content.offsetHeight, widthFit);
    // Не теряем 0,001 на двоичном округлении уже установленного масштаба.
    const next = Math.max(0.01, Math.floor((fitted + 1e-8) * FIT_PRECISION) / FIT_PRECISION);
    if (!Number.isFinite(next) || current - next < 0.0005) return;
    if (fitPasses.current.key !== measureKey) fitPasses.current = { key: measureKey, count: 0 };
    if (fitPasses.current.count >= MAX_FIT_PASSES) return;
    fitPasses.current.count += 1;
    setFit((prev) => prev.key === measureKey && prev.scale === next ? prev : { key: measureKey, scale: next });
  }, [measureKey]);

  useLayoutEffect(() => {
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    if (areaRef.current) observer.observe(areaRef.current);
    if (contentRef.current) observer.observe(contentRef.current);
    return () => observer.disconnect();
  }, [measure, scale]);

  useEffect(() => {
    let active = true;
    document.fonts?.ready?.then(() => { if (active) measure(); });
    return () => { active = false; };
  }, [measure, variant.tasks]);

  const options = {
    fontScale: fontSize / 11, showFigures: true, figureSize: 's', figurePlacement: 'below',
    answerStyle: 'none', solutionSpace: 'none', showAnswersInline: false, showTaskCode: false,
  };

  return (
    <article className="work-side-column" data-variant={number} data-fit-scale={scale}>
      <div className="work-side-area" ref={areaRef}>
        <div className="work-side-content" ref={contentRef}
          style={{ zoom: scale, width: `${91 / scale}mm` }} onLoadCapture={measure}>
          <header className="work-side-header">
            <div className="work-side-title">{title}</div>
            <strong>Вариант {number}</strong>
            {showName && <div className="work-side-field">ФИО: <span /></div>}
            {(showClass || showDate) && <div className="work-side-info">
              {showClass && <span>Класс: {classLabel || '________'}</span>}
              {showDate && <span>Дата: __________</span>}
            </div>}
          </header>
          {(variant.tasks || []).map((task, ti) => (
            <SheetTask
              key={`${ti}-${task.id || ''}`}
              task={{ ...task, statement_md: compactStatement(task.statement_md, hideTaskPrefixes), solutionSpace: undefined }}
              number={ti + 1}
              taskIndex={ti}
              options={options}
              solutionMm={0}
              contentWidthMm={91 / scale}
              editing={onEditTask ? { onEditTask, variantIndex: index } : null}
            />
          ))}
        </div>
      </div>
      {scale < 0.65 && <div className="work-side-small-warning no-print" role="status">
        Вариант {number}: много содержимого, масштаб {Math.round(scale * 100)}%. Для крупного текста выберите обычный лист.
      </div>}
    </article>
  );
}

/** Два самостоятельных варианта на A4, как в устном счёте «2 ↔». */
export default function WorkSideBySidePrint({ variants, title, classLabel = '', fontSize = 10,
  hideTaskPrefixes = true, showStudentInfo = true, showName = showStudentInfo,
  showDate = showStudentInfo, showClass = showStudentInfo, lineSpacing = 1,
  taskSeparators = true, showAnswersPage = true, onEditTask }) {
  const size = Math.max(8, Math.min(14, Number(fontSize) || 10));
  const spacing = sheetOptions({ lineSpacing }).lineSpacing;
  const pairs = [];
  // Печатаем целое число полных наборов. Для нечётного числа вариантов
  // нужны два круга: 1–2, 3–1, 2–3. Каждому достаётся одинаковый тираж,
  // а индекс источника сохраняется и у повторной копии.
  const slots = variants.length * (variants.length % 2 ? 2 : 1);
  for (let i = 0; i < slots; i += 2) {
    pairs.push([i, i + 1].map(slot => {
      const index = slot % variants.length;
      return { variant: variants[index], index };
    }));
  }
  return (
    <div className={`ps-root work-side-root${taskSeparators ? ' work-side-root--separators' : ''}`}
      style={sheetSpacingStyle(spacing, { '--work-side-font-size': `${size}pt` })}>
      {pairs.map((pair, pi) => (
        <section className="work-side-page" key={pi} aria-label={`Лист ${pi + 1}`}>
          {pair.map(({ variant, index }, j) => <VariantColumn key={j} variant={variant} index={index}
            title={title} classLabel={classLabel} fontSize={size} hideTaskPrefixes={hideTaskPrefixes}
            lineSpacing={spacing} taskSeparators={taskSeparators}
            showName={showName} showDate={showDate} showClass={showClass} onEditTask={onEditTask} />)}
        </section>
      ))}
      {showAnswersPage && <AnswerKeyPage variants={variants} variantLabel="Вариант"
        meta={{ title, classLabel }} brand="Lemma" pageNumber={pairs.length + 1} showFooter />}
    </div>
  );
}
