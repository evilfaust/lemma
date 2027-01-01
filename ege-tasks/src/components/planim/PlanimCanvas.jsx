import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  renderPlanim, fitView, clampView, gridLineStep, DASH, PLANIM_COLORS,
} from '../../utils/planim/render';
import '../stereo/stereo.css';
import './planim.css';
import { drawingLabelSvg } from '../../utils/drawingLabel';

const DRAG_START_PX = 4;
/** Скрытое в редакторе — бледное: на печати его нет, но за него можно взяться. */
const GHOST = 0.3;

/**
 * Холст планиметрического чертежа.
 *
 * Мышь/палец: нажатие на цель (точку, букву) и сдвиг — перетаскивание цели,
 * по пустому месту — сдвиг чертежа; колёсико/щипок — масштаб вокруг курсора.
 * Короткий клик без сдвига уходит в onClick — им живут инструменты редактора.
 *
 * @param view      — { cx, cy, scale } или null: «вписать» (холст посчитает
 *                    вид сам и отдаст его в onViewChange — дальше вид не прыгает)
 * @param fitModel  — по какой модели вписывать (пособие: по всему построению,
 *                    чтобы чертёж не прыгал при листании шагов); по умолчанию model
 * @param highlight — { points:Set, lines:Set, circles:Set, polys:Set } — выбор инструмента
 * @param flashStep — номер шага, чьи объекты вспыхивают (новое на чертеже)
 * @param getDragTarget — (pt, frame) → цель или null
 * @param onDrag    — ({ phase: 'start'|'move'|'end', x, y, frame, target, altKey })
 * @param showHidden — скрытое видно бледным (редактор); пособие ученика — false
 * @param onContextMenu — правый клик: ({ x, y, clientX, clientY, frame })
 */
