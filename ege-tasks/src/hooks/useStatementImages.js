import { useEffect, useMemo, useState } from 'react';
import { api } from '../services/pocketbase';

// Картинка «Решу» вшита в условие внешней ссылкой, а sdamgia за DDoS-guard
// браузеру её не отдаёт — подменяем на свои файлы task_images. Запрашиваем
// одной пачкой и только для задач, где такая ссылка есть.
const EXTERNAL_IMAGE = /!\[[^\]]*\]\(\s*https?:/i;

/** Map: id задачи → записи task_images условия (для rewriteImageUrls). */
export default function useStatementImages(tasks, enabled = true) {
  const ids = useMemo(() => (enabled ? [...new Set(
    (tasks || []).filter(t => t?.id && EXTERNAL_IMAGE.test(t.statement_md || '')).map(t => t.id),
  )].sort() : []), [tasks, enabled]);
  const key = ids.join(',');
  const [byTask, setByTask] = useState(() => new Map());

  useEffect(() => {
    if (!ids.length) return undefined;
    let alive = true;
    api.getShownTaskImages(ids).then((list) => {
      if (!alive) return;
      const map = new Map();
      list.forEach(r => map.set(r.task, [...(map.get(r.task) || []), r]));
      setByTask(map);
    }).catch(() => {});
    return () => { alive = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return byTask;
}
