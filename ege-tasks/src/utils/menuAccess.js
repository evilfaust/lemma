/**
 * Фильтр бокового меню по правам учителя.
 *
 * section — ключ из ALL_SECTIONS (AuthContext): нет доступа к секции — нет пункта.
 * editOnly — пункт только для editor/superadmin.
 *
 * Пункт группы без своего `section` наследует секцию группы. Пункт со СВОЕЙ
 * секцией виден по ней, даже если секция группы закрыта: так «Ученики»
 * (секция students) живут внутри «Моего пространства» (секция workspace), и
 * учитель с одним доступом к ученикам не теряет их при переезде (v3.9.582).
 * Группа, в которой не осталось пунктов, не показывается.
 *
 * Свойства `section`/`editOnly` из результата убираются — иначе Ant Design
 * ругается на неизвестные пропсы в DOM.
 */
export function filterMenuItems(items = [], { hasSection = () => true, canEdit = false } = {}) {
  const filterItem = (item, parentAllowed) => {
    const allowed = item.section ? hasSection(item.section) : parentAllowed;
    if (item.editOnly && !canEdit) return null;
    const { section: _s, editOnly: _e, children, ...rest } = item;
    if (children) {
      const kept = children.map((child) => filterItem(child, allowed)).filter(Boolean);
      return kept.length ? { ...rest, children: kept } : null;
    }
    return allowed ? rest : null;
  };
  return items.map((item) => filterItem(item, true)).filter(Boolean);
}

// «Моё пространство»: на виду — то, чем пользуются каждый день, остальное —
// вложенной группой «Ещё» (v3.9.617).
export const WORKSPACE_MORE = 'workspace-more';
export const WORKSPACE_MORE_KEYS = ['summer', 'stories', 'daily-tests', 'notes', 'todos', 'materials', 'ktp'];

/** Какие группы меню раскрыть, чтобы был виден пункт открытой страницы. */
export function menuParents(menuGroup, menuKey) {
  if (!menuGroup) return [];
  return menuGroup === 'workspace-group' && WORKSPACE_MORE_KEYS.includes(menuKey)
    ? [menuGroup, WORKSPACE_MORE] : [menuGroup];
}
