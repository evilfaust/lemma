import { useCallback, useEffect, useMemo, useState } from 'react';
import { App, Alert, Button, Checkbox, Collapse, Empty, Input, Modal, Popover, Progress, Select, Space, Spin, Switch, Table, Tag, Typography } from 'antd';
import {
  MergeCellsOutlined, ReloadOutlined, UserOutlined, TeamOutlined, EditOutlined, HeatMapOutlined,
} from '@ant-design/icons';
import DailyMergeChoices from './students/DailyMergeChoices';
import StudentEditModal from './students/StudentEditModal';
import { BULK_ACTIONS, bulkSummary } from '../utils/studentModeration';
import { useNavigate } from 'react-router-dom';
import { api } from '../services/pocketbase';
import { useAuth } from '../contexts/AuthContext';
import { currentAcademicYear } from '../utils/academicYear';
import { groupsByStudent } from '../utils/studentGroups';
import {
  ALL_YEARS, averageOf, defaultRosterYear, matchesStudentSearch, rosterGroupsForYear,
  rosterYears, visibleRoster,
} from '../utils/studentRoster';
import { PageHeader, StatRow, Stat } from '../ui';

const { Text } = Typography;

const toPercent = (score, total) => {
  if (!total) return 0;
  return Math.round((score / total) * 100);
};

const formatDateTime = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('ru-RU');
};

const getAttemptTestTitle = (attempt, worksById) => {
  const session = attempt?.expand?.session;

  const expandedWorkTitle = session?.expand?.work?.title?.trim();
  if (expandedWorkTitle) return expandedWorkTitle;

  const workTitle = session?.work ? worksById?.get(session.work)?.title?.trim() : '';
  if (workTitle) return workTitle;

  const mcTitle = session?.expand?.mc_test?.title?.trim();
  if (mcTitle) return mcTitle;

  return session?.id || attempt?.session || '—';
};

const normalizeUnlockedIds = (value) => {
  if (!value) return [];

  if (Array.isArray(value)) {
    return value
      .map((item) => {
        if (typeof item === 'string') return item;
        if (item && typeof item === 'object' && typeof item.id === 'string') return item.id;
        return null;
      })
      .filter(Boolean);
  }

  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed)) {
        return parsed
          .map((item) => (typeof item === 'string' ? item : item?.id))
          .filter(Boolean);
      }
    } catch (_) {
      return [];
    }
  }

  return [];
};

// Что переносится при объединении аккаунтов — порядок влияет на текст сводки.
const MERGE_ENTITY_LABELS = [
  ['attempts', 'попыток'],
  ['study_programs', 'учебных программ'],
  ['course_members', 'участий в курсах'],
  ['lesson_attendance', 'отметок посещаемости'],
  ['teacher_todos', 'дел'],
  ['journal_marks', 'отметок в журнале'],
  ['group_memberships', 'членств в классах'],
  ['daily_test_assignments', 'назначений домашних тестов'],
  ['story_submissions', 'ответов на сторис'],
  ['story_awards', 'начислений за сторис'],
  ['story_artifact_unlocks', 'артефактов сторис'],
  ['story_views', 'просмотров сторис'],
];

const MERGE_PROFILE_LABELS = {
  name: 'имя',
  student_class: 'класс',
  teaching_group: 'группа',
  telegram_id: 'telegram',
  owner: 'владелец',
};

// Ключ для поиска дублей: регистр и порядок слов не важны
// («Яна Сергеева» и «Сергеева Яна» — один человек).
const nameKey = (name) => (name || '')
  .toLowerCase()
  .split(/\s+/)
  .filter(Boolean)
  .sort()
  .join(' ');

