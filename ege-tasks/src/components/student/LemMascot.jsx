import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LEM_POSES, pickLemPose } from '../../utils/lemMascot';
import { LEM_ANIMATED, LEM_PLAY_DELAY_MS, canAnimate, markPlayed, motionEnv, shouldAutoplay } from '../../utils/lemMotion';
import './lemMascot.css';

// Все позы — WebP ~20 КБ; Vite кладёт в assets/ только те, что импортированы.
const FILES = import.meta.glob('../../assets/lem/*.webp', { eager: true, import: 'default' });
const srcOf = (pose) => FILES[`../../assets/lem/${pose}.webp`];

// Анимации (v3.9.587) — 25–300 КБ, поэтому в разметке их нет: здесь только
// адреса, файл качается фоном, когда позе пора ожить.
const ANIM_FILES = import.meta.glob('../../assets/lem/anim/*.webp', { eager: true, import: 'default' });
const animSrcOf = (pose) => ANIM_FILES[`../../assets/lem/anim/${pose}.webp`];

// Скачанные анимации: одна загрузка на файл за сеанс.
const blobs = new Map();
function loadAnim(url) {
  if (!blobs.has(url)) {
    const p = fetch(url).then((r) => {
      if (!r.ok) throw new Error(String(r.status));
      return r.blob();
    });
    p.catch(() => blobs.delete(url));
    blobs.set(url, p);
  }
  return blobs.get(url);
}

function storage() {
  try { return window.localStorage; } catch { return null; }
}

/**
 * Маскот Лем. `pose` — конкретная поза, иначе выбирается по `mood`
 * (с `seed` — устойчиво, без — случайно, один раз на монтирование).
 *
 * `animate` — поза с анимацией оживает один раз, когда Лем попал на экран
 * (сначала статика, анимация подменяет её после загрузки и уходит обратно в
 * статику). `once` — ключ «не чаще раза в день» (главная). Нажатие на
 * анимированного Лема повторяет движение. Правила — `utils/lemMotion.js`.
 * Украшение: для скринридера пустой alt.
 */
export default function LemMascot({ mood = 'start', pose, seed, size = 120, className = '', animate = false, once }) {
  // Случайная поза — одна на настроение: перерисовка её не меняет.
  const randomPose = useMemo(() => pickLemPose(mood), [mood]);
  const key = pose || (seed != null && seed !== '' ? pickLemPose(mood, { seed }) : randomPose);
  const src = srcOf(key);
  const animSrc = animate ? animSrcOf(key) : null;
  const meta = LEM_POSES[key];

  const imgRef = useRef(null);
  const [playing, setPlaying] = useState(null); // blob: URL текущего проигрывания
  const timers = useRef([]);
  const urlRef = useRef(null);

  const stop = useCallback(() => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    if (urlRef.current) {
      URL.revokeObjectURL?.(urlRef.current);
      urlRef.current = null;
    }
    setPlaying(null);
  }, []);

  const play = useCallback(async () => {
    if (!animSrc || !canAnimate(key, motionEnv()) || typeof URL?.createObjectURL !== 'function') return false;
    try {
      const blob = await loadAnim(animSrc);
      if (!imgRef.current) return false;
      stop();
      // Новый blob: URL на каждое проигрывание — иначе браузер не начнёт
      // одноразовую анимацию с начала.
      const url = URL.createObjectURL(blob);
      urlRef.current = url;
      setPlaying(url);
      timers.current.push(setTimeout(stop, LEM_ANIMATED[key] + 200));
      return true;
    } catch {
      return false;
    }
  }, [animSrc, key, stop]);

  useEffect(() => {
    const el = imgRef.current;
    if (!el || !shouldAutoplay({ pose: key, animate: !!animSrc, once, env: motionEnv(), storage: storage() })) return undefined;
    let cancelled = false;
    const start = () => {
      timers.current.push(setTimeout(() => {
        if (cancelled) return;
        play().then((ok) => { if (ok && once) markPlayed(once, { storage: storage() }); });
      }, LEM_PLAY_DELAY_MS));
    };
    // Оживает, когда виден хотя бы наполовину (подсказка ниже экрана ждёт).
    if (typeof IntersectionObserver === 'undefined') {
      start();
      return () => { cancelled = true; stop(); };
    }
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        io.disconnect();
        start();
      }
    }, { threshold: 0.5 });
    io.observe(el);
    return () => { cancelled = true; io.disconnect(); stop(); };
  }, [key, animSrc, once, play, stop]);

  if (!src || !meta) return null;
  const replayable = !!animSrc;
  return (
    <img
      ref={imgRef}
      className={`lem-mascot${replayable ? ' lem-mascot--anim' : ''} ${className}`.trim()}
      src={playing || src}
      alt=""
      aria-hidden="true"
      width={meta.w}
      height={meta.h}
      style={{ height: size }}
      decoding="async"
      draggable={false}
      data-pose={key}
      data-playing={playing ? 'true' : undefined}
      onClick={replayable ? () => { if (!playing) play(); } : undefined}
    />
  );
}
