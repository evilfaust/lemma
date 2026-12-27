import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../services/pocketbase';

const PER_PAGE = 20;

/**
 * Задачи банка по фильтрам, страницами: { items, total, status, more, retry }.
 * status: 'loading' | 'more' | 'ok' | 'failed' — сбой связи не выглядит как
 * «ничего не нашлось». filters = null — ничего не читаем.
 */
export default function useTaskPages(filters) {
  const key = filters ? JSON.stringify(filters) : '';
  const [state, setState] = useState({ items: [], total: 0, page: 0, status: 'loading' });
  const request = useRef(0);

  const load = useCallback(async (page) => {
    const current = ++request.current;
    setState(prev => (page > 1 ? { ...prev, status: 'more' } : { items: [], total: 0, page: 0, status: 'loading' }));
    try {
      const result = await api.getTasksPage({ page, perPage: PER_PAGE, filters: JSON.parse(key), strict: true });
      if (current !== request.current) return;
      setState((prev) => {
        const items = page > 1 ? prev.items : [];
        const known = new Set(items.map(t => t.id));
        return { items: [...items, ...result.items.filter(t => !known.has(t.id))], total: result.totalItems, page, status: 'ok' };
      });
    } catch {
      if (current === request.current) setState(prev => ({ ...prev, status: 'failed' }));
    }
  }, [key]);

  useEffect(() => {
    if (!key) return undefined;
    const timer = setTimeout(() => load(1), 300);
    return () => { clearTimeout(timer); request.current += 1; };
  }, [key, load]);

  return {
    items: state.items, total: state.total, status: state.status,
    hasMore: state.items.length < state.total,
    more: () => load(state.page + 1),
    retry: () => load(state.page + 1),
  };
}