export default function PlanimCanvas({
  model,
  fitModel = null,
  view,
  onViewChange,
  onClick,
  onHover,
  onLeave,
  onDoubleClick,
  onContextMenu,
  getDragTarget,
  onDrag,
  highlight = null,
  preview = null,
  flashStep = null,
  showGrid = true,
  showHidden = true,
  cursor = 'default',
  className = '',
  style,
  ariaLabel = 'Планиметрический чертёж',
}) {
  const wrapRef = useRef(null);
  const svgRef = useRef(null);
  const [size, setSize] = useState({ width: 0, height: 0 });

  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return undefined;
    const measure = () => {
      const r = el.getBoundingClientRect();
      setSize({ width: Math.max(0, Math.round(r.width)), height: Math.max(0, Math.round(r.height)) });
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const ready = size.width >= 40 && size.height >= 40;
  const effView = useMemo(
    () => (view ? clampView(view) : ready ? fitView(fitModel || model, size, { padding: 56 }) : null),
    [view, ready, model, fitModel, size],
  );
  const viewRef = useRef(effView);
  viewRef.current = effView;

  // «Вписать» считается один раз: дальше вид фиксирован, и новые точки не
  // заставляют чертёж прыгать.
  useEffect(() => {
    if (!view && effView && onViewChange) onViewChange(effView);
  }, [view, effView, onViewChange]);

  const frame = useMemo(() => {
    if (!model || !effView || !ready) return null;
    return renderPlanim(model, effView, size, {
      grid: showGrid, gridStep: gridLineStep(effView.scale), showHidden,
    });
  }, [model, effView, size, ready, showGrid, showHidden]);
  const frameRef = useRef(frame);
  frameRef.current = frame;
  const previewFrame = useMemo(() => (
    preview?.model && ready && effView ? renderPlanim(preview.model, effView, size, { showHidden: false }) : null
  ), [preview, ready, effView, size]);

  // --- жесты ------------------------------------------------------------------
  const gesture = useRef({ pointers: new Map(), mode: null, start: null });

  const local = (e) => {
    const r = svgRef.current.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const pinchDist = () => {
    const p = [...gesture.current.pointers.values()];
    return p.length >= 2 ? Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) : 0;
  };
  const panStart = (pt) => ({ x: pt.x, y: pt.y, cx: viewRef.current?.cx || 0, cy: viewRef.current?.cy || 0 });

  const handleDown = (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    const g = gesture.current;
    if (g.mode === 'drag') return;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* нет захвата — не страшно */ }
    const pt = local(e);
    g.pointers.set(e.pointerId, pt);
    if (g.pointers.size === 2) {
      g.mode = 'pinch';
      g.start = { dist: pinchDist() || 1, scale: viewRef.current?.scale || 50 };
    } else if (g.pointers.size === 1) {
      g.mode = 'press';
      const target = getDragTarget && frameRef.current ? getDragTarget(pt, frameRef.current) : null;
      g.start = { ...panStart(pt), target };
    }
  };

  const handleMove = (e) => {
    const g = gesture.current;
    const pt = local(e);
    if (!g.pointers.has(e.pointerId)) {
      if (onHover && frameRef.current && e.pointerType === 'mouse') onHover({ ...pt, frame: frameRef.current, altKey: e.altKey });
      return;
    }
    g.pointers.set(e.pointerId, pt);
    if (g.mode === 'pinch' && g.pointers.size >= 2) {
      const d = pinchDist();
      if (d > 0 && viewRef.current) onViewChange?.(clampView({ ...viewRef.current, scale: g.start.scale * (d / g.start.dist) }));
      return;
    }
    if (g.mode === 'drag') {
      onDrag?.({ phase: 'move', ...pt, frame: frameRef.current, target: g.start.target, altKey: e.altKey });
      return;
    }
    if (g.mode === 'press' || g.mode === 'pan') {
      const dx = pt.x - g.start.x;
      const dy = pt.y - g.start.y;
      if (g.mode === 'press' && Math.hypot(dx, dy) < DRAG_START_PX) return;
      if (g.mode === 'press' && g.start.target && onDrag) {
        g.mode = 'drag';
        onDrag({ phase: 'start', ...pt, frame: frameRef.current, target: g.start.target, altKey: e.altKey });
        onDrag({ phase: 'move', ...pt, frame: frameRef.current, target: g.start.target, altKey: e.altKey });
        return;
      }
      g.mode = 'pan';
      const sc = viewRef.current?.scale || 50;
      onViewChange?.(clampView({ cx: g.start.cx - dx / sc, cy: g.start.cy + dy / sc, scale: sc }));
    }
  };

  const handleUp = (e) => {
    const g = gesture.current;
    const wasPress = g.mode === 'press' && g.pointers.size === 1;
    if (g.mode === 'drag') {
      onDrag?.({ phase: 'end', ...local(e), frame: frameRef.current, target: g.start.target });
      g.pointers.delete(e.pointerId);
      g.mode = g.pointers.size ? 'pan' : null;
      if (g.pointers.size) g.start = panStart([...g.pointers.values()][0]);
      return;
    }
    g.pointers.delete(e.pointerId);
    if (wasPress && onClick && frameRef.current) {
      onClick({ ...local(e), frame: frameRef.current, shiftKey: e.shiftKey, altKey: e.altKey, ctrlKey: e.ctrlKey, metaKey: e.metaKey });
    }
    if (g.pointers.size === 1) {
      g.mode = 'pan';
      g.start = panStart([...g.pointers.values()][0]);
    } else if (g.pointers.size === 0) {
      g.mode = null;
    }
  };

  useEffect(() => {
    const el = svgRef.current;
    if (!el) return undefined;
    const onWheel = (e) => {
      e.preventDefault();
      const v = viewRef.current;
      const f = frameRef.current;
      if (!v || !f) return;
      const r = el.getBoundingClientRect();
      const x = e.clientX - r.left;
      const y = e.clientY - r.top;
      // Точка под курсором остаётся на месте.
      const w = f.toWorld(x, y);
      const next = clampView({ ...v, scale: v.scale * Math.exp(-e.deltaY * 0.0015) });
      next.cx = w.x - (x - f.width / 2) / next.scale;
      next.cy = w.y + (y - f.height / 2) / next.scale;
      onViewChange?.(next);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [onViewChange]);

  // --- отрисовка ----------------------------------------------------------------
  const isFlash = (step) => flashStep != null && step === flashStep;
  const hlLine = (s) => highlight?.lines?.has(s.objId) || (s.kind === 'axis' && highlight?.marks?.has(s.objId));

  return (
    <div ref={wrapRef} className={`stereo-canvas planim-canvas ${className}`} style={style}>
      <svg
        ref={svgRef}
        width={size.width}
        height={size.height}
        viewBox={`0 0 ${size.width || 1} ${size.height || 1}`}
        role="img"
        aria-label={ariaLabel}
        style={{ cursor, touchAction: 'none' }}
        onPointerDown={handleDown}
        onPointerMove={handleMove}
        onPointerUp={handleUp}
        onPointerCancel={handleUp}
        onPointerLeave={onLeave}
        onContextMenu={onContextMenu && ((e) => {
          if (!frameRef.current) return;
          e.preventDefault();
          onContextMenu({ ...local(e), clientX: e.clientX, clientY: e.clientY, frame: frameRef.current });
        })}
        onDoubleClick={onDoubleClick && ((e) => {
          if (frameRef.current) onDoubleClick({ ...local(e), frame: frameRef.current });
        })}
      >
        {frame && (
          <>
            {frame.grid && (
              <g className="planim-grid">
                {frame.grid.xs.map((x) => <line key={`gx${x}`} x1={x} y1={0} x2={x} y2={frame.height} />)}
                {frame.grid.ys.map((y) => <line key={`gy${y}`} x1={0} y1={y} x2={frame.width} y2={y} />)}
              </g>
            )}
            {frame.polys.map((pg) => (
              <path
                key={pg.id}
                d={pg.d || `M${pg.points.replace(/ /g, 'L').replace(/,/g, ' ')}Z`}
                fillRule="evenodd"
                fill={pg.fill}
                fillOpacity={(highlight?.polys?.has(pg.id) ? 0.45 : pg.opacity) * (pg.ghost ? GHOST : 1)}
                stroke="none"
                className={isFlash(pg.step) ? 'stereo-flash-fill' : undefined}
              />
            ))}
            {[...frame.polys, ...(frame.curves || [])].filter((o) => o.hatch).map((o) => (
              <g key={`h-${o.id}`} stroke={o.hatchColor} strokeWidth="0.8" opacity={o.ghost ? GHOST : 1}>
                {o.hatch.map((h, i) => <line key={i} x1={h.x1} y1={h.y1} x2={h.x2} y2={h.y2} />)}
              </g>
            ))}
            {(frame.traces || []).map((o) => (
              <path
                key={o.id}
                d={o.d}
                className={`planim-trace${isFlash(o.step) ? ' stereo-flash' : ''}`}
                fill="none"
                stroke={highlight?.marks?.has(o.id) ? PLANIM_COLORS.active : o.color}
                strokeWidth={highlight?.marks?.has(o.id) ? 2.8 : o.width}
                strokeDasharray={o.dash ? DASH : undefined}
                opacity={o.ghost ? GHOST : 1}
              />
            ))}
            {frame.circles.map((c) => {
              const hl = highlight?.circles?.has(c.id);
              return (
                <circle
                  key={c.id}
                  cx={c.cx}
                  cy={c.cy}
                  r={c.r}
                  fill="none"
                  stroke={hl ? PLANIM_COLORS.active : c.color}
                  strokeWidth={c.width + (hl ? 1.2 : 0)}
                  strokeDasharray={c.dash ? DASH : undefined}
                  opacity={c.ghost && !hl ? GHOST : 1}
                  className={isFlash(c.step) ? 'stereo-flash' : undefined}
                />
              );
            })}
            {(frame.curves || []).map((c) => (
              <path key={c.id} d={c.d} fill={c.fill && !c.noFill ? c.color : 'none'} fillOpacity="0.2"
                stroke={highlight?.curves?.has(c.id) ? PLANIM_COLORS.active : c.color}
                strokeWidth={highlight?.curves?.has(c.id) ? 2.8 : c.width} strokeDasharray={c.dash ? DASH : undefined}
                opacity={c.ghost ? GHOST : 1} className={isFlash(c.step) ? 'stereo-flash' : undefined} />
            ))}
            {frame.strokes.map((s) => {
              const hl = hlLine(s);
              return (
                <line
                  key={s.id}
                  x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2}
                  stroke={hl ? PLANIM_COLORS.active : s.color}
                  strokeWidth={s.width + (hl ? 1.3 : 0)}
                  strokeDasharray={s.dash ? DASH : undefined}
                  strokeLinecap="round"
                  opacity={s.ghost && !hl ? GHOST : 1}
                  className={isFlash(s.step) ? 'stereo-flash' : undefined}
                />
              );
            })}
            {(frame.arrows || []).map((a) => (
              <polygon
                key={a.id}
                points={a.points}
                fill={highlight?.lines?.has(a.objId) || highlight?.marks?.has(a.objId) ? PLANIM_COLORS.active : a.color}
                stroke="none"
                opacity={a.ghost ? GHOST : 1}
                className={isFlash(a.step) ? 'stereo-flash-fill' : undefined}
              />
            ))}
            {frame.arcs.map((a) => (
              <path
                key={a.id}
                d={a.d}
                fill="none"
                stroke={highlight?.marks?.has(a.id) ? PLANIM_COLORS.active : PLANIM_COLORS.ink}
                strokeWidth={highlight?.marks?.has(a.id) ? 2.3 : 1.1}
                opacity={a.ghost ? GHOST : 1}
                className={isFlash(a.step) ? 'stereo-flash' : undefined}
              />
            ))}
            {frame.tickMarks.map((s) => (
              <line
                key={s.id}
                x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2}
                stroke={highlight?.marks?.has(s.opId) ? PLANIM_COLORS.active : PLANIM_COLORS.ink}
                strokeWidth={highlight?.marks?.has(s.opId) ? 2.4 : s.width || 1.2}
                strokeLinecap="round"
                opacity={s.ghost ? GHOST : 1}
                className={isFlash(s.step) ? 'stereo-flash' : undefined}
              />
            ))}
            {frame.dots.map((d) => {
              const hl = highlight?.points?.has(d.name);
              // Вершина-угол печатается без точки; в редакторе она видна бледной —
              // за неё удобно браться.
              const base = d.color ? 4 : d.corner ? 2.2 : 3;
              return (
                <circle
                  key={`p-${d.name}`}
                  cx={d.x}
                  cy={d.y}
                  r={base + (hl ? 2 : 0)}
                  fill={hl ? PLANIM_COLORS.active : d.color || (d.corner ? '#94a3b8' : d.free ? '#1d4ed8' : PLANIM_COLORS.point)}
                  opacity={d.ghost ? 0.3 : 1}
                  className={isFlash(d.step) ? 'stereo-flash-dot' : undefined}
                />
              );
            })}
            {frame.labels.filter((l) => l.tex).map((l) => (
              <g
                key={`l-${l.name}`}
                className="planim-mark-tex"
                opacity={l.ghost ? GHOST : 1}
                dangerouslySetInnerHTML={{ __html: drawingLabelSvg(l.tex, l.x, l.by, { size: 15, color: l.color || PLANIM_COLORS.label, halo: true }) }}
              />
            ))}
            {frame.labels.filter((l) => !l.tex).map((l) => (
              <text
                key={`l-${l.name}`}
                x={l.x}
                y={l.y + 5}
                textAnchor="middle"
                className="stereo-label"
                opacity={l.ghost ? 0.3 : 1}
                style={l.color ? { fill: l.color, fontWeight: 600 } : undefined}
              >
                {l.base}
                {l.sub && <tspan dy="4" fontSize="11">{l.sub}</tspan>}
              </text>
            ))}
            {frame.texts.map((t) => (
              <g
                key={`t-${t.id}`}
                className="planim-mark-tex"
                data-x={t.x}
                data-y={t.y}
                opacity={t.ghost ? GHOST : 1}
                // подпись — формулой (дробь, корень…): utils/drawingLabel
                dangerouslySetInnerHTML={{ __html: drawingLabelSvg(t.raw, t.x, t.by, { size: t.size, color: highlight?.marks?.has(t.opId) ? PLANIM_COLORS.active : PLANIM_COLORS.label, halo: true }) }}
              />
            ))}
            {previewFrame && <PlanimPreview frame={previewFrame} fromStep={preview.fromStep} />}
          </>
        )}
      </svg>
    </div>
  );
}

