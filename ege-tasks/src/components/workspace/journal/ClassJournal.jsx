import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert, App, Button, Checkbox, DatePicker, Drawer, Dropdown, Input, Modal, Segmented, Select, Space, Spin, Typography,
} from 'antd';
import {
  CalendarOutlined, ClearOutlined, CopyOutlined, DeleteOutlined, DownOutlined, DownloadOutlined, EditOutlined,
  ExportOutlined, EyeInvisibleOutlined, EyeOutlined, FireOutlined, FormatPainterOutlined, MobileOutlined,
  MergeCellsOutlined, MoreOutlined, PlusOutlined, SettingOutlined, ShrinkOutlined, ArrowsAltOutlined, UnorderedListOutlined,
  RobotOutlined, TrophyOutlined, AuditOutlined, UndoOutlined, FlagOutlined, CalculatorOutlined, FolderAddOutlined,
  ReloadOutlined, GiftOutlined, BookOutlined,
} from '@ant-design/icons';
import { useNavigate, useSearchParams } from 'react-router-dom';
import dayjs from 'dayjs';
import { api } from '../../../shared/services/pocketbase';
import { useAuth } from '../../../contexts/AuthContext';
import useIsMobile from '../../../hooks/useIsMobile';
import useLeaveGuard from '../../../hooks/useLeaveGuard';
import { academicYearStartDate, currentAcademicYear } from '../../../utils/academicYear';
import {
  buildGrid, columnMonths, columnScale, findSheetColumn, indexAttendance, indexMarks, inPeriod,
  sheetColumnPreset, findRefColumn, geometryWorkColumnPreset,
  journalTable, markKey, parseCellInput, parseClipboard, planPaste, SCALE_LABELS,
  suggestNextTitle, toCsv, toStoredDate, toTsv, yearWindow, formatNumber, dayOf,
  ALL_YEARS, groupsOfYear, journalGroupYear, journalYears, pickGroupForYear,
  isExamBlock, blockKindLabel, retakeHistoryComment, rangePeriod, parsePeriodRange, monthRange,
  retakeTargets, ATTESTATION_CATEGORY, periodColumns, periodLabel, planAttestationFill,
  suggestAttestationPeriod, suggestAttestationTitle, isTopicBlock, projectJournalTopics, sortJournalColumns,
  shortDay, journalColumnGroup, missingCells, overlayMarks, undoStep, planUndo, planFill, inputTotal,
  rowOrder, orderRows, nextSort, isVacationBlock, isCollapsed, withCollapsed,
} from '../../../utils/classJournal';
import { mapSkip, projectExamRatings, ratingOf, targetGroups } from '../../../utils/examRating';
import { normalizeStructure, rowCount } from '../../../utils/geometryWork';
import { journalLessonSessionIds } from '../../../utils/journalLessonLinks';
import { journalBlocks, journalColumns, journalOnline, studentReport } from '../../../utils/journalStudent';
import JournalDailyFilter, { useJournalDailyFilter } from './JournalDailyFilter';
import { DAILY_FILTERS } from '../../../utils/journalDailyFilter';
import JournalDailyActions, { dailyMenuItems } from './JournalDailyActions';
import { EmptyState } from '../ui';
import JournalGrid from './JournalGrid';
import JournalColumnModal, { lessonOptionLabel } from './JournalColumnModal';
import JournalColumnEntry from './JournalColumnEntry';
import WorkColumnModal from './WorkColumnModal';
import IntensiveModal from './IntensiveModal';
import ExamModal from './ExamModal';
import VacationBlockModal from './VacationBlockModal';
import ExamRatingModal from './ExamRatingModal';
import ExamLinkModal from './ExamLinkModal';
import useExamRatings from './useExamRatings';
import IntensiveFeedbackModal from './IntensiveFeedbackModal';
import RetakeMergeModal from './RetakeMergeModal';
import AttestationModal from './AttestationModal';
import JournalTopicModal from './JournalTopicModal';
import JournalGapsBar from './JournalGapsBar';
import JournalUnsavedBar from './JournalUnsavedBar';
import JournalStudentCard from './JournalStudentCard';
import loadJournal from './loadJournal';
import './journal.css';

// Дата пересдачи в комментарии клетки — сегодняшняя.
const today = () => dayjs().format('YYYY-MM-DD');

const { Text } = Typography;

const LS_GROUP = 'journal.groupId';
const LS_MODE = 'journal.mode';
const LS_COLLAPSED = 'journal.collapsedBlocks';
const LS_EXPANDED_TOPICS = 'journal.expandedTopics';
const RANGE = 'range';
const UNDO_LIMIT = 50;
const NO_VACATION_BLOCK = 'На сервере ещё нет блока «Каникулы» (миграция 1797300000)';
const NO_RATING_FIELD = 'Рейтинг не сохранился: на сервере ещё нет поля (миграция 1796700000)';

// Готовые промежутки у выбора дат; «с 1 сентября» — начало учебного года.
const rangePresets = [
  { label: 'Последние 7 дней', value: () => [dayjs().subtract(6, 'day'), dayjs()] },
  { label: 'Последние 14 дней', value: () => [dayjs().subtract(13, 'day'), dayjs()] },
  { label: 'Этот месяц', value: () => [dayjs().startOf('month'), dayjs()] },
  {
    label: 'С 1 сентября',
    value: () => {
      const y = dayjs().month() >= 7 ? dayjs().year() : dayjs().year() - 1;
      return [dayjs(`${y}-09-01`), dayjs()];
    },
  },
];
const readLS = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const writeLS = (k, v) => { try { localStorage.setItem(k, v); } catch { /* приватный режим */ } };

// Не больше N запросов разом: вставка столбца на 30 учеников — это 30 записей.
async function runLimited(tasks, limit = 6) {
  let next = 0;
  const worker = async () => {
    while (next < tasks.length) {
      const task = tasks[next];
      next += 1;
      await task();
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, tasks.length) }, worker));
}

const sameOnline = (a, b) => (a.workId && a.workId === (b.work || b.workId))
  || (a.sessionId && a.sessionId === (b.session || b.sessionId))
  || (a.dailyTestId && a.dailyTestId === (b.dailyTestId || (b.ref?.type === 'daily_test' && b.ref.id)));

/**
 * Журнал класса (v3.9.236): ученики × колонки — ручные отметки за бумажные
 * работы и онлайн-работы Lemma в одной таблице. Логика — `utils/classJournal.js`,
 * сеть — `pb/journal.js`, сетка — `JournalGrid`.
 */
