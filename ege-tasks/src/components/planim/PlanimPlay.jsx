import { useCallback, useEffect, useMemo, useState } from 'react';
import { playTargets, applySlider } from '../../utils/planim/slider';
import { pickPoint } from '../../utils/planim/render';
import { draggableOp, dragTarget, dragPosition, setOpPosition } from '../../utils/planim/tools';
import { evaluateScene } from '../../utils/planim/scene';
import './planimPlay.css';

const show = (v) => String(Math.round(v * 100) / 100).replace('.', ',');

/**
 * Движение точек учеником: учитель разрешил «ползунок K» — ученик двигает K
 * ползунком или пальцем по чертежу, остальное перестраивается. Строить и
 * сохранять нечего: правки живут, пока открыта страница.
 * @param step — сколько шагов показано: точка ещё не построена — двигать нечего
 */
export function usePlanimPlay(source, step) {
  const [scene, setScene] = useState(source);
  useEffect(() => { setScene(source); }, [source]);
  const targets = useMemo(() => playTargets(scene).filter((t) => {
    const id = t.key.split(':')[1];
    return scene.ops.findIndex((o) => o.id === id) < step;
  }), [scene, step]);
  const move = useCallback((key, value) => setScene((s) => applySlider(s, key, value) || s), []);
  const reset = useCallback(() => setScene(source), [source]);

  const getDragTarget = useCallback((pt, frame) => {
    const name = pickPoint(frame, pt.x, pt.y);
    const op = name && scene.play?.includes(name) ? draggableOp(scene, name) : null;
    return op && op.type !== 'point' ? dragTarget(evaluateScene(scene), op) : null;
  }, [scene]);
  const onDrag = useCallback(({ phase, x, y, frame, target }) => {
    if (phase !== 'move') return;
    const pos = dragPosition(target, frame, x, y);
    if (pos) setScene((s) => setOpPosition(s, target.opId, pos));
  }, []);

  return {
    scene, targets, move, reset, moved: scene !== source, canvas: targets.length ? { getDragTarget, onDrag } : {},
  };
}

/** Ползунки под чертежом: обычный input — на телефоне удобнее и легче. */
export default function PlanimPlay({ play }) {
  if (!play.targets.length) return null;
  return (
    <div className="planim-play" role="group" aria-label="Подвигайте точку">
      {play.targets.map((t) => (
        <label key={t.key} className="planim-play__row">
          <span>{t.label}</span>
          <input
            type="range"
            min={t.min}
            max={t.max}
            step={t.step}
            value={t.value}
            aria-label={t.label}
            onChange={(e) => play.move(t.key, Number(e.target.value))}
          />
          {t.key.startsWith('t:') ? <output /> : <output>{show(t.value)}{t.unit || ''}</output>}
        </label>
      ))}
      {play.moved && <button type="button" className="planim-play__reset" onClick={play.reset}>Вернуть как было</button>}
    </div>
  );
}
