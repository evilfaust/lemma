import { useCallback, useEffect, useState } from 'react';
import { api } from '../shared/services/pocketbase';
import { canRemediateAttempt } from '../utils/remediationAvailability';

// Обновляем и после позднего включения учителем, и при возвращении в приложение.
export function useRemediationOffers(identity) {
  const [state, setState] = useState({ identity, attempts: [], error: false, loading: true });
  const [revision, setRevision] = useState(0);
  const retry = useCallback(() => setRevision(n => n + 1), []);
  useEffect(() => {
    let cancelled = false, busy = false;
    setState({ identity, attempts: [], error: false, loading: true });
    const refresh = async () => {
      if (busy || document.visibilityState === 'hidden') return;
      busy = true;
      try {
        const attempts = await api.getMyRemediationAttempts();
        if (!Array.isArray(attempts)) throw new Error('Некорректный список РНО');
        if (!cancelled) setState({ identity, attempts, error: false, loading: false });
      } catch {
        if (!cancelled) setState({ identity, attempts: [], error: true, loading: false });
      } finally { busy = false; }
    };
    refresh();
    const timer = setInterval(refresh, 30000);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      cancelled = true; clearInterval(timer);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [identity, revision]);
  const current = state.identity === identity ? state : { attempts: [], error: false, loading: true };
  return { ...current, attempts: current.attempts.filter(a => canRemediateAttempt(a)), retry };
}
