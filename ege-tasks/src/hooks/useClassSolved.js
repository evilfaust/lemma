import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../services/pocketbase';
import { solvedByClass } from '../utils/workEditor';

/** Состав класса: id учеников; пусто — класса нет или состав не прочитался. */
export function useClassRoster(groupId) {
  const [loaded, setLoaded] = useState({ groupId: null, students: [] });
  useEffect(() => {
    if (!groupId) return undefined;
    let alive = true;
    api.getStudentsByGroup(groupId, { strict: true })
      .then(list => { if (alive) setLoaded({ groupId, students: list.map(s => s.id) }); })
      .catch(() => {});
    return () => { alive = false; };
  }, [groupId]);
  return useMemo(() => (loaded.groupId === groupId ? loaded.students : []), [loaded, groupId]);
}

/**
 * Какие из задач класс уже решал в других работах: Map (utils/workEditor).
 * Ответы дочитываются только по новым задачам. Не прочитались — подсказки
 * просто нет: сказать «никто не решал» она не может.
 */
export default function useClassSolved(taskIds, students, workId) {
  const known = useRef(new Map());
  const [version, setVersion] = useState(0);
  const key = [...new Set(taskIds)].sort().join(',');

  useEffect(() => {
    const missing = key ? key.split(',').filter(id => !known.current.has(id)) : [];
    if (!students.length || !missing.length) return undefined;
    let alive = true;
    const timer = setTimeout(() => {
      api.getTaskAnswerHistory(missing).then((answers) => {
        missing.forEach(id => known.current.set(id, answers.filter(a => a.task === id)));
        if (alive) setVersion(v => v + 1);
      }).catch(() => {});
    }, 300);
    return () => { alive = false; clearTimeout(timer); };
  }, [key, students]);

  return useMemo(
    () => solvedByClass([...known.current.values()].flat(), { students, workId }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [version, students, workId],
  );
}
