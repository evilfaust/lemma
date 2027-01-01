import { useState } from 'react';
import { Alert, Button, Checkbox, DatePicker, Form, Input, Modal, Spin, Table, Tabs } from 'antd';
import MathRenderer from '../../MathRenderer';
import { dailyDate, dailyMoscow } from '../../../utils/dailyTests';
import { dailyMediaMarkdown } from '../../../utils/dailyTestMedia';
import DailyReviewTools from './DailyReviewTools';
import DailyCreditTools from './DailyCreditTools';
import DailyAttemptTools from './DailyAttemptTools';
import DailyStatus from './DailyStatus';
import { pickerIso } from './dailyPicker';
import { dailyRemediationAnswer, dailyRemediationSummary } from '../../../utils/dailyRemediation';

function DeadlineForm({ assignment, exempt = !!assignment.exempt, busy, onSave }) {
  const [form] = Form.useForm();
  return <Form form={form} layout="vertical" className="edt-assignment-form"
    initialValues={{ deadline: assignment.deadline ? dailyMoscow(assignment.deadline) : null, exempt, reason: '' }}
    onFinish={values => onSave({ id: assignment.id, deadline: values.deadline ? pickerIso(values.deadline) : '', exempt: !!values.exempt, reason: values.reason })}>
    <Form.Item name="deadline" label="Индивидуальный срок, МСК" extra="Пусто — общий срок теста.">
      <DatePicker showTime={{ format: 'HH:mm' }} format="DD.MM.YYYY HH:mm" />
    </Form.Item>
    <Form.Item name="exempt" valuePropName="checked" label="Обязательность" extra="Освобождённому тест не засчитывается в долг и средний.">
      <Checkbox>Освобождён</Checkbox>
    </Form.Item>
    <Form.Item name="reason" label="Причина изменения" rules={[{ required: true, whitespace: true }]}><Input maxLength={200} /></Form.Item>
    <Button type="primary" htmlType="submit" loading={busy}>Сохранить</Button>
  </Form>;
}

/**
 * Окно назначения ученика: «Ответы» (ответы и ручная проверка) ·
 * «Срок и освобождение» (только редактор) · «Попытки и зачёт».
 * review — ответ api.getDailyTestReview; пока он грузится — { assignment }.
 * start — с чего начать: { tab, exempt?, open? }; open — сразу окно действия (retake, practice,
 * record_attempt, edit_answers, reopen_attempt, credit_attempt), отмена в нём закрывает всё.
 */
export default function DailyAssignmentModal({ review, start, loading, now, canEdit, busy, mutate, onClose }) {
  const [tab, setTab] = useState(start?.tab || 'answers');
  const ready = !loading && review?.tasks;
  const opened = { start: start?.open, onDismiss: start?.open ? onClose : undefined };
  const tool = (action, body, after) => mutate(action, body, result => { after?.(result); onClose(); });
  // РНО: исходная сдача — снимок, текущий результат — исправленный.
  const fix = ready ? dailyRemediationSummary(review.assignment.remediation) : null;
  const response = task => {
    const current = review.assignment.responses?.[task.key] || '—';
    const answer = dailyRemediationAnswer(review.assignment.remediation, task.key, current);
    return answer ? <span>{answer.first} → {answer.retry || 'пусто'} {answer.correct ? '✓' : '✗'}</span> : current;
  };
  const items = ready ? [
    { key: 'answers', label: 'Ответы', children: <>
      <DailyReviewTools key={'grade:' + review.assignment.id} part="answers" review={review} canEdit={canEdit} busy={busy} mutate={tool} />
      {fix && <Alert type="info" showIcon className="edt-remediation-summary" message={fix.text} description={`${fix.fixed} · ${fix.date} МСК`} />}
      <Table rowKey="key" pagination={false} dataSource={review.tasks} columns={[
        { title: '№', dataIndex: 'number', width: 50 },
        { title: 'Условие', dataIndex: 'statement_md', render: text => <MathRenderer text={dailyMediaMarkdown(text, review.file_token)} /> },
        { title: 'Ответ ученика', key: 'response', render: (_, task) => response(task) },
        { title: 'Верный ответ', dataIndex: 'answer' },
        { title: 'Балл', key: 'score', render: (_, task) => review.assignment.results?.find(result => result.key === task.key)?.score ?? '—' },
      ]} />
    </> },
    ...(canEdit ? [{ key: 'deadline', label: 'Срок и освобождение', children: <DeadlineForm key={review.assignment.id} assignment={review.assignment} exempt={start?.exempt} busy={busy}
      onSave={body => mutate('participant', body, onClose)} /> }] : []),
    { key: 'attempts', label: 'Попытки и зачёт', children: <>
      <DailyReviewTools key={'followup:' + review.assignment.id} part="followup" review={review} canEdit={canEdit} busy={busy} mutate={tool} {...opened} />
      <DailyCreditTools key={'credit:' + review.assignment.id} review={review} canEdit={canEdit} busy={busy} mutate={tool} {...opened} />
      <DailyAttemptTools key={'history:' + review.assignment.id} review={review} canEdit={canEdit} busy={busy} mutate={tool} {...opened} />
    </> },
  ] : [];
  return <Modal open={!!review} title={review?.assignment?.student_name || 'Назначение'} width={850} onCancel={onClose} footer={null} destroyOnHidden>
    {!ready ? <Spin /> : <>
      <div className="edt-assignment-head">
        <strong>{review.test.title}</strong><span>вариант {review.assignment.variant}</span>
        <DailyStatus test={review.test} assignment={review.assignment} now={now} />
        <span>Срок: {dailyDate(review.assignment.deadline || review.test.deadline)}</span>
        <span>Сдача: {dailyDate(review.assignment.submitted_at)}</span>
      </div>
      <Tabs activeKey={items.some(item => item.key === tab) ? tab : 'answers'} onChange={setTab} items={items} />
    </>}
  </Modal>;
}
