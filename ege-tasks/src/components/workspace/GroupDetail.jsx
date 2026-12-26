import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  App,
  Button,
  Input,
  Modal,
  Radio,
  Select,
  Space,
  Spin,
  Tabs,
  Tag,
  Typography,
} from 'antd';
import {
  ArrowLeftOutlined,
  EditOutlined,
  IdcardOutlined,
  InfoCircleOutlined,
  PlusOutlined,
  SolutionOutlined,
  TeamOutlined,
  ThunderboltOutlined,
  UserAddOutlined,
} from '@ant-design/icons';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../../shared/services/pocketbase';
import StudentEditModal from '../students/StudentEditModal';
import StudentLoginsModal from '../students/StudentLoginsModal';
import { useStudentImageToken } from '../students/StudentAvatar';
import { useAuth } from '../../contexts/AuthContext';
import { WorkspacePageHeader, EmptyState, SectionCard, groupTone, groupHex } from './ui';
import GroupCampaignsSection from './summer/GroupCampaignsSection';
import CourseMembersSection from './course/CourseMembersSection';
import CoTeachersSection from './CoTeachersSection';
import { groupsByStudent } from '../../utils/studentGroups';
import { currentAcademicYear } from '../../utils/academicYear';
import CopyGroupButton from './CopyGroupButton';
import GroupTestsSection from './GroupTestsSection';
import GroupPerformanceSection from './GroupPerformanceSection';
import { GroupModal } from './GroupManager';
import GroupNow from './group/GroupNow';
import GroupLessons from './group/GroupLessons';
import GroupRosterTable from './group/GroupRosterTable';
import GroupLessonDialogs from './group/GroupLessonDialogs';
import useGroupDesk from './group/useGroupDesk';
import './today/today.css';
import './group/group.css';

const { Text } = Typography;

// Вкладки карточки — в адресе ?tab= (ссылку можно дать на нужную вкладку).
const TABS = ['now', 'lessons', 'students', 'settings'];

