import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import SheetTask from '../print-sheet/SheetTask';
import AnswerKeyPage from '../print-sheet/AnswerKeyPage';
import CutLine from '../shared/CutLine';
import { figureSizeVars } from '../../utils/kimImageSize';
import {
  COPIES_PAGE_PAD_MM, COPY_PAD_MM, CUT_MM, MM_PX, copiesPages, copyContentWidthMm,
  planCopies, printedVariantIndexes,
} from '../../utils/workCopies';
import '../print-sheet/printSheet.css';
import './WorkCopiesPrint.css';

/** Содержимое полосы — ОДНО на замер и на лист, иначе высоты разойдутся. */
function CopyContent({ variant, index, title, classLabel, showVariant, showName, showClass,
  showDate, options, editing }) {
  const number = variant.number || index + 1;
  const widthMm = copyContentWidthMm();
  return (
    <div className="wcp-content">
      <header className="wcp-header">
        <div className="wcp-head-row">
          <span className="wcp-title">{title}</span>
          {showVariant && <span className="wcp-variant">Вариант {number}</span>}
        </div>
        {(showName || showClass || showDate) && (
          <div className="wcp-fields">
            {showName && <span className="wcp-field wcp-field--name">Фамилия, имя <i /></span>}
            {showClass && <span className="wcp-field wcp-field--class">Класс {classLabel ? <b>{classLabel}</b> : <i />}</span>}
            {showDate && <span className="wcp-field wcp-field--date">Дата <i /></span>}
          </div>
        )}
      </header>
      <div className="wcp-tasks">
        {(variant.tasks || []).map((task, ti) => (
          <SheetTask
            key={`${ti}-${task.id || ''}`}
            task={{ ...task, solutionSpace: undefined }}
            number={ti + 1}
            taskIndex={ti}
            options={options}
            solutionMm={0}
            contentWidthMm={widthMm}
            editing={editing}
          />
        ))}
      </div>
    </div>
  );
}

/**
 * «Копии на листе»: вариант несколько раз на A4 полосами одной высоты с
 * линией отреза. Высота полосы = (лист − поля − отрезы) / k; k в «Авто» —
 * сколько помещается самый длинный из печатаемых вариантов (utils/workCopies).
 */
