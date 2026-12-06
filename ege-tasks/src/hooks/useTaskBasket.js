import { useSyncExternalStore } from 'react';
import { useAuth } from '../contexts/AuthContext';

const stores = new Map();
const EMPTY = [];

function createBasket(teacherId) {
  const key = `tasks.basket.v1.${teacherId}`;
  const listeners = new Set();
  let items = EMPTY;
  try {
    const saved = JSON.parse(localStorage.getItem(key) || '[]');
    if (Array.isArray(saved)) items = saved.filter(item => typeof item?.id === 'string');
  } catch { /* Хранилище может быть недоступно. */ }

  function commit(next) {
    items = next;
    try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* Черновик остаётся в памяти. */ }
    listeners.forEach(listener => listener());
  }

  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getSnapshot: () => items,
    add(tasks, similarTo) {
      const byId = new Map(items.map(item => [item.id, item]));
      const source = byId.get(similarTo);
      const sourceId = source?.sourceId || source?.id;
      for (const { id, code } of tasks) {
        if (id && !byId.has(id)) byId.set(id, { id, code, ...(sourceId && { sourceId }) });
      }
      if (byId.size !== items.length) commit([...byId.values()]);
    },
    remove(ids) {
      const removed = new Set(ids);
      commit(items.filter(item => !removed.has(item.id)).map(item => (
        removed.has(item.sourceId) ? { id: item.id, code: item.code } : item
      )));
    },
    clear() { commit(EMPTY); },
  };
}

const emptyBasket = {
  subscribe: () => () => {},
  getSnapshot: () => EMPTY,
};

export default function useTaskBasket() {
  const { teacher } = useAuth();
  const id = teacher?.id;
  if (id && !stores.has(id)) stores.set(id, createBasket(id));
  const store = stores.get(id) || emptyBasket;
  const items = useSyncExternalStore(store.subscribe, store.getSnapshot);
  return { items, ...store };
}
