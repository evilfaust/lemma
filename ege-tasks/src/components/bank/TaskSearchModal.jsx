import { useEffect, useRef, useState } from 'react';
import { Alert, Button, Card, Empty, Input, Modal, Segmented, Space, Tag, Typography } from 'antd';
import MathRenderer from '../MathRenderer';
import TaskBasketButton from '../task-basket/TaskBasketButton';
import TaskPreviewModal from '../workspace/TaskPreviewModal';
import { searchTasksByText } from '../../utils/taskTextSearch';

export default function TaskSearchModal({ onClose, allowBasket, onEditTask }) {
  const [mode, setMode] = useState('condition');
  const [query, setQuery] = useState('');
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [previewId, setPreviewId] = useState(null);
  const request = useRef(null);
  useEffect(() => () => request.current?.abort(), []);

  const run = async (value) => {
    if (!value.trim()) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setError('');
    setResult(null);
    try {
      const data = await searchTasksByText(value.trim(), { mode, signal: controller.signal });
      if (!controller.signal.aborted) setResult(data);
    } catch (e) {
      if (!controller.signal.aborted) setError(e.message);
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  };

  return (
    <>
      <Modal title="Поиск по банку задач" open onCancel={onClose} footer={null} width={760}>
        <Space direction="vertical" style={{ width: '100%' }}>
          <Segmented
            options={[{ label: 'По условию', value: 'condition' }, { label: 'По методу', value: 'method' }]}
            value={mode}
            onChange={(value) => {
              request.current?.abort();
              setMode(value);
              setResult(null);
              setError('');
              setLoading(false);
            }}
          />
          <Input.Search
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onSearch={run}
            placeholder={mode === 'method' ? 'Например, замена переменной' : 'Код, фрагмент условия или описание задачи'}
            enterButton="Найти"
            maxLength={8000}
            loading={loading}
            allowClear
          />
          {mode === 'method' && <Typography.Text type="secondary">Поиск по фразе в решениях и тегах.</Typography.Text>}
          {error && <Alert type="warning" showIcon message={error} />}
          {result?.reason === 'embedding_unavailable' && (
            <Alert type="info" showIcon message="Смысловой поиск недоступен. Выполнен поиск по коду и фрагменту условия." />
          )}
          {result?.items.length === 0 && <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Задачи не найдены" />}
          {result?.items.map((item) => (
            <Card
              key={item.task_id}
              size="small"
              title={item.code || 'Задача'}
              extra={item.match === 'semantic' && <Tag color="blue">По смыслу</Tag>}
            >
              <MathRenderer text={item.statement} />
              <Space wrap style={{ marginTop: 8 }}>
                <Button size="small" onClick={() => setPreviewId(item.task_id)}>Открыть</Button>
                {allowBasket && (
                  <TaskBasketButton task={{ id: item.task_id, code: item.code }} size="small" label={item.code || item.task_id} />
                )}
              </Space>
            </Card>
          ))}
        </Space>
      </Modal>
      <TaskPreviewModal
        open={!!previewId}
        taskId={previewId}
        onClose={() => setPreviewId(null)}
        renderActions={allowBasket || onEditTask ? (task) => (
          <Space wrap>
            {allowBasket && <TaskBasketButton task={task} label={task.code || task.id} />}
            {onEditTask && <Button onClick={() => onEditTask(task)}>Редактировать</Button>}
          </Space>
        ) : undefined}
      />
    </>
  );
}
