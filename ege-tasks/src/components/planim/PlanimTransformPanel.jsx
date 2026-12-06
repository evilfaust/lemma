import { useState } from 'react';
import { Button, Checkbox, InputNumber, Select, Space } from 'antd';
import { prettyName, POINT_COLORS } from '../../utils/planim';
import { selectionClosure } from '../../utils/planim/transform';

export default function PlanimTransformPanel({ scene, model, ids, onApply, onClose, onStyle, onDelete }) {
  const [kind, setKind] = useState('translate');
  const [values, setValues] = useState({ dx: 2, dy: 0, angle: 90, cx: 0, cy: 0 });
  const [copy, setCopy] = useState(false);
  const [dependents, setDependents] = useState(true);
  const [axis, setAxis] = useState(model.pointOrder.slice(0, 2));
  const [error, setError] = useState('');
  const count = selectionClosure(scene, ids, dependents).length;
  const field = (key, label) => <label className="planim-property" key={key}><span>{label}</span><InputNumber aria-label={label} value={values[key]} onChange={(v) => { setValues((prev) => ({ ...prev, [key]: v })); setError(''); }} /></label>;
  const apply = () => {
    const result = onApply({ kind, ...values, axis, copy, dependents });
    setError(result?.error || '');
  };
  return <section className="planim-properties" aria-label="Преобразование объектов">
    <strong>Выбрано объектов: {ids.length}</strong>
    <div className="stereo-cmd-help">С опорными точками и построениями: {count}. Сохранённые связи участвуют в преобразовании.</div>
    <label className="planim-property"><span>Преобразование</span><Select aria-label="Вид преобразования" value={kind} onChange={(k) => { setKind(k); setError(''); }} options={[{ value: 'translate', label: 'Перенос' }, { value: 'rotate', label: 'Поворот' }, { value: 'reflect', label: 'Отражение относительно прямой' }]} /></label>
    {kind === 'translate' && <div className="planim-property-row">{field('dx', 'Сдвиг X')}{field('dy', 'Сдвиг Y')}</div>}
    {kind === 'rotate' && <>{field('angle', 'Угол поворота, °')}<div className="planim-property-row">{field('cx', 'Центр поворота X')}{field('cy', 'Центр поворота Y')}</div></>}
    {kind === 'reflect' && <div className="planim-property-row">{[0, 1].map((i) => <label key={i} className="planim-property"><span>Точка оси {i + 1}</span><Select aria-label={`Точка оси ${i + 1}`} value={axis[i]} options={model.pointOrder.map((n) => ({ value: n, label: prettyName(n) }))} onChange={(n) => setAxis((prev) => prev.map((v, k) => i === k ? n : v))} /></label>)}</div>}
    <Checkbox checked={copy} onChange={(e) => setCopy(e.target.checked)}>Создать копию</Checkbox>
    <Checkbox checked={dependents} onChange={(e) => setDependents(e.target.checked)}>Включить зависимые построения внутри группы</Checkbox>
    {error && <div className="stereo-cmd-error" role="alert">{error}</div>}
    <Button type="primary" onClick={apply}>{copy ? 'Создать преобразованную копию' : 'Применить преобразование'}</Button>
    <div className="planim-property-section"><strong>Оформление выбранного</strong><Space wrap>
      <Button size="small" onClick={() => onStyle({ hidden: true })}>Скрыть выбранное</Button>
      <Button size="small" onClick={() => onStyle({ hidden: false })}>Показать выбранное</Button>
      <Button size="small" onClick={() => onStyle({ dash: true })}>Пунктир</Button>
      <Button size="small" onClick={() => onStyle({ dash: false })}>Сплошная</Button>
    </Space><Select aria-label="Цвет выбранных объектов" placeholder="Цвет выбранного" options={[{ value: '', label: 'По умолчанию' }, ...POINT_COLORS.map((c) => ({ value: c.key, label: c.label }))]} onChange={(color) => onStyle({ color })} /></div>
    <Button danger onClick={onDelete}>Удалить выбранное</Button>
    <Button onClick={onClose}>Завершить выбор группы</Button>
  </section>;
}
