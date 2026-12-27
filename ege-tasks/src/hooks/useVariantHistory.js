import { useCallback, useState } from 'react';

const LIMIT = 50;

/**
 * Варианты работы с историей правок («Отменить»).
 *   change(next | prev => next) — правка состава, её можно отменить;
 *   patch(fn) — задачу поправили или удалили в самом банке: правка идёт и во
 *     все прошлые снимки, иначе «Отменить» вернула бы старый текст;
 *   reset(variants) — загрузили работу: история пуста.
 */
export default function useVariantHistory() {
  const [state, setState] = useState({ variants: [], past: [] });

  const change = useCallback((update) => setState((prev) => {
    const next = typeof update === 'function' ? update(prev.variants) : update;
    return next === prev.variants ? prev : { variants: next, past: [...prev.past, prev.variants].slice(-LIMIT) };
  }), []);
  const undo = useCallback(() => setState((prev) => (prev.past.length
    ? { variants: prev.past.at(-1), past: prev.past.slice(0, -1) }
    : prev)), []);
  const patch = useCallback((fn) => setState(prev => ({ variants: fn(prev.variants), past: prev.past.map(fn) })), []);
  const reset = useCallback((variants) => setState({ variants, past: [] }), []);

  return { variants: state.variants, canUndo: state.past.length > 0, change, undo, patch, reset };
}
