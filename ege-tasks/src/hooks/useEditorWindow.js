import { useEffect, useRef } from 'react';

const POPUPS = '.ant-select-dropdown, .ant-dropdown, .ant-popover, .ant-picker-dropdown, .ant-image-preview-wrap, .ant-drawer-open';
const shown = (el) => window.getComputedStyle(el).display !== 'none';
const layer = (el) => Number(window.getComputedStyle(el).zIndex) || 0;

/**
 * Открыто ли что-нибудь поверх окна, в котором лежит node: другое окно
 * (конструктор чертежа, обрезка, вопрос) или, если popups, раскрытый список.
 */
export function hasOverlayAbove(node, { popups = true } = {}) {
  const own = node?.closest?.('.ant-modal-wrap');
  const modal = [...document.querySelectorAll('.ant-modal-wrap')].some((el) => {
    if (el === own || !shown(el)) return false;
    if (!own) return true;
    // Окно, из которого открыли наше, тоже на экране, но лежит под ним.
    const diff = layer(el) - layer(own);
    return diff > 0 || (diff === 0 && Boolean(own.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING));
  });
  return modal || (popups && [...document.querySelectorAll(POPUPS)]
    .some((el) => !/-hidden(\s|$)/.test(el.className) && shown(el)));
}

/**
 * Полноэкранное окно с правками: Esc просит закрыть, Ctrl+S (⌘S) сохраняет,
 * Ctrl+Enter (⌘Enter) сохраняет и открывает следующую (если есть onNext), а закрытие вкладки и «Назад» браузера не уносят несохранённое молча.
 *
 * anchor — ref элемента внутри окна. Esc срабатывает, только если наше окно
 * верхнее: у чертежей, списков и поиска в поле «Код» свой Esc.
 */
export default function useEditorWindow({ open, dirty, anchor, onClose, onSave, onNext }) {
  const handlers = useRef({});
  handlers.current = { onClose, onSave, onNext };

  useEffect(() => {
    if (!open) return undefined;
    let covered = false;
    let popup = false;
    // Смотрим ДО остальных обработчиков: к нашему список уже может закрыться сам.
    const before = (event) => {
      // Раньше поля «Код»: там Ctrl+Enter — пустая строка.
      if ((event.ctrlKey || event.metaKey) && /^(Numpad)?Enter$/.test(event.code) && handlers.current.onNext
        && !hasOverlayAbove(anchor.current)) {
        event.preventDefault();
        event.stopPropagation();
        if (!event.repeat) handlers.current.onNext();
        return;
      }
      if (event.key !== 'Escape' && event.code !== 'KeyS') return;
      covered = hasOverlayAbove(anchor.current, { popups: false });
      popup = !covered && hasOverlayAbove(anchor.current);
    };
    const onKey = (event) => {
      // По e.code: на русской раскладке e.key — «ы».
      if ((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.code === 'KeyS') {
        event.preventDefault();
        if (!covered && !event.repeat) handlers.current.onSave();
        return;
      }
      if (event.key !== 'Escape' || covered || popup || event.defaultPrevented || event.isComposing) return;
      if (document.activeElement?.tagName === 'IFRAME') return; // GeoGebra
      handlers.current.onClose();
    };
    window.addEventListener('keydown', before, true);
    document.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', before, true);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, anchor]);

  useEffect(() => {
    if (!open || !dirty) return undefined;
    const onUnload = (event) => {
      event.preventDefault();
      event.returnValue = '';
    };
    // «Назад» (и жест на трекпаде) при правках — просьба закрыть окно: адрес
    // возвращаем, раньше маршрутизатора, и спрашиваем.
    const here = window.history.state?.idx;
    let returning = false;
    const onPop = (event) => {
      event.stopImmediatePropagation();
      if (returning) {
        returning = false;
        return;
      }
      returning = true;
      window.history.go(here != null && event.state?.idx != null ? here - event.state.idx : 1);
      handlers.current.onClose();
    };
    window.addEventListener('beforeunload', onUnload);
    window.addEventListener('popstate', onPop, true);
    return () => {
      window.removeEventListener('beforeunload', onUnload);
      window.removeEventListener('popstate', onPop, true);
    };
  }, [open, dirty]);
}