export default function GroupDetail() {
  const { groupId } = useParams();
  const navigate = useNavigate();
  const { message } = App.useApp();
  const { canEdit, teacher } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = TABS.includes(searchParams.get('tab')) ? searchParams.get('tab') : 'now';
  const setTab = (next) => setSearchParams(next === 'now' ? {} : { tab: next }, { replace: true });

  const [group, setGroup] = useState(null);
  const [students, setStudents] = useState([]);
  // Кого показывать во вкладках: ученики класса или участники курса; null — ещё грузится.
  const [roster, setRoster] = useState(null);
  const [allStudents, setAllStudents] = useState([]);
  const [loading, setLoading] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [picked, setPicked] = useState([]);
  // Ученик уже в другой группе: оставить его и там (по умолчанию) или перевести.
  const [addMode, setAddMode] = useState('keep');
  // Где ещё учатся ученики: { [studentId]: [groupId…] } + названия групп.
  const [otherGroups, setOtherGroups] = useState({});
  const [groupNames, setGroupNames] = useState({});
  const [busy, setBusy] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);
  const [manualText, setManualText] = useState('');
  const [editStudent, setEditStudent] = useState(null);
  // Создание полноценных аккаунтов учеников (v3.9.120)
  const [accOpen, setAccOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [dialog, setDialog] = useState(null); // окна урока, см. GroupLessonDialogs
  const [now, setNow] = useState(() => new Date());
  const desk = useGroupDesk(group?.id === groupId ? group : null, roster);
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60 * 1000);
    return () => clearInterval(id);
  }, []);
  const rosterHasImages = group && group.kind !== 'course' && students.some((s) => s.avatar || s.avatar_badge_image);
  const avatarToken = useStudentImageToken(rosterHasImages ? students : null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [g, inGroup, all] = await Promise.all([
        api.getTeachingGroup(groupId),
        api.getStudentsByGroup(groupId),
        api.getStudentsForGroupPicker(),
      ]);
      const members = g?.kind === 'course' ? await api.getCourseStudents(groupId) : inGroup;
      setGroup(g);
      setRoster(members);
      setStudents(inGroup);
      setAllStudents(all);
      // Подписи «ещё в …» — не критичны: не загрузились, экран работает и так.
      const [memberships, groups] = await Promise.all([
        api.getMembershipsByYear(g?.year || currentAcademicYear(), { includeClosed: false }).catch(() => []),
        api.getTeachingGroups({ allYears: true }).catch(() => []),
      ]);
      setOtherGroups(groupsByStudent(memberships, [...all, ...inGroup]));
      setGroupNames(Object.fromEntries(groups.map((x) => [x.id, x.name])));
    } catch {
      message.error('Не удалось загрузить группу');
    } finally {
      setLoading(false);
    }
  }, [groupId, message]);

  useEffect(() => {
    load();
  }, [load]);

  // Кандидаты на добавление: все, кого нет в составе этой группы (в том числе
  // ученики других групп — ученик может ходить в несколько, v3.9.386).
  const candidates = useMemo(() => {
    const inGroup = new Set(students.map((s) => s.id));
    return allStudents.filter((s) => !inGroup.has(s.id));
  }, [allStudents, students]);

  // Другие действующие группы ученика (без этой) — названиями.
  const elsewhere = useCallback(
    (studentId) => (otherGroups[studentId] || [])
      .filter((id) => id !== groupId && groupNames[id])
      .map((id) => groupNames[id]),
    [otherGroups, groupNames, groupId],
  );
  const pickedElsewhere = useMemo(
    () => picked.filter((id) => elsewhere(id).length > 0),
    [picked, elsewhere],
  );

  // Предложение «привязать по совпадению»: ученики, у кого student_class совпадает
  // с названием группы, но они ещё не привязаны.
  const matchByName = useMemo(() => {
    if (!group) return [];
    const target = (group.name || '').trim().toLowerCase();
    if (!target) return [];
    return candidates.filter(
      (s) => (s.student_class || '').trim().toLowerCase() === target,
    );
  }, [candidates, group]);

  const handleAdd = async () => {
    if (!picked.length) return;
    setBusy(true);
    try {
      const move = addMode === 'move';
      await Promise.all(picked.map((id) => api.addStudentToGroup(id, groupId, { move })));
      message.success(`Привязано: ${picked.length}`);
      setAddOpen(false);
      setPicked([]);
      setAddMode('keep');
      load();
    } catch {
      message.error('Не удалось привязать учеников');
    } finally {
      setBusy(false);
    }
  };

  const handleLinkByName = async () => {
    setBusy(true);
    try {
      await Promise.all(matchByName.map((s) => api.addStudentToGroup(s.id, groupId)));
      message.success(`Привязано по совпадению: ${matchByName.length}`);
      load();
    } catch {
      message.error('Не удалось привязать');
    } finally {
      setBusy(false);
    }
  };

  // Вписать учеников «без аккаунта» (по одному имени на строку).
  const handleAddManual = async () => {
    const names = manualText.split('\n').map((s) => s.trim()).filter(Boolean);
    if (!names.length) return;
    setBusy(true);
    try {
      await Promise.all(names.map((name) => api.createManualStudent({ name, groupId, groupYear: group?.year })));
      message.success(`Вписано: ${names.length}`);
      setManualOpen(false);
      setManualText('');
      load();
    } catch {
      message.error('Не удалось вписать учеников');
    } finally {
      setBusy(false);
    }
  };


  const handleUnlink = async (student) => {
    try {
      // Только из ЭТОЙ группы: в остальных ученик остаётся.
      await api.removeStudentFromGroup(student.id, groupId);
      message.success('Ученик отвязан');
      load();
    } catch {
      message.error('Не удалось отвязать');
    }
  };

  const handleSaveGroup = async (values) => {
    setBusy(true);
    try {
      await api.updateTeachingGroup(groupId, values);
      message.success('Группа обновлена');
      setSettingsOpen(false);
      load();
    } catch {
      message.error('Не удалось сохранить группу');
    } finally {
      setBusy(false);
    }
  };

  if (loading && !group) {
    return (
      <div style={{ textAlign: 'center', padding: 48 }}>
        <Spin />
      </div>
    );
  }

  if (!group) {
    return (
      <EmptyState
        title="Группа не найдена"
        description="Возможно, она была удалена"
        cta="К группам"
        onCta={() => navigate('/app/groups')}
      />
    );
  }

  const subtitleParts = [
    group.subject,
    group.grade ? `${group.grade} кл.` : null,
    group.year,
  ].filter(Boolean);

  const openCreate = () => setDialog({ kind: 'create', day: new Date() });

  const people = (
    <>
      {group.kind === 'course' ? (
        <CourseMembersSection group={group} allStudents={allStudents} />
      ) : (
      <SectionCard
        icon={<TeamOutlined />}
        iconColor={groupHex(group).base}
        title={`Ученики (${students.length})`}
        extra={canEdit && (
          <Space size={6} wrap className="ws-group-roster-actions">
            {matchByName.length > 0 && (
              <Button
                size="small"
                icon={<ThunderboltOutlined />}
                loading={busy}
                onClick={handleLinkByName}
                title={`Привязать ${matchByName.length} учеников с классом «${group.name}»`}
              >
                По совпадению ({matchByName.length})
              </Button>
            )}
            <Button
              size="small"
              icon={<UserAddOutlined />}
              onClick={() => setManualOpen(true)}
              title="Вписать ученика без аккаунта (для заметок и посещаемости)"
            >
              Вручную
            </Button>
            <Button
              size="small"
              icon={<IdcardOutlined />}
              onClick={() => setAccOpen(true)}
              title="Логины из фамилий и простые пароли — ученикам группы и новым; карточки для раздачи"
            >
              Логины и пароли
            </Button>
            <Button size="small" type="primary" icon={<PlusOutlined />} onClick={() => setAddOpen(true)}>
              Добавить
            </Button>
          </Space>
        )}
      >
        {students.length === 0 ? (
          <EmptyState
            title="В группе пока нет учеников"
            description="Добавьте учеников вручную или привяжите по совпадению класса"
            cta={canEdit ? 'Добавить учеников' : undefined}
            ctaIcon={<PlusOutlined />}
            onCta={() => setAddOpen(true)}
          />
        ) : (
          <>
          {desk.failed.length > 0 && (
            <Alert type="warning" showIcon style={{ marginBottom: 8 }} message={`Не загрузилось: ${desk.failed.join(', ')}. Прочерк в таблице может быть неточным.`}
              action={<Button size="small" onClick={desk.reload}>Повторить</Button>} />
          )}
          <GroupRosterTable students={students} desk={desk} avatarToken={avatarToken} elsewhere={elsewhere}
            canEdit={canEdit} onEdit={setEditStudent} onUnlink={handleUnlink} />
          </>
        )}
      </SectionCard>
      )}

      {group.kind !== 'course' && (
        <GroupPerformanceSection group={group} students={students} attempts={desk.attempts} summary={desk.summary} />
      )}
    </>
  );

  const settings = (
    <>
      <div style={{ marginBottom: 16 }}>
        <SectionCard icon={<InfoCircleOutlined />} iconColor="var(--ink-3)" title="Сведения о группе"
          extra={canEdit && <Button size="small" className="gd-head-btn" icon={<EditOutlined />} onClick={() => setSettingsOpen(true)}>Изменить</Button>}>
          <div className="ws-tile__meta" style={{ margin: '2px 8px 6px', gap: '8px 22px' }}>
            <span>Предмет: <b>{group.subject || '—'}</b></span>
            <span>Класс: <b>{group.grade ? `${group.grade} кл.` : '—'}</b></span>
            <span>Часов/нед: <b>{group.hours_per_week != null ? group.hours_per_week : '—'}</b></span>
            <span>УМК: <b>{group.umk || '—'}</b></span>
            <span>Год: <b>{group.year || '—'}</b></span>
            {group.kind !== 'course' && <span>Расписание и ДЗ ученикам: <b>{group.student_schedule ? 'видны' : 'скрыты'}</b></span>}
          </div>
        </SectionCard>
      </div>

      <CoTeachersSection group={group} onChanged={load} />

      <GroupCampaignsSection group={group} />

      <GroupTestsSection key={group.id} group={group} students={students} />
    </>
  );

  return (
    <div className="ws-group-detail gd-page">
      <Space style={{ marginBottom: 16 }}>
        <Button icon={<ArrowLeftOutlined />} onClick={() => navigate('/app/groups')}>
          К группам
        </Button>
      </Space>

      <WorkspacePageHeader
        icon={<TeamOutlined />}
        accent={groupTone(group.id || group.name)}
        title={group.name}
        subtitle={subtitleParts.join(' · ') || undefined}
        extra={(
          <Space wrap>
            <Button icon={<SolutionOutlined />} onClick={() => navigate(`/app/journal?group=${group.id}`)}>Журнал</Button>
            <CopyGroupButton group={group} students={group.kind === 'course' ? undefined : students} />
            {group.kind === 'course' && <Tag color="purple">курс</Tag>}
            {group.archived ? <Tag>архив</Tag> : null}
          </Space>
        )}
      />

      <Tabs activeKey={tab} onChange={setTab} items={[
        {
          key: 'now',
          label: 'Сейчас',
          children: (
            <GroupNow desk={desk} students={roster || []} now={now} canEdit={canEdit} myTeacherId={teacher?.id}
              onOpen={(lesson) => setDialog({ kind: 'sheet', lesson })}
              onClose={(lesson) => setDialog({ kind: 'close', lesson })}
              onCreate={openCreate} />
          ),
        },
        {
          key: 'lessons',
          label: 'Уроки',
          children: (
            <GroupLessons desk={desk} now={now} canEdit={canEdit} onCreate={openCreate}
              onOpen={(lesson) => setDialog({ kind: 'sheet', lesson })} />
          ),
        },
        { key: 'students', label: `Ученики${roster ? ` (${roster.length})` : ''}`, children: <div className="gd-col">{people}</div> },
        { key: 'settings', label: 'Настройки', children: settings },
      ]} />

      <GroupLessonDialogs dialog={dialog} setDialog={setDialog} group={group}
        onPatch={desk.patchLesson} onChanged={desk.reload} />

      <GroupModal open={settingsOpen} initial={group} saving={busy} onSave={handleSaveGroup}
        onCancel={() => setSettingsOpen(false)} />

      <Modal
        open={addOpen}
        title="Добавить учеников в группу"
        onCancel={() => {
          setAddOpen(false);
          setPicked([]);
          setAddMode('keep');
        }}
        onOk={handleAdd}
        confirmLoading={busy}
        okText="Привязать"
        cancelText="Отмена"
        okButtonProps={{ disabled: !picked.length }}
      >
        <Text type="secondary">Выберите учеников (показаны не входящие в эту группу):</Text>
        <Select
          mode="multiple"
          style={{ width: '100%', marginTop: 8 }}
          placeholder="Имя ученика…"
          value={picked}
          onChange={setPicked}
          optionFilterProp="label"
          options={candidates.map((s) => {
            const other = elsewhere(s.id);
            return {
              value: s.id,
              label: `${s.name || '—'}${s.username ? ` (@${s.username})` : ''}${
                other.length ? ` · сейчас: ${other.join(', ')}` : (s.student_class ? ` · ${s.student_class}` : '')
              }`,
            };
          })}
        />
        {pickedElsewhere.length > 0 && (
          <div style={{ marginTop: 12 }}>
            <Text type="secondary">
              {pickedElsewhere.length === 1
                ? 'Этот ученик уже занимается в другой группе:'
                : `Уже занимаются в других группах: ${pickedElsewhere.length}`}
            </Text>
            <Radio.Group
              value={addMode}
              onChange={(e) => setAddMode(e.target.value)}
              style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 6 }}
            >
              <Radio value="keep">Оставить и там — будет в нескольких группах</Radio>
              <Radio value="move">Перевести сюда — убрать из прежней группы</Radio>
            </Radio.Group>
          </div>
        )}
      </Modal>

      <Modal
        open={manualOpen}
        title="Вписать учеников вручную"
        onCancel={() => { setManualOpen(false); setManualText(''); }}
        onOk={handleAddManual}
        confirmLoading={busy}
        okText="Вписать"
        cancelText="Отмена"
        okButtonProps={{ disabled: !manualText.trim() }}
      >
        <Text type="secondary">
          Ученики без аккаунта — только для заметок и фиксации продвижения
          (тесты и ДЗ им не выдаются, в журнале и прогрессе не показываются).
          По одному на строку: Фамилия Имя.
        </Text>
        <Input.TextArea
          value={manualText}
          onChange={(e) => setManualText(e.target.value)}
          rows={6}
          placeholder={'Иванов Иван\nПетрова Мария'}
          style={{ marginTop: 8 }}
        />
      </Modal>

      <StudentEditModal
        open={!!editStudent}
        student={editStudent}
        onClose={() => setEditStudent(null)}
        onSaved={load}
        onDeleted={load}
      />

      <StudentLoginsModal
        open={accOpen}
        onClose={() => setAccOpen(false)}
        group={group}
        students={students}
        taken={allStudents.map((s) => s.username).filter(Boolean)}
        onDone={load}
      />
    </div>
  );
}
