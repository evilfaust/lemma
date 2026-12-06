import { Alert, Button, Modal, Space, Spin, Tabs } from 'antd';
import MathRenderer from '../../MathRenderer';
import { dailyFileUrl, dailyMediaMarkdown } from '../../../utils/dailyTestMedia';

function GenerationNote({ snapshot }) {
  const { generation } = snapshot;
  if (!generation) return null;
  return generation.report.mode === 'plan'
    ? <Alert type="info" showIcon message={`Собрано по номерам, без повторов за ${generation.report.avoided_days} дней`}
      description="Проверьте задания и ответы перед публикацией. Заменить задачу — «Проверить и заменить» в расписании." />
    : <Alert type="info" showIcon message={`Подобрано из банка: ${snapshot.variants.length} вариантов, без повторов за ${generation.report.avoided_days} дней`}
      description={`Работа-образец: ${snapshot.source_title}. Для выдачи подготовлен отдельный тест с подобранными заданиями. Проверьте задания и ответы перед публикацией.`} />;
}

/** Просмотр снимка теста (учитель, с ответами). preview — ответ api.getDailyTestPreview. */
export default function DailyPreviewModal({ preview, loading, canEdit, editable, busy, onEdit, onClose }) {
  const snapshot = preview?.snapshot;
  return <Modal open={!!preview} title={preview?.test?.title || 'Варианты теста'} width={900} onCancel={onClose}
    footer={<Space>{canEdit && editable && preview?.test?.state === 'draft' && <Button type="primary" disabled={busy} onClick={() => onEdit(preview.test.id)}>Редактировать варианты</Button>}
      <Button onClick={onClose}>Закрыть</Button></Space>}>
    {snapshot && <GenerationNote snapshot={snapshot} />}
    {!loading && snapshot?.variants?.length === 0 && <Alert type="info" message="Вариант ещё не собран" description="Нажмите «Редактировать варианты», чтобы подобрать и проверить задачи этого дня." />}
    {loading ? <Spin /> : <Tabs items={(snapshot?.variants || []).map(variant => ({ key: String(variant.number), label: `Вариант ${variant.number}`,
      children: variant.tasks.map(task => <div className="edt-task" key={task.key}><b>№{task.number}</b><MathRenderer text={dailyMediaMarkdown(task.statement_md, preview?.file_token)} />
        {task.show_image && task.image && <img className="edt-task-image" src={dailyFileUrl(task.image, preview?.file_token)} alt="Чертёж к задаче" />}
        <p className="edt-muted">Ответ: {task.answer}</p></div>) }))} />}
  </Modal>;
}
