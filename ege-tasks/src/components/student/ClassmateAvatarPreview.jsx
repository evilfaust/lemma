import { useEffect, useState } from 'react';
import { Button, Modal, Spin, theme } from 'antd';
import { api } from '../../shared/services/pocketbase';

function usePhotoUrl(blob) {
  const [photo, setPhoto] = useState(null);
  useEffect(() => {
    if (!blob) return undefined;
    const url = URL.createObjectURL(blob);
    setPhoto({ blob, url });
    return () => URL.revokeObjectURL(url);
  }, [blob]);
  return photo?.blob === blob ? photo.url : undefined;
}

export default function ClassmateAvatarPreview({ lessonId, student, thumbnail, onClose }) {
  const { token } = theme.useToken();
  const [original, setOriginal] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const [retry, setRetry] = useState(0);
  const [broken, setBroken] = useState(false);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    setLoading(true); setError(false); setBroken(false);
    api.getLessonClassmateImage(lessonId, student.id, 'avatar', student.avatar, { signal: controller.signal, original: true })
      .then(blob => { if (active) { setOriginal(blob); setUnavailable(false); } })
      .catch(err => {
        if (!active) return;
        setError(true);
        if ([401, 403, 404].includes(err?.status)) { setUnavailable(true); setOriginal(null); }
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; controller.abort(); };
  }, [lessonId, student.id, student.avatar, retry]);

  const url = usePhotoUrl(unavailable ? null : original || thumbnail);
  return <Modal open centered footer={null} onCancel={onClose} width={480}
    title={`Аватарка · ${student.name}`} className="lc-avatar-modal">
    <div className="lc-photo-viewer" style={{ '--lc-viewer-surface': token.colorBgContainer, '--lc-viewer-muted': token.colorTextSecondary }}>
      <div className="lc-photo-frame">
        {url && !broken && <img className="lc-large-image" src={url} alt={`Аватарка: ${student.name}`} onError={() => setBroken(true)} />}
        {loading && <div className="lc-photo-loading" role="status"><Spin /><span>Загружаем фото…</span></div>}
        {!loading && (error || broken) && <div className="lc-photo-error" role="status">
          <span>{unavailable ? 'Эта аватарка больше недоступна.' : 'Не удалось загрузить фото полностью.'}</span>
          <Button type="link" onClick={() => setRetry(value => value + 1)}>Повторить</Button>
        </div>}
      </div>
    </div>
  </Modal>;
}
