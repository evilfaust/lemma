import { useEffect, useRef, useState } from 'react';
import { Alert, Button, Card, Empty, Space, Select, Tag, Typography, App } from 'antd';
import { api } from '../../services/pocketbase';
import { topicContextOptions } from '../../utils/taskBank';
import { topicOptionLabel } from '../shared/topicSelect';
import TaskEditModal from '../TaskEditModal';

export default function TopicAuditTab({ topics, subtopics, tags, sources, years, canEdit, onSaved }) {
  const { message } = App.useApp();
  const [context, setContext] = useState(null);
  const [topicId, setTopicId] = useState(null);
  const [subtopicId, setSubtopicId] = useState(null);
  const [kind, setKind] = useState('all');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [editing, setEditing] = useState(null);
  const request = useRef(null);
  useEffect(() => () => request.current?.abort(), []);

  const scan = async (offset) => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setError('');
    try {
      const result = await api.getTopicAudit(topicId, offset, { subtopicId, kind, signal: controller.signal });
      if (!controller.signal.aborted) setData({ ...result, offset });
    } catch (e) {
      if (!controller.signal.aborted) setError(e.message);
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  };
  const open = async (id) => {
    const task = await api.getTask(id);
    if (task) setEditing(task);
    else message.warning('Задача недоступна');
  };
  const topicTitle = (id) => topics.find((topic) => topic.id === id)?.title || id;
  const subtopicName = (id) => subtopics.find((subtopic) => subtopic.id === id)?.name || id;
  const clear = () => { setData(null); setError(''); };
  const activeTopics = topics.filter((topic) => !topic.archived);
  const contextOptions = topicContextOptions(activeTopics);
  const visibleTopics = activeTopics.filter((topic) => (topic.exam_type || '') === context);
  const canScan = visibleTopics.some((topic) => topic.id === topicId);
  return (
    <Space direction="vertical" style={{ width: '100%' }}>
      <Space wrap>
        <Select aria-label="Контекст" placeholder="Выберите контекст" showSearch optionFilterProp="label"
          style={{ width: 215 }} value={context ?? undefined} disabled={loading}
          options={contextOptions}
          onChange={(value) => { setContext(value); setTopicId(null); setSubtopicId(null); clear(); }} />
        <Select aria-label="Тема для проверки" placeholder={context === null ? 'Сначала выберите контекст' : 'Выберите тему'}
          showSearch optionFilterProp="label" style={{ width: 285 }} value={topicId ?? undefined}
          disabled={context === null || loading}
          options={visibleTopics.map((topic) => ({
            value: topic.id, label: topicOptionLabel(topic),
          }))}
          onChange={(id) => { setTopicId(id); setSubtopicId(null); clear(); }} />
        <Select aria-label="Подтема для проверки" placeholder="Все подтемы" value={subtopicId}
          disabled={!topicId || loading} allowClear showSearch optionFilterProp="label" style={{ width: 210 }}
          options={subtopics.filter((item) => item.topic === topicId).map((item) => ({ value: item.id, label: item.name }))}
          onChange={(id) => { setSubtopicId(id ?? null); clear(); }} />
        <Select aria-label="Тип подсказок" value={kind} disabled={loading}
          options={[{ value: 'all', label: 'Все подсказки' }, { value: 'topic', label: 'Только темы' }, { value: 'subtopic', label: 'Только подтемы' }]}
          onChange={(value) => { setKind(value); clear(); }} />
        <Button type="primary" disabled={!canScan} loading={loading} onClick={() => scan(0)}>Проверить разметку</Button>
        {data?.offset > 0 && <Button disabled={loading} onClick={() => scan(Math.max(0, data.offset - 20))}>Предыдущие задачи</Button>}
        {data?.next_offset != null && (
          <Button disabled={loading} onClick={() => scan(data.next_offset)}>Следующие 20 задач</Button>
        )}
      </Space>
      <Typography.Text type="secondary">
        Подсказка появляется, когда большинство ближайших соседей согласны по теме или подтеме.
        Ближайшие задачи подбираются в том же контексте.
      </Typography.Text>
      {error && <Alert type="warning" showIcon message={error} />}
      {data?.checked > 0 && <Typography.Text>Проверены задачи {data.offset + 1}–{data.offset + data.checked}</Typography.Text>}
      {data?.items.length === 0 && <Empty description="На этой странице подсказок нет" />}
      {data?.items.map((item) => (
        <Card key={item.id} size="small" title={item.code || item.id}
          extra={canEdit && <Button size="small" onClick={() => open(item.id)}>Открыть редактор</Button>}>
          <Typography.Paragraph>{item.preview}</Typography.Paragraph>
          <div><Typography.Text type="secondary">
            Сейчас · {topicTitle(topicId)}{item.current_subtopics?.length > 0 && ` / ${item.current_subtopics.map(subtopicName).join(', ')}`}
          </Typography.Text></div>
          <Space wrap>
            <Typography.Text>Предложение</Typography.Text>
            <Tag color="blue">{topicTitle(item.suggested_topic)}</Tag>
            {item.suggested_subtopic && <Tag color="cyan">{subtopicName(item.suggested_subtopic)}</Tag>}
          </Space>
          <div><Typography.Text type="secondary">{item.votes} из {item.considered} близких задач поддерживают предложение</Typography.Text></div>
          <ul>
            {item.neighbors.map((neighbor) => <li key={neighbor.task_id}>{neighbor.code} · {neighbor.statement}</li>)}
          </ul>
        </Card>
      ))}
      {editing && (
        <TaskEditModal task={editing} visible onClose={() => setEditing(null)}
          allTopics={topics} allSubtopics={subtopics} allTags={tags} allSources={sources} allYears={years}
          onSave={async (id, payload) => {
            const saved = await api.updateTask(id, payload);
            setData(null);
            setEditing(null);
            onSaved?.();
            return saved;
          }} />
      )}
    </Space>
  );
}
