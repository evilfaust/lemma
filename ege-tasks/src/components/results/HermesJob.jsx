import { useEffect, useRef, useState } from 'react';
import { Alert, App, Button, Checkbox, Input, Modal, Spin } from 'antd';
import { api } from '../../services/pocketbase';
import useHermesJob from '../../hooks/useHermesJob';
import { draftAllIds, draftTaskIds, isSilent, isWaiting, jobButtonLabel } from '../../utils/hermesJob';
import MathRenderer from '../MathRenderer';
import TaskStatementRenderer from '../TaskStatementRenderer';

const workUrl = (id) => `/app/works/${id}/edit`;

/** Условия задач черновика: { tasks: Map, failed, reload }. */
function useDraftTasks(job) {
  const key = draftAllIds(job).join(',');
  const [state, setState] = useState({ tasks: null, failed: false });
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    if (!key) return undefined;
    let on = true;
    setState({ tasks: null, failed: false });
    (async () => {
      try {
        const ids = key.split(',');
        const [records, images] = await Promise.all([api.getTasksByIds(ids, { strict: true }), api.getShownTaskImages(ids)]);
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

function Statement({ task }) {
  const picture = api.getTaskImageUrl(task);
  return (
    <>
      <TaskStatementRenderer text={task.statement_md || ''} images={task.images} />
      {picture && <img src={picture} alt="Рисунок к задаче" />}
    </>
  );
}

function Draft({ job, busy, onAccept, onDismiss }) {
  const { tasks, failed, reload } = useDraftTasks(job);
  const [title, setTitle] = useState(job.result.title || 'Работа над ошибками');
  const [off, setOff] = useState(() => new Set());
  const chosen = draftTaskIds(job).filter((id) => !off.has(id));
  const toggle = (id) => setOff((prev) => {
    const next = new Set(prev);
    if (!next.delete(id)) next.add(id);
    return next;
  });

  if (failed) return <Alert type="warning" showIcon message="Условия задач не загрузились." action={<Button size="small" onClick={reload}>Повторить</Button>} />;
  if (!tasks) return <div style={{ textAlign: 'center', padding: 40 }}><Spin /></div>;
  return (
    <>
      {job.result.summary && <MathRenderer text={job.result.summary} />}
      <p className="wr-hj-dim">Это предположения Гермеса по ответам. Проверьте задачи и снимите лишние.</p>
      <label className="wr-hj-f" htmlFor="hermes-title">Название работы</label>
      <Input id="hermes-title" value={title} maxLength={250} disabled={busy} onChange={(e) => setTitle(e.target.value)} />
      {job.result.groups.map((group) => (
        <section key={group.source} className="wr-hj-g">
          <h3>Ошибались в задаче {tasks.get(group.source)?.code || 'без кода'}</h3>
          {tasks.has(group.source) && <div className="wr-hj-dim"><Statement task={tasks.get(group.source)} /></div>}
          {group.mistake && <MathRenderer text={`**Вероятная ошибка.** ${group.mistake}`} />}
          {!group.tasks.length && <p className="wr-hj-dim">Подходящих задач в банке не нашлось.</p>}
          {group.tasks.map(({ id, why }) => {
            const task = tasks.get(id);
            return (
              <div key={id} className={`wr-hj-t${off.has(id) ? ' is-off' : ''}`}>
                <Checkbox
                  checked={!off.has(id)} disabled={busy || !task} onChange={() => toggle(id)}
                  aria-label={`Взять задачу ${task?.code || id}`}
                />
                <div>
                  {task ? (
                    <>
                      <b>{task.code}</b>
                      <Statement task={task} />
                      <MathRenderer text={`Ответ: ${task.answer}`} />
                    </>
                  ) : <p>Задачу уже удалили из банка.</p>}
                  {why && <div className="wr-hj-dim"><MathRenderer text={why} /></div>}
                </div>
              </div>
            );
          })}
        </section>
      ))}
      <div className="wr-hj-acts">
        <Button
          type="primary" loading={busy} disabled={!title.trim() || !chosen.some((id) => tasks.has(id))}
          onClick={() => onAccept({ title: title.trim(), tasks: chosen.filter((id) => tasks.has(id)) })}
        >
          Создать работу ({chosen.filter((id) => tasks.has(id)).length})
        </Button>
        <Button disabled={busy} onClick={onDismiss}>Убрать черновик</Button>
      </div>
      <p className="wr-hj-dim" style={{ margin: '8px 0 0' }}>Ученики работу не увидят, пока вы её не выдадите.</p>
    </>
  );
}

function Start({ job, busy, onStart }) {
  const [wishes, setWishes] = useState(job?.status === 'failed' ? job.wishes : '');
  return (
    <>
      {job?.status === 'failed' && <Alert type="warning" showIcon message="Прошлое поручение не выполнено" description={job.error} />}
      {job?.status === 'accepted' && job.created_work && (
        <Alert
          type="success" showIcon message="Работа создана"
          action={<Button size="small" href={workUrl(job.created_work)} target="_blank">Открыть работу</Button>}
        />
      )}
      <p>
        Гермес посмотрит, какие неверные ответы дали ученики, назовёт вероятные ошибки и подберёт из банка задачи,
        которые эти ученики ещё не решали. Вы получите черновик.
      </p>
      <label className="wr-hj-f" htmlFor="hermes-wishes">Пожелания, если есть</label>
      <Input.TextArea
        id="hermes-wishes" value={wishes} maxLength={500} autoSize={{ minRows: 2, maxRows: 6 }} disabled={busy}
        placeholder="Например: по одной задаче на ошибку, начать с простых" onChange={(e) => setWishes(e.target.value)}
      />
      <p className="wr-hj-dim" style={{ marginTop: 6 }}>
        Условия, ответы и пожелания уходят в OpenAI. Имена учеников и название работы не передаются — не пишите их и здесь.
      </p>
      <div className="wr-hj-acts">
        <Button type="primary" loading={busy} onClick={() => onStart(wishes.trim())}>Поручить</Button>
      </div>
    </>
  );
}

/** Кнопка «Поручить Гермесу» и её окно: поручение → ожидание → черновик → работа. */
export default function HermesJob({ work, sessionIds }) {
  const { message } = App.useApp();
  const hermes = useHermesJob(work);
  const { available, job, setJob } = hermes;
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  if (!available) return null;

  const run = (action, failText) => async (...args) => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      setJob(await action(...args));
    } catch (error) {
      message.error(error?.status === 400 && error.response?.message ? error.response.message : failText);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  const start = run((wishes) => api.createHermesJob({ work, sessions: sessionIds, wishes }), 'Не удалось передать поручение. Проверьте связь.');
  const accept = run((draft) => api.acceptHermesJob(job.id, draft), 'Не удалось создать работу. Проверьте связь и нажмите ещё раз.');
  const dismiss = run(async () => { await api.dismissHermesJob(job.id); return null; }, 'Не удалось убрать поручение. Проверьте связь.');

  return (
    <>
      <Button onClick={() => setOpen(true)}>{jobButtonLabel(job)}</Button>
      <Modal open={open} onCancel={() => setOpen(false)} footer={null} width={720} title="Работа над ошибками от Гермеса" destroyOnHidden>
        <div className="wr-hj">
          {isWaiting(job) ? (
            <>
              {isSilent(hermes) ? (
                <Alert type="warning" showIcon message="Гермес не выходит на связь" description="Поручение сохранено. Он возьмёт его, когда появится." />
              ) : (
                <div className="wr-hj-wait" role="status"><Spin size="small" /> {job.status === 'queued' ? 'Поручение передано, Гермес скоро его возьмёт.' : 'Гермес разбирает ошибки и подбирает задачи. Обычно это несколько минут.'}</div>
              )}
              <p>Окно можно закрыть. Когда черновик будет готов, кнопка сменится на «Черновик Гермеса».</p>
              <Button disabled={busy} onClick={dismiss}>Отменить поручение</Button>
            </>
          ) : job?.status === 'ready' ? (
            <Draft key={job.id} job={job} busy={busy} onAccept={accept} onDismiss={dismiss} />
          ) : (
            <Start key={job?.id || 'new'} job={job} busy={busy} onStart={start} />
          )}
        </div>
      </Modal>
    </>
  );
}
