import { Button, Input, InputNumber, Select, Space, Typography } from 'antd';
import { CheckCircleOutlined, CheckOutlined, CloseCircleOutlined, CloseOutlined, EditOutlined } from '@ant-design/icons';
import MathRenderer from '../MathRenderer';

/** Общие поля ответа и ручной оценки. Сохранение и проверка принадлежат адаптеру источника. */
export default function ResultAnswerEditor({ value = '', onChange, type = 'short', choices, disabled = false,
  inline = false, editing = true, canEdit = true, onStart, onSave, onCancel, busy = false, display,
  label = 'Ответ ученика', maxLength, showAnswer = true, mark, onMark, comment = '', onComment, maxScore = 1, number = '', markLabel, commentLabel, commentMultiline = false, originalValue }) {
  const suffix = number === '' ? '' : ` ${number}`;
  const input = type === 'choice' ? <Select aria-label={label} value={value === '' ? undefined : value} allowClear disabled={disabled || busy || !canEdit} onChange={v => onChange?.(v ?? '')}
    style={{ minWidth: 160 }} options={choices?.map((c, i) => ({ value: String(i), label: c.text }))} />
    : type === 'written' ? <Input.TextArea aria-label={label} value={value} disabled={disabled || busy || !canEdit} maxLength={maxLength || 20000} autoSize={{ minRows: 3 }} onChange={e => onChange?.(e.target.value)} />
      : <Input aria-label={label} size={inline ? 'small' : undefined} autoFocus={inline} value={value} disabled={disabled || busy || !canEdit} maxLength={maxLength || 500}
        style={inline ? { width: 110 } : undefined} onChange={e => onChange?.(e.target.value)} onPressEnter={onSave}
        onKeyDown={e => { if (e.key === 'Escape') onCancel?.(); }} />;
  return <>
    {showAnswer && (inline ? editing ? <Space size={4}>{input}<Button aria-label="Сохранить ответ" type="text" size="small" icon={<CheckOutlined />} loading={busy} disabled={disabled || !canEdit} onClick={onSave} />
      <Button aria-label="Отменить правку" type="text" size="small" icon={<CloseOutlined />} disabled={busy} onClick={onCancel} /></Space> : <Space size={4}>
        {display ?? (value || <Typography.Text type="secondary">(пусто)</Typography.Text>)}
        {canEdit && <Button aria-label="Исправить ответ" title="Исправить ответ — он будет проверен заново" type="text" size="small" icon={<EditOutlined />} disabled={disabled || busy || !canEdit} onClick={onStart} />}
      </Space> : input)}
    {inline && editing && originalValue !== undefined && <div><Typography.Text type="secondary">Было: {display ?? (originalValue || '(пусто)')}</Typography.Text></div>}
    {onMark && <Space wrap style={{ marginTop: 8 }}><span>Ручной балл</span><InputNumber aria-label={markLabel || `Ручной балл${suffix}`} min={0} max={maxScore} precision={0} value={mark ?? null} disabled={disabled || busy || !canEdit} onChange={onMark} />
      {onComment && (commentMultiline ? <Input.TextArea aria-label={commentLabel || `Комментарий${suffix}`} placeholder="Комментарий ученику" value={comment} disabled={disabled || busy || !canEdit} maxLength={4000} onChange={e => onComment(e.target.value)} /> : <Input aria-label={commentLabel || `Комментарий${suffix}`} placeholder="Основание ручного балла" value={comment} disabled={disabled || busy || !canEdit} maxLength={4000} onChange={e => onComment(e.target.value)} />)}</Space>}
  </>;
}
export function ResultCorrectness({ correct, canEdit, busy, onAccept, onReject }) {
  return <Space size={4}>{correct ? <CheckCircleOutlined style={{ color: '#52c41a' }} /> : <CloseCircleOutlined style={{ color: '#ff4d4f' }} />}
    {canEdit && <Button type="text" size="small" disabled={busy} danger={correct} icon={correct ? undefined : <CheckOutlined />} onClick={correct ? onReject : onAccept}>{correct ? 'Отменить' : 'Засчитать'}</Button>}</Space>;
}
export function ResultGiven({ value, latex = false }) {
  return value === '' || value === null || value === undefined ? <Typography.Text type="secondary">(пусто)</Typography.Text> : latex ? <MathRenderer text={`$${value}$`} /> : String(value);
}
