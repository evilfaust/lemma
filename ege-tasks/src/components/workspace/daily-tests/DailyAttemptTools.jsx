import { useEffect, useState } from 'react';
import { Alert, Button, DatePicker, Form, Input, InputNumber, Modal, Select, Space, Table, Tag, Typography } from 'antd';
import DailyFileLink from '../../shared/DailyFileLink';
import DailyHistoryEvent from './DailyHistoryEvent';
import ResultChangeSummary from '../../results/ResultChangeSummary';
import ResultAnswerEditor from '../../results/ResultAnswerEditor';
import MathRenderer from '../../MathRenderer';
import { dailyDate, dailyPerformedDate, dailyMoscow, dailyRecordId } from '../../../utils/dailyTests';
import { dailyMediaMarkdown } from '../../../utils/dailyTestMedia';

const ACTIONS = { record_attempt: 'Внести выполнение вручную', edit_answers: 'Исправить ответы и баллы',
  void_attempt: 'Управление попыткой', reopen_attempt: 'Разрешить начать заново', restore_attempt: 'Восстановить попытку' };
const SOURCES = { student: 'Через приложение', teacher: 'Внесено учителем', credit: 'Зачтено по другой работе' };

export default function DailyAttemptTools({ review, canEdit, busy, mutate, start, onDismiss }) {
  const a = review.assignment;
  const manualAllowed = review.tools_enabled && review.tool_flags?.manual !== false, attemptsAllowed = review.tools_enabled && review.tool_flags?.attempts !== false;
  const [eventId, setEventId] = useState(null);
  const [operation, setOperation] = useState(null), [reason, setReason] = useState('');
  const [responses, setResponses] = useState({}), [marks, setMarks] = useState({});
  const [mode, setMode] = useState('answers'), [score, setScore] = useState(null);
  const [precision, setPrecision] = useState('unknown'), [performed, setPerformed] = useState(null), [timely, setTimely] = useState('unknown');
  const [deadline, setDeadline] = useState(null);
  const open = (action, extra = {}) => {
    setOperation({ action, request_id: dailyRecordId(), ...extra }); setReason('');
    setMode(a.entry_mode || 'answers'); setScore(action === 'record_attempt' ? null : a.score ?? null); setPrecision('unknown'); setTimely('unknown'); setPerformed(null); setDeadline(null);
    setResponses(action === 'record_attempt' ? {} : { ...(a.responses || {}) });
    setMarks(action === 'record_attempt' ? {} : Object.fromEntries(review.tasks.map(t => [t.key,
      review.teacher_overrides?.[t.key] || (t.grading_mode === 'manual' ? { score: a.results?.find(r => r.key === t.key)?.score ?? null, comment: a.feedback?.[t.key] || '' } : { score: null, comment: '' })])));
  };
  // Действие, выбранное ещё в панели результатов, открывается сразу.
  useEffect(() => {
    const allowed = canEdit && (start === 'reopen_attempt' ? attemptsAllowed && a.attempt_blocked : manualAllowed && (start === 'record_attempt' ? a.state === 'assigned' && !a.attempt_blocked : start === 'edit_answers' && a.state === 'submitted' && !a.credit_kind));
    if (allowed) open(start);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const editing = ['record_attempt', 'edit_answers'].includes(operation?.action);
  const changes = [];
  if (editing) {
    const fresh = operation?.action === 'record_attempt';
    const modes = { answers: 'Ответы и проверка', marks: 'Известные баллы заданий', score: 'Общий балл' };
    if (fresh || mode !== (a.entry_mode || 'answers')) changes.push({ label: 'Способ фиксации', before: fresh ? 'Нет выполнения' : modes[a.entry_mode || 'answers'], after: modes[mode] });
    if (mode === 'score' && (fresh || score !== a.score)) changes.push({ label: 'Общий балл', before: fresh ? 'Не вносился' : a.score, after: score });
    if (mode !== 'score') for (const t of review.tasks) {
      const previous = a.responses?.[t.key] || '', next = responses[t.key] || '';
      if (mode === 'answers' && previous !== next) changes.push({ label: `Ответ ${t.number}`, before: previous, after: next });
      const oldMark = review.teacher_overrides?.[t.key]?.score ?? (t.grading_mode === 'manual' ? a.results?.find(r => r.key === t.key)?.score : null) ?? null;
      const nextMark = marks[t.key]?.score ?? null;
      if (oldMark !== nextMark) changes.push({ label: `Ручной балл ${t.number}`, before: oldMark, after: nextMark });
    }
    if (fresh && precision !== 'unknown' && performed) changes.push({ label: 'Известное время выполнения', before: 'Неизвестно', after: precision === 'day' ? performed.format('DD.MM.YYYY') : performed.format('DD.MM.YYYY HH:mm') });
  }
  const submit = () => {
    if (!reason.trim() || !operation) return;
    const body = { ...operation, id: a.id, revision: a.revision, reason: reason.trim() };
    if (editing) Object.assign(body, { mode, responses, marks: review.tasks.map(t => ({ key: t.key, score: marks[t.key]?.score ?? null, comment: marks[t.key]?.comment || '' })), score,
      time_precision: precision, performed_at: performed?.format('YYYY-MM-DDTHH:mm:ssZ'), timeliness: timely });
    if (deadline) body.deadline = deadline.format('YYYY-MM-DDTHH:mm:ssZ');
    mutate(body.action, body, () => setOperation(null));
  };
  return <section className="edt-attempt-tools">
    <Typography.Title level={5}>Выполнение и история</Typography.Title>
    <Space wrap><Tag>{SOURCES[a.result_source] || a.result_source || 'Через приложение'}</Tag>
      {a.entry_mode === 'score' && <Tag color="gold">Только общий балл · ответов по заданиям нет</Tag>}
      {a.entry_mode === 'marks' && <Tag>Баллы по заданиям</Tag>}
      {a.performed_at && <span>Выполнено: {dailyPerformedDate(a)}</span>}
    </Space>
    {!review.tools_enabled && <Alert type="info" message="Исправлять ответы и баллы здесь выключено. Включить можно в настройках домашних тестов" />}
    {canEdit && review.tools_enabled && <Space wrap style={{ marginBlock: 12 }}>
      {manualAllowed && a.state === 'assigned' && !a.attempt_blocked && <Button disabled={busy} onClick={() => open('record_attempt')}>Внести вручную</Button>}
      {manualAllowed && a.state === 'submitted' && !a.credit_kind && <Button disabled={busy} onClick={() => open('edit_answers')}>Исправить ответы и баллы</Button>}
      {attemptsAllowed && a.state !== 'assigned' && !a.credit_kind && <><Button danger disabled={busy} onClick={() => open('void_attempt', { kind: 'deleted' })}>Удалить ошибочную попытку</Button>
        <Button disabled={busy} onClick={() => open('void_attempt', { kind: 'annulled' })}>Аннулировать сдачу</Button></>}
      {attemptsAllowed && a.attempt_blocked && <Button disabled={busy} onClick={() => open('reopen_attempt')}>Разрешить начать заново</Button>}
    </Space>}
    {a.attempt_blocked && <Alert type="warning" message="Попытка закрыта. Назначение сохранено; новый допуск выдаётся отдельно" />}
    {!!review.attempts?.length && <Table size="small" rowKey="id" pagination={false} dataSource={review.attempts}
      expandable={{ expandedRowRender: p => <div><p>{p.entry_mode === 'score' ? 'Только общий балл' : 'Ответы и баллы сохранённой попытки'}</p>{review.tasks.map(t => <p key={t.key}>Задание {t.number}: {p.responses?.[t.key] || 'Ответ не записан'} · {p.results?.find(r => r.key === t.key)?.score ?? 'Неизвестно'}/{t.max_score}</p>)}{p.files?.map(f => <p key={f.id}><DailyFileLink file={f} /></p>)}</div> }}
      columns={[{ title: 'Создано', dataIndex: 'recorded_at', render: dailyDate }, { title: 'Состояние', dataIndex: 'status',
        render: s => ({ current: 'Действующая', deleted: 'Удалена из результатов', annulled: 'Аннулирована' }[s] || s) },
      { title: 'Результат', render: (_, p) => p.state === 'submitted' ? `${p.score}/${p.max_score}` : 'Не сдано' },
      { title: 'Действия', render: (_, p) => canEdit && attemptsAllowed && ['deleted', 'annulled'].includes(p.status) && !p.credit_kind
        && a.state === 'assigned' ? <Button size="small" disabled={busy} onClick={() => open('restore_attempt', { attempt: p.id })}>Восстановить</Button> : null }]} />}
    {!!review.events?.length && <details><summary>История изменений ({review.events.length})</summary>
      {review.events.map(e => <p key={e.id}>{dailyDate(e.at)} · {e.actor_name || 'Участник'} · {ACTIONS[e.action] || e.action} · {e.reason || 'Действие ученика'} <Button type="link" onClick={() => setEventId(e.id)}>Посмотреть изменение</Button></p>)}
    </details>}
    {eventId && <DailyHistoryEvent id={eventId} tasks={review.tasks} onClose={() => setEventId(null)} />}
    <Modal open={!!operation} title={ACTIONS[operation?.action]} width={editing ? 950 : 550} confirmLoading={busy}
      onCancel={() => { if (busy) return; setOperation(null); onDismiss?.(); }} onOk={submit} okText="Сохранить" okButtonProps={{ disabled: !canEdit || !reason.trim() || (editing && mode === 'score' && score === null) || (operation?.action === 'record_attempt' && precision !== 'unknown' && !performed) }}>
      {editing ? <>
        <Alert type="info" message="Исправление ответа и ручной балл — разные действия" description="Ответ сохраняется как введён. Указанный учителем балл имеет приоритет над автоматической проверкой. Пустой ручной балл снимает переопределение." />
        <Form layout="vertical"><Form.Item label="Режим внесения"><Select aria-label="Режим ручного ввода" value={mode} onChange={setMode} options={[
          { value: 'answers', label: 'Ответы и автоматическая проверка' }, { value: 'marks', label: 'Известные баллы по заданиям' }, { value: 'score', label: 'Только общий балл' }]} /></Form.Item>
          {operation?.action === 'record_attempt' && <><Form.Item label="Известное время выполнения"><Select value={precision} onChange={setPrecision} options={[
            { value: 'unknown', label: 'Неизвестно' }, { value: 'day', label: 'Известен день' }, { value: 'exact', label: 'Известны дата и время' }]} /></Form.Item>
            {precision !== 'unknown' && <DatePicker value={performed} onChange={v => setPerformed(v && dailyMoscow(v))} showTime={precision === 'exact'} format={precision === 'exact' ? 'DD.MM.YYYY HH:mm' : 'DD.MM.YYYY'} />}
            {precision === 'day' && <Form.Item label="Если день совпадает с днём срока"><Select value={timely} onChange={setTimely} options={[
              { value: 'unknown', label: 'Своевременность неизвестна' }, { value: 'on_time', label: 'Подтверждаю: выполнено вовремя' }, { value: 'late', label: 'Выполнено после срока' }]} /></Form.Item>}</>}
          {mode === 'score' ? <Form.Item label={`Общий балл от 0 до ${a.max_score}`}><InputNumber aria-label="Общий балл" min={0} max={a.max_score} precision={0} value={score} onChange={setScore} /></Form.Item> : review.tasks.map(t => <div className="edt-task" key={t.key}>
            <b>Задание {t.number} · максимум {t.max_score}</b><MathRenderer text={dailyMediaMarkdown(t.statement_md, review.file_token)} />
            <p>Эталон: {t.answer || 'проверяется по критериям'}</p>
            <ResultAnswerEditor canEdit={canEdit} showAnswer={mode === 'answers'} type={t.grading_mode === 'manual' ? 'written' : 'short'} label={`Ответ ученика ${t.number}`} number={t.number}
              value={responses[t.key] || ''} onChange={value => { setResponses(old => ({ ...old, [t.key]: value })); if (t.grading_mode === 'manual') setMarks(old => ({ ...old, [t.key]: { ...old[t.key], score: null } })); }}
              mark={marks[t.key]?.score} maxScore={t.max_score} comment={marks[t.key]?.comment || ''}
              onMark={score => setMarks(old => ({ ...old, [t.key]: { ...old[t.key], score } }))}
              onComment={comment => setMarks(old => ({ ...old, [t.key]: { ...old[t.key], comment } }))} />
          </div>)}
        </Form>
      </> : <Alert type="warning" showIcon message={operation?.action === 'reopen_attempt' ? 'Новый допуск не меняет общий срок и не открывает закрытый приём' : 'История и файлы сохраняются. Назначение ученику остаётся.'} />}
      {operation?.action === 'reopen_attempt' && <Form.Item label="Новый индивидуальный срок (необязательно)"><DatePicker value={deadline} showTime onChange={v => setDeadline(v && dailyMoscow(v))} /></Form.Item>}
      {editing && <ResultChangeSummary changes={changes} />}
      <Form.Item label="Основание изменения" required style={{ marginTop: 16 }}><Input.TextArea aria-label="Основание изменения результата" value={reason} onChange={e => setReason(e.target.value)} maxLength={4000} /></Form.Item>
    </Modal>
  </section>;
}
