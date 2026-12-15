/**
 * «У Lemma новый значок» для iPhone (v3.9.560).
 *
 * Android и компьютер меняют значок установленного приложения сами — по
 * манифесту. iOS запоминает картинку один раз, при «На экран „Домой“», и больше
 * её не перечитывает: обновить значок можно только переустановкой. Поэтому
 * ученикам на iPhone один раз показываем плашку с инструкцией.
 *
 * Как отличить старую установку от новой: у приложения с экрана «Домой» на iOS
 * своё хранилище, отдельное от Safari, и при удалении значка оно стирается.
 * Значит, если при первом запуске этой версии в хранилище уже лежит вход
 * ученика — значок ставили раньше, он старый. Пусто — установка свежая,
 * значок уже новый, плашка не нужна. Решение записывается сразу при загрузке
 * модуля (до входа), иначе свежий вход выглядел бы как «старый пользователь».
 *
 * Следующая смена логотипа: поднять ICON_GENERATION — плашка покажется снова
 * всем, у кого значок старее.
 */

export const ICON_GENERATION = 2;
export const ICON_GEN_KEY = 'lemma.pwa.iconGen';
/** Ключ входа PocketBase (LocalAuthStore по умолчанию). */
export const AUTH_KEY = 'pocketbase_auth';

/** Какого поколения значок стоит на экране; при первом запуске — решить и записать. */
export function bootIconGeneration(storage) {
  try {
    const raw = storage.getItem(ICON_GEN_KEY);
    if (raw != null) return Number(raw) || 1;
    const gen = storage.getItem(AUTH_KEY) ? 1 : ICON_GENERATION;
    storage.setItem(ICON_GEN_KEY, String(gen));
    return gen;
  } catch {
    return ICON_GENERATION; // приватный режим — не знаем, не беспокоим
  }
}

/** Плашка нужна: iPhone/iPad, открыто значком, и значок старее текущего. */
export function needsIconRefresh({ ios, standalone, generation }) {
  return !!ios && !!standalone && generation < ICON_GENERATION;
}

/** Плашку закрыли — больше не показывать. */
export function markIconRefreshed(storage) {
  try { storage.setItem(ICON_GEN_KEY, String(ICON_GENERATION)); } catch { /* приватный режим */ }
}

const bootGeneration = typeof window !== 'undefined' && window.localStorage
  ? bootIconGeneration(window.localStorage)
  : ICON_GENERATION;

/** Поколение значка, определённое при загрузке страницы. */
export const homeIconGeneration = () => bootGeneration;
