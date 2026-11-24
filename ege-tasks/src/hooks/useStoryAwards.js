import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../shared/services/pocketbase';

export default function useStoryAwards(studentId) {
  const [state, setState] = useState({ studentId, collections: [], offset: 0, error: null });
  const generation = useRef(0), currentStudent = useRef(studentId);
  currentStudent.current = studentId;
  const apply = useCallback(value => {
    setState({ studentId, collections: value.collections || [], offset: Date.parse(value.server_time) - Date.now() || 0, error: null });
  }, [studentId]);
  const refresh = useCallback(async () => {
    const sequence = ++generation.current;
    if (!studentId || typeof api.getMyStoryAwards !== 'function') return;
    try {
      const value = await api.getMyStoryAwards();
      if (sequence === generation.current && currentStudent.current === studentId) apply(value);
    } catch (error) {
      if (sequence === generation.current && currentStudent.current === studentId) setState(previous => ({
        ...previous, error, ...([401, 403, 404].includes(error?.status) ? { collections: [] } : {}),
      }));
    }
  }, [studentId, apply]);
  useEffect(() => {
    setState({ studentId, collections: [], offset: 0, error: null });
    const load = () => { if (!document.hidden) refresh(); };
    load(); const timer = setInterval(load, 60000);
    window.addEventListener('focus', load); window.addEventListener('story-awards-changed', load);
    document.addEventListener('visibilitychange', load);
    return () => {
      generation.current++; clearInterval(timer);
      window.removeEventListener('focus', load); window.removeEventListener('story-awards-changed', load);
      document.removeEventListener('visibilitychange', load);
    };
  }, [studentId, refresh]);
  const markSeen = useCallback(async (unlockIds, noticeIds = []) => {
    try {
      const value = await api.seeStoryAwards(unlockIds, noticeIds);
      if (currentStudent.current !== studentId) return;
      generation.current++; apply(value);
      window.dispatchEvent(new Event('story-awards-changed'));
    } catch (error) {
      if (currentStudent.current === studentId && [401, 403, 404].includes(error?.status)) {
        generation.current++; setState({ studentId, collections: [], offset: 0, error });
      }
      throw error;
    }
  }, [studentId, apply]);
  return { ...(state.studentId === studentId ? state : { collections: [], offset: 0, error: null }), refresh, markSeen };
}
