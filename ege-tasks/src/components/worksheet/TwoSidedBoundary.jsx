import { useRef, useState } from 'react';
import { MM_PX } from '../../utils/workCopies';

/**
 * Граница между местом двух заданий. Тянут мышью или пальцем, с клавиатуры —
 * стрелками (Shift — по 10 мм), двойной щелчок делит место снова поровну.
 * Пока тянут, двигается только линия: лист пересчитывается, когда отпустили.
 * @param limits — () => [вверх ≤ 0, вниз ≥ 0], мм
 */
export default function TwoSidedBoundary({ name, limits, onMove, onReset }) {
  const [shift, setShift] = useState(null);
  const drag = useRef(null);
  const at = (e) => {
    const { y, scale, range: [up, down] } = drag.current;
    return Math.min(down, Math.max(up, (e.clientY - y) / (MM_PX * scale)));
  };
  const finish = (e, apply) => {
    if (!drag.current) return;
    const d = at(e);
    drag.current = null;
    setShift(null);
    if (apply && Math.abs(d) >= 0.5) onMove(d);
  };
  return (
    <div
      className={`tss-boundary${shift !== null ? ' tss-boundary--moving' : ''}`}
      role="separator"
      aria-orientation="horizontal"
      aria-label={name}
      title="Потяните, чтобы дать заданию больше места. Двойной щелчок — поровну"
      tabIndex={0}
      style={shift !== null ? { transform: `translateY(${shift}mm)` } : undefined}
      onPointerDown={(e) => {
        if (e.button) return;
        e.preventDefault();
        try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* нет захвата — не страшно */ }
        const page = e.currentTarget.closest('.tss-page');
        const scale = page?.offsetWidth ? page.getBoundingClientRect().width / page.offsetWidth : 1;
        drag.current = { y: e.clientY, scale: scale || 1, range: limits() };
        setShift(0);
      }}
      onPointerMove={(e) => { if (drag.current) setShift(at(e)); }}
      onPointerUp={(e) => finish(e, true)}
      onPointerCancel={(e) => finish(e, false)}
      onDoubleClick={onReset}
      onKeyDown={(e) => {
        if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
        e.preventDefault();
        const [up, down] = limits();
        const d = Math.min(down, Math.max(up, (e.shiftKey ? 10 : 2) * (e.key === 'ArrowDown' ? 1 : -1)));
        if (d) onMove(d);
      }}
    >
      {shift !== null && <span className="tss-boundary-label">{shift > 0 ? '+' : ''}{Math.round(shift)} мм</span>}
    </div>
  );
}
