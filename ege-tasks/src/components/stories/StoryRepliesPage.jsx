import { useEffect, useRef } from 'react';
import { Alert, Button, Empty, Spin } from 'antd';
import { ArrowLeftOutlined, MessageOutlined } from '@ant-design/icons';
import useStoryReplies from '../../hooks/useStoryReplies';
import { unseenStoryReplies } from '../../utils/storyReplies';
import { storyError } from '../../utils/stories';
import StoryReplyList from './StoryReplyList';
import './storyReplies.css';

// «Мои ответы»: вся история ответов на сторис, в том числе завершённые.
// Открытие страницы отмечает новые проверки увиденными.
export default function StoryRepliesPage({ studentId, onBack }) {
  const { items, loaded, error, refresh, markSeen } = useStoryReplies(studentId);
  const heading = useRef(null), marked = useRef(new Set());
  useEffect(() => { heading.current?.focus(); }, []);
  useEffect(() => {
    const ids = unseenStoryReplies(items).map(item => item.id).filter(id => !marked.current.has(id));
    if (!ids.length) return;
    ids.forEach(id => marked.current.add(id));
    markSeen(ids).catch(() => ids.forEach(id => marked.current.delete(id)));
  }, [items, markSeen]);
  return <section className="story-replies-page" aria-label="Мои ответы на сторис">
    <Button icon={<ArrowLeftOutlined aria-hidden="true" />} onClick={onBack}>К достижениям</Button>
    <header><MessageOutlined aria-hidden="true" /><div><h1 ref={heading} tabIndex={-1}>Мои ответы</h1><p>Ответы на сторис и комментарии учителя</p></div></header>
    {error && !items.length ? <Alert type="error" message={storyError(error)} action={<Button onClick={refresh}>Повторить</Button>} />
      : !loaded ? <Spin aria-label="Загрузка ответов" />
      : !items.length ? <Empty description="Ты ещё не отвечал на сторис" />
      : <StoryReplyList items={items} />}
  </section>;
}
