import { useEffect, useRef, useState } from 'react';
import { Alert, Button, Empty, Select, Spin } from 'antd';
import { ArrowLeftOutlined, TrophyOutlined } from '@ant-design/icons';
import { api } from '../../shared/services/pocketbase';
import { storyError } from '../../utils/stories';
import ArtifactImage from './ArtifactImage';
import './storyBoard.css';

export default function StoryRanking({ onBack }) {
  const [data, setData] = useState(null), [error, setError] = useState(''), [retry, setRetry] = useState(0), [owner, setOwner] = useState('');
  const heading = useRef(null);
  useEffect(() => { heading.current?.focus(); }, []);
  const student = api.getAuthStudent();
  useEffect(() => {
    let active = true, pending = false; setData(null); setError('');
    const load = () => {
      if (pending || document.hidden) return;
      pending = true;
      api.getStoryRanking().then(value => { if (active) { setData(value); setError(''); } }).catch(e => { if (active) { setData(null); setError(storyError(e)); } }).finally(() => { pending = false; });
    };
    load(); window.addEventListener('focus', load); document.addEventListener('visibilitychange', load);
    const interval = setInterval(load, 60000);
    return () => { active = false; clearInterval(interval); window.removeEventListener('focus', load); document.removeEventListener('visibilitychange', load); };
  }, [retry]);
  const boards = data?.collections || [], board = boards.find(c => c.owner === owner) || boards[0];
  return <section className="story-ranking" aria-label="Рейтинг участников сторис">
    <Button icon={<ArrowLeftOutlined aria-hidden="true" />} onClick={onBack}>К достижениям</Button>
    <header><TrophyOutlined aria-hidden="true" /><div><h1 ref={heading} tabIndex={-1}>Рейтинг участников</h1><p>Баллы и артефакты за всё время · твои группы</p></div></header>
    {error ? <Alert type="error" message={error} action={<Button onClick={() => setRetry(n => n + 1)}>Повторить</Button>} /> : !data ? <Spin aria-label="Загрузка рейтинга" /> : !board ? <Empty description="Рейтинг пока недоступен. Учитель должен включить сторис для твоей группы." /> : <>
      {boards.length > 1 ? <Select aria-label="Учитель рейтинга" value={board.owner} onChange={setOwner} options={boards.map(c => ({ value: c.owner, label: c.teacher_name }))} /> : <h2>{board.teacher_name}</h2>}
      <p className="story-ranking-note">При равных баллах — общее место.</p>
      {!board.items.length && <Empty description="Участников пока нет" />}
      <ol className="story-ranking-list">{board.items.map(item => <li key={item.id} className={`story-ranking-row${item.id === student?.id ? ' is-me' : ''}`} aria-label={`${item.rank}. ${item.name}${item.id === student?.id ? ' · ты' : ''}, ${item.points} баллов`}>
        <span className="story-ranking-place">{item.rank}</span><div className="story-ranking-person"><strong>{item.name}{item.id === student?.id ? ' · ты' : ''}</strong><span>Артефактов: {item.artifacts.length}</span>
          {item.artifacts.length > 0 && <div className="story-ranking-artifacts">{item.artifacts.map(a => <span key={a.key} title={a.title}><ArtifactImage artifact={a} /></span>)}</div>}
        </div><strong className="story-ranking-points">{item.points}<small>баллов</small></strong>
      </li>)}</ol>
    </>}
  </section>;
}
