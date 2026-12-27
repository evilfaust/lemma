import { useEffect, useRef, useState } from 'react';

const EDGE = 30;

/**
 * Список задач варианта слева: нажать — перейти, перетащить (мышью или
 * пальцем) — переставить. Точка — у задачи есть что проверить.
 */
export default function TaskRail({ tasks, labels, marked, root, onGo, onMove }) {
  const rail = useRef(null);
  const [current, setCurrent] = useState(0);
  const [drag, setDrag] = useState(null); // { from, to } — to: место вставки, 0…n
  const dragged = useRef(false);

  // Где сейчас читают: последняя карточка, начавшаяся выше верхней трети.
  useEffect(() => {
    let frame = 0;
    const spy = () => {
      frame = 0;
      let last = 0;
      root.current?.querySelectorAll('.we-task').forEach((card) => {
        if (card.getBoundingClientRect().top < 140) last = Number(card.dataset.at);
      });
      setCurrent(last);
    };
    const onScroll = () => { frame = frame || requestAnimationFrame(spy); };
    spy();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => { window.removeEventListener('scroll', onScroll); cancelAnimationFrame(frame); };
  }, [root, tasks]);

  const start = (from) => (event) => {
    if (event.button) return;
    dragged.current = false;
    const y0 = event.clientY;
    let to = null;
    const place = (y) => {
      const rows = [...rail.current.querySelectorAll('.we-row')];
      const found = rows.findIndex((row) => { const box = row.getBoundingClientRect(); return y < box.top + box.height / 2; });
      return found < 0 ? rows.length : found;
    };
    const move = (e) => {
      if (to == null && Math.abs(e.clientY - y0) < 5) return;
      dragged.current = true;
      to = place(e.clientY);
      setDrag({ from, to });
      const box = rail.current.getBoundingClientRect();
      if (e.clientY < box.top + EDGE) rail.current.scrollTop -= 12;
      if (e.clientY > Math.min(box.bottom, window.innerHeight) - EDGE) rail.current.scrollTop += 12;
    };
    const stop = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', stop);
      setDrag(null);
    };
    const up = () => {
      stop();
      if (to == null) return;
      const target = to > from ? to - 1 : to;
      if (target !== from) onMove(from, target);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', stop);
  };

  const rowClass = (i) => {
    const names = ['we-row'];
    if (i === current) names.push('is-on');
    if (drag?.from === i) names.push('is-drag');
    if (drag?.to === i) names.push('is-over');
    if (drag?.to === tasks.length && i === tasks.length - 1) names.push('is-under');
    return names.join(' ');
  };

  return (
    <nav ref={rail} className="we-rail" aria-label="Порядок задач">
      {tasks.map((task, i) => (
        <button key={task.id} type="button" className={rowClass(i)} title={labels[i]}
          onPointerDown={start(i)} onClick={() => { if (dragged.current) dragged.current = false; else onGo(i); }}>
          <b>{i + 1}</b><span>{labels[i]}</span>{marked.has(task.id) && <i title="Есть что проверить" />}
        </button>
      ))}
      {tasks.length > 1 && <p>Нажмите, чтобы перейти. Перетащите, чтобы переставить.</p>}
    </nav>
  );
}