export default function WorkCopiesPrint({
  variants, title, classLabel = '', perPage = 'auto', variantMode = 'each', fontSize = 11,
  fontFamily = 'sans', hideTaskPrefixes = false, taskSeparators = true, spread = true,
  answerLine = false, figureSize = 's', figurePlacement = 'right', cutLines = true,
  showName = true, showClass = false, showDate = true, showVariantLabel = null,
  showAnswersPage = true, onEditTask, onPlan,
}) {
  const indexes = useMemo(() => printedVariantIndexes(variants.length, variantMode),
    [variants.length, variantMode]);
  const showVariant = showVariantLabel ?? variants.length > 1;
  const options = useMemo(() => ({
    fontScale: (Number(fontSize) || 11) / 11, showFigures: true, figureSize, figurePlacement,
    answerStyle: answerLine ? 'line' : 'none', solutionSpace: 'none', solutionFill: 'blank',
    hideTaskPrefixes, showAnswersInline: false, showTaskCode: false,
  }), [fontSize, figureSize, figurePlacement, answerLine, hideTaskPrefixes]);

  // ── Замер содержимого ──────────────────────────────────────────────────────
  const [heights, setHeights] = useState({});
  const [tick, setTick] = useState(0);
  const measureRefs = useRef({});
  const measureKey = useMemo(() => JSON.stringify([
    indexes, title, classLabel, showVariant, showName, showClass, showDate, options, fontFamily,
    taskSeparators, indexes.map(i => (variants[i]?.tasks || []).map(t => `${t.id}|${t.statement_md}|${JSON.stringify(t.figures?.items || {})}`)),
  ]), [indexes, title, classLabel, showVariant, showName, showClass, showDate, options, fontFamily,
    taskSeparators, variants]);

  useLayoutEffect(() => {
    const next = {};
    indexes.forEach((i) => {
      const el = measureRefs.current[i];
      if (el) next[i] = el.offsetHeight / MM_PX;
    });
    setHeights(next);
  }, [measureKey, tick, indexes]);

  // Шрифты (KaTeX) догружаются асинхронно — меряем заново.
  useEffect(() => {
    if (typeof document === 'undefined' || !document.fonts?.ready) return undefined;
    let alive = true;
    document.fonts.ready.then(() => { if (alive) setTick(v => v + 1); });
    return () => { alive = false; };
  }, []);

  // Незагруженная картинка имеет высоту 0 — ждём и меряем заново.
  useEffect(() => {
    const pending = Object.values(measureRefs.current)
      .filter(Boolean)
      .flatMap(el => [...el.querySelectorAll('img')])
      .filter(img => !img.complete);
    if (!pending.length) return undefined;
    const bump = () => setTick(v => v + 1);
    pending.forEach((img) => {
      img.addEventListener('load', bump);
      img.addEventListener('error', bump);
    });
    return () => pending.forEach((img) => {
      img.removeEventListener('load', bump);
      img.removeEventListener('error', bump);
    });
  }, [measureKey, tick]);

  const plan = useMemo(() => planCopies(heights, indexes, perPage), [heights, indexes, perPage]);
  const pages = useMemo(() => copiesPages(variants.length, plan.perPage, variantMode),
    [variants.length, plan.perPage, variantMode]);
  const over = useMemo(() => new Set(plan.overflow), [plan.overflow]);

  useEffect(() => { onPlan?.({ ...plan, pages: pages.length }); }, [onPlan, plan, pages.length]);

  const rootClass = [
    'ps-root', 'wcp-root',
    fontFamily === 'serif' ? 'ps-root--serif' : '',
    taskSeparators ? '' : 'wcp-root--noseparators',
    spread ? 'wcp-root--spread' : '',
  ].filter(Boolean).join(' ');

  const contentProps = { title, classLabel, showVariant, showName, showClass, showDate, options };
  const printedVariants = indexes.map(i => variants[i]);

  return (
    <div
      className={rootClass}
      style={{ '--ps-scale': options.fontScale, ...figureSizeVars(figureSize) }}
    >
      {/* Зона замера — вне экрана, ширина = ширине содержимого полосы. */}
      <div className="wcp-measure" aria-hidden="true" style={{ width: `${copyContentWidthMm()}mm` }}>
        {indexes.map(i => (
          <div key={i} ref={(el) => { measureRefs.current[i] = el; }}>
            <CopyContent variant={variants[i]} index={i} {...contentProps} />
          </div>
        ))}
      </div>

      {pages.map((page, pi) => (
        <section
          key={pi}
          className="wcp-page"
          aria-label={`Лист ${pi + 1}`}
          style={{ padding: `${COPIES_PAGE_PAD_MM}mm` }}
        >
          {page.map((vi, si) => (
            <div key={si} className="wcp-slot">
              {si > 0 && (cutLines
                ? <CutLine heightMm={CUT_MM} />
                : <div style={{ height: `${CUT_MM}mm`, flex: `0 0 ${CUT_MM}mm` }} />)}
              <div
                className={`wcp-copy${over.has(vi) ? ' wcp-copy--over' : ''}`}
                data-variant={variants[vi].number || vi + 1}
                style={{
                  height: `${plan.copyMm}mm`,
                  padding: `${COPY_PAD_MM.top}mm ${COPY_PAD_MM.side}mm ${COPY_PAD_MM.bottom}mm`,
                }}
              >
                <CopyContent
                  variant={variants[vi]}
                  index={vi}
                  {...contentProps}
                  // Кнопки правки — только у первой копии листа, а не у каждой.
                  editing={onEditTask && si === 0 ? { onEditTask, variantIndex: vi } : null}
                />
              </div>
            </div>
          ))}
        </section>
      ))}

      {showAnswersPage && (
        <AnswerKeyPage
          variants={printedVariants}
          variantLabel="Вариант"
          meta={{ title, classLabel }}
          brand="Lemma"
          pageNumber={pages.length + 1}
          showFooter
        />
      )}
    </div>
  );
}
