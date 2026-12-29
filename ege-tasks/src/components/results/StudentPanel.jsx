import { useEffect, useState } from 'react';
import { Link, useInRouterContext } from 'react-router-dom';
import { Button, Dropdown, Tooltip } from 'antd';
import { CheckOutlined, EditOutlined } from '@ant-design/icons';
import { draftProgress } from '../../utils/attemptDraft';
import { taskOf } from '../../utils/workResults';
import DraftAnswers from './DraftAnswers';
import { AnswerEdit, AnswerText, GivenText, TaskLead } from './resultParts';

function CardLink({ id }) {
  const inRouter = useInRouterContext();
  const to = `/app/students/${id}`;
  return inRouter ? <Link to={to}>Карточка ученика</Link> : <a href={to}>Карточка ученика</a>;
}

const Before = ({ before }) => <>{before.text || '(пусто)'} / </>;

/** Одна попытка ученика: ошибки с правкой, верные — плитками. row === null — попытка ещё не сдана. */
export default function StudentPanel({
  results, conditions, attempt, row, siblings, answersState, canEdit, saving, photo,
  onAttempt, onTask, onAccept, onEdit, onPhoto, onRetake, onAwards, onDelete, onSubmitDraft,
}) {
  const [draft, setDraft] = useState(null); // { position, value }
  useEffect(() => setDraft(null), [attempt.id]);

  const items = row?.cells ? Object.values(row.cells).sort((a, b) => a.position - b.position) : [];
  const wrong = items.filter((i) => !i.correct);
  const fixed = items.filter((i) => i.correct && i.before && !i.before.correct);
  const right = items.filter((i) => i.correct);

  const save = async () => { if (await onEdit(row, draft.position, draft.value)) setDraft(null); };
  const answer = (item) => {
    const correct = taskOf(results, item.position, row.variant)?.right;
    const given = item.before
      ? <b><Before before={item.before} />{item.blank ? '(пусто)' : <GivenText item={item} />}</b>
      : item.blank ? <u>нет ответа</u> : <b><GivenText item={item} /></b>;
    return <>{given}{correct && !item.correct && <><u>, верный </u><i><AnswerText value={correct} /></i></>}</>;
  };
  const line = (item, actions) => (
    <div className="wr-er" key={item.position}>
      <button type="button" className="wr-er-n" aria-label={`Открыть задание ${item.position}`} onClick={() => onTask(row, item.position)}>{item.position}</button>
      <span className="wr-er-a">
        {draft?.position === item.position
          ? <AnswerEdit item={item} value={draft.value} onChange={(value) => setDraft({ position: item.position, value })} onSave={save} onCancel={() => setDraft(null)} busy={saving} />
          : answer(item)}
      </span>
      {actions && draft?.position !== item.position && (
        <span className="wr-er-b">
          {item.editable && (
            <Tooltip title="Исправить ответ">
              <Button size="small" icon={<EditOutlined />} disabled={saving} aria-label="Исправить ответ" onClick={() => setDraft({ position: item.position, value: item.raw })} />
            </Tooltip>
          )}
          <Tooltip title="Засчитать">
            <Button size="small" className="wr-er-ok" icon={<CheckOutlined />} disabled={saving} aria-label="Засчитать" onClick={() => onAccept([row], item.position)} />
          </Tooltip>
        </span>
      )}
      <span className="wr-er-t">
        <TaskLead results={results} conditions={conditions.tasks} position={item.position} variant={row.variant} />
        {item.before && <em>· после работы над ошибками</em>}
      </span>
    </div>
  );

  return (
    <>
      {siblings.length > 1 && (
        <div className="wr-vt" role="group" aria-label="Попытки">
          {siblings.map(({ attempt: a, label }) => (
            <button key={a.id} type="button" aria-pressed={a.id === attempt.id} onClick={() => onAttempt(a)}>{label}</button>
          ))}
        </div>
      )}
      <div className="wr-acts">
        {photo && <Button size="small" onClick={onPhoto}>Фото бланка</Button>}
        {canEdit && row && <Button size="small" onClick={onRetake}>Ещё попытка</Button>}
        {canEdit && (
          <Dropdown
            trigger={['click']}
            menu={{ items: [
              { key: 'awards', label: 'Награды…', onClick: onAwards },
              { key: 'delete', label: 'Удалить попытку', danger: true, onClick: onDelete },
            ] }}
          >
            <Button size="small" aria-label="Другие действия">⋯</Button>
          </Dropdown>
        )}
        {attempt.student && <CardLink id={attempt.student} />}
      </div>

      {draftProgress(attempt) && <DraftAnswers attempt={attempt} canEdit={canEdit} saving={saving} onSubmit={onSubmitDraft} />}
      {row && !items.length && <p className="wr-note">{answersState}</p>}
      {items.length > 0 && (
        <>
          <h3>{wrong.length ? `Ошибки: ${wrong.length}` : 'Ошибок нет'}</h3>
          {wrong.map((item) => line(item, canEdit))}
          {fixed.length > 0 && <><h3>Исправлено в работе над ошибками: {fixed.length}</h3>{fixed.map((item) => line(item, false))}</>}
          {right.length > 0 && (
            <>
              <h3>Верно: {right.length}</h3>
              <div className="wr-oks">
                {right.map((item) => (
                  <button key={item.position} type="button" aria-label={`Задание ${item.position}, верно`} onClick={() => onTask(row, item.position)}>{item.position}</button>
                ))}
              </div>
            </>
          )}
        </>
      )}
    </>
  );
}
