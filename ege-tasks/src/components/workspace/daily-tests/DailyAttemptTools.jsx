import { useState } from 'react';
import { Alert, Button, DatePicker, Form, Input, InputNumber, Modal, Select, Space, Table, Tag, Typography } from 'antd';
import DailyFileLink from '../../shared/DailyFileLink';
import MathRenderer from '../../MathRenderer';
import { dailyDate, dailyPerformedDate, dailyMoscow, dailyRecordId } from '../../../utils/dailyTests';
import { dailyMediaMarkdown } from '../../../utils/dailyTestMedia';

const ACTIONS = { record_attempt: 'Внести выполнение вручную', edit_answers: 'Исправить ответы и баллы',
  void_attempt: 'Управление попыткой', reopen_attempt: 'Разрешить начать заново', restore_attempt: 'Восстановить попытку' };
const SOURCES = { student: 'Через приложение', teacher: 'Внесено учителем' };

export default function DailyAttemptTools({ review, canEdit, busy, mutate }) {
  const a = review.assignment;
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
  const editing = ['record_attempt', 'edit_answers'].includes(operation?.action);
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
    {!review.tools_enabled && <Alert type="info" message="Новые инструменты результатов включаются отдельно для серии" />}
    {canEdit && review.tools_enabled && <Space wrap style={{ marginBlock: 12 }}>
      {a.state === 'assigned' && !a.attempt_blocked && <Button disabled={busy} onClick={() => open('record_attempt')}>Внести вручную</Button>}
      {a.state === 'submitted' && !a.credit_kind && <Button disabled={busy} onClick={() => open('edit_answers')}>Исправить ответы и баллы</Button>}
      {a.state !== 'assigned' && !a.credit_kind && <><Button danger disabled={busy} onClick={() => open('void_attempt', { kind: 'deleted' })}>Удалить ошибочную попытку</Button>
        <Button disabled={busy} onClick={() => open('void_attempt', { kind: 'annulled' })}>Аннулировать сдачу</Button></>}
      {a.attempt_blocked && <Button disabled={busy} onClick={() => open('reopen_attempt')}>Разрешить начать заново</Button>}
    </Space>}
    {a.attempt_blocked && <Alert type="warning" message="Попытка закрыта. Назначение сохранено; новый допуск выдаётся отдельно" />}
    {!!review.attempts?.length && <Table size="small" rowKey="id" pagination={false} dataSource={review.attempts}
      expandable={{ expandedRowRender: p => <div><p>{p.entry_mode === 'score' ? 'Только общий балл' : 'Ответы и баллы сохранённой попытки'}</p>{review.tasks.map(t => <p key={t.key}>Задание {t.number}: {p.responses?.[t.key] || 'Ответ не записан'} · {p.results?.find(r => r.key === t.key)?.score ?? 'Неизвестно'}/{t.max_score}</p>)}{p.files?.map(f => <p key={f.id}><DailyFileLink file={f} /></p>)}</div> }}
      columns={[{ title: 'Создано', dataIndex: 'recorded_at', render: dailyDate }, { title: 'Состояние', dataIndex: 'status',
        render: s => ({ current: 'Действующая', deleted: 'Удалена из результатов', annulled: 'Аннулирована' }[s] || s) },
      { title: 'Результат', render: (_, p) => p.state === 'submitted' ? `${p.score}/${p.max_score}` : 'Не сдано' },
      { title: 'Действия', render: (_, p) => canEdit && review.tools_enabled && ['deleted', 'annulled'].includes(p.status) && !p.credit_kind
        && a.state === 'assigned' ? <Button size="small" disabled={busy} onClick={() => open('restore_attempt', { attempt: p.id })}>Восстановить</Button> : null }]} />}
    {!!review.events?.length && <details><summary>История изменений ({review.events.length})</summary>
      {review.events.map(e => <p key={e.id}>{dailyDate(e.at)} · {ACTIONS[e.action] || e.action} · {e.reason || 'Действие ученика'}</p>)}
    </details>}
    <Modal open={!!operation} title={ACTIONS[operation?.action]} width={editing ? 950 : 550} confirmLoading={busy}
      onCancel={() => !busy && setOperation(null)} onOk={submit} okText="Сохранить" okButtonProps={{ disabled: !reason.trim() || (editing && mode === 'score' && score === null) || (operation?.action === 'record_attempt' && precision !== 'unknown' && !performed) }}>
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
            {mode === 'answers' && (t.grading_mode === 'manual' ? <Input.TextArea aria-label={`Ответ ученика ${t.number}`} value={responses[t.key] || ''} maxLength={20000} autoSize={{ minRows: 3 }} onChange={e => {
              setResponses(old => ({ ...old, [t.key]: e.target.value })); setMarks(old => ({ ...old, [t.key]: { ...old[t.key], score: null } }));
            }} /> : <Input aria-label={`Ответ ученика ${t.number}`} value={responses[t.key] || ''} maxLength={500} onChange={e => setResponses(old => ({ ...old, [t.key]: e.target.value }))} />)}
            <Space wrap style={{ marginTop: 8 }}><span>{mode === 'marks' ? 'Известный балл' : 'Ручной балл'}</span>
              <InputNumber aria-label={`Ручной балл ${t.number}`} min={0} max={t.max_score} precision={0} value={marks[t.key]?.score ?? null}
                onChange={value => setMarks(old => ({ ...old, [t.key]: { ...old[t.key], score: value } }))} />
              <Input aria-label={`Комментарий ${t.number}`} placeholder="Основание ручного балла" value={marks[t.key]?.comment || ''} maxLength={4000}
                onChange={e => setMarks(old => ({ ...old, [t.key]: { ...old[t.key], comment: e.target.value } }))} />
            </Space>
          </div>)}
        </Form>
      </> : <Alert type="warning" showIcon message={operation?.action === 'reopen_attempt' ? 'Новый допуск не меняет общий срок и не открывает закрытый приём' : 'История и файлы сохраняются. Назначение ученику остаётся.'} />}
      {operation?.action === 'reopen_attempt' && <Form.Item label="Новый индивидуальный срок (необязательно)"><DatePicker value={deadline} showTime onChange={v => setDeadline(v && dailyMoscow(v))} /></Form.Item>}
      <Form.Item label="Основание изменения" required style={{ marginTop: 16 }}><Input.TextArea aria-label="Основание изменения результата" value={reason} onChange={e => setReason(e.target.value)} maxLength={4000} /></Form.Item>
    </Modal>
  </section>;
}
