import { lazy, Suspense, useEffect, useState } from 'react';
import { Alert, Button, Checkbox, Form, Input, InputNumber, Modal, Select, Space, Spin } from 'antd';
import { api } from '../../../shared/services/pocketbase';
import { RESULT_SOURCES } from '../../../utils/resultAdapters';
const TeacherResultsDashboard = lazy(() => import('../../worksheet/TeacherResultsDashboard'));
import { dailyDate, dailyError, dailyRecordId } from '../../../utils/dailyTests';

export default function DailyCreditTools({ review, canEdit, busy, mutate, start, onDismiss }) {
  const a = review.assignment;
  const [preview, setPreview] = useState(null);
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
  useEffect(() => {
    if (start === 'credit_attempt' && canEdit && review.tools_enabled && review.tool_flags?.credits !== false && a.state === 'assigned' && !a.attempt_blocked) open(start);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!canEdit || !review.tools_enabled || review.tool_flags?.credits === false) return a.needs_review ? <Alert type="warning" message="Источник зачёта изменился. Требуется пересмотр учителем; назначение остаётся сданным." /> : null;
  return <>
    {a.needs_review && <Alert type="warning" message="Источник зачёта изменился. Результат ожидает повторного подтверждения и не включён в среднее; новый долг не создаётся." />}
    {!!review.credits?.length && <Alert type="info" message="Связанные зачёты этого выполнения" description={review.credits.map(a => <p key={a.id}><a href={`/app/daily-tests?series=${a.series}&assignment=${a.id}`}>{a.title} · {a.student_name}</a>{a.needs_review && ' · требуется пересмотр'}</p>)} />}
    <Space wrap style={{ marginBlock: 12 }}>
      {a.state === 'assigned' && !a.attempt_blocked && <Button disabled={busy} onClick={() => open('credit_attempt')}>Зачесть другую работу</Button>}
      {a.credit_kind && <><Button disabled={busy} onClick={() => open('confirm_credit')}>Пересмотреть зачёт</Button>
        <Button disabled={busy} onClick={() => open('withdraw_credit')}>Отозвать зачёт</Button></>}
    </Space>
    <Modal open={!!form} title={form?.action === 'withdraw_credit' ? 'Отозвать зачёт' : 'Зачесть существующее выполнение'} confirmLoading={busy}
      onCancel={() => { if (busy) return; setForm(null); onDismiss?.(); }} okText="Сохранить" okButtonProps={{ disabled: !reason.trim() || (form?.action !== 'withdraw_credit' && (!source || !confirmed || (mode === 'score' && score === null))) }}
      onOk={() => mutate(form.action, { ...form, id: a.id, revision: a.revision, source_kind: source?.kind, source_id: source?.id,
        mode, score, confirmed, source_signature: source?.source_signature, reason: reason.trim() }, () => setForm(null))}>
      {form?.action === 'withdraw_credit' ? <Alert type="warning" message="Исходная работа сохранится. Назначение останется, новый допуск выдаётся отдельно." /> : <>
        {error && <Alert type="error" message={error} />}
        {!sources && !error ? <Spin /> : <Form layout="vertical">
          <Form.Item label="Проверенное выполнение этого ученика"><Select aria-label="Выполнение для зачёта" value={selected || undefined} disabled={form?.action === 'confirm_credit'} style={{ width: '100%' }}
            placeholder="Выберите источник" onChange={value => { setSelected(value); const s = sources.find(s => `${s.kind}:${s.id}` === value); setScore(s?.max_score === a.max_score ? s.score : null); setMode('score'); setConfirmed(false); }}
            options={(sources || []).map(s => ({ value: `${s.kind}:${s.id}`, label: `${RESULT_SOURCES[s.source_type] || (s.kind === 'daily' ? 'ЕДТ' : 'Обычная работа')} · ${s.title} · ${s.score}/${s.max_score} · ${dailyDate(s.submitted_at)}` }))} /></Form.Item>
          {source && (source.kind === 'daily' ? <a href={`/app/daily-tests?series=${source.series || ''}&assignment=${source.id}`} target="_blank" rel="noreferrer">Посмотреть исходное выполнение</a> : source.session && <Button onClick={() => setPreview(source)}>Посмотреть исходное выполнение</Button>)}
          {sources?.length === 0 && <Alert type="info" message="Доступных проверенных выполнений пока нет" />}
          <Form.Item label="Способ зачёта"><Select aria-label="Способ зачёта" value={mode} onChange={setMode} options={[{ value: 'score', label: 'Общий балл в шкале целевого варианта' }, { value: 'exact', label: 'По заданиям одинакового варианта', disabled: !source?.exact }]} /></Form.Item>
          {mode === 'score' && <Form.Item label={`Баллы целевого варианта, максимум ${a.max_score}`}><InputNumber aria-label="Балл зачёта" min={0} max={a.max_score} precision={0} value={score} onChange={setScore} /></Form.Item>}
          <Checkbox checked={confirmed} onChange={e => setConfirmed(e.target.checked)}>Подтверждаю основание зачёта и выбранную шкалу. Выполнение сохранится в одном источнике.</Checkbox>
        </Form>}
      </>}
      <Form.Item label="Основание" required style={{ marginTop: 16 }}><Input.TextArea aria-label="Основание зачёта" value={reason} onChange={e => setReason(e.target.value)} maxLength={4000} /></Form.Item>
    </Modal>
    <Modal open={!!preview} width="95%" title="Исходное выполнение для зачёта" footer={null} onCancel={() => setPreview(null)} destroyOnHidden>{preview && <Suspense fallback={<Spin />}><TeacherResultsDashboard sessionId={preview.session} initialExpandedAttemptId={preview.id} /></Suspense>}</Modal>
  </>;
}
