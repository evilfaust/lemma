import { useState } from 'react';
import { Alert, Button, Checkbox, Form, Input, InputNumber, Modal, Select, Space, Spin } from 'antd';
import { api } from '../../../shared/services/pocketbase';
import { dailyDate, dailyError, dailyRecordId } from '../../../utils/dailyTests';

export default function DailyCreditTools({ review, canEdit, busy, mutate }) {
  const a = review.assignment;
  const [form, setForm] = useState(null), [sources, setSources] = useState(null), [error, setError] = useState('');
  const [selected, setSelected] = useState(''), [mode, setMode] = useState('score'), [score, setScore] = useState(null);
  const [reason, setReason] = useState(''), [confirmed, setConfirmed] = useState(false);
  const source = sources?.find(s => `${s.kind}:${s.id}` === selected);
  const open = async action => {
    setForm({ action, request_id: dailyRecordId() }); setReason(''); setConfirmed(false); setError(''); setMode('score'); setScore(null); setSources(null);
    if (action === 'withdraw_credit') return;
    try {
      const result = await api.getDailyCreditSources(a.id); setSources(result.items);
      if (action === 'confirm_credit') {
        const found = result.items.find(s => s.kind === a.credit_kind && s.id === a.credit_id);
        setSelected(found ? `${found.kind}:${found.id}` : '');
        if (found?.max_score === a.max_score) setScore(found.score);
      } else setSelected('');
    } catch (e) { setError(dailyError(e)); }
  };
  if (!canEdit || !review.tools_enabled) return null;
  return <>
    {a.needs_review && <Alert type="warning" message="Источник зачёта изменился. Результат ожидает повторного подтверждения и не включён в среднее; новый долг не создаётся." />}
    <Space wrap style={{ marginBlock: 12 }}>
      {a.state === 'assigned' && !a.attempt_blocked && <Button disabled={busy} onClick={() => open('credit_attempt')}>Зачесть другую работу</Button>}
      {a.credit_kind && <><Button disabled={busy} onClick={() => open('confirm_credit')}>Пересмотреть зачёт</Button>
        <Button disabled={busy} onClick={() => open('withdraw_credit')}>Отозвать зачёт</Button></>}
    </Space>
    <Modal open={!!form} title={form?.action === 'withdraw_credit' ? 'Отозвать зачёт' : 'Зачесть существующее выполнение'} confirmLoading={busy}
      onCancel={() => !busy && setForm(null)} okText="Сохранить" okButtonProps={{ disabled: !reason.trim() || (form?.action !== 'withdraw_credit' && (!source || !confirmed || (mode === 'score' && score === null))) }}
      onOk={() => mutate(form.action, { ...form, id: a.id, revision: a.revision, source_kind: source?.kind, source_id: source?.id,
        mode, score, confirmed, reason: reason.trim() }, () => setForm(null))}>
      {form?.action === 'withdraw_credit' ? <Alert type="warning" message="Исходная работа сохранится. Назначение останется, новый допуск выдаётся отдельно." /> : <>
        {error && <Alert type="error" message={error} />}
        {!sources && !error ? <Spin /> : <Form layout="vertical">
          <Form.Item label="Проверенное выполнение этого ученика"><Select aria-label="Выполнение для зачёта" value={selected || undefined} disabled={form?.action === 'confirm_credit'} style={{ width: '100%' }}
            placeholder="Выберите источник" onChange={value => { setSelected(value); const s = sources.find(s => `${s.kind}:${s.id}` === value); setScore(s?.max_score === a.max_score ? s.score : null); setMode('score'); setConfirmed(false); }}
            options={(sources || []).map(s => ({ value: `${s.kind}:${s.id}`, label: `${s.title} · ${s.score}/${s.max_score} · ${dailyDate(s.submitted_at)}` }))} /></Form.Item>
          {sources?.length === 0 && <Alert type="info" message="Доступных проверенных выполнений пока нет" />}
          <Form.Item label="Способ зачёта"><Select aria-label="Способ зачёта" value={mode} onChange={setMode} options={[{ value: 'score', label: 'Общий балл в шкале целевого варианта' }, { value: 'exact', label: 'По заданиям одинакового варианта', disabled: !source?.exact }]} /></Form.Item>
          {mode === 'score' && <Form.Item label={`Баллы целевого варианта, максимум ${a.max_score}`}><InputNumber aria-label="Балл зачёта" min={0} max={a.max_score} precision={0} value={score} onChange={setScore} /></Form.Item>}
          <Checkbox checked={confirmed} onChange={e => setConfirmed(e.target.checked)}>Подтверждаю основание зачёта и выбранную шкалу. Выполнение сохранится в одном источнике.</Checkbox>
        </Form>}
      </>}
      <Form.Item label="Основание" required style={{ marginTop: 16 }}><Input.TextArea aria-label="Основание зачёта" value={reason} onChange={e => setReason(e.target.value)} maxLength={4000} /></Form.Item>
    </Modal>
  </>;
}
