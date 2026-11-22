import { useEffect, useState } from 'react';
import { Alert, Modal, Spin, Table } from 'antd';
import { api } from '../../../shared/services/pocketbase';
import { dailyDate, dailyError } from '../../../utils/dailyTests';
export default function DailyHistoryEvent({ id, tasks, onClose }) {
  const [data, setData] = useState(null), [error, setError] = useState('');
  useEffect(() => { let active = true; setData(null);setError('');api.getDailyHistoryEvent(id).then(r => { if (active) setData(r); }).catch(e => { if (active) setError(dailyError(e)); });return () => { active = false; }; }, [id]);
  const state = value => ({ assigned: 'Назначен', started: 'Начат', submitted: 'Сдан' })[value] || 'Не зафиксировано';
  const score = value => value.state !== 'submitted' ? 'Не сдано' : value.grading_state === 'graded' ? `${value.score}/${value.max_score}` : 'Ожидает проверки';
  const rows = data ? tasks.map(t => ({ key: t.key, number: t.number, before: data.before.responses?.[t.key], after: data.after.responses?.[t.key],
    beforeScore: data.before.results?.find(r => r.key === t.key)?.score, afterScore: data.after.results?.find(r => r.key === t.key)?.score })).filter(r => r.before !== r.after || r.beforeScore !== r.afterScore) : [];
  return <Modal open title="Сохранённое изменение результата" onCancel={onClose} footer={null} width={900}>
    {error ? <Alert type="error" message={error} /> : !data ? <Spin /> : <>
      <p>{dailyDate(data.event.at)} · {data.event.actor_name} · {data.event.reason || 'Действие ученика'}</p>
      <p>Состояние: {state(data.before.state)} → {state(data.after.state)}. Итог: {score(data.before)} → {score(data.after)}.</p>
      <Table rowKey="key" size="small" pagination={false} dataSource={rows} columns={[{ title: 'Задание', dataIndex: 'number' },
        { title: 'Ответ до', dataIndex: 'before', render: v => v === undefined ? 'Не записан' : v || 'Пусто' }, { title: 'Ответ после', dataIndex: 'after', render: v => v === undefined ? 'Не записан' : v || 'Пусто' },
        { title: 'Балл до', dataIndex: 'beforeScore', render: v => v ?? 'Не уточнён' }, { title: 'Балл после', dataIndex: 'afterScore', render: v => v ?? 'Не уточнён' }]} locale={{ emptyText: 'Ответы и баллы заданий этим действием не менялись' }} />
    </>}
  </Modal>;
}
