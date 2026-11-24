import { useEffect, useState } from 'react';
import { Alert, Button, Modal, Progress, theme } from 'antd';
import { CheckCircleOutlined, LockOutlined } from '@ant-design/icons';
import { api } from '../../shared/services/pocketbase';
import { storyDate, storyError } from '../../utils/stories';
import { artifactProgress } from '../../utils/storyArtifacts';
import ArtifactImage from './ArtifactImage';

export default function StoryAwardCollection() {
  const { token } = theme.useToken();
  const [data, setData] = useState({ collections: [] }), [selected, setSelected] = useState(null);
  const [error, setError] = useState(''), [retry, setRetry] = useState(0);
  const student = api.getAuthStudent?.();
  useEffect(() => {
    setData({ collections: [] }); setSelected(null); setError('');
    if (!student?.id || typeof api.getMyStoryAwards !== 'function') return undefined;
    let active = true, generation = 0;
    function load() {
      const sequence = ++generation;
      api.getMyStoryAwards().then(value => { if (active && generation === sequence) {
        const collections = value.collections || [];
        setData({ collections }); setError('');
        setSelected(previous => {
          if (!previous) return null;
          const collection = collections.find(item => item.owner === previous.collection.owner);
          const artifact = collection?.artifacts.find(item => item.key === previous.artifact.key);
          return artifact ? { collection, artifact } : null;
        });
      } })
        .catch(e => { if (active && generation === sequence) setError(storyError(e)); });
    }
    load(); window.addEventListener('focus', load);
    return () => { active = false; window.removeEventListener('focus', load); };
  }, [student?.id, retry]);
  const palette = { '--artifact-surface': token.colorBgContainer, '--artifact-border': token.colorBorderSecondary, '--artifact-ink': token.colorText,
    '--artifact-muted': token.colorTextSecondary, '--artifact-soft': token.colorFillAlter, '--artifact-accent': token.colorPrimary };
  if (!student?.id) return null;
  return <>
    {error && <Alert type="info" message="Не удалось загрузить коллекцию сторис" description={error} action={<Button onClick={() => setRetry(n => n + 1)}>Повторить</Button>} />}
    {data.collections.map(collection => {
      const { next, remaining, percent } = artifactProgress(collection), received = collection.artifacts.filter(a => a.unlocked).length;
      return <section key={collection.owner} className="artifact-collection" style={palette}>
        <header className="artifact-collection-header"><div><h2>Артефакты</h2><p>{collection.teacher_name} · Получено {received} из {collection.artifacts.length}</p></div><div className="artifact-total">{collection.points} <small>баллов</small></div></header>
        <div className="artifact-progress">
          <p>{next ? <>До «{next.title}» — <strong>{remaining} баллов</strong></> : 'Все артефакты коллекции открыты'}.</p>
          <Progress percent={Math.round(percent)} showInfo={false} aria-label={next ? `Прогресс до артефакта ${next.title}` : 'Коллекция собрана'} />
          <small>Баллы за ответы и принятые решения накапливаются между месяцами.</small>
        </div>
        <div className="artifact-grid">{collection.artifacts.map(artifact => <button type="button" key={artifact.key} className={`artifact-card${artifact.unlocked ? ' artifact-card--unlocked' : ' artifact-card--locked'}`}
          onClick={() => { setSelected({ artifact, collection }); }}>
          <ArtifactImage artifact={artifact} decorative /><span className="artifact-card-status">{artifact.unlocked ? <><CheckCircleOutlined aria-hidden="true" /> Получено</> : <><LockOutlined aria-hidden="true" /> Впереди</>}</span>
          <b>{artifact.title}</b><small>{artifact.unlocked ? 'Рассмотреть артефакт' : `${artifact.threshold} баллов · ещё ${Math.max(0, artifact.threshold - collection.points)}`}</small>
        </button>)}</div>
      </section>;
    })}
    <Modal open={Boolean(selected)} title={selected?.artifact.title} footer={null} onCancel={() => setSelected(null)} destroyOnHidden>
      {selected && <div className={`artifact-detail${selected.artifact.unlocked ? '' : ' artifact-detail--locked'}`}><ArtifactImage artifact={selected.artifact} /><h2>{selected.artifact.title}</h2><p>{selected.artifact.description}</p>
        <small>{selected.artifact.unlocked ? `Получено ${new Date(storyDate(selected.artifact.awarded_at)).toLocaleDateString('ru-RU', { timeZone:'Europe/Moscow' })}` : `Откроется на ${selected.artifact.threshold} баллах. Осталось ${Math.max(0, selected.artifact.threshold - selected.collection.points)}.`}</small><p>{selected.collection.teacher_name}</p></div>}
    </Modal>
  </>;
}