function PlanimPreview({ frame, fromStep }) {
  const fresh = (items) => items.filter((item) => item.step >= fromStep);
  return (
    <g className="planim-preview" aria-label="Предварительное построение" pointerEvents="none" opacity="0.7">
      {fresh(frame.curves || []).map((c) => <path key={c.id} d={c.d} fill={c.fill ? PLANIM_COLORS.active : 'none'} fillOpacity="0.2" stroke={PLANIM_COLORS.active} strokeWidth="1.8" strokeDasharray="6 4" />)}
      {fresh(frame.traces || []).map((o) => <path key={o.id} d={o.d} fill="none" stroke={PLANIM_COLORS.active} strokeWidth="1.8" />)}
      {fresh(frame.polys).map((p) => <polygon key={p.id} points={p.points} fill={PLANIM_COLORS.active} fillOpacity="0.15" />)}
      {fresh(frame.circles).map((c) => <circle key={c.id} cx={c.cx} cy={c.cy} r={c.r} fill="none" stroke={PLANIM_COLORS.active} strokeWidth="1.8" strokeDasharray="6 4" />)}
      {fresh(frame.arrows || []).map((a) => <polygon key={a.id} points={a.points} fill={PLANIM_COLORS.active} />)}
      {fresh(frame.strokes).map((s) => <line key={s.id} x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} stroke={PLANIM_COLORS.active} strokeWidth="1.8" strokeDasharray="6 4" />)}
      {fresh(frame.arcs).map((a) => a.right
        ? <polyline key={a.id} points={a.pts.map((p) => `${p.x},${p.y}`).join(' ')} fill="none" stroke={PLANIM_COLORS.active} strokeWidth="1.5" />
        : <path key={a.id} d={a.d} fill="none" stroke={PLANIM_COLORS.active} strokeWidth="1.5" />)}
      {fresh(frame.tickMarks).map((s) => <line key={s.id} x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} stroke={PLANIM_COLORS.active} strokeWidth="1.5" />)}
      {fresh(frame.dots).map((p) => <circle key={p.name} cx={p.x} cy={p.y} r="4" fill={PLANIM_COLORS.active} />)}
      {fresh(frame.labels).map((l) => <text key={l.name} x={l.x} y={l.y} className="stereo-label" textAnchor="middle" dominantBaseline="central" fill={PLANIM_COLORS.active}>{l.base}{l.sub && <tspan baselineShift="sub" fontSize="11">{l.sub}</tspan>}</text>)}
      {fresh(frame.texts).map((t) => <g key={t.id} dangerouslySetInnerHTML={{ __html: drawingLabelSvg(t.raw, t.x, t.by, { size: t.size, color: PLANIM_COLORS.active, halo: true }) }} />)}
    </g>
  );
}
