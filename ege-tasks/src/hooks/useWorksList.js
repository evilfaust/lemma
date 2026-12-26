import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../services/pocketbase';

// Последний прочитанный список — на время жизни вкладки браузера. Возврат из
// редактора показывает его сразу, свежий догружается следом. Чужой список не
// покажется: ключ — учитель.
let remembered = null; // { teacherId, works, stats, returnTo: { workId, cardLimit, openGroups } }

/**
 * Работы «Моих работ» и их сводка (v3.9.620). Читаем все сразу, вместе с
 * архивом: отбор по статусу и теме — на месте, без запросов. Сводка попыток
 * список не задерживает.
 *
 * error — список не прочитался. Прежний при этом остаётся на экране, а «Нет
 * работ» показывать нельзя.
 */
export default function useWorksList(teacherId) {
  const [kept] = useState(() => (teacherId && remembered?.teacherId === teacherId ? remembered : null));
  const [works, setWorksState] = useState(kept?.works || []);
  const [stats, setStats] = useState(kept?.stats || {});
  const [statsState, setStatsState] = useState(kept?.stats ? 'ready' : 'loading'); // loading | ready | failed
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(Boolean(kept));
  const [error, setError] = useState(false);
  const request = useRef(0);
  const edited = useRef(false);

  // Правка на месте (закрепили, папка, архив). Ответ, который запросили до неё,
  // устарел — reload спросит ещё раз.
  const setWorks = useCallback((update) => {
    edited.current = true;
    setWorksState(update);
  }, []);

  const reload = useCallback(async () => {
    const current = ++request.current;
    setLoading(true);
    setError(false);
    let list;
    try {
      do {
        edited.current = false;
        list = await api.getWorks({ includeArchived: true, strict: true });
      } while (edited.current && current === request.current);
    } catch (err) {
      console.error('Error loading works:', err);
      if (current === request.current) { setError(true); setLoading(false); }
      return;
    }
    if (current !== request.current) return;
    setWorksState(list);
    setLoaded(true);
    setLoading(false);
    try {
      const fresh = list.length ? await api.getWorkStats(list.map(work => work.id)) : {};
      if (current === request.current) { setStats(fresh); setStatsState('ready'); }
    } catch (err) {
      console.error('Error loading work stats:', err);
      if (current === request.current) setStatsState(prev => (prev === 'ready' ? prev : 'failed'));
    }
  }, []);

  useEffect(() => {
    reload();
    return () => { request.current += 1; };
  }, [reload]);

  // Выдачу работы открыли или закрыли — пересчитать только её.
  const refreshStats = useCallback(async (workId) => {
    try {
      const fresh = await api.getWorkStats([workId]);
      setStats(prev => ({ ...prev, [workId]: fresh[workId] }));
    } catch (err) {
      console.error('Error refreshing work stats:', err);
    }
  }, []);

  useEffect(() => {
    if (teacherId && loaded) remembered = {
      ...(remembered?.teacherId === teacherId ? remembered : {}),
      teacherId, works, stats: statsState === 'ready' ? stats : null,
    };
  }, [teacherId, loaded, works, stats, statsState]);

  // Куда вернуться из редактора: к той же работе в том же месте списка.
  const rememberReturn = useCallback((returnTo) => {
    if (remembered) remembered = { ...remembered, returnTo };
  }, []);

  return {
    works, setWorks, stats, statsState, loading, error, reload, refreshStats,
    returnTo: kept?.returnTo || null, rememberReturn,
  };
}
