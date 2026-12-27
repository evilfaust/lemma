import { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { parsePath, UNSAFE_NavigationContext as NavigationContext, useLocation } from 'react-router-dom';

/**
 * Вопрос перед уходом со страницы, пока `active` (есть несохранённые правки).
 * Приложение живёт на BrowserRouter, где `useBlocker` не работает, поэтому
 * переходы перехватываем сами: ссылки и меню — на push/replace маршрутизатора,
 * «Назад» — на popstate раньше него, закрытие вкладки — beforeunload.
 *
 * pending — ждём ответа; leave() — уйти, куда собирались; stay() — остаться;
 * allow() — следующий переход не спрашивать (сами уходим после сохранения).
 */
export default function useLeaveGuard(active) {
  const { navigator } = useContext(NavigationContext);
  const { pathname } = useLocation();
  const [pending, setPending] = useState(null);
  const allowed = useRef(false);

  useEffect(() => {
    allowed.current = false;
    if (!active) return undefined;

    const own = { push: navigator.push, replace: navigator.replace };
    const guarded = (method) => (to, ...rest) => {
      const go = () => own[method].call(navigator, to, ...rest);
      const target = (typeof to === 'string' ? parsePath(to) : to)?.pathname;
      if (allowed.current || !target || target === pathname) go();
      else setPending({ go });
    };
    navigator.push = guarded('push');
    navigator.replace = guarded('replace');

    const here = window.history.state?.idx;
    let returning = false;
    const onPop = (event) => {
      if (returning) {
        returning = false;
        event.stopImmediatePropagation();
        return;
      }
      if (allowed.current || window.location.pathname === pathname) return;
      event.stopImmediatePropagation();
      const step = here != null && event.state?.idx != null ? event.state.idx - here : -1;
      returning = true;
      window.history.go(-step);
      setPending({ go: () => window.history.go(step) });
    };
    const onUnload = (event) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('popstate', onPop, true);
    window.addEventListener('beforeunload', onUnload);
    return () => {
      navigator.push = own.push;
      navigator.replace = own.replace;
      window.removeEventListener('popstate', onPop, true);
      window.removeEventListener('beforeunload', onUnload);
    };
  }, [active, navigator, pathname]);

  const allow = useCallback(() => { allowed.current = true; }, []);
  const stay = useCallback(() => setPending(null), []);
  const leave = useCallback(() => {
    allowed.current = true;
    setPending(null);
    pending?.go();
  }, [pending]);

  return { pending: Boolean(pending), leave, stay, allow };
}