// Список «Ученики» (до 3.9.582 — «Ученики → Прогресс»): все ученики учителя
// по классам выбранного учебного года, их попытки и достижения, правка,
// массовые действия и объединение дублей.
const StudentProgressDashboard = ({ onOpenWork, onOpenStudent, onOpenHeatmap }) => {
  const { message, modal } = App.useApp();
  const { canEdit } = useAuth();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [attempts, setAttempts] = useState([]);
  const [works, setWorks] = useState([]);
  const [achievements, setAchievements] = useState([]);

  // Состояние объединения аккаунтов
  const [mergeOpen, setMergeOpen] = useState(false);
  const [mergeSource, setMergeSource] = useState(null); // аккаунт-донор (удалить)
  const [mergeTarget, setMergeTarget] = useState(null); // основной аккаунт (сохранить)
  const [merging, setMerging] = useState(false);
  // Логин и пароль донора переезжают на оставшийся аккаунт: ученик помнит именно
  // их, когда сливаем самостоятельно заведённый аккаунт в старый (с группой,
  // историей и каникулярной программой).
  const [mergeKeepCreds, setMergeKeepCreds] = useState(true);
  const [mergePreview, setMergePreview] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [dailyChoices, setDailyChoices] = useState({});


  // Выпускники и выбывшие остаются в базе со всей историей, но в рабочем
  // списке только мешают — показываем их по требованию.
  const [showInactive, setShowInactive] = useState(false);
  // Все ученики, в том числе вписанные вручную «без аккаунта».
  const [allStudents, setAllStudents] = useState([]);
  // Учебный год списка: null — ещё не выбран (выберется по группам).
  const [year, setYear] = useState(null);
  const [yearMemberships, setYearMemberships] = useState([]);
  const [search, setSearch] = useState('');
  // Панель модерации: правка одного ученика и массовые операции над выбранными.
  const [editingStudent, setEditingStudent] = useState(null);
  const [selectedIds, setSelectedIds] = useState([]);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [groups, setGroups] = useState([]);
  // Ученик может заниматься в нескольких группах (v3.9.386): { [id]: [groupId…] }.
  const [studentGroupIds, setStudentGroupIds] = useState({});
  const [teachersList, setTeachersList] = useState([]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [studentsData, attemptsData, worksData, achievementsData, groupsData, teachersData, membershipsData] = await Promise.all([
        api.getStudents(),
        api.getAttemptsForRegisteredStudents(),
        api.getWorks({ includeArchived: true }),
        api.getAchievements(),
        api.getTeachingGroups({ includeArchived: true, allYears: true }).catch(() => []),
        api.getTeachers().catch(() => []),
        api.getMembershipsByYear(currentAcademicYear(), { includeClosed: false }).catch(() => []),
      ]);
      setGroups(groupsData);
      setYear((prev) => (prev === null ? defaultRosterYear(groupsData) : prev));
      setStudentGroupIds(groupsByStudent(membershipsData, studentsData));
      setTeachersList(teachersData);
      // Вписанные вручную «без аккаунта» тоже ученики класса (журнал,
      // посещаемость) — видны с меткой и фильтром; в объединение не идут.
      setAllStudents(studentsData);
      setAttempts(attemptsData);
      setWorks(worksData);
      setAchievements(achievementsData);
    } catch (err) {
      console.error('Error loading student progress dashboard:', err);
      message.error('Ошибка загрузки прогресса учеников');
    }
    setLoading(false);
  }, [message]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Членства выбранного года (с закрытыми: переведённые и выбывшие тоже
  // учились в этом классе в этом году).
  useEffect(() => {
    if (year === null || year === ALL_YEARS) { setYearMemberships([]); return undefined; }
    let cancelled = false;
    api.getMembershipsByYear(year, { includeClosed: true })
      .catch(() => [])
      .then((rows) => { if (!cancelled) setYearMemberships(rows); });
    return () => { cancelled = true; };
  }, [year, allStudents]);

  // Аккаунты для объединения дублей — как до 3.9.582: все годы, без «без
  // аккаунта», выпускники — по переключателю.
  const students = useMemo(() => allStudents
    .filter((s) => !s.external)
    .filter((s) => showInactive || !s.status || s.status === 'active'),
  [allStudents, showInactive]);

  // Предпросмотр берём с сервера (dryRun): он один знает про все связи ученика —
  // не только попытки, но и учебные программы, курсы, посещаемость.
  useEffect(() => {
    if (!mergeOpen || !mergeSource || !mergeTarget || mergeSource === mergeTarget) {
      setMergePreview(null);
      return;
    }
    let cancelled = false;
    setPreviewLoading(true); setMergePreview(null); setDailyChoices({});
    api.previewMergeStudents(mergeSource, mergeTarget, { keepCredentials: mergeKeepCreds })
      .then((data) => { if (!cancelled) setMergePreview(data); })
      .catch((err) => {
        if (!cancelled) {
          setMergePreview({ error: err.message });
        }
      })
      .finally(() => { if (!cancelled) setPreviewLoading(false); });
    return () => { cancelled = true; };
  }, [mergeOpen, mergeSource, mergeTarget, mergeKeepCreds]);

  const handleMerge = useCallback(async () => {
    if (!mergeSource || !mergeTarget || mergeSource === mergeTarget || previewLoading || !mergePreview || mergePreview.error || mergePreview.dailyTestConflicts?.some(c => !dailyChoices[c.test])) return;
    const sourceStudent = students.find(s => s.id === mergeSource);
    const targetStudent = students.find(s => s.id === mergeTarget);
    const counts = mergePreview?.counts || {};
    const lines = MERGE_ENTITY_LABELS
      .filter(([key]) => counts[key] > 0)
      .map(([key, label]) => `${counts[key]} ${label}`);

    modal.confirm({
      title: 'Подтвердите объединение аккаунтов',
      content: (
        <div>
          <p>
            На аккаунт <strong>@{targetStudent?.username}</strong> будет перенесено всё, что связано
            с <strong>@{sourceStudent?.username}</strong>{lines.length ? `: ${lines.join(', ')}` : ''}.
          </p>
          {mergeKeepCreds && (
            <p>Оставшийся аккаунт получит логин <strong>@{sourceStudent?.username}</strong> и его пароль — ученик войдёт теми данными, которые помнит.</p>
          )}
          <p style={{ color: 'var(--lvl-3)' }}>Аккаунт <strong>@{sourceStudent?.username}</strong> будет удалён. Это действие необратимо.</p>
        </div>
      ),
      okText: 'Объединить',
      okButtonProps: { danger: true },
      cancelText: 'Отмена',
      onOk: async () => {
        setMerging(true);
        try {
          const result = await api.mergeStudents(mergeSource, mergeTarget, { keepCredentials: mergeKeepCreds, dailyTestChoices: dailyChoices });
          const movedTotal = result.movedTotal ?? result.moved ?? 0;
          message.success(
            `Перенесено записей: ${movedTotal}. Аккаунт @${result.deletedUsername} удалён.` +
            (result.credentialsMoved ? ` Ученик входит под @${result.resultUsername}.` : '')
          );
          setMergeOpen(false);
          setMergeSource(null);
          setMergeTarget(null);
          setMergePreview(null);
          await loadData();
        } catch (err) {
          message.error(`Ошибка объединения: ${err.message}`);
        } finally {
          setMerging(false);
        }
      },
    });
  }, [mergeSource, mergeTarget, students, mergePreview, mergeKeepCreds, dailyChoices, previewLoading, modal, message, loadData]);

  // Аккаунты с одинаковым именем — почти всегда ученик, который забыл пароль и
  // зарегистрировался заново. Основным предлагаем тот, где есть группа (он же
  // держит каникулярную программу и старую историю).
  const duplicateCandidates = useMemo(() => {
    const byKey = new Map();
    students.forEach((student) => {
      const key = nameKey(student.name);
      if (!key) return;
      if (!byKey.has(key)) byKey.set(key, []);
      byKey.get(key).push(student);
    });
    return [...byKey.values()]
      .filter((group) => group.length > 1)
      .map((group) => {
        const sorted = [...group].sort((a, b) => {
          const groupDiff = (b.teaching_group ? 1 : 0) - (a.teaching_group ? 1 : 0);
          if (groupDiff !== 0) return groupDiff;
          return new Date(a.created) - new Date(b.created);
        });
        return { keep: sorted[0], drop: sorted.slice(1) };
      });
  }, [students]);

  const groupNames = useMemo(
    () => Object.fromEntries(groups.map((g) => [g.id, g.name])),
    [groups],
  );

  const teacherNames = useMemo(
    () => Object.fromEntries(teachersList.map((t) => [t.id, t.name || t.username])),
    [teachersList],
  );

  // Массовая операция над отмеченными: сначала показываем, что реально
  // изменится (bulkSummary отсеивает тех, у кого уже так), потом применяем
  // пачками по пять — сеть не захлёбывается, а ошибки не рвут остальное.
  const runBulk = useCallback((action, value) => {
    const picked = allStudents.filter((s) => selectedIds.includes(s.id));
    const summary = bulkSummary(picked, action, value, { groupNames, teacherNames });
    if (!summary.changed.length) {
      message.info(summary.text);
      return;
    }
    modal.confirm({
      title: summary.text,
      content: summary.changed.length > 8
        ? `${summary.changed.slice(0, 8).map((s) => s.name).join(', ')} и ещё ${summary.changed.length - 8}`
        : summary.changed.map((s) => s.name || s.username).join(', '),
      okText: 'Применить',
      cancelText: 'Отмена',
      onOk: async () => {
        setBulkBusy(true);
        const errors = [];
        const pack = [];
        for (let i = 0; i < summary.changed.length; i += 5) pack.push(summary.changed.slice(i, i + 5));
        for (const chunk of pack) {
          await Promise.all(chunk.map(async (st) => {
            try {
              if (action === BULK_ACTIONS.GROUP) {
                await api.setStudentGroup(st.id, value || null);
              } else if (action === BULK_ACTIONS.STATUS) {
                await api.setStudentStatus(st.id, value, {
                  gradYear: value === 'active' ? '' : (st.grad_year || currentAcademicYear()),
                });
              } else if (action === BULK_ACTIONS.OWNER) {
                await api.transferStudent(st.id, value);
              }
            } catch (e) {
              errors.push(`${st.name || st.username}: ${e?.message || 'ошибка'}`);
            }
          }));
        }
        setBulkBusy(false);
        setSelectedIds([]);
        if (errors.length) message.warning(`Готово, но с ошибками: ${errors.length}`);
        else message.success('Готово');
        loadData();
      },
    });
  }, [allStudents, selectedIds, groupNames, teacherNames, message, modal, loadData]);

  const groupsById = useMemo(
    () => Object.fromEntries(groups.map((g) => [g.id, g])),
    [groups],
  );
  const yearOptions = useMemo(() => rosterYears(groups), [groups]);
  const rosterYear = year ?? ALL_YEARS;
  const allYearsMode = rosterYear === ALL_YEARS;

  // Классы ученика в выбранном году и кто вообще виден в списке.
  const groupsFor = useMemo(() => rosterGroupsForYear({
    students: allStudents,
    memberships: yearMemberships,
    groupsById,
    year: rosterYear,
    fallback: studentGroupIds,
  }), [allStudents, yearMemberships, groupsById, rosterYear, studentGroupIds]);
  const rosterStudents = useMemo(() => visibleRoster({
    students: allStudents, groupsFor, year: rosterYear, showInactive,
  }).filter((s) => matchesStudentSearch(s, search)),
  [allStudents, groupsFor, rosterYear, showInactive, search]);

  const worksById = useMemo(() => {
    const map = new Map();
    works.forEach((work) => map.set(work.id, work));
    return map;
  }, [works]);

  const achievementsById = useMemo(() => {
    const map = new Map();
    achievements.forEach((achievement) => {
      map.set(achievement.id, achievement);
    });
    return map;
  }, [achievements]);

  const attemptsByStudentId = useMemo(() => {
    const map = new Map();
    attempts.forEach((attempt) => {
      if (!attempt.student) return;
      if (!map.has(attempt.student)) map.set(attempt.student, []);
      map.get(attempt.student).push(attempt);
    });
    return map;
  }, [attempts]);

  const tableData = useMemo(() => {
    return rosterStudents.map((student) => {
      const studentAttempts = attemptsByStudentId.get(student.id) || [];
      const finishedAttempts = studentAttempts.filter((a) => a.status !== 'started');
      const totalScore = finishedAttempts.reduce((sum, a) => sum + (a.score || 0), 0);
      const totalTasks = finishedAttempts.reduce((sum, a) => sum + (a.total || 0), 0);
      const avgPercent = toPercent(totalScore, totalTasks);
      const bestPercent = finishedAttempts.reduce((best, a) => {
        return Math.max(best, toPercent(a.score || 0, a.total || 0));
      }, 0);
      const lastAttemptAt = studentAttempts
        .map((a) => a.created)
        .filter(Boolean)
        .sort((a, b) => new Date(b) - new Date(a))[0] || null;
      const latestAttempt = studentAttempts
        .slice()
        .sort((a, b) => new Date(b.created) - new Date(a.created))[0] || null;

      const achievements = new Set();
      const completedWorkIds = new Set();
      studentAttempts.forEach((a) => {
        if (a.achievement) achievements.add(a.achievement);
        normalizeUnlockedIds(a.unlocked_achievements).forEach((id) => achievements.add(id));
        if (a.status !== 'started') {
          const workId = a.expand?.session?.work || a.expand?.session?.mc_test;
          if (workId) completedWorkIds.add(workId);
        }
      });

      return {
        key: student.id,
        id: student.id,
        student,                    // исходная запись — для модалки правки
        name: student.name || '—',
        username: student.username || '—',
        studentClass: student.student_class || '',
        groupId: student.teaching_group || '',
        // Группы ученика в выбранном году, основная первой.
        groupIds: groupsFor[student.id] || [],
        status: student.status || 'active',
        telegramId: student.telegram_id || '',
        external: !!student.external,
        registeredAt: student.created || null,
        attemptsCount: studentAttempts.length,
        finishedCount: finishedAttempts.length,
        avgPercent,
        bestPercent,
        totalScore,
        totalTasks,
        achievementsCount: achievements.size,
        achievementIds: Array.from(achievements),
        completedWorksCount: completedWorkIds.size,
        lastAttemptAt,
        latestTestTitle: getAttemptTestTitle(latestAttempt, worksById),
      };
    });
  }, [rosterStudents, attemptsByStudentId, worksById, groupsFor]);

  // Группировка для Collapse: по учебной группе (сущность), а класс-строка —
  // фолбэк для тех, кто к группе ещё не привязан.
  // Во «Всех годах» одноимённые классы разных лет различаются годом.
  const groupLabel = useCallback((id) => {
    const g = groupsById[id];
    if (!g) return '';
    return allYearsMode && g.year ? `${g.name} · ${g.year}` : g.name;
  }, [groupsById, allYearsMode]);

  const groupedByClass = useMemo(() => {
    const groups = new Map();
    const groupIdByLabel = new Map();

    // Ученик нескольких групп показывается в каждой из них.
    tableData.forEach((student) => {
      const named = student.groupIds
        .map((id) => {
          const label = groupLabel(id);
          if (label && !groupIdByLabel.has(label)) groupIdByLabel.set(label, id);
          return label;
        })
        .filter(Boolean);
      const keys = named.length ? named : [student.studentClass || '__none__'];
      [...new Set(keys)].forEach((cls) => {
        if (!groups.has(cls)) groups.set(cls, []);
        groups.get(cls).push(student);
      });
    });

    // Сортируем классы: сначала по числу, потом буквы, "Без класса" в конец
    const sortedKeys = Array.from(groups.keys()).sort((a, b) => {
      if (a === '__none__') return 1;
      if (b === '__none__') return -1;
      return a.localeCompare(b, 'ru', { numeric: true, sensitivity: 'base' });
    });

    return sortedKeys.map((key) => {
      const students = groups.get(key);
      const avgPercent = averageOf(students);
      const totalAttempts = students.reduce((sum, s) => sum + s.attemptsCount, 0);
      return {
        key,
        label: key === '__none__' ? 'Без группы' : key,
        groupId: groupIdByLabel.get(key) || null,
        students,
        avgPercent,
        totalAttempts,
        externalCount: students.filter((s) => s.external).length,
      };
    });
  }, [tableData, groupLabel]);

  const dashboardStats = useMemo(() => {
    const totalStudents = tableData.length;
    const classCount = groupedByClass.filter((group) => group.key !== '__none__').length;
    const finishedAttempts = tableData.reduce((sum, row) => sum + row.finishedCount, 0);
    const totalAttempts = tableData.reduce((sum, row) => sum + row.attemptsCount, 0);
    const avgResult = averageOf(tableData);
    const achievements = tableData.reduce((sum, row) => sum + row.achievementsCount, 0);
    const externalCount = tableData.filter((row) => row.external).length;

    return {
      totalStudents,
      externalCount,
      classCount,
      finishedAttempts,
      totalAttempts,
      avgResult,
      achievements,
    };
  }, [tableData, groupedByClass]);

  const columns = [
    {
      title: 'Ученик',
      key: 'student',
      width: 240,
      render: (_, record) => (
        <Space direction="vertical" size={0}>
          <Button type="link" style={{ padding: 0, height: 'auto', fontWeight: 600 }} onClick={() => onOpenStudent?.(record.id)}>
            {record.name}
          </Button>
          <Text type="secondary">{record.external ? 'без аккаунта' : `@${record.username}`}</Text>
        </Space>
      ),
      sorter: (a, b) => a.name.localeCompare(b.name),
    },
    {
      title: 'Группа',
      key: 'studentClass',
      width: 150,
      render: (_, record) => {
        const named = record.groupIds.map((id) => groupNames[id]).filter(Boolean);
        const labels = named.length ? named : [record.studentClass].filter(Boolean);
        return labels.length
          ? <Space size={4} wrap>{labels.map((l) => <Tag key={l} color="geekblue">{l}</Tag>)}</Space>
          : <Text type="secondary">—</Text>;
      },
      sorter: (a, b) => (groupNames[a.groupId] || a.studentClass || '')
        .localeCompare(groupNames[b.groupId] || b.studentClass || '', 'ru'),
    },
    {
      title: 'Метки',
      key: 'flags',
      width: 190,
      render: (_, record) => (
        <Space size={4} wrap>
          {record.status === 'graduated' && <Tag color="gold">выпустился</Tag>}
          {record.status === 'left' && <Tag>выбыл</Tag>}
          {record.external && <Tag color="orange">без аккаунта</Tag>}
          {!record.telegramId && <Tag color="default" title="Результаты «Решу ЕГЭ» не сопоставятся">нет TG</Tag>}
        </Space>
      ),
      filters: [
        { text: 'Выпустился / выбыл', value: 'inactive' },
        { text: 'Без аккаунта', value: 'external' },
        { text: 'Без Telegram ID', value: 'no_tg' },
      ],
      onFilter: (value, record) => (
        value === 'inactive' ? record.status !== 'active'
          : value === 'external' ? record.external
            : !record.telegramId
      ),
    },
    {
      title: 'Попытки',
      key: 'attempts',
      width: 120,
      render: (_, record) => (
        <Text>{record.finishedCount}/{record.attemptsCount}</Text>
      ),
      sorter: (a, b) => a.attemptsCount - b.attemptsCount,
    },
    {
      title: 'Последний тест',
      key: 'latestTestTitle',
      width: 220,
      render: (_, record) => (
        <Text
          ellipsis={{ tooltip: record.latestTestTitle }}
          type={record.latestTestTitle === '—' ? 'secondary' : undefined}
        >
          {record.latestTestTitle}
        </Text>
      ),
      sorter: (a, b) => (a.latestTestTitle || '').localeCompare(b.latestTestTitle || '', 'ru'),
    },
    {
      title: 'Средний результат',
      key: 'avg',
      width: 190,
      render: (_, record) => (
        <Progress
          percent={record.avgPercent}
          size="small"
          status="active"
          format={(p) => `${p}%`}
        />
      ),
      sorter: (a, b) => a.avgPercent - b.avgPercent,
    },
    {
      title: 'Ачивки',
      dataIndex: 'achievementsCount',
      key: 'achievementsCount',
      width: 140,
      render: (_, record) => {
        if (!record.achievementsCount) return '—';
        return (
          <Popover
            trigger="click"
            title="Полученные ачивки"
            content={
              <Space wrap style={{ maxWidth: 340 }}>
                {record.achievementIds.map((achievementId) => {
                  const title = achievementsById.get(achievementId)?.title || `ID: ${achievementId}`;
                  return <Tag key={achievementId} color="gold">{title}</Tag>;
                })}
              </Space>
            }
          >
            <Button size="small" type="link">{record.achievementsCount}</Button>
          </Popover>
        );
      },
      sorter: (a, b) => a.achievementsCount - b.achievementsCount,
    },
    {
      title: 'Работы',
      dataIndex: 'completedWorksCount',
      key: 'completedWorksCount',
      width: 90,
      sorter: (a, b) => a.completedWorksCount - b.completedWorksCount,
    },
    {
      title: 'Последняя активность',
      key: 'lastAttemptAt',
      width: 190,
      render: (_, record) => (
        <Text type={record.lastAttemptAt ? undefined : 'secondary'}>
          {formatDateTime(record.lastAttemptAt)}
        </Text>
      ),
      sorter: (a, b) => new Date(a.lastAttemptAt || 0) - new Date(b.lastAttemptAt || 0),
    },
    {
      title: '',
      key: 'actions',
      width: 150,
      render: (_, record) => (
        <Space size={4}>
          {canEdit && (
            <Button
              size="small"
              icon={<EditOutlined />}
              title="Изменить профиль, доступ, статус"
              onClick={() => setEditingStudent(record.student)}
            />
          )}
          <Button size="small" onClick={() => onOpenStudent?.(record.id)}>
            Карточка
          </Button>
        </Space>
      ),
    },
  ];

  // Колонки без колонки "Группа" для таблиц внутри Collapse
  const columnsWithoutClass = useMemo(() =>
    columns.filter((c) => c.key !== 'studentClass'),
    [columns]
  );

  // Отметки живут в одном общем состоянии: секции Collapse — это разные
  // таблицы, но выбор между ними должен накапливаться.
  const rowSelection = canEdit ? {
    selectedRowKeys: selectedIds,
    preserveSelectedRowKeys: true,
    onChange: setSelectedIds,
  } : undefined;

  if (loading && tableData.length === 0) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', padding: 64 }}>
        <Spin />
      </div>
    );
  }

  return (
    <div style={{ padding: '4px 0' }}>
      <PageHeader
        title="Ученики"
        lede="Ученики ваших классов: результаты, достижения, профиль и доступ"
        actions={
          <Space wrap>
            <Select
              aria-label="Учебный год"
              style={{ width: 132 }}
              value={rosterYear}
              onChange={setYear}
              options={[
                ...yearOptions.map((y) => ({ value: y, label: y })),
                { value: ALL_YEARS, label: 'Все годы' },
              ]}
            />
            <Input.Search
              allowClear
              aria-label="Поиск ученика"
              placeholder="Имя, логин, класс"
              style={{ width: 200 }}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <Button
              icon={<MergeCellsOutlined />}
              onClick={() => setMergeOpen(true)}
              disabled={students.length < 2}
            >
              Объединить аккаунты
            </Button>
            {onOpenHeatmap && (
              <Button icon={<HeatMapOutlined />} onClick={onOpenHeatmap} title="Ошибки по темам в выбранных работах">
                Тепловая карта
              </Button>
            )}
            <Space size={4}>
              <Switch checked={showInactive} onChange={setShowInactive} size="small" aria-label="Показывать выпускников и выбывших" />
              <Text type="secondary">выпускники</Text>
            </Space>
            <Button icon={<ReloadOutlined />} onClick={loadData} loading={loading}>
              Обновить
            </Button>
          </Space>
        }
      />

      <Modal
        title={<Space><MergeCellsOutlined />Объединить аккаунты учеников</Space>}
        open={mergeOpen}
        onCancel={() => { setMergeOpen(false); setMergeSource(null); setMergeTarget(null); }}
        onOk={handleMerge}
        okText="Продолжить"
        cancelText="Отмена"
        okButtonProps={{ disabled: !mergeSource || !mergeTarget || mergeSource === mergeTarget || previewLoading || !mergePreview || !!mergePreview.error || mergePreview.dailyTestConflicts?.some(c => !dailyChoices[c.test]), loading: merging }}
        destroyOnHidden
      >
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 16 }}
          message="Используйте, когда ученик забыл пароль и завёл второй аккаунт."
          description={
            <>
              На основной аккаунт переедет всё, что связано с удаляемым: попытки, каникулярные
              и летние программы, участие в курсах, посещаемость. Пустые поля профиля (группа,
              класс, telegram) тоже подтянутся.
              <br />
              Основным лучше оставлять <strong>старый</strong> аккаунт — на нём висят группа и
              выданные программы, — а логин с паролем перенести с нового (галочка ниже).
            </>
          }
        />

        {duplicateCandidates.length > 0 && (
          <div style={{ marginBottom: 12 }}>
            <div style={{ marginBottom: 4, fontWeight: 500 }}>Похоже на дубли</div>
            <Space direction="vertical" size={4} style={{ width: '100%' }}>
              {duplicateCandidates.map(({ keep, drop }) => (
                <div key={keep.id} style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <Text>{keep.name || '—'}</Text>
                  {drop.map((student) => (
                    <Button
                      key={student.id}
                      size="small"
                      onClick={() => { setMergeSource(student.id); setMergeTarget(keep.id); }}
                    >
                      @{student.username} → @{keep.username}
                    </Button>
                  ))}
                </div>
              ))}
            </Space>
          </div>
        )}

        <div style={{ marginBottom: 12 }}>
          <div style={{ marginBottom: 4, fontWeight: 500 }}>Удаляемый аккаунт <span style={{ color: 'var(--lvl-3)' }}>(его данные переедут)</span></div>
          <Select
            style={{ width: '100%' }}
            placeholder="Выберите аккаунт для удаления"
            value={mergeSource}
            onChange={setMergeSource}
            showSearch
            optionFilterProp="label"
            options={students
              .filter(s => s.id !== mergeTarget)
              .map(s => ({
                value: s.id,
                label: `${s.name || '—'} (@${s.username}) ${s.student_class ? `· ${s.student_class}` : ''}`,
              }))}
          />
        </div>
        <div style={{ marginBottom: 12 }}>
          <div style={{ marginBottom: 4, fontWeight: 500 }}>Основной аккаунт <span style={{ color: 'var(--lvl-1)' }}>(сохранить)</span></div>
          <Select
            style={{ width: '100%' }}
            placeholder="Выберите основной аккаунт"
            value={mergeTarget}
            onChange={setMergeTarget}
            showSearch
            optionFilterProp="label"
            options={students
              .filter(s => s.id !== mergeSource)
              .map(s => ({
                value: s.id,
                label: `${s.name || '—'} (@${s.username}) ${s.student_class ? `· ${s.student_class}` : ''}`,
              }))}
          />
        </div>
        <Checkbox
          checked={mergeKeepCreds}
          onChange={(e) => setMergeKeepCreds(e.target.checked)}
          style={{ marginBottom: 12 }}
        >
          Перенести логин и пароль удаляемого аккаунта
          <div style={{ color: 'var(--ink-3)', fontSize: 12 }}>
            Ученик продолжит входить теми данными, которые помнит
          </div>
        </Checkbox>

        <DailyMergeChoices conflicts={mergePreview?.dailyTestConflicts} choices={dailyChoices} onChange={setDailyChoices} />
        {mergeSource && mergeTarget && mergeSource !== mergeTarget && (() => {
          const src = students.find(s => s.id === mergeSource);
          const tgt = students.find(s => s.id === mergeTarget);

          if (previewLoading) {
            return <Alert type="info" showIcon message="Считаем, что переедет…" icon={<Spin size="small" />} />;
          }
          if (mergePreview?.error) {
            return <Alert type="error" showIcon message={`Не удалось посчитать: ${mergePreview.error}`} />;
          }
          if (!mergePreview) return null;

          const counts = mergePreview.counts || {};
          const moved = MERGE_ENTITY_LABELS
            .filter(([key]) => counts[key] > 0)
            .map(([key, label]) => `${counts[key]} ${label}`);
          const profile = (mergePreview.profileFields || [])
            .map((field) => MERGE_PROFILE_LABELS[field] || field);

          return (
            <Alert
              type="info"
              showIcon
              message={`@${src?.username} → @${tgt?.username}`}
              description={
                <div style={{ fontSize: 13 }}>
                  <div>Переедет: {moved.length ? moved.join(', ') : 'нечего переносить'}</div>
                  {profile.length > 0 && <div>Дополнится профиль: {profile.join(', ')}</div>}
                  <div>После объединения ученик входит под <strong>@{mergePreview.resultUsername}</strong></div>
                  <div style={{ color: 'var(--lvl-3)' }}>Аккаунт @{src?.username} будет удалён</div>
                </div>
              }
            />
          );
        })()}
      </Modal>

      {canEdit && selectedIds.length > 0 && (
        <Alert
          type="info"
          style={{ marginBottom: 16 }}
          message={(
            <Space wrap size="middle">
              <Text strong>{`Выбрано: ${selectedIds.length}`}</Text>
              <Select
                size="small"
                style={{ width: 190 }}
                placeholder="Перевести в группу"
                value={null}
                disabled={bulkBusy}
                onChange={(v) => runBulk(BULK_ACTIONS.GROUP, v)}
                options={[
                  { value: '', label: 'Без группы' },
                  ...groups.map((g) => ({
                    value: g.id,
                    label: `${g.name}${g.year ? ` · ${g.year}` : ''}`,
                  })),
                ]}
              />
              <Select
                size="small"
                style={{ width: 160 }}
                placeholder="Статус"
                value={null}
                disabled={bulkBusy}
                onChange={(v) => runBulk(BULK_ACTIONS.STATUS, v)}
                options={[
                  { value: 'active', label: 'Учится' },
                  { value: 'graduated', label: 'Выпустился' },
                  { value: 'left', label: 'Выбыл' },
                ]}
              />
              <Select
                size="small"
                style={{ width: 190 }}
                placeholder="Передать учителю"
                value={null}
                disabled={bulkBusy}
                onChange={(v) => runBulk(BULK_ACTIONS.OWNER, v)}
                options={teachersList
                  .filter((t) => t.username !== 'journal-sync')
                  .map((t) => ({ value: t.id, label: t.name || t.username }))}
              />
              <Button size="small" type="text" onClick={() => setSelectedIds([])}>
                Снять выбор
              </Button>
            </Space>
          )}
        />
      )}

      <StatRow cols={4} style={{ marginBottom: 16 }}>
        <Stat
          label="Ученики"
          value={dashboardStats.totalStudents}
          sub={`${dashboardStats.classCount} классов${dashboardStats.externalCount ? ` · без аккаунта ${dashboardStats.externalCount}` : ''}`}
        />
        <Stat label="Завершено попыток" value={dashboardStats.finishedAttempts} sub={`из ${dashboardStats.totalAttempts}`} />
        <Stat
          label="Средний результат"
          value={`${dashboardStats.avgResult}%`}
          sub="по завершённым работам"
          accent={dashboardStats.avgResult >= 70 ? 'var(--lvl-1)' : dashboardStats.avgResult >= 40 ? 'var(--lvl-2)' : 'var(--lvl-3)'}
        />
        <Stat label="Достижения" value={dashboardStats.achievements} sub="разблокировано всего" />
      </StatRow>

      {tableData.length === 0 ? (
        <Empty
          description={search
            ? 'Никого не нашлось'
            : allYearsMode ? 'Учеников пока нет' : `В ${rosterYear} учебном году учеников нет`}
          style={{ padding: '48px 0' }}
        >
          {!search && !allYearsMode && <Button onClick={() => setYear(ALL_YEARS)}>Показать все годы</Button>}
        </Empty>
      ) : (
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
            <TeamOutlined style={{ color: 'var(--ink-3)' }} />
            <span style={{ fontWeight: 600, fontSize: 14, color: 'var(--ink)' }}>Классы и ученики</span>
          </div>
          <Collapse
            // Смена года или поиск — заново раскрываем: при поиске видно всех найденных.
            key={`${rosterYear}|${search ? 'q' : ''}`}
            defaultActiveKey={search || groupedByClass.length <= 4 ? groupedByClass.map((g) => g.key) : []}
            className="spd-collapse"
            items={groupedByClass.map((group) => ({
              key: group.key,
              label: (
                <Space size={12} wrap>
                  <TeamOutlined />
                  <Text strong>{group.label}</Text>
                  <Tag>{group.students.length} уч.</Tag>
                  {group.externalCount > 0 && <Tag color="orange">без аккаунта: {group.externalCount}</Tag>}
                  <Tag color={group.avgPercent >= 70 ? 'green' : group.avgPercent >= 40 ? 'blue' : 'default'}>
                    Средний: {group.avgPercent}%
                  </Tag>
                  <Text type="secondary">
                    Попыток: {group.totalAttempts}
                  </Text>
                  {group.groupId && (
                    <Button
                      size="small"
                      type="link"
                      style={{ padding: 0 }}
                      onClick={(e) => { e.stopPropagation(); navigate(`/app/groups/${group.groupId}`); }}
                    >
                      Открыть класс
                    </Button>
                  )}
                </Space>
              ),
              children: (
                <Table
                  columns={columnsWithoutClass}
                  dataSource={group.students}
                  rowSelection={rowSelection}
                  size="small"
                  pagination={group.students.length > 20 ? { pageSize: 20 } : false}
                  scroll={{ x: 920 }}
                />
              ),
            }))}
          />
        </div>
      )}

      <StudentEditModal
        open={!!editingStudent}
        student={editingStudent}
        onClose={() => setEditingStudent(null)}
        onSaved={loadData}
        onDeleted={loadData}
      />
    </div>
  );
};

export default StudentProgressDashboard;
