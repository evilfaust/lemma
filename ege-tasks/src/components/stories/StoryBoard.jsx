import { useEffect, useState } from 'react';
import { Alert, Button, Empty, Spin } from 'antd';
import { api } from '../../shared/services/pocketbase';
import { storyError } from '../../utils/stories';
import StoryBadge from './StoryBadge';

export default function StoryBoard({ storyId, studentId }) {
  const [data, setData] = useState(null), [error, setError] = useState(''), [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true; setData(null); setError('');
    api.getStoryBoard(storyId).then(value => { if (active) setData(value); }).catch(e => { if (active) setError(storyError(e)); });
    return () => { active = false; };
  }, [storyId, retry]);
  if (error) return <Alert type="info" message={error} description="Доска доступна участникам разрешённых групп." action={<Button onClick={() => setRetry(n => n + 1)}>Повторить</Button>} />;
  if (!data) return <Spin aria-label="Загрузка доски почёта" />;
  return <div className="story-board"><p>Сезон: {data.season}. При равных очках — общее место.</p>
    {!data.items.length && <Empty description="Участников пока нет" />}
    {data.items.map(item => <div key={item.id} className={`story-board-row${item.id === studentId ? ' is-me' : ''}`}>
      <span className="story-board-rank">{item.rank}</span><div className="story-board-person">{item.name}{item.id === studentId ? ' · ты' : ''}
        <div className="story-board-icons">{item.awards.map((award, i) => <span key={i} title={`${data.rewards[award.key]?.title || award.key} · ${award.title}`}><StoryBadge rewardKey={award.key} special={award.special} small /></span>)}</div>
      </div><span className="story-board-points">{item.points} очков</span>
    </div>)}
  </div>;
}
