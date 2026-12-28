import { useMemo, useState } from 'react';
import { Button } from 'antd';
import dayjs from 'dayjs';
import 'dayjs/locale/ru';
import useDraftContent from '../../hooks/useDraftContent';
import { draftProgress } from '../../utils/attemptDraft';
import { draftResults, stillSolving } from '../../utils/draftResults';
import { taskOf } from '../../utils/workResults';
import { AnswerText, GivenText, TaskLead } from './resultParts';

function Answer({ item, right }) {
  if (item.blank) return <u>не заполнено</u>;
  if (item.correct) return <i><GivenText item={item} /> <span role="img" aria-label="верно">✓</span></i>;
  return <><b><GivenText item={item} /></b>{right && <><u>, верный </u><i><AnswerText value={right} /></i></>}</>;
}

/**
 * Введено, но не отправлено: ответы начатой попытки и «Принять как сданную».
 * onSubmit(attempt, content) — принять; только у того, кто правит результаты.
 */
export default function DraftAnswers({ attempt, canEdit, saving, onSubmit }) {
  const { state, content, reload } = useDraftContent(attempt);
  const [asking, setAsking] = useState(false);
  const draft = useMemo(() => (content ? draftResults(attempt, content) : null), [attempt, content]);

  const progress = draftProgress(attempt);
  const filled = draft?.filled ?? progress.filled;
  const total = draft?.total ?? progress.total;
  const live = stillSolving(attempt);
  const savedAt = dayjs(attempt.updated).locale('ru').format('D MMMM, HH:mm');

  return (
    <>
      <div className="wr-dr-box" aria-live="polite">
        {asking && draft ? (
          <>
            <b>Принять работу с результатом {draft.score} из {draft.total}?</b>
            <p>
              {live && 'Ученик, похоже, ещё решает: дописать ответы он уже не сможет. '}
              {filled < total && 'Незаполненные задания засчитаются как «нет ответа». '}
              Время сдачи — последнее сохранение, {savedAt}.
            </p>
            <div className="wr-dr-acts">
              <Button type="primary" size="small" autoFocus loading={saving} onClick={() => onSubmit(attempt, content)}>Принять</Button>
              <Button size="small" disabled={saving} onClick={() => setAsking(false)}>Отмена</Button>
            </div>
          </>
        ) : (
          <>
            <b>Введено, но не отправлено: {filled}{total ? ` из ${total}` : ''}</b>
            <p>Последнее сохранение {savedAt}{live ? ' — похоже, ученик ещё решает' : ''}.</p>
            {canEdit && draft && filled > 0 && (
              <div className="wr-dr-acts"><Button size="small" onClick={() => setAsking(true)}>Принять как сданную</Button></div>
            )}
          </>
        )}
      </div>

      {state === 'loading' && <p className="wr-note">Загружаем ответы…</p>}
      {state === 'missing' && <p className="wr-note">Вариант этой работы удалён: показать и проверить ответы не по чему.</p>}
      {state === 'failed' && (
        <p className="wr-note">Не удалось загрузить задания. <Button size="small" onClick={reload}>Повторить</Button></p>
      )}
      {draft && (
        <>
          <h3>Ответы: сейчас верно {draft.score}</h3>
          {draft.items.map((item) => (
            <div className="wr-dr" key={item.position}>
              <span className="wr-dr-n">{item.position}</span>
              <span className="wr-er-a"><Answer item={item} right={taskOf(draft.results, item.position, draft.row.variant)?.right} /></span>
              <span className="wr-er-t"><TaskLead results={draft.results} conditions={draft.conditions} position={item.position} variant={draft.row.variant} /></span>
            </div>
          ))}
        </>
      )}
    </>
  );
}
