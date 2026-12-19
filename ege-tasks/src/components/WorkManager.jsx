import { lazy, Suspense, useState, useEffect, useCallback, useMemo, useRef, useDeferredValue } from 'react';
import { Button, Tag, Empty, Spin, Modal, Typography, Tabs, Input, Select, Progress, Tooltip, App, Dropdown } from 'antd';
import {
  DeleteOutlined, SendOutlined, ReloadOutlined, EyeOutlined, EditOutlined,
  RightOutlined, InboxOutlined, SolutionOutlined, TeamOutlined,
  ClockCircleOutlined, SearchOutlined, SortAscendingOutlined, FormOutlined,
  PushpinOutlined, PushpinFilled, FolderOutlined, FolderAddOutlined, DownOutlined, FileDoneOutlined,
  ShareAltOutlined, CopyOutlined, UserOutlined, SwapOutlined, ImportOutlined,
  ExperimentOutlined, TrophyOutlined, ReadOutlined, CameraOutlined, MoreOutlined, TagsOutlined, NodeIndexOutlined, HeatMapOutlined,
} from '@ant-design/icons';
import { api } from '../services/pocketbase';
import { useReferenceData } from '../contexts/ReferenceDataContext';
import { useAuth } from '../contexts/AuthContext';
import { useNavigate } from 'react-router-dom';
import useIsMobile from '../hooks/useIsMobile';
import SessionPanel from './worksheet/SessionPanel';
import WorkShowPanel from './worksheet/WorkShowPanel';
import LoadMoreSentinel from './worksheet/LoadMoreSentinel';
import WorkLessonLinks from './worksheet/WorkLessonLinks';
import ParallelVariantsModal from './worksheet/ParallelVariantsModal';
import RelatedWorksModal from './worksheet/RelatedWorksModal';
import RepeatedErrorsModal from './worksheet/RepeatedErrorsModal';
import ScanBlankModal from './worksheet/ScanBlankModal';
import SendToMarathonModal from './worksheet/SendToMarathonModal';
import GeneratorSheetsTab from './worksheet/GeneratorSheetsTab';
import WorkClassTag from './worksheet/WorkClassTag';
import { WorkClassEditor } from './worksheet/WorkClassField';
import useWorkClassGroups from '../hooks/useWorkClassGroups';
import {
  getWorkClass, groupWorkClass, matchesWorkClass, matchesWorkSearch,
  workClassFields, workClassKey, workClassMarker,
} from '../utils/workClass';
import { getWorkFolderPath, indexWorkFolders, isInWorkFolder, workFolderKey, workFolderLabel } from '../utils/workFolders';
import { variantTaskIds } from '../utils/workShowLink';
import { summarizeWorkStats } from '../utils/workStats';
import ResultWorkspace from './results/ResultWorkspace';
import MathRenderer from './MathRenderer';
import { PageHeader, StatRow, Stat, FilterRow } from '../ui';
import './WorkManager.css';
import { TOPIC_SELECT, topicOptionLabel } from './shared/topicSelect';

const DailyLibraryTab = lazy(() => import('./worksheet/DailyLibraryTab'));
const { Text } = Typography;
const { Option } = Select;
const UNFILED = '__none__';
const PINNED = '__pinned__';
const COLLAPSED_WORK_FOLDERS = 'wm.collapsedWorkFolders';
// Карточек за порцию: сотни карточек с дюжиной кнопок каждая рисовались разом.
const WORK_CARDS_PAGE = 40;

