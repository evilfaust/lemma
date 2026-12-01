import { useEffect, useRef, useState } from 'react';
import { Alert, Button, Input, Typography } from 'antd';
import { api } from '../../services/pocketbase';
import { canRemediateAttempt, remediationBlockReason } from '../../utils/remediationAvailability';
import { remediationOf } from '../../utils/workRemediation';
import MathRenderer from '../MathRenderer';
import { PB_BASE_URL } from '../../services/pocketbaseUrl';
import { useBlockAppReload } from '../../student/pwa/useAppUpdate';

export default function StudentRemediation({ studentSession, wrongAnswers, onActiveChange, onSubmitted }) {
  const { attempt, session, setAttempt } = studentSession;
  const [active, setActive] = useState(false), [answers, setAnswers] = useState({});
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const lock = useRef(false), key = `ege_remediation_${attempt.id}`;
  const result = remediationOf(attempt);
  const rows = wrongAnswers.map(a => ({ ...a,
    taskNumber: studentSession.tasks.findIndex(t => t.id === a.task) + 1 || a.taskNumber,
  })).sort((a, b) => a.taskNumber - b.taskNumber);
  const targeted = new URLSearchParams(window.location.search).get('remediation') === attempt.id;
  const section = useRef(null);
  const available = canRemediateAttempt(attempt, session) && wrongAnswers.length > 0;
  useEffect(() => {
    if (targeted && available) {
      section.current?.scrollIntoView?.({ block: 'start' });
      section.current?.focus({ preventScroll: true });
    }
  }, [targeted, available]);
  useBlockAppReload(active && available);
  useEffect(() => { onActiveChange?.(active && !!available); }, [active, available, onActiveChange]);
  useEffect(() => {
    setActive(targeted); setError('');
    try { setAnswers(JSON.parse(localStorage.getItem(key) || '{}') || {}); } catch { setAnswers({}); }
  }, [key, targeted]);
  const change = (task, value) => {
    const next = { ...answers, [task]: value }; setAnswers(next);
    try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* приватный режим */ }
  };
  const submit = async () => {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError('');
    try {
      const data = await api.submitWorkRemediation(attempt.id, Object.fromEntries(rows.map(a => [a.task, answers[a.task] || ''])));
      onSubmitted?.(data.remediation);
      setAttempt(prev => prev?.id === attempt.id ? { ...prev, score: data.score ?? data.remediation.score, remediation: data.remediation } : prev);
      try { localStorage.removeItem(key); } catch { /* приватный режим */ }
      setActive(false);
    } catch (err) { setError(err.response?.message || err.message || 'Не удалось отправить РНО'); }
    finally { lock.current = false; setBusy(false); }
  };
  if (result) return <Alert type="success" showIcon message="Работа над ошибками сдана"
    description={`Первоначально: ${result.original_score} из ${result.total}. После РНО: ${result.score} из ${result.total}. Исправлено ошибок: ${result.fixed}.`} />;
  if (!available) return targeted ? <Alert type="info" showIcon message="Работа над ошибками сейчас недоступна"
    description={remediationBlockReason(session) || (!session?.allow_remediation ? 'Учитель отключил работу над ошибками.' : 'Нет ошибочных заданий для исправления.')} /> : null;
  return <section id="work-remediation" ref={section} tabIndex={-1} aria-label="Работа над ошибками" style={{ marginBlock: 16, scrollMarginTop: 16 }}>
    <Typography.Title level={4}>Работа над ошибками</Typography.Title>
    <p>Можно один раз отправить новые ответы на ошибочные задания. После сдачи РНО они учитываются в результате, журнале и прогрессе. Первоначальные ответы сохраняются для сравнения.</p>
    {!active ? <Button size="large" block onClick={() => setActive(true)}>Начать работу над ошибками</Button> : <>
      {rows.map(a => {
        const task = studentSession.tasks.find(t => t.id === a.task) || a.expand?.task;
        return <div key={a.task} className="error-task" style={{ marginBlock: 16 }}>
        <div className="task-number">Задание {a.taskNumber}</div>
        {task && <div className="task-statement"><MathRenderer text={task.statement_md} />
          {(task.image_url || task.image) && <img alt="" style={{ maxWidth: '100%', marginTop: 8 }} src={task.image_url || `${PB_BASE_URL}/api/files/tasks/${task.id}/${task.image}`} />}
        </div>}
        <p>Первоначальный ответ: {a.answer_raw || '(пусто)'}</p>
        <label htmlFor={`rno-${a.task}`}>Новый ответ на задание {a.taskNumber}</label>
        <Input id={`rno-${a.task}`} value={answers[a.task] || ''} maxLength={500} disabled={busy}
          onChange={e => change(a.task, e.target.value)} />
      </div>; })}
      <p>После отправки повторить РНО нельзя.</p>
      {error && <Alert type="error" role="alert" message={error} style={{ marginBlock: 12 }} />}
      <Button type="primary" size="large" block loading={busy} onClick={submit}>Отправить РНО</Button>
      <Button size="large" block disabled={busy} onClick={() => setActive(false)} style={{ marginTop: 8 }}>Вернуться к результатам</Button>
    </>}
  </section>;
}
