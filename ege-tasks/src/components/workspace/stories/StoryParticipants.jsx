import { useState } from 'react';
import { Alert, Button, Drawer, Form, Input, InputNumber, Select, Table } from 'antd';
import { api } from '../../../shared/services/pocketbase';
import { storyError } from '../../../utils/stories';
import { SectionCard } from '../ui';
import ArtifactImage from '../../stories/ArtifactImage';

export default function StoryParticipants({ participants = [], artifacts = [], onSaved }) {
  const [query, setQuery] = useState(''), [group, setGroup] = useState(''), [edit, setEdit] = useState(null), [points, setPoints] = useState(0), [overrides, setOverrides] = useState({}), [note, setNote] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const groups = [...new Map(participants.flatMap(p => p.groups).map(g => [g.id, g])).values()];
  const open = p => { setEdit(p); setPoints(p.points); setOverrides(p.artifact_overrides || {}); setNote(''); setError(''); };
  async function save() {
    setBusy(true); setError('');
    try { await api.saveStoryParticipant({ student: edit.id, revision: edit.revision, expected_points: edit.points, points, artifact_overrides: overrides, note }); await onSaved(); setEdit(null); }
    catch (e) { setError(storyError(e)); } finally { setBusy(false); }
  }
  return <SectionCard title="Рейтинг участников" meta={`${participants.length}`} extra={<div className="stories-reply-filters"><Input aria-label="Найти участника" placeholder="Имя ученика" value={query} onChange={e => setQuery(e.target.value)} /><Select aria-label="Группа рейтинга" value={group} onChange={setGroup} options={[{ value: '', label: 'Все группы' }, ...groups.map(g => ({ value: g.id, label: g.name }))]} /></div>}>
    <p className="stories-muted">Общие баллы и артефакты за всё время. Ученики видят рейтинг своих разрешённых групп.</p>
    <Table rowKey="id" scroll={{ x: 650 }} dataSource={participants.filter(p => p.name.toLocaleLowerCase('ru').includes(query.trim().toLocaleLowerCase('ru')) && (!group || p.groups.some(g => g.id === group)))} locale={{ emptyText: 'Участников пока нет' }} columns={[
      { title: 'Место', dataIndex: 'rank', width: 75 }, { title: 'Ученик', render: (_, p) => <><b>{p.name}</b><div className="stories-muted">{p.groups.map(g => g.name).join(', ') || 'История участия'}</div></> },
      { title: 'Баллы', dataIndex: 'points', sorter: (a, b) => a.points - b.points },
      { title: 'Артефакты', render: (_, p) => <div className="stories-participant-artifacts"><span>{p.artifacts.length}</span>{p.artifacts.map(a => <span key={a.key} title={a.title}><ArtifactImage artifact={a} /></span>)}</div> },
      { title: '', render: (_, p) => <Button onClick={() => open(p)}>Управлять</Button> },
    ]} />
    <Drawer open={Boolean(edit)} title={edit ? `Награды · ${edit.name}` : 'Награды'} width={580} onClose={() => { if (!busy) setEdit(null); }} maskClosable={!busy} keyboard={!busy} footer={<Button type="primary" loading={busy} disabled={!note.trim() || !Number.isInteger(points)} onClick={save}>Сохранить награды</Button>} destroyOnHidden>
      {error && <Alert type="error" showIcon message={error} />}
      {edit && <Form layout="vertical" disabled={busy}>
        <Form.Item label="Всего баллов" htmlFor="participant-points" extra={`За ответы: ${edit.automatic_points}. Ручная поправка после сохранения: ${Number.isInteger(points) ? points - edit.automatic_points : '—'}. Новые ответы продолжат приносить баллы.`}><InputNumber id="participant-points" min={0} max={1000000} precision={0} value={points} onChange={setPoints} /> <Button onClick={() => setPoints(edit.automatic_points)}>По ответам</Button></Form.Item>
        <Form.Item label="Причина изменения" htmlFor="participant-note" required><Input.TextArea id="participant-note" value={note} maxLength={500} onChange={e => setNote(e.target.value)} placeholder="За что начислены баллы или изменены артефакты" /></Form.Item>
        <p className="stories-muted">«По баллам» возвращает автоматическое открытие. Ручная выдача и отзыв сохраняются при следующих проверках ответов.</p>
        {artifacts.map(a => <div className="stories-participant-override" key={a.key}><ArtifactImage artifact={a} /><div><b>{a.title}</b><small>{a.threshold} баллов{!a.active ? ' · скрыт в каталоге' : ''}</small></div><Select aria-label={`Назначение: ${a.title}`} value={overrides[a.key] || 'auto'} onChange={value => setOverrides(old => { const next = { ...old }; if (value === 'auto') delete next[a.key]; else next[a.key] = value; return next; })} options={[{ value: 'auto', label: 'По баллам' }, { value: 'granted', label: 'Выдать' }, { value: 'revoked', label: 'Отозвать' }]} /></div>)}
      </Form>}
    </Drawer>
  </SectionCard>;
}
