import { useMemo } from 'react';
import { LEM_POSES, pickLemPose } from '../../utils/lemMascot';
import './lemMascot.css';

// Все позы — WebP ~20 КБ; Vite кладёт в assets/ только те, что импортированы.
const FILES = import.meta.glob('../../assets/lem/*.webp', { eager: true, import: 'default' });
const srcOf = (pose) => FILES[`../../assets/lem/${pose}.webp`];

/**
 * Маскот Лем. `pose` — конкретная поза, иначе выбирается по `mood`
 * (с `seed` — устойчиво, без — случайно, один раз на монтирование).
 * Украшение: для скринридера пустой alt.
 */
export default function LemMascot({ mood = 'start', pose, seed, size = 120, className = '' }) {
  // Случайная поза — одна на настроение: перерисовка её не меняет.
  const randomPose = useMemo(() => pickLemPose(mood), [mood]);
  const key = pose || (seed != null && seed !== '' ? pickLemPose(mood, { seed }) : randomPose);
  const src = srcOf(key);
  const meta = LEM_POSES[key];
  if (!src || !meta) return null;
  return (
    <img
      className={`lem-mascot ${className}`.trim()}
      src={src}
      alt=""
      aria-hidden="true"
      width={meta.w}
      height={meta.h}
      style={{ height: size }}
      decoding="async"
      draggable={false}
      data-pose={key}
    />
  );
}
