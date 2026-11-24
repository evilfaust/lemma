import { lazy, Suspense, useEffect, useState } from 'react';
import { Alert, Button, Modal, Progress, Spin, theme } from 'antd';
import { CheckCircleOutlined, LockOutlined } from '@ant-design/icons';
import { api } from '../../shared/services/pocketbase';
import { STORY_REWARDS, storyDate, storyError } from '../../utils/stories';
import { artifactProgress } from '../../utils/storyArtifacts';
import ArtifactImage from './ArtifactImage';
import StoryBadge from './StoryBadge';

const StoryBoard = lazy(() => import('./StoryBoard'));
export default function StoryAwardCollection() {
  const { token } = theme.useToken();
  const [data, setData] = useState({ items: [], collections: [] }), [selected, setSelected] = useState(null), [board, setBoard] = useState(false);
  const [error, setError] = useState(''), [retry, setRetry] = useState(0);
  const student = api.getAuthStudent?.();
  useEffect(() => {
    setData({ items: [], collections: [] }); setSelected(null); setBoard(false); setError('');
    if (!student?.id || typeof api.getMyStoryAwards !== 'function') return undefined;
    let active = true, generation = 0;
    function load() {
      const sequence = ++generation;
      api.getMyStoryAwards().then(value => { if (active && generation === sequence) { setData({ items: value.items || [], collections: value.collections || [] }); setError(''); } })
        .catch(e => { if (active && generation === sequence) setError(storyError(e)); });
    }
    load(); window.addEventListener('focus', load);
    return () => { active = false; window.removeEventListener('focus', load); };
  }, [student?.id, retry]);
  const legacy = data.items.filter(item => item.key !== 'story_points');
  const palette = { '--artifact-surface': token.colorBgContainer, '--artifact-border': token.colorBorderSecondary, '--artifact-ink': token.colorText,
    '--artifact-muted': token.colorTextSecondary, '--artifact-soft': token.colorFillAlter, '--artifact-accent': token.colorPrimary };
  if (!student?.id) return null;
  return <>
    {error && <Alert type="info" message="Не удалось загрузить коллекцию сторис" description={error} action={<Button onClick={() => setRetry(n => n + 1)}>Повторить</Button>} />}
    {data.collections.map(collection => {
      const { next, remaining, percent } = artifactProgress(collection), received = collection.artifacts.filter(a => a.unlocked).length;
      return <section key={collection.owner} className="artifact-collection" style={palette}>
        <header className="artifact-collection-header"><div><h2>Реликвии Леммы</h2><p>{collection.teacher_name} · Получено {received} из {collection.artifacts.length}</p></div><div className="artifact-total">{collection.points} <small>баллов</small></div></header>
        <div className="artifact-progress">
          <p>{next ? <>До «{next.title}» — <strong>{remaining} баллов</strong></> : 'Все артефакты коллекции открыты'}.</p>
          <Progress percent={Math.round(percent)} showInfo={false} aria-label={next ? `Прогресс до артефакта ${next.title}` : 'Коллекция собрана'} />
          <small>Баллы за ответы и принятые решения накапливаются между месяцами.</small>
        </div>
        <div className="artifact-grid">{collection.artifacts.map(artifact => <button type="button" key={artifact.key} className={`artifact-card${artifact.unlocked ? ' artifact-card--unlocked' : ''}`}
          onClick={() => { setSelected({ type:'artifact', artifact, collection }); setBoard(false); }}>
          <ArtifactImage artifact={artifact} decorative /><span className="artifact-card-status">{artifact.unlocked ? <><CheckCircleOutlined aria-hidden="true" /> Получено</> : <><LockOutlined aria-hidden="true" /> Впереди</>}</span>
          <b>{artifact.title}</b><small>{artifact.unlocked ? 'Рассмотреть артефакт' : `${artifact.threshold} баллов · ещё ${Math.max(0, artifact.threshold - collection.points)}`}</small>
        </button>)}</div>
      </section>;
    })}
    {legacy.length > 0 && <section className="story-award-collection" style={{ '--story-surface':token.colorBgContainer, '--story-border':token.colorBorder, '--story-ink':token.colorText }}>
    <div className="story-award-heading"><h2>Награды за сторис</h2><span>{legacy.length}</span></div>
    <div className="story-award-grid">{legacy.map(award => <button type="button" key={award.id} className="story-award-card" onClick={() => { setSelected({ type:'legacy', award }); setBoard(false); }}>
      <StoryBadge rewardKey={award.key} special={award.special} /><b>{STORY_REWARDS[award.key]?.title || award.key}</b><small>{award.story_title}</small>
    </button>)}</div>
    </section>}
    <Modal open={Boolean(selected)} title={board ? 'Доска почёта' : selected?.type === 'artifact' ? selected.artifact.title : 'Награда за сторис'} footer={null} onCancel={() => setSelected(null)} destroyOnHidden>
      {selected?.type === 'artifact' && <div className="artifact-detail"><ArtifactImage artifact={selected.artifact} /><h2>{selected.artifact.title}</h2><p>{selected.artifact.description}</p>
        <small>{selected.artifact.unlocked ? `Получено ${new Date(storyDate(selected.artifact.awarded_at)).toLocaleDateString('ru-RU', { timeZone:'Europe/Moscow' })}` : `Откроется на ${selected.artifact.threshold} баллах. Осталось ${Math.max(0, selected.artifact.threshold - selected.collection.points)}.`}</small><p>{selected.collection.teacher_name}</p></div>}
      {selected?.type === 'legacy' && (board ? <Suspense fallback={<Spin />}><StoryBoard storyId={selected.award.story} studentId={student?.id} /></Suspense> : <div className="story-award-detail"><StoryBadge rewardKey={selected.award.key} special={selected.award.special} /><h2>{STORY_REWARDS[selected.award.key]?.title}</h2><p>{selected.award.story_title}</p><p>{selected.award.note || STORY_REWARDS[selected.award.key]?.description}</p><span>{selected.award.points ? `+${selected.award.points} баллов` : 'Особая отметка учителя'}</span><Button onClick={() => setBoard(true)}>Доска почёта</Button></div>)}
    </Modal>
  </>;
}
