import { useEffect, useState } from 'react';
import { Alert, Button, Empty, Spin, Tabs, Tag, Typography } from 'antd';
import { api } from '../../services/pocketbase';
import MathRenderer from '../MathRenderer';

const LEVEL_COLORS = { 1: 'green', 2: 'orange', 3: 'red', 4: 'purple', 5: 'cyan' };
const LEVEL_LABELS = { 1: 'Базовый', 2: 'Средний', 3: 'Повышенный', 4: 'Высокий', 5: 'Олимпиадный' };

/** Варианты работы с условиями и ответами: читаются, когда открыли вкладку. */
export default function WorkVariantsPreview({ workId }) {
  const [variants, setVariants] = useState(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setFailed(false);
    api.getVariantsByWork(workId, { strict: true })
      .then((list) => { if (active) setVariants(list || []); })
      .catch((err) => {
        console.error('Error loading variants:', err);
        if (active) setFailed(true);
      });
    return () => { active = false; };
  }, [workId, attempt]);

  if (failed) {
    return (
      <Alert type="error" showIcon message="Не удалось загрузить варианты"
        action={<Button size="small" onClick={() => setAttempt(n => n + 1)}>Повторить</Button>} />
    );
  }
  if (!variants) return <div style={{ textAlign: 'center', padding: 24 }}><Spin /></div>;
  if (!variants.length) return <Empty description="Нет вариантов" />;

  return (
    <Tabs
      size="small"
      type="card"
      items={variants.map((variant, idx) => ({
        key: variant.id,
        label: `Вариант ${variant.number || idx + 1}`,
        children: (
          <div className="wm-variant-preview">
            {(variant.expand?.tasks || []).map((task, tIdx) => {
              const taskImageUrl = api.getTaskImageUrl(task);
              return (
                <div key={task.id} className="wm-variant-task">
                  <div className="wm-variant-task-num">{tIdx + 1}</div>
                  <div className="wm-variant-task-content">
                    <div style={{ display: 'flex', gap: 6, marginBottom: 4, flexWrap: 'wrap' }}>
                      {task.code && <Tag style={{ margin: 0 }}>{task.code}</Tag>}
                      {task.difficulty && (
                        <Tag style={{ margin: 0 }} color={LEVEL_COLORS[task.difficulty] || 'default'}>
                          {LEVEL_LABELS[task.difficulty] || `Ур.${task.difficulty}`}
                        </Tag>
                      )}
                    </div>
                    <MathRenderer text={task.statement_md} />
                    {taskImageUrl && (
                      <div className="wm-variant-task-image"><img src={taskImageUrl} alt="" /></div>
                    )}
                    <div className="wm-variant-task-answer">
                      <Typography.Text type="secondary">Ответ: </Typography.Text>
                      <MathRenderer text={task.answer} />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ),
      }))}
    />
  );
}
