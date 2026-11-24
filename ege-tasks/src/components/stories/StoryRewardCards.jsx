import { useEffect, useState } from 'react';
import { Alert, Button, Modal, theme } from 'antd';
import { GiftOutlined, CheckCircleOutlined } from '@ant-design/icons';
import useStoryAwards from '../../hooks/useStoryAwards';
import { artifactProgress, recentStoryRewards } from '../../utils/storyArtifacts';
import { storyError } from '../../utils/stories';
import ArtifactImage from './ArtifactImage';

export default function StoryRewardCards({ studentId, onOpenCollection }) {
  const { token } = theme.useToken();
  const { collections, offset, markSeen } = useStoryAwards(studentId);
  const [clock, setClock] = useState(Date.now()), [selected, setSelected] = useState(null), [error, setError] = useState('');
  useEffect(() => { const timer = setInterval(() => setClock(Date.now()), 30000); return () => clearInterval(timer); }, []);
  useEffect(() => { setSelected(null); setError(''); }, [studentId]);
  const cards = recentStoryRewards(collections, clock + offset);
  const current = cards.find(card => card.collection.owner === selected?.owner && selected.studentId === studentId);
  const open = async card => {
    setSelected({ owner: card.collection.owner, studentId }); setError('');
    try { await markSeen(card.artifacts.map(a => a.unlock_id).filter(Boolean), card.notices.map(n => n.id)); }
    catch (e) { setError(storyError(e)); }
  };
  return <div className="story-rewards" style={{ '--artifact-surface': token.colorBgContainer, '--artifact-border': token.colorBorderSecondary,
    '--artifact-ink': token.colorText, '--artifact-muted': token.colorTextSecondary, '--artifact-soft': token.colorPrimaryBg, '--artifact-accent': token.colorPrimary }}>
    {cards.map(card => <section key={card.collection.owner} className="story-reward-card" aria-label="Награды за сторис">
      <div className="story-reward-icon">{card.artifacts[0] ? <ArtifactImage artifact={card.artifacts[0]} decorative /> : <CheckCircleOutlined aria-hidden="true" />}</div>
      <div className="story-reward-copy"><h2>{card.unseen ? (card.artifacts.length ? (card.artifacts.length === 1 ? 'Тебя ждёт новый артефакт' : 'Тебя ждут новые артефакты') : 'Решение принято') : 'Твои награды за сторис'}</h2>
        <p>{card.collection.teacher_name}{card.points > 0 ? ` · +${card.points} баллов` : ''}{card.artifacts.length ? ` · Артефактов: ${card.artifacts.length}` : ''}</p>
        <p>{card.unseen ? 'Посмотри результат и свой прогресс.' : 'Награда в коллекции. Эта карточка останется на сутки после просмотра.'}</p>
        <Button onClick={() => open(card)} icon={<GiftOutlined aria-hidden="true" />}>{card.unseen ? 'Посмотреть награду' : 'Посмотреть ещё раз'}</Button>
      </div>
    </section>)}
    <Modal open={Boolean(current)} title={current?.artifacts.length ? 'Новые артефакты' : 'Результат проверки'} onCancel={() => setSelected(null)}
      footer={<><Button onClick={() => setSelected(null)}>Продолжить</Button><Button type="primary" onClick={() => { setSelected(null); onOpenCollection?.(); }}>В коллекцию</Button></>} destroyOnHidden>
      {current && <div className="story-reward-detail">
        {error && <Alert type="warning" message="Не удалось сохранить просмотр" description={error} action={<Button onClick={() => open(current)}>Повторить</Button>} />}
        <p>{current.collection.teacher_name} · Всего {current.collection.points} баллов</p>
        {current.notices.map(notice => <p key={notice.id}>Решение в сторис «{notice.story_title}» принято · +{notice.points} баллов</p>)}
        {current.artifacts.map(artifact => <div className="artifact-detail story-reward-reveal" key={artifact.key}>
          <ArtifactImage artifact={artifact} /><h2>{artifact.title}</h2><p>{artifact.description}</p>
          <p>Артефакт открыт на {artifact.earned_threshold ?? artifact.threshold} баллах.</p>
        </div>)}
        {artifactProgress(current.collection).next && <p>До «{artifactProgress(current.collection).next.title}» — ещё {artifactProgress(current.collection).remaining} баллов.</p>}
      </div>}
    </Modal>
  </div>;
}
