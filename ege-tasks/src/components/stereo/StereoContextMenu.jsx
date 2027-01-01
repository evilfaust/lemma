import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { POINT_COLORS } from '../../utils/stereo';

/**
 * Меню по правому клику на чертеже. Что можно сделать с объектом, решает
 * contextActions (utils/stereo/tools.js), сами действия — у редактора.
 * @param at      — { x, y } внутри холста
 * @param title   — что под курсором
 * @param color   — нынешний цвет объекта ('' — без цвета), undefined — не красится
 * @param onColor — (цвет, { whole }) — whole: с Shift, прямая целиком
 * @param items   — [{ key, label, run, danger }]
 */
export default function StereoContextMenu({ at, title, color, onColor, wholeLine = false, items, onClose }) {
  const ref = useRef(null);
  const [pos, setPos] = useState({ left: at.x, top: at.y });

  // У края холста меню сдвигается внутрь.
  useLayoutEffect(() => {
    const el = ref.current;
    const box = el?.offsetParent;
    if (!box) return;
    setPos({
      left: Math.max(4, Math.min(at.x, box.clientWidth - el.offsetWidth - 4)),
      top: Math.max(4, Math.min(at.y, box.clientHeight - el.offsetHeight - 4)),
    });
  }, [at.x, at.y]);

  useEffect(() => {
    const away = (e) => { if (!ref.current?.contains(e.target)) onClose(); };
    const esc = (e) => {
      if (e.key !== 'Escape') return;
      e.stopImmediatePropagation();
      onClose();
    };
    document.addEventListener('pointerdown', away);
    window.addEventListener('keydown', esc, true);
    return () => {
      document.removeEventListener('pointerdown', away);
      window.removeEventListener('keydown', esc, true);
    };
  }, [onClose]);

  return (
    <div ref={ref} className="planim-ctxmenu stereo-ctxmenu" role="menu" aria-label="Действия с объектом" style={pos}>
      <div className="planim-ctxmenu__title">{title}</div>
      {color !== undefined && (
        <div className="stereo-ctxmenu__colors" role="group" aria-label="Цвет">
          {POINT_COLORS.map((c) => {
            const on = color === c.key;
            const label = on ? `${c.label} — снять` : c.label;
            return (
              <button
                key={c.key}
                type="button"
                role="menuitemradio"
                aria-checked={on}
                aria-label={label}
                title={wholeLine ? `${label} (Shift — прямая целиком)` : label}
                className={`stereo-palette__swatch${on ? ' is-active' : ''}`}
                style={{ background: c.hex }}
                onClick={(e) => { onClose(); onColor(c.key, { whole: e.shiftKey }); }}
              />
            );
          })}
        </div>
      )}
      {items.map((item) => (
        <button
          key={item.key}
          type="button"
          role="menuitem"
          className={item.danger ? 'is-danger' : undefined}
          onClick={() => { onClose(); item.run(); }}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}
