import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert, App, Button, Divider, Form, Input, Modal, Popconfirm, Segmented,
  Select, Space, Spin, Tag, Tooltip, Typography, Upload,
} from 'antd';
import {
  CopyOutlined, DeleteOutlined, KeyOutlined, SearchOutlined, UploadOutlined, UserOutlined,
} from '@ant-design/icons';
import { api } from '../../shared/services/pocketbase';
import { useAuth } from '../../contexts/AuthContext';
import {
  normalizeTelegramId, profileDiff, suggestTelegramMatches, validateUsername,
} from '../../utils/studentModeration';
import { collectAcademicYears, currentAcademicYear } from '../../utils/academicYear';
import { addressOf } from '../../utils/intensiveFeedback';
import { isMachineLogin, suggestLogin } from '../../utils/studentLogins';
import { isStudentImage, STUDENT_BADGES, STUDENT_IMAGE_HINT, STUDENT_IMAGE_TYPES } from '../../utils/studentAvatar';
import StudentAvatar from './StudentAvatar';

const { Text, Paragraph } = Typography;

const STATUS_OPTIONS = [
  { value: 'active', label: 'Учится' },
  { value: 'graduated', label: 'Выпустился' },
  { value: 'left', label: 'Выбыл' },
];

const BADGE_OPTIONS = [
  { value: '', label: 'Без значка' },
  ...Object.entries(STUDENT_BADGES).map(([value, { emoji, label }]) => ({ value, label: `${emoji} ${label}` })),
];

