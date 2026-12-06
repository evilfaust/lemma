import { Button, Checkbox, Collapse, Input, InputNumber, Select, Space } from 'antd';
import { DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import { formatPlotCoordinate } from '../../utils/coordPlot';

const numberProps = { size: 'small', style: { width: 62 } };

function CoordinatePair({ caption, x, y, onX, onY }) {
  return (
    <Space size={4}>
      <span>{caption}</span>
      <InputNumber {...numberProps} aria-label={`X ${caption.toLowerCase()}`} value={x} onChange={(v) => onX(v ?? 0)} />
      <InputNumber {...numberProps} aria-label={`Y ${caption.toLowerCase()}`} value={y} onChange={(v) => onY(v ?? 0)} />
    </Space>
  );
}

function RemoveButton({ name, onClick }) {
  return <Button size="small" type="text" danger aria-label={name} icon={<DeleteOutlined />} onClick={onClick} />;
}

function SegmentRow({ segment, patch, onRemove, colorOptions }) {
  return (
    <Space size={8} wrap>
      <CoordinatePair caption="Начало отрезка" x={segment.x1} y={segment.y1} onX={(x1) => patch({ x1 })} onY={(y1) => patch({ y1 })} />
      <CoordinatePair caption="Конец отрезка" x={segment.x2} y={segment.y2} onX={(x2) => patch({ x2 })} onY={(y2) => patch({ y2 })} />
      <Checkbox checked={segment.dash} onChange={(e) => patch({ dash: e.target.checked })}>Пунктир</Checkbox>
      <Select aria-label="Цвет отрезка" size="small" style={{ width: 110 }} options={colorOptions} value={segment.color} onChange={(color) => patch({ color })} />
      <RemoveButton name="Удалить отрезок" onClick={onRemove} />
    </Space>
  );
}

function AngleRow({ angle, patch, onRemove, colorOptions }) {
  return (
    <Space size={8} wrap>
      <CoordinatePair caption="Первый луч" x={angle.x1} y={angle.y1} onX={(x1) => patch({ x1 })} onY={(y1) => patch({ y1 })} />
      <CoordinatePair caption="Вершина" x={angle.x} y={angle.y} onX={(x) => patch({ x })} onY={(y) => patch({ y })} />
      <CoordinatePair caption="Второй луч" x={angle.x2} y={angle.y2} onX={(x2) => patch({ x2 })} onY={(y2) => patch({ y2 })} />
      <Input size="small" style={{ width: 108 }} aria-label="Подпись угла" placeholder="Подпись угла" value={angle.label} onChange={(e) => patch({ label: e.target.value })} />
      <Select aria-label="Цвет угла" size="small" style={{ width: 110 }} options={colorOptions} value={angle.color} onChange={(color) => patch({ color })} />
      <RemoveButton name="Удалить угол" onClick={onRemove} />
    </Space>
  );
}

function TickRow({ tick, axis, patch, onRemove }) {
  const label = tick.label === formatPlotCoordinate(tick.v) ? '' : tick.label;
  return (
    <Space size={8} wrap>
      <span>Отметка на {axis}</span>
      <InputNumber {...numberProps} aria-label={`Координата отметки на ${axis}`} value={tick.v} onChange={(v) => patch({ v: v ?? 0, label })} />
      <Input size="small" style={{ width: 140 }} aria-label={`Подпись отметки на ${axis}`} placeholder={formatPlotCoordinate(tick.v)} value={label} onChange={(e) => patch({ label: e.target.value })} />
      <RemoveButton name={`Удалить отметку на ${axis}`} onClick={onRemove} />
    </Space>
  );
}

const DEFAULT_SEGMENT = { x1: 0, y1: 0, x2: 2, y2: 0, color: 'ink', dash: false };
const DEFAULT_ANGLE = { x1: 2, y1: 0, x: 0, y: 0, x2: 0, y2: 2, label: '', color: 'ink' };
const DEFAULT_TICK = { v: 2, label: '', bold: false };

export default function PlotVectorAnnotations({ extra, onChange, colorOptions }) {
  const update = (key, updater) => onChange((previous) => ({ ...previous, [key]: updater(previous[key]) }));
  const add = (key, item) => update(key, (items) => [...items, item]);
  const rowActions = (key, index) => ({
    patch: (patch) => update(key, (items) => items.map((item, i) => i === index ? { ...item, ...patch } : item)),
    onRemove: () => update(key, (items) => items.filter((_, i) => i !== index)),
  });
  const rows = (
    <Space direction="vertical" size={8}>
      {extra.segments.map((segment, i) => (
        <SegmentRow key={i} segment={segment} colorOptions={colorOptions} {...rowActions('segments', i)} />
      ))}
      {extra.angles.map((angle, i) => (
        <AngleRow key={i} angle={angle} colorOptions={colorOptions} {...rowActions('angles', i)} />
      ))}
      {extra.xticks.map((tick, i) => <TickRow key={`x${i}`} tick={tick} axis="X" {...rowActions('xticks', i)} />)}
      {extra.yticks.map((tick, i) => <TickRow key={`y${i}`} tick={tick} axis="Y" {...rowActions('yticks', i)} />)}
      <Space wrap size={4}>
        <Button size="small" icon={<PlusOutlined aria-hidden />} onClick={() => add('segments', DEFAULT_SEGMENT)}>Отрезок</Button>
        <Button size="small" icon={<PlusOutlined aria-hidden />} onClick={() => add('angles', DEFAULT_ANGLE)}>Угол</Button>
        <Button size="small" icon={<PlusOutlined aria-hidden />} onClick={() => add('xticks', DEFAULT_TICK)}>Отметка на X</Button>
        <Button size="small" icon={<PlusOutlined aria-hidden />} onClick={() => add('yticks', DEFAULT_TICK)}>Отметка на Y</Button>
      </Space>
    </Space>
  );
  const hasAnnotations = extra.segments.length || extra.angles.length || extra.xticks.length || extra.yticks.length;
  return (
    <Collapse
      size="small"
      defaultActiveKey={hasAnnotations ? ['annotations'] : []}
      items={[{ key: 'annotations', label: 'Отрезки, углы и отметки', children: rows }]}
    />
  );
}
