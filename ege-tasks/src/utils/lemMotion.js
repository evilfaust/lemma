/**
 * Анимированный Лем (v3.9.587): когда позе можно ожить.
 *
 * Чистые правила без картинок — файлы подключает `student/LemMascot.jsx`
 * (`src/assets/lem/anim/<поза>.webp`: анимированный WebP, одно проигрывание,
 * холст и первый/последний кадр — как у статичной позы, поэтому подмена
 * статика → анимация → статика не видна глазу).
 *
 * Правила:
 *  - сначала всегда статика, анимация подгружается фоном и играет ОДИН раз;
 *  - «уменьшить движение» или экономия трафика — только статика;
 *  - на главной — не чаще раза в день на позу (`once`), иначе Лем махал бы
 *    при каждом возвращении из теста;
 *  - внутри теста Лем не двигается (там его и нет).
 */

/** Позы с анимацией → длительность одного проигрывания, мс. */
export const LEM_ANIMATED = {
  greeting: 1800,
  success: 1800,
  thinking: 1800,
  idea: 1800,
  question: 1800,
  gratitude: 1800,
};

/** Анимация начинается после появления Лема (`lemPop` в lemMascot.css). */
export const LEM_PLAY_DELAY_MS = 450;

/** Ученик или его телефон просят меньше движения/трафика. */
export function motionAllowed({ reducedMotion = false, saveData = false } = {}) {
  return !reducedMotion && !saveData;
}

/** Окружение браузера: «уменьшить движение» и режим экономии трафика. */
export function motionEnv(win = typeof window !== 'undefined' ? window : undefined) {
  const reducedMotion = !!win?.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
  const saveData = !!win?.navigator?.connection?.saveData;
  return { reducedMotion, saveData };
}

export function canAnimate(pose, env) {
  return !!LEM_ANIMATED[pose] && motionAllowed(env);
}

const storageKey = (key) => `lemma-lem-played:${key}`;

function ymd(now) {
  const d = new Date(now);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Анимация с ключом `key` уже играла сегодня. */
export function playedToday(key, { now = Date.now(), storage } = {}) {
  if (!key || !storage) return false;
  try {
    return storage.getItem(storageKey(key)) === ymd(now);
  } catch {
    return false;
  }
}

/** Отметить: анимация с ключом `key` сыграна сегодня. */
export function markPlayed(key, { now = Date.now(), storage } = {}) {
  if (!key || !storage) return;
  try {
    storage.setItem(storageKey(key), ymd(now));
  } catch { /* приватный режим — просто сыграет ещё раз */ }
}

/**
 * Играть ли анимацию при появлении.
 * @param {object} p
 * @param {string} p.pose
 * @param {boolean} p.animate — место вообще разрешает анимацию
 * @param {string} [p.once]   — ключ «раз в день» (главная)
 * @param {object} p.env      — `motionEnv()`
 */
export function shouldAutoplay({ pose, animate, once, env, now = Date.now(), storage } = {}) {
  if (!animate || !canAnimate(pose, env)) return false;
  if (once && playedToday(once, { now, storage })) return false;
  return true;
}
