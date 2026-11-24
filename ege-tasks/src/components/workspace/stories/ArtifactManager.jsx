import { lazy, Suspense, useState } from 'react';
import { Button, Spin, Table } from 'antd';
import { PlusOutlined } from '@ant-design/icons';
import { SectionCard } from '../ui';
import ArtifactImage from '../../stories/ArtifactImage';

const ArtifactEditor = lazy(() => import('./ArtifactEditor'));
export default function ArtifactManager({ artifacts = [], unlocks = [], onSaved }) {
  const [editing, setEditing] = useState(null);
  const byKey = new Map(artifacts.map(a => [a.key, a]));
  async function saved() { await onSaved(); setEditing(null); }
  return <>
    <SectionCard title="Артефакты" meta={`${artifacts.length}`} extra={<Button type="primary" icon={<PlusOutlined />} onClick={() => setEditing({})}>Добавить артефакт</Button>}>
      <p className="artifact-manager-summary">Баллы накапливаются за все ваши сторис и сохраняются между месяцами. При достижении порога предмет автоматически попадает в коллекцию ученика. Название, легенду, изображение и порог можно изменить; уже заслуженные награды сохранят прежний порог открытия.</p>
      <div className="artifact-manager-grid">{artifacts.map(artifact => <article key={artifact.key} className="artifact-manager-card">
        <ArtifactImage artifact={artifact} decorative /><h3>{artifact.title}</h3><p>{artifact.threshold} баллов{!artifact.active ? ' · Скрыт из будущих наград' : ''}</p>
        <Button onClick={() => setEditing(artifact)} aria-label={`Редактировать: ${artifact.title}`}>Редактировать</Button>
      </article>)}</div>
    </SectionCard>
    <SectionCard title="Полученные артефакты"><Table rowKey="id" dataSource={unlocks} scroll={{ x:500 }} locale={{ emptyText:'Ученики пока не открыли артефакты' }} columns={[
      { title:'Ученик', dataIndex:'student_name' }, { title:'Артефакт', render:(_, row) => byKey.get(row.key)?.title || row.key }, { title:'Порог при получении', dataIndex:'threshold' },
    ]} /></SectionCard>
    {editing && <Suspense fallback={<Spin />}><ArtifactEditor key={editing.id || 'new'} artifact={editing.id ? editing : null} onClose={() => setEditing(null)} onSaved={saved} /></Suspense>}
  </>;
}
