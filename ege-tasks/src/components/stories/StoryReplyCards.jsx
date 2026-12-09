import { useEffect, useState } from 'react';
import { Alert, Button, Modal, theme } from 'antd';
import { MessageOutlined } from '@ant-design/icons';
import useStoryReplies from '../../hooks/useStoryReplies';
import { recentStoryReplies, unseenStoryReplies } from '../../utils/storyReplies';
import { storyError } from '../../utils/stories';
import StoryReplyList from './StoryReplyList';
import './storyReplies.css';

// Карточка на главной: учитель проверил ответ (неверно, уточнить или оставил
// комментарий). До просмотра ждёт без срока, после — ещё сутки.
export default function StoryReplyCards({ studentId, onOpenHistory }) {
  const { token } = theme.useToken();
  const { items, offset, markSeen } = useStoryReplies(studentId);
  const [clock, setClock] = useState(Date.now()), [open, setOpen] = useState(false), [error, setError] = useState('');
  useEffect(() => { const timer = setInterval(() => setClock(Date.now()), 30000); return () => clearInterval(timer); }, []);
  useEffect(() => { setOpen(false); setError(''); }, [studentId]);
  const recent = recentStoryReplies(items, clock + offset), unseen = unseenStoryReplies(recent);
  const show = async () => {
    setOpen(true); setError('');
    try { await markSeen(unseen.map(item => item.id)); } catch (e) { setError(storyError(e)); }
  };
  if (!recent.length) return null;
  const clarify = recent.some(item => item.status === 'clarify');
  return <div className="story-rewards" style={{ '--artifact-surface': token.colorBgContainer, '--artifact-border': token.colorBorderSecondary,
    '--artifact-ink': token.colorText, '--artifact-muted': token.colorTextSecondary, '--artifact-accent': token.colorPrimary,
    '--reply-border': token.colorBorderSecondary, '--reply-muted': token.colorTextSecondary, '--reply-soft': token.colorFillAlter }}>
    <section className="story-reward-card" aria-label="Проверка ответов на сторис">
      <div className="story-reward-icon"><MessageOutlined aria-hidden="true" /></div>
      <div className="story-reward-copy"><h2>{unseen.length ? (clarify ? 'Учитель просит уточнить ответ' : 'Учитель проверил твой ответ') : 'Проверка ответов на сторис'}</h2>
        <p>{[...new Set(recent.map(item => item.teacher_name))].join(', ')} · {recent.length === 1 ? `«${recent[0].story_title}»` : `ответов: ${recent.length}`}</p>
        <Button onClick={show} icon={<MessageOutlined aria-hidden="true" />}>{unseen.length ? 'Посмотреть' : 'Посмотреть ещё раз'}</Button>
      </div>
    </section>
    <Modal open={open} title="Проверка ответов" onCancel={() => setOpen(false)} destroyOnHidden
      footer={<><Button onClick={() => setOpen(false)}>Понятно</Button>{onOpenHistory && <Button type="primary" onClick={() => { setOpen(false); onOpenHistory(); }}>Все мои ответы</Button>}</>}>
      {error && <Alert type="warning" message="Не удалось сохранить просмотр" description={error} action={<Button onClick={show}>Повторить</Button>} style={{ marginBottom: 12 }} />}
      <StoryReplyList items={recent} />
    </Modal>
  </div>;
}
