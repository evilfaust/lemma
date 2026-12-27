import { useEffect, useRef, useState } from 'react';
import { postSimilar } from '../utils/similarService';
import { NEAR_COS } from '../utils/workEditor';

/**
 * Похожие друг на друга задачи варианта: { pairs, status }.
 * status: 'loading' | 'ok' | 'failed' — при сбое сервиса экран обязан сказать,
 * что проверил не всё, а не «повторов нет». Уже найденные пары остаются на
 * экране, пока перепроверяется изменённый состав.
 */
export default function useTaskPairs(tasks) {
  const ids = tasks.map(t => t.id).sort();
  const key = ids.join(',');
  const known = useRef(new Map());
  const [done, setDone] = useState({ key: '', status: 'loading' });

  useEffect(() => {
    if (ids.length < 2) return undefined;
    const abort = new AbortController();
    const timer = setTimeout(() => {
      postSimilar('/pairs', { task_ids: ids, min_cos: NEAR_COS }, abort.signal).then(({ pairs = [] }) => {
        pairs.forEach(p => known.current.set(`${p.a}|${p.b}`, p));
        setDone({ key, status: 'ok' });
      }).catch(() => { if (!abort.signal.aborted) setDone({ key, status: 'failed' }); });
    }, 300);
    return () => { clearTimeout(timer); abort.abort(); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const status = ids.length < 2 ? 'ok' : done.key === key ? done.status : 'loading';
  return { pairs: [...known.current.values()], status };
}
