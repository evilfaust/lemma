import { useCallback, useRef, useState } from 'react';
import { api } from '../../../shared/services/pocketbase';

/**
 * Работы для форм урока: список тяжёлый, поэтому читается при первом открытии
 * формы. `failed` — не прочитался: окно скажет об этом, а не «работ нет».
 */
export default function useLessonWorks() {
  const [works, setWorks] = useState([]);
  const [failed, setFailed] = useState(false);
  const asked = useRef(false);
  const load = useCallback(() => {
    if (asked.current) return;
    asked.current = true;
    api.getWorks({ strict: true })
      .then((list) => { setWorks(list); setFailed(false); })
      .catch(() => { asked.current = false; setFailed(true); });
  }, []);
  return { works, failed, load };
}
