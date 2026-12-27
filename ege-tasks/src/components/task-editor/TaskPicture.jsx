import { lazy, Suspense } from 'react';
import { Button, Form, Input, Spin, Upload } from 'antd';
import { DeleteOutlined, HighlightOutlined, LinkOutlined, ScissorOutlined, UndoOutlined, UploadOutlined } from '@ant-design/icons';

const GeoGebraDrawingPanel = lazy(() => import('../GeoGebraDrawingPanel'));

/**
 * Рисунок к условию одной строкой: что сейчас прикреплено и что с этим сделать.
 * tool — раскрытый инструмент ('url' | 'drawing' | null). Открыть его — ещё не
 * правка: рисунок меняет только onChange.
 */
export default function TaskPicture({
  url, name, change, changed, had, tool, onTool, onChange, onFile, onCrop, drawing, onDrawing,
}) {
  const toggle = (next) => onTool(tool === next ? null : next);
  const state = change === 'removed' ? 'будет убран при сохранении' : url ? name : 'нет';
  return (
    <section className="task-editor-picture" aria-label="Рисунок к условию">
      <div className="task-editor-picture-row">
        {url && <img src={url} alt="Прикреплённый рисунок" />}
        <span className="task-editor-picture-name">
          <span className="task-editor-field-title">Рисунок</span>{' '}
          <span className={change === 'removed' ? 'task-editor-danger' : 'task-editor-muted'}>{state}</span>
        </span>
        <Upload accept="image/*" maxCount={1} showUploadList={false} beforeUpload={(file) => { onFile(file); return false; }}>
          <Button size="small" type="text" icon={<UploadOutlined />}>Загрузить</Button>
        </Upload>
        <Button size="small" type="text" icon={<LinkOutlined />} aria-expanded={tool === 'url'} onClick={() => toggle('url')}>По ссылке</Button>
        <Button size="small" type="text" icon={<HighlightOutlined />} aria-expanded={tool === 'drawing'} onClick={() => toggle('drawing')}>Нарисовать</Button>
        {onCrop && <Button size="small" type="text" icon={<ScissorOutlined />} onClick={onCrop}>Обрезать</Button>}
        {changed && had && <Button size="small" type="text" icon={<UndoOutlined />} onClick={() => onChange(null)}>Вернуть прежний</Button>}
        {url && <Button size="small" type="text" danger icon={<DeleteOutlined />} onClick={() => onChange(had ? 'removed' : null)}>Убрать</Button>}
      </div>
      {tool === 'url' && (
        <Form.Item name="image_url" noStyle>
          <Input placeholder="https://example.com/image.png" aria-label="Ссылка на рисунок" onChange={() => onChange('url')} />
        </Form.Item>
      )}
      {tool === 'drawing' && (
        <Suspense fallback={<Spin size="small" />}>
          <GeoGebraDrawingPanel imageDataUrl={drawing} onImageChange={onDrawing} />
        </Suspense>
      )}
    </section>
  );
}
