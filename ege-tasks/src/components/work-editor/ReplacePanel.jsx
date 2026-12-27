import { useCallback, useEffect, useMemo, useState } from 'react';
import { Button } from 'antd';
import { api } from '../../services/pocketbase';
import { postSimilar } from '../../utils/similarService';
import { classSolved, listText, withoutCopies } from '../../utils/workEditor';
import { plural } from '../../utils/todayDesk';
import useClassSolved from '../../hooks/useClassSolved';
import useStatementImages from '../../hooks/useStatementImages';
import useTaskPages from '../../hooks/useTaskPages';
import Panel, { ListState, PanelTask } from './Panel';

const LIMIT = 30;

/** Похожие на задачу, без копий её самой и друг друга: { items, copies, status }. */
function useSimilar(task) {
  const [state, setState] = useState({ items: [], copies: 0, status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const abort = new AbortController();
    setState({ items: [], copies: 0, status: 'loading' });
    (async () => {
      try {
        const found = await postSimilar('/similar', { task_id: task.id, limit: LIMIT, same_topic_only: true }, abort.signal);
        if (found.error === 'not_indexed') { if (!abort.signal.aborted) setState({ items: [], copies: 0, status: 'unknown' }); return; }
        if (found.error) throw new Error(found.error);
        const ids = (found.items || []).map(i => i.task_id);
        const full = new Map((ids.length ? await api.getTasksByIds(ids, { strict: true }) : []).map(t => [t.id, t]));
        if (abort.signal.aborted) return;
        const known = ids.map(id => full.get(id)).filter(Boolean);
        const items = withoutCopies(known, [task]);
        setState({ items, copies: known.length - items.length, status: 'ok' });
      } catch {
        if (!abort.signal.aborted) setState({ items: [], copies: 0, status: 'failed' });
      }
    })();
    return () => abort.abort();
  // Правка текста задачи список похожих не меняет.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [task.id, attempt]);
  return { ...state, retry: useCallback(() => setAttempt(n => n + 1), []) };
}

/**
 * «Заменить № N»: похожие или вся тема. `origin` — задача, с которой панель
 * открыли: список держится за неё, сколько бы раз замену ни передумали.
 */
export default function ReplacePanel({ variants, index, at, origin, subtopicById, imagesByTask, roster, workId, onPut, onClose }) {
  const [tab, setTab] = useState('similar');
  const similar = useSimilar(origin);
  const topicQuery = useMemo(() => (tab === 'topic' && origin.topic ? { topic: origin.topic } : null), [tab, origin.topic]);
  const pages = useTaskPages(topicQuery);
  const list = (tab === 'similar' ? similar.items : pages.items).filter(t => t.id !== origin.id);
  const images = useStatementImages(list);
  const solved = useClassSolved(useMemo(() => [...similar.items, ...pages.items].map(t => t.id), [similar.items, pages.items]), roster, workId);

  const current = variants[index].tasks[at];
  const here = new Map(variants[index].tasks.map((t, i) => [t.id, i + 1]));
  const elsewhere = id => variants.filter((v, i) => i !== index && v.tasks.some(t => t.id === id)).map(v => v.number);

  const row = (task) => {
    const others = elsewhere(task.id);
    const number = here.get(task.id);
    let action = <Button size="small" className="we-plus" onClick={() => onPut(task)}>Поставить</Button>;
    if (task.id === current.id) action = <span className="we-done">✓ стоит</span>;
    else if (number) action = <span className="we-done is-quiet">уже есть, № {number}</span>;
    return (
      <PanelTask key={task.id} task={task} subtopics={subtopicById} images={images.get(task.id)} faded={Boolean(number)} action={action}
        note={others.length > 0 && `Есть в ${others.length > 1 ? 'вариантах' : 'варианте'} ${listText(others)}`}
        solved={solved.get(task.id)} solvedMany={classSolved(solved.get(task.id), roster.length)} />
    );
  };

  return (
    <Panel title={`Заменить № ${at + 1}`} onClose={onClose}
      subtitle={<>вариант {variants[index].number}{current.id !== origin.id && <> · <button type="button" className="we-link" onClick={() => onPut(origin)}>вернуть прежнюю</button></>}</>}
      top={(
        <div className="we-seg is-full">
          <button type="button" aria-pressed={tab === 'similar'} onClick={() => setTab('similar')}>Похожие</button>
          <button type="button" aria-pressed={tab === 'topic'} disabled={!origin.topic} onClick={() => setTab('topic')}>Все из этой темы</button>
        </div>
      )}
    >
      <div className="we-current">
        <PanelTask task={current} subtopics={subtopicById} images={imagesByTask.get(current.id) || images.get(current.id)} action="сейчас" />
      </div>
      {list.map(row)}
      {tab === 'similar' ? (
        <>
          {similar.status === 'unknown'
            ? <div className="we-state">Эта задача новая, похожих на неё пока не подобрать. Посмотрите «Все из этой темы».</div>
            : <ListState status={similar.status} count={list.length} total={list.length} onRetry={similar.retry} empty="Похожих задач в этой теме нет." />}
          {similar.copies > 0 && <div className="we-state">Не показываю {similar.copies} {plural(similar.copies, 'копию', 'копии', 'копий')} — те же задачи другой записью.</div>}
        </>
      ) : (
        <ListState status={pages.status} count={list.length} total={pages.total} onRetry={pages.retry} onMore={pages.more} empty="Других задач в этой теме нет." />
      )}
    </Panel>
  );
}
