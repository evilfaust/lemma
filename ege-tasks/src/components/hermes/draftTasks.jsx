import { useEffect, useState } from 'react';
import { api } from '../../services/pocketbase';
import TaskStatementRenderer from '../TaskStatementRenderer';

/** Условия задач черновика: { tasks: Map | null, failed, reload }. */
export function useDraftTasks(ids) {
  const key = ids.join(',');
  const [state, setState] = useState({ tasks: null, failed: false });
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    if (!key) return undefined;
    let on = true;
    setState({ tasks: null, failed: false });
    (async () => {
      try {
        const list = key.split(',');
        const [records, images] = await Promise.all([api.getTasksByIds(list, { strict: true }), api.getShownTaskImages(list)]);
        if (on) {
          setState({ failed: false, tasks: new Map(records.map((task) => [task.id, {
            ...task, images: images.filter((image) => image.task === task.id),
          }])) });
        }
      } catch {
        if (on) setState({ tasks: null, failed: true });
      }
    })();
    return () => { on = false; };
  }, [key, turn]);
  return { ...state, reload: () => setTurn((n) => n + 1) };
}

export function TaskStatement({ task }) {
  const picture = api.getTaskImageUrl(task);
  return (
    <>
      <TaskStatementRenderer text={task.statement_md || ''} images={task.images} />
      {picture && <img src={picture} alt="Рисунок к задаче" />}
    </>
  );
}
