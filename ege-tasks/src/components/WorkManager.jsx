import { lazy, Suspense, useState, useEffect, useLayoutEffect, useCallback, useMemo, useRef, useDeferredValue } from 'react';
import { Alert, Button, Tag, Empty, Spin, Modal, Typography, Tabs, Input, Select, Tooltip, App, Dropdown } from 'antd';
import {
  DeleteOutlined, SendOutlined, ReloadOutlined, EditOutlined,
  RightOutlined, InboxOutlined, SolutionOutlined, TeamOutlined, CalendarOutlined, LinkOutlined, PrinterOutlined,
  ClockCircleOutlined, SearchOutlined, FormOutlined,
  PushpinOutlined, FolderOutlined, FolderAddOutlined, DownOutlined, FileDoneOutlined,
  ShareAltOutlined, CopyOutlined, UserOutlined, SwapOutlined, ImportOutlined,
  ExperimentOutlined, TrophyOutlined, ReadOutlined, CameraOutlined, MoreOutlined, TagsOutlined, NodeIndexOutlined, HeatMapOutlined,
} from '@ant-design/icons';
import { api } from '../services/pocketbase';
import { useReferenceData } from '../contexts/ReferenceDataContext';
import { useAuth } from '../contexts/AuthContext';
import { useNavigate } from 'react-router-dom';
import useIsMobile from '../hooks/useIsMobile';
import LoadMoreSentinel from './worksheet/LoadMoreSentinel';
import WorkClassTag from './worksheet/WorkClassTag';
import { WorkClassEditor } from './worksheet/WorkClassField';
import useWorkClassGroups from '../hooks/useWorkClassGroups';
import useWorksList from '../hooks/useWorksList';
import { loadWorksView, saveWorksView } from '../utils/worksView';
import {
  getWorkClass, groupWorkClass, linkWorkClass, matchesWorkClass, matchesWorkSearch,
  workClassFields, workClassKey, workClassMarker,
} from '../utils/workClass';
import { getWorkFolderPath, indexWorkFolders, isInWorkFolder, workFolderKey, workFolderLabel } from '../utils/workFolders';
import { variantTaskIds } from '../utils/workShowLink';
import {
  UNFILED, WORK_SORTS, branchKeys, buildEntries, doneCount, fateParts, groupFate, inPlace, isFolderPlace,
  periodOf, personalWorks, placeTitle, saveInBatches, sortWorks, workAction, worksText,
} from '../utils/worksRows';
import { ensureOpenSession } from '../utils/openSession';
import WorkRow, { WorkGroupRow } from './works/WorkRow';
import WorksPlaces from './works/WorksPlaces';
import WorkDetails from './works/WorkDetails';
import './WorkManager.css';
import './works/works.css';
import { topicOptionLabel } from './shared/topicSelect';

// Список работ открывается без окон и панелей: каждая грузится, когда нужна.
const loadSessionPanel = () => import('./worksheet/SessionPanel');
const SessionPanel = lazy(loadSessionPanel);
const ResultWorkspace = lazy(() => import('./results/ResultWorkspace'));
const GeneratorSheetsTab = lazy(() => import('./worksheet/GeneratorSheetsTab'));
const DailyLibraryTab = lazy(() => import('./worksheet/DailyLibraryTab'));
const ParallelVariantsModal = lazy(() => import('./worksheet/ParallelVariantsModal'));
const RelatedWorksModal = lazy(() => import('./worksheet/RelatedWorksModal'));
const RepeatedErrorsModal = lazy(() => import('./worksheet/RepeatedErrorsModal'));
const ScanBlankModal = lazy(() => import('./worksheet/ScanBlankModal'));
const SendToMarathonModal = lazy(() => import('./worksheet/SendToMarathonModal'));
const OPEN_WORK_FOLDERS = 'wm.openWorkFolders';
// Строк за порцию: сотни работ разом рисовались секундами.
const WORK_CARDS_PAGE = 40;
const paneFallback = <div style={{ textAlign: 'center', padding: 24 }}><Spin /></div>;

