/**
 * Вид «Моих работ» — вкладка, поиск, класс, раздел или папка, порядок
 * (v3.9.620). Живёт в sessionStorage: переход в редактор и обратно, обновление
 * страницы его не сбрасывают, а на другой день и в новой вкладке список снова
 * полный.
 */
import { PLACES, UNFILED, WORK_SORTS, isFolderPlace } from './worksRows';

const KEY = 'wm.view';
const TTL_MS = 8 * 60 * 60 * 1000;

export const DEFAULT_WORKS_VIEW = {
  tab: 'works', search: '', workClass: null, place: 'all', sort: 'date_desc',
};

function validPlace(value) {
  if (typeof value !== 'string') return false;
  if (Object.hasOwn(PLACES, value) || value === UNFILED) return true;
  if (!isFolderPlace(value)) return false;
  try {
    const path = JSON.parse(value);
    return path.length > 0 && path.every(name => typeof name === 'string');
  } catch {
    return false;
  }
}

export function loadWorksView(teacherId, now = Date.now()) {
  try {
    const saved = JSON.parse(sessionStorage.getItem(KEY));
    if (!teacherId || saved?.teacherId !== teacherId || now - saved.at > TTL_MS) return DEFAULT_WORKS_VIEW;
    const view = Object.fromEntries(Object.entries(DEFAULT_WORKS_VIEW)
      .map(([key, value]) => [key, saved.view[key] ?? value]));
    if (!validPlace(view.place)) view.place = DEFAULT_WORKS_VIEW.place;
    if (!WORK_SORTS.some(sort => sort.value === view.sort)) view.sort = DEFAULT_WORKS_VIEW.sort;
    return view;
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
