import { lazy, Suspense, useEffect, useState } from 'react';
import { Button, Modal, Spin, theme } from 'antd';
import { api } from '../../shared/services/pocketbase';
import { STORY_REWARDS } from '../../utils/stories';
import StoryBadge from './StoryBadge';

const StoryBoard = lazy(() => import('./StoryBoard'));
export default function StoryAwardCollection() {
  const { token } = theme.useToken();
  const [items, setItems] = useState([]), [selected, setSelected] = useState(null), [board, setBoard] = useState(false);
  const student = api.getAuthStudent?.();
  useEffect(() => {
    setItems([]); setSelected(null); setBoard(false);
    if (!student?.id || typeof api.getMyStoryAwards !== 'function') return undefined;
    let active = true;
    api.getMyStoryAwards().then(data => { if (active) setItems(data.items || []); }).catch(() => { /* До установки backend и при отсутствии наград блок не показывается. */ });
    return () => { active = false; };
  }, [student?.id]);
  if (!items.length) return null;
  return <section className="story-award-collection" style={{ '--story-surface': token.colorBgContainer, '--story-border': token.colorBorder, '--story-ink': token.colorText }}>
    <div className="story-award-heading"><h2>Награды за сторис</h2><span>{items.length}</span></div>
    <div className="story-award-grid">{items.map(award => <button type="button" key={award.id} className="story-award-card" onClick={() => { setSelected(award); setBoard(false); }}>
      <StoryBadge rewardKey={award.key} special={award.special} /><b>{STORY_REWARDS[award.key]?.title || award.key}</b><small>{award.story_title}</small>
    </button>)}</div>
    <Modal open={Boolean(selected)} title={board ? 'Доска почёта' : 'Награда за сторис'} footer={null} onCancel={() => setSelected(null)} destroyOnHidden>
      {selected && (board ? <Suspense fallback={<Spin />}><StoryBoard storyId={selected.story} studentId={student?.id} /></Suspense> : <div className="story-award-detail"><StoryBadge rewardKey={selected.key} special={selected.special} /><h2>{STORY_REWARDS[selected.key]?.title}</h2><p>{selected.story_title}</p><p>{selected.note || STORY_REWARDS[selected.key]?.description}</p><span>{selected.points ? `+${selected.points} очков` : 'Особая отметка учителя'}</span><Button onClick={() => setBoard(true)}>Доска почёта</Button></div>)}
    </Modal>
  </section>;
}
