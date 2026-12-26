/**
 * Вид «Моих работ» — вкладка, поиск, фильтры, сортировка (v3.9.620). Живёт в
 * sessionStorage: переход в редактор и обратно, обновление страницы его не
 * сбрасывают, а на другой день и в новой вкладке список снова полный.
 */
const KEY = 'wm.view';
const TTL_MS = 8 * 60 * 60 * 1000;

export const UNFILED = '__none__';
export const DEFAULT_WORKS_VIEW = {
  tab: 'works', search: '', workClass: null, status: 'active', topic: null, folder: null, sort: 'date_desc',
};

function validFolder(value) {
  if (value === null || value === UNFILED) return true;
  try {
    const path = JSON.parse(value);
    return Array.isArray(path) && path.length > 0 && path.every(name => typeof name === 'string');
  } catch {
    return false;
  }
}

export function loadWorksView(teacherId, now = Date.now()) {
  try {
    const saved = JSON.parse(sessionStorage.getItem(KEY));
    if (!teacherId || saved?.teacherId !== teacherId || now - saved.at > TTL_MS) return DEFAULT_WORKS_VIEW;
    const view = { ...DEFAULT_WORKS_VIEW, ...saved.view };
    return validFolder(view.folder) ? view : { ...view, folder: null };
  } catch {
    return DEFAULT_WORKS_VIEW;
  }
}

export function saveWorksView(teacherId, view, now = Date.now()) {
  if (!teacherId) return;
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ teacherId, at: now, view }));
  } catch { /* хранилище недоступно — вид просто не запомнится */ }
}
