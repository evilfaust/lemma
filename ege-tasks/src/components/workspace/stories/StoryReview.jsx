import { useState } from 'react';
import { Alert, App, Button, Drawer, Input, Modal, Select, Space } from 'antd';
import { api } from '../../../shared/services/pocketbase';
import { STORY_REWARDS, STORY_STATUS, storyError } from '../../../utils/stories';
import { StoryImage } from '../../stories/StoryAssets';

export default function StoryReview({ submission, story, onClose, onSaved }) {
  const { message } = App.useApp();
  const [feedback, setFeedback] = useState(submission.feedback || ''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [special, setSpecial] = useState(false), [key, setKey] = useState('eureka'), [note, setNote] = useState('');
  async function review(status) {
    setBusy(true); setError('');
    try { await api.reviewStorySubmission(submission, status, feedback); message.success('Проверка сохранена'); await onSaved(); }
    catch (e) { setError(storyError(e)); } finally { setBusy(false); }
  }
  async function award() {
    if (!note.trim()) { setError('Добавьте пояснение к особой награде'); return; }
    setBusy(true); setError('');
    try { await api.giveStoryAward({ story: submission.story, student: submission.student, key, note }); message.success('Особая награда выдана'); await onSaved(); }
    catch (e) { setError(storyError(e)); } finally { setBusy(false); }
  }
  return <Drawer open width={720} title={`${submission.student_name} · ${story?.title || 'Сторис'}`} onClose={busy ? undefined : onClose} maskClosable={!busy} keyboard={!busy} rootClassName="stories-review-drawer">
    {error && <Alert type="error" message={error} style={{ marginBottom: 16 }} />}
    <p>{STORY_STATUS[submission.status]} · {submission.kind === 'answer' ? 'Короткий ответ' : 'Фотографии решения'}</p>
    {story?.media && <details className="stories-review-condition"><summary>Условие сторис</summary><StoryImage record={story} field={story.poster ? 'poster' : 'media'} alt="Условие исходной сторис" /></details>}
    {submission.kind === 'answer' && <div className="stories-answer-text">{submission.answer}</div>}
    <div className="stories-review-photos">{submission.photos.map(filename => <StoryImage key={filename} record={submission} field="photos" filename={filename} alt="Фотография решения ученика" />)}</div>
    {submission.comment && <p className="stories-answer-comment">{submission.comment}</p>}
    <label className="stories-field-label">Комментарий ученику<Input.TextArea value={feedback} maxLength={1000} onChange={e => setFeedback(e.target.value)} disabled={busy} autoSize={{ minRows: 2, maxRows: 5 }} /></label>
    {story?.scoring_mode === 'cumulative' && <p>Верный ответ — {story.answer_points} баллов. Принятое решение — {story.answer_points + story.solution_points} баллов за эту сторис с учётом уже начисленного.</p>}
    <Space wrap style={{ marginTop: 16 }}><Button type="primary" loading={busy} onClick={() => review('correct')}>Верно · начислить баллы</Button><Button disabled={busy} onClick={() => review('incorrect')}>Неверно</Button><Button disabled={busy} onClick={() => review('clarify')}>Нужно уточнение</Button></Space>
    {submission.status === 'correct' && <div style={{ marginTop: 20 }}><Button onClick={() => setSpecial(true)} disabled={busy}>Выдать особую награду</Button></div>}
    <Modal open={special} title="Особая награда" onCancel={() => !busy && setSpecial(false)} onOk={award} okText="Выдать" cancelText="Отмена" confirmLoading={busy}>
      <Select aria-label="Особая награда" value={key} onChange={setKey} style={{ width: '100%', margin: '12px 0' }} options={['eureka', 'detective', 'architect', 'master'].map(value => ({ value, label: STORY_REWARDS[value].title }))} />
      <Input.TextArea aria-label="За что награда" placeholder="За что вы отмечаете это решение" value={note} onChange={e => setNote(e.target.value)} maxLength={500} />
    </Modal>
  </Drawer>;
}
