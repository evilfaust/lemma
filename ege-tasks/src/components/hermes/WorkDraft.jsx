import { useState } from 'react';
import { Alert, Button, Checkbox, Input, Spin } from 'antd';
import { draftIds } from '../../utils/hermesChat';
import MathRenderer from '../MathRenderer';
import { TaskStatement, useDraftTasks } from './draftTasks';

function Tasks({ draft, off, busy, onToggle }) {
  const { tasks, failed, reload } = useDraftTasks(draftIds(draft));
  if (failed) return <Alert type="warning" showIcon message="Условия задач не загрузились." action={<Button size="small" onClick={reload}>Повторить</Button>} />;
  if (!tasks) return <div className="hm-center"><Spin /></div>;
  return draft.variants.map((variant, index) => (
    // eslint-disable-next-line react/no-array-index-key
    <section key={index}>
      {draft.variants.length > 1 && <h4>Вариант {index + 1}</h4>}
      {variant.map(({ id, code }) => {
        const task = tasks.get(id);
        return (
          <div key={id} className={`hm-task${off.has(id) ? ' is-off' : ''}`}>
            <Checkbox checked={!off.has(id)} disabled={busy} onChange={() => onToggle(id)} aria-label={`Взять задачу ${code}`} />
            <div>
              <b>{code}</b>
              {task ? <><TaskStatement task={task} /><MathRenderer text={`Ответ: ${task.answer || 'нет'}`} /></> : <p>Задачу уже удалили из банка.</p>}
            </div>
          </div>
        );
      })}
    </section>
  ));
}

/** Черновик работы из ответа: снять лишние задачи и создать работу (без выдачи). */
export default function WorkDraft({ draft, busy, onAccept }) {
  const [title, setTitle] = useState(draft.title);
  const [off, setOff] = useState(() => new Set());
  const [shown, setShown] = useState(false);
  const ids = draftIds(draft);
  const chosen = ids.filter((id) => !off.has(id));
  const toggle = (id) => setOff((prev) => {
    const next = new Set(prev);
    if (!next.delete(id)) next.add(id);
    return next;
  });

  return (
    <div className="hm-draft">
      <div className="hm-draft-head">
        <b>Черновик работы</b>
        <span className="hm-dim">вариантов: {draft.variants.length}, задач: {ids.length}</span>
      </div>
      {draft.missing.length > 0 && <p className="hm-dim">Нет в банке: {draft.missing.join(', ')}.</p>}
      {draft.created_work ? (
        <Alert
          type="success" showIcon message="Работа создана"
          action={<Button size="small" href={`/app/works/${draft.created_work}/edit`} target="_blank">Открыть работу</Button>}
        />
      ) : ids.length > 0 && (
        <>
          <Input value={title} maxLength={250} disabled={busy} aria-label="Название работы" onChange={(e) => setTitle(e.target.value)} />
          {shown && <Tasks draft={draft} off={off} busy={busy} onToggle={toggle} />}
          <div className="hm-acts">
            <Button onClick={() => setShown((value) => !value)}>{shown ? 'Свернуть задачи' : 'Посмотреть задачи'}</Button>
            <Button type="primary" loading={busy} disabled={!title.trim() || !chosen.length} onClick={() => onAccept({ title: title.trim(), tasks: chosen })}>
              Создать работу ({chosen.length})
            </Button>
          </div>
          <p className="hm-dim">Ученики работу не увидят, пока вы её не выдадите.</p>
        </>
      )}
    </div>
  );
}