// Единая карточка правки ученика: профиль, статус, доступ, принадлежность.
// Открывается из списка «Ученики», карточки ученика и состава группы —
// чтобы одни и те же поля не расползались по трём разным формам.
export default function StudentEditModal({ open, student, onClose, onSaved, onDeleted }) {
  const { message, modal } = App.useApp();
  const { canEdit, isSuperAdmin, teacher } = useAuth();
  const [form] = Form.useForm();

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [groups, setGroups] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [peers, setPeers] = useState([]);       // остальные ученики: занятые логины и telegram_id
  const [extRows, setExtRows] = useState([]);   // строки журнала «Решу ЕГЭ» для подбора telegram_id
  const [tgOpen, setTgOpen] = useState(false);
  const [credentials, setCredentials] = useState(null); // { username, password } — показываем один раз
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [status, setStatus] = useState('active');
  const [photoSelection, setPhotoSelection] = useState(undefined);
  const [badgeSelection, setBadgeSelection] = useState(undefined);
  // Группы ученика сейчас (v3.9.386: их может быть несколько) — основная первой.
  const [groupState, setGroupState] = useState({ active: [], pointer: '' });

  // Справочники грузим при открытии — модалка самодостаточна и её можно
  // воткнуть в любой экран, не таща туда загрузку групп и учителей.
  useEffect(() => {
    if (!open || !student) return;
    let cancelled = false;
    setLoading(true);
    (async () => {
      const [groupsData, teachersData, studentsData, extData, state] = await Promise.all([
        api.getTeachingGroups({ includeArchived: true, allYears: true }).catch(() => []),
        api.getTeachers().catch(() => []),
        api.getStudents().catch(() => []),
        api.getExtResults().catch(() => []),
        api.getStudentGroupState(student.id).catch(() => null),
      ]);
      if (cancelled) return;
      const gs = state || {
        active: student.teaching_group ? [student.teaching_group] : [],
        pointer: student.teaching_group || '',
      };
      setGroupState(gs);
      form.setFieldsValue({ groups: gs.active, primary: gs.active[0] || '' });
      setGroups(groupsData);
      setTeachers(teachersData);
      setPeers(studentsData.filter((s) => s.id !== student.id));
      setExtRows(extData);
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [open, student, form]);

  useEffect(() => {
    if (!open || !student) return;
    setCredentials(null);
    setTgOpen(false);
    setStatus(student.status || 'active');
    setPhotoSelection(undefined);
    setBadgeSelection(undefined);
    form.setFieldsValue({
      name: student.name || '',
      short_name: student.short_name || '',
      username: student.username || '',
      student_class: student.student_class || '',
      groups: student.teaching_group ? [student.teaching_group] : [],
      primary: student.teaching_group || '',
      telegram_id: student.telegram_id || '',
      status: student.status || 'active',
      grad_year: student.grad_year || '',
      owner: student.owner || '',
    });
  }, [open, student, form]);

  const takenUsernames = useMemo(() => peers.map((s) => s.username), [peers]);
  const takenTelegramIds = useMemo(
    () => peers.map((s) => s.telegram_id).filter(Boolean),
    [peers],
  );
  const tgCandidates = useMemo(
    () => (tgOpen ? suggestTelegramMatches({ student, extRows, takenIds: takenTelegramIds }) : []),
    [tgOpen, student, extRows, takenTelegramIds],
  );
  const years = useMemo(
    () => collectAcademicYears([...groups.map((g) => g.year), currentAcademicYear()]),
    [groups],
  );

  const canManage = canEdit && (isSuperAdmin || !student?.owner || student?.owner === teacher?.id);
  const displayPhoto = photoSelection ?? student?.avatar;
  const currentBadge = student?.avatar_badge_image ? 'image' : student?.avatar_badge || '';
  const badgeChoice = badgeSelection ?? currentBadge;
  const badgeFile = badgeChoice instanceof File ? badgeChoice : null;
  const badgeValue = badgeFile ? 'image' : badgeChoice;

  const copy = useCallback((text) => {
    navigator.clipboard?.writeText(text)
      .then(() => message.success('Скопировано'))
      .catch(() => message.warning('Не удалось скопировать'));
  }, [message]);

  const handleSave = async () => {
    let values;
    try {
      values = await form.validateFields();
    } catch { return; }

    const { groups: wantedGroups = [], primary = '', ...profile } = values;
    const tg = normalizeTelegramId(profile.telegram_id);
    const next = {
      ...profile,
      telegram_id: tg.value,
      // Год выпуска имеет смысл только у выпустившегося или выбывшего.
      grad_year: values.status === 'active' ? '' : (values.grad_year || ''),
    };
    const diff = profileDiff(student, next);
    if (photoSelection !== undefined) {
      next.avatar = photoSelection;
      diff.push({ field: 'avatar', label: 'Фото профиля' });
    }
    if (badgeChoice !== currentBadge) {
      next.avatar_badge = badgeValue === 'image' ? '' : badgeValue;
      next.avatar_badge_image = badgeFile || '';
      diff.push({ field: 'avatar_badge', label: 'Значок на аватаре' });
    }
    const before = groupState.active;
    const groupsChanged = before.length !== wantedGroups.length
      || wantedGroups.some((id) => !before.includes(id))
      || (wantedGroups.length > 1 && primary && primary !== before[0]);
    if (groupsChanged) diff.push({ field: 'groups', label: wantedGroups.length > 1 ? 'Группы' : 'Группа' });
    if (!diff.length) {
      message.info('Изменений нет');
      onClose?.();
      return;
    }

    setSaving(true);
    try {
      let updated = await api.updateStudentProfile(student.id, next);
      if (groupsChanged) {
        updated = (await api.setStudentGroups(student.id, wantedGroups, primary)) || updated;
      }
      message.success(`Сохранено: ${diff.map((d) => d.label.toLowerCase()).join(', ')}`);
      onSaved?.(updated || { ...student, ...next });
      onClose?.();
    } catch (e) {
      const text = String(e?.message || '');
      message.error(text.includes('username')
        ? 'Логин занят или недопустим'
        : 'Не удалось сохранить профиль');
    } finally {
      setSaving(false);
    }
  };

  const handleResetPassword = async () => {
    setPasswordBusy(true);
    try {
      const res = await api.setStudentPassword(student.id);
      setCredentials(res);
      message.success('Новый пароль выдан — покажите его ученику');
    } catch (e) {
      message.error(`Не удалось сменить пароль: ${e?.message || ''}`);
    } finally {
      setPasswordBusy(false);
    }
  };

  const handleDelete = async () => {
    try {
      const preview = await api.previewDeleteStudent(student.id);
      if (preview.blocking?.length) {
        modal.info({
          title: 'Удалить нельзя — у ученика есть данные',
          content: (
            <>
              <Paragraph>Найдено: {preview.blocking.join(', ')}.</Paragraph>
              <Paragraph type="secondary">
                Такой аккаунт объединяют с основным («Объединить аккаунты») или помечают
                статусом «выбыл» — тогда история остаётся, а из списков он пропадает.
              </Paragraph>
            </>
          ),
        });
        return;
      }
      modal.confirm({
        title: `Удалить аккаунт «${student.name || student.username}»?`,
        content: 'Аккаунт пустой — попыток, программ и отметок нет. Действие необратимо.',
        okText: 'Удалить',
        okButtonProps: { danger: true },
        cancelText: 'Отмена',
        onOk: async () => {
          await api.deleteStudentAccount(student.id);
          message.success('Аккаунт удалён');
          onDeleted?.(student.id);
          onClose?.();
        },
      });
    } catch (e) {
      message.error(`Не удалось проверить аккаунт: ${e?.message || ''}`);
    }
  };

  if (!student) return null;

  return (
    <Modal
      open={open}
      title={(
        <Space>
          <UserOutlined />
          {student.name || student.username}
          {student.external && <Tag color="orange">без аккаунта</Tag>}
        </Space>
      )}
      onCancel={onClose}
      onOk={handleSave}
      confirmLoading={saving}
      okText="Сохранить"
      cancelText="Отмена"
      okButtonProps={{ disabled: !canManage }}
      width={620}
      destroyOnHidden
    >
      {loading ? (
        <div style={{ textAlign: 'center', padding: 32 }}><Spin /></div>
      ) : (
        <Form form={form} layout="vertical" disabled={!canManage || saving}>
          <Form.Item label="Фото профиля">
            <Space size="middle" wrap>
              <StudentAvatar
                student={student}
                size={52}
                photo={displayPhoto}
                badge={badgeValue === 'image' ? '' : badgeValue}
                badgeImage={badgeValue === 'image' ? badgeFile || student.avatar_badge_image : ''}
              />
              <Upload
                accept={STUDENT_IMAGE_TYPES}
                showUploadList={false}
                beforeUpload={(file) => {
                  if (isStudentImage(file)) setPhotoSelection(file);
                  else message.error(STUDENT_IMAGE_HINT);
                  return Upload.LIST_IGNORE;
                }}
              >
                <Button icon={<UploadOutlined />} title={STUDENT_IMAGE_HINT}>
                  {displayPhoto ? 'Заменить фото' : 'Загрузить фото'}
                </Button>
              </Upload>
              {displayPhoto && (
                <Button onClick={() => setPhotoSelection(student.avatar ? '' : undefined)}>
                  {student.avatar ? 'Убрать фото' : 'Отменить выбор'}
                </Button>
              )}
            </Space>
          </Form.Item>

          <Form.Item label="Значок на аватаре" htmlFor="student-avatar-badge">
            <Space size="middle" wrap>
              <Select
                id="student-avatar-badge"
                style={{ minWidth: 155 }}
                value={badgeValue}
                onChange={setBadgeSelection}
                options={currentBadge === 'image' || badgeFile
                  ? [...BADGE_OPTIONS, { value: 'image', label: 'Своя картинка' }]
                  : BADGE_OPTIONS}
              />
              <Upload
                accept={STUDENT_IMAGE_TYPES}
                showUploadList={false}
                beforeUpload={(file) => {
                  if (isStudentImage(file)) setBadgeSelection(file);
                  else message.error(`Выберите изображение: ${STUDENT_IMAGE_HINT}`);
                  return Upload.LIST_IGNORE;
                }}
              >
                <Button icon={<UploadOutlined />} title={STUDENT_IMAGE_HINT}>Загрузить картинку</Button>
              </Upload>
            </Space>
          </Form.Item>

          <Space size="middle" style={{ display: 'flex' }}>
            <Form.Item name="name" label="Имя" rules={[{ required: true, message: 'Введите имя' }]} style={{ flex: 1 }}>
              <Input placeholder="Фамилия Имя" maxLength={100} />
            </Form.Item>
            <Form.Item
              name="short_name"
              label="Обращение"
              tooltip="Как вы обращаетесь к ученику в обратной связи: «Ксюша», «Лёня». Пусто — подберётся по имени"
              style={{ width: 180 }}
            >
              <Input placeholder={addressOf({ name: student.name })} maxLength={60} />
            </Form.Item>
          </Space>

          <Space size="middle" style={{ display: 'flex' }}>
            <Form.Item
              name="groups"
              label="Группы"
              tooltip="Ученик может заниматься в нескольких группах сразу — он будет в составе, журнале и уроках каждой"
              style={{ flex: 1 }}
            >
              <Select
                mode="multiple"
                allowClear
                placeholder="Без группы"
                options={groups.map((g) => ({
                  value: g.id,
                  label: `${g.name}${g.year ? ` · ${g.year}` : ''}${g.archived ? ' (архив)' : ''}`,
                }))}
                showSearch
                optionFilterProp="label"
              />
            </Form.Item>
            <Form.Item
              name="student_class"
              label="Класс"
              tooltip="Свободная строка из старых времён: подсказка для «привязать по совпадению» и подпись в списках"
              style={{ width: 180 }}
            >
              <Input placeholder="10А" maxLength={50} />
            </Form.Item>
          </Space>

          <Form.Item noStyle shouldUpdate={(a, b) => a.groups !== b.groups}>
            {({ getFieldValue }) => {
              const chosen = getFieldValue('groups') || [];
              if (chosen.length < 2) return null;
              const byId = new Map(groups.map((g) => [g.id, g]));
              return (
                <Form.Item
                  name="primary"
                  label="Основная группа"
                  tooltip="По ней ученик подписан в списках и выбирается по умолчанию. В остальных группах он тоже состоит полностью"
                >
                  <Select
                    options={chosen.map((id) => ({ value: id, label: byId.get(id)?.name || 'группа' }))}
                    placeholder={byId.get(chosen[0])?.name}
                  />
                </Form.Item>
              );
            }}
          </Form.Item>

          <Form.Item
            name="telegram_id"
            label={(
              <Space>
                Telegram ID
                <Tooltip title="По нему сходятся результаты «Решу ЕГЭ» из внешнего журнала">
                  <Text type="secondary" style={{ fontWeight: 400 }}>зачем?</Text>
                </Tooltip>
              </Space>
            )}
            extra={student.telegram_id ? undefined : 'Пусто — результаты «Решу ЕГЭ» этому ученику не сопоставятся'}
          >
            <Input
              placeholder="5935392293"
              maxLength={64}
              addonAfter={(
                <Tooltip title="Подобрать из журнала «Решу ЕГЭ»">
                  <SearchOutlined onClick={() => setTgOpen((v) => !v)} style={{ cursor: 'pointer' }} />
                </Tooltip>
              )}
            />
          </Form.Item>

          {tgOpen && (
            <div style={{ marginTop: -12, marginBottom: 16, maxHeight: 180, overflowY: 'auto' }}>
              {tgCandidates.length ? tgCandidates.map((c) => (
                <div
                  key={c.telegramId}
                  style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '4px 0' }}
                >
                  <Tag color={c.match === 'exact' ? 'green' : (c.match === 'partial' ? 'gold' : undefined)}>
                    {c.match === 'exact' ? 'совпало' : (c.match === 'partial' ? 'похоже' : 'свободен')}
                  </Tag>
                  <Text style={{ flex: 1, minWidth: 0 }} ellipsis>
                    {c.names.join(', ') || '—'}
                    {c.groups.length ? ` · ${c.groups.join(', ')}` : ''}
                  </Text>
                  <Text type="secondary">{c.telegramId}</Text>
                  <Button
                    size="small"
                    onClick={() => {
                      form.setFieldValue('telegram_id', c.telegramId);
                      setTgOpen(false);
                    }}
                  >
                    Взять
                  </Button>
                </div>
              )) : (
                <Text type="secondary">Свободных ID в журнале «Решу ЕГЭ» нет</Text>
              )}
            </div>
          )}

          <Divider orientation="left" plain>Статус</Divider>
          <Space size="middle" align="start" style={{ display: 'flex' }}>
            <Form.Item name="status" style={{ marginBottom: 8 }}>
              <Segmented options={STATUS_OPTIONS} onChange={setStatus} />
            </Form.Item>
            {status !== 'active' && (
              <Form.Item name="grad_year" label="Учебный год" style={{ width: 180 }}>
                <Select
                  allowClear
                  placeholder="2025/2026"
                  options={years.map((y) => ({ value: y, label: y }))}
                />
              </Form.Item>
            )}
          </Space>
          {status !== 'active' && (
            <Alert
              type="info"
              style={{ marginBottom: 16 }}
              message="История сохраняется полностью"
              description="Попытки, результаты «Решу ЕГЭ», программы и посещаемость остаются на месте. Ученик просто пропадает из активных списков и пикеров."
            />
          )}

          <Divider orientation="left" plain>Доступ</Divider>
          {student.external ? (
            <Alert
              type="warning"
              style={{ marginBottom: 16 }}
              message="Ученик вписан вручную, без рабочего аккаунта"
              description="Ему доступны только заметки и посещаемость. «Выдать аккаунт» даст логин из фамилии и простой пароль (при первом входе ученик придумает свой). Отметки в журнале останутся."
              action={canManage && (
                <Button
                  size="small"
                  onClick={async () => {
                    try {
                      const res = await api.issueStudentCredentials(student.id, {
                        username: suggestLogin(student.name, takenUsernames),
                      });
                      setCredentials(res);
                      form.setFieldsValue({ username: res.username });
                      onSaved?.({ ...student, external: false, username: res.username });
                      message.success('Аккаунт выдан');
                    } catch (e) {
                      message.error(`Не удалось выдать аккаунт: ${e?.message || ''}`);
                    }
                  }}
                >
                  Выдать аккаунт
                </Button>
              )}
            />
          ) : null}

          <Space size="middle" align="end" style={{ display: 'flex' }}>
            <Form.Item
              name="username"
              label="Логин"
              style={{ flex: 1 }}
              extra={(
                <>
                  Ученик будет входить по новому логину; уже открытая сессия не прервётся.
                  {canManage && (
                    <>
                      {' '}
                      <Typography.Link
                        onClick={() => form.setFieldsValue({ username: suggestLogin(student.name, takenUsernames) })}
                      >
                        {isMachineLogin(student.username) ? 'Логин из фамилии' : 'Предложить из фамилии'}
                      </Typography.Link>
                    </>
                  )}
                </>
              )}
              rules={[{
                validator: (_, value) => {
                  const err = validateUsername(value, { taken: takenUsernames });
                  return err ? Promise.reject(new Error(err)) : Promise.resolve();
                },
              }]}
            >
              <Input placeholder="st_ab12" maxLength={50} />
            </Form.Item>
            <Form.Item style={{ marginBottom: 24 }}>
              <Popconfirm
                title="Выдать новый пароль?"
                description="Старый перестанет работать. Новый (простой) покажем один раз — при входе ученик придумает свой."
                okText="Выдать"
                cancelText="Отмена"
                onConfirm={handleResetPassword}
                disabled={!canManage}
              >
                <Button icon={<KeyOutlined />} loading={passwordBusy} disabled={!canManage}>
                  Сбросить пароль
                </Button>
              </Popconfirm>
            </Form.Item>
          </Space>

          {credentials && (
            <Alert
              type="success"
              style={{ marginBottom: 16 }}
              message="Данные для входа — покажите ученику сейчас"
              description={(
                <Space size="large" wrap>
                  <Text>Логин: <Text code>{credentials.username}</Text></Text>
                  <Text>Пароль: <Text code>{credentials.password}</Text></Text>
                  <Button
                    size="small"
                    icon={<CopyOutlined />}
                    onClick={() => copy(`${credentials.username} / ${credentials.password}`)}
                  >
                    Копировать
                  </Button>
                </Space>
              )}
            />
          )}

          {(isSuperAdmin || student.owner === teacher?.id || !student.owner) && (
            <>
              <Divider orientation="left" plain>Принадлежность</Divider>
              <Form.Item
                name="owner"
                label="Учитель"
                extra="После передачи ученик пропадёт из ваших списков"
              >
                <Select
                  allowClear
                  placeholder="Не привязан"
                  options={teachers
                    .filter((t) => t.username !== 'journal-sync')
                    .map((t) => ({ value: t.id, label: t.name || t.username }))}
                  showSearch
                  optionFilterProp="label"
                />
              </Form.Item>
            </>
          )}

          {isSuperAdmin && (
            <>
              <Divider orientation="left" plain>Опасная зона</Divider>
              <Space align="start">
                <Button danger icon={<DeleteOutlined />} onClick={handleDelete}>
                  Удалить аккаунт
                </Button>
                <Text type="secondary" style={{ maxWidth: 380, display: 'inline-block' }}>
                  Удаляется только пустой аккаунт — без попыток, программ, курсов и
                  отметок. Если данные есть, сервер откажет и подскажет, что мешает.
                </Text>
              </Space>
            </>
          )}
        </Form>
      )}
    </Modal>
  );
}
