import { useEffect, useState } from 'react';
import { Button, Spin } from 'antd';
import { ArrowDownOutlined, ArrowUpOutlined, CloseOutlined, CopyOutlined, EditOutlined, FileAddOutlined } from '@ant-design/icons';
import MathRenderer from '../MathRenderer';
import TaskStatementRenderer from '../TaskStatementRenderer';
import SimilarTasksPanel from '../SimilarTasksPanel';
import { StatementText } from '../work-editor/Statement';
import { api } from '../../services/pocketbase';
import { DIFFICULTIES, answerText, scoreTone } from '../../utils/taskDesk';
import { solvedByClass } from '../../utils/workEditor';
import { plural } from '../../utils/plural';
import { shortDate } from './DeskTask';

const WORKS_SHOWN = 6;
const NO_IMAGES = { condition: [], solution: [], criteria: [] };
const has = (value) => Boolean(String(value ?? '').trim());

/** Прочитать про задачу: undefined — читаем, null — не прочиталось. */
function useAbout(taskId, read) {
  const [state, setState] = useState({ id: null, data: undefined });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    setState({ id: taskId, data: undefined });
    read().catch((error) => { console.error('Error loading task details:', error); return null; })
      .then((data) => { if (alive) setState({ id: taskId, data }); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [taskId, attempt]);
  return [state.id === taskId ? state.data : undefined, () => setAttempt((n) => n + 1)];
}

const Failed = ({ onRetry, children }) => <p className="td-muted">{children} <Button type="link" size="small" onClick={onRetry}>Повторить</Button></p>;
const Total = ({ title, score }) => (score.n > 0 && (
  <li><span>{title}</span><b className={`is-${scoreTone(score)}`}>верно {score.c} из {score.n}</b></li>
));

function Standing({ task, group, students }) {
  const [standing, retry] = useAbout(task.id, () => api.getTaskStanding(task));
  const [history, retryHistory] = useAbout(`${task.id}:${students ? group : ''}`, async () => (
    students ? solvedByClass(await api.getTaskAnswerHistory([task.id]), { students }).get(task.id)?.times || [] : []
  ));
  const nobody = standing && !standing.own.n && !standing.reshu.n;
  return (
    <>
      <h4>Как решали</h4>
      {group && history === null && <Failed onRetry={retryHistory}>Не узнали, как решал класс.</Failed>}
      <ul className="td-facts">
        {group && history?.map((time) => (
          <li key={time.key}>
            <span>{group}, {shortDate(time.date)}{time.title && ` · ${time.title}`}</span>
            <b className={`is-${scoreTone({ n: time.students, c: time.correct })}`}>верно {time.correct} из {time.students}</b>
          </li>
        ))}
        {standing && <><Total title="Все ученики в Lemma" score={standing.own} /><Total title="Журнал «Решу»" score={standing.reshu} /></>}
      </ul>
      {nobody && <p className="td-muted">Ученики её ещё не решали.</p>}
      <h4>Где стоит</h4>
      {standing === undefined && <Spin size="small" />}
      {standing === null && <Failed onRetry={retry}>Не узнали, где стоит задача.</Failed>}
      {standing && (
        <ul className="td-facts">
          {!standing.works.length && !standing.hidden && <li className="td-muted">Ни в одной работе</li>}
          {standing.works.slice(0, WORKS_SHOWN).map((work) => (
            <li key={work.id}>
              <a href={`/app/works/${work.id}/edit`} target="_blank" rel="noreferrer">{work.title || 'Без названия'}</a>
              <time>{shortDate(work.created)}</time>
            </li>
          ))}
          {standing.works.length > WORKS_SHOWN && <li className="td-muted">и ещё {standing.works.length - WORKS_SHOWN}</li>}
          {standing.hidden > 0 && <li className="td-muted">у других учителей: {standing.hidden} {plural(standing.hidden, 'работа', 'работы', 'работ')}</li>}
        </ul>
      )}
    </>
  );
}

/** Задача целиком: условие, ответ, решение, как решали, где стоит, похожие. */
export default function DeskPanel({
  task, failed, onRetry, subtitle, place, group, students, marked, copying, onPrev, onNext, onClose, onEdit, onMark, onAddToWork, onCopy, onOpenTask,
}) {
  const [images] = useAbout(task?.id, () => (task ? api.getTaskImages(task.id) : Promise.resolve(NO_IMAGES)));
  const pictures = images || NO_IMAGES;
  const ready = task && !task.gone;
  return (
    <aside className="td-panel" aria-label={task?.code ? `Задача ${task.code}` : 'Задача'}>
      <header>
        <div><h3>{task?.code || 'Задача'}</h3><p>{subtitle}</p></div>
        {place && <span className="td-muted">{place}</span>}
        <Button icon={<ArrowUpOutlined />} aria-label="Предыдущая задача" title="Предыдущая, клавиша ↑" disabled={!onPrev} onClick={onPrev} />
        <Button icon={<ArrowDownOutlined />} aria-label="Следующая задача" title="Следующая, клавиша ↓" disabled={!onNext} onClick={onNext} />
        <Button icon={<CloseOutlined />} aria-label="Закрыть задачу" title="Закрыть, клавиша Esc" onClick={onClose} />
      </header>
      {ready && onEdit && (
        <div className="td-panel-actions">
          <Button type="primary" icon={<EditOutlined />} onClick={onEdit}>Редактировать</Button>
          <Button aria-pressed={marked} onClick={onMark}>{marked ? 'Снять отметку' : 'Отметить'}</Button>
          <Button icon={<FileAddOutlined />} onClick={onAddToWork}>В работу…</Button>
          <Button icon={<CopyOutlined />} loading={copying} onClick={onCopy}>Копия</Button>
        </div>
      )}
      <div className="td-panel-body" key={task?.id}>
        {!task && (failed ? <Failed onRetry={onRetry}>Не удалось прочитать задачу.</Failed> : <Spin />)}
        {task?.gone && <p className="td-muted">Задачу уже удалили из банка.</p>}
        {ready && (
          <>
            <div className="td-text we-stm"><StatementText md={task.statement_md || ''} picture={api.getTaskImageUrl(task)} images={pictures.condition} /></div>
            <div className="td-panel-answer"><b>Ответ</b> {has(task.answer) ? <MathRenderer text={answerText(task.answer)} /> : <span className="is-weak">не указан</span>}</div>
            <h4>Решение</h4>
            {has(task.solution_md)
              ? <div className="td-text we-stm"><TaskStatementRenderer text={task.solution_md} images={pictures.solution} inline={false} /></div>
              : <p className="td-muted">Решения нет.</p>}
            {has(task.criteria_md) && (
              <><h4>Критерии</h4><div className="we-stm"><TaskStatementRenderer text={task.criteria_md} images={pictures.criteria} inline={false} /></div></>
            )}
            <Standing task={task} group={group} students={students} />
            <h4>Похожие</h4>
            <SimilarTasksPanel key={task.id} taskId={task.id} onOpenTask={onOpenTask} allowBasket={Boolean(onEdit)} />
            <p className="td-muted">{[
              DIFFICULTIES[task.difficulty] && `Сложность ${task.difficulty}, ${DIFFICULTIES[task.difficulty]}`, task.source, task.year || '',
            ].filter(Boolean).join(' · ')}{task.sdamgia_url && <> · <a href={task.sdamgia_url} target="_blank" rel="noreferrer">на «Решу», № {task.sdamgia_id}</a></>}</p>
          </>
        )}
      </div>
    </aside>
  );
}
