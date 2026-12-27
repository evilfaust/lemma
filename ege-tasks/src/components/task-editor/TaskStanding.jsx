import { useCallback, useEffect, useRef, useState } from 'react';
import { Button, Popover, Spin } from 'antd';
import { BarChartOutlined } from '@ant-design/icons';
import { api } from '../../services/pocketbase';
import { plural } from '../../utils/plural';

const LISTED = 8; // столько работ называем, остальные — числом
const percent = ({ c, n }) => Math.round((c / n) * 100);

/** «В 3 работах · верно 64 % из 25». */
export function standingText({ works, hidden, own, reshu }) {
  const total = works.length + hidden;
  const all = { c: own.c + reshu.c, n: own.n + reshu.n };
  return [
    total ? `В ${total} ${plural(total, 'работе', 'работах', 'работах')}` : 'Ни в одной работе',
    all.n ? `верно ${percent(all)} % из ${all.n}` : 'ещё не решали',
  ].join(' · ');
}

const Score = ({ title, score }) => (
  <li>{title}: {score.n ? `верно ${score.c} из ${score.n}, это ${percent(score)} %` : 'ещё не решали'}</li>
);

/** Кроме работ: карточки, листки, марафоны… Читаем, только когда открыли. */
function OtherPlaces({ taskId }) {
  const [places, setPlaces] = useState(null);
  useEffect(() => {
    let alive = true;
    api.getTasksUsage([taskId])
      .then((usage) => (usage.get(taskId) || []).filter((place) => place !== 'работы' && place !== 'ответы учеников'))
      .catch(() => false)
      .then((list) => { if (alive) setPlaces(list); });
    return () => { alive = false; };
  }, [taskId]);
  if (!places) return <li className="task-editor-muted">{places === null ? 'Ищу в карточках, листках, марафонах…' : 'Карточки, листки и марафоны проверить не удалось'}</li>;
  return places.length ? <li>А ещё: {places.join(', ')}</li> : null;
}

function Details({ task, standing }) {
  const { works, hidden, own, reshu } = standing;
  const more = works.length - LISTED;
  return (
    <div className="task-standing">
      <h4>Где стоит</h4>
      <ul>
        {!works.length && !hidden && <li>Ни в одной работе</li>}
        {works.slice(0, LISTED).map((work) => (
          <li key={work.id}>
            <a href={`/app/works/${work.id}/edit`} target="_blank" rel="noreferrer">{work.title || 'Без названия'}</a>
            <span className="task-editor-muted">
              {' '}{plural(work.variants.length, 'вариант', 'варианты', 'варианты')} {work.variants.join(', ')}{work.archived ? ' · в архиве' : ''}
            </span>
          </li>
        ))}
        {more > 0 && <li className="task-editor-muted">и ещё {more}</li>}
        {hidden > 0 && <li className="task-editor-muted">{works.length ? 'и ' : ''}у других учителей: {hidden}</li>}
        <OtherPlaces taskId={task.id} />
      </ul>
      <h4>Как решают</h4>
      <ul>
        <Score title="Ученики в Lemma" score={own} />
        {task.sdamgia_id && <Score title="Журнал «Решу»" score={reshu} />}
      </ul>
    </div>
  );
}

/** Где стоит задача и как её решают: строка в шапке окна, подробности — по щелчку. */
export default function TaskStanding({ task }) {
  const [standing, setStanding] = useState(null); // null — читаем, false — не прочитали
  const request = useRef(0);
  const load = useCallback(() => {
    const current = ++request.current;
    setStanding(null);
    api.getTaskStanding(task).catch((error) => {
      console.error('Error loading task standing:', error);
      return false;
    }).then((data) => { if (current === request.current) setStanding(data); });
  }, [task.id]);
  useEffect(() => { load(); return () => { request.current += 1; }; }, [load]);

  if (standing === null) return <Spin size="small" aria-label="Узнаю, где стоит задача" />;
  if (!standing) {
    return <Button type="link" size="small" onClick={load} title="Прочитать ещё раз">Не узнали, где стоит задача. Повторить</Button>;
  }
  return (
    <Popover trigger="click" placement="bottomLeft" destroyOnHidden content={<Details task={task} standing={standing} />}>
      <Button type="text" size="small" className="task-editor-standing" icon={<BarChartOutlined />}>{standingText(standing)}</Button>
    </Popover>
  );
}
