import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import MathRenderer from '../MathRenderer';
import { DrawingPrintContext } from '../shared/drawingPrintContext';
import { MM_PX } from '../../utils/workCopies';
import { psLetterMm } from '../../utils/kimImageSize';
import {
  FIGURE_MM, gridRows, planSide, sheetFigure, sheetPages, sideSections,
} from '../../utils/twoSidedSheet';
import '../print-sheet/printSheet.css';
import './WorkTwoSidedPrint.css';

// Страница 210×296 мм (не 297: округления печати выдавливали пустую страницу)
const PAGE_MM = 296;
const BODY_MM = 210 - 2 * 12;
const CELL_GAP_MM = 6;
const ITEM_FIGURE_MM = { w: 48, h: 40 };

const Text = ({ md, className = '' }) => (md
  ? <div className={`ps-task-text tss-text ${className}`}><MathRenderer text={md} /></div> : null);

function Figure({ md, image, w, h, letter, view, isKey = false, like }) {
  if (!md && !image) return null;
  return (
    <div className="tss-figure" style={{ '--tss-w': `${w}mm`, '--tss-h': `${h}mm` }}>
      {md && (
        <DrawingPrintContext.Provider value={{ widthMm: w, heightMm: h, letterMm: letter }}>
          <div className="ps-task-text"><MathRenderer text={sheetFigure(md, { view, key: isKey, like })} /></div>
        </DrawingPrintContext.Provider>
      )}
      {image && <img src={image} alt="" />}
    </div>
  );
}

function Header({ title, classLabel, variant, layout, side, isKey }) {
  const fields = isKey ? [] : [
    layout.showName && 'name', layout.showClass && 'class', layout.showDate && side === 'front' && 'date',
  ].filter(Boolean);
  const shown = side === 'front' || layout.nameOnBack ? fields : [];
  return (
    <header className="tss-header">
      <div className="tss-head-row">
        <span className="tss-title">{title}</span>
        {variant != null && <span className="tss-variant">Вариант {variant}</span>}
      </div>
      {isKey && <div className="tss-key-mark">Ключ учителя</div>}
      {shown.length > 0 && (
        <div className="tss-fields">
          {shown.includes('name') && <span className="tss-field tss-field--name">Фамилия, имя <i /></span>}
          {shown.includes('class') && <span className="tss-field tss-field--class">Класс {classLabel ? <b>{classLabel}</b> : <i />}</span>}
          {shown.includes('date') && <span className="tss-field tss-field--date">Дата <i /></span>}
        </div>
      )}
    </header>
  );
}

const Answer = ({ md }) => (md ? <div className="tss-answer"><b>Ответ:</b> <Text md={md} /></div> : null);

