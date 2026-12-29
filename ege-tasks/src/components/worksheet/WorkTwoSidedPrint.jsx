import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Popover } from 'antd';
import MathRenderer from '../MathRenderer';
import { DrawingPrintContext } from '../shared/drawingPrintContext';
import { MM_PX } from '../../utils/workCopies';
import { psLetterMm } from '../../utils/kimImageSize';
import {
  ASIDE_MAX, BELOW_MAX, GRID_FIGURE_MAX, asideSize, planSide, sheetFigure, sheetPages, shrinkRow, sideSections, stereoSpec,
} from '../../utils/twoSidedSheet';
import {
  FIGURE_MIN, ROOM_MIN, boundaryLimits, dropOwnView, entryGrow, hasBoundary, hasOwnView, moveBoundary, ownViewNumbers, packRows,
  patchPlace, resetSide, rowArea, sectionGrow, setFigureHeight, setView, setWide, sideBlocks, viewOf,
} from '../../utils/twoSidedPlace';
import TwoSidedBoundary from './TwoSidedBoundary';
import TwoSidedFigurePanel from './TwoSidedFigurePanel';
import '../print-sheet/printSheet.css';
import './WorkTwoSidedPrint.css';

// Страница 210×296 мм (не 297: округления печати выдавливали пустую страницу)
const PAGE_MM = 296;
const BODY_MM = 210 - 2 * 12;
const CELL_GAP_MM = 6;
const ITEM_FIGURE_MM = { w: 48, h: 40 };
const ITEM_FIGURE_MAX = 120;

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

/**
 * Чертёж ученического листа: щелчок открывает панель «ракурс, размер, место».
 * Открыта ли она, помнит лист: переехав под список, чертёж монтируется заново.
 */
function Editable({ id, name, tools, panel, children }) {
  if (!panel) return children;
  return (
    <Popover trigger="click" placement="right" autoAdjustOverflow={{ adjustX: 1, adjustY: 1, shiftX: true }} open={tools.isOpen(id)} onOpenChange={(on) => tools.setOpen(id, on)} align={{ offset: [-12, 0] }} content={() => <TwoSidedFigurePanel name={name} {...panel()} />}>
      <div className="tss-edit" role="button" tabIndex={0} aria-label={`Настроить чертёж: ${name}`}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.currentTarget.click(); } }}>
        {children}
      </div>
    </Popover>
  );
}

function Section({ section, place, index, sheet, ctx }) {
  const { letter, layout, isKey, heightOf, measuring, tools } = ctx;
  const common = section.figure || sheet.figure;
  const seen = (target) => viewOf(layout, sheet.number, target);
  const head = (
    <>
      {section.title && <h3 className="tss-section-title"><Text md={section.title} /></h3>}
      <Text md={section.lead} className="tss-lead" />
      {isKey && section.note && <Text md={section.note} className="tss-note" />}
    </>
  );

  if (place.kind === 'grid') {
    const rows = packRows(section.items, layout.items);
    return (
      <section className="tss-section tss-section--grid">
        {head}
        <div className="tss-grid">
          {section.items.map((it) => {
            const row = rows.find((nos) => nos.includes(it.no));
            const own = it.figure || (it.image ? null : common);
            const solved = isKey && it.solution;
            const area = measuring ? 0 : heightOf(row);
            const h = Math.min(area, layout.items[it.no]?.h ?? GRID_FIGURE_MAX);
            const w = row.length === 1 ? BODY_MM : (BODY_MM - CELL_GAP_MM) / 2;
            return (
              <div className={`tss-cell${row.length === 1 ? ' tss-cell--wide' : ''}`} key={it.no}>
                <div className="tss-item"><b className="tss-no">{it.no}.</b><Text md={it.text} /></div>
                {isKey && <Answer md={it.answer} />}
                <div className="tss-cell-figure" style={{ height: `${area}mm` }}>
                  {!measuring && (
                    <Editable id={String(it.no)} tools={tools} name={`№${it.no}`} panel={(own || it.image) && tools?.gridItem(it, own, h)}>
                      <Figure md={solved ? it.solution : own} image={solved ? null : it.image} w={w} h={h}
                        letter={letter} view={seen(it.no)} isKey={isKey} like={own} />
                    </Editable>
                  )}
                </div>
                {row[0] === it.no && tools?.boundary(String(row[0]), row.length > 1 ? `под №${row.join(' и ')}` : `под №${row[0]}`)}
              </div>
            );
          })}
        </div>
      </section>
    );
  }

  const size = asideSize(place, BODY_MM);
  const each = place.kind === 'each';
  const aside = size && common ? (
    <Editable id={`s${index}`} tools={tools} name={section.title ? `раздел ${index + 1}` : 'чертёж раздела'} panel={tools?.aside(index, place, common, size)}>
      <Figure md={common} w={size.w} h={size.h} letter={letter} view={seen(`s${index}`)} />
    </Editable>
  ) : null;
  return (
    <section className={`tss-section tss-section--${place.kind}`} style={{ '--tss-grow': sectionGrow(section, place, layout) }}>
      <div className="tss-list-row">
        <div className="tss-list">
          {head}
          {section.items.map((it) => {
            const h = Math.min(layout.items[it.no]?.h ?? ITEM_FIGURE_MM.h, ITEM_FIGURE_MAX);
            const own = (it.figure || it.image) && (
              <Editable id={String(it.no)} tools={tools} name={`№${it.no}`} panel={tools?.listItem(it, h)}>
                <Figure md={it.figure} image={it.image} w={(ITEM_FIGURE_MM.w * h) / ITEM_FIGURE_MM.h} h={h} letter={letter} view={seen(it.no)} />
              </Editable>
            );
            return (
              <div className="tss-entry" key={it.no} style={each ? { flexGrow: entryGrow(section, layout, it.no) } : undefined}>
                <div className={`tss-item${place.kind === 'lines' ? ' tss-item--line' : ''}`}>
                  <b className="tss-no">{it.no}.</b>
                  <Text md={it.text} />
                  {place.kind === 'lines' && <span className="tss-line">{isKey && <Text md={it.answer} />}</span>}
                </div>
                {own}
                {isKey && place.kind !== 'lines' && <Answer md={it.answer} />}
                {each && <div className="tss-room" data-room={it.no}>{tools?.boundary(String(it.no), `под №${it.no}`)}</div>}
              </div>
            );
          })}
        </div>
        {!place.below && aside}
      </div>
      {place.below && aside && <div className="tss-below">{aside}</div>}
      {place.kind === 'work' && (
        <div className="tss-room" data-room={`s${index}`}>{tools?.boundary(`s${index}`, `под разделом ${index + 1}`)}</div>
      )}
    </section>
  );
}

