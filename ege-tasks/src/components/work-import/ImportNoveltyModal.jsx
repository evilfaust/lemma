import { useEffect, useState } from 'react';
import { Alert, Card, Modal, Progress, Select, Space, Tag, Typography } from 'antd';
import { searchTasksByText } from '../../utils/taskTextSearch';

export default function ImportNoveltyModal({ rows, topics, onClose }) {
  const [items, setItems] = useState([]);
  const [status, setStatus] = useState('all');
  const [topicId, setTopicId] = useState('');
  const [error, setError] = useState('');
  const eligible = rows.filter((row) => row.mode === 'create' && row.topicId && row.task.statement_md?.trim());
  const missingTopic = rows.filter((row) => row.mode === 'create' && !row.topicId).length;
  const reused = rows.filter((row) => row.mode === 'reuse').length;

  useEffect(() => {
    const controller = new AbortController();
    setItems([]);
    setError('');
    const cache = new Map();
    async function analyze() {
      for (const row of rows) {
        if (controller.signal.aborted) return;
        if (row.mode !== 'create' || !row.topicId || !row.task.statement_md?.trim()) continue;
        const key = `${row.topicId}/${row.task.statement_md.trim()}`;
        let data = cache.get(key);
        if (!data) {
          data = await searchTasksByText(row.task.statement_md, {
            topicId: row.topicId, mode: 'import_novelty', signal: controller.signal,
          });
          if (!data.semantic && data.reason !== 'no_indexed_tasks') throw new Error('Смысловой поиск недоступен. Показана проверенная часть подборки.');
          cache.set(key, data);
        }
        if (controller.signal.aborted) return;
        setItems((prev) => [...prev, { row, family: data.family_id, neighbor: data.items[0], noIndex: data.reason === 'no_indexed_tasks' }]);
      }
    }
    analyze().catch((e) => { if (!controller.signal.aborted) setError(e.message); });
    return () => controller.abort();
  }, [rows]);

  const similar = items.filter(({ neighbor }) => neighbor);
  const noIndex = items.filter((item) => item.noIndex).length;
  const topicTitles = new Map(topics.map((topic) => [topic.id, topic.title]));
  const visible = items.filter((item) => (
    (!topicId || topicId === item.row.topicId)
    && (status === 'all' || status === (item.noIndex ? 'no_index' : item.neighbor ? 'similar' : 'new'))
  ));
  const families = new Set(similar.map(({ family }) => family).filter(Boolean));
  return (
    <Modal open title="Что добавит подборка в банк" onCancel={onClose} width={760} footer={null}>
      <Space direction="vertical" style={{ width: '100%' }}>
        <Typography.Text type="secondary">
          Каждая новая задача сравнивается с условиями в выбранной теме. Отсутствие близкого соседа показывает возможное пополнение банка.
        </Typography.Text>
        {eligible.length > 0 && <Progress percent={Math.round(items.length / eligible.length * 100)} />}
        <Space wrap>
          <Tag color="blue">Близкий сосед · {similar.length}</Tag>
          <Tag color="green">Близких соседей нет · {items.length - similar.length - noIndex}</Tag>
          <Tag>Известных семейств · {families.size}</Tag>
          {noIndex > 0 && <Tag color="orange">Нет задач темы в индексе · {noIndex}</Tag>}
          <Tag>Новых строк · {eligible.length}</Tag>
          <Tag>Переиспользуется · {reused}</Tag>
          {missingTopic > 0 && <Tag color="orange">Без темы · {missingTopic}</Tag>}
        </Space>
        {error && <Alert showIcon type="warning" message={error} />}
        {!eligible.length && <Alert type="info" message="Для проверки нужны новые задачи с выбранной темой." />}
        {items.length > 0 && (
          <Space wrap>
            <Select aria-label="Тема результата" value={topicId} onChange={setTopicId} showSearch optionFilterProp="label"
              style={{ minWidth: 200 }}
              options={[{ value: '', label: 'Все темы' }, ...[...new Set(eligible.map((row) => row.topicId))]
                .map((id) => ({ value: id, label: topicTitles.get(id) || id }))]} />
            <Select aria-label="Результат сравнения" value={status} onChange={setStatus}
              options={[
                { value: 'all', label: 'Все результаты' }, { value: 'new', label: 'Без близких соседей' },
                { value: 'similar', label: 'С близкими соседями' }, { value: 'no_index', label: 'Без индекса темы' },
              ]} />
            <Typography.Text type="secondary">Показано · {visible.length} из {items.length} проверенных</Typography.Text>
          </Space>
        )}
        {items.length > 0 && !visible.length && <Typography.Text>Под выбранные фильтры пока ничего не попало.</Typography.Text>}
        {visible.map(({ row, neighbor, family, noIndex: noTopicIndex }) => (
          <Card key={row.key} size="small" title={`Вариант ${row.variantNumber}, №${row.task.number || row.position + 1}`}>
            <Typography.Text type="secondary">{topicTitles.get(row.topicId) || row.topicId}</Typography.Text>
            <Typography.Paragraph ellipsis={{ rows: 2 }}>{row.task.statement_md}</Typography.Paragraph>
            {neighbor ? (
              <>
                <Typography.Text>{family ? 'Известное семейство' : 'Близкий сосед'} · {neighbor.code || neighbor.task_id}</Typography.Text>
                <Typography.Paragraph type="secondary" ellipsis={{ rows: 2, expandable: true }}>{neighbor.statement}</Typography.Paragraph>
              </>
            ) : noTopicIndex ? <Tag>В теме пока нет проиндексированных задач</Tag> : <Tag color="green">Возможный новый шаблон</Tag>}
          </Card>
        ))}
      </Space>
    </Modal>
  );
}
