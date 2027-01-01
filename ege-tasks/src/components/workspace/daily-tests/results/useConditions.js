import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../../../shared/services/pocketbase';
import { dailyError } from '../../../../utils/dailyTests';

// Ссылки на рисунки живут пару минут: старый ответ перечитываем.
const FRESH = 90000;

/** Условия одного номера во всех тестах класса: { items, token, error, reload }; items === null — грузятся. */
export default function useConditions(seriesId, number) {
  const cache = useRef(new Map()), [state, setState] = useState({ key: '' }), [again, setAgain] = useState(0);
  const key = `${seriesId}|${number}`;
  useEffect(() => {
    if (!number) return undefined;
    const known = cache.current.get(key);
    if (known && Date.now() - known.at < FRESH) { setState({ key, ...known }); return undefined; }
    let alive = true;
    api.getDailyTestConditions(seriesId, number).then(result => {
      const value = { items: result.items, token: result.file_token, at: Date.now() };
      cache.current.set(key, value);
      if (alive) setState({ key, ...value });
    }).catch(err => { if (alive) setState({ key, error: dailyError(err) }); });
    return () => { alive = false; };
  }, [seriesId, number, key, again]);
  const reload = useCallback(() => { setState({ key: '' }); setAgain(value => value + 1); }, []);
  const mine = state.key === key ? state : {};
  return { items: mine.items || null, token: mine.token || '', error: mine.error || '', reload };
}
