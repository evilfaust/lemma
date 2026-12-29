import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Popover, Segmented, Typography } from 'antd';
import { RangeRow, ViewEditor } from './TwoSidedFigurePanel';
import { MM_PX } from '../../utils/workCopies';
import {
  EXTERNAL_FIGURE, FIGURE_MIN_MM, figureOf, figurePeers, figureSetting, figureSolution, patchFigure,
} from '../../utils/sheetFigures';

const { Text } = Typography;
const HIDDEN = '.ps-measure, .wcp-measure';

/** Сам рисунок внутри метки: у неё самой рамки нет (display: contents). */
const drawingOf = (el) => el?.querySelector('svg, img') || null;

// Полосы и «N на лист» показывают чертёж уменьшенным: настоящие миллиметры —
// через отношение видимой ширины условия к её ширине в вёрстке
function measure(el) {
  const box = drawingOf(el)?.getBoundingClientRect();
  const text = el.closest('.ps-task-text');
  if (!box || !text) return { value: FIGURE_MIN_MM, max: 100, zoom: 1 };
  const zoom = (text.offsetWidth && text.getBoundingClientRect().width / text.offsetWidth) || 1;
  const room = el.closest('td, th') || text;
  return {
    value: (el.dataset.figBy === 'h' ? box.height : box.width) / zoom / MM_PX,
    max: Math.max(40, room.getBoundingClientRect().width / zoom / MM_PX),
    zoom,
  };
}

function Panel({ variants, vi, ti, figureKey, mode, figures, natural, byHeight, warning, onChange }) {
  const task = variants[vi].tasks[ti];
  const figure = useMemo(() => figureOf(task, figureKey), [task, figureKey]);
  const peers = useMemo(() => figurePeers(variants, vi, ti, figureKey), [variants, vi, ti, figureKey]);
  const solutionOf = useCallback((t) => ({ md: figureOf(t, figureKey)?.md, solution: figureSolution(t, figureKey) }), [figureKey]);
  const mine = useMemo(() => solutionOf(task), [task, solutionOf]);
  const own = figureSetting(figures, task.id, figureKey);
  const alike = (t) => {
    const it = figureSetting(figures, t.id, figureKey);
    return it[mode] === own[mode] && JSON.stringify(it.view) === JSON.stringify(own.view);
  };
  const many = peers.length > 1;
  const [only, setOnly] = useState(() => many && !peers.every(alike));
  const apply = (patch, one = only) => onChange((all) => patchFigure(all, one || !many ? [task.id] : peers.map((t) => t.id), figureKey, patch));
  const place = `№${ti + 1}`;
  const variant = variants.length > 1 ? ` · вариант ${variants[vi].number || vi + 1}` : '';

  return (
    <div className="tss-panel">
      <Text strong>Чертёж: {place}{variant}</Text>
      {many && (
        <Segmented size="small" block aria-label="Где менять чертёж" value={only ? 'one' : 'all'}
          options={[{ value: 'all', label: 'Во всех вариантах' }, { value: 'one', label: 'Только в этом' }]}
          onChange={(v) => {
            setOnly(v === 'one');
            // «Во всех» — значит, как здесь: иначе на листах осталась бы разница
            if (v === 'all') apply({ view: own.view, [mode]: own[mode] }, false);
          }} />
      )}
      {figure?.kind === 'stereo' && (
        <ViewEditor name={place} number={variants[vi].number || vi + 1} md={mine.md} solution={mine.solution}
          view={own.view || 'own'} own={false} ownNumbers={[]} manyVariants={false} peers={[]}
          pickFrom={() => (only || !many ? [mine] : peers.map(solutionOf))}
          onView={(view) => apply({ view })} />
      )}
      <RangeRow label={byHeight ? 'Высота чертежа' : 'Ширина чертежа'} value={own[mode] || natural.value} auto={!own[mode]}
        min={FIGURE_MIN_MM} max={Math.max(natural.max, own[mode] || 0)}
        onChange={(mm) => apply({ [mode]: mm })} onAuto={() => apply({ [mode]: null })} />
      {warning && <Text type="warning" className="tss-panel-hint">{warning}</Text>}
      {mode === 'side' && natural.zoom < 0.98 && (
        <Text type="warning" className="tss-panel-hint">
          Вариант не помещается в полосу и уменьшен до {Math.round(natural.zoom * 100)}% — чертёж на бумаге меньше во столько же раз.
        </Text>
      )}
      <Text type="secondary" className="tss-panel-hint">
        {figure?.kind === 'stereo' ? 'Размер — для этого режима печати, ракурс — и для соседних.' : 'Размер — только для этого режима печати.'}
      </Text>
    </div>
  );
}

