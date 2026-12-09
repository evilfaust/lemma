import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../shared/services/pocketbase';

// Мои ответы на сторис: опрос раз в минуту, при возвращении в приложение и
// после отметки просмотра на другом экране (событие story-replies-changed).
export default function useStoryReplies(studentId) {
  const [state, setState] = useState({ studentId, items: [], offset: 0, loaded: false, error: null });
  const generation = useRef(0), currentStudent = useRef(studentId);
  currentStudent.current = studentId;
  const apply = useCallback(value => {
    setState({ studentId, items: value.items || [], offset: Date.parse(value.server_time) - Date.now() || 0, loaded: true, error: null });
  }, [studentId]);
  const refresh = useCallback(async () => {
    const sequence = ++generation.current;
    if (!studentId || typeof api.getMyStoryReplies !== 'function') return;
    try {
      const value = await api.getMyStoryReplies();
      if (sequence === generation.current && currentStudent.current === studentId) apply(value);
    } catch (error) {
      if (sequence === generation.current && currentStudent.current === studentId) setState(previous => ({
        ...previous, loaded: true, error, ...([401, 403, 404].includes(error?.status) ? { items: [] } : {}),
      }));
    }
  }, [studentId, apply]);
  useEffect(() => {
    setState({ studentId, items: [], offset: 0, loaded: false, error: null });
    const load = () => { if (!document.hidden) refresh(); };
    load(); const timer = setInterval(load, 60000);
    window.addEventListener('focus', load); window.addEventListener('story-replies-changed', load);
    document.addEventListener('visibilitychange', load);
    return () => {
      generation.current++; clearInterval(timer);
      window.removeEventListener('focus', load); window.removeEventListener('story-replies-changed', load);
      document.removeEventListener('visibilitychange', load);
    };
  }, [studentId, refresh]);
  const markSeen = useCallback(async ids => {
    if (!ids.length) return;
    const value = await api.seeStoryReplies(ids);
    if (currentStudent.current !== studentId) return;
    generation.current++; apply(value);
    window.dispatchEvent(new Event('story-replies-changed'));
  }, [studentId, apply]);
  return { ...(state.studentId === studentId ? state : { items: [], offset: 0, loaded: false, error: null }), refresh, markSeen };
}
