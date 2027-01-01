import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../services/pocketbase';
import { isWaiting } from '../utils/hermesJob';

const POLL_MS = 10000;

/**
 * Поручение Гермесу по работе. Пока оно выполняется — переспрашиваем, пока вкладка
 * видна. Хука на сервере нет или это не владелец Гермеса — `available: false`, кнопки нет.
 */
export default function useHermesJob(work) {
  const [state, setState] = useState({ available: false, seen: null, job: null });
  const turn = useRef(0);

  const reload = useCallback(async () => {
    const mine = ++turn.current;
    try {
      const next = await api.getHermesJob(work);
      if (mine === turn.current) setState(next);
    } catch {
      // Кнопка вспомогательная: нет ответа — остаётся то, что было.
    }
  }, [work]);

  useEffect(() => {
    reload();
    return () => { turn.current += 1; };
  }, [reload]);

  const waiting = isWaiting(state.job);
  useEffect(() => {
    if (!waiting) return undefined;
    const ask = () => { if (!document.hidden) reload(); };
    const timer = setInterval(ask, POLL_MS);
    document.addEventListener('visibilitychange', ask);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', ask); };
  }, [waiting, reload]);

  /** Ответ на действие новее любого опроса, который ещё в пути. */
  const setJob = useCallback((job) => {
    turn.current += 1;
    setState((prev) => ({ ...prev, job }));
  }, []);

  return { ...state, setJob };
}
