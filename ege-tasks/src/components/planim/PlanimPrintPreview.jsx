import { useEffect, useMemo, useState } from 'react';
import { Checkbox, InputNumber, Modal, Space } from 'antd';
import { planimPrintFrame } from '../../utils/planim';

export default function PlanimPrintPreview({ open, onClose, scene, grid, initialColor }) {
  const [width, setWidth] = useState(80);
  const [height, setHeight] = useState(60);
  const [color, setColor] = useState(!!initialColor);
  useEffect(() => { if (open) setColor(!!initialColor); }, [open, initialColor]);
  const frame = useMemo(() => open ? planimPrintFrame(scene, { widthMm: width || 80, heightMm: height || 60, letterMm: 3.2, grid, color }) : null, [open, scene, width, height, grid, color]);
  return <Modal open={open} onCancel={onClose} title="Чертёж на бумаге" footer={null} width={800} destroyOnHidden>
    <Space wrap style={{ marginBottom: 16 }}>
      <label>Ширина, мм <InputNumber aria-label="Ширина на бумаге, мм" min={25} max={180} value={width} onChange={setWidth} /></label>
      <label>Высота, мм <InputNumber aria-label="Высота на бумаге, мм" min={20} max={220} value={height} onChange={setHeight} /></label>
      <Checkbox checked={color} onChange={(e) => setColor(e.target.checked)}>Цветной</Checkbox>
    </Space>
    <div className="planim-paper-preview" aria-label="Предпросмотр печати" dangerouslySetInnerHTML={{ __html: frame?.svg || '' }} />
    <p className="stereo-cmd-help">Размер блока — {width || 80} × {height || 60} мм, высота букв — 3,2 мм. Используется тот же движок, что и на печатных листах задач.</p>
  </Modal>;
}
