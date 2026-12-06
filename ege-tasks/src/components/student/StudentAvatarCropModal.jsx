import { useEffect, useState } from 'react';
import { Alert, Modal, Slider, Space, Spin, Typography } from 'antd';
import { avatarCrop, createStudentAvatar } from '../../utils/studentAvatarImage';

export default function StudentAvatarCropModal({ file, onCancel, onCropped }) {
  const [loaded, setLoaded] = useState(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [crop, setCrop] = useState({ zoom: 1, x: 50, y: 50 });

  useEffect(() => {
    let active = true;
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      if (!active) return;
      if (!image.naturalWidth || !image.naturalHeight) {
        setError('Не удалось открыть фото. Выбери другое изображение.');
        return;
      }
      setLoaded({ image, url });
    };
    image.onerror = () => { if (active) setError('Не удалось открыть фото. Выбери другое изображение.'); };
    image.src = url;
    return () => { active = false; URL.revokeObjectURL(url); };
  }, [file]);

  const apply = async () => {
    if (!loaded || saving) return;
    setSaving(true);
    setError('');
    try {
      onCropped(await createStudentAvatar(loaded.image, crop));
    } catch (err) {
      setError(err.message || 'Не удалось обработать фото. Попробуй ещё раз.');
    } finally {
      setSaving(false);
    }
  };

  const frame = 240;
  const area = loaded && avatarCrop(loaded.image.naturalWidth, loaded.image.naturalHeight, crop.zoom, crop.x, crop.y);
  const scale = area ? frame / area.side : 1;

  return (
    <Modal open title="Выбери кадр" width={380} onCancel={saving ? undefined : onCancel}
      onOk={apply} okText="Применить" cancelText="Отмена" confirmLoading={saving}
      cancelButtonProps={{ disabled: saving }} okButtonProps={{ disabled: !loaded || saving }}>
      <Space direction="vertical" size="middle" style={{ width: '100%' }}>
        {error && <Alert type="error" message={error} showIcon />}
        {!loaded && !error && <Spin />}
        {loaded && <>
          <div style={{ position: 'relative', width: frame, height: frame, overflow: 'hidden', margin: '0 auto', borderRadius: 12, background: '#fff' }}>
            <img src={loaded.url} alt="Предпросмотр аватара" draggable={false} style={{ position: 'absolute',
              width: loaded.image.naturalWidth * scale, height: loaded.image.naturalHeight * scale,
              maxWidth: 'none', left: -area.sx * scale, top: -area.sy * scale }} />
          </div>
          <Typography.Text type="secondary">Приблизь фото и выбери положение кадра.</Typography.Text>
          {[
            ['zoom', 'Приближение', 1, 3, 0.01],
            ['x', 'По горизонтали', 0, 100, 1],
            ['y', 'По вертикали', 0, 100, 1],
          ].map(([key, label, min, max, step]) => <div key={key}>
            <span id={`avatar-crop-${key}`}>{label}</span>
            <Slider ariaLabelledByForHandle={`avatar-crop-${key}`} min={min} max={max} step={step}
              value={crop[key]} disabled={saving} onChange={(value) => setCrop(prev => ({ ...prev, [key]: value }))} />
          </div>)}
        </>}
      </Space>
    </Modal>
  );
}
