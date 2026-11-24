import { useEffect, useState } from 'react';
import { Alert, App, Button, Drawer, Form, Input, InputNumber, Switch } from 'antd';
import { api } from '../../../shared/services/pocketbase';
import { storyError } from '../../../utils/stories';
import { validateArtifactImage } from '../../../utils/storyArtifacts';
import ArtifactImage from '../../stories/ArtifactImage';

export default function ArtifactEditor({ artifact, onClose, onSaved }) {
  const { modal } = App.useApp();
  const [values, setValues] = useState({ title: artifact?.title || '', description: artifact?.description || '', threshold: artifact?.threshold || 30, active: artifact?.active ?? true });
  const [file, setFile] = useState(null), [preview, setPreview] = useState(''), [removeImage, setRemoveImage] = useState(false);
  const [dirty, setDirty] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const set = (field, value) => { setValues(old => ({ ...old, [field]: value })); setDirty(true); };
  useEffect(() => { if (!file) { setPreview(''); return undefined; } const url = URL.createObjectURL(file); setPreview(url); return () => URL.revokeObjectURL(url); }, [file]);
  function close() {
    if (busy) return;
    if (dirty) modal.confirm({ title: 'Закрыть без сохранения?', content: 'Правки артефакта ещё не сохранены.', okText: 'Закрыть', cancelText: 'Остаться', onOk: onClose }); else onClose();
  }
  async function save() {
    if (busy) return;
    if (!values.title.trim()) { setError('Укажите название артефакта'); return; }
    if (!Number.isInteger(values.threshold) || values.threshold < 1 || values.threshold > 1000000) { setError('Порог — целое число от 1 до 1 000 000 баллов'); return; }
    if (!artifact && !file) { setError('Добавьте изображение артефакта'); return; }
    setBusy(true); setError('');
    try { await api.saveStoryArtifact({ ...values, id: artifact?.id || '', revision: artifact?.revision || 0, remove_image: removeImage }, file); setDirty(false); await onSaved(); }
    catch (e) { setError(storyError(e)); } finally { setBusy(false); }
  }
  return <Drawer open width={760} title={artifact ? 'Редактировать артефакт' : 'Новый артефакт'} onClose={close} maskClosable={!busy} keyboard={!busy}
    footer={<div className="artifact-editor-actions"><Button onClick={close} disabled={busy}>Отмена</Button><Button type="primary" loading={busy} onClick={save}>Сохранить артефакт</Button></div>}>
    {error && <Alert role="alert" type="error" showIcon message={error} style={{ marginBottom:16 }} />}
    <p>Изменения действуют только в вашей коллекции. Ученики получают предмет автоматически, накопив нужное число баллов.</p>
    <div className="artifact-editor-layout"><Form layout="vertical" disabled={busy}>
      <Form.Item label="Название" htmlFor="artifact-title" required><Input id="artifact-title" autoFocus value={values.title} maxLength={120} onChange={e => set('title', e.target.value)} /></Form.Item>
      <Form.Item label="Легенда" htmlFor="artifact-description"><Input.TextArea id="artifact-description" value={values.description} maxLength={2000} autoSize={{ minRows:3, maxRows:8 }} onChange={e => set('description', e.target.value)} /></Form.Item>
      <Form.Item label="Порог открытия · баллы" htmlFor="artifact-threshold" required><InputNumber id="artifact-threshold" value={values.threshold} min={1} max={1000000} precision={0} onChange={value => set('threshold', value)} style={{ width:'100%' }} /></Form.Item>
      <Form.Item label="Изображение" htmlFor="artifact-file" extra="JPG, PNG или WebP · до 4 МБ. Лучше квадратное изображение."><input id="artifact-file" type="file" disabled={busy} accept="image/jpeg,image/png,image/webp" onChange={e => {
        const next = e.target.files[0]; e.target.value = ''; if (!next) return;
        const issue = validateArtifactImage(next); if (issue) { setError(issue); return; }
        setError(''); setFile(next); setDirty(true); setRemoveImage(false);
      }} />{file && <p>{file.name}</p>}
      {artifact?.builtin_key && (artifact.image || file) && <Button disabled={busy} onClick={() => { setFile(null); setRemoveImage(true); setDirty(true); }}>Вернуть исходную иллюстрацию</Button>}
      </Form.Item>
      <Form.Item label="Доступен для получения" extra="Выключенный предмет скрыт из будущих наград. Уже полученные экземпляры сохраняются."><Switch aria-label="Доступен для получения" checked={values.active} disabled={busy} onChange={value => set('active', value)} /></Form.Item>
    </Form><aside className="artifact-editor-preview">{preview ? <img src={preview} alt="Новое изображение артефакта" /> : artifact ? <ArtifactImage artifact={{ ...artifact, ...values, image: removeImage ? '' : artifact.image }} /> : <div className="artifact-image"><span className="artifact-image-status">Добавьте изображение</span></div>}<h3>{values.title || 'Название артефакта'}</h3><p>{values.description}</p><p>{values.threshold || 0} баллов</p></aside></div>
  </Drawer>;
}
