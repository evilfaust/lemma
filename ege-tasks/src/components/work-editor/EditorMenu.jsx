import { useEffect, useState } from 'react';
import { Drawer, Popover } from 'antd';
import useIsMobile from '../../hooks/useIsMobile';

/**
 * Меню редактора: на компьютере — у кнопки, на телефоне — шторка снизу.
 * items: { label, hint, run, danger, disabled } | 'line' | ложное значение.
 * children(close) — своё содержимое вместо пунктов.
 */
export default function EditorMenu({
  items = [], children, className = 'we-ic', label, title, button, placement = 'bottomRight', wide = false, onOpen,
}) {
  const narrow = useIsMobile();
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  const toggle = (next) => { if (next) onOpen?.(); setOpen(next); };

  useEffect(() => {
    if (!open || narrow) return undefined;
    // Раньше обработчика экрана: Esc закрывает меню, а не панель под ним.
    const onKey = (event) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      setOpen(false);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, narrow]);

  const content = (
    <div className={`we-menu${wide ? ' is-wide' : ''}`} role={children ? undefined : 'menu'}>
      {children ? children(close) : items.filter(Boolean).map((item, i) => (item === 'line' ? <hr key={`line-${i}`} /> : (
        <button key={item.label} type="button" role="menuitem" disabled={item.disabled}
          className={item.danger ? 'is-danger' : undefined} onClick={() => { close(); item.run(); }}>
          {item.label}
          {item.hint && <small>{item.hint}</small>}
        </button>
      )))}
    </div>
  );
  const trigger = (
    <button type="button" className={className} aria-label={label} title={title} aria-haspopup={children ? 'dialog' : 'menu'} aria-expanded={open}
      onClick={narrow ? () => toggle(true) : undefined}>
      {button ?? '⋯'}
    </button>
  );

  if (narrow) {
    return (
      <>
        {trigger}
        <Drawer rootClassName="we-sheet" placement="bottom" height="auto" open={open} onClose={close} closable={false} title={null}>
          {content}
        </Drawer>
      </>
    );
  }
  return (
    <Popover trigger="click" placement={placement} arrow={false} open={open} onOpenChange={toggle} content={content} destroyOnHidden
      styles={{ body: { padding: 5, border: '1px solid var(--rule)' } }}>
      {trigger}
    </Popover>
  );
}
