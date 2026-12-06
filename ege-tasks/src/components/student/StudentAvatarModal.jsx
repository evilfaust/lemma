import { useState } from 'react';
import { App, Button, Modal, Space, Typography, Upload } from 'antd';
import { UploadOutlined } from '@ant-design/icons';
import { api } from '../../shared/services/pocketbase';
import { useBlockAppReload } from '../../student/pwa/useAppUpdate';
import { STUDENT_IMAGE_TYPES } from '../../utils/studentAvatar';
import { isStudentAvatarSource, STUDENT_AVATAR_SOURCE_HINT } from '../../utils/studentAvatarImage';
import StudentAvatar from '../students/StudentAvatar';
import StudentAvatarCropModal from './StudentAvatarCropModal';

export default function StudentAvatarModal({ student, onClose, onSaved }) {
  const { message } = App.useApp();
  const [photo, setPhoto] = useState(undefined);
  const [saving, setSaving] = useState(false);
  const [source, setSource] = useState(null);
  useBlockAppReload();

  const save = async () => {
    if (photo === undefined || source || saving) return;
    setSaving(true);
    try {
      const updated = await api.updateOwnStudentAvatar(photo);
      onSaved(updated);
      onClose();
      message.success(photo ? 'Аватар сохранён' : 'Фото удалено');
    } catch {
      message.error('Не удалось сохранить аватар. Попробуй ещё раз.');
    } finally {
      setSaving(false);
    }
  };

  const displayPhoto = photo ?? student.avatar;

  return (
    <><Modal
      open
      title="Мой аватар"
      onCancel={saving || source ? undefined : onClose}
      onOk={save}
      okText="Сохранить"
      cancelText="Отмена"
      cancelButtonProps={{ disabled: saving || !!source }}
      confirmLoading={saving}
      okButtonProps={{ disabled: photo === undefined || !!source }}
      width={420}
    >
      <Space direction="vertical" size="middle" align="center" style={{ display: 'flex', paddingBlock: 12 }}>
        <StudentAvatar student={student} size={88} photo={displayPhoto} />
        <Space wrap>
          <Upload
            accept={STUDENT_IMAGE_TYPES}
            beforeUpload={(file) => {
              if (isStudentAvatarSource(file)) setSource(file);
              else message.error(`Выбери изображение: ${STUDENT_AVATAR_SOURCE_HINT}`);
              return Upload.LIST_IGNORE;
            }}
            showUploadList={false}
            disabled={saving || !!source}
          >
            <Button icon={<UploadOutlined />}>{displayPhoto ? 'Заменить фото' : 'Загрузить фото'}</Button>
          </Upload>
          {displayPhoto && (
            <Button disabled={saving || !!source} onClick={() => setPhoto(student.avatar ? '' : undefined)}>
              {student.avatar ? 'Убрать фото' : 'Отменить выбор'}
            </Button>
          )}
        </Space>
        <Typography.Text type="secondary">{STUDENT_AVATAR_SOURCE_HINT}</Typography.Text>
      </Space>
    </Modal>
    {source && <StudentAvatarCropModal key={source.uid || source.name} file={source}
      onCancel={() => setSource(null)} onCropped={(file) => { setPhoto(file); setSource(null); }} />}
    </>
  );
}