/** Сторона листа — ОДНА разметка на замер и на печать, иначе высоты разойдутся. */
function Side({ sheet, side, layout, title, classLabel, showVariant, isKey = false, heightOf, measuring = false, tools = null }) {
  const sections = sideSections(sheet, layout, side);
  const ctx = { letter: psLetterMm(layout.fontSize / 11), layout, isKey, heightOf, measuring, tools };
  return (
    <>
      <Header {...{ title, classLabel, layout, side, isKey }} variant={showVariant ? sheet.number : null} />
      <div className="tss-body">
        {side === 'front' && <Text md={sheet.intro} className="tss-intro" />}
        {sections.map(({ section, place, index }) => (
          <Section key={index} section={section} place={place} index={index} sheet={sheet} ctx={ctx} />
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
 *
 * onLayout — раскладку можно менять прямо на листе: щелчок по чертежу — ракурс
 * и размер, границы между заданиями — место.
 */
export default function WorkTwoSidedPrint({
  sheets, layout, indexes, title, classLabel = '', copies = 1, showKey = true, onPlan, onLayout,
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

  // Высоты рядов сетки — одни на все варианты: листы класса одинаковы
  const plan = useMemo(() => {
    const count = (compact) => {
      const groups = {};
      const overflow = [];
      all.forEach((p) => {
        const sections = sideSections(sheets[p.index], layout, p.side);
        const areas = sections.flatMap(({ section, place }) => (place.kind === 'grid' ? packRows(section.items, layout.items) : []))
          .map((row) => rowArea(row, layout.items));
        const fixed = areas.filter(Boolean);
        const group = `${p.isKey}-${p.side}`;
        const rooms = compact.has(group) ? sideBlocks(sections, layout).filter((b) => b.type === 'room').length : 0;
        const freeMm = PAGE_MM - (heights[p.id] || 0) + rooms * ROOM_MIN;
        const side = planSide({
          freeMm, rows: areas.length - fixed.length, fixed, shared: sections.some(({ place }) => place.kind === 'work' || place.kind === 'each'),
        });
        const was = groups[group] || { auto: Infinity, scale: 1, freeMm: Infinity, compact: compact.has(group) };
        groups[group] = {
          ...was,
          auto: areas.length > fixed.length ? Math.min(was.auto, side.figureMm) : was.auto,
          scale: Math.min(was.scale, side.scale),
          freeMm: areas.length ? Math.min(was.freeMm, freeMm) : was.freeMm,
        };
        if (side.overflow) overflow.push({ number: sheets[p.index].number, side: p.side, isKey: p.isKey });
      });
      return { groups, overflow };
    };
    const plain = count(new Set());
    // Ключу место для решения не нужно: тесно — оно уступает чертежам и ответам
    const tight = new Set(Object.keys(plain.groups).filter((g) => g.startsWith('true-') && plain.groups[g].scale < 1));
    plain.overflow.forEach((o) => { if (o.isKey) tight.add(`true-${o.side}`); });
    return tight.size ? count(tight) : plain;
  }, [all, heights, sheets, layout]);
  const heightsOf = (p) => {
    const { auto, scale } = plan.groups[`${p.isKey}-${p.side}`] || {};
    return (row) => {
      const area = rowArea(row, layout.items);
      return area ? shrinkRow(area, scale) : Number.isFinite(auto) ? auto : 0;
    };
  };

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

  /* ── Правка на листе ───────────────────────────────────────────────────── */
  const pageRefs = useRef({});
  const [openId, setOpenId] = useState(null);
  const toolsFor = (p) => {
    if (!onLayout || p.isKey) return null;
    const sheet = sheets[p.index];
    const { number } = sheet;
    const heightOf = heightsOf(p);
    const blocks = sideBlocks(sideSections(sheet, layout, p.side), layout);
    const rowMm = (b) => (b.type === 'row' ? heightOf(b.nos) : 0);
    // Замер мест для решения — в момент правки, по живой странице
    const blockMm = () => blocks.map((b) => (b.type === 'row' ? rowMm(b)
      : (pageRefs.current[p.id]?.querySelector(`[data-room="${b.key}"]`)?.offsetHeight || 0) / MM_PX));
    const free = plan.groups[`false-${p.side}`]?.freeMm;
    const spare = Number.isFinite(free) ? Math.max(0, free - blocks.reduce((s, b) => s + rowMm(b), 0)) : 0;

    const viewProps = (target, md, solution, peers) => (stereoSpec(md) ? {
      number, md, solution, peers,
      view: viewOf(layout, number, target),
      own: hasOwnView(layout, number, target),
      ownNumbers: ownViewNumbers(layout, target),
      manyVariants: sheets.length > 1,
      onView: (view, only) => onLayout((l) => setView(l, { number, target, only }, view)),
      onDropOwn: () => onLayout((l) => dropOwnView(l, number, target)),
    } : null);
    const sameItem = (no) => sheets.flatMap((s) => s.sections.flatMap((sec) => sec.items
      .filter((it) => it.no === no).map((it) => ({ md: it.figure || sec.figure || s.figure, solution: it.solution }))));

    const panelId = (id) => `${p.id}:${id}`;
    return {
      isOpen: (id) => openId === panelId(id),
      setOpen: (id, on) => setOpenId((was) => (on ? panelId(id) : was === panelId(id) ? null : was)),
      boundary: (key, where) => {
        const i = blocks.findIndex((b) => b.key === key);
        if (i < 0 || !hasBoundary(blocks, i)) return null;
        return (
          <TwoSidedBoundary name={`Граница ${where}`} limits={() => boundaryLimits(blocks, blockMm(), i, spare)}
            onMove={(d) => { const mm = blockMm(); onLayout((l) => moveBoundary(l, blocks, mm, i, d, spare)); }}
            onReset={() => onLayout((l) => resetSide(l, blocks))} />
        );
      },
      gridItem: (it, md, h) => () => {
        const wide = !!layout.items[it.no]?.wide;
        const row = blocks.find((b) => b.nos?.includes(it.no));
        const setH = (value) => onLayout((l) => setFigureHeight(l, blocks, blockMm(), it.no, value, spare));
        return {
          size: {
            value: h, auto: !layout.items[it.no]?.h, min: FIGURE_MIN, max: Math.min(rowMm(row) + spare, row.nos.length > 1 ? 90 : BELOW_MAX),
            onChange: setH, onAuto: () => setH(null),
          },
          toggle: { label: 'Задание во всю ширину листа', checked: wide, onChange: (v) => onLayout((l) => setWide(l, it.no, v)) },
          view: viewProps(it.no, md, it.solution, sameItem(it.no)),
        };
      },
      listItem: (it, h) => () => {
        const setH = (value) => onLayout((l) => setFigureHeight(l, [], [], it.no, value, 0));
        return {
          size: { value: h, auto: !layout.items[it.no]?.h, min: FIGURE_MIN, max: ITEM_FIGURE_MAX, onChange: setH, onAuto: () => setH(null) },
          view: viewProps(it.no, it.figure, it.solution, sameItem(it.no)),
        };
      },
      aside: (index, place, md, size) => () => ({
        size: {
          value: size.h, auto: !place.size, min: FIGURE_MIN, max: place.below ? BELOW_MAX : ASIDE_MAX,
          onChange: (value) => onLayout((l) => patchPlace(l, index, { size: value })),
          onAuto: () => onLayout((l) => patchPlace(l, index, { size: null })),
        },
        toggle: { label: 'Под списком, а не справа', checked: !!place.below, onChange: (below) => onLayout((l) => patchPlace(l, index, { below })) },
        view: viewProps(`s${index}`, md, null, sheets.map((s) => ({ md: s.sections[index]?.figure || s.figure }))),
      }),
    };
  };

  const page = (p) => (
    <section
      key={p.id}
      ref={(el) => { pageRefs.current[p.id] = el; }}
      className="tss-page"
      data-side={p.side}
      data-key={p.isKey || undefined}
      data-compact={plan.groups[`${p.isKey}-${p.side}`]?.compact || undefined}
      aria-label={`${p.isKey ? 'Ключ, в' : 'В'}ариант ${sheets[p.index].number}, ${p.side === 'front' ? 'лицо' : 'оборот'}`}
    >
      <Side sheet={sheets[p.index]} side={p.side} isKey={p.isKey} heightOf={heightsOf(p)} tools={toolsFor(p)} {...common} />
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
