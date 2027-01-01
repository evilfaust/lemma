import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../services/pocketbase';
import { waitingReply } from '../utils/hermesChat';

const REPLY_MS = 2500;
const LIST_MS = 15000;

/** Список раздела: { data, failed, reload }. Пока где-то ждём ответ — обновляется сам. */
export function useHermesOverview() {
  const [state, setState] = useState({ data: null, failed: false });
  const turn = useRef(0);
  const reload = useCallback(async () => {
    const mine = ++turn.current;
    try {
      const data = await api.getHermesOverview();
      if (mine === turn.current) setState({ data, failed: false });
    } catch {
      if (mine === turn.current) setState((prev) => ({ ...prev, failed: true }));
    }
  }, []);
  useEffect(() => { reload(); return () => { turn.current += 1; }; }, [reload]);

  const busy = !!state.data?.available
    && (state.data.chats.some((chat) => chat.busy) || state.data.jobs.some((job) => ['queued', 'running'].includes(job.status)));
  usePoll(busy, reload, LIST_MS);
  return { ...state, reload };
}

/** Открытая переписка: { chat, messages, seen } | null, failed; put — ответ действия. */
export function useHermesChat(id) {
  const [state, setState] = useState({ id: '', data: null, failed: '' });
  const turn = useRef(0);

  const put = useCallback((data) => {
    turn.current += 1; // ответ на действие новее любого опроса, который ещё в пути
    setState({ id: data.chat.id, data, failed: '' });
  }, []);
  const reload = useCallback(async () => {
    if (!id) return;
    const mine = ++turn.current;
    try {
      const data = await api.getHermesChat(id);
      if (mine === turn.current) setState({ id, data, failed: '' });
    } catch (error) {
      if (mine === turn.current) {
        setState((prev) => ({ id, data: prev.id === id ? prev.data : null, failed: error?.status === 404 ? 'missing' : 'network' }));
      }
    }
  }, [id]);

  const known = state.id === id;
  useEffect(() => {
    if (id && !known) reload();
  }, [id, known, reload]);
  useEffect(() => () => { turn.current += 1; }, [id]);

  const data = known ? state.data : null;
  usePoll(!!waitingReply(data?.messages), reload, REPLY_MS);
  return { data, failed: known ? state.failed : '', put, reload };
}

function usePoll(active, ask, every) {
  useEffect(() => {
    if (!active) return undefined;
    const run = () => { if (!document.hidden) ask(); };
    const timer = setInterval(run, every);
    document.addEventListener('visibilitychange', run);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', run); };
  }, [active, ask, every]);
}

/** Показывать ли пункт меню. Спрашиваем только у суперадмина и один раз за вход. */
export function useHermesAccess(ask) {
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    if (!ask) { setAvailable(false); return undefined; }
    let on = true;
    Promise.resolve(api.isHermesAvailable?.()).then((value) => { if (on) setAvailable(value === true); }).catch(() => {});
    return () => { on = false; };
  }, [ask]);
  return available;
}
