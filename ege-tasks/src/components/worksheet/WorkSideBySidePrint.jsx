import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import SheetTask from '../print-sheet/SheetTask';
import AnswerKeyPage from '../print-sheet/AnswerKeyPage';
import { filterTaskText } from '../../utils/filterTaskText';
import { sheetOptions, sheetSpacingStyle } from '../trig/sheetOptions';
import '../print-sheet/printSheet.css';
import './WorkSideBySidePrint.css';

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
  const [scale, setScale] = useState(1);
  const number = variant.number || index + 1;

  const measure = useCallback(() => {
    const area = areaRef.current;
    const content = contentRef.current;
    if (!area?.clientHeight || !content?.offsetHeight) return;
    // offsetHeight/scrollWidth не зависят от zoom: следующий замер не начинает
    // снова увеличивать уже уменьшенный вариант. Запас защищает печать от
    // округлений в дробные пиксели. Содержимое нигде не обрезается.
    const fit = Math.min(1, (area.clientHeight - 2) / content.offsetHeight,
      area.clientWidth / Math.max(content.offsetWidth, content.scrollWidth));
    const next = Math.max(0.01, Math.floor(fit * 1000) / 1000);
    setScale((prev) => prev === next ? prev : next);
  }, []);

  useLayoutEffect(() => {
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    if (areaRef.current) observer.observe(areaRef.current);
    if (contentRef.current) observer.observe(contentRef.current);
    return () => observer.disconnect();
  }, [measure, variant.tasks, title, classLabel, fontSize, hideTaskPrefixes,
    lineSpacing, taskSeparators, showName, showDate, showClass]);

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
        <div className="work-side-content" ref={contentRef} style={{ zoom: scale }} onLoadCapture={measure}>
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
              contentWidthMm={91}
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
