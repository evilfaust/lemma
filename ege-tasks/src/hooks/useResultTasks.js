import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../services/pocketbase';

const NONE = new Map();

/** Условия задач всех вариантов — одним запросом. → { tasks: Map(id → {text, images, image}), failed, reload } */
export default function useResultTasks(results) {
  const key = useMemo(() => [...new Set(
    [...results.tasks.values()].flatMap(list => [...list.values()].map(t => t.taskId)).filter(Boolean),
  )].sort().join(','), [results]);
  const [state, setState] = useState({ key: null, tasks: NONE, failed: false });
  const [turn, setTurn] = useState(0);

  useEffect(() => {
    if (!key) return undefined;
    let on = true;
    (async () => {
      try {
        const ids = key.split(',');
        const [records, images] = await Promise.all([api.getResultTasks(ids), api.getShownTaskImages(ids)]);
        const byTask = new Map();
        for (const image of images) byTask.set(image.task, [...(byTask.get(image.task) || []), image]);
        if (on) setState({
          key, failed: false,
          tasks: new Map(records.map(t => [t.id, {
            text: t.statement_md || '', images: byTask.get(t.id) || [], image: api.getTaskImageUrl(t),
          }])),
        });
      } catch (err) {
        console.error('Error loading task statements:', err);
        if (on) setState(prev => ({ ...prev, failed: true }));
      }
    })();
    return () => { on = false; };
  }, [key, turn]);

  return { tasks: state.tasks, failed: state.failed, reload: useCallback(() => setTurn(n => n + 1), []) };
}
