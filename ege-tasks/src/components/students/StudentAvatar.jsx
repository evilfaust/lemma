import { useEffect, useState } from 'react';
import { Avatar, Modal, Spin } from 'antd';
import { api } from '../../shared/services/pocketbase';
import { STUDENT_BADGES } from '../../utils/studentAvatar';
import './studentAvatar.css';

function useImagePreview(value) {
  const [preview, setPreview] = useState(null);
  useEffect(() => {
    if (!(value instanceof Blob)) return;
    const url = URL.createObjectURL(value);
    setPreview({ value, url });
    return () => URL.revokeObjectURL(url);
  }, [value]);
  return preview?.value === value ? preview?.url : undefined;
}

// Один токен PocketBase подходит для всех защищённых изображений, доступных
// текущему пользователю. В списке класса запрашиваем его один раз на весь список.
export function useStudentImageToken(requestKey) {
  const [result, setResult] = useState(null);
  useEffect(() => {
    if (!requestKey) return;
    let active = true;
    api.getStudentImageToken().then((token) => {
      if (active) setResult({ requestKey, token });
    }).catch(() => {
      if (active) setResult({ requestKey, token: '' });
    });
    return () => { active = false; };
  }, [requestKey]);
  return result && result.requestKey === requestKey ? result.token : null;
}

export function StudentPhotoPreview({ student, photoName = student.avatar, title, onClose }) {
  const token = useStudentImageToken(photoName);
  const [failed, setFailed] = useState(false);
  const name = student.name || student.username;

  return (
    <Modal open title={title || name || 'Фото ученика'} footer={null} centered width={560} onCancel={onClose}>
      <div className="student-avatar__preview">
        {failed || token === '' ? (
          <span role="alert">Не удалось загрузить фото</span>
        ) : token ? (
          <img src={api.getStudentImageUrl(student, photoName, token)} alt={title || 'Фото ученика'} onError={() => setFailed(true)} />
        ) : (
          <Spin aria-label="Загрузка фото" />
        )}
      </div>
    </Modal>
  );
}

export default function StudentAvatar({
  student,
  size = 40,
  photo = student.avatar,
  badge = student.avatar_badge,
  badgeImage = student.avatar_badge_image,
  imageToken,
  initials = (student.name || student.username || '').trim().charAt(0).toUpperCase() || '?',
  fallbackStyle,
  preview = false,
}) {
  const [previewOpen, setPreviewOpen] = useState(false);
  const photoName = typeof photo === 'string' ? photo : '';
  const badgeName = typeof badgeImage === 'string' ? badgeImage : '';
  const photoPreview = useImagePreview(photo);
  const badgePreview = useImagePreview(badgeImage);
  const ownToken = useStudentImageToken(imageToken === undefined && (photoName || badgeName)
    ? `${student.id}/${photoName}/${badgeName}`
    : null);
  const token = imageToken ?? ownToken;

  const photoUrl = photoPreview
    || (token && photoName ? api.getStudentImageUrl(student, photoName, token, '192x192') : undefined);
  const badgeUrl = badgePreview
    || (token && badgeName ? api.getStudentImageUrl(student, badgeName, token, '96x0') : undefined);
  const preset = STUDENT_BADGES[badge];

  const avatar = (
    <span className="student-avatar" style={{ '--student-avatar-size': `${size}px` }}>
      <Avatar className="student-avatar__photo" size={size} src={photoUrl} alt="" style={fallbackStyle}>
        {initials}
      </Avatar>
      {(preset || badgeUrl) && (
        <span
          className={`student-avatar__badge${badge === 'crown' ? ' student-avatar__badge--crown' : ''}`}
          title={preset?.label || 'Значок от учителя'}
          aria-label={preset?.label || 'Значок от учителя'}
          role="img"
        >
          {preset ? preset.emoji : <img src={badgeUrl} alt="" />}
        </span>
      )}
    </span>
  );

  if (!preview || !photoName) return avatar;
  return (
    <>
      <button
        type="button"
        className="student-avatar__button"
        title="Увеличить фото"
        aria-label={`Открыть фото · ${student.name || student.username || 'ученик'}`}
        onClick={() => setPreviewOpen(true)}
      >
        {avatar}
      </button>
      {previewOpen && (
        <StudentPhotoPreview student={student} photoName={photoName} onClose={() => setPreviewOpen(false)} />
      )}
    </>
  );
}
