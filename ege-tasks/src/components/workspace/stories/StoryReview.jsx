import { useState } from 'react';
import { Alert, App, Button, Drawer, Input, Space } from 'antd';
import { api } from '../../../shared/services/pocketbase';
import { STORY_STATUS, storyError } from '../../../utils/stories';
import { StoryImage } from '../../stories/StoryAssets';

const KIND = { answer: 'Короткий ответ', solution: 'Фотографии решения' };
// Проверка потоком: эталон и вторая отправка того же ученика рядом,
// после решения — сразу следующий ответ «на проверке».
export default function StoryReview({ submission, story, groups = '', related = [], pendingLeft = 0, onClose, onSaved }) {
  const { message } = App.useApp();
  const [feedback, setFeedback] = useState(submission.feedback || ''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  async function review(status) {
    setBusy(true); setError('');
    try { const result = await api.reviewStorySubmission(submission, status, feedback); message.success('Проверка сохранена'); await onSaved(result); }
    catch (e) { setError(storyError(e)); } finally { setBusy(false); }
  }
  const templates = ['Верно, молодец!', 'Покажи ход решения.', 'Проверь вычисления.', 'Не хватает ответа в конце.'];
  return <Drawer open width={720} title={`${submission.student_name} · ${story?.title || 'Сторис'}`} onClose={busy ? undefined : onClose} maskClosable={!busy} keyboard={!busy} rootClassName="stories-review-drawer">
    {error && <Alert type="error" message={error} style={{ marginBottom: 16 }} />}
    <p>{STORY_STATUS[submission.status]} · {KIND[submission.kind]}{groups ? ` · ${groups}` : ''}{submission.attempts ? ` · попытка ${submission.attempts}` : ''}</p>
    {story?.media && <details className="stories-review-condition"><summary>Условие сторис</summary>{story.caption && <p>{story.caption}</p>}<StoryImage record={story} field={story.poster ? 'poster' : 'media'} alt="Условие исходной сторис" /></details>}
    {submission.kind === 'answer' && <div className="stories-answer-text">{submission.answer}</div>}
    {submission.kind === 'answer' && story?.expected_answer && <p className="stories-muted">Эталон: <b>{story.expected_answer}</b>{!submission.reviewed_by_teacher ? ' · проверено автоматически' : ''}</p>}
    <div className="stories-review-photos">{submission.photos.map(filename => <StoryImage key={filename} record={submission} field="photos" filename={filename} alt="Фотография решения ученика" />)}</div>
    {submission.comment && <p className="stories-answer-comment">{submission.comment}</p>}
    {related.map(other => <div key={other.id} className="stories-review-related"><b>{KIND[other.kind]} этого ученика: {STORY_STATUS[other.status]}</b>
      {other.kind === 'answer' ? <div className="stories-answer-text">{other.answer}</div> : <div className="stories-review-photos">{other.photos.map(filename => <StoryImage key={filename} record={other} field="photos" filename={filename} alt="Другая отправка ученика" />)}</div>}
      {other.feedback && <p className="stories-muted">Ваш комментарий: {other.feedback}</p>}</div>)}
    <label className="stories-field-label">Комментарий ученику<Input.TextArea value={feedback} maxLength={1000} onChange={e => setFeedback(e.target.value)} disabled={busy} autoSize={{ minRows: 2, maxRows: 5 }} /></label>
    <Space wrap size={4} style={{ marginTop: 6 }}>{templates.map(t => <Button key={t} size="small" disabled={busy} onClick={() => setFeedback(old => old ? `${old} ${t}` : t)}>{t}</Button>)}</Space>
    {story?.scoring_mode === 'cumulative' && <p>Верный ответ — {story.answer_points} баллов. Принятое решение — {story.answer_points + story.solution_points} баллов за эту сторис с учётом уже начисленного.</p>}
    <Space wrap style={{ marginTop: 16 }}><Button type="primary" loading={busy} onClick={() => review('correct')}>Верно · начислить баллы</Button><Button disabled={busy} onClick={() => review('incorrect')}>Неверно</Button><Button disabled={busy} onClick={() => review('clarify')}>Нужно уточнение</Button></Space>
    <p className="stories-muted" style={{ marginTop: 12 }}>{pendingLeft ? `После проверки откроется следующий ответ · осталось ${pendingLeft}` : 'Это последний ответ на проверке'}</p>
  </Drawer>;
}