const WorkManager = ({ onEditWork, onEditMCTest }) => {
  const { message, modal } = App.useApp();
  const { topics } = useReferenceData();
  const { canEdit, canDelete, aiEnabled, teacher, isSuperAdmin } = useAuth();
  const navigate = useNavigate();
  const isMobile = useIsMobile();

  const [activeTab, setActiveTab] = useState('works');
  const [searchText, setSearchText] = useState('');
  // Список фильтруется по отложенному запросу: поле ввода не ждёт перерисовки
  // сотен карточек на каждую букву.
  const searchQuery = useDeferredValue(searchText);
  const [classFilter, setClassFilter] = useState(null);
  const classGroups = useWorkClassGroups();
  const classGroupsById = useMemo(() => new Map(classGroups.map(group => [group.id, group])), [classGroups]);
  const hasSearch = Boolean(searchQuery.trim());
  const showMcTests = hasSearch || activeTab === 'mc';
  const topicsById = useMemo(() => new Map(topics.map(topic => [topic.id, topic])), [topics]);
  const [mcTests, setMcTests] = useState([]);
  const [mcSessionsByTest, setMcSessionsByTest] = useState({});
  const [mcAttemptsByTest, setMcAttemptsByTest] = useState({});
  const [mcExpandedId, setMcExpandedId] = useState(null);
  const [mcLoading, setMcLoading] = useState(false);

  const [works, setWorks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [workStats, setWorkStats] = useState({});
  const [sessionsByWork, setSessionsByWork] = useState({});
  const [expandedWorkId, setExpandedWorkId] = useState(null);
  const [resultsSessionId, setResultsSessionId] = useState(null);
  const [previewVariants, setPreviewVariants] = useState({});
  const [previewLoading, setPreviewLoading] = useState({});

  // Filters
  const [relatedWork, setRelatedWork] = useState(null);
  const [repeatedErrorsOpen, setRepeatedErrorsOpen] = useState(false);
  const openRelated = (event, work) => {
    event.stopPropagation();
    setRelatedWork(work);
  };
  const [parallelOpen, setParallelOpen] = useState(false);
  const [parallelBase, setParallelBase] = useState([]);
  const [parallelWork, setParallelWork] = useState(null);
  const [parallelExclude, setParallelExclude] = useState([]);
  const openParallel = async (e, work) => {
    e.stopPropagation();
    try {
      const vars = await api.getVariantsByWork(work.id);
      const tasks = variantTaskIds(vars[0]);
      if (!tasks.length) { message.warning('В первом варианте работы нет задач'); return; }
      setParallelBase(tasks.map(id => ({ id })));
      // Задачи ОСТАЛЬНЫХ вариантов работы в параллели попадать не должны —
      // иначе «дубль» повторит вариант 2 оригинала и списывание не отследить.
      const baseIds = new Set(tasks);
      const others = vars.slice(1).flatMap(variantTaskIds).filter(id => !baseIds.has(id));
      setParallelExclude([...new Set(others)]);
      setParallelWork({ ...work, ...workClassFields(getWorkClass(work)) });
      setParallelOpen(true);
    } catch (err) {
      message.error('Не удалось загрузить работу');
    }
  };

  const [scanWork, setScanWork] = useState(null); // работа, для которой сканируем бланки
  const [marathonWork, setMarathonWork] = useState(null); // работа, которую отправляем в марафон

  // ── Общие работы (шаринг, v3.9.118) ──
  const [sharedWorks, setSharedWorks] = useState([]);
  const [sharedLoading, setSharedLoading] = useState(false);
  const [cloningId, setCloningId] = useState(null);

  const loadSharedWorks = useCallback(async () => {
    setSharedLoading(true);
    try {
      setSharedWorks(await api.getSharedWorks());
    } catch (err) {
      console.error('Error loading shared works:', err);
      message.error('Ошибка загрузки общих работ');
    }
    setSharedLoading(false);
  }, [message]);

  // Владелец записи (или запись без owner — легаси) может управлять шарингом.
  const canShareWork = (work) => canEdit
    && (isSuperAdmin || !work.owner || work.owner === teacher?.id);

  const handleShareToggle = async (e, work) => {
    e.stopPropagation();
    const next = work.visibility === 'shared' ? 'private' : 'shared';
    try {
      await api.setWorkVisibility(work.id, next);
      setWorks(prev => prev.map(w => (w.id === work.id ? { ...w, visibility: next } : w)));
      message.success(next === 'shared'
        ? 'Работа теперь общая — коллеги увидят её во вкладке «Общие работы»'
        : 'Работа снова личная');
    } catch (err) {
      message.error('Не удалось изменить видимость');
    }
  };

  // ── Передача работы другому учителю (v3.9.121) ──
  const [transferWork, setTransferWork] = useState(null); // работа в модалке передачи
  const [transferTo, setTransferTo] = useState(null);
  const [teachersList, setTeachersList] = useState(null);
  const [transferBusy, setTransferBusy] = useState(false);

  const openTransfer = async (e, work) => {
    e.stopPropagation();
    setTransferTo(null);
    setTransferWork(work);
    if (teachersList === null) {
      try {
        setTeachersList(await api.getTeachers());
      } catch {
        setTeachersList([]);
        message.error('Не удалось загрузить список учителей');
      }
    }
  };

  const handleTransferWork = async () => {
    if (!transferWork || !transferTo) return;
    setTransferBusy(true);
    try {
      await api.transferWork(transferWork.id, transferTo);
      message.success('Работа и её выдачи переданы');
      setTransferWork(null);
      setTransferTo(null);
      loadWorks();
    } catch (err) {
      console.error('Error transferring work:', err);
      message.error('Не удалось передать работу');
    } finally {
      setTransferBusy(false);
    }
  };

  const handleCloneWork = async (work) => {
    setCloningId(work.id);
    try {
      const rec = await api.cloneWork(work.id);
      message.success(`Скопировано в «Мои работы»: ${rec.title}`);
      loadWorks(); // чтобы копия сразу была в списке «Контрольные работы»
    } catch (err) {
      console.error('Error cloning work:', err);
      message.error('Не удалось клонировать работу');
    }
    setCloningId(null);
  };

  const [statusFilter, setStatusFilter] = useState('active');
  const [topicFilter, setTopicFilter] = useState(null);
  const [sortBy, setSortBy] = useState('date_desc');
  const [folderFilter, setFolderFilter] = useState(null);
  // Сколько карточек отрисовано; остальные — по мере прокрутки (LoadMoreSentinel).
  // Сбрасывается только при смене фильтров и поиска: правка работы (закрепить,
  // папка, пришла сводка) не должна обрезать уже прокрученный список.
  const [cardLimit, setCardLimit] = useState(WORK_CARDS_PAGE);
  useEffect(() => {
    setCardLimit(WORK_CARDS_PAGE);
  }, [statusFilter, topicFilter, folderFilter, classFilter, searchQuery, sortBy]);
  const showMoreCards = useCallback(() => setCardLimit(prev => prev + WORK_CARDS_PAGE), []);
  const [workFolderPaths, setWorkFolderPaths] = useState([]);
  const [folderEditor, setFolderEditor] = useState(null);
  const [folderEditorSaving, setFolderEditorSaving] = useState(false);
  const [folderModalWork, setFolderModalWork] = useState(null); // работа, которой задаём папку
  const [folderDestination, setFolderDestination] = useState(null);
  const [folderInput, setFolderInput] = useState('');
  const [folderSaving, setFolderSaving] = useState(false);
  const [collapsedFolders, setCollapsedFolders] = useState(() => {
    try {
      const saved = localStorage.getItem(COLLAPSED_WORK_FOLDERS);
      if (saved) return new Set(JSON.parse(saved));
      const previous = JSON.parse(localStorage.getItem('wm.collapsedFolders') || '[]');
      return new Set(previous.map(key => key === PINNED || key === UNFILED ? key : workFolderKey([key])));
    } catch {
      return new Set();
    }
  });
  const toggleFolderCollapse = (key) => {
    setCollapsedFolders(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      try { localStorage.setItem(COLLAPSED_WORK_FOLDERS, JSON.stringify([...next])); } catch { /* noop */ }
      return next;
    });
  };

  // Сводка карточек (выдачи, попытки, средний балл) — одним запросом к хуку
  // work-stats и НЕ блокирует список: работы видны сразу, цифры дозагружаются.
  // statsRequest отсекает ответ на устаревший список (быстрая смена фильтра).
  const statsRequest = useRef(0);
  const loadStats = useCallback(async (workList) => {
    const request = ++statsRequest.current;
    const ids = workList.map(w => w.id);
    if (!ids.length) {
      setWorkStats({});
      return;
    }
    try {
      const stats = await api.getWorkStats(ids);
      if (request === statsRequest.current) setWorkStats(stats);
    } catch (error) {
      console.error('Error loading work stats:', error);
      if (request === statsRequest.current) setWorkStats({});
    }
  }, []);

  // Load works
  const worksRequest = useRef(0);
  const loadWorks = useCallback(async () => {
    const request = ++worksRequest.current;
    setLoading(true);
    try {
      const archived = statusFilter === 'archived';
      const data = await api.getWorks({
        includeArchived: statusFilter === 'all',
        archived,
        topic: topicFilter || undefined,
      });
      if (request !== worksRequest.current) return;
      setWorks(data);
      setSessionsByWork({});
      setLoading(false);
      loadStats(data);
      return;
    } catch (err) {
      console.error('Error loading works:', err);
      message.error('Ошибка загрузки работ');
    }
    if (request === worksRequest.current) setLoading(false);
  }, [statusFilter, topicFilter, loadStats]);

  useEffect(() => {
    loadWorks();
  }, [loadWorks]);

  useEffect(() => {
    let active = true;
    api.getWorkFolders().then(paths => {
      if (active) setWorkFolderPaths(paths);
    }).catch(error => {
      if (active) console.error('Error loading work folders:', error);
    });
    return () => { active = false; };
  }, [teacher?.id]);

  // Load MC tests + sessions/attempts
  const loadMcTests = useCallback(async () => {
    setMcLoading(true);
    try {
      const tests = await api.getMCTests();
      setMcTests(tests);
      // Выдачи всех тестов и их попытки — пачкой, а не по два запроса на тест.
      const sessions = await api.getSessionsByMCTests(tests.map(mc => mc.id));
      const attempts = sessions.length
        ? await api.getAttemptsBySessions(sessions.map(s => s.id), { fields: 'id,session' })
        : [];
      const sessByTest = {};
      const attByTest = {};
      const testOfSession = new Map();
      tests.forEach(mc => { sessByTest[mc.id] = []; attByTest[mc.id] = []; });
      sessions.forEach(s => {
        (sessByTest[s.mc_test] || (sessByTest[s.mc_test] = [])).push(s);
        testOfSession.set(s.id, s.mc_test);
      });
      attempts.forEach(a => {
        const testId = testOfSession.get(a.session);
        if (testId) (attByTest[testId] || (attByTest[testId] = [])).push(a);
      });
      setMcSessionsByTest(sessByTest);
      setMcAttemptsByTest(attByTest);
    } catch (err) {
      console.error('Error loading MC tests:', err);
      message.error('Ошибка загрузки MC-тестов');
    }
    setMcLoading(false);
  }, [message]);

  useEffect(() => {
    if (showMcTests) loadMcTests();
  }, [showMcTests, loadMcTests]);

  // Общие работы перезагружаем при каждом входе на вкладку (могли поделиться/клонировать)
  useEffect(() => {
    if (activeTab === 'shared') loadSharedWorks();
  }, [activeTab, loadSharedWorks]);

  const handleDeleteMcTest = (e, mcId, mcTitle) => {
    e.stopPropagation();
    modal.confirm({
      title: `Удалить «${mcTitle || 'тест'}»?`,
      content: 'Также будут удалены все связанные сессии и попытки. Действие необратимо.',
      okText: 'Удалить',
      okButtonProps: { danger: true },
      cancelText: 'Отмена',
      onOk: async () => {
        try {
          await api.deleteMCTest(mcId);
          message.success('Тест удалён');
          setMcTests([]);
          loadMcTests();
        } catch (err) {
          message.error('Ошибка: ' + (err.message || ''));
        }
      },
    });
  };

  // Load variants for preview
  const loadVariants = useCallback(async (workId) => {
    if (previewVariants[workId]) return;
    setPreviewLoading(prev => ({ ...prev, [workId]: true }));
    try {
      const variants = await api.getVariantsByWork(workId);
      setPreviewVariants(prev => ({ ...prev, [workId]: variants }));
    } catch (err) {
      console.error('Error loading variants:', err);
      message.error('Ошибка загрузки вариантов');
    }
    setPreviewLoading(prev => ({ ...prev, [workId]: false }));
  }, [previewVariants]);

  // Выдачи работы — только у раскрытой карточки (список нужен для выбора
  // выдачи в «Результатах»); перечитываем при каждом раскрытии: выдачу могли
  // создать во вкладке «Выдача».
  const loadWorkSessions = useCallback(async (workId) => {
    const sessions = await api.getSessionsByWork(workId);
    setSessionsByWork(prev => ({ ...prev, [workId]: sessions }));
  }, []);

  // Expand/collapse card
  const toggleExpanded = useCallback((workId) => {
    setExpandedWorkId(prev => {
      const newId = prev === workId ? null : workId;
      if (newId) {
        loadVariants(newId);
        loadWorkSessions(newId);
      }
      return newId;
    });
    setResultsSessionId(null);
  }, [loadVariants, loadWorkSessions]);

  // Delete work
  const handleDelete = (e, workId, workTitle) => {
    e.stopPropagation();
    Modal.confirm({
      title: 'Удалить работу?',
      content: `Вы уверены, что хотите удалить работу «${workTitle}»? Все варианты, сессии и результаты учеников будут удалены.`,
      okText: 'Удалить',
      okType: 'danger',
      cancelText: 'Отмена',
      onOk: async () => {
        try {
          await api.deleteWork(workId);
          setWorks(prev => prev.filter(w => w.id !== workId));
          if (expandedWorkId === workId) setExpandedWorkId(null);
          message.success(`Работа «${workTitle}» удалена`);
        } catch (err) {
          message.error('Ошибка при удалении');
        }
      },
    });
  };

  // Archive/unarchive
  const handlePinToggle = async (e, work) => {
    e.stopPropagation();
    const next = !work.is_pinned;
    setWorks(prev => prev.map(w => (w.id === work.id ? { ...w, is_pinned: next } : w)));
    try {
      await api.updateWork(work.id, { is_pinned: next });
    } catch (error) {
      message.error('Не удалось изменить закрепление');
      setWorks(prev => prev.map(w => (w.id === work.id ? { ...w, is_pinned: !next } : w)));
    }
  };

  const openFolderModal = (e, work) => {
    e.stopPropagation();
    const path = getWorkFolderPath(work);
    setFolderDestination(path.length ? workFolderKey(path) : null);
    setFolderInput('');
    setFolderModalWork(work);
  };

  const handleSaveFolder = async () => {
    if (!folderModalWork || folderSaving) return;
    const name = folderInput.trim();
    const parent = folderDestination ? folderIndex.folders.get(folderDestination) : null;
    if (folderDestination && !parent) {
      message.error('Выберите папку ещё раз');
      return;
    }
    const path = name ? [...(parent?.path || []), name] : (parent?.path || []);
    const key = workFolderKey(path);
    if (key === workFolderKey(getWorkFolderPath(folderModalWork))) {
      setFolderModalWork(null);
      return;
    }

    const id = folderModalWork.id;
    setFolderSaving(true);
    try {
      const saved = await api.updateWork(id, {
        folder: path[0] || '',
        folderPath: path.length > 1 ? path : null,
      });
      setWorks(prev => prev.map(w => (w.id === id ? { ...w, folder: saved.folder, folder_path: saved.folder_path } : w)));
      if (workFolderKey(getWorkFolderPath(saved)) !== key) {
        message.error('Не удалось сохранить выбранную папку');
        return;
      }
      setFolderModalWork(null);
      message.success(path.length ? `Работа в папке «${workFolderLabel(path)}»` : 'Работа убрана из папки');
    } catch {
      message.error('Не удалось сохранить папку');
    } finally {
      setFolderSaving(false);
    }
  };

  const handleArchiveToggle = async (e, work) => {
    e.stopPropagation();
    try {
      if (work.archived) {
        await api.unarchiveWork(work.id);
        message.success('Работа возвращена из архива');
      } else {
        await api.archiveWork(work.id);
        message.success('Работа перемещена в архив');
      }
      await loadWorks();
    } catch (error) {
      message.error('Ошибка при архивировании');
    }
  };

  // Navigate to editor
  const handleEditWork = (e, workId) => {
    e.stopPropagation();
    onEditWork?.(workId);
  };

  // Computed stats for hero cards
  const heroStats = useMemo(() => summarizeWorkStats(works, workStats), [works, workStats]);

  const classFilterOptions = useMemo(() => {
    const options = new Map();
    const addOption = marker => {
      const value = workClassKey(marker);
      if (!value || options.has(value)) return;
      const label = typeof marker === 'number' ? `${marker} класс` : workClassMarker(marker)?.label;
      if (label) options.set(value, { value, label });
    };
    classGroups.forEach(group => addOption(groupWorkClass(group)));
    [...works, ...sharedWorks].forEach(work => addOption(getWorkClass(work)));
    mcTests.forEach(test => addOption(Number(test.class_number)));
    return [...options.values()];
  }, [classGroups, works, sharedWorks, mcTests]);

  const folderIndex = useMemo(() => indexWorkFolders(works, workFolderPaths), [works, workFolderPaths]);
  const personalFolders = useMemo(() => indexWorkFolders(
    works.filter(work => work.owner === teacher?.id || (isSuperAdmin && !work.owner)),
    workFolderPaths,
  ).folders, [works, teacher?.id, isSuperAdmin, workFolderPaths]);
  const folderOptions = useMemo(() => [...folderIndex.folders.values()]
    .map(({ key, path }) => ({ value: key, label: workFolderLabel(path) }))
    .sort((a, b) => a.label.localeCompare(b.label, 'ru')), [folderIndex]);
  // Сохраняем путь при смене фильтров, даже если в папке больше нет видимых работ.
  const activeFolderPath = useMemo(() => (
    folderFilter && folderFilter !== UNFILED ? JSON.parse(folderFilter) : []
  ), [folderFilter]);

  const manageFolder = async (action, from, path) => {
    try {
      const result = await api.manageWorkFolder(action, { from, path });
      if (result.works?.length) {
        const changes = new Map(result.works.map(({ id, folder }) => [id, folder]));
        setWorks(prev => prev.map(work => {
          const folder = changes.get(work.id);
          return folder ? { ...work, folder: folder[0] || '', folder_path: folder.length > 1 ? folder : null } : work;
        }));
      }
      if (from && activeFolderPath.length && isInWorkFolder(activeFolderPath, from)) {
        setFolderFilter(action === 'delete'
          ? (result.to.length ? workFolderKey(result.to) : null)
          : workFolderKey([...path, ...activeFolderPath.slice(from.length)]));
      }
      setWorkFolderPaths(result.paths);
      if (action !== 'delete') {
        setCollapsedFolders(prev => {
          const next = new Set(prev);
          for (let depth = 1; depth < path.length; depth++) next.delete(workFolderKey(path.slice(0, depth)));
          try { localStorage.setItem(COLLAPSED_WORK_FOLDERS, JSON.stringify([...next])); } catch { /* noop */ }
          return next;
        });
      }
    } catch (error) {
      message.error(error.response?.message || 'Не удалось сохранить изменения папки');
      throw error;
    }
  };

  const saveFolderEditor = async () => {
    const name = folderEditor?.name.trim();
    if (!name || folderEditorSaving) return;
    const { from, parent } = folderEditor;
    const path = [...parent, name];
    if (from && workFolderKey(from) === workFolderKey(path)) {
      setFolderEditor(null);
      return;
    }
    setFolderEditorSaving(true);
    try {
      await manageFolder(from ? 'move' : 'create', from, path);
      setFolderEditor(null);
    } catch {
      // Оставляем диалог открытым для исправления.
    } finally {
      setFolderEditorSaving(false);
    }
  };

  const folderActions = folder => (
    <Dropdown
      trigger={['click']}
      menu={{
        items: [
          { key: 'add', label: 'Новая подпапка', icon: <FolderAddOutlined /> },
          { key: 'edit', label: 'Переименовать или переместить', icon: <EditOutlined /> },
          { key: 'delete', label: 'Удалить папку', icon: <DeleteOutlined />, danger: true },
        ],
        onClick: ({ key }) => {
          const { path, name } = folder;
          if (key === 'add') setFolderEditor({ parent: path, name: '' });
          if (key === 'edit') setFolderEditor({ from: path, parent: path.slice(0, -1), name });
          if (key === 'delete') modal.confirm({
            title: `Удалить папку «${workFolderLabel(path)}»?`,
            content: path.length === 1
              ? 'Подпапки тоже будут удалены. Все работы этой ветки переместятся в «Без папки».'
              : 'Подпапки тоже будут удалены. Все работы этой ветки переместятся в родительскую папку.',
            okText: 'Удалить папку',
            okButtonProps: { danger: true },
            cancelText: 'Отмена',
            onOk: () => manageFolder('delete', path),
          });
        },
      }}
    >
      <Button type="text" size="small" icon={<MoreOutlined />} aria-label={`Действия с папкой «${folder.name}»`} />
    </Dropdown>
  );

  // Filtered + sorted works
  const filteredWorks = useMemo(() => {
    let result = works.filter(work => {
      const workClass = getWorkClass(work);
      return matchesWorkClass(classFilter, workClass)
        && (!hasSearch || matchesWorkSearch(
          searchQuery, workClass, work.title, topicOptionLabel(work.expand?.topic), workFolderLabel(getWorkFolderPath(work)),
          classGroupsById.get(workClass?.groupId)?.name,
        ));
    });

    // Filter by status (has attempts)
    if (statusFilter === 'with_attempts') {
      result = result.filter(w => (workStats[w.id]?.attempts || 0) > 0);
    }

    // Filter by folder
    if (folderFilter === UNFILED) {
      result = result.filter(w => !w.folder);
    } else if (activeFolderPath.length) {
      result = result.filter(w => isInWorkFolder(getWorkFolderPath(w), activeFolderPath));
    }

    // Sort
    switch (sortBy) {
      case 'date_desc':
        result.sort((a, b) => new Date(b.created) - new Date(a.created));
        break;
      case 'date_asc':
        result.sort((a, b) => new Date(a.created) - new Date(b.created));
        break;
      case 'attempts':
        result.sort((a, b) => (workStats[b.id]?.attempts || 0) - (workStats[a.id]?.attempts || 0));
        break;
      case 'avg_score':
        result.sort((a, b) => (workStats[b.id]?.avgScore ?? -1) - (workStats[a.id]?.avgScore ?? -1));
        break;
      default:
        break;
    }

    // Закреплённые — наверх (стабильная сортировка сохраняет порядок внутри групп).
    result.sort((a, b) => (b.is_pinned ? 1 : 0) - (a.is_pinned ? 1 : 0));

    return result;
  }, [works, statusFilter, sortBy, folderFilter, activeFolderPath, workStats, classFilter, hasSearch, searchQuery, classGroupsById]);

  const visibleFolderIndex = useMemo(() => indexWorkFolders(
    folderFilter ? filteredWorks : filteredWorks.filter(work => !work.is_pinned),
    workFolderPaths.filter(path => !activeFolderPath.length || isInWorkFolder(path, activeFolderPath)),
  ), [filteredWorks, folderFilter, workFolderPaths, activeFolderPath]);
  const showEmptyFolders = !hasSearch && !classFilter && folderFilter !== UNFILED
    && visibleFolderIndex.root.children.length > 0;


  // Последняя выдача работы — из сводки (бейдж «Приём открыт/закрыт»).
  const getSessionForWork = (workId) => workStats[workId]?.session || null;

  // Score color — использует токены Hybrid
  const getScoreColor = (score) => {
    if (score === null || score === undefined) return 'var(--ink-4)';
    if (score >= 80) return 'var(--lvl-1)';
    if (score >= 60) return 'var(--lvl-2)';
    return 'var(--lvl-3)';
  };

  // Loading skeleton
  if (loading && works.length === 0) {
    return (
      <div className="wm-dashboard">
        <div className="wm-skeleton-grid">
          {[1, 2, 3, 4].map(i => <div key={i} className="wm-skeleton-card" />)}
        </div>
        {[1, 2, 3].map(i => <div key={i} className="wm-skeleton-section" />)}
      </div>
    );
  }

  // Render variant preview tab content
  const renderVariantPreview = (workId) => {
    const variants = previewVariants[workId];
    const isLoading = previewLoading[workId];

    if (isLoading) {
      return <div style={{ textAlign: 'center', padding: 24 }}><Spin /></div>;
    }

    if (!variants || variants.length === 0) {
      return <Empty description="Нет вариантов" />;
    }

    return (
      <Tabs
        size="small"
        type="card"
        items={variants.map((variant, idx) => ({
          key: variant.id,
          label: `Вариант ${variant.number || idx + 1}`,
          children: (
            <div className="wm-variant-preview">
              {(variant.expand?.tasks || []).map((task, tIdx) => {
                const taskImageUrl = api.getTaskImageUrl(task);

                return (
                  <div key={task.id} className="wm-variant-task">
                    <div className="wm-variant-task-num">{tIdx + 1}</div>
                    <div className="wm-variant-task-content">
                      <div style={{ display: 'flex', gap: 6, marginBottom: 4, flexWrap: 'wrap' }}>
                        {task.code && <Tag style={{ margin: 0 }}>{task.code}</Tag>}
                        {task.difficulty && (
                          <Tag
                            style={{ margin: 0 }}
                            color={{ 1: 'green', 2: 'orange', 3: 'red', 4: 'purple', 5: 'cyan' }[task.difficulty] || 'default'}
                          >
                            {{ 1: 'Базовый', 2: 'Средний', 3: 'Повышенный', 4: 'Высокий', 5: 'Олимпиадный' }[task.difficulty] || `Ур.${task.difficulty}`}
                          </Tag>
                        )}
                      </div>
                      <MathRenderer text={task.statement_md} />
                      {taskImageUrl && (
                        <div className="wm-variant-task-image">
                          <img src={taskImageUrl} alt="" />
                        </div>
                      )}
                      <div className="wm-variant-task-answer">
                        <Text type="secondary">Ответ: </Text>
                        <MathRenderer text={task.answer} />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ),
        }))}
      />
    );
  };

  const openClassEditor = (e, work) => {
    e.stopPropagation();
    let value = getWorkClass(work);
    modal.confirm({
      title: 'Класс или группа работы',
      content: <WorkClassEditor initialValue={value} groups={classGroups} onChange={next => { value = next; }} />,
      okText: 'Сохранить',
      cancelText: 'Отмена',
      onOk: async () => {
        if (value && typeof value === 'object' && !value.label.trim()) {
          message.warning('Введите название метки');
          throw new Error('Пустая метка работы');
        }
        try {
          const patch = workClassFields(value);
          await api.updateWork(work.id, patch);
          setWorks(prev => prev.map(item => item.id === work.id ? { ...item, ...patch } : item));
          message.success('Класс работы сохранён');
        } catch (error) {
          message.error('Не удалось сохранить класс работы');
          throw error;
        }
      },
    });
  };

  // Телефон: действия карточки — одним меню «⋯» (иконки по наведению мыши на
  // сенсорном экране не видны, а одиннадцать в ряд не помещаются).
  const mobileMenuItems = (work) => [
    canEdit && onEditWork && { key: 'edit', icon: <EditOutlined />, label: 'Редактировать' },
    canEdit && { key: 'pin', icon: <PushpinOutlined />, label: work.is_pinned ? 'Открепить' : 'Закрепить наверху' },
    canEdit && { key: 'class', icon: <TagsOutlined />, label: 'Класс работы' },
    canEdit && { key: 'folder', icon: <FolderOutlined />, label: work.folder ? `Папка: ${workFolderLabel(getWorkFolderPath(work))}` : 'В папку' },
    { key: 'related', icon: <NodeIndexOutlined />, label: 'Похожие работы' },
    { key: 'parallel', icon: <span>🧬</span>, label: 'Параллельный вариант' },
    canEdit && { key: 'marathon', icon: <TrophyOutlined />, label: 'В марафон' },
    canShareWork(work) && { key: 'share', icon: <ShareAltOutlined />, label: work.visibility === 'shared' ? 'Сделать личной' : 'Поделиться с коллегами' },
    canShareWork(work) && { key: 'transfer', icon: <SwapOutlined />, label: 'Передать учителю' },
    canEdit && { key: 'archive', icon: <InboxOutlined />, label: work.archived ? 'Вернуть из архива' : 'В архив' },
    canDelete && { type: 'divider' },
    canDelete && { key: 'delete', icon: <DeleteOutlined />, label: 'Удалить', danger: true },
  ].filter(Boolean);

  const handleMobileMenu = (work, { key, domEvent }) => {
    const e = domEvent;
    if (key === 'edit') handleEditWork(e, work.id);
    else if (key === 'pin') handlePinToggle(e, work);
    else if (key === 'class') openClassEditor(e, work);
    else if (key === 'folder') openFolderModal(e, work);
    else if (key === 'related') openRelated(e, work);
    else if (key === 'parallel') openParallel(e, work);
    else if (key === 'marathon') { e.stopPropagation(); setMarathonWork(work); }
    else if (key === 'share') handleShareToggle(e, work);
    else if (key === 'transfer') openTransfer(e, work);
    else if (key === 'archive') handleArchiveToggle(e, work);
    else if (key === 'delete') handleDelete(e, work.id, work.title);
  };

  // Бюджет карточек на этот рендер: обход папок тратит его по порядку вывода,
  // свёрнутые папки карточек не рисуют и его не тратят.
  const cardBudget = { left: cardLimit, cut: false };

  const worksContent = (
    <>
      {/* Hero Metrics — на телефоне не показываем: сначала сами работы */}
      {!isMobile && !hasSearch && (
      <StatRow cols={4}>
        <Stat label="Всего работ"  value={heroStats.totalWorks}  sub="сохранено" />
        <Stat label="Активных"     value={heroStats.activeWorks} sub="не в архиве" />
        <Stat label="Попыток"      value={heroStats.totalAttempts} sub="всего" />
        <Stat
          label="Средний балл"
          value={heroStats.avgScore !== null ? `${heroStats.avgScore}%` : '—'}
          sub="по всем работам"
          accent={heroStats.avgScore >= 80 ? 'good' : heroStats.avgScore >= 60 ? 'warn' : heroStats.avgScore !== null ? 'bad' : undefined}
        />
      </StatRow>
      )}

      {/* Filters */}
      <FilterRow>
        <Select
          style={isMobile ? { flex: '1 1 40%', minWidth: 0 } : { minWidth: 140 }}
          value={statusFilter}
          onChange={setStatusFilter}
        >
          <Option value="all">Все</Option>
          <Option value="active">Активные</Option>
          <Option value="archived">Архив</Option>
          <Option value="with_attempts">С попытками</Option>
        </Select>
        {!isMobile && (
          <Select
            allowClear
            placeholder="Тема"
            value={topicFilter}
            onChange={v => setTopicFilter(v || null)}
            showSearch
            optionFilterProp="children"
            style={{ minWidth: 180 }}
            {...TOPIC_SELECT}
          >
            {topics.map(t => (
              <Option key={t.id} value={t.id}>{topicOptionLabel(t)}</Option>
            ))}
          </Select>
        )}
        {(folderOptions.length > 0 || folderFilter) && (
          <Select
            allowClear
            showSearch
            optionFilterProp="label"
            aria-label="Фильтр по папке"
            placeholder="Папка"
            value={folderFilter ?? undefined}
            onChange={v => setFolderFilter(v || null)}
            style={isMobile ? { flex: '1 1 40%', minWidth: 0 } : { minWidth: 160 }}
            suffixIcon={<FolderOutlined />}
            options={[
              { value: UNFILED, label: 'Без папки' },
              ...folderOptions,
              ...(activeFolderPath.length && !folderIndex.folders.has(folderFilter)
                ? [{ value: folderFilter, label: workFolderLabel(activeFolderPath) }]
                : []),
            ]}
          />
        )}
        {canEdit && (
          <Button icon={<FolderAddOutlined />} onClick={() => setFolderEditor({ parent: [], name: '' })}>
            Новая папка
          </Button>
        )}
        {canEdit && personalFolders.has(folderFilter) && folderActions(personalFolders.get(folderFilter))}
        <Select
          value={sortBy}
          onChange={setSortBy}
          style={isMobile ? { flex: '1 1 40%', minWidth: 0 } : { minWidth: 180, marginLeft: 'auto' }}
          suffixIcon={<SortAscendingOutlined />}
        >
          <Option value="date_desc">Сначала новые</Option>
          <Option value="date_asc">Сначала старые</Option>
          <Option value="attempts">По попыткам</Option>
          <Option value="avg_score">По среднему баллу</Option>
        </Select>
        <span style={{ fontSize: 12, color: 'var(--ink-3)', whiteSpace: 'nowrap' }}>
          {filteredWorks.length} из {works.length}
        </span>
        {!isMobile && (
          <Tooltip title="Где класс ошибается повторно — по нескольким работам">
            <Button icon={<NodeIndexOutlined />} disabled={works.length < 2}
              onClick={() => setRepeatedErrorsOpen(true)}>
              Повторяющиеся ошибки
            </Button>
          </Tooltip>
        )}
        {/* До 3.9.582 — пункт меню «Ученики → Тепловая карта»; на телефоне тоже. */}
        <Tooltip title="Ошибки по темам в нескольких работах сразу">
          <Button icon={<HeatMapOutlined />} onClick={() => navigate('/app/works/compare')}>
            Тепловая карта ошибок
          </Button>
        </Tooltip>
        {canEdit && !isMobile && (
          <Tooltip title="Загрузить готовую работу текстом: задачи разойдутся по темам">
            <Button icon={<ImportOutlined />} onClick={() => navigate('/app/works/import')}>
              Импорт работы
            </Button>
          </Tooltip>
        )}
      </FilterRow>

      {/* Work Cards */}
      {!filteredWorks.length && !showEmptyFolders ? (
        <div className="wm-empty">
          <div className="wm-empty-icon"><SolutionOutlined /></div>
          <div className="wm-empty-text">{hasSearch || classFilter || works.length ? 'Ничего не найдено' : 'Нет работ'}</div>
          <div className="wm-empty-hint">
            {hasSearch || classFilter || works.length
              ? 'Измените запрос или фильтры'
              : 'Создайте контрольную работу или загрузите её кнопкой «Импорт работы»'}
          </div>
        </div>
      ) : (
        <div className="wm-work-list">
          {(() => {
            const renderWorkCard = (work) => {
            if (cardBudget.left <= 0) {
              cardBudget.cut = true;
              return null;
            }
            cardBudget.left -= 1;
            const isExpanded = expandedWorkId === work.id;
            const stats = workStats[work.id] || {};
            const session = getSessionForWork(work.id);
            const timeLimit = Number(work.time_limit);
            const hasPositiveTimeLimit = Number.isFinite(timeLimit) && timeLimit > 0;

            return (
              <div
                key={work.id}
                className={`wm-work-card ${isExpanded ? 'wm-work-card--expanded' : ''} ${work.archived ? 'wm-work-card--archived' : ''}`}
              >
                {/* Card Header */}
                <div className="wm-work-card-header" onClick={() => toggleExpanded(work.id)}>
                  <div className="wm-work-card-expand">
                    <RightOutlined />
                  </div>

                  <div className="wm-work-card-main">
                    <div className="wm-work-card-title">
                      {work.is_pinned && <PushpinFilled style={{ color: '#faad14', marginRight: 6 }} />}
                      <WorkClassTag value={getWorkClass(work)} groupsById={classGroupsById} />
                      {work.title || 'Без названия'}
                      {work.visibility === 'shared' && (
                        <Tag color="green" icon={<ShareAltOutlined />} style={{ marginLeft: 6 }}>Общая</Tag>
                      )}
                      {work.archived && (
                        <span className="wm-status-badge wm-status-badge--archived">Архив</span>
                      )}
                      {work.show_open && (
                        <Tooltip title="Ученики видят условия по ссылке (без выдачи и ответов)">
                          <Tag color="geekblue" icon={<ReadOutlined />} style={{ marginLeft: 6 }}>Показ условий</Tag>
                        </Tooltip>
                      )}
                      {session?.is_open && (
                        <span className="wm-status-badge wm-status-badge--open">Приём открыт</span>
                      )}
                      {session && !session.is_open && stats.attempts > 0 && (
                        <span className="wm-status-badge wm-status-badge--closed">Приём закрыт</span>
                      )}
                    </div>
                    <div className="wm-work-card-meta">
                      <span className="wm-work-card-date">
                        {new Date(work.created).toLocaleDateString('ru-RU', {
                          day: 'numeric', month: 'long', year: 'numeric',
                        })}
                      </span>
                      {hasPositiveTimeLimit && (
                        <Tag icon={<ClockCircleOutlined />} style={{ margin: 0 }}>{timeLimit} мин</Tag>
                      )}
                      {work.expand?.topic && (
                        <Tag color="purple" style={{ margin: 0 }}>
                          {topicOptionLabel(work.expand.topic)}
                        </Tag>
                      )}
                    </div>
                  </div>

                  {/* Stats */}
                  <div className="wm-work-card-stats">
                    {stats.attempts > 0 && (
                      <>
                        <div className="wm-work-card-stat">
                          <div className="wm-work-card-stat-value">{stats.attempts}</div>
                          <div className="wm-work-card-stat-label">попыток</div>
                        </div>
                        {stats.avgScore !== null && (
                          <div className="wm-work-card-progress">
                            <Tooltip title={`Средний результат: ${stats.avgScore}%`}>
                              <Progress
                                percent={stats.avgScore}
                                size="small"
                                strokeColor={getScoreColor(stats.avgScore)}
                                format={p => `${p}%`}
                              />
                            </Tooltip>
                          </div>
                        )}
                      </>
                    )}
                  </div>

                  {/* Actions */}
                  {isMobile ? (
                    <div className="wm-work-card-actions wm-work-card-actions--mobile" onClick={e => e.stopPropagation()}>
                      {canEdit && (
                        <Button
                          icon={aiEnabled ? <CameraOutlined /> : <FileDoneOutlined />}
                          onClick={() => setScanWork(work)}
                        >
                          Внести результаты
                        </Button>
                      )}
                      <Dropdown
                        trigger={['click']}
                        placement="bottomRight"
                        menu={{ items: mobileMenuItems(work), onClick: info => handleMobileMenu(work, info) }}
                      >
                        <Button type="text" icon={<MoreOutlined />} aria-label="Действия с работой" />
                      </Dropdown>
                    </div>
                  ) : (
                  <div className="wm-work-card-actions" onClick={e => e.stopPropagation()}>
                    {canEdit && (
                      <Tooltip title={work.is_pinned ? 'Открепить' : 'Закрепить наверху'}>
                        <Button
                          type="text"
                          size="small"
                          icon={work.is_pinned ? <PushpinFilled style={{ color: '#faad14' }} /> : <PushpinOutlined />}
                          onClick={e => handlePinToggle(e, work)}
                        />
                      </Tooltip>
                    )}
                    {canEdit && (
                      <Tooltip title="Класс работы">
                        <Button
                          type="text"
                          size="small"
                          icon={<TagsOutlined />}
                          aria-label="Изменить класс работы"
                          onClick={e => openClassEditor(e, work)}
                        />
                      </Tooltip>
                    )}
                    {canEdit && (
                      <Tooltip title={work.folder ? `Папка: ${workFolderLabel(getWorkFolderPath(work))}` : 'Положить в папку'}>
                        <Button
                          type="text"
                          size="small"
                          icon={<FolderOutlined style={work.folder ? { color: '#5b5bd6' } : undefined} />}
                          aria-label="Изменить папку работы"
                          onClick={e => openFolderModal(e, work)}
                        />
                      </Tooltip>
                    )}
                    {canShareWork(work) && (
                      <Tooltip title={work.visibility === 'shared' ? 'Общая — сделать личной' : 'Поделиться с коллегами'}>
                        <Button
                          type="text"
                          size="small"
                          icon={<ShareAltOutlined style={work.visibility === 'shared' ? { color: '#52c41a' } : undefined} />}
                          onClick={e => handleShareToggle(e, work)}
                        />
                      </Tooltip>
                    )}
                    {canShareWork(work) && (
                      <Tooltip title="Передать работу другому учителю (с выдачами и результатами)">
                        <Button
                          type="text"
                          size="small"
                          icon={<SwapOutlined />}
                          onClick={e => openTransfer(e, work)}
                        />
                      </Tooltip>
                    )}
                    <Tooltip title="Просмотр вариантов">
                      <Button
                        type="text"
                        size="small"
                        icon={<EyeOutlined />}
                        onClick={() => toggleExpanded(work.id)}
                      />
                    </Tooltip>
                    {canEdit && onEditWork && (
                      <Tooltip title="Редактировать">
                        <Button
                          type="text"
                          size="small"
                          icon={<EditOutlined />}
                          onClick={e => handleEditWork(e, work.id)}
                        />
                      </Tooltip>
                    )}
                    <Tooltip title="Похожие работы">
                      <Button type="text" size="small" icon={<NodeIndexOutlined />} aria-label="Похожие работы"
                        onClick={e => openRelated(e, work)} />
                    </Tooltip>
                    <Tooltip title="Параллельный вариант (по образцу)">
                      <Button
                        type="text"
                        size="small"
                        onClick={e => openParallel(e, work)}
                      >
                        🧬
                      </Button>
                    </Tooltip>
                    {canEdit && (
                      <Tooltip title="Отправить задачи работы в марафон">
                        <Button
                          type="text"
                          size="small"
                          icon={<TrophyOutlined />}
                          onClick={e => { e.stopPropagation(); setMarathonWork(work); }}
                        />
                      </Tooltip>
                    )}
                    {canEdit && (
                      <Tooltip title="Внести результаты бумажной работы (вручную или по фото бланков)">
                        <Button
                          type="text"
                          size="small"
                          icon={<FileDoneOutlined />}
                          onClick={e => { e.stopPropagation(); setScanWork(work); }}
                        />
                      </Tooltip>
                    )}
                    {canEdit && (
                      <Tooltip title={work.archived ? 'Вернуть из архива' : 'В архив'}>
                        <Button
                          type="text"
                          size="small"
                          icon={<InboxOutlined />}
                          onClick={e => handleArchiveToggle(e, work)}
                        />
                      </Tooltip>
                    )}
                    {canDelete && (
                      <Tooltip title="Удалить">
                        <Button
                          type="text"
                          size="small"
                          danger
                          icon={<DeleteOutlined />}
                          onClick={e => handleDelete(e, work.id, work.title)}
                        />
                      </Tooltip>
                    )}
                  </div>
                  )}
                </div>

                {/* Expanded Body */}
                {isExpanded && (() => {
                  // Пока список выдач грузится — последняя из сводки.
                  const workSessions = sessionsByWork[work.id] || (stats.session ? [stats.session] : []);
                  const activeSessionId = workSessions.some(s => s.id === resultsSessionId)
                    ? resultsSessionId
                    : workSessions[0]?.id || null;
                  return (
                  <div className="wm-work-card-body">
                    <WorkLessonLinks
                      workId={work.id}
                      workTitle={work.title}
                      onWorkChange={(patch) => setWorks(prev => prev.map(w => w.id === work.id ? { ...w, ...patch } : w))}
                    />
                    <Tabs
                      defaultActiveKey="session"
                      items={[
                        {
                          key: 'session',
                          label: (
                            <span><SendOutlined /> Выдача</span>
                          ),
                          children: <SessionPanel workId={work.id} />,
                        },
                        {
                          key: 'show',
                          label: (
                            <span><ReadOutlined /> Показ условий</span>
                          ),
                          children: (
                            <WorkShowPanel
                              work={work}
                              canEdit={canEdit}
                              onChange={(patch) => setWorks(prev => prev.map(w => (w.id === work.id ? { ...w, ...patch } : w)))}
                            />
                          ),
                        },
                        {
                          key: 'results',
                          label: (
                            <span><TeamOutlined /> Результаты{stats.attempts > 0 ? ` (${stats.attempts})` : ''}</span>
                          ),
                          children: activeSessionId ? (
                            <div>
                              {workSessions.length > 1 && (
                                <div style={{ marginBottom: 8, textAlign: 'right' }}>
                                  <Select
                                    size="small"
                                    style={{ minWidth: 240 }}
                                    value={activeSessionId}
                                    onChange={setResultsSessionId}
                                    options={workSessions.map((s, i) => ({
                                      value: s.id,
                                      label: `Выдача ${workSessions.length - i} — ${new Date(s.created).toLocaleDateString('ru-RU')}${s.is_open ? ' · приём открыт' : ''}`,
                                    }))}
                                  />
                                </div>
                              )}
                              <ResultWorkspace key={activeSessionId} sessionId={activeSessionId} />
                            </div>
                          ) : (
                            <Empty description="Нет активной сессии. Откройте вкладку «Выдача», чтобы создать сессию." />
                          ),
                        },
                        {
                          key: 'variants',
                          label: (
                            <span><EyeOutlined /> Варианты</span>
                          ),
                          children: renderVariantPreview(work.id),
                        },
                      ]}
                    />
                  </div>
                  );
                })()}
              </div>
            );
            };

            if (hasSearch || classFilter || folderFilter === UNFILED || !folderOptions.length) {
              return filteredWorks.map(renderWorkCard);
            }

            const renderGroup = ({ key, label, count, icon, renderContents, indent = false, showEmpty = false, actions }) => {
              if (!count && !showEmpty) return null;
              if (cardBudget.left <= 0) {
                cardBudget.cut = true;
                return null;
              }
              const collapsed = collapsedFolders.has(key);
              return (
                <div key={key} className="wm-folder-branch">
                  <div className="wm-folder-row">
                    <button
                      type="button"
                      className="wm-folder-header"
                      aria-label={`${label}, работ: ${count}`}
                      aria-expanded={!collapsed}
                      onClick={() => toggleFolderCollapse(key)}
                    >
                      {collapsed ? <RightOutlined aria-hidden /> : <DownOutlined aria-hidden />}
                      {icon}
                      <span className="wm-folder-header-label">{label}</span>
                      <span className="wm-folder-count">{count}</span>
                    </button>
                    {actions}
                  </div>
                  {!collapsed && (
                    <div className={indent ? 'wm-folder-branch wm-folder-contents' : 'wm-folder-branch'}>
                      {renderContents()}
                    </div>
                  )}
                </div>
              );
            };
            const renderFolderContents = folder => (
              <>
                {folder.children.map(renderFolder)}
                {folder.works.map(renderWorkCard)}
              </>
            );
            const renderFolder = folder => renderGroup({
              key: folder.key,
              label: folder.name,
              count: folder.count,
              showEmpty: true,
              icon: <FolderOutlined aria-hidden />,
              actions: canEdit && personalFolders.has(folder.key) && folderActions(folder),
              indent: true,
              renderContents: () => renderFolderContents(folder),
            });
            if (folderFilter) {
              const folder = visibleFolderIndex.folders.get(folderFilter);
              return folder?.children.length || folder?.works.length
                ? renderFolderContents(folder)
                : <Empty description="В папке пока нет работ" />;
            }

            const pinned = filteredWorks.filter(work => work.is_pinned);
            const { root } = visibleFolderIndex;
            return (
              <>
                {renderGroup({
                  key: PINNED,
                  label: 'Закреплённые',
                  count: pinned.length,
                  icon: <PushpinFilled aria-hidden style={{ color: '#faad14' }} />,
                  renderContents: () => pinned.map(renderWorkCard),
                })}
                {root.children.map(renderFolder)}
                {renderGroup({
                  key: UNFILED,
                  label: 'Без папки',
                  count: root.works.length,
                  icon: <FolderOutlined aria-hidden />,
                  renderContents: () => root.works.map(renderWorkCard),
                })}
              </>
            );
          })()}
          {cardBudget.cut && <LoadMoreSentinel key={cardLimit} onMore={showMoreCards} />}
        </div>
      )}

      <Modal
        open={!!folderEditor}
        title={folderEditor?.from ? 'Изменить папку' : 'Создать папку'}
        onCancel={() => { if (!folderEditorSaving) setFolderEditor(null); }}
        onOk={saveFolderEditor}
        okText={folderEditor?.from ? 'Сохранить' : 'Создать'}
        okButtonProps={{ disabled: !folderEditor?.name.trim() }}
        confirmLoading={folderEditorSaving}
      >
        {folderEditor && (
          <div className="wm-folder-form">
            <label htmlFor="wm-parent-folder">Родительская папка</label>
            <Select
              id="wm-parent-folder"
              showSearch
              optionFilterProp="label"
              disabled={folderEditorSaving}
              value={workFolderKey(folderEditor.parent)}
              onChange={value => setFolderEditor(prev => ({ ...prev, parent: JSON.parse(value) }))}
              options={[
                { label: 'Верхний уровень', value: workFolderKey([]) },
                ...folderOptions.filter(({ value }) => {
                  const location = personalFolders.get(value)?.path;
                  return location && (!folderEditor.from || !isInWorkFolder(location, folderEditor.from));
                }),
              ]}
            />
            <label htmlFor="wm-new-folder-name">Название папки</label>
            <Input
              id="wm-new-folder-name"
              maxLength={100}
              disabled={folderEditorSaving}
              value={folderEditor.name}
              onChange={event => setFolderEditor(prev => ({ ...prev, name: event.target.value }))}
              onPressEnter={saveFolderEditor}
            />
          </div>
        )}
      </Modal>

      <Modal
        open={!!folderModalWork}
        title="Папка работы"
        onCancel={() => { if (!folderSaving) setFolderModalWork(null); }}
        onOk={handleSaveFolder}
        okText="Сохранить"
        confirmLoading={folderSaving}
      >
        <div className="wm-folder-form">
          <label htmlFor="wm-folder-destination">Куда переместить</label>
          <Select
            id="wm-folder-destination"
            showSearch
            optionFilterProp="label"
            value={folderDestination ?? UNFILED}
            onChange={value => setFolderDestination(value === UNFILED ? null : value)}
            options={[{ value: UNFILED, label: 'Без папки' }, ...folderOptions]}
            disabled={folderSaving}
          />
          <label htmlFor="wm-folder-name">{folderDestination ? 'Новая подпапка' : 'Новая папка'}</label>
          <Input
            id="wm-folder-name"
            placeholder="Название, если нужно создать папку"
            value={folderInput}
            onChange={e => setFolderInput(e.target.value)}
            onPressEnter={handleSaveFolder}
            maxLength={100}
            disabled={folderSaving}
          />
        </div>
      </Modal>
    </>
  );

  const visibleMcTests = mcTests.filter(test => (
    matchesWorkClass(classFilter, Number(test.class_number))
    && (!hasSearch || matchesWorkSearch(
      searchQuery, Number(test.class_number), test.title, test.description,
      ...(test.topics || []).map(id => topicOptionLabel(topicsById.get(id))),
    ))
  ));

  const mcContent = (
    <div className="wm-mc-list">
      {mcLoading ? (
        <div style={{ textAlign: 'center', padding: 40 }}><Spin /></div>
      ) : visibleMcTests.length === 0 ? (
        <div className="wm-empty">
          <div className="wm-empty-icon"><FormOutlined /></div>
          <div className="wm-empty-text">{hasSearch || classFilter ? 'Ничего не найдено' : 'Нет тестов с выбором'}</div>
          <div className="wm-empty-hint">
            {hasSearch || classFilter
              ? 'Измените запрос или класс'
              : 'Создайте тест в разделе «Тесты с выбором» и сохраните его'}
          </div>
        </div>
      ) : (
        visibleMcTests.map(mc => {
          const isExpanded = mcExpandedId === mc.id;
          const sessions = mcSessionsByTest[mc.id] || [];
          const session = sessions[0];
          const attempts = mcAttemptsByTest[mc.id] || [];
          const variantsCount = Array.isArray(mc.variants) ? mc.variants.length : 0;
          const tasksCount = Array.isArray(mc.variants)
            ? mc.variants.reduce((s, v) => s + (v.tasks?.length || 0), 0)
            : 0;
          return (
            <div
              key={mc.id}
              className={`wm-work-card ${isExpanded ? 'wm-work-card--expanded' : ''}`}
            >
              <div className="wm-work-card-header" onClick={() => setMcExpandedId(prev => prev === mc.id ? null : mc.id)}>
                <div className="wm-work-card-expand"><RightOutlined /></div>
                <div className="wm-work-card-main">
                  <div className="wm-work-card-title">
                    <WorkClassTag value={Number(mc.class_number)} />
                    {mc.title || 'Без названия'}
                    <Tag color="purple" style={{ marginLeft: 8 }}>MC-тест</Tag>
                    {session?.is_open && (
                      <span className="wm-status-badge wm-status-badge--open">Приём открыт</span>
                    )}
                  </div>
                  <div className="wm-work-card-meta">
                    <span className="wm-work-card-date">
                      {new Date(mc.created).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' })}
                    </span>
                    <Tag style={{ margin: 0 }}>Вариантов: {variantsCount}</Tag>
                    <Tag style={{ margin: 0 }}>Задач: {tasksCount}</Tag>
                    {mc.shuffle_mode === 'per_student' && (
                      <Tag color="cyan" style={{ margin: 0 }}>Перемешивать у каждого</Tag>
                    )}
                    {attempts.length > 0 && (
                      <Tag color="green" style={{ margin: 0 }}>Попыток: {attempts.length}</Tag>
                    )}
                  </div>
                </div>
                <div className="wm-work-card-actions" onClick={e => e.stopPropagation()}>
                  {canEdit && onEditMCTest && (
                    <Tooltip title="Открыть в редакторе">
                      <Button type="text" size="small" icon={<EditOutlined />} onClick={() => onEditMCTest(mc.id)} />
                    </Tooltip>
                  )}
                  {canDelete && (
                    <Tooltip title="Удалить">
                      <Button type="text" size="small" danger icon={<DeleteOutlined />} onClick={e => handleDeleteMcTest(e, mc.id, mc.title)} />
                    </Tooltip>
                  )}
                </div>
              </div>
              {isExpanded && (
                <div className="wm-work-card-body">
                  <Tabs
                    defaultActiveKey="session"
                    items={[
                      {
                        key: 'session',
                        label: <span><SendOutlined /> Выдача</span>,
                        children: <SessionPanel mcTestId={mc.id} />,
                      },
                      {
                        key: 'results',
                        label: <span><TeamOutlined /> Результаты{attempts.length > 0 ? ` (${attempts.length})` : ''}</span>,
                        children: session ? (
                          <ResultWorkspace sessionId={session.id} />
                        ) : (
                          <Empty description="Нет активной сессии. Откройте вкладку «Выдача», чтобы создать сессию." />
                        ),
                      },
                    ]}
                  />
                </div>
              )}
            </div>
          );
        })
      )}
    </div>
  );

  // ── Вкладка «Общие работы»: работы коллег с visibility=shared ──
  const visibleSharedWorks = sharedWorks.filter(work => matchesWorkClass(classFilter, getWorkClass(work)));
  const sharedContent = (
    <div>
      {sharedLoading ? (
        <div style={{ textAlign: 'center', padding: 48 }}><Spin size="large" /></div>
      ) : visibleSharedWorks.length === 0 ? (
        <Empty
          style={{ padding: 32 }}
          description={classFilter
            ? 'Ничего не найдено'
            : 'Общих работ пока нет. Нажмите «Поделиться» на своей работе, чтобы её увидели коллеги.'}
        />
      ) : (
        <div className="wm-work-list">
          {visibleSharedWorks.map(work => {
            const isMine = !work.owner || work.owner === teacher?.id;
            const author = work.expand?.owner;
            return (
              <div key={work.id} className="wm-work-card">
                <div className="wm-work-card-header" style={{ cursor: 'default' }}>
                  <div className="wm-work-card-main">
                    <div className="wm-work-card-title">
                      <WorkClassTag value={getWorkClass(work)} groupsById={classGroupsById} />
                      {work.title || 'Без названия'}
                      {isMine && <Tag color="blue" style={{ marginLeft: 8 }}>моя</Tag>}
                    </div>
                    <div className="wm-work-card-meta">
                      <span><UserOutlined /> {author?.name || author?.username || 'учитель'}</span>
                      <span className="wm-work-card-date">
                        {new Date(work.created).toLocaleDateString('ru-RU', {
                          day: 'numeric', month: 'long', year: 'numeric',
                        })}
                      </span>
                      {work.expand?.topic && (
                        <Tag color="purple" style={{ margin: 0 }}>
                          {topicOptionLabel(work.expand.topic)}
                        </Tag>
                      )}
                      {Number(work.time_limit) > 0 && (
                        <Tag icon={<ClockCircleOutlined />} style={{ margin: 0 }}>{work.time_limit} мин</Tag>
                      )}
                    </div>
                  </div>
                  <div className="wm-work-card-actions">
                    {canEdit && (
                      <Button
                        size="small"
                        icon={<CopyOutlined />}
                        loading={cloningId === work.id}
                        onClick={() => handleCloneWork(work)}
                      >
                        Клонировать себе
                      </Button>
                    )}
                    {isMine && canShareWork(work) && (
                      <Tooltip title="Сделать личной (убрать из общих)">
                        <Button
                          type="text"
                          size="small"
                          icon={<ShareAltOutlined style={{ color: '#52c41a' }} />}
                          onClick={async (e) => { await handleShareToggle(e, work); loadSharedWorks(); }}
                        />
                      </Tooltip>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );

  return (
    <div className="wm-dashboard">
      <PageHeader
        title="Мои работы"
        lede="контрольные, тесты, тесты с выбором"
        actions={!hasSearch && (
          <Button
            icon={<ReloadOutlined />}
            onClick={() => activeTab === 'mc' ? loadMcTests() : (activeTab === 'shared' ? loadSharedWorks() : loadWorks())}
            loading={activeTab === 'mc' ? mcLoading : (activeTab === 'shared' ? sharedLoading : loading)}
          >
            Обновить
          </Button>
        )}
      />

      <FilterRow>
        <Input
          style={{ flex: '1 1 260px', maxWidth: 440 }}
          aria-label="Поиск по своим работам"
          placeholder="Название, тема или класс"
          prefix={<SearchOutlined />}
          allowClear
          value={searchText}
          onChange={e => setSearchText(e.target.value)}
        />
        <Select
          aria-label="Фильтр по классу"
          placeholder="Классы, группы и метки"
          allowClear
          value={classFilter}
          onChange={setClassFilter}
          options={classFilterOptions}
          style={{ minWidth: 156 }}
        />
      </FilterRow>

      {hasSearch ? (
        <>
          <section className="wm-search-section">
            <Typography.Title level={4}>Контрольные работы</Typography.Title>
            {worksContent}
          </section>
          <section className="wm-search-section">
            <Typography.Title level={4}>Тесты с выбором</Typography.Title>
            {mcContent}
          </section>
          {(isSuperAdmin || teacher?.allowed_sections?.includes('workspace')) && <section className="wm-search-section"><Typography.Title level={4}>Домашние работы</Typography.Title>
            <Suspense fallback={<Spin />}><DailyLibraryTab canEdit={canEdit} search={searchQuery} /></Suspense></section>}
          <section className="wm-search-section">
            <Typography.Title level={4}>Листы генераторов</Typography.Title>
            <GeneratorSheetsTab search={searchQuery} classFilter={classFilter} />
          </section>
        </>
      ) : (
        <Tabs
          activeKey={activeTab}
          onChange={setActiveTab}
          items={[
            { key: 'works', label: <span><SolutionOutlined /> Контрольные работы</span>, children: worksContent },
            { key: 'mc', label: <span><FormOutlined /> Тесты с выбором</span>, children: mcContent },
            { key: 'shared', label: <span><ShareAltOutlined /> Общие работы</span>, children: sharedContent },
            ...((isSuperAdmin || teacher?.allowed_sections?.includes('workspace')) ? [{ key: 'daily', label: <span><ReadOutlined /> Домашние работы</span>, children: <Suspense fallback={<Spin />}><DailyLibraryTab canEdit={canEdit} search={searchQuery} /></Suspense> }] : []),
            { key: 'sheets', label: <span><ExperimentOutlined /> Листы генераторов</span>, children: <GeneratorSheetsTab search={searchQuery} classFilter={classFilter} /> },
          ]}
        />
      )}
      {relatedWork && (
        <RelatedWorksModal work={relatedWork} canEdit={canEdit} onClose={() => setRelatedWork(null)}
          onOpenWork={onEditWork ? (id) => { setRelatedWork(null); onEditWork(id); } : null} />
      )}
      {repeatedErrorsOpen && (
        <RepeatedErrorsModal works={works} topics={topics} canEdit={canEdit} onClose={() => setRepeatedErrorsOpen(false)} />
      )}
      <ParallelVariantsModal
        open={parallelOpen}
        onClose={() => setParallelOpen(false)}
        baseTasks={parallelBase}
        baseWorkId={parallelWork?.id}
        baseTitle={parallelWork?.title || 'Работа'}
        classNumber={parallelWork?.class}
        examLevel={parallelWork?.exam_level}
        classMarker={parallelWork?.class_marker}
        excludeTaskIds={parallelExclude}
        onOpenWork={onEditWork}
      />
      <SendToMarathonModal
        open={!!marathonWork}
        work={marathonWork}
        onClose={() => setMarathonWork(null)}
      />

      <ScanBlankModal
        open={!!scanWork}
        work={scanWork}
        onClose={() => setScanWork(null)}
        onRecorded={loadWorks}
        scanEnabled={aiEnabled}
      />
      <Modal
        open={!!transferWork}
        title={`Передать работу «${transferWork?.title || ''}»`}
        onCancel={() => { setTransferWork(null); setTransferTo(null); }}
        onOk={handleTransferWork}
        confirmLoading={transferBusy}
        okText="Передать"
        cancelText="Отмена"
        okButtonProps={{ disabled: !transferTo }}
        destroyOnHidden
      >
        <Text type="secondary">
          Работа уйдёт выбранному учителю вместе со всеми выдачами и результатами.
          {!isSuperAdmin && ' После передачи вы перестанете её видеть.'}
        </Text>
        <Select
          style={{ width: '100%', marginTop: 12 }}
          placeholder="Выберите учителя"
          loading={teachersList === null}
          value={transferTo}
          onChange={setTransferTo}
          options={(teachersList || [])
            .filter(t => t.id !== teacher?.id && t.id !== transferWork?.owner && t.username !== 'journal-sync')
            .map(t => ({ value: t.id, label: `${t.name || t.username} — @${t.username}` }))}
          showSearch
          optionFilterProp="label"
        />
      </Modal>
    </div>
  );
};

export default WorkManager;