function Section({ section, place, sheetFigureMd, ctx }) {
  const { letter, view, isKey, figureMm, measuring } = ctx;
  const common = section.figure || sheetFigureMd;
  const head = (
    <>
      {section.title && <h3 className="tss-section-title"><Text md={section.title} /></h3>}
      <Text md={section.lead} className="tss-lead" />
      {isKey && section.note && <Text md={section.note} className="tss-note" />}
    </>
  );

  if (place.kind === 'grid') {
    const cell = (BODY_MM - CELL_GAP_MM) / 2;
    return (
      <section className="tss-section tss-section--grid">
        {head}
        <div className="tss-grid">
          {section.items.map((it, i) => {
            const wide = i === section.items.length - 1 && i % 2 === 0;
            const own = it.figure || (it.image ? null : common);
            const solved = isKey && it.solution;
            return (
              <div className={`tss-cell${wide ? ' tss-cell--wide' : ''}`} key={it.no}>
                <div className="tss-item"><b className="tss-no">{it.no}.</b><Text md={it.text} /></div>
                {isKey && <Answer md={it.answer} />}
                <div className="tss-cell-figure" style={{ height: `${measuring ? 0 : figureMm}mm` }}>
                  {!measuring && (
                    <Figure md={solved ? it.solution : own} image={solved ? null : it.image} w={wide ? BODY_MM : cell} h={figureMm}
                      letter={letter} view={view} isKey={isKey} like={own} />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    );
  }

  const size = FIGURE_MM[place.figure];
  const aside = size && common ? common : null;
  const each = place.kind === 'each';
  return (
    <section className={`tss-section tss-section--${place.kind}`} style={{ '--tss-grow': Math.max(1, section.items.length) }}>
      <div className="tss-list-row">
        <div className="tss-list">
          {head}
          {section.items.map((it) => (
            <div className="tss-entry" key={it.no}>
              <div className={`tss-item${place.kind === 'lines' ? ' tss-item--line' : ''}`}>
                <b className="tss-no">{it.no}.</b>
                <Text md={it.text} />
                {place.kind === 'lines' && <span className="tss-line">{isKey && <Text md={it.answer} />}</span>}
              </div>
              <Figure md={it.figure} image={it.image} {...ITEM_FIGURE_MM} letter={letter} view={view} />
              {isKey && place.kind !== 'lines' && <Answer md={it.answer} />}
              {each && <div className="tss-room" />}
            </div>
          ))}
        </div>
        {aside && <Figure md={aside} w={size.w} h={size.h} letter={letter} view={view} />}
      </div>
      {place.kind === 'work' && <div className="tss-room" />}
    </section>
  );
}

/** Сторона листа — ОДНА разметка на замер и на печать, иначе высоты разойдутся. */
function Side({ sheet, side, layout, title, classLabel, showVariant, isKey = false, figureMm = 0, measuring = false }) {
  const sections = sideSections(sheet, layout, side);
  const ctx = { letter: psLetterMm(layout.fontSize / 11), view: layout.view, isKey, figureMm, measuring };
  return (
    <>
      <Header {...{ title, classLabel, layout, side, isKey }} variant={showVariant ? sheet.number : null} />
      <div className="tss-body">
        {side === 'front' && <Text md={sheet.intro} className="tss-intro" />}
        {sections.map(({ section, place }, i) => (
          <Section key={i} section={section} place={place} sheetFigureMd={sheet.figure} ctx={ctx} />
        ))}
      </div>
      {layout.showFooter && (
        <footer className="tss-footer">
          <span>Lemma</span>
          <span>
            {showVariant ? `Вариант ${sheet.number} · ` : ''}{isKey ? 'для учителя' : side === 'front' ? 'лицевая сторона' : 'оборот'}
          </span>
        </footer>
      )}
    </>
  );
}

/**
 * «Двусторонний лист»: вариант — лицо и оборот одного листа А4, на котором
 * ученик и решает. Разбор текста на пункты и правила раскладки — чистый
 * utils/twoSidedSheet; здесь замер сторон и вёрстка.
 *
 * Ключ учителя — тот же лист с ответами и построениями из решений. Копии
 * (комплектами: 1–6, 1–6 …) — клоны готовых страниц на время печати.
 */
export default function WorkTwoSidedPrint({
  sheets, layout, indexes, title, classLabel = '', copies = 1, showKey = true, onPlan,
}) {
  const { pages, keyPages, duplex } = useMemo(
    () => sheetPages(sheets, layout, indexes, { showKey }), [sheets, layout, indexes, showKey],
  );
  const showVariant = sheets.length > 1;
  const common = { layout, title, classLabel, showVariant };

  /* ── Замер: высота стороны без чертежей сетки и пустого места ──────────── */
  const [heights, setHeights] = useState({});
  const [tick, setTick] = useState(0);
  const measureRef = useRef(null);
  const all = useMemo(() => [
    ...pages.map((p) => ({ ...p, isKey: false })), ...keyPages.map((p) => ({ ...p, isKey: true })),
  ].map((p) => ({ ...p, id: `${p.isKey ? 'key' : 'page'}-${p.index}-${p.side}` })), [pages, keyPages]);

  useLayoutEffect(() => {
    const next = {};
    measureRef.current?.querySelectorAll('[data-measure]').forEach((el) => { next[el.dataset.measure] = el.offsetHeight / MM_PX; });
    setHeights((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
  }, [all, layout, sheets, title, classLabel, tick]);

  // Шрифты KaTeX и картинки догружаются позже — меряем заново
  useEffect(() => {
    let alive = true;
    const bump = () => { if (alive) setTick((v) => v + 1); };
    document.fonts?.ready?.then(bump);
    return () => { alive = false; };
  }, []);
  useEffect(() => {
    const pending = [...(measureRef.current?.querySelectorAll('img') || [])].filter((img) => !img.complete);
    if (!pending.length) return undefined;
    const bump = () => setTick((v) => v + 1);
    pending.forEach((img) => { img.addEventListener('load', bump); img.addEventListener('error', bump); });
    return () => pending.forEach((img) => { img.removeEventListener('load', bump); img.removeEventListener('error', bump); });
  }, [all, sheets, layout]);

  // Высота чертежей сетки — одна на все варианты: листы класса одинаковы
  const plan = useMemo(() => {
    const figure = {};
    const overflow = [];
    all.forEach((p) => {
      const sections = sideSections(sheets[p.index], layout, p.side);
      const rows = sections.reduce((n, { section, place }) => n + (place.kind === 'grid' ? gridRows(section.items.length) : 0), 0);
      const side = planSide({
        freeMm: PAGE_MM - (heights[p.id] || 0), rows, shared: sections.some(({ place }) => place.kind === 'work' || place.kind === 'each'),
      });
      const group = `${p.isKey}-${p.side}`;
      if (rows) figure[group] = Math.min(figure[group] ?? Infinity, side.figureMm);
      if (side.overflow) overflow.push({ number: sheets[p.index].number, side: p.side, isKey: p.isKey });
    });
    return { figure, overflow };
  }, [all, heights, sheets, layout]);

  const summary = JSON.stringify({
    overflow: plan.overflow, duplex, sheetsPerSet: indexes.length, keyPages: keyPages.length,
  });
  useEffect(() => { onPlan?.(JSON.parse(summary)); }, [onPlan, summary]);

  /* ── Копии ─────────────────────────────────────────────────────────────── */
  const setRef = useRef(null);
  const copiesRef = useRef(null);
  useEffect(() => {
    if (copies < 2) return undefined;
    const clear = () => copiesRef.current?.replaceChildren();
    const fill = () => {
      clear();
      for (let k = 1; k < copies; k += 1) copiesRef.current?.append(...[...setRef.current.children].map((el) => el.cloneNode(true)));
    };
    window.addEventListener('beforeprint', fill);
    window.addEventListener('afterprint', clear);
    return () => { window.removeEventListener('beforeprint', fill); window.removeEventListener('afterprint', clear); clear(); };
  }, [copies]);

  const page = (p) => (
    <section
      key={p.id}
      className="tss-page"
      data-side={p.side}
      data-key={p.isKey || undefined}
      aria-label={`${p.isKey ? 'Ключ, в' : 'В'}ариант ${sheets[p.index].number}, ${p.side === 'front' ? 'лицо' : 'оборот'}`}
    >
      <Side sheet={sheets[p.index]} side={p.side} isKey={p.isKey} figureMm={plan.figure[`${p.isKey}-${p.side}`] ?? 0} {...common} />
    </section>
  );

  return (
    <div className="ps-root tss-root" style={{ '--ps-scale': layout.fontSize / 11 }}>
      <div className="tss-measure" aria-hidden="true" ref={measureRef}>
        {all.map((p) => (
          <div key={p.id} className="tss-page tss-page--measure" data-measure={p.id}>
            <Side sheet={sheets[p.index]} side={p.side} isKey={p.isKey} measuring {...common} />
          </div>
        ))}
      </div>
      <div className="tss-set" ref={setRef}>{all.filter((p) => !p.isKey).map(page)}</div>
      <div className="tss-set" ref={copiesRef} />
      <div className="tss-set">{all.filter((p) => p.isKey).map(page)}</div>
    </div>
  );
}