export default function ClassJournal() {
  const { message, modal } = App.useApp();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  // Вход из карточки урока (календарь): ?group=<класс>&lesson=<урок> — завести
  // колонку этого урока; ?entry=<колонка> — сразу «Ввод списком». Разбираются
  // один раз, когда журнал нужного класса загрузился, и стираются из адреса.
  const pendingParams = useRef({
    group: searchParams.get('group'),
    lesson: searchParams.get('lesson'),
    entry: searchParams.get('entry'),
    // «Внести» из «За мной»: id колонок, где подсветить пустые клетки.
    gaps: searchParams.get('gaps'),
    // «В журнал» у листа генератора: колонка по этому листу (v3.9.240).
    sheet: searchParams.get('sheet'),
    // «В журнал» у работы раздела «Геометрия»: колонка по этой работе.
    gwork: searchParams.get('gwork'),
  });
  const isMobile = useIsMobile();
  const { teacher, isSuperAdmin, canEdit, canDelete, aiEnabled, hasSection } = useAuth();
  const canManageTopics = canEdit && hasSection('workspace');
  const currentYear = currentAcademicYear();

  const [groups, setGroups] = useState([]);
  const [groupsLoading, setGroupsLoading] = useState(true);
  const [groupId, setGroupId] = useState(null);
  // Учебный год в выборе класса: по умолчанию текущий, прошлые — по выбору
  // учителя. Открытый класс задаёт год сам (прошлогодний — свой год).
  const [year, setYear] = useState(currentYear);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [mode, setMode] = useState(() => (['grade', 'percent'].includes(readLS(LS_MODE)) ? readLS(LS_MODE) : 'raw'));
  const [period, setPeriod] = useState('all');
  const [showHidden, setShowHidden] = useState(false);
  const [pending, setPending] = useState(0);
  const [groupsError, setGroupsError] = useState(false);
  const [groupsTry, setGroupsTry] = useState(0); // «Повторить» у списка классов
  const [loadError, setLoadError] = useState(false);
  // Отметки, которые не удалось записать: ключ клетки → { colId, studentId,
  // value, comment, gid }. Остаются на экране, пока не запишутся или учитель
  // сам от них не откажется; смену класса переживают. У онлайн-работы, которую
  // не удалось закрепить колонкой, вместо colId — сама колонка (`col`).
  const [unsaved, setUnsavedState] = useState(() => new Map());
  const unsavedRef = useRef(unsaved);
  const setUnsaved = useCallback((fn) => {
    const next = new Map(unsavedRef.current);
    fn(next);
    unsavedRef.current = next;
    setUnsavedState(next);
  }, []);
  const [undoStack, setUndoStack] = useState([]); // правки класса: [клетки «было → стало»]
  const [colModal, setColModal] = useState(null); // { column } — null-колонка = новая
  const [dailyAction, setDailyAction] = useState(null); // ЕДТ: { key: daily-control | daily-credit, col }
  const [colSaving, setColSaving] = useState(false);
  const [workModal, setWorkModal] = useState(false);
  const [entryKey, setEntryKey] = useState(null);
  const [gapIds, setGapIds] = useState(null); // Set id колонок с подсветкой пустых клеток
  const [fill, setFill] = useState(null); // { column, text, error }
  const [retakeKey, setRetakeKey] = useState(null); // колонка-пересдача для «Это пересдача колонки…»
  // Аттестация за период (v3.9.414): { column, fill } — null-колонка = новая.
  const [attModal, setAttModal] = useState(null);
  const [attSaving, setAttSaving] = useState(false);
  const [blockModal, setBlockModal] = useState(null); // { block } — null-блок = новый интенсив
  const [blockSaving, setBlockSaving] = useState(false);
  // Зачёт / экзамен (v3.9.334): { block } — правка, { block: null, kind } — новый.
  const [examModal, setExamModal] = useState(null);
  const [ratingId, setRatingId] = useState(null); // блок, чей рейтинг открыт (v3.9.618)
  const [ratingLink, setRatingLink] = useState(false);
  const [topicModal, setTopicModal] = useState(null);
  const [topicSaving, setTopicSaving] = useState(false);
  const [topicStudent, setTopicStudent] = useState(null);
  const [sort, setSort] = useState({ by: 'name', dir: 'asc' });
  const [panel, setPanel] = useState(null); // карточка ученика: { studentId, open }
  const [focusCell, setFocusCell] = useState(null); // клетка, к которой ведёт карточка
  const pendingShow = useRef(null);
  const [expandedTopics, setExpandedTopics] = useState(() => {
    try { return new Set(JSON.parse(readLS(LS_EXPANDED_TOPICS) || '[]')); } catch { return new Set(); }
  });
  const [vacationModal, setVacationModal] = useState(null); // блок «Каникулы» в настройке: { id, campaignId }
  const [feedbackBlockId, setFeedbackBlockId] = useState(null);
  // Образцы стиля, сохранённые в этой сессии (запись учителя в контексте
  // авторизации обновится только при следующем входе).
  const [myExamples, setMyExamples] = useState(null);
  // Свёрнутые интенсивы: видны только «за день», зачёт и итог.
  const [collapsed, setCollapsed] = useState(() => {
    try { return new Set(JSON.parse(readLS(LS_COLLAPSED) || '[]')); } catch { return new Set(); }
  });

  const dataRef = useRef(null);
  dataRef.current = data;
  const loadSeq = useRef(0);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  // Очередь записи по клеткам: правки одной клетки уходят строго по порядку,
  // а на экран ложится ответ только на последнюю — иначе быстрые «5 → 4»
  // могли вернуться с сервера наоборот.
  // Последняя запись каждой клетки: журнал, перечитанный посреди записи, не
  // должен вернуть на экран то, что было до неё.
  const writeNo = useRef(0);
  const lastWrites = useRef(new Map()); // key → { entry, gid, at, done }
  const serverIds = useRef(new Map());
  const versions = useRef(new Map());
  const queues = useRef(new Map());
  const materializing = useRef(new Map());

  // ── Классы ────────────────────────────────────────────────────────────────
  useEffect(() => {
    let alive = true;
    setGroupsLoading(true);
    setGroupsError(false);
    (async () => {
      try {
        // Журнал — и исторический экран: прошлогодний (архивный) класс открывается.
        const list = await api.getTeachingGroups({ allYears: true, includeArchived: true });
        if (!alive) return;
        const sorted = [...list.filter((g) => !g.archived), ...list.filter((g) => g.archived)];
        setGroups(sorted);
        const saved = readLS(LS_GROUP);
        const wanted = pendingParams.current.group;
        const asked = wanted && sorted.find((g) => g.id === wanted);
        if (wanted && !asked) {
          // Класс из ссылки недоступен — ссылку не исполняем.
          pendingParams.current = {};
          setSearchParams({}, { replace: true });
        }
        const pick = asked
          || sorted.find((g) => g.id === saved)
          || sorted.find((g) => g.year === currentYear && !g.archived)
          || sorted[0];
        if (asked) writeLS(LS_GROUP, asked.id);
        setGroupId(pick?.id || null);
        setYear(pick ? journalGroupYear(pick, currentYear) : currentYear);
      } catch {
        if (alive) setGroupsError(true);
      } finally {
        if (alive) setGroupsLoading(false);
      }
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groupsTry]);

  // ── Загрузка журнала класса ───────────────────────────────────────────────
  const load = useCallback(async (gid) => {
    const group = groups.find((g) => g.id === gid) || null;
    const seq = ++loadSeq.current;
    const startedAt = writeNo.current;
    setLoading(true);
    setLoadError(false);
    try {
      const fresh = await loadJournal(group || { id: gid });
      if (seq !== loadSeq.current) return;

      // Очереди и версии клеток не сбрасываем: запись прошлого класса может ещё
      // идти, и её сбой не должен пройти незамеченным.
      for (const m of fresh.marks) serverIds.current.set(markKey(m.col, m.student), m.id);
      setData({
        ...fresh,
        loadNo: seq,
        marks: overlayMarks(fresh.marks, [
          ...[...lastWrites.current.values()].filter((w) => !w.done || w.at > startedAt).map((w) => w.entry),
          ...unsavedRef.current.values(),
        ].filter((e) => e.gid === gid && e.colId)),
      });
      if (fresh.daily.missing) message.warning('Серверный модуль журнала ЕДТ ещё не установлен');
    } catch (e) {
      if (seq === loadSeq.current) {
        console.error('journal load failed', e);
        // Перечитать открытый журнал не вышло — то, что на экране, не убираем.
        if (dataRef.current?.groupId === gid) message.error('Не удалось обновить журнал — на экране прежние данные');
        else {
          setLoadError(true);
          setData(null);
        }
      }
    } finally {
      if (seq === loadSeq.current) setLoading(false);
    }
  }, [groups, message]);

  useEffect(() => {
    if (groupId) load(groupId);
  }, [groupId, load]);
  useEffect(() => { setUndoStack([]); }, [groupId]);

  // Не записалось — спрашиваем перед любым уходом из журнала. Пока запись идёт,
  // держим только закрытие вкладки: внутри приложения она дойдёт и так.
  const guard = useLeaveGuard(unsaved.size > 0);
  useEffect(() => {
    if (!pending) return undefined;
    const warn = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [pending]);

  // ── Производные ───────────────────────────────────────────────────────────
  // Каникулярные задания класса стоят в журнале блоками и без записи в базе.
  const blocks = useMemo(
    () => journalBlocks({ blocks: data?.blocks, vacation: data?.vacation, attempts: data?.attempts }),
    [data?.blocks, data?.vacation, data?.attempts],
  );
  const online = useMemo(() => journalOnline({
    attempts: data?.attempts, daily: data?.daily, vacation: data?.vacation, students: data?.students,
    blocks, columns: data?.columns,
  }), [data?.attempts, data?.daily, data?.vacation, data?.students, blocks, data?.columns]);
  const lessonsById = useMemo(() => new Map((data?.lessons || []).map((l) => [l.id, l])), [data?.lessons]);
  const eventBlocks = useMemo(() => blocks.filter((block) => !isTopicBlock(block)), [blocks]);
  const blocksById = useMemo(() => new Map(blocks.map((b) => [b.id, b])), [blocks]);
  const allColumns = useMemo(
    () => journalColumns({
      columns: data?.columns, deadlines: data?.deadlines, blocks,
      lessons: data?.lessons, groupId: data?.groupId, sessions: data?.sessions,
    }, online)
      // Подпись урока — для подсказки в шапке колонки.
      .map((c) => (c.lessonId
        ? { ...c, lessonLabel: lessonOptionLabel(lessonsById.get(c.lessonId)) || 'урок календаря' }
        : c)),
    [data?.columns, data?.deadlines, data?.lessons, data?.groupId, data?.sessions, online, lessonsById, blocks],
  );
  const hiddenCount = useMemo(() => allColumns.filter((c) => c.hidden).length, [allColumns]);
  // «Все / Без домашних тестов / Только домашние тесты» — запоминается для класса.
  const dailyFilter = useJournalDailyFilter(groupId, allColumns);
  const months = useMemo(
    () => columnMonths(allColumns.filter((c) => showHidden || !c.hidden)),
    [allColumns, showHidden],
  );
  useEffect(() => {
    // Свой период живёт и без колонок в нём — сбрасываем только пропавший месяц.
    if (period !== 'all' && !parsePeriodRange(period) && !months.some((m) => m.key === period)) setPeriod('all');
  }, [months, period]);
  const periodRange = parsePeriodRange(period);
  // «Свой период…»: открывается с выбранного месяца, иначе — с начала текущего.
  const choosePeriod = useCallback((v) => {
    if (v !== RANGE) { setPeriod(v); return; }
    setPeriod((p) => (parsePeriodRange(p) ? p
      : monthRange(p) || rangePeriod(dayjs().startOf('month').format('YYYY-MM-DD'), dayjs().format('YYYY-MM-DD'))));
  }, []);
  const periodSet = useMemo(
    () => sortJournalColumns(allColumns.filter((c) => (showHidden || !c.hidden) && inPeriod(c, period) && dailyFilter.keep(c)), blocksById),
    [allColumns, showHidden, period, blocksById, dailyFilter.keep],
  );
  // Свёрнутые части в сетке не видны, но в долгах ученика остаются.
  const sourceColumns = useMemo(
    () => periodSet.filter((c) => !(c.role === 'work' && isCollapsed(blocksById.get(c.blockId), collapsed))),
    [periodSet, collapsed, blocksById],
  );
  const blockColumns = useMemo(() => allColumns.filter((c) => c.blockId), [allColumns]);
  const marksIndex = useMemo(() => indexMarks(data?.marks || []), [data?.marks]);
  const attendanceIndex = useMemo(() => indexAttendance(data?.attendance || []), [data?.attendance]);
  const sourceGrid = useMemo(
    () => buildGrid(data?.students || [], sourceColumns, marksIndex, online.cells, {
      mode, attendance: attendanceIndex, blocks, blockColumns, allColumns, summaryColumns: periodSet,
    }),
    [data?.students, sourceColumns, periodSet, marksIndex, online, mode, attendanceIndex, blocks, blockColumns, allColumns],
  );
  const { ratings, reload: reloadRatings } = useExamRatings({
    data, allColumns, marksIndex, attendance: attendanceIndex,
  });
  // Порядок строк ставится нажатием на заголовок, сменой отбора и обновлением —
  // но не отметкой: иначе строка уезжала бы из-под рук посреди ввода столбца.
  const order = useMemo(
    () => rowOrder(sourceGrid.rows, sort),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sort, data?.loadNo, period, showHidden, dailyFilter.mode],
  );
  const { columns, grid } = useMemo(() => {
    const shown = projectJournalTopics(sourceColumns, sourceGrid, blocksById, expandedTopics);
    const rated = projectExamRatings(shown.columns, shown.grid, ratings);
    return { columns: rated.columns, grid: { ...rated.grid, rows: orderRows(rated.grid.rows, order) } };
  }, [sourceColumns, sourceGrid, blocksById, expandedTopics, ratings, order]);
  // Карточка ученика — по тем же колонкам, что и сводка его строки.
  const panelStudent = panel && data?.students.find((s) => s.id === panel.studentId);
  const panelReport = useMemo(() => (panelStudent ? studentReport(panelStudent, periodSet, {
    marksIndex, onlineCells: online.cells, mode, attendance: attendanceIndex, blocks, blockColumns, allColumns,
  }) : null), [panelStudent, periodSet, marksIndex, online, mode, attendanceIndex, blocks, blockColumns, allColumns]);
  // Считается по живым отметкам: вписали — подсветка с клетки уходит.
  const gaps = useMemo(() => (gapIds && data ? missingCells({
    columns: data.columns, marks: data.marks, attendance: data.attendance, only: gapIds,
    studentsOf: () => data.students.filter((s) => !s.former),
  }) : null), [gapIds, data]);
  const gapCells = useMemo(() => (gaps
    ? new Set([...gaps].flatMap(([col, list]) => list.map((s) => markKey(col, s.id)))) : null), [gaps]);
  const group = data?.group || groups.find((g) => g.id === groupId) || null;
  const topicStudentRow = topicStudent && sourceGrid.rows.find((row) => row.student.id === topicStudent.studentId);
  const topicStudentBlock = topicStudent && blocksById.get(topicStudent.topicId);

  // Обратная связь по интенсиву: все его колонки (и свёрнутые работы тоже) и
  // строки по ним — из них собираются данные для черновика.
  const feedback = useMemo(() => {
    if (!feedbackBlockId) return null;
    const block = blocksById.get(feedbackBlockId);
    if (!block) return null;
    const cols = allColumns.filter((c) => c.blockId === block.id && !c.hidden);
    const g = buildGrid(data?.students || [], cols, marksIndex, online.cells, {
      mode: 'raw', views: false, attendance: attendanceIndex, blocks,
    });
    return { block, cols, rows: g.rows, totalIndex: cols.findIndex((c) => c.role === 'total') };
  }, [feedbackBlockId, blocksById, allColumns, data?.students, marksIndex, online, attendanceIndex, blocks]);

  // ── Запись клеток ─────────────────────────────────────────────────────────
  const patchData = useCallback((gid, fn) => {
    setData((d) => (d && d.groupId === gid ? fn(d) : d));
  }, []);

  const settle = useCallback((gid, colId, studentId, rec) => {
    patchData(gid, (d) => {
      const key = markKey(colId, studentId);
      const rest = d.marks.filter((m) => markKey(m.col, m.student) !== key);
      return { ...d, marks: rec ? [...rest, rec] : rest };
    });
  }, [patchData]);

  // Записать клетку. → true — записана (или её уже сменила более новая правка),
  // false — нет: тогда она остаётся в `unsaved`.
  const saveCell = useCallback((gid, entry) => {
    const { colId, studentId, value, comment } = entry;
    const key = markKey(colId, studentId);
    const ver = (versions.current.get(key) || 0) + 1;
    versions.current.set(key, ver);
    const isLast = () => versions.current.get(key) === ver;
    const write = { entry: { colId, studentId, value, comment, gid }, at: ++writeNo.current, done: false };
    lastWrites.current.set(key, write);
    const prev = queues.current.get(key) || Promise.resolve();
    const run = prev.then(async () => {
      try {
        const rec = await api.saveJournalMark({ colId, studentId, value, comment }, serverIds.current.get(key) || null);
        if (rec) serverIds.current.set(key, rec.id);
        else serverIds.current.delete(key);
        if (isLast()) settle(gid, colId, studentId, rec);
        return true;
      } catch (err) {
        console.error('journal mark save failed', err);
        if (!isLast()) return true;
        setUnsaved((map) => map.set(key, write.entry));
        return false;
      } finally {
        write.done = true;
        write.at = ++writeNo.current;
      }
    });
    queues.current.set(key, run);
    return run;
  }, [settle, setUnsaved]);

  // undo: false — правка, которую «Отменить» вернуть не сможет или не должна.
  // → сколько отметок не записалось.
  const persist = useCallback(async (entries, { undo = true, gid = dataRef.current?.groupId } = {}) => {
    if (!entries.length) return 0;
    if (undo && gid === dataRef.current?.groupId) {
      const step = undoStep(entries, indexMarks(dataRef.current?.marks || []));
      if (step) setUndoStack((list) => [...list, step].slice(-UNDO_LIMIT));
    }
    patchData(gid, (d) => ({ ...d, marks: overlayMarks(d.marks, entries) }));
    if (unsavedRef.current.size) {
      setUnsaved((map) => entries.forEach((e) => map.delete(markKey(e.colId, e.studentId))));
    }
    setPending((n) => n + entries.length);
    let failed = 0;
    await runLimited(entries.map((e) => async () => { if (!await saveCell(gid, e)) failed += 1; }));
    setPending((n) => n - entries.length);
    if (failed) {
      message.error({
        key: 'journal-unsaved',
        content: mounted.current
          ? `Не сохранилось отметок: ${failed}. Они остались в журнале — нажмите «Повторить».`
          : `Не сохранилось отметок: ${failed}. Журнал уже закрыт — откройте его и внесите их заново.`,
      });
    }
    return failed;
  }, [patchData, saveCell, setUnsaved, message]);

  // Отказаться от незаписанного: на экран — то, что действительно на сервере.
  const discardUnsaved = async () => {
    const gid = dataRef.current?.groupId;
    try {
      const marks = gid ? await api.getJournalMarks(gid) : [];
      for (const m of marks) serverIds.current.set(markKey(m.col, m.student), m.id);
      setUnsaved((map) => map.clear());
      patchData(gid, (d) => ({ ...d, marks }));
    } catch {
      message.error('Нет связи с сервером — отметки оставлены на экране');
    }
  };

  const undoLast = useCallback(() => {
    const step = undoStack[undoStack.length - 1];
    const d = dataRef.current;
    if (!step || !d) return;
    setUndoStack((list) => list.slice(0, -1));
    const { entries, skipped } = planUndo(step, indexMarks(d.marks), new Set(d.columns.map((c) => c.id)));
    if (!entries.length) {
      message.info('Отменить нельзя: эти клетки уже изменили или колонку удалили');
      return;
    }
    persist(entries, { undo: false });
    const [one] = entries;
    message.info(entries.length === 1
      ? `Отменено: ${d.students.find((x) => x.id === one.studentId)?.name || 'ученик'}, «${d.columns.find((c) => c.id === one.colId)?.title || ''}»`
      : `Отменено, клеток: ${entries.length}${skipped ? `; изменённые позже не тронуты: ${skipped}` : ''}`);
  }, [undoStack, persist, message]);

  // Удалённая колонка: её отметки больше не ждут записи.
  const forgetColumns = useCallback((ids) => {
    const gone = (key) => ids.has(key.split('|')[0]);
    for (const key of [...lastWrites.current.keys()]) if (gone(key)) lastWrites.current.delete(key);
    for (const key of [...serverIds.current.keys()]) if (gone(key)) serverIds.current.delete(key);
    if ([...unsavedRef.current.keys()].some(gone)) {
      setUnsaved((map) => { for (const key of [...map.keys()]) if (gone(key)) map.delete(key); });
    }
  }, [setUnsaved]);

  // Блок «Каникулы» собирается из задания; запись о нём нужна, только чтобы
  // хранить итоги, свои колонки и настройку. Заводим её при первой из них.
  const ensureBlockId = useCallback(async (block, gid = dataRef.current?.groupId) => {
    if (!block.virtual) return block.id;
    const same = (b) => b.kind === 'vacation' && b.campaign === block.campaignId;
    const known = dataRef.current?.groupId === gid && (dataRef.current.blocks || []).find(same);
    if (known) return known.id;
    const jobKey = `${gid}|block|${block.campaignId}`;
    if (materializing.current.has(jobKey)) return materializing.current.get(jobKey);
    const put = (rec) => patchData(gid, (d) => (d.blocks.some((b) => b.id === rec.id)
      ? d : { ...d, blocks: [...d.blocks, rec] }));
    const job = (async () => {
      try {
        const rec = await api.createJournalBlock({
          group: gid, kind: 'vacation', campaign: block.campaignId, title: block.title,
          date_from: toStoredDate(block.date_from), date_to: toStoredDate(block.date_to),
        });
        put(rec);
        return rec.id;
      } catch (e) {
        if (e?.response?.data?.kind) throw new Error(NO_VACATION_BLOCK);
        // Блок уже завели во второй вкладке или со-учитель — берём его.
        const rec = (await api.getJournalBlocks(gid)).find(same);
        if (!rec) throw e;
        put(rec);
        return rec.id;
      }
    })();
    materializing.current.set(jobKey, job);
    try {
      return await job;
    } finally {
      materializing.current.delete(jobKey);
    }
  }, [patchData]);

  // Найденная по попыткам онлайн-колонка записи в БД не имеет — заводим её
  // при первой правке (клетки, настроек, «скрыть»).
  const ensureColumnId = useCallback(async (col, gid = dataRef.current?.groupId) => {
    if (col.id) return col.id;
    // Части каникул не закрепляются: они считаются из задания.
    if (col.readOnly) throw new Error('Колонка только для чтения');
    const known = dataRef.current?.groupId === gid && dataRef.current.columns.find((c) => sameOnline(col, c));
    if (known) return known.id;
    const jobKey = `${gid}|${col.key}`;
    if (materializing.current.has(jobKey)) return materializing.current.get(jobKey);
    const job = (async () => {
      if (col.vacationBlock) {
        const block = await ensureBlockId(col.vacationBlock, gid);
        // Второй «Итог» считался бы в среднем ещё раз: сначала смотрим, не
        // завели ли его в другой вкладке.
        const list = await api.getJournalColumns(gid);
        const rec = list.find((c) => c.block === block && c.role === 'total') || await api.createJournalColumn({
          group: gid, title: col.title, date: toStoredDate(col.day), source: 'manual',
          block, role: 'total', scale: col.scale, weight: 1, category: blockKindLabel({ kind: 'vacation' }),
        });
        patchData(gid, (d) => (d.columns.some((c) => c.id === rec.id) ? d : { ...d, columns: [...d.columns, rec] }));
        return rec.id;
      }
      try {
        const rec = await api.createJournalColumn({
          group: gid,
          title: col.title,
          date: toStoredDate(col.day),
          source: col.dailyTestId ? 'manual' : col.source,
          ...(col.dailyTestId ? { ref: { type: 'daily_test', id: col.dailyTestId }, scale: 'percent' }
            : col.workId ? { work: col.workId } : { session: col.sessionId }),
          weight: 1,
          ...(['work', 'session'].includes(col.source) ? {
            lesson: col.lessonId || '', ref: { ...col.ref, journalLessonMode: col.lessonMode || 'auto' },
          } : {}),
        });
        patchData(gid, (d) => d.columns.some((column) => column.id === rec.id)
          ? d : { ...d, columns: [...d.columns, rec] });
        return rec.id;
      } catch (e) {
        // Уже закрепили (вторая вкладка, со-учитель) — берём существующую.
        const list = await api.getJournalColumns(gid);
        const rec = list.find((c) => sameOnline(col, c));
        if (!rec) throw e;
        patchData(gid, (d) => ({ ...d, columns: list }));
        return rec.id;
      }
    })();
    materializing.current.set(jobKey, job);
    try {
      return await job;
    } finally {
      materializing.current.delete(jobKey);
    }
  }, [patchData, ensureBlockId]);

  // items: [{ col, student, value, comment }]
  const writeCells = useCallback(async (items, { undo = true, gid = dataRef.current?.groupId } = {}) => {
    if (!items.length) return;
    const ids = new Map();
    let reason = '';
    const virtual = new Map(items.filter((it) => !it.col.id).map((it) => [it.col.key, it.col]));
    for (const col of virtual.values()) {
      try {
        ids.set(col.key, await ensureColumnId(col, gid));
      } catch (e) {
        console.error('journal column materialize failed', e);
        if (e?.message === NO_VACATION_BLOCK) reason = e.message;
      }
    }
    // Работу не закрепили — отметки к ней ждут «Повторить» вместе с остальными.
    const colIdOf = (it) => it.col.id || ids.get(it.col.key);
    const lost = items.filter((it) => !colIdOf(it));
    if (lost.length || unsavedRef.current.size) {
      setUnsaved((map) => {
        for (const it of items) map.delete(markKey(it.col.key, it.student.id));
        for (const it of lost) {
          map.set(markKey(it.col.key, it.student.id), {
            col: it.col, studentId: it.student.id, value: it.value, comment: it.comment, gid,
          });
        }
      });
    }
    if (lost.length) {
      message.error({
        key: 'journal-unsaved',
        content: `Не сохранилось отметок: ${lost.length} — ${reason || 'колонка не закрепилась в журнале'}. Нажмите «Повторить».`,
      });
    }
    await persist(items.filter(colIdOf).map((it) => ({
      colId: colIdOf(it),
      studentId: it.student.id,
      value: it.value,
      comment: it.comment,
    })), { undo, gid });
  }, [ensureColumnId, persist, setUnsaved, message]);

  const retryUnsaved = useCallback(() => {
    const byGroup = new Map();
    for (const e of unsavedRef.current.values()) byGroup.set(e.gid, [...(byGroup.get(e.gid) || []), e]);
    for (const [gid, entries] of byGroup) {
      persist(entries.filter((e) => e.colId)
        .map(({ colId, studentId, value, comment }) => ({ colId, studentId, value, comment })), { undo: false, gid });
      writeCells(entries.filter((e) => !e.colId)
        .map((e) => ({ col: e.col, student: { id: e.studentId }, value: e.value, comment: e.comment })), { undo: false, gid });
    }
  }, [persist, writeCells]);

  // Связь вернулась — дописываем сами.
  useEffect(() => {
    if (!unsaved.size) return undefined;
    window.addEventListener('online', retryUnsaved);
    return () => window.removeEventListener('online', retryUnsaved);
  }, [unsaved.size, retryUnsaved]);

  const commitCell = useCallback((c, r, raw) => {
    const col = columns[c];
    const row = grid.rows[r];
    if (!col || col.topicSummary || !row) return null;
    if (col.computed) return 'Считается само — по отметкам за части';
    if (col.readOnly) return 'Колонка считается сама — правится на странице задания';
    if (!canEdit) return 'Нет прав на правку журнала';
    const cell = row.cells[c];
    const parsed = parseCellInput(raw, col, { prev: cell.stored, cell });
    if (!parsed.ok) return parsed.error;
    if ((cell.stored || '') === parsed.stored) return null;
    // Сдал дозачёт — оценка с точкой уходит в комментарий; пересдача через
    // «/» — в комментарий дата.
    const comment = retakeHistoryComment(cell.stored, parsed.stored, cell.comment || '', { day: today() });
    writeCells([{ col, student: row.student, value: parsed.stored, comment }]);
    return null;
  }, [columns, grid, canEdit, writeCells]);

  const handlePaste = useCallback((r0, c0, text) => {
    if (!canEdit || columns[c0]?.topicSummary || columns[c0]?.readOnly) return;
    const block = parseClipboard(text);
    const plan = planPaste(block, { row: r0, col: c0, rowCount: grid.rows.length, colCount: columns.length });
    const items = [];
    const errors = [];
    let skippedOnline = 0;
    for (const { r, c, raw } of plan.cells) {
      const col = columns[c];
      const row = grid.rows[r];
      if (col.topicSummary || col.readOnly) continue;
      if (col.online) {
        if (raw) skippedOnline += 1;
        continue;
      }
      const cell = row.cells[c];
      const parsed = parseCellInput(raw, col, { prev: cell.stored, paste: true });
      if (!parsed.ok) {
        errors.push(`${row.student.name} · ${col.title}: «${raw}»`);
        continue;
      }
      if ((cell.stored || '') === parsed.stored) continue;
      items.push({
        col, student: row.student, value: parsed.stored,
        comment: retakeHistoryComment(cell.stored, parsed.stored, cell.comment || '', { day: today() }),
      });
    }
    const erased = items.filter((it) => !it.value);
    const report = (written) => {
      const typed = written.filter((it) => it.value).length;
      const notes = [];
      if (typed) notes.push(`вставлено: ${typed}`);
      if (written.length > typed) notes.push(`стёрто: ${written.length - typed}`);
      if (written.length < items.length) notes.push(`оставлено на месте пустых ячеек: ${items.length - written.length}`);
      if (skippedOnline) notes.push(`пропущено в онлайн-колонках: ${skippedOnline}`);
      if (plan.clipped) notes.push(`не поместилось в таблицу: ${plan.clipped}`);
      if (errors.length) {
        modal.warning({
          title: `Не подошло к шкале колонки: ${errors.length}`,
          content: (
            <div>
              {notes.length > 0 && <p>{notes.join(' · ')}</p>}
              <ul style={{ paddingLeft: 18, margin: 0 }}>
                {errors.slice(0, 8).map((e) => <li key={e}>{e}</li>)}
              </ul>
              {errors.length > 8 && <p style={{ marginTop: 6 }}>…и ещё {errors.length - 8}</p>}
            </div>
          ),
        });
      } else if (notes.length) {
        message.info(notes.join(' · '));
      }
    };
    const apply = (list) => { writeCells(list); report(list); };
    const proceed = () => {
      if (!erased.length) { apply(items); return; }
      // Пустая ячейка в чужой таблице — чаще «нет отметки», чем «сотри мою».
      const ask = modal.confirm({
        title: `Вставка сотрёт отметки: ${erased.length}`,
        content: (
          <div>
            <p>На их месте в скопированном столбце пустые ячейки:</p>
            <ul style={{ paddingLeft: 18, margin: 0 }}>
              {erased.slice(0, 6).map((it) => <li key={`${it.col.key}|${it.student.id}`}>{it.student.name} · {it.col.title}</li>)}
            </ul>
            {erased.length > 6 && <p style={{ marginTop: 6 }}>…и ещё {erased.length - 6}</p>}
          </div>
        ),
        footer: () => (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'flex-end', marginTop: 16 }}>
            <Button onClick={() => ask.destroy()}>Не вставлять</Button>
            <Button danger onClick={() => { ask.destroy(); apply(items); }}>Вставить и стереть</Button>
            <Button type="primary" onClick={() => { ask.destroy(); apply(items.filter((it) => it.value)); }}>Оставить эти отметки</Button>
          </div>
        ),
      });
    };
    // Чужой столбец почти всегда по алфавиту, а строки сейчас стоят иначе:
    // отметки молча достались бы другим ученикам.
    if (sort.by === 'name' || block.length < 2 || !items.length) { proceed(); return; }
    const check = modal.confirm({
      title: `Строки журнала стоят ${sort.by === 'avg' ? 'по среднему' : 'по долгам'}, а не по алфавиту`,
      content: 'Если в скопированной таблице ученики идут в другом порядке, отметки достанутся не тем.',
      footer: () => (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'flex-end', marginTop: 16 }}>
          <Button onClick={() => { check.destroy(); proceed(); }}>Вставить в этом порядке</Button>
          <Button type="primary" onClick={() => { check.destroy(); setSort({ by: 'name', dir: 'asc' }); }}>Не вставлять, вернуть алфавит</Button>
        </div>
      ),
    });
  }, [canEdit, grid, columns, writeCells, modal, message, sort.by]);

  // ── Колонки ───────────────────────────────────────────────────────────────
  const canManage = useCallback(
    (col) => isSuperAdmin || col.virtual || col.owner === teacher?.id || group?.owner === teacher?.id,
    [isSuperAdmin, teacher?.id, group?.owner],
  );

  const replaceColumn = (gid, rec) => patchData(gid, (d) => ({
    ...d, columns: d.columns.map((c) => (c.id === rec.id ? rec : c)),
  }));

  // Новая колонка подхватывает настройки прошлой ручной колонки класса и
  // следующий номер: «Устный счёт 3» → «Устный счёт 4».
  const newDefaults = useMemo(() => {
    // «За день», зачёт и итог интенсива — не образец для обычной колонки.
    const last = [...(data?.columns || [])]
      .filter((c) => (c.source || 'manual') === 'manual' && (!c.role || c.role === 'work') && !c.period)
      .sort((a, b) => String(b.created || '').localeCompare(String(a.created || '')))[0];
    if (!last) return { scale: 'points', max_score: 10 };
    return {
      title: suggestNextTitle(last.title),
      scale: last.scale || 'points',
      max_score: last.max_score,
      category: last.category,
      thresholds: last.thresholds,
      weight: last.weight,
      no_avg: last.no_avg,
    };
  }, [data?.columns]);

  // Посещаемость урока, к которому только что привязали колонку: при загрузке
  // журнала её читали только для уже привязанных уроков.
  const loadLessonAttendance = useCallback(async (gid, lessonId) => {
    if (!lessonId) return;
    const rows = await api.getJournalAttendance([lessonId]).catch(() => null);
    if (!rows) {
      message.warning('Посещаемость урока не загрузилась — «н» в колонке пока нет, обновите страницу');
      return;
    }
    patchData(gid, (d) => ({
      ...d,
      attendance: [...(d.attendance || []).filter((r) => r.lesson !== lessonId), ...rows],
    }));
  }, [patchData, message]);

  // Работа в интенсив: настройки его последней работы (в интенсиве работы
  // дня повторяются: «У/с», «Д/з»…), название — то же.
  const blockDefaults = useMemo(() => {
    const block = colModal?.presetBlock;
    if (!block) return null;
    // Каникулы: тетрадь, устная защита… Проценты и баллы онлайн-работ уже в блоке.
    if (isVacationBlock(block)) {
      return {
        ...newDefaults, title: colModal.presetTitle || '', category: blockKindLabel(block), role: 'work',
        scale: colModal.presetTitle ? 'pass' : 'grade', weight: 1, no_avg: false,
      };
    }
    // Часть зачёта — новый сюжет: название пустое, письменно, баллы.
    if (isExamBlock(block)) {
      return {
        ...newDefaults, title: '', category: blockKindLabel(block), scale: 'points',
        max_score: 10, role: 'work', format: 'written', weight: 1, no_avg: false,
      };
    }
    const last = [...(data?.columns || [])]
      .filter((c) => c.block === block.id && (!c.role || c.role === 'work'))
      .sort((a, b) => String(b.created || '').localeCompare(String(a.created || '')))[0];
    if (!last) return { ...newDefaults, title: '', category: 'Интенсив' };
    return {
      title: last.title,
      scale: last.scale || 'points',
      max_score: last.max_score,
      category: last.category || 'Интенсив',
      thresholds: last.thresholds,
      weight: last.weight,
      no_avg: last.no_avg,
    };
  }, [colModal?.presetBlock, colModal?.presetTitle, data?.columns, newDefaults]);

  // Колонка по листу генератора: настройки прошлой колонки класса (пороги,
  // вес), поверх — то, что задаёт лист (название, баллы, максимум, категория).
  const presetOf = (cm) => (cm?.presetGeoWork
    ? geometryWorkColumnPreset(cm.presetGeoWork)
    : sheetColumnPreset(cm?.presetSheet));
  const sheetDefaults = useMemo(() => {
    const preset = presetOf(colModal);
    if (!preset) return null;
    const { ref: _ref, ...rest } = preset; // ссылка уходит в запись при сохранении
    return { ...newDefaults, ...rest };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [colModal?.presetSheet, colModal?.presetGeoWork, newDefaults]);

  const saveColumn = async (values) => {
    const col = colModal?.column;
    const gid = data?.groupId;
    if (!gid) return;
    setColSaving(true);
    try {
      const target = values.block && blocksById.get(values.block);
      if (target?.virtual) values = { ...values, block: await ensureBlockId(target, gid) };
      if (!col) {
        const ref = presetOf(colModal)?.ref;
        const rec = await api.createJournalColumn({
          ...values, group: gid, source: 'manual', ...(ref ? { ref } : {}),
        });
        patchData(gid, (d) => ({ ...d, columns: [...d.columns, rec] }));
        if (period !== 'all' && !inPeriod({ day: values.date }, period)) setPeriod('all');
        // Каникулы свёрнуты до итога — новую колонку учитель должен увидеть.
        if (isVacationBlock(target)) setCollapsed((prev) => withCollapsed(prev, [target], false));
        message.success(`Колонка «${rec.title}» добавлена`);
        await loadLessonAttendance(gid, rec.lesson);
        // Колонку завели из карточки урока — учитель пришёл ставить отметки.
        if (colModal?.openEntryAfter) setEntryKey(`m:${rec.id}`);
      } else {
        const id = await ensureColumnId(col);
        const rec = await api.updateJournalColumn(id, values);
        replaceColumn(gid, rec);
        if (values.assigned && (col.workId || col.sessionId)) {
          const dl = await api.getJournalWorkDeadlines(
            col.workId ? [col.workId] : [], col.workId ? [] : [col.sessionId], yearWindow(group?.year),
          ).catch(() => new Map());
          patchData(gid, (d) => ({ ...d, deadlines: new Map([...(d.deadlines || []), ...dl]) }));
        }
        if (rec.lesson && rec.lesson !== col.lessonId) await loadLessonAttendance(gid, rec.lesson);
      }
      setColModal(null);
    } catch (e) {
      console.error('journal column save failed', e);
      message.error(e?.message === NO_VACATION_BLOCK ? e.message : 'Не удалось сохранить колонку');
    } finally {
      setColSaving(false);
    }
  };

  const deleteColumn = async (col) => {
    const gid = data?.groupId;
    try {
      await api.deleteJournalColumn(col.id);
      patchData(gid, (d) => ({
        ...d,
        columns: d.columns.filter((c) => c.id !== col.id),
        marks: d.marks.filter((m) => m.col !== col.id),
      }));
      forgetColumns(new Set([col.id]));
      setColModal(null);
      message.success(col.online ? 'Колонка убрана из журнала' : 'Колонка удалена');
    } catch (e) {
      console.error('journal column delete failed', e);
      message.error('Не удалось удалить колонку');
    }
  };

  // Контрольный домашний тест (этап 5 ЕДТ): закрепить колонку и записать ref.control, пороги, вес.
  const saveDailyControl = async (col, patch) => {
    const gid = data?.groupId;
    try {
      const id = await ensureColumnId(col);
      replaceColumn(gid, await api.updateJournalColumn(id, patch));
      message.success(patch.ref.control ? 'Тест отмечен контрольным' : 'Отметка «контрольный» снята');
    } catch (e) {
      message.error('Не удалось изменить колонку');
      throw e;
    }
  };

  const setHidden = async (col, hidden) => {
    const gid = data?.groupId;
    try {
      const id = await ensureColumnId(col);
      const rec = await api.updateJournalColumn(id, { hidden });
      replaceColumn(gid, rec);
      if (hidden) message.info(`«${col.title}» скрыта — вернуть можно галочкой «Скрытые»`);
    } catch {
      message.error('Не удалось изменить колонку');
    }
  };

  const clearColumn = (col) => {
    const marks = (dataRef.current?.marks || []).filter((m) => m.col === col.id);
    if (!marks.length) {
      message.info('В колонке нет отметок');
      return;
    }
    modal.confirm({
      title: `Очистить «${col.title}»?`,
      content: `Удалятся все отметки колонки (${marks.length}) вместе с комментариями. Сама колонка останется.`,
      okText: 'Очистить',
      okButtonProps: { danger: true },
      cancelText: 'Отмена',
      onOk: () => persist(marks.map((m) => ({ colId: col.id, studentId: m.student, value: '', comment: '' }))),
    });
  };

  const confirmDelete = (col) => {
    modal.confirm({
      title: col.online ? `Убрать «${col.title}» из журнала?` : `Удалить колонку «${col.title}»?`,
      content: col.online
        ? 'Настройки колонки и ручные правки клеток удалятся. Если по работе есть попытки, колонка вернётся с результатами из них.'
        : 'Колонка удалится вместе со всеми отметками в ней. Отменить это нельзя.',
      okText: col.online ? 'Убрать' : 'Удалить',
      okButtonProps: { danger: true },
      cancelText: 'Отмена',
      onOk: () => deleteColumn(col),
    });
  };

  // «Это пересдача колонки…»: отметки — в основную через «/», колонку
  // пересдачи удаляем, только если всё записалось.
  const retakeColumn = allColumns.find((c) => c.key === retakeKey) || null;
  const retakeChoices = useMemo(
    () => (retakeColumn ? retakeTargets(retakeColumn, allColumns) : []),
    [retakeColumn, allColumns],
  );
  const mergeRetake = async (target, retake, plan) => {
    // Без «Отменить»: колонка пересдачи удалится, и вернуть было бы нечего.
    const failed = await persist(plan.writes.map((w) => ({
      colId: target.id, studentId: w.studentId, value: w.value, comment: w.comment,
    })), { undo: false });
    if (failed) {
      message.error(`Колонка «${retake.title}» не удалена: часть отметок не перенеслась`);
      return;
    }
    setRetakeKey(null);
    await deleteColumn(retake);
    message.success(`Пересдача перенесена в «${target.title}»: ${plan.writes.length}`);
  };

  // ── Аттестация за период (v3.9.414) ─────────────────────────────────────
  const attColumns = useMemo(() => allColumns.filter((c) => c.period), [allColumns]);
  const yearStart = dayOf(academicYearStartDate(group?.year || currentYear));
  const suggestAttPeriod = useCallback(
    (title) => suggestAttestationPeriod(attColumns, { yearStart, today: today(), title }),
    [attColumns, yearStart],
  );
  // Средний каждого ученика за период — тем же buildGrid, что и подсказка в
  // клетке аттестации, поэтому окно и журнал не разойдутся.
  const averagesFor = useCallback((period, colId = attModal?.column?.id) => {
    const g = buildGrid(data?.students || [], periodColumns(allColumns, period), marksIndex, online.cells, {
      mode: 'grade', attendance: attendanceIndex, blocks, blockColumns,
    });
    return g.rows.map((r) => {
      const mark = colId ? marksIndex.get(markKey(colId, r.student.id)) : null;
      return {
        student: r.student, avg: r.summary.avg, count: r.summary.count,
        stored: mark?.value || '', text: mark?.value || '', comment: mark?.comment || '',
      };
    });
  }, [data?.students, allColumns, marksIndex, online, attendanceIndex, blocks, blockColumns, attModal?.column?.id]);

  const saveAttestation = async ({ title, period, fill }) => {
    const gid = data?.groupId;
    const col = attModal?.column;
    const range = parsePeriodRange(period);
    if (!gid || !range) return;
    setAttSaving(true);
    try {
      const values = { title, period, date: toStoredDate(range.to) };
      let rec;
      if (col) {
        rec = await api.updateJournalColumn(col.id, values);
        replaceColumn(gid, rec);
      } else {
        rec = await api.createJournalColumn({
          ...values, group: gid, source: 'manual', scale: 'grade', category: ATTESTATION_CATEGORY,
          no_avg: true, weight: 1,
        });
        if (!rec.period) {
          // Сервер без поля period молча завёл бы обычную колонку оценок.
          await api.deleteJournalColumn(rec.id).catch(() => {});
          message.error('На сервере ещё нет аттестации (миграция 1789400000)');
          return;
        }
        patchData(gid, (d) => ({ ...d, columns: [...d.columns, rec] }));
      }
      let written = 0;
      if (fill) {
        const writes = planAttestationFill(averagesFor(period, rec.id), fill);
        const failed = await persist(writes.map((w) => ({
          colId: rec.id, studentId: w.student.id, value: w.value, comment: w.comment,
        })));
        written = writes.length - (failed || 0);
      }
      // Показываем журнал за этот период: видно, из чего сложилась оценка.
      setPeriod(period);
      setAttModal(null);
      message.success(`«${rec.title}» за ${periodLabel(period)}${fill ? ` — выставлено оценок: ${written}` : ''}`);
    } catch (e) {
      console.error('journal attestation save failed', e);
      message.error('Не удалось сохранить аттестацию');
    } finally {
      setAttSaving(false);
    }
  };

  const addWorkColumn = async (work) => {
    const gid = data?.groupId;
    try {
      const existing = dataRef.current?.columns.find((c) => c.work === work.id);
      if (existing) {
        replaceColumn(gid, await api.updateJournalColumn(existing.id, { assigned: true, hidden: false }));
      } else {
        const found = allColumns.find((c) => c.virtual && c.workId === work.id);
        const rec = await api.createJournalColumn({
          group: gid,
          title: work.title,
          date: toStoredDate(found?.day || dayjs().format('YYYY-MM-DD')),
          source: 'work',
          work: work.id,
          assigned: true,
          weight: 1,
        });
        patchData(gid, (d) => ({ ...d, columns: [...d.columns, rec] }));
      }
      const dl = await api.getJournalWorkDeadlines([work.id], [], yearWindow(group?.year)).catch(() => new Map());
      patchData(gid, (d) => ({ ...d, deadlines: new Map([...(d.deadlines || []), ...dl]) }));
      setWorkModal(false);
      setPeriod('all');
      message.success(`«${work.title}» — в журнале`);
    } catch (e) {
      console.error('journal work column failed', e);
      message.error('Не удалось добавить работу');
    }
  };

  // Тест (из генератора или с выбором ответа, v3.9.299): работы у него нет,
  // колонка ведётся по выдаче. Нет выдачи — выдаём (как пикер ДЗ в уроке).
  const addTestColumn = async (test) => {
    const gid = data?.groupId;
    try {
      // Выдач бывает несколько — берём ту, что уже идёт в этом классе. Сбой
      // чтения — ошибка, а не повод завести вторую выдачу.
      const sessions = await api.getSessionsByMCTest(test.id, { strict: true });
      const solving = new Set(allColumns.map((c) => c.sessionId).filter(Boolean));
      const inLessons = new Set(journalLessonSessionIds([], dataRef.current?.lessons || []));
      const session = sessions.find((x) => solving.has(x.id)) || sessions.find((x) => inLessons.has(x.id)) || sessions[0]
        || await api.createMCTestSession(test.id, { student_title: test.title || 'Тест' });
      const existing = dataRef.current?.columns.find((c) => c.session === session.id);
      if (existing) {
        replaceColumn(gid, await api.updateJournalColumn(existing.id, { assigned: true, hidden: false }));
      } else {
        const found = allColumns.find((c) => c.virtual && c.sessionId === session.id);
        const rec = await api.createJournalColumn({
          group: gid,
          title: test.title || 'Тест',
          date: toStoredDate(found?.day || dayjs().format('YYYY-MM-DD')),
          source: 'session',
          session: session.id,
          assigned: true,
          weight: 1,
        });
        patchData(gid, (d) => ({ ...d, columns: [...d.columns, rec] }));
      }
      const dl = await api.getJournalWorkDeadlines([], [session.id]).catch(() => new Map());
      patchData(gid, (d) => ({ ...d, deadlines: new Map([...(d.deadlines || []), ...dl]) }));
      setWorkModal(false);
      setPeriod('all');
      message.success(`«${test.title || 'Тест'}» — в журнале`);
    } catch (e) {
      console.error('journal test column failed', e);
      message.error('Не удалось добавить тест');
    }
  };

  // ── Интенсивы ─────────────────────────────────────────────────────────────
  const toggleCollapsed = (block) => {
    setCollapsed((prev) => {
      const next = withCollapsed(prev, [block], !isCollapsed(block, prev));
      writeLS(LS_COLLAPSED, JSON.stringify([...next]));
      return next;
    });
  };

  const saveBlock = async (values, plan) => {
    const gid = data?.groupId;
    const block = blockModal?.block;
    if (!gid) return;
    setBlockSaving(true);
    try {
      if (block) {
        const rec = await api.updateJournalBlock(block.id, values);
        patchData(gid, (d) => ({ ...d, blocks: d.blocks.map((b) => (b.id === rec.id ? rec : b)) }));
        setBlockModal(null);
        return;
      }
      const rec = await api.createJournalBlock({ ...values, group: gid });
      patchData(gid, (d) => ({ ...d, blocks: [...(d.blocks || []), rec] }));
      // Колонки интенсива: «за день» на каждый день, зачёт, итог. По одной —
      // их немного, а порядок created задаёт порядок в сетке.
      const common = { group: gid, source: 'manual', block: rec.id, category: 'Интенсив', weight: 1 };
      const last = plan.days[plan.days.length - 1]?.day || dayOf(values.date_to);
      const specs = [];
      if (plan.withDay) {
        for (const { day, lesson } of plan.days) {
          specs.push({ ...common, title: 'За день', scale: 'grade', role: 'day', date: toStoredDate(day), ...(lesson ? { lesson: lesson.id } : {}) });
        }
      }
      if (plan.withFinal) {
        specs.push({ ...common, title: 'Зачёт', scale: 'points', max_score: plan.finalMax || 20, role: 'final', date: toStoredDate(last) });
      }
      if (plan.withTotal) {
        specs.push({ ...common, title: 'Итог', scale: 'grade', role: 'total', date: toStoredDate(last) });
      }
      const created = [];
      try {
        for (const spec of specs) created.push(await api.createJournalColumn(spec));
      } finally {
        if (created.length) patchData(gid, (d) => ({ ...d, columns: [...d.columns, ...created] }));
      }
      const lessonIds = [...new Set(created.map((c) => c.lesson).filter(Boolean))];
      if (lessonIds.length) {
        const rows = await api.getJournalAttendance(lessonIds).catch(() => []);
        patchData(gid, (d) => ({
          ...d,
          attendance: [...(d.attendance || []).filter((r) => !lessonIds.includes(r.lesson)), ...rows],
        }));
      }
      setPeriod('all');
      setBlockModal(null);
      message.success(`Интенсив «${rec.title}» заведён — работы дня добавляйте из меню над его колонками`);
    } catch (e) {
      console.error('journal block save failed', e);
      message.error('Не удалось сохранить интенсив');
    } finally {
      setBlockSaving(false);
    }
  };

  // ── Зачёт / экзамен (v3.9.334) ────────────────────────────────────────────
  // Новый: запись блока (kind credit|exam) + колонка на каждую часть и «Итог».
  // Правка: поля блока; сменилась дата — переносим и колонки (мероприятие
  // одного дня), сменился вид — категория колонок «Зачёт» ⇄ «Экзамен».
  // Рейтинг на несколько классов (v3.9.618): части и границы у связанных
  // экзаменов общие; выключенный или удалённый экзамен выходит из списка.
  const syncLinkedRatings = async (before, after) => {
    const linked = ratings.get(before.id)?.linked || [];
    if (!linked.length) return;
    const next = ratingOf(after);
    const own = (dataRef.current?.columns || []).filter((c) => c.block === before.id);
    const failed = [];
    for (const exam of linked) {
      const theirs = exam.block.rating;
      const rating = next
        ? { ...theirs, cuts: next.cuts, skip: mapSkip(next.skip, own, exam.columns) }
        : { ...theirs, classes: (theirs.classes || []).filter((c) => c.group !== before.group) };
      try {
        await api.updateJournalBlock(exam.block.id, { rating });
      } catch (e) {
        console.error('linked exam update failed', e);
        failed.push(exam.group.name);
      }
    }
    if (failed.length) message.warning(`Не обновился связанный экзамен: ${failed.join(', ')}. Его настраивает ведущий класса`);
    reloadRatings();
  };

  const saveExam = async (values, plan) => {
    const gid = data?.groupId;
    const block = examModal?.block;
    if (!gid) return;
    setBlockSaving(true);
    try {
      if (block) {
        const rec = await api.updateJournalBlock(block.id, values);
        if (values.rating?.on && !rec.rating?.on) message.error(NO_RATING_FIELD);
        const newDay = dayOf(rec.date_from);
        const oldLabel = blockKindLabel(block);
        const newLabel = blockKindLabel(rec);
        const own = (dataRef.current?.columns || []).filter((c) => c.block === block.id);
        const updated = [];
        for (const col of own) {
          const patch = {};
          if (newDay && dayOf(col.date) !== newDay) patch.date = toStoredDate(newDay);
          if (oldLabel !== newLabel && col.category === oldLabel) patch.category = newLabel;
          if (Object.keys(patch).length) updated.push(await api.updateJournalColumn(col.id, patch));
        }
        const byId = new Map(updated.map((c) => [c.id, c]));
        patchData(gid, (d) => ({
          ...d,
          blocks: d.blocks.map((b) => (b.id === rec.id ? rec : b)),
          columns: byId.size ? d.columns.map((c) => byId.get(c.id) || c) : d.columns,
        }));
        if (values.rating) await syncLinkedRatings(block, rec);
        setExamModal(null);
        return;
      }
      let rec;
      try {
        rec = await api.createJournalBlock({ ...values, group: gid });
      } catch (e) {
        if (e?.status === 400 && e?.response?.data?.kind) {
          message.error('На сервере ещё нет зачётов и экзаменов (миграция 1788600000)');
          return;
        }
        throw e;
      }
      patchData(gid, (d) => ({ ...d, blocks: [...(d.blocks || []), rec] }));
      const label = blockKindLabel(rec);
      const common = {
        group: gid, source: 'manual', block: rec.id, category: label,
        date: rec.date_from, ...(plan.lessonId ? { lesson: plan.lessonId } : {}),
      };
      const specs = plan.parts.map((part) => ({
        ...common,
        title: part.title,
        role: 'work',
        format: part.format,
        scale: part.scale,
        ...(part.scale === 'points' ? { max_score: part.max_score } : {}),
        weight: part.weight || 1,
        ...(part.note ? { note: part.note } : {}),
      }));
      specs.push({ ...common, title: 'Итог', role: 'total', scale: plan.total.scale, weight: plan.total.weight || 1 });
      const created = [];
      try {
        for (const spec of specs) created.push(await api.createJournalColumn(spec));
      } finally {
        if (created.length) patchData(gid, (d) => ({ ...d, columns: [...d.columns, ...created] }));
      }
      if (plan.lessonId) loadLessonAttendance(gid, plan.lessonId);
      if (plan.rating) {
        // Исключённые части известны по id только теперь.
        const withRating = await api.updateJournalBlock(rec.id, {
          rating: { on: true, key: '', classes: [], cuts: plan.rating.cuts, skip: plan.rating.skipParts.map((i) => created[i].id) },
        });
        if (!withRating.rating?.on) message.error(NO_RATING_FIELD);
        patchData(gid, (d) => ({ ...d, blocks: d.blocks.map((b) => (b.id === rec.id ? withRating : b)) }));
      }
      setPeriod('all');
      setExamModal(null);
      message.success(`${label} «${rec.title}» заведён — частей: ${plan.parts.length}`);
    } catch (e) {
      console.error('journal exam save failed', e);
      message.error('Не удалось сохранить');
    } finally {
      setBlockSaving(false);
    }
  };

  // ── Каникулы (v3.9.663) ───────────────────────────────────────────────────
  // У только что записанного блока id уже другой — ищем и по заданию.
  const vacationBlock = vacationModal && (blocksById.get(vacationModal.id)
    || blocks.find((b) => b.campaignId && b.campaignId === vacationModal.campaignId)) || null;
  const vacationTotal = vacationBlock && allColumns.find((c) => c.blockId === vacationBlock.id && c.role === 'total');
  const saveVacation = async ({ scale, weight, no_avg, thresholds }) => {
    const gid = data?.groupId;
    const block = vacationBlock;
    if (!gid || !block) return;
    setBlockSaving(true);
    try {
      const id = await ensureBlockId(block, gid);
      const rec = await api.updateJournalBlock(id, { settings: { ...block.settings, thresholds } });
      patchData(gid, (d) => ({ ...d, blocks: d.blocks.map((b) => (b.id === id ? rec : b)) }));
      if (vacationTotal) {
        replaceColumn(gid, await api.updateJournalColumn(await ensureColumnId(vacationTotal, gid), { scale, weight, no_avg }));
      }
      setVacationModal(null);
    } catch (e) {
      console.error('journal vacation save failed', e);
      message.error(e?.message === NO_VACATION_BLOCK ? e.message : 'Не удалось сохранить');
    } finally {
      setBlockSaving(false);
    }
  };
  const hideVacation = async (block, hidden) => {
    const gid = data?.groupId;
    try {
      const id = await ensureBlockId(block, gid);
      const rec = await api.updateJournalBlock(id, { settings: { ...block.settings, hidden } });
      patchData(gid, (d) => ({ ...d, blocks: d.blocks.map((b) => (b.id === id ? rec : b)) }));
      if (hidden) message.info(`«${block.title}» скрыто и в средний не входит — вернуть можно галочкой «Скрытые»`);
    } catch (e) {
      message.error(e?.message === NO_VACATION_BLOCK ? e.message : 'Не удалось изменить блок');
    }
  };
  // «+ Колонка → Каникулы»: блок появляется сам, пункт меню к нему приводит.
  const showVacation = () => {
    const block = blocks.filter((b) => b.campaignId).sort((a, b) => String(b.date_from).localeCompare(String(a.date_from)))[0];
    if (!block) {
      modal.confirm({
        title: 'Каникулярного задания у класса пока нет',
        content: 'Соберите и выдайте его в разделе «Каникулярные задания» — блок с работами и итогом появится в журнале сам.',
        okText: 'Открыть раздел',
        cancelText: 'Закрыть',
        onOk: () => navigate('/app/summer'),
      });
      return;
    }
    const total = allColumns.find((c) => c.blockId === block.id && c.role === 'total');
    setPeriod('all');
    if (block.settings?.hidden) setShowHidden(true);
    setCollapsed((prev) => withCollapsed(prev, [block], false));
    if (total && grid.rows[0]) setFocusCell({ key: total.key, studentId: grid.rows[0].student.id });
  };

  const deleteBlock = async (block, withColumns) => {
    const gid = data?.groupId;
    try {
      const own = (dataRef.current?.columns || []).filter((c) => c.block === block.id);
      if (withColumns) {
        for (const col of own) await api.deleteJournalColumn(col.id);
      }
      await api.deleteJournalBlock(block.id);
      if (ratingOf(block)) await syncLinkedRatings(block, null);
      const ownIds = new Set(own.map((c) => c.id));
      patchData(gid, (d) => ({
        ...d,
        blocks: d.blocks.filter((b) => b.id !== block.id),
        columns: withColumns
          ? d.columns.filter((c) => !ownIds.has(c.id))
          // Ссылку на интенсив PocketBase очистил сам — повторяем это локально.
          : d.columns.map((c) => (ownIds.has(c.id) ? { ...c, block: '', role: '' } : c)),
        marks: withColumns ? d.marks.filter((m) => !ownIds.has(m.col)) : d.marks,
      }));
      if (withColumns) forgetColumns(ownIds);
      setBlockModal(null);
      setExamModal(null);
      setVacationModal(null);
      const label = blockKindLabel(block);
      message.success(withColumns ? `${label} удалён вместе с колонками` : `${label} удалён, колонки остались в журнале`);
    } catch (e) {
      console.error('journal block delete failed', e);
      message.error('Удалилось не всё — журнал перечитан с сервера');
      load(gid); // часть колонок уже могла удалиться
    }
  };

  const canManageBlock = useCallback(
    (block) => isSuperAdmin || block?.virtual || block?.owner === teacher?.id || group?.owner === teacher?.id,
    [isSuperAdmin, teacher?.id, group?.owner],
  );

  const topic = topicModal?.topicId ? blocksById.get(topicModal.topicId) : null;
  const topicCandidates = useMemo(
    () => allColumns.filter((column) => !column.blockId && !column.period && !column.readOnly && (
      column.topicId ? column.topicId === topic?.id : canManage(column)
    )),
    [allColumns, canManage, topic?.id],
  );

  const toggleTopic = (id) => {
    setExpandedTopics((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      writeLS(LS_EXPANDED_TOPICS, JSON.stringify([...next]));
      return next;
    });
  };

  const persistTopic = async (save) => {
    const gid = data?.groupId;
    if (!gid || topicSaving) return;
    setTopicSaving(true);
    try {
      const { topic: saved, columns: updated } = await save(gid);
      patchData(gid, (d) => {
        const byId = new Map(d.columns.map((column) => [column.id, column]));
        for (const column of updated) byId.set(column.id, column);
        const remaining = d.blocks.filter((block) => block.id !== topic?.id);
        return { ...d, columns: [...byId.values()], blocks: saved ? [...remaining, saved] : remaining };
      });
      if (!saved && expandedTopics.has(topic.id)) toggleTopic(topic.id);
      setTopicModal(null);
      message.success(saved ? 'Тема сохранена' : 'Колонки возвращены в журнал');
    } catch (error) {
      const explanation = error?.response?.message;
      message.error(explanation || 'Не удалось сохранить изменения темы');
      if (error?.status === 409) {
        setTopicModal(null);
        const fresh = await Promise.all([api.getJournalColumns(gid), api.getJournalBlocks(gid)]).catch(() => null);
        if (fresh) patchData(gid, (d) => ({ ...d, columns: fresh[0], blocks: fresh[1] }));
      }
    } finally {
      setTopicSaving(false);
    }
  };

  const saveTopic = async (title, selected) => {
    const members = await Promise.all(selected.map(async (column) => column.id ? { id: column.id } : column.dailyTestId ? { id: await ensureColumnId(column) } : {
      session: online.columns.get(column.key)?.sessions.keys().next().value,
      title: column.title,
      date: toStoredDate(column.day),
    }));
    return persistTopic(async (gid) => {
      const result = await api.saveJournalTopic(gid, topic, { title, members });
      if (dataRef.current?.groupId === gid && !selected.some((column) => inPeriod(column, period))) setPeriod('all');
      return result;
    });
  };

  const dissolveTopic = () => {
    modal.confirm({
      title: `Расформировать тему «${topic.title}»?`,
      content: 'Работы вернутся в журнал отдельными колонками со всеми результатами.',
      okText: 'Расформировать',
      cancelText: 'Отмена',
      onOk: () => persistTopic((gid) => api.dissolveJournalTopic(gid, topic)),
    });
  };

  const blockMenuFor = useCallback((block) => {
    if (!block) return [];
    if (isTopicBlock(block)) {
      return [
        ...(canManageTopics && !data?.missing && canManageBlock(block)
          ? [{ key: 'topic-edit', icon: <SettingOutlined />, label: 'Состав темы…' }] : []),
        { key: 'block-excel', icon: <DownloadOutlined />, label: 'Скачать тему в Excel' },
      ];
    }
    const exam = isExamBlock(block);
    const vacation = isVacationBlock(block);
    const folded = isCollapsed(block, collapsed);
    const items = [];
    if (vacation) {
      const edit = canEdit && !data?.missing;
      const manage = edit && canManageBlock(block);
      const notebook = allColumns.some((c) => c.blockId === block.id && /^тетрад/i.test(c.title.trim()));
      return [
        folded ? { key: 'block-expand', icon: <ArrowsAltOutlined />, label: 'Показать работы' }
          : { key: 'block-collapse', icon: <ShrinkOutlined />, label: 'Свернуть до итога' },
        ...(block.campaignId ? [{ key: 'block-campaign', icon: <ExportOutlined />, label: 'Открыть задание' }] : []),
        { key: 'block-excel', icon: <DownloadOutlined />, label: 'Скачать Excel (.xlsx)' },
        ...(edit ? [
          { type: 'divider' },
          { key: 'block-add', icon: <PlusOutlined />, label: 'Добавить свою колонку' },
          ...(notebook ? [] : [{ key: 'block-notebook', icon: <BookOutlined />, label: 'Добавить «Тетрадь»: зачёт за решения' }]),
        ] : []),
        ...(manage ? [
          { key: 'block-edit', icon: <SettingOutlined />, label: 'Итог, вес и пороги' },
          ...(block.campaignId ? [block.settings?.hidden
            ? { key: 'block-show', icon: <EyeOutlined />, label: 'Вернуть в журнал' }
            : { key: 'block-hide', icon: <EyeInvisibleOutlined />, label: 'Скрыть из журнала' }] : []),
        ] : []),
      ];
    }
    items.push({ key: 'block-excel', icon: <DownloadOutlined />, label: 'Скачать Excel (.xlsx)' });
    if (canEdit && !data?.missing) {
      items.push({ key: 'block-add', icon: <PlusOutlined />, label: exam ? 'Добавить часть' : 'Добавить работу дня' });
    }
    if (exam) {
      if (ratings.has(block.id)) items.push({ key: 'block-rating', icon: <TrophyOutlined />, label: 'Рейтинг: сумма и места' });
      else if (canEdit && !data?.missing && canManageBlock(block)) {
        items.push({ key: 'block-rating-on', icon: <TrophyOutlined />, label: 'Включить рейтинг…' });
      }
      items.push(folded
        ? { key: 'block-expand', icon: <ArrowsAltOutlined />, label: 'Показать части' }
        : { key: 'block-collapse', icon: <ShrinkOutlined />, label: 'Свернуть до итога' });
    } else {
      items.push(folded
        ? { key: 'block-expand', icon: <ArrowsAltOutlined />, label: 'Показать работы дней' }
        : { key: 'block-collapse', icon: <ShrinkOutlined />, label: 'Свернуть до итогов (за день, зачёт, итог)' });
    }
    if (canEdit && !data?.missing) {
      items.push({ key: 'block-feedback', icon: <RobotOutlined />, label: 'Обратная связь ученикам (черновики ИИ)' });
    }
    if (canEdit && !data?.missing && canManageBlock(block)) {
      items.push({
        key: 'block-edit',
        icon: <SettingOutlined />,
        label: exam ? `Настроить ${block.kind === 'exam' ? 'экзамен' : 'зачёт'}` : 'Настроить интенсив',
      });
    }
    return items;
  }, [canEdit, canManageTopics, data?.missing, collapsed, canManageBlock, ratings, allColumns]);

  const onBlockMenu = (key, block) => {
    if (key === 'block-excel') exportExcel(block);
    else if (key === 'topic-edit') setTopicModal({ topicId: block.id });
    else if (key === 'block-rating') setRatingId(block.id);
    else if (key === 'block-rating-on') setExamModal({ block, ratingOn: true });
    else if (key === 'block-add') setColModal({ column: null, presetBlock: block });
    else if (key === 'block-collapse' || key === 'block-expand') toggleCollapsed(block);
    else if (key === 'block-notebook') setColModal({ column: null, presetBlock: block, presetTitle: 'Тетрадь' });
    else if (key === 'block-campaign') navigate(`/app/summer/campaign/${block.campaignId}`);
    else if (key === 'block-hide' || key === 'block-show') hideVacation(block, key === 'block-hide');
    else if (key === 'block-edit') {
      if (isVacationBlock(block)) setVacationModal(block);
      else if (isExamBlock(block)) setExamModal({ block });
      else setBlockModal({ block });
    }
    else if (key === 'block-feedback') setFeedbackBlockId(block.id);
  };

  // Отзыв — комментарий к клетке «Итог»; сама оценка не трогается.
  const saveFeedbackComment = async (student, text) => {
    if (!feedback || feedback.totalIndex < 0) throw new Error('нет колонки итога');
    const col = feedback.cols[feedback.totalIndex];
    const row = feedback.rows.find((r) => r.student.id === student.id);
    const cell = row?.cells[feedback.totalIndex];
    await writeCells([{ col, student, value: cell?.stored || '', comment: text }]);
  };

  const saveStudentAddress = async (student, shortName) => {
    try {
      await api.updateStudentProfile(student.id, { short_name: shortName });
      const gid = dataRef.current?.groupId;
      patchData(gid, (d) => ({
        ...d,
        students: d.students.map((s) => (s.id === student.id ? { ...s, short_name: shortName } : s)),
      }));
    } catch {
      message.warning(`Обращение «${shortName}» не сохранилось в карточке ученика`);
    }
  };

  // Ссылка из карточки урока исполняется, когда журнал нужного класса готов.
  useEffect(() => {
    const p = pendingParams.current;
    if (!p || !data || data.groupId !== groupId) return;
    if (!p.group && !p.lesson && !p.entry && !p.gaps && !p.sheet && !p.gwork) return;
    if (p.group && data.groupId !== p.group) return;
    pendingParams.current = {};
    setSearchParams({}, { replace: true });
    if (p.gaps) {
      const ids = new Set(p.gaps.split(','));
      const cols = allColumns.filter((c) => ids.has(c.id));
      // Свёрнутое и отфильтрованное открываем: иначе подсвечивать нечего.
      // Сохранённый выбор свёрток не меняем — раскрыто только на этот раз.
      setCollapsed((prev) => withCollapsed(prev, cols.map((c) => blocksById.get(c.blockId)), false));
      setExpandedTopics((prev) => new Set([...prev, ...cols.map((c) => c.topicId).filter(Boolean)]));
      if (cols.some((c) => !dailyFilter.keep(c))) dailyFilter.setMode('all');
      setPeriod('all');
      if (cols.length) setGapIds(ids);
      else if (!p.entry) message.warning('Колонки журнала не найдены — возможно, их удалили');
    }
    if (p.entry) {
      const col = allColumns.find((c) => c.id === p.entry);
      if (!col) {
        message.warning('Колонка журнала не найдена — возможно, её удалили');
        return;
      }
      setPeriod('all');
      if (col.hidden) setShowHidden(true);
      setEntryKey(col.key);
      return;
    }
    if (p.sheet && !data.missing && canEdit) {
      // Лист уже заведён в журнале класса — второй колонки не делаем,
      // открываем ввод отметок в той.
      const existing = findSheetColumn(allColumns, p.sheet);
      if (existing) {
        setPeriod('all');
        if (existing.hidden) setShowHidden(true);
        setEntryKey(existing.key);
        message.info(`Лист уже в журнале — колонка «${existing.title}»`);
        return;
      }
      api.getJournalSheet(p.sheet)
        .then((sheet) => setColModal({ column: null, presetSheet: sheet, openEntryAfter: true }))
        .catch(() => message.warning('Лист генератора не найден'));
      return;
    }
    if (p.gwork && !data.missing && canEdit) {
      const existing = findRefColumn(allColumns, 'geometry_work', p.gwork);
      if (existing) {
        setPeriod('all');
        if (existing.hidden) setShowHidden(true);
        setEntryKey(existing.key);
        message.info(`Работа уже в журнале — колонка «${existing.title}»`);
        return;
      }
      api.getGeometryWork(p.gwork)
        .then((w) => setColModal({
          column: null,
          presetGeoWork: { id: w.id, title: w.title, positions: rowCount(normalizeStructure(w.structure)) },
          openEntryAfter: true,
        }))
        .catch(() => message.warning('Работа по геометрии не найдена'));
      return;
    }
    if (p.lesson && !data.missing && canEdit) {
      const found = (data.lessons || []).find((l) => l.id === p.lesson);
      const open = (lesson) => setColModal({ column: null, presetLesson: lesson, openEntryAfter: true });
      if (found) open(found);
      else {
        api.getLesson(p.lesson).then(open).catch(() => message.warning('Урок не найден'));
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, groupId, allColumns]);

  // Маршрут генератора берём из реестра листов лениво: реестр тянет код всех
  // генераторов, и в чанк журнала ему незачем.
  const openSheet = async (ref) => {
    try {
      const { sheetGeneratorRoute } = await import('../../../utils/sheetRegistry');
      const route = sheetGeneratorRoute(ref?.generator);
      if (!route) {
        message.warning('Генератора этого листа больше нет');
        return;
      }
      navigate(`${route}?sheet=${ref.id}`);
    } catch {
      message.error('Не удалось открыть лист');
    }
  };

  // Тест без работы (из генератора или A/B/C/D) открывается по выдаче. У
  // колонки, по которой ещё нет попыток, теста в клетках нет — спрашиваем выдачу.
  const openTest = async (col) => {
    try {
      const testId = col.mcTestId || (await api.getSession(col.sessionId))?.mc_test;
      if (!testId) {
        message.warning('У этой выдачи нет теста, который можно открыть');
        return;
      }
      navigate(`/app/worksheets/mc-test/${testId}`);
    } catch {
      message.error('Не удалось открыть тест');
    }
  };

  const onMenu = (key, col) => {
    switch (key) {
      case 'entry': setEntryKey(col.key); break;
      case 'edit':
        if (col.period) setAttModal({ column: col, fill: 'none' });
        else setColModal({ column: col });
        break;
      case 'attest-fill': setAttModal({ column: col, fill: 'empty' }); break;
      case 'fill': setFill({ column: col, text: '', error: '' }); break;
      case 'open-work': navigate(`/app/works/${col.workId}/edit`); break;
      case 'open-test': openTest(col); break;
      case 'open-daily-test': navigate(`/app/daily-tests${col.dailySeriesId ? `?series=${encodeURIComponent(col.dailySeriesId)}` : ''}`); break;
      case 'open-sheet': openSheet(col.ref); break;
      case 'open-rating': setRatingId(col.blockId); break;
      case 'open-campaign': navigate(`/app/summer/campaign/${col.vacationId}`); break;
      case 'open-results': navigate(`/app/works/${col.resultsWorkId}/results`); break;
      case 'edit-vacation': setVacationModal(blocksById.get(col.blockId)); break;
      case 'open-geometry-work': navigate(`/app/geometry/works/${col.ref.id}`); break;
      case 'hide': setHidden(col, true); break;
      case 'show': setHidden(col, false); break;
      case 'clear': clearColumn(col); break;
      case 'delete': confirmDelete(col); break;
      case 'retake-of': setRetakeKey(col.key); break;
      case 'daily-control': case 'daily-credit': setDailyAction({ key, col }); break;
      default:
    }
  };

  // Без миграции на сервере журнал только для чтения: писать некуда.
  const writable = canEdit && !data?.missing;

  const menuFor = useCallback((col) => {
    if (col.computed) return []; // клик по «Сумме» и «Месту» открывает рейтинг
    // Части каникул считаются сами: ни ввода, ни настроек — только переходы.
    if (col.vacationId) {
      return [
        { key: 'open-campaign', icon: <ExportOutlined />, label: 'Открыть задание' },
        ...(col.resultsWorkId ? [{ key: 'open-results', icon: <UnorderedListOutlined />, label: 'Ответы по заданиям' }] : []),
      ];
    }
    const items = [];
    const manage = writable && canManage(col);
    // «Итог» каникул — часть блока: его настройка общая с блоком, а удалённый
    // он тут же вернулся бы пустым.
    if (col.role === 'total' && blocksById.get(col.blockId)?.campaignId) {
      return [
        ...(writable ? [
          { key: 'entry', icon: <UnorderedListOutlined />, label: 'Ввод списком' },
          { key: 'fill', icon: <FormatPainterOutlined />, label: 'Заполнить пустые…' },
        ] : []),
        ...(manage ? [{ key: 'edit-vacation', icon: <SettingOutlined />, label: 'Итог, вес и пороги' }] : []),
        ...(manage && canDelete && col.id ? [{ type: 'divider' }, { key: 'clear', icon: <ClearOutlined />, danger: true, label: 'Очистить итоги' }] : []),
      ];
    }
    if (writable) items.push({ key: 'entry', icon: <UnorderedListOutlined />, label: 'Ввод списком' });
    if (manage && col.period) items.push({ key: 'attest-fill', icon: <CalculatorOutlined />, label: 'Выставить по среднему…' });
    if (manage) items.push({ key: 'edit', icon: <SettingOutlined />, label: col.period ? 'Период и название' : 'Настроить колонку' });
    if (writable && !col.online) items.push({ key: 'fill', icon: <FormatPainterOutlined />, label: 'Заполнить пустые…' });
    if (col.workId) items.push({ key: 'open-work', icon: <ExportOutlined />, label: 'Открыть работу' });
    else if (col.dailyTestId) items.push({ key: 'open-daily-test', icon: <ExportOutlined />, label: 'Открыть ЕДТ' });
    else if (col.sessionId) items.push({ key: 'open-test', icon: <ExportOutlined />, label: 'Открыть работу' });
    items.push(...dailyMenuItems(col, { manage, writable }));
    if (col.ref?.type === 'sheet') items.push({ key: 'open-sheet', icon: <ExportOutlined />, label: 'Открыть лист' });
    if (col.ref?.type === 'geometry_work') items.push({ key: 'open-geometry-work', icon: <ExportOutlined />, label: 'Открыть работу' });
    if (manage) {
      items.push(col.hidden
        ? { key: 'show', icon: <EyeOutlined />, label: 'Показать колонку' }
        : { key: 'hide', icon: <EyeInvisibleOutlined />, label: 'Скрыть колонку' });
    }
    // Колонку пересдачи — в основную через «/» (v3.9.391).
    if (manage && canDelete && retakeTargets(col, allColumns).length) {
      items.push({ key: 'retake-of', icon: <MergeCellsOutlined />, label: 'Это пересдача колонки…' });
    }
    if (manage && canDelete && !col.virtual) {
      items.push({ type: 'divider' });
      if (!col.online) items.push({ key: 'clear', icon: <ClearOutlined />, danger: true, label: 'Очистить отметки' });
      items.push({ key: 'delete', icon: <DeleteOutlined />, danger: true, label: col.online ? 'Убрать из журнала' : 'Удалить колонку' });
    }
    return items;
  }, [writable, canDelete, canManage, allColumns, blocksById]);

  // ── Ввод списком и «Заполнить пустые» ─────────────────────────────────────
  const entryIndex = columns.findIndex((c) => c.key === entryKey);
  const entryColumn = entryIndex >= 0 ? columns[entryIndex] : null;

  const saveFromEntry = useCallback((student, raw, comment) => {
    if (!entryColumn) return null;
    const row = grid.rows.find((x) => x.student.id === student.id);
    const cell = row?.cells[entryIndex];
    const parsed = parseCellInput(raw, entryColumn, { prev: cell?.stored, cell });
    if (!parsed.ok) return parsed.error;
    const note = String(comment || '').trim();
    if ((cell?.stored || '') === parsed.stored && (cell?.comment || '') === note) return null;
    writeCells([{
      col: entryColumn, student, value: parsed.stored,
      comment: retakeHistoryComment(cell?.stored || '', parsed.stored, note, { day: today() }),
    }]);
    return null;
  }, [entryColumn, entryIndex, grid, writeCells]);

  const submitFill = () => {
    const col = fill?.column;
    if (!col) return;
    const parsed = parseCellInput(fill.text, col);
    if (!parsed.ok || !parsed.stored) {
      setFill((f) => ({ ...f, error: parsed.ok ? 'Введите значение' : parsed.error }));
      return;
    }
    const c = columns.findIndex((x) => x.key === col.key);
    const { rows, absent } = c < 0 ? { rows: [], absent: 0 } : planFill(grid.rows, c);
    const items = rows
      .map((row) => ({ col, student: row.student, value: parsed.stored, comment: row.cells[c]?.comment || '' }));
    writeCells(items);
    setFill(null);
    message.success([
      items.length ? `Заполнено клеток: ${items.length}` : 'Пустых клеток нет',
      absent ? `не были на уроке, оставлена «н»: ${absent}` : null,
    ].filter(Boolean).join(' · '));
  };

  // ── Выгрузка ──────────────────────────────────────────────────────────────
  const exportName = () => `Журнал ${group?.name || ''} ${dayjs().format('YYYY-MM-DD')}`
    .replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim();

  const exportExcel = async (block = null) => {
    try {
      // Свёрнутый блок выгружается со всеми частями. Фильтр скрытых колонок
      // тот же, что на экране; выбранный период не обрезает отдельную работу.
      const blockCols = block
        ? allColumns.filter((c) => journalColumnGroup(c) === block.id && (showHidden || !c.hidden))
        : columns;
      const { columns: cols, grid: exportGrid } = block ? projectExamRatings(
        blockCols,
        buildGrid(data?.students || [], blockCols, marksIndex, online.cells, {
          mode, attendance: attendanceIndex, blocks, blockColumns, allColumns,
        }),
        ratings,
      ) : { columns: blockCols, grid };
      const [{ journalSheets, vacationSheets }, { downloadXlsx }] = await Promise.all([
        import('../../../utils/journalExport'), import('../../../utils/xlsxWriter'),
      ]);
      const name = block
        ? [blockKindLabel(block), block.title, group?.name, dayOf(block.date_from)].filter(Boolean).join(' ')
        : exportName();
      downloadXlsx((isVacationBlock(block) ? vacationSheets : journalSheets)(exportGrid, cols, { groupName: group?.name, block, blocks, mode }), name);
    } catch (e) {
      console.error('journal Excel export failed', e);
      message.error('Не удалось выгрузить Excel');
    }
  };

  const onExport = async ({ key }) => {
    if (key === 'xlsx') { await exportExcel(); return; }
    const table = journalTable(grid, columns);
    if (key === 'copy') {
      try {
        await navigator.clipboard.writeText(toTsv(table));
        message.success('Таблица скопирована — вставьте её в Google Таблицы или Excel');
      } catch {
        message.error('Браузер не дал доступ к буферу обмена');
      }
      return;
    }
    const blob = new Blob([`﻿${toCsv(table)}`], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${exportName()}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  // ── Разметка ──────────────────────────────────────────────────────────────
  const yearGroups = groupsOfYear(groups, year, currentYear);
  const groupOptions = yearGroups.map((g) => ({
    value: g.id,
    label: year === ALL_YEARS && g.year && g.year !== currentYear ? `${g.name} · ${g.year}` : g.name,
  }));
  const yearOptions = [
    ...journalYears(groups, currentYear).map((y) => ({
      value: y, label: y === currentYear ? `${y} (текущий)` : y,
    })),
    { value: ALL_YEARS, label: 'Все годы' },
  ];
  const selectGroup = (id) => {
    setGroupId(id);
    if (id) writeLS(LS_GROUP, id);
    setPeriod('all');
    setEntryKey(null);
    setGapIds(null);
    setTopicModal(null);
    setTopicStudent(null);
    setPanel(null);
  };
  // Экзамен другого класса связан — свой блок обновляем, второй класс дочитает хук.
  const onExamLinked = ({ block, target, created, students, skipped }) => {
    patchData(data?.groupId, (d) => ({ ...d, blocks: d.blocks.map((b) => (b.id === block.id ? block : b)) }));
    setRatingLink(false);
    reloadRatings();
    if (skipped.length) message.warning(`Онлайн-работы не скопированы: ${skipped.join(', ')}`);
    if (!created) { message.success(`Экзамен класса «${target.name}» — в общем рейтинге`); return; }
    modal.confirm({
      title: `Экзамен заведён в «${target.name}»`,
      content: students ? 'Отметки ставятся в журнале этого класса.' : 'В классе пока нет учеников — впишите их, и можно ставить отметки.',
      okText: students ? 'Открыть его журнал' : 'Открыть класс',
      cancelText: 'Остаться здесь',
      onOk: () => {
        setRatingId(null);
        if (students) selectGroup(target.id);
        else navigate(`/app/groups/${target.id}?tab=students`);
      },
    });
  };
  const openPanel = useCallback((student) => setPanel({ studentId: student.id, open: true }), []);
  const refresh = () => { load(groupId); reloadRatings(); };
  const changeYear = (y) => {
    setYear(y);
    const next = pickGroupForYear(groups, y, currentYear, groupId);
    if ((next?.id || null) !== groupId) selectGroup(next?.id || null);
  };
  const categories = useMemo(
    () => [...new Set((data?.columns || []).map((c) => c.category).filter(Boolean))],
    [data?.columns],
  );
  const hasMarksInModalColumn = !!colModal?.column?.id
    && (data?.marks || []).some((m) => m.col === colModal.column.id);
  const presentWorkIds = allColumns.filter((c) => c.workId && !c.virtual).map((c) => c.workId);
  const journalReady = !!data && data.groupId === groupId;
  const fillScaleHint = fill?.column ? (() => {
    const scale = columnScale(fill.column);
    if (scale === 'pass') return '«+» — зачёт, «−» — незачёт';
    if (scale === 'grade') return 'Оценка 1–5, можно «4+», «4−»';
    if (scale === 'points') return `Баллы от 0 до ${formatNumber(fill.column.max_score) || '…'}`;
    if (inputTotal(fill.column)) return `Баллы от 0 до ${formatNumber(inputTotal(fill.column))} или процент: «90%»`;
    return 'Проценты 0–100';
  })() : '';

  // Периоды аттестаций — в выборе периода: журнал «за I четверть» одним кликом.
  const attPeriods = [...new Map(attColumns.map((c) => [c.period, c])).values()]
    .map((c) => ({ value: c.period, label: `${c.title} · ${periodLabel(c.period)}` }));

  const toolbar = (
    <div className="cj-toolbar">
      <Select
        style={{ minWidth: 150 }}
        value={year}
        onChange={changeYear}
        options={yearOptions}
        aria-label="Учебный год"
        title="Учебный год: классы прошлых лет — по выбору"
      />
      <Select
        style={{ minWidth: 200 }}
        loading={groupsLoading}
        value={groupId}
        placeholder={groupsLoading || yearGroups.length ? 'Класс' : 'Нет классов за этот год'}
        showSearch
        optionFilterProp="label"
        options={groupOptions}
        onChange={selectGroup}
        aria-label="Класс"
      />
      <Select
        style={{ minWidth: 130 }}
        value={periodRange && !attPeriods.some((a) => a.value === period) ? RANGE : period}
        onChange={choosePeriod}
        popupMatchSelectWidth={false}
        options={[
          { value: 'all', label: 'Весь год' },
          ...months.map((m) => ({ value: m.key, label: m.label })),
          ...attPeriods,
          { value: RANGE, label: 'Свой период…' },
        ]}
        aria-label="Период"
        title="Какие колонки показывать; средний считается только по ним"
      />
      {periodRange && (
        <DatePicker.RangePicker
          format="DD.MM.YYYY"
          allowClear={false}
          value={[dayjs(periodRange.from), dayjs(periodRange.to)]}
          onChange={(v) => { if (v?.[0] && v?.[1]) setPeriod(rangePeriod(v[0].format('YYYY-MM-DD'), v[1].format('YYYY-MM-DD'))); }}
          presets={rangePresets}
          placeholder={['с', 'по']}
          aria-label="Период: с даты по дату"
          style={{ width: 230 }}
        />
      )}
      <Segmented
        value={mode}
        onChange={(v) => { setMode(v); writeLS(LS_MODE, v); }}
        options={[{ value: 'raw', label: 'Баллы' }, { value: 'percent', label: '%' }, { value: 'grade', label: 'Оценки' }]}
        title="Как показывать клетки. Колонка со своим видом (в её настройках) показывается им"
      />
      <JournalDailyFilter {...dailyFilter} />
      {hiddenCount > 0 && (
        <Checkbox checked={showHidden} onChange={(e) => setShowHidden(e.target.checked)}>
          Скрытые ({hiddenCount})
        </Checkbox>
      )}
      <span className="cj-toolbar__spacer" />
      {pending > 0 && <span className="cj-saving">Сохраняю…</span>}
      {canEdit && journalReady && !data.missing && (
        <Button
          icon={<UndoOutlined />}
          disabled={!undoStack.length}
          onClick={undoLast}
          aria-label="Отменить последнюю правку"
          title="Отменить последнюю правку отметок (Ctrl+Z)"
        />
      )}
      {journalReady && (
        <Button
          icon={<ReloadOutlined />}
          loading={loading}
          onClick={refresh}
          aria-label="Обновить журнал"
          title="Обновить: новые сдачи учеников и отметки второго учителя"
        />
      )}
      {canManageTopics && journalReady && !data.blocksMissing && allColumns.some(
        (column) => !column.blockId && !column.topicId && !column.period && canManage(column),
      ) && (
        <Button icon={<FolderAddOutlined aria-hidden="true" />} onClick={() => setTopicModal({})}>
          Объединить в тему…
        </Button>
      )}
      {journalReady && columns.length > 0 && (
        <Dropdown
          trigger={['click']}
          menu={{
            items: [
              { key: 'xlsx', icon: <DownloadOutlined />, label: 'Скачать Excel (.xlsx)' },
              { key: 'copy', icon: <CopyOutlined />, label: 'Скопировать таблицу' },
              { key: 'csv', icon: <DownloadOutlined />, label: 'Скачать CSV (Excel)' },
            ],
            onClick: onExport,
          }}
        >
          <Button icon={<MoreOutlined />} aria-label="Выгрузка журнала" />
        </Dropdown>
      )}
      {canEdit && journalReady && !data.missing && (
        <Space.Compact>
          <Button type="primary" icon={<PlusOutlined />} onClick={() => setColModal({ column: null })}>
            Колонка
          </Button>
          <Dropdown
            trigger={['click']}
            placement="bottomRight"
            menu={{
              items: [
                { key: 'manual', icon: <EditOutlined />, label: 'Ручная колонка — бумажная работа, опрос' },
                { key: 'lesson', icon: <CalendarOutlined />, label: 'Из урока календаря — «н» из посещаемости' },
                { key: 'work', icon: <MobileOutlined />, label: 'Работа или тест Lemma — выданы всему классу' },
                { key: 'attestation', icon: <FlagOutlined />, label: 'Аттестация — средний за период (четверть, год)' },
                ...(data.blocksMissing ? [] : [
                  { type: 'divider' },
                  { key: 'intensive', icon: <FireOutlined />, label: 'Интенсив — несколько дней по одной теме' },
                  { key: 'credit', icon: <AuditOutlined />, label: 'Зачёт — части письменно и устно, итог' },
                  { key: 'exam', icon: <TrophyOutlined />, label: 'Экзамен — части письменно и устно, итог' },
                  { key: 'vacation', icon: <GiftOutlined />, label: 'Каникулы — из каникулярного задания' },
                ]),
              ],
              onClick: ({ key }) => {
                if (key === 'work') setWorkModal(true);
                else if (key === 'attestation') setAttModal({ column: null, fill: 'empty' });
                else if (key === 'vacation') showVacation();
                else if (key === 'intensive') setBlockModal({ block: null });
                else if (key === 'credit' || key === 'exam') setExamModal({ block: null, kind: key });
                else setColModal({ column: null, pickLesson: key === 'lesson' });
              },
            }}
          >
            <Button type="primary" icon={<DownOutlined />} aria-label="Какую колонку добавить" />
          </Dropdown>
        </Space.Compact>
      )}
    </div>
  );

  const periodNote = period === 'all' ? 'За весь год'
    : months.find((m) => m.key === period)?.label || periodLabel(period);
  const dailyNote = dailyFilter.mode === 'all' ? ''
    : DAILY_FILTERS.find((f) => f.value === dailyFilter.mode)?.label.toLowerCase();
  // Клетка ждёт закрытия панели: закрываясь, та возвращает фокус туда, откуда
  // её открыли, и отобрала бы его у сетки.
  const showCell = (col) => {
    pendingShow.current = { col, studentId: panel.studentId };
    setPanel((p) => ({ ...p, open: false }));
  };
  const onPanelClosed = () => {
    setPanel(null);
    const target = pendingShow.current;
    pendingShow.current = null;
    if (!target) return;
    const { col, studentId } = target;
    // Свёрнутое раскрываем на этот раз, сохранённый выбор свёрток не меняем.
    if (col.blockId && col.role !== 'total') setCollapsed((prev) => withCollapsed(prev, [blocksById.get(col.blockId)], false));
    if (col.topicId) setExpandedTopics((prev) => new Set([...prev, col.topicId]));
    setFocusCell({ key: col.key, studentId });
  };

  let body;
  if (groupsLoading || (loading && !journalReady)) {
    body = <div style={{ textAlign: 'center', padding: 48 }}><Spin /></div>;
  } else if (groupsError) {
    body = (
      <EmptyState
        title="Классы не загрузились"
        description="Нет связи с сервером. Проверьте интернет и повторите."
        cta="Повторить"
        onCta={() => setGroupsTry((n) => n + 1)}
      />
    );
  } else if (!groups.length) {
    body = (
      <EmptyState
        title="Нет классов"
        description="Журнал ведётся по классу — сначала создайте класс и добавьте учеников"
        cta="К классам"
        onCta={() => navigate('/app/groups')}
      />
    );
  } else if (!groupId) {
    body = (
      <EmptyState
        title="За этот учебный год классов нет"
        description="Выберите другой год — журналы прошлых лет сохраняются"
        cta="Показать все годы"
        onCta={() => changeYear(ALL_YEARS)}
      />
    );
  } else if (!journalReady) {
    body = loadError ? (
      <EmptyState
        title="Не удалось загрузить журнал"
        description="Отметки на сервере целы. Проверьте интернет и повторите."
        cta="Повторить"
        onCta={() => load(groupId)}
      />
    ) : null;
  } else if (!data.students.length) {
    body = (
      <EmptyState
        title="В классе нет учеников"
        description="Добавьте учеников — и можно вести журнал"
        cta="Открыть класс"
        onCta={() => navigate(`/app/groups/${groupId}`)}
      />
    );
  } else if (!allColumns.length) {
    body = (
      <EmptyState
        title="Журнал пока пуст"
        description="Добавьте первую колонку — устный счёт, самостоятельную, опрос. Онлайн-работы Lemma появятся сами, как только ученики класса их сдадут."
        cta={canEdit && !data.missing ? 'Добавить колонку' : undefined}
        onCta={() => setColModal({ column: null })}
      />
    );
  } else if (!columns.length) {
    body = (
      <EmptyState
        title={periodRange ? 'За этот период колонок нет' : 'В этом месяце колонок нет'}
        description={periodRange ? 'Выберите другие даты или весь год' : 'Выберите другой месяц или весь год'}
        cta="Показать весь год"
        onCta={() => setPeriod('all')}
      />
    );
  } else {
    body = (
      <Spin spinning={loading}>
        {gaps && (
          <JournalGapsBar
            missing={gaps}
            students={data.students}
            hasTotal={data.columns.some((c) => c.role === 'total' && c.block
              && data.columns.some((x) => x.block === c.block && x.id !== c.id && gaps.has(x.id)))}
            onClose={() => setGapIds(null)}
          />
        )}
        <JournalGrid
          gaps={gapCells}
          gapsKey={gapIds}
          rows={grid.rows}
          columns={columns}
          colStats={grid.colStats}
          canEdit={canEdit && !data.missing}
          menuFor={menuFor}
          onMenu={onMenu}
          onCommit={commitCell}
          onPaste={handlePaste}
          onUndo={undoLast}
          unsaved={unsaved}
          onOpenStudent={openPanel}
          sort={sort}
          onSort={(by) => setSort((prev) => nextSort(prev, by))}
          openKey={`${groupId}|${period}|${dailyFilter.mode}`}
          focusCell={focusCell}
          blocks={blocksById}
          blockMenuFor={blockMenuFor}
          onBlockMenu={onBlockMenu}
          onTopicToggle={toggleTopic}
          onOpenTopicStudent={(topicId, student) => setTopicStudent({ topicId, studentId: student.id })}
        />
        <div className="cj-legend">
          <span>клик по имени или числу долгов — карточка ученика, по «Ср.» и «Долги» — сортировка</span>
          <span><EditOutlined /> ввод учителем</span>
          <span><MobileOutlined /> онлайн — из попыток</span>
          <span><i className="cj-legend-flag cj-legend-flag--override" /> исправлено вручную</span>
          <span><i className="cj-legend-flag cj-legend-flag--comment" /> комментарий</span>
          <span><CalendarOutlined /> колонка урока: «н» — из посещаемости</span>
          <span><b className="cj-x-wait">w</b> — вейтинг, ждём пересдачи · «—» — не писал, не в счёт</span>
          <span><b className="cj-legend-retake">.4</b> — дозачёт: сдаст — оценка повысится</span>
          <span><span className="cj-try">9</span><span className="cj-try cj-try--best">15</span> — пересдача: «/15» к отметке, в средний — лучшая</span>
          {attColumns.length > 0 && (
            <span><i className="cj-x-hint">≈4,36</i> в аттестации — средний за её период, оценку ставите вы</span>
          )}
          {eventBlocks.length > 0 && (
            <span>
              <i className="cj-x-hint">≈4,2</i> — подсказка итога, оценку ставите вы
            </span>
          )}
          {eventBlocks.some((b) => b.campaignId) && (
            <span><i className="cj-x-hint">3/4</i> в каникулах — сдано работ; <b className="cj-x-rose">красным</b> — этап уже кончился</span>
          )}
          {ratings.size > 0 && <span><TrophyOutlined /> сумма и место считаются сами, клик по заголовку — рейтинг</span>}
          <span>
            <span className="cj-swatch cj-swatch--teal">5</span>{' '}
            <span className="cj-swatch cj-swatch--blue">4</span>{' '}
            <span className="cj-swatch cj-swatch--amber">3</span>{' '}
            <span className="cj-swatch cj-swatch--rose">2</span>
          </span>
          {canEdit && !isMobile && (
            <span>
              <kbd>Enter</kbd> вниз · <kbd>Tab</kbd> вправо · <kbd>Ctrl</kbd>+<kbd>V</kbd> вставка столбца из таблицы
              {' '}· <kbd>Ctrl</kbd>+<kbd>Z</kbd> отменить
            </span>
          )}
        </div>
      </Spin>
    );
  }

  return (
    <div>
      {toolbar}
      {journalReady && data.missing && (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 12 }}
          message="Ручные колонки пока недоступны"
          description="На сервере ещё нет таблиц журнала (миграция 1786500000). Онлайн-работы показаны, добавлять свои колонки можно будет после её применения."
        />
      )}
      {unsaved.size > 0 && (
        <JournalUnsavedBar
          entries={[...unsaved.values()]}
          data={data}
          groups={groups}
          busy={pending > 0}
          onRetry={retryUnsaved}
          onDiscard={discardUnsaved}
        />
      )}
      {journalReady && data.problems.length > 0 && (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 12 }}
          message={`Загрузилось не всё: ${data.problems.join(', ')}`}
          description="Без этого «н», долги и средний могут быть неполными."
          action={<Button size="small" loading={loading} onClick={() => load(groupId)}>Повторить</Button>}
        />
      )}
      {body}

      <Modal
        open={guard.pending}
        title="Есть несохранённые отметки"
        okText="Остаться"
        cancelText="Уйти без них"
        cancelButtonProps={{ danger: true, onClick: guard.leave }}
        onOk={guard.stay}
        onCancel={guard.stay}
      >
        Не записались на сервер: {unsaved.size}. Если уйти сейчас, их придётся вносить заново.
      </Modal>
      {topicModal && journalReady && (
        <JournalTopicModal
          topic={topic}
          candidates={topicCandidates}
          canDissolve={!!topic && canDelete}
          saving={topicSaving}
          onSave={saveTopic}
          onCancel={() => setTopicModal(null)}
          onDissolve={dissolveTopic}
        />
      )}
      <Drawer
        open={!!topicStudentRow && !!topicStudentBlock}
        title={topicStudentBlock?.title}
        width="min(440px, 100vw)"
        onClose={() => setTopicStudent(null)}
      >
        {topicStudentRow && topicStudentBlock && (
          <>
            <Typography.Title level={5}>{topicStudentRow.student.name}</Typography.Title>
            <ul className="cj-topic-details">
              {sourceColumns.map((column, index) => {
                if (column.topicId !== topicStudentBlock.id) return null;
                const cell = topicStudentRow.cells[index];
                return (
                  <li key={column.key}>
                    <span>
                      {column.workId || column.sessionId || column.dailyTestId ? (
                        <button
                          type="button"
                          className="cj-name__link"
                          onClick={() => onMenu(column.dailyTestId ? 'open-daily-test' : column.workId ? 'open-work' : 'open-test', column)}
                        >
                          {column.title}
                        </button>
                      ) : column.title}
                      {column.day && <small>{shortDay(column.day)}</small>}
                    </span>
                    <strong title={cell.tip || undefined}>{cell.text || '—'}</strong>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </Drawer>
      <Drawer
        open={!!panel?.open && !!panelStudent}
        title={panelStudent?.name || ''}
        width="min(520px, 100vw)"
        onClose={() => setPanel((p) => p && { ...p, open: false })}
        afterOpenChange={(open) => { if (!open) onPanelClosed(); }}
        extra={panelStudent && (
          <Button type="link" onClick={() => navigate(`/app/students/${panelStudent.id}?tab=journal`)}>
            Страница ученика
          </Button>
        )}
      >
        {panelReport && <JournalStudentCard report={panelReport} scope={[periodNote, dailyNote].filter(Boolean).join(', ')} onShow={showCell} />}
      </Drawer>
      <JournalColumnModal
        open={!!colModal}
        column={colModal?.column || null}
        defaults={blockDefaults || sheetDefaults || newDefaults}
        sourceNote={colModal?.presetGeoWork
          ? `По работе «${colModal.presetGeoWork.title}»: максимум — по баллу за задачу (поправьте, если задачи стоят больше), ссылка на работу сохранится в колонке.`
          : colModal?.presetSheet
            ? `По листу «${colModal.presetSheet.title}»: максимум — заданий в варианте, ссылка на лист сохранится в колонке.`
            : ''}
        categories={categories}
        hasMarks={hasMarksInModalColumn}
        lessons={data?.lessons || []}
        presetLesson={colModal?.presetLesson || null}
        pickLesson={!!colModal?.pickLesson}
        blocks={eventBlocks}
        blocksEnabled={!data?.blocksMissing}
        presetBlock={colModal?.presetBlock || null}
        canDelete={canDelete && !!colModal?.column && canManage(colModal.column)}
        saving={colSaving}
        onCancel={() => setColModal(null)}
        onSave={saveColumn}
        onDelete={() => deleteColumn(colModal.column)}
      />
      <IntensiveModal
        open={!!blockModal}
        block={blockModal?.block || null}
        lessons={data?.lessons || []}
        columnsCount={blockModal?.block
          ? (data?.columns || []).filter((c) => c.block === blockModal.block.id).length : 0}
        saving={blockSaving}
        canDelete={canDelete && !!blockModal?.block && canManageBlock(blockModal.block)}
        onCancel={() => setBlockModal(null)}
        onSave={saveBlock}
        onDelete={(withColumns) => deleteBlock(blockModal.block, withColumns)}
      />
      <ExamRatingModal
        open={!!ratingId && ratings.has(ratingId)}
        entry={ratings.get(ratingId)}
        canManage={canEdit && !data?.missing && canManageBlock(blocksById.get(ratingId))}
        onClose={() => setRatingId(null)}
        onReload={reloadRatings}
        onLink={() => setRatingLink(true)}
        onSettings={() => { setExamModal({ block: blocksById.get(ratingId) }); setRatingId(null); }}
        onOpenStudent={(s) => navigate(`/app/students/${s.id}`)}
      />
      <ExamLinkModal
        open={ratingLink && ratings.has(ratingId)}
        entry={ratings.get(ratingId)}
        group={group}
        groups={targetGroups(groups, group, (g) => journalGroupYear(g, currentYear))}
        columns={allColumns.filter((c) => c.blockId === ratingId && c.id).map((c) => c.record)}
        onCancel={() => setRatingLink(false)}
        onDone={onExamLinked}
      />
      <ExamModal
        open={!!examModal}
        ratingOn={!!examModal?.ratingOn}
        blockColumns={examModal?.block ? allColumns.filter((c) => c.blockId === examModal.block.id) : []}
        linkedNames={(ratings.get(examModal?.block?.id)?.linked || []).map((e) => e.group.name)}
        block={examModal?.block || null}
        defaultKind={examModal?.kind || 'credit'}
        lessons={data?.lessons || []}
        columnsCount={examModal?.block
          ? (data?.columns || []).filter((c) => c.block === examModal.block.id).length : 0}
        saving={blockSaving}
        canDelete={canDelete && !!examModal?.block && canManageBlock(examModal.block)}
        onCancel={() => setExamModal(null)}
        onSave={saveExam}
        onDelete={(withColumns) => deleteBlock(examModal.block, withColumns)}
      />
      <VacationBlockModal
        open={!!vacationBlock}
        block={vacationBlock}
        total={vacationTotal || null}
        hasMarks={!!vacationTotal?.id && (data?.marks || []).some((m) => m.col === vacationTotal.id && m.value)}
        saving={blockSaving}
        onCancel={() => setVacationModal(null)}
        onSave={saveVacation}
        onDelete={canDelete && vacationBlock && !vacationBlock.campaignId && canManageBlock(vacationBlock)
          ? () => deleteBlock(vacationBlock, false) : undefined}
      />
      <IntensiveFeedbackModal
        open={!!feedback}
        block={feedback?.block}
        columns={feedback?.cols || []}
        rows={feedback?.rows || []}
        totalIndex={feedback?.totalIndex ?? -1}
        teacher={teacher}
        aiEnabled={aiEnabled}
        canEdit={canEdit && !data?.missing}
        examples={myExamples ?? teacher?.feedback_examples}
        onExamplesSaved={setMyExamples}
        onSaveComment={saveFeedbackComment}
        onSaveAddress={saveStudentAddress}
        onClose={() => setFeedbackBlockId(null)}
      />
      <WorkColumnModal
        open={workModal}
        presentWorkIds={presentWorkIds}
        onCancel={() => setWorkModal(false)}
        onPick={addWorkColumn}
        onPickTest={addTestColumn}
      />
      <JournalColumnEntry
        open={!!entryColumn}
        column={entryColumn}
        colIndex={entryIndex}
        rows={grid.rows}
        canEdit={canEdit}
        isMobile={isMobile}
        onClose={() => setEntryKey(null)}
        onSave={saveFromEntry}
      />
      <AttestationModal
        open={!!attModal}
        column={attModal?.column || null}
        initialFill={attModal?.fill || 'none'}
        suggestTitle={suggestAttestationTitle(attColumns)}
        suggestPeriod={suggestAttPeriod}
        averagesFor={averagesFor}
        presets={rangePresets}
        saving={attSaving}
        canDelete={canDelete && !!attModal?.column && canManage(attModal.column)}
        onCancel={() => setAttModal(null)}
        onSave={saveAttestation}
        onDelete={async () => { await deleteColumn(attModal.column); setAttModal(null); }}
      />
      <JournalDailyActions action={dailyAction} onClose={() => setDailyAction(null)} onSaveControl={saveDailyControl}
        onWrite={writeCells} columns={allColumns} students={data?.students || []} marksIndex={marksIndex}
        onlineCells={online.cells} attendance={attendanceIndex} />
      <RetakeMergeModal
        key={retakeKey || 'none'}
        column={retakeColumn}
        targets={retakeChoices}
        students={data?.students || []}
        marksIndex={marksIndex}
        onCancel={() => setRetakeKey(null)}
        onMerge={mergeRetake}
      />
      <Modal
        open={!!fill}
        title={fill ? `Заполнить пустые клетки: «${fill.column.title}»` : ''}
        okText="Заполнить"
        cancelText="Отмена"
        onOk={submitFill}
        onCancel={() => setFill(null)}
        destroyOnHidden
      >
        <Text type="secondary" style={{ display: 'block', marginBottom: 8, fontSize: 13 }}>
          Значение ляжет во все пустые клетки колонки ({inputTotal(fill?.column) ? 'баллы' : SCALE_LABELS[columnScale(fill?.column)]?.toLowerCase()}).
          Заполненные не тронутся, у кого «н» из посещаемости — тоже. Удобно поставить всем зачёт
          и поправить исключения.
        </Text>
        <Input
          autoFocus
          value={fill?.text || ''}
          status={fill?.error ? 'error' : undefined}
          placeholder={fillScaleHint}
          onChange={(e) => setFill((f) => ({ ...f, text: e.target.value, error: '' }))}
          onPressEnter={submitFill}
        />
        {fill?.error && <div style={{ color: 'var(--c-rose)', fontSize: 12.5, marginTop: 6 }}>{fill.error}</div>}
      </Modal>
    </div>
  );
}
