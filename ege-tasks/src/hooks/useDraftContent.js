import { useCallback, useEffect, useState } from 'react';
import { api } from '../services/pocketbase';
import { loadAttemptContent } from '../utils/attemptSubmission';

const LOADING = { state: 'loading', content: null };

/**
 * Задания несданной попытки — читаются один раз, ответы приходят с самой попыткой.
 * state: loading | ready | failed — нет связи | missing — вариант удалён.
 */
export default function useDraftContent(attempt) {
  const { id } = attempt;
  const [value, setValue] = useState(LOADING);
  const [turn, setTurn] = useState(0);

  useEffect(() => {
    let on = true;
    setValue(LOADING);
    (async () => {
      try {
        const session = await api.getSession(attempt.session, { strict: true });
        // Вариант удалён — у попытки нет и expand: это не сбой связи.
        if (!session.mc_test && !attempt.expand?.variant) { if (on) setValue({ state: 'missing', content: null }); return; }
        const content = await loadAttemptContent(session, attempt);
        if (on) setValue(content.variant && content.tasks.length ? { state: 'ready', content } : { state: 'missing', content: null });
      } catch (err) {
        console.error('Error loading draft content:', err);
        if (on) setValue({ state: 'failed', content: null });
      }
    })();
    return () => { on = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, turn]);

  return { ...value, reload: useCallback(() => setTurn((n) => n + 1), []) };
}
