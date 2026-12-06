import { useEffect, useState } from 'react';
import { Alert, App, Button, Form, Input, Modal, Select } from 'antd';
import { api } from '../../shared/services/pocketbase';
import { CUBE_MANUAL_COUNT, manualSetLink } from '../../utils/stereo/manualSetLink';
import StereoGroupsSelect from './StereoGroupsSelect';

const draftFrom = (record) => ({ groups: record?.groups || [], students: record?.students || [] });
const hasRecipients = ({ groups, students }) => groups.length > 0 || students.length > 0;

export default function CubeManualAssignment({ onClose }) {
  const { message } = App.useApp();
  const [record, setRecord] = useState(undefined);
  const [draft, setDraft] = useState(() => draftFrom(null));
  const [options, setOptions] = useState([]);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let alive = true;
    Promise.all([api.getCubeManualAssignment(), api.getStudents()])
      .then(([assignment, students]) => {
        if (!alive) return;
        setRecord(assignment);
        setDraft(draftFrom(assignment));
        setOptions(students.filter((s) => !s.external).map((s) => ({
          value: s.id,
          label: [s.name || s.username, s.student_class, s.name && s.username].filter(Boolean).join(' · '),
        })).sort((a, b) => a.label.localeCompare(b.label, 'ru')));
      })
      .catch(() => {
        if (alive) setError('Не удалось загрузить назначение. Закройте окно и откройте его снова.');
      });
    return () => { alive = false; };
  }, []);

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      const saved = await api.saveCubeManualAssignment(record?.id, draft);
      setRecord(saved);
      setDraft(draftFrom(saved));
      message.success(hasRecipients(draft) ? 'Подборка назначена' : 'Доступ к подборке закрыт');
    } catch (failure) {
      setError(failure?.message || 'Не удалось сохранить адресатов.');
    } finally {
      setSaving(false);
    }
  };

  const link = record && hasRecipients(draftFrom(record)) ? manualSetLink(record.id) : '';
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      message.success('Ссылка скопирована');
    } catch {
      message.info('Выделите ссылку и скопируйте её вручную.');
    }
  };

  return (
    <Modal
      open
      title={`Назначить ${CUBE_MANUAL_COUNT} построений по сечениям куба`}
      onCancel={onClose}
      onOk={save}
      okText="Сохранить адресатов"
      cancelText="Закрыть"
      confirmLoading={saving}
      closable={!saving}
      keyboard={!saving}
      maskClosable={!saving}
      cancelButtonProps={{ disabled: saving }}
      okButtonProps={{ disabled: record === undefined || (!record && !hasRecipients(draft)) }}
    >
      {error && <Alert type="error" showIcon message={error} style={{ marginBottom: 12 }} />}
      {record === undefined ? !error && <p>Загружаем адресатов…</p> : (
        <Form layout="vertical">
          <p>Подборка появится у выбранных учеников в кабинете. По общей ссылке она открывается после входа.</p>
          <Form.Item label="Классы">
            <StereoGroupsSelect
              value={draft.groups}
              onChange={(groups) => setDraft((current) => ({ ...current, groups }))}
              disabled={saving}
              placeholder="Выберите классы"
            />
          </Form.Item>
          <Form.Item label="Отдельные ученики">
            <Select
              aria-label="Отдельные ученики"
              mode="multiple"
              allowClear
              optionFilterProp="label"
              placeholder="Найдите по имени или логину"
              value={draft.students}
              onChange={(students) => setDraft((current) => ({ ...current, students }))}
              options={options}
              maxTagCount="responsive"
              disabled={saving}
            />
          </Form.Item>
          {link && (
            <Form.Item label="Ссылка на подборку">
              <Input.Search aria-label="Ссылка на подборку" readOnly value={link} onSearch={copy} enterButton="Копировать" />
            </Form.Item>
          )}
        </Form>
      )}
    </Modal>
  );
}