const WorkManager = ({ onEditWork, onPrintWork, onEditMCTest, onOpenResults, onOpenTestResults }) => {
  const { message, modal } = App.useApp();
  const { topics } = useReferenceData();
  const { canEdit, canDelete, aiEnabled, teacher, isSuperAdmin } = useAuth();
  const navigate = useNavigate();
  const isMobile = useIsMobile();

  // Вкладка, поиск и фильтры переживают уход в редактор и обновление страницы.
  const [savedView] = useState(() => loadWorksView(teacher?.id));
  const [activeTab, setActiveTab] = useState(savedView.tab);
  const [searchText, setSearchText] = useState(savedView.search);
  // Список фильтруется по отложенному запросу: поле ввода не ждёт перерисовки
  // сотен карточек на каждую букву.
  const searchQuery = useDeferredValue(searchText);
  const [classFilter, setClassFilter] = useState(savedView.workClass);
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

  const {
    works: allWorks, setWorks, stats: workStats, statsState, loading, error: worksFailed,
    reload: reloadWorks, refreshStats, returnTo, rememberReturn,
  } = useWorksList(teacher?.id);
  const [sessionsByWork, setSessionsByWork] = useState({});
  const [sessionsVersion, setSessionsVersion] = useState(0); // приём открыли, прикрепив к уроку
  // Раскрытая работа: { id, tab, pick } — вкладка и просьба сразу выбрать урок.
  const [expanded, setExpanded] = useState(null);
  const expandedWorkId = expanded?.id || null;
  const [resultsSessionId, setResultsSessionId] = useState(null);

  const [relatedWork, setRelatedWork] = useState(null);
  const [repeatedErrorsOpen, setRepeatedErrorsOpen] = useState(false);
  const [parallelOpen, setParallelOpen] = useState(false);
  const [parallelBase, setParallelBase] = useState([]);
  const [parallelWork, setParallelWork] = useState(null);
  const [parallelExclude, setParallelExclude] = useState([]);
  const openParallel = async (work) => {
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
      setSharedWorks(await api.getSharedWorks({ strict: true }));
    } catch (err) {
      console.error('Error loading shared works:', err);
      message.error('Ошибка загрузки общих работ');
    }
    setSharedLoading(false);
  }, [message]);

  // Владелец записи (или запись без owner — легаси) может управлять шарингом.
  const canShareWork = (work) => canEdit
    && (isSuperAdmin || !work.owner || work.owner === teacher?.id);

  const handleShareToggle = async (work) => {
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

  const openTransfer = async (work) => {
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

  // Раздел («Ещё не выдавали») или папка — одно место: работа стоит в папке, а
  // разделы отвечают на вопрос «что с ней стало».
  const [place, setPlaceValue] = useState(savedView.place);
  const setPlace = (next) => { setPlaceValue(next); setExpanded(null); };
  const [sortBy, setSortBy] = useState(savedView.sort);
  useEffect(() => {
    saveWorksView(teacher?.id, {
      tab: activeTab, search: searchText, workClass: classFilter ?? null, place, sort: sortBy,
    });
  }, [teacher?.id, activeTab, searchText, classFilter, place, sortBy]);
  const resetFilters = () => {
    setSearchText('');
    setClassFilter(null);
  };
  // Сколько строк отрисовано; остальные — по мере прокрутки (LoadMoreSentinel).
  // Счёт и выбор свои у каждого вида: новый запрос сразу рисует первую порцию,
  // а правка работы (закрепить, папка, пришла сводка) прокрученный список не режет.
  const listView = [place, classFilter, searchQuery, sortBy].join('\n');
  const [cardPage, setCardPage] = useState({ view: listView, limit: returnTo?.cardLimit || WORK_CARDS_PAGE });
  if (cardPage.view !== listView) setCardPage({ view: listView, limit: WORK_CARDS_PAGE });
  const cardLimit = cardPage.view === listView ? cardPage.limit : WORK_CARDS_PAGE;
  const [picking, setPicking] = useState({ view: listView, ids: new Set() });
  const picked = picking.view === listView ? picking.ids : new Set();
  // Снять отметку может и ответ сервера: к тому времени вид мог смениться.
  const setPicked = (ids, on) => setPicking((prev) => {
    if (prev.view !== listView && !on) return prev;
    const next = new Set(prev.view === listView ? prev.ids : []);
    ids.forEach((id) => { if (on) next.add(id); else next.delete(id); });
    return { view: listView, ids: next };
  });
  // Раскрытые пачки личных работ («Показать 13»).
  const [openGroups, setOpenGroups] = useState(() => new Set(returnTo?.openGroups));
  const toggleGroup = key => setOpenGroups((prev) => {
    const next = new Set(prev);
    if (!next.delete(key)) next.add(key);
    return next;
  });
  // Вернулись из редактора — к той же работе, а не в начало списка.
  useLayoutEffect(() => {
    if (!returnTo) return;
    document.getElementById(`work-${returnTo.workId}`)?.scrollIntoView?.({ block: 'center' });
    rememberReturn(null);
  }, [returnTo, rememberReturn]);
  const openedPanes = useRef(new Set());
  const showMoreCards = useCallback(
    () => setCardPage({ view: listView, limit: cardLimit + WORK_CARDS_PAGE }),
    [listView, cardLimit],
  );
  const [workFolderPaths, setWorkFolderPaths] = useState([]);
  const [folderEditor, setFolderEditor] = useState(null);
  const [folderEditorSaving, setFolderEditorSaving] = useState(false);
  const [folderModalWorks, setFolderModalWorks] = useState(null); // работы, которым задаём папку
  const [folderDestination, setFolderDestination] = useState(null);
  const [folderInput, setFolderInput] = useState('');
  const [folderSaving, setFolderSaving] = useState(false);
  // Папки свёрнуты, пока их не раскрыли; выбранная видна всегда.
  const [openFolders, setOpenFolders] = useState(() => {
    const chosen = isFolderPlace(savedView.place) ? branchKeys(JSON.parse(savedView.place).slice(0, -1)) : [];
    try {
      return new Set([...JSON.parse(localStorage.getItem(OPEN_WORK_FOLDERS) || '[]'), ...chosen]);
    } catch {
      return new Set(chosen);
    }
  });
  const changeOpenFolders = change => setOpenFolders((prev) => {
    const next = new Set(prev);
    change(next);
    try { localStorage.setItem(OPEN_WORK_FOLDERS, JSON.stringify([...next])); } catch { /* noop */ }
    return next;
  });

  useEffect(() => {
    let active = true;
    api.getWorkFolders().then(paths => {
      if (active) setWorkFolderPaths(paths);
    }).catch(error => {
      if (active) console.error('Error loading work folders:', error);
    });
    return () => { active = false; };
  }, [teacher?.id]);

  // Поиск по коду задачи («П12-034»): в каких работах и тестах она стоит.
  const [codeHits, setCodeHits] = useState(null); // { workIds: Set, taskIds: Set }
  useEffect(() => {
    let active = true;
    setCodeHits(null);
    const query = searchText.trim();
    if (!query) return undefined;
    const timer = setTimeout(async () => {
      try {
        const hits = await api.findWorksByTaskCode(query);
        if (active && hits) setCodeHits({ workIds: new Set(hits.workIds), taskIds: new Set(hits.taskIds) });
      } catch (err) {
        console.error('Error searching works by task code:', err);
      }
    }, 300);
    return () => { active = false; clearTimeout(timer); };
  }, [searchText]);

  // Load MC tests + sessions/attempts
  const mcRequested = useRef(false);
  const loadMcTests = useCallback(async () => {
    mcRequested.current = true;
    setMcLoading(true);
    try {
      const tests = await api.getMCTests({ strict: true });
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
      mcRequested.current = false; // следующее открытие вкладки попробует ещё раз
      message.error('Ошибка загрузки MC-тестов');
    }
    setMcLoading(false);
  }, [message]);

  // Один раз за открытие страницы: каждый новый поиск перечитывал все тесты.
  useEffect(() => {
    if (showMcTests && !mcRequested.current) loadMcTests();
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
          setMcTests(prev => prev.filter(test => test.id !== mcId));
        } catch (err) {
          message.error('Ошибка: ' + (err.message || ''));
        }
      },
    });
  };

  // Выдачи работы — только у раскрытой карточки (список нужен для выбора
  // выдачи в «Результатах»); перечитываем при каждом раскрытии: выдачу могли
  // создать во вкладке «Выдача».
  const loadWorkSessions = useCallback(async (workId) => {
    try {
      const sessions = await api.getSessionsByWork(workId, { strict: true });
      setSessionsByWork(prev => ({ ...prev, [workId]: sessions }));
    } catch { /* остаётся последняя выдача из сводки */ }
  }, []);

  // Приём открыли или закрыли: бейдж карточки и список выдач в «Результатах».
  const handleSessionChange = useCallback((workId) => {
    refreshStats(workId);
    loadWorkSessions(workId);
  }, [refreshStats, loadWorkSessions]);

  const loadWorks = useCallback(() => {
    setSessionsByWork({});
    if (expandedWorkId) loadWorkSessions(expandedWorkId);
    return reloadWorks();
  }, [reloadWorks, expandedWorkId, loadWorkSessions]);

  // Панель выдачи нужна при первом же раскрытии — подгружаем её заранее.
  const listReady = allWorks.length > 0;
  useEffect(() => {
    if (!listReady) return undefined;
    const timer = setTimeout(() => loadSessionPanel().catch(() => {}), 1500);
    return () => clearTimeout(timer);
  }, [listReady]);

  const openDetails = (workId, tab = 'session', pick = 0) => {
    setExpanded({ id: workId, tab, pick });
    setResultsSessionId(null);
    loadWorkSessions(workId);
  };

  const patchWork = (workId, patch) => setWorks(prev => prev.map(w => (w.id === workId ? { ...w, ...patch } : w)));

  const handleSessionOpened = (workId) => {
    setSessionsVersion(v => v + 1);
    handleSessionChange(workId);
  };

  // «Выдать → Ссылкой ученикам»: приём открывается сразу, ссылка и QR — ниже.
  const giveByLink = async (work) => {
    openDetails(work.id);
    try {
      await ensureOpenSession({ type: 'work', id: work.id, title: work.title });
      handleSessionOpened(work.id);
      message.success('Приём открыт — ссылка и QR-код во вкладке «Выдача»');
    } catch (err) {
      console.error('Error opening session:', err);
      message.error('Не удалось открыть приём');
    }
  };

  const handleDelete = (work) => {
    const title = work.title || 'Без названия';
    modal.confirm({
      title: 'Удалить работу?',
      content: `Вы уверены, что хотите удалить работу «${title}»? Все варианты, сессии и результаты учеников будут удалены.`,
      okText: 'Удалить',
      okType: 'danger',
      cancelText: 'Отмена',
      onOk: async () => {
        try {
          await api.deleteWork(work.id);
          setWorks(prev => prev.filter(w => w.id !== work.id));
          setPicked([work.id], false);
          if (expandedWorkId === work.id) setExpanded(null);
          message.success(`Работа «${title}» удалена`);
        } catch (err) {
          message.error('Ошибка при удалении');
        }
      },
    });
  };

  const handlePinToggle = async (work) => {
    const next = !work.is_pinned;
    patchWork(work.id, { is_pinned: next });
    try {
      await api.updateWork(work.id, { is_pinned: next });
    } catch (error) {
      message.error('Не удалось изменить закрепление');
      patchWork(work.id, { is_pinned: !next });
    }
  };

  // Одна правка — одной или нескольким выбранным работам. save(work) пишет и
  // отдаёт, что изменилось. Что не записалось, остаётся выбранным.
  const updateWorks = async (list, save, { done: doneText, failed: failedText, close = false }) => {
    const { done, failed } = await saveInBatches(list, save);
    if (done.size) setWorks(prev => prev.map(w => (done.has(w.id) ? { ...w, ...done.get(w.id) } : w)));
    if (close && done.has(expandedWorkId)) setExpanded(null);
    setPicked([...done.keys()], false);
    if (!failed.length) message.success(doneText);
    else message.error(list.length === 1 ? failedText : `${failedText}: ${failed.length} из ${list.length}`);
    return !failed.length;
  };

  const openFolderModal = (list) => {
    const keys = new Set(list.map(work => workFolderKey(getWorkFolderPath(work))));
    const path = getWorkFolderPath(list[0]);
    setFolderDestination(keys.size === 1 && path.length ? workFolderKey(path) : null);
    setFolderInput('');
    setFolderModalWorks(list);
  };

  const handleSaveFolder = async () => {
    if (!folderModalWorks || folderSaving) return;
    const name = folderInput.trim();
    const parent = folderDestination ? folderIndex.folders.get(folderDestination) : null;
    if (folderDestination && !parent) {
      message.error('Выберите папку ещё раз');
      return;
    }
    const path = name ? [...(parent?.path || []), name] : (parent?.path || []);
    const key = workFolderKey(path);
    const moved = folderModalWorks.filter(work => workFolderKey(getWorkFolderPath(work)) !== key);
    if (!moved.length) {
      setFolderModalWorks(null);
      return;
    }

    setFolderSaving(true);
    const who = moved.length === 1 ? 'Работа' : worksText(moved.length);
    const ok = await updateWorks(moved, async (work) => {
      const saved = await api.updateWork(work.id, {
        folder: path[0] || '',
        folderPath: path.length > 1 ? path : null,
      });
      if (workFolderKey(getWorkFolderPath(saved)) !== key) throw new Error('Папка не сохранилась');
      return { folder: saved.folder, folder_path: saved.folder_path };
    }, {
      done: path.length ? `${who} в папке «${workFolderLabel(path)}»` : `Без папки: ${who.toLowerCase()}`,
      failed: 'Не удалось сохранить папку',
      close: true,
    });
    setFolderSaving(false);
    if (!ok) return;
    if (name) changeOpenFolders(open => branchKeys(path.slice(0, -1)).forEach(item => open.add(item)));
    setFolderModalWorks(null);
  };

  const archiveWorks = (list, archived) => {
    const many = list.length > 1;
    return updateWorks(list, async (work) => {
      await (archived ? api.archiveWork(work.id) : api.unarchiveWork(work.id));
      return { archived };
    }, {
      done: archived
        ? (many ? `В архиве: ${worksText(list.length)}` : 'Работа перемещена в архив')
        : (many ? `Возвращено из архива: ${worksText(list.length)}` : 'Работа возвращена из архива'),
      failed: archived ? 'Не удалось убрать в архив' : 'Не удалось вернуть из архива',
      close: true,
    });
  };

  // В редактор и обратно: список открывается на той же работе.
  const leaveTo = (open, workId) => {
    rememberReturn({ workId, cardLimit, openGroups: [...openGroups] });
    open(workId);
  };

  const classOf = useCallback(work => linkWorkClass(getWorkClass(work), classGroups), [classGroups]);

  const classFilterOptions = useMemo(() => {
    const options = new Map();
    const addOption = marker => {
      const value = workClassKey(marker);
      if (!value || options.has(value)) return;
      const label = typeof marker === 'number' ? `${marker} класс` : workClassMarker(marker)?.label;
      if (label) options.set(value, { value, label });
    };
    classGroups.forEach(group => addOption(groupWorkClass(group)));
    [...allWorks, ...sharedWorks].forEach(work => addOption(classOf(work)));
    mcTests.forEach(test => addOption(Number(test.class_number)));
    return [...options.values()];
  }, [classGroups, classOf, allWorks, sharedWorks, mcTests]);

  const folderIndex = useMemo(() => indexWorkFolders(allWorks, workFolderPaths), [allWorks, workFolderPaths]);
  const personalFolders = useMemo(() => indexWorkFolders(
    allWorks.filter(work => work.owner === teacher?.id || (isSuperAdmin && !work.owner)),
    workFolderPaths,
  ).folders, [allWorks, teacher?.id, isSuperAdmin, workFolderPaths]);
  const folderOptions = useMemo(() => [...folderIndex.folders.values()]
    .map(({ key, path }) => ({ value: key, label: workFolderLabel(path) }))
    .sort((a, b) => a.label.localeCompare(b.label, 'ru')), [folderIndex]);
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
      const chosen = isFolderPlace(place) ? JSON.parse(place) : [];
      if (from && chosen.length && isInWorkFolder(chosen, from)) {
        setPlace(action === 'delete'
          ? (result.to.length ? workFolderKey(result.to) : 'all')
          : workFolderKey([...path, ...chosen.slice(from.length)]));
      }
      setWorkFolderPaths(result.paths);
      if (action !== 'delete') changeOpenFolders(open => branchKeys(path.slice(0, -1)).forEach(key => open.add(key)));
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
      rootClassName="wm-menu"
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
      <Button type="text" size="small" icon={<MoreOutlined />} title="Действия с папкой" aria-label={`Действия с папкой «${folder.name}»`} />
    </Dropdown>
  );

  // Отбор на месте: список уже весь здесь, вместе с архивом.
  const matched = useMemo(() => allWorks.filter((work) => {
    const saved = getWorkClass(work);
    const workClass = classOf(work);
    return matchesWorkClass(classFilter, workClass)
      && (!hasSearch || codeHits?.workIds.has(work.id) || matchesWorkSearch(
        searchQuery, saved, work.title, topicOptionLabel(work.expand?.topic), workFolderLabel(getWorkFolderPath(work)),
        classGroupsById.get(workClass?.groupId)?.name,
      ));
  }), [allWorks, classOf, classFilter, hasSearch, searchQuery, codeHits, classGroupsById]);

  // Где работу давали, знает сводка. Пока её нет, «Ещё не выдавали» не пишем.
  const statsReady = statsState === 'ready';
  const knowsFate = statsReady && allWorks.some(work => workStats[work.id]?.fate);
  const shownPlace = place === 'fresh' && statsReady && !knowsFate ? 'all' : place;
  const waiting = statsState === 'loading' && (['fresh', 'results'].includes(place) || sortBy === 'weak');

  const placeCounts = useMemo(() => {
    const count = key => matched.filter(work => inPlace(work, workStats[work.id], key)).length;
    return {
      all: count('all'), [UNFILED]: count(UNFILED), archive: count('archive'),
      fresh: knowsFate ? count('fresh') : null, results: statsReady ? count('results') : null,
    };
  }, [matched, workStats, knowsFate, statsReady]);
  // При поиске и отборе по классу пустые папки только мешают.
  const placeFolders = useMemo(() => indexWorkFolders(
    matched.filter(work => !work.archived), hasSearch || classFilter ? [] : workFolderPaths,
  ).root, [matched, hasSearch, classFilter, workFolderPaths]);

  const personal = useMemo(() => personalWorks(allWorks, workStats), [allWorks, workStats]);
  const shownWorks = useMemo(() => sortWorks(
    // Работу выдали прямо здесь — из «Ещё не выдавали» она уходит, когда её свернут.
    matched.filter(work => work.id === expandedWorkId || inPlace(work, workStats[work.id], shownPlace)),
    sortBy, workStats,
  ), [matched, workStats, shownPlace, sortBy, expandedWorkId]);

  // Строки списка: заголовок недели или месяца, работа, пачка личных работ.
  const lines = useMemo(() => {
    const asLine = work => ({ type: 'work', key: work.id, work });
    if (sortBy === 'weak') return shownWorks.map(asLine);
    const pinned = shownWorks.filter(work => work.is_pinned);
    const result = pinned.length ? [{ type: 'title', key: 'pinned', text: 'Закреплённые' }, ...pinned.map(asLine)] : [];
    let period = null;
    for (const entry of buildEntries(shownWorks.filter(work => !work.is_pinned), personal)) {
      const next = periodOf(entry.date);
      if (next !== period) result.push({ type: 'title', key: `title:${next}`, text: next });
      period = next;
      if (!entry.name) { result.push(asLine(entry.works[0])); continue; }
      result.push({ type: 'group', key: entry.key, entry });
      if (openGroups.has(entry.key)) {
        entry.works.forEach(work => result.push({ ...asLine(work), who: personal.get(work.id).who }));
      }
    }
    return result;
  }, [shownWorks, sortBy, personal, openGroups]);

  // Loading skeleton
  if (loading && allWorks.length === 0) {
    return (
      <div className="wm-dashboard">
        {[1, 2, 3, 4, 5].map(i => <div key={i} className="wm-skeleton-section" />)}
      </div>
    );
  }

  const openClassEditor = (list) => {
    const keys = new Set(list.map(work => workClassKey(classOf(work))));
    let value = keys.size === 1 ? classOf(list[0]) : undefined;
    modal.confirm({
      title: list.length === 1 ? 'Класс или группа работы' : `Класс для выбранного: ${worksText(list.length)}`,
      content: <WorkClassEditor initialValue={value} groups={classGroups} onChange={next => { value = next; }} />,
      okText: 'Сохранить',
      cancelText: 'Отмена',
      onOk: async () => {
        if (value && typeof value === 'object' && !value.label.trim()) {
          message.warning('Введите название метки');
          throw new Error('Пустая метка работы');
        }
        const patch = workClassFields(value);
        const ok = await updateWorks(list, async (work) => {
          await api.updateWork(work.id, patch);
          return patch;
        }, { done: 'Класс работы сохранён', failed: 'Не удалось сохранить класс работы' });
        if (!ok) throw new Error('Класс сохранён не у всех работ');
      },
    });
  };

  const menuOf = (items) => {
    const actions = new Map(items.filter(item => item?.run).map(item => [item.key, item.run]));
    return {
      items: items.filter(Boolean).map(({ run, hint, ...item }) => (hint
        ? { ...item, label: <span className="wm-menu-item">{item.label}<small>{hint}</small></span> }
        : item)),
      onClick: ({ key }) => actions.get(key)?.(),
    };
  };

  const lessonItem = work => canEdit && {
    key: 'lesson', icon: <CalendarOutlined />, label: 'К уроку…',
    run: () => openDetails(work.id, 'session', Date.now()),
  };
  const printItem = work => canEdit && onPrintWork && {
    key: 'print', icon: <PrinterOutlined />, label: 'Распечатать', run: () => leaveTo(onPrintWork, work.id),
  };

  const giveMenu = work => menuOf([
    { ...lessonItem(work), hint: 'работа появится у учеников в уроке' },
    { key: 'link', icon: <LinkOutlined />, label: 'Ссылкой ученикам', hint: 'открыть приём и получить ссылку', run: () => giveByLink(work) },
    { key: 'show', icon: <ReadOutlined />, label: 'Только условия', hint: 'решают в тетради, без ответов', run: () => openDetails(work.id, 'show') },
    printItem(work),
  ]);

  const actionsMenu = (work, given) => menuOf([
    canEdit && {
      key: 'record', icon: aiEnabled ? <CameraOutlined /> : <FileDoneOutlined />, label: 'Внести результаты',
      hint: aiEnabled ? 'с бумаги или по фото бланков' : 'с бумаги', run: () => setScanWork(work),
    },
    given && lessonItem(work),
    printItem(work),
    { key: 'parallel', icon: <CopyOutlined />, label: 'Параллельный вариант', run: () => openParallel(work) },
    { key: 'related', icon: <NodeIndexOutlined />, label: 'Похожие работы', run: () => setRelatedWork(work) },
    canEdit && { key: 'marathon', icon: <TrophyOutlined />, label: 'В марафон', run: () => setMarathonWork(work) },
    canEdit && { key: 'line', type: 'divider' },
    canEdit && { key: 'pin', icon: <PushpinOutlined />, label: work.is_pinned ? 'Открепить' : 'Закрепить наверху', run: () => handlePinToggle(work) },
    canEdit && { key: 'class', icon: <TagsOutlined />, label: 'Класс работы', run: () => openClassEditor([work]) },
    canEdit && { key: 'folder', icon: <FolderOutlined />, label: 'В папку', run: () => openFolderModal([work]) },
    canShareWork(work) && { key: 'share', icon: <ShareAltOutlined />, label: work.visibility === 'shared' ? 'Сделать личной' : 'Поделиться с коллегами', run: () => handleShareToggle(work) },
    canShareWork(work) && { key: 'transfer', icon: <SwapOutlined />, label: 'Передать учителю', run: () => openTransfer(work) },
    (canEdit || canDelete) && { key: 'line-2', type: 'divider' },
    canEdit && { key: 'archive', icon: <InboxOutlined />, label: work.archived ? 'Вернуть из архива' : 'В архив', run: () => archiveWorks([work], !work.archived) },
    canDelete && { key: 'delete', icon: <DeleteOutlined />, label: 'Удалить', danger: true, run: () => handleDelete(work) },
  ]);

  const canPick = canEdit && !isMobile;
  const renderWork = ({ work, who }) => {
    const stats = workStats[work.id];
    const isExpanded = expandedWorkId === work.id;
    const action = work.archived ? null : workAction(stats);
    const parts = fateParts(work, stats);
    if (work.expand?.topic) parts.push({ text: topicOptionLabel(work.expand.topic) });
    return (
      <WorkRow key={work.id} work={work} title={who} nested={Boolean(who)} parts={parts}
        classValue={classOf(work)} groupsById={classGroupsById}
        score={doneCount(stats) > 0 ? stats.avgScore : null}
        expanded={isExpanded} onToggle={() => (isExpanded ? setExpanded(null) : openDetails(work.id))}
        picked={picked.has(work.id)} onPick={canPick ? on => setPicked([work.id], on) : null}
        give={canEdit && action === 'give' ? giveMenu(work) : null}
        onResults={action !== 'results' ? null
          : onOpenResults ? () => leaveTo(onOpenResults, work.id) : () => openDetails(work.id, 'results')}
        onEdit={canEdit && onEditWork ? () => leaveTo(onEditWork, work.id) : null}
        menu={actionsMenu(work, action !== 'give')}
      >
        {isExpanded && (
          <WorkDetails work={work} stats={stats} sessions={sessionsByWork[work.id]} view={expanded}
            canEdit={canEdit} version={sessionsVersion} sessionId={resultsSessionId}
            onTab={tab => setExpanded({ id: work.id, tab })} onSession={setResultsSessionId}
            onWorkChange={patch => patchWork(work.id, patch)}
            onSessionChange={() => handleSessionChange(work.id)}
            onSessionOpened={() => handleSessionOpened(work.id)}
            onLessonsChange={() => refreshStats(work.id)} />
        )}
      </WorkRow>
    );
  };
  const renderLine = (line) => {
    if (line.type === 'title') return <h3 key={line.key} className="wm-period">{line.text}</h3>;
    if (line.type === 'work') return renderWork(line);
    const { works: group, name } = line.entry;
    const ids = group.map(work => work.id);
    const parts = groupFate(group, workStats);
    // У одинаковых пачек разные папки — иначе строки не отличить.
    const folder = workFolderLabel(getWorkFolderPath(group[0]));
    if (folder && !isFolderPlace(shownPlace)) parts.push({ text: `папка «${folder}»` });
    return (
      <WorkGroupRow key={line.key} name={name} classValue={classOf(group[0])} groupsById={classGroupsById}
        parts={parts} total={group.length}
        open={openGroups.has(line.key)} onToggle={() => toggleGroup(line.key)}
        picked={ids.every(id => picked.has(id))} onPick={canPick ? on => setPicked(ids, on) : null} />
    );
  };

  const filtersOn = Boolean(searchText.trim() || classFilter);
  const elsewhere = hasSearch && shownPlace !== 'all'
    ? { count: matched.filter(work => !work.archived).length - (shownPlace === 'archive' ? 0 : shownWorks.length), place: 'all', text: 'Искать во всех работах' }
    : { count: hasSearch ? placeCounts.archive : 0, place: 'archive', text: 'Показать архив' };
  const emptyText = () => {
    if (filtersOn) return ['Ничего не найдено', 'Измените запрос или класс'];
    if (sortBy === 'weak') return ['Нет работ с результатами', 'Выберите другой порядок'];
    if (shownPlace === 'fresh') return ['Все работы уже выданы', 'Новые работы появятся здесь, пока их не дали ученикам'];
    if (shownPlace === 'results') return ['Результатов пока нет', 'Работа появится здесь, когда её сдаст хотя бы один ученик'];
    if (shownPlace === 'archive') return ['Архив пуст', 'Сюда попадают работы по кнопке «В архив»'];
    if (isFolderPlace(shownPlace)) return ['В папке пока нет работ', 'Положите работу сюда через «⋯» → «В папку»'];
    if (shownPlace === UNFILED) return ['Все работы разложены по папкам', ''];
    return ['Нет работ', 'Создайте контрольную работу или загрузите её: «Ещё» → «Импорт работы»'];
  };
  // Порция считается по работам: заголовки недель в неё не входят.
  let rowsLeft = cardLimit;
  const visibleLines = lines.filter(line => (line.type === 'title' ? rowsLeft > 0 : rowsLeft-- > 0));
  const pickedWorks = shownWorks.filter(work => picked.has(work.id));
  const inArchive = shownPlace === 'archive';

  const worksContent = (
    <>
      {worksFailed && allWorks.length > 0 && (
        <Alert type="warning" showIcon style={{ marginBottom: 12 }}
          message="Не удалось обновить список — показан прежний"
          action={<Button size="small" onClick={loadWorks}>Повторить</Button>} />
      )}
      {!worksFailed && statsState === 'failed' && (
        <Alert type="warning" showIcon style={{ marginBottom: 12 }}
          message="Не удалось узнать, где давали работы и кто их сдал"
          action={<Button size="small" onClick={loadWorks}>Повторить</Button>} />
      )}
      {worksFailed && !allWorks.length ? (
        <Alert type="error" showIcon message="Не удалось загрузить работы"
          description="Работы на месте, но список не прочитался. Проверьте связь и попробуйте ещё раз."
          action={<Button size="small" onClick={loadWorks}>Повторить</Button>} />
      ) : (
        <div className="wm-cols">
          <WorksPlaces compact={isMobile} place={shownPlace} onPlace={setPlace} counts={placeCounts}
            root={placeFolders} open={openFolders}
            onToggleFolder={key => changeOpenFolders((open) => { if (!open.delete(key)) open.add(key); })}
            onCreate={canEdit ? () => setFolderEditor({ parent: isFolderPlace(place) ? JSON.parse(place) : [], name: '' }) : null} />
          <div className="wm-list-side">
            <div className="wm-list-head">
              <h2>{placeTitle(shownPlace)}</h2>
              <span className="wm-list-count">{worksText(shownWorks.length)}</span>
              {canEdit && personalFolders.has(place) && folderActions(personalFolders.get(place))}
              <Select className="wm-list-sort" aria-label="Порядок работ" value={sortBy} onChange={setSortBy}
                options={WORK_SORTS} popupMatchSelectWidth={false} />
            </div>
            {waiting ? paneFallback : lines.length ? (
              <div className={`wm-list${picked.size ? ' wm-list--picking' : ''}`}>
                {visibleLines.map(renderLine)}
                {visibleLines.length < lines.length && <LoadMoreSentinel key={cardLimit} onMore={showMoreCards} />}
              </div>
            ) : (
              <div className="wm-list wm-empty">
                <div className="wm-empty-text">{emptyText()[0]}</div>
                <div className="wm-empty-hint">{emptyText()[1]}</div>
                {filtersOn && <Button type="link" onClick={resetFilters}>Сбросить поиск и класс</Button>}
              </div>
            )}
            {elsewhere.count > 0 && (
              <div className="wm-elsewhere">
                {elsewhere.place === 'archive' ? 'В архиве найдено' : 'Найдено ещё'}: {worksText(elsewhere.count)}.
                <Button type="link" size="small" onClick={() => setPlace(elsewhere.place)}>{elsewhere.text}</Button>
              </div>
            )}
            {canPick && pickedWorks.length > 0 && (
              <div className="wm-picked" role="toolbar" aria-label="Действия с выбранными работами">
                <span>Выбрано {pickedWorks.length}</span>
                <Button onClick={() => openFolderModal(pickedWorks)}>В папку</Button>
                <Button onClick={() => openClassEditor(pickedWorks)}>Класс</Button>
                <Button onClick={() => archiveWorks(pickedWorks, !inArchive)}>{inArchive ? 'Вернуть из архива' : 'В архив'}</Button>
                <Button type="text" onClick={() => setPicking({ view: listView, ids: new Set() })}>Снять выбор</Button>
              </div>
            )}
          </div>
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
        open={!!folderModalWorks}
        title={folderModalWorks?.length > 1 ? `Папка для выбранного: ${worksText(folderModalWorks.length)}` : 'Папка работы'}
        onCancel={() => { if (!folderSaving) setFolderModalWorks(null); }}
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

  const hasTaskFromCode = test => codeHits?.taskIds.size > 0
    && (test.variants || []).some(variant => variant.tasks?.some(task => codeHits.taskIds.has(task.task_id)));
  const visibleMcTests = mcTests.filter(test => (
    matchesWorkClass(classFilter, Number(test.class_number))
    && (!hasSearch || hasTaskFromCode(test) || matchesWorkSearch(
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
                  {attempts.length > 0 && onOpenTestResults && (
                    <Button size="small" onClick={() => onOpenTestResults(mc.id)}>Результаты</Button>
                  )}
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
                  <Suspense fallback={paneFallback}>
                  <Tabs
                    defaultActiveKey="session"
                    items={[
                      {
                        key: 'session',
                        label: <span><SendOutlined /> Выдача</span>,
                        children: (
                          <SessionPanel mcTestId={mc.id} defaultTitle={mc.title}
                            onSessionChange={(changed) => setMcSessionsByTest(prev => ({
                              ...prev, [mc.id]: [changed, ...(prev[mc.id] || []).filter(s => s.id !== changed.id)],
                            }))} />
                        ),
                      },
                      {
                        key: 'results',
                        label: <span><TeamOutlined /> Результаты{attempts.length > 0 ? ` (${attempts.length})` : ''}</span>,
                        children: session ? (
                          <ResultWorkspace sessionId={session.id} />
                        ) : (
                          <Empty description="Тест ещё не выдан — результатов нет" />
                        ),
                      },
                    ]}
                  />
                  </Suspense>
                </div>
              )}
            </div>
          );
        })
      )}
    </div>
  );

  // ── Вкладка «Общие работы»: работы коллег с visibility=shared ──
  const visibleSharedWorks = sharedWorks.filter(work => matchesWorkClass(classFilter, classOf(work)));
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
                      <WorkClassTag value={classOf(work)} groupsById={classGroupsById} />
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
                          onClick={async () => { await handleShareToggle(work); loadSharedWorks(); }}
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

  // Одни и те же панели — и вкладками, и друг под другом при поиске. Открытая
  // однажды остаётся смонтированной: раньше первая буква поиска рисовала
  // список заново.
  const activeWorks = allWorks.filter(work => !work.archived && matchesWorkClass(classFilter, classOf(work)));
  const seesHomework = isSuperAdmin || teacher?.allowed_sections?.includes('workspace');
  const panes = [
    { key: 'works', icon: <SolutionOutlined />, title: 'Контрольные работы', content: worksContent },
    { key: 'mc', icon: <FormOutlined />, title: 'Тесты с выбором', content: mcContent },
    { key: 'shared', icon: <ShareAltOutlined />, title: 'Общие работы', content: sharedContent, ownOnly: false },
    seesHomework && { key: 'daily', icon: <ReadOutlined />, title: 'Домашние работы', content: <DailyLibraryTab canEdit={canEdit} search={searchQuery} /> },
    { key: 'sheets', icon: <ExperimentOutlined />, title: 'Листы генераторов', content: <GeneratorSheetsTab search={searchQuery} classFilter={classFilter} /> },
  ].filter(Boolean);
  // Запомненной вкладки может уже не быть (закрыли доступ к разделу).
  const shownTab = panes.some(pane => pane.key === activeTab) ? activeTab : 'works';
  const paneShown = pane => (hasSearch ? pane.ownOnly !== false : pane.key === shownTab);
  panes.forEach((pane) => { if (paneShown(pane)) openedPanes.current.add(pane.key); });

  return (
    <div className="wm-dashboard">
      <div className="wm-top">
        <h1>Мои работы</h1>
        <Input
          className="wm-top-search"
          aria-label="Поиск по своим работам"
          placeholder="Название, тема, класс или код задачи"
          prefix={<SearchOutlined />}
          allowClear
          value={searchText}
          onChange={e => setSearchText(e.target.value)}
        />
        <Select
          className="wm-top-class"
          aria-label="Фильтр по классу"
          placeholder="Любой класс"
          allowClear
          value={classFilter}
          onChange={setClassFilter}
          options={classFilterOptions}
          popupMatchSelectWidth={false}
        />
        <Dropdown trigger={['click']} placement="bottomRight" rootClassName="wm-menu" menu={menuOf([
          canEdit && { key: 'import', icon: <ImportOutlined />, label: 'Импорт работы', hint: 'загрузить готовую работу текстом', run: () => navigate('/app/works/import') },
          { key: 'heatmap', icon: <HeatMapOutlined />, label: 'Тепловая карта ошибок', hint: 'темы по нескольким работам', run: () => navigate('/app/works/compare') },
          { key: 'repeated', icon: <NodeIndexOutlined />, label: 'Повторяющиеся ошибки', hint: 'где класс ошибается снова', disabled: activeWorks.length < 2, run: () => setRepeatedErrorsOpen(true) },
        ])}>
          <Button>Ещё <DownOutlined /></Button>
        </Dropdown>
        <Button
          type="text"
          icon={<ReloadOutlined />}
          aria-label="Обновить"
          title="Обновить"
          onClick={() => { if (hasSearch || shownTab === 'works') loadWorks(); else if (shownTab === 'mc') loadMcTests(); else if (shownTab === 'shared') loadSharedWorks(); }}
          loading={shownTab === 'mc' ? mcLoading : (shownTab === 'shared' ? sharedLoading : loading)}
        />
      </div>

      {!hasSearch && (
        <Tabs
          activeKey={shownTab}
          onChange={setActiveTab}
          items={panes.map(({ key, icon, title }) => ({ key, label: <span>{icon} {title}</span> }))}
        />
      )}
      {panes.filter(pane => openedPanes.current.has(pane.key)).map(pane => (
        <section key={pane.key} aria-label={pane.title} hidden={!paneShown(pane)} className={hasSearch ? 'wm-search-section' : undefined}>
          {hasSearch && <Typography.Title level={4}>{pane.title}</Typography.Title>}
          <Suspense fallback={paneFallback}>{pane.content}</Suspense>
        </section>
      ))}
      <Suspense fallback={null}>
      {relatedWork && (
        <RelatedWorksModal work={relatedWork} groups={classGroups} canEdit={canEdit} onClose={() => setRelatedWork(null)}
          onOpenWork={onEditWork ? (id) => { setRelatedWork(null); onEditWork(id); } : null} />
      )}
      {repeatedErrorsOpen && (
        <RepeatedErrorsModal works={activeWorks} topics={topics} canEdit={canEdit} onClose={() => setRepeatedErrorsOpen(false)} />
      )}
      {parallelWork && <ParallelVariantsModal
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
      />}
      {marathonWork && <SendToMarathonModal open work={marathonWork} onClose={() => setMarathonWork(null)} />}
      {scanWork && (
        <ScanBlankModal open work={scanWork} onClose={() => setScanWork(null)} onRecorded={loadWorks} scanEnabled={aiEnabled} />
      )}
      </Suspense>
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
