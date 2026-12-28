import { useEffect, useState } from 'react';
import { Button, Spin } from 'antd';
import TaskStatementRenderer from '../TaskStatementRenderer';
import { drillStatementMd } from '../../utils/drillTest';
import { plural } from '../../utils/todayDesk';
import { answerGroups, solvedOf, taskOf } from '../../utils/workResults';
import { AnswerEdit, AnswerText, GivenText } from './resultParts';

const acceptLabel = (n) => (n < 2 ? 'Засчитать' : n === 2 ? 'Засчитать обоим' : `Засчитать всем ${n}`);

// Пустой ответ учитель мог засчитать: ученик ответил вслух при разборе.
const blankText = (item) => (item.correct ? 'засчитано без ответа' : 'нет ответа');

function Statement({ task, conditions }) {
  const condition = conditions.tasks.get(task?.taskId);
  const text = task?.key || task?.statement ? drillStatementMd(task) : condition?.text;
  if (!text && !condition?.image) {
    if (task?.taskId && conditions.failed) {
      return <p className="wr-note">Условие не загрузилось. <Button type="link" size="small" onClick={conditions.reload}>Повторить</Button></p>;
    }
    return task?.taskId && !condition ? <Spin size="small" /> : <p className="wr-note">Условие не сохранилось.</p>;
  }
  return (
    <div className="wr-stm">
      {text && <TaskStatementRenderer text={text} images={condition?.images || []} />}
      {condition?.image && <img src={condition.image} alt="" />}
    </div>
  );
}

/** Одно задание: условие, верный ответ и кто что написал. row — ученик, с клетки которого пришли. */
export default function TaskPanel({ results, conditions, position, variant, row, canEdit, saving, fixCount, onVariant, onStudent, onAccept, onReject, onEdit, onFix }) {
  const [draft, setDraft] = useState(null);
  useEffect(() => setDraft(null), [position, variant, row?.id]);

  const variants = results.variants.filter((v) => solvedOf(results, position, v).of);
  const task = taskOf(results, position, variant);
  const groups = answerGroups(results, position, variant);
  const wide = groups.some((g) => g.item.options || g.item.full?.math);
  const item = row?.cells?.[position];

  const save = async () => { if (await onEdit(row, position, draft)) setDraft(null); };

  return (
    <>
      {variants.length > 1 && (
        <div className="wr-vt">
          {variants.map((v) => {
            const { solved, of } = solvedOf(results, position, v);
            return (
              <button key={v ?? 'none'} type="button" aria-pressed={v === variant} onClick={() => onVariant(v)}>
                Вариант {v ?? '—'}: {solved} из {of}
              </button>
            );
          })}
        </div>
      )}

      <Statement task={task} conditions={conditions} />
      <p className="wr-key">
        Верный ответ: <b>{task?.rightLetter ? `${task.rightLetter}. ` : ''}<AnswerText value={task?.right} /></b>
        {task?.code && <small>{task.code}</small>}
      </p>

      {item && canEdit && (
        <div className="wr-me">
          <span>{row.name}: {item.blank ? blankText(item) : <b><GivenText item={item} /></b>}</span>
          {draft !== null ? (
            <AnswerEdit item={item} value={draft} onChange={setDraft} onSave={save} onCancel={() => setDraft(null)} busy={saving} />
          ) : (
            <>
              {!item.correct && <Button size="small" type="primary" disabled={saving} onClick={() => onAccept([row], position)}>Засчитать</Button>}
              {item.editable && <Button size="small" disabled={saving} aria-label="Исправить ответ" onClick={() => setDraft(item.raw)}>Исправить</Button>}
              {item.correct && <Button size="small" disabled={saving} onClick={() => onReject(row, position)}>Не засчитывать</Button>}
            </>
          )}
        </div>
      )}

      {groups.map((group) => (
        <div key={group.key} className={`wr-ag ${group.correct ? 'is-right' : group.blank ? 'is-empty' : 'is-wrong'}${wide ? ' is-wide' : ''}`}>
          <span className="wr-ag-a">{group.blank ? blankText(group.item) : <GivenText item={group.item} />}</span>
          <span className="wr-ag-w">
            {group.rows.map((r, i) => (
              <span key={r.key}>
                <button type="button" className={r.id === row?.id ? 'is-me' : undefined} onClick={() => onStudent(r.attempt)}>{r.name}</button>
                {i < group.rows.length - 1 ? ', ' : ''}
              </span>
            ))}
          </span>
          {canEdit && !group.correct && !group.blank && !(item && group.rows.length === 1 && group.rows[0].id === row.id) && (
            <Button size="small" disabled={saving} onClick={() => onAccept(group.rows, position)}>{acceptLabel(group.rows.length)}</Button>
          )}
        </div>
      ))}

      {fixCount > 0 && (
        <div className="wr-fix">
          <Button onClick={onFix}>Работа над ошибками</Button>
          <span>{plural(fixCount, 'не решил', 'не решили', 'не решили')} {fixCount} {plural(fixCount, 'ученик', 'ученика', 'учеников')}</span>
        </div>
      )}
    </>
  );
}