/**
 * Настройка чертежей щелчком на листах, которые рисует SheetTask: он помечает
 * каждый чертёж `data-fig="вариант:задача:ключ"`, слой узнаёт его и открывает
 * панель. Одна панель на весь лист: при правке задачи переезжают между
 * страницами и монтируются заново, а рамка идёт за чертежом.
 *
 * @param {Array} variants — варианты без меток (исходные условия)
 * @param {'sheet'|'side'|'copies'} mode
 * @param {Object} figures — см. utils/sheetFigures
 * @param {string} [warning] — что пошло не так на листе (не помещается) — видно в панели
 * @param {(change: (figures) => figures) => void} onChange
 */
export default function SheetFigureLayer({ variants, mode, figures, warning = '', onChange, children }) {
  const rootRef = useRef(null);
  const popRef = useRef(null);
  const [open, setOpen] = useState(null); // { id, nth }: у копий листа чертёж один и тот же
  const [box, setBox] = useState(null);

  const same = useCallback((id) => [...(rootRef.current?.querySelectorAll(`[data-fig="${id}"]`) || [])].filter((el) => !el.closest(HIDDEN)), []);
  const current = useCallback(() => {
    if (!open) return null;
    const list = same(open.id);
    return list[Math.min(open.nth, list.length - 1)] || null;
  }, [open, same]);

  const place = useCallback(() => {
    const el = current();
    const r = drawingOf(el)?.getBoundingClientRect();
    if (!r) return;
    const root = rootRef.current.getBoundingClientRect();
    const next = {
      left: r.left - root.left, top: r.top - root.top, width: r.width, height: r.height,
      byHeight: el.dataset.figBy === 'h', natural: measure(el),
    };
    setBox((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
  }, [current]);

  useLayoutEffect(() => {
    if (!open) { setBox(null); return undefined; }
    place();
    const seen = [];
    if (typeof MutationObserver !== 'undefined') {
      const mo = new MutationObserver(place);
      mo.observe(rootRef.current, { childList: true, subtree: true });
      seen.push(mo);
    }
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(place);
      ro.observe(rootRef.current);
      seen.push(ro);
    }
    return () => seen.forEach((o) => o.disconnect());
  }, [open, place, figures]);
  useEffect(() => { popRef.current?.forceAlign?.(); }, [box]);
  useEffect(() => setOpen(null), [mode]);

  const [vi, ti, figureKey] = open ? open.id.split(':') : [];
  const ready = box && variants[vi]?.tasks?.[ti] && (figureKey === EXTERNAL_FIGURE || figureOf(variants[vi].tasks[ti], figureKey));

  return (
    <div className="sheet-figures" ref={rootRef}
      onClick={(e) => {
        const el = e.target.closest?.('[data-fig]');
        if (!el || el.closest(HIDDEN)) return;
        const id = el.dataset.fig;
        setOpen({ id, nth: Math.max(0, same(id).indexOf(el)) });
      }}>
      {children}
      {ready && (
        <Popover key={`${open.id}:${open.nth}`} ref={popRef} open trigger="click" placement="right" autoAdjustOverflow={{ adjustX: 1, adjustY: 1, shiftX: true }}
          align={{ offset: [-12, 0] }} onOpenChange={(on) => { if (!on) setOpen(null); }}
          content={(
            <Panel variants={variants} vi={Number(vi)} ti={Number(ti)} figureKey={figureKey} mode={mode} figures={figures}
              natural={box.natural} byHeight={box.byHeight} warning={warning} onChange={onChange} />
          )}>
          <div className="sheet-figure-frame no-print" style={{ left: box.left, top: box.top, width: box.width, height: box.height }} />
        </Popover>
      )}
    </div>
  );
}
