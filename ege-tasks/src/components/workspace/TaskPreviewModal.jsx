import { useEffect, useState } from 'react';
import { Divider, Empty, Modal, Spin, Tag, Typography } from 'antd';
import { api } from '../../services/pocketbase';
import MathRenderer from '../MathRenderer';
import TaskStatementRenderer from '../TaskStatementRenderer';

const { Text } = Typography;

export default function TaskPreviewModal({ taskId, open, onClose, renderActions }) {
  const [preview, setPreview] = useState(null);

  useEffect(() => {
    setPreview(null);
    if (!open || !taskId) return;
    let active = true;
    Promise.all([api.getTask(taskId), api.getTaskImages(taskId)])
      .then(([task, images]) => { if (active) setPreview({ taskId, task, images }); })
      .catch(() => { if (active) setPreview({ taskId, task: null }); });
    return () => { active = false; };
  }, [open, taskId]);

  const current = preview?.taskId === taskId ? preview : null;
  const task = current?.task;
  const imageUrl = task ? api.getTaskImageUrl(task) : '';

  return (
    <Modal
      open={open}
      onCancel={onClose}
      footer={task && renderActions ? renderActions(task) : null}
      width={720}
      title={task ? `Задача в Лемме${task.code ? ` · ${task.code}` : ''}` : 'Задача в Лемме'}
    >
      {taskId && !current ? (
        <div style={{ textAlign: 'center', padding: 32 }}><Spin /></div>
      ) : !task ? (
        <Empty description="Не удалось загрузить задачу" />
      ) : (
        <div className="task-preview">
          {task.sdamgia_id && <Tag color="blue" style={{ marginBottom: 8 }}>решу id {task.sdamgia_id}</Tag>}
          <TaskStatementRenderer text={task.statement_md} images={current.images?.condition} />
          {imageUrl && <img src={imageUrl} alt="Рисунок к условию" style={{ display: 'block', maxWidth: '100%', marginTop: 8 }} />}
          {task.answer && (
            <div style={{ marginTop: 12 }}>
              <Text strong>Ответ:</Text> <MathRenderer text={task.answer} />
            </div>
          )}
          {task.solution_md?.trim() && (
            <>
              <Divider orientation="left" style={{ margin: '12px 0' }}>Решение</Divider>
              <TaskStatementRenderer text={task.solution_md} images={current.images?.solution} />
            </>
          )}
        </div>
      )}
    </Modal>
  );
}
