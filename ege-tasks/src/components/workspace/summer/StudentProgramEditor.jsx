import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Alert, App, Button, Card, Col, DatePicker, Divider, Drawer, Input, InputNumber, List, Modal,
  Popconfirm, Progress, Radio, Row, Select, Space, Spin, Switch, Table, Tag, Tooltip, Typography,
} from 'antd';
import dayjs from 'dayjs';
import {
  ArrowLeftOutlined, ArrowDownOutlined, ArrowUpOutlined, CopyOutlined, DeleteOutlined, EditOutlined,
  ExportOutlined, EyeOutlined, PaperClipOutlined, PlusOutlined, PrinterOutlined, ShareAltOutlined, ThunderboltOutlined,
} from '@ant-design/icons';
import { api } from '../../../shared/services/pocketbase';
import { useReferenceData } from '../../../contexts/ReferenceDataContext';
import { useStudentWeaknessProfile } from '../../../hooks/useStudentWeaknessProfile';
import { WEAK_STATUS } from '../../../shared/utils/weaknessProfile';
import { personalPeriods, splitByPeriods } from '../../../shared/utils/vacationStages';
import { withoutOwnName } from '../../../shared/utils/personalTitle';
import { blocksByPeriod, campaignRange, defaultVacationRange, dueRule, programPeriods } from '../../../shared/utils/vacationProgram';
import { WorkspacePageHeader, EmptyState, Chip, SubmitChip } from '../ui';
import MaterialPickerModal from '../MaterialPickerModal';
import MathRenderer from '../../MathRenderer';
import LatexField from '../../shared/LatexField';
import SummerProgramPrintView from './SummerProgramPrintView';
import { assembleSummerProgram, addExistingWorkItem, generateWorkItem, isAutoItem } from './buildProgram';
import PracticeModal from './PracticeModal';
import { loadTakenTaskIds } from './practiceSource';
import { folderNote, loadPersonalFolder } from './personalWork';
import SingleWorkChoice from './SingleWorkChoice';
import WorkTasksDrawer from './WorkTasksDrawer';
import { isOwnWork, loadRemovalPlan, runRemoval } from './programRemoval';
import {
  computeCampaignProgress, sessionFacts, lastActivityLabel, PACE, PACE_LABEL, PACE_TONE,
} from './campaignProgress';
import { TOPIC_SELECT, topicOptionLabel } from '../../shared/topicSelect';

const { Text } = Typography;

const buildStudentUrl = (sessionId) => {
  const base = import.meta.env.VITE_STUDENT_URL || `${window.location.origin}/student`;
  return `${base}/${sessionId}`;
};

const STATUS_CHIP = {
  [WEAK_STATUS.RED]: { tone: 'rose', label: 'слабая' },
  [WEAK_STATUS.AMBER]: { tone: 'amber', label: 'риск' },
  [WEAK_STATUS.GREEN]: { tone: 'teal', label: 'ок' },
  [WEAK_STATUS.NODATA]: { tone: 'neutral', label: 'нет данных' },
};

const BLOCK_LABEL = {
  algebra: 'Алгебра', geometry: 'Геометрия', custom: 'Работа',
  oral: 'Устный счёт', extra: 'Тригонометрия', // back-compat для старых элементов
};
const BLOCK_TONE = { algebra: 'blue', geometry: 'teal', custom: 'violet', oral: 'amber', extra: 'violet' };

const CONTEXT_LABELS = {
  ege_base: 'ЕГЭ база', ege_profile: 'ЕГЭ профиль', oge: 'ОГЭ', trig: 'Тригонометрия',
  oral: 'Устный счёт', mordkovich: 'Мордкович', vpr: 'ВПР', other: 'Другое',
};
const DIFFICULTY_OPTS = [
  { value: 1, label: 'Базовая' }, { value: 2, label: 'Средняя' }, { value: 3, label: 'Сложная' },
];

const DEFAULT_CONFIG = {
  startDate: null, // по умолчанию — defaultVacationRange (до срока кампании / лето / 2 недели)
  endDate: null,
  single: true,
  blocks: {
    algebra: { enabled: true, perTopic: 4, maxTopics: 6 },
    geometry: { enabled: true, perTopic: 4, maxTopics: 4 },
  },
};

const trendIcon = (t) =>
  t === 'up' ? <ArrowUpOutlined style={{ color: '#52c41a' }} />
    : t === 'down' ? <ArrowDownOutlined style={{ color: '#ff4d4f' }} />
      : <span style={{ color: '#ccc' }}>—</span>;

export default function StudentProgramEditor() {
  const { studentId } = useParams();
  const [searchParams] = useSearchParams();
  const campaignId = searchParams.get('campaign') || null;
  const navigate = useNavigate();
  const { message, modal } = App.useApp();
  const { topics, subtopics } = useReferenceData();

  const [student, setStudent] = useState(null);
  const [group, setGroup] = useState(null);
  const [config, setConfig] = useState(() => ({ ...DEFAULT_CONFIG, ...defaultVacationRange() }));
  const [program, setProgram] = useState(null);
  const programRef = useRef(null);
  programRef.current = program;
  const [items, setItems] = useState([]);
  const [loadingMeta, setLoadingMeta] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false); // план не прочитался — это не «плана нет»
  const [loadKey, setLoadKey] = useState(0);
  const [building, setBuilding] = useState(false);
  const [pickerItem, setPickerItem] = useState(null); // элемент, к которому прикрепляем файлы
  const [weekPicker, setWeekPicker] = useState(null);  // неделя, к которой прикрепляем файлы
  const [extraPicker, setExtraPicker] = useState(false); // прикрепление файлов к доп. заданию
  const [addWeek, setAddWeek] = useState(null);        // неделя, в которую добавляем работу
  const [practice, setPractice] = useState(null);      // { week } — подбор задач по ошибкам
  const [tasksItem, setTasksItem] = useState(null);    // пункт, работу которого правим
  const [preview, setPreview] = useState(false);       // drawer предпросмотра ученического вида
  const [memoOpen, setMemoOpen] = useState(false);     // модал «памятка ученику»
  const [printOpen, setPrintOpen] = useState(false);   // полноэкранная печать «красивого PDF»
  const [attempts, setAttempts] = useState([]);        // попытки по выдачам этого плана
  const [factLoading, setFactLoading] = useState(false);
  const [campaign, setCampaign] = useState(null);

  const { profile, history, loading: loadingProfile, error: profileError, reload: reloadProfile } = useStudentWeaknessProfile(student);
  const year = new Date().getFullYear();
  const gradeNum = Number(group?.grade) || 10;

  const topicTitle = useMemo(() => {
    const m = new Map();
    for (const t of topics || []) m.set(t.id, t);
    return m;
  }, [topics]);

  // Сбой чтения не показываем пустым планом: прежний список остаётся на экране.
  const loadItems = useCallback(async (programId, { strict = false } = {}) => {
    if (!programId) { setItems([]); return; }
    try {
      setItems(await api.getProgramItems(programId, { strict: true }));
    } catch (e) {
      if (strict) throw e;
      message.warning('Не удалось обновить список работ — обновите страницу');
    }
  }, [message]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoadingMeta(true);
      setLoadFailed(false);
      try {
        const s = await api.getStudent(studentId);
        if (cancelled) return;
        setStudent(s);
        if (s?.teaching_group) {
          const g = await api.getTeachingGroup(s.teaching_group).catch(() => null);
          if (!cancelled) setGroup(g);
        }
        // Из кампании — только программа этой кампании. Из «Индивидуальных» —
        // текущая программа без кампании (по датам, не по году: декабрьская
        // программа в январе не теряется, прошлое лето зимой не подхватывается).
        // До v3.9.549 при пустом черновике кампании сюда подставлялась летняя
        // программа и ПРИВЯЗЫВАЛАСЬ к кампании — зимой «Пересобрать» стёр бы её.
        const [prog, camp] = await Promise.all([
          campaignId
            ? api.getStudyProgramForCampaign(studentId, campaignId, { strict: true })
            : api.getCurrentStudyProgram(studentId, { individualOnly: true, strict: true }).then((cur) => cur?.program || null),
          campaignId ? api.getCampaign(campaignId).catch(() => null) : Promise.resolve(null),
        ]);
        if (cancelled) return;
        setCampaign(camp);

        // Даты по умолчанию — каникулы кампании (по ним же недели общего задания).
        const def = camp ? campaignRange(camp) : defaultVacationRange();
        if (prog?.config?.blocks) {
          setConfig({
            ...prog.config,
            startDate: prog.config.startDate || def.startDate,
            endDate: prog.config.endDate || def.endDate,
          });
        } else {
          // Черновик из «Создать черновики для всех» — без настроек: даты от срока кампании.
          setConfig((c) => ({ ...c, startDate: def.startDate, endDate: def.endDate }));
        }
        if (prog) {
          setProgram(prog);
          await loadItems(prog.id, { strict: true });
        }
      } catch {
        if (!cancelled) setLoadFailed(true);
      } finally {
        if (!cancelled) setLoadingMeta(false);
      }
    })();
    return () => { cancelled = true; };
  }, [studentId, campaignId, loadItems, loadKey]);

  // Факт выполнения: попытки по выдачам плана. Берём именно ПО СЕССИЯМ, а не по
  // attempt.student — иначе теряются решения без входа в аккаунт (аноним по ссылке).
  const sessionKey = useMemo(
    () => [...new Set(items.map((i) => i.session).filter(Boolean))].sort().join(','),
    [items],
  );

  useEffect(() => {
    if (!sessionKey) { setAttempts([]); return undefined; }
    let cancelled = false;
    setFactLoading(true);
    api.getAttemptsBySessions(sessionKey.split(','), {
      fields: 'id,session,status,score,total,submitted_at,created',
    })
      .then((atts) => { if (!cancelled) setAttempts(atts || []); })
      .catch(() => { if (!cancelled) setAttempts([]); })
      .finally(() => { if (!cancelled) setFactLoading(false); });
    return () => { cancelled = true; };
  }, [sessionKey]);

  // sessionId → факт (сдано / начато, баллы, когда).
  const factBySession = useMemo(() => sessionFacts(attempts), [attempts]);

  // Совместимость с памяткой и печатью — им нужен только Set сданных сессий.
  const doneSessions = useMemo(
    () => new Set([...factBySession].filter(([, f]) => f.done).map(([sid]) => sid)),
    [factBySession],
  );

  // Блоки общего задания кампании (одинаковые у всех учеников класса).
  const campaignBlocks = useMemo(() => campaign?.template_config?.blocks || [], [campaign]);

  // Факт по общим блокам: сессия одна на весь класс, поэтому попытку этого ученика
  // ищем по attempt.student (аноним по такой ссылке не атрибутируется — так и помечаем).
  const [blockFacts, setBlockFacts] = useState(new Map());
  const blockSessionKey = useMemo(
    () => [...new Set(campaignBlocks.map((b) => b.session_id).filter(Boolean))].sort().join(','),
    [campaignBlocks],
  );

  useEffect(() => {
    if (!blockSessionKey || !student?.id) { setBlockFacts(new Map()); return undefined; }
    let cancelled = false;
    api.getAttemptsBySessions(blockSessionKey.split(','), {
      fields: 'id,session,status,score,total,submitted_at,created,student',
    })
      .then((atts) => {
        if (cancelled) return;
        setBlockFacts(sessionFacts((atts || []).filter((a) => a.student === student.id)));
      })
      .catch(() => { if (!cancelled) setBlockFacts(new Map()); });
    return () => { cancelled = true; };
  }, [blockSessionKey, student?.id]);

  // Сводка по ученику — тем же расчётом, что и в кампании (темп/решаемость/активность).
  // config берём из state: даты каникул учитель может править прямо тут.
  const fact = useMemo(() => {
    if (!student || !program) return null;
    const res = computeCampaignProgress({
      students: [student],
      programs: { [student.id]: { ...program, config } },
      items,
      attempts,
      campaign,
    });
    return res.byStudent[student.id] || null;
  }, [student, program, config, items, attempts, campaign]);

  // Сдано/решается в пределах списка элементов (неделя, «вне недель»).
  const weekFact = useCallback((list = []) => {
    let total = 0; let done = 0; let inProgress = 0;
    for (const it of list) {
      if (!it.session) continue;
      total += 1;
      const f = factBySession.get(it.session);
      if (f?.done) done += 1;
      else if (f) inProgress += 1;
    }
    return { total, done, inProgress };
  }, [factBySession]);

  const setBlock = (key, patch) =>
    setConfig((c) => ({ ...c, blocks: { ...c.blocks, [key]: { ...c.blocks[key], ...patch } } }));

  const weakCount = useMemo(
    () => profile.filter((p) => p.status === WEAK_STATUS.RED || p.status === WEAK_STATUS.AMBER).length,
    [profile],
  );

  // Этапы кампании, а без них — недели по датам программы.
  const weeksInfo = useMemo(
    () => programPeriods({ config: { startDate: config.startDate, endDate: config.endDate } }, campaign),
    [config.startDate, config.endDate, campaign],
  );
  const staged = weeksInfo.some((w) => w.stage);

  // Пункты по периодам + «прочее» (без периода или период убрали).
  const { byWeek, leftover } = useMemo(() => {
    // Дат нет — недель на экране тоже нет, группируем по номерам как есть.
    const numbers = [...new Set(items.map((it) => it.params?.week).filter((w) => w != null))];
    const split = splitByPeriods(items, weeksInfo.length ? weeksInfo : numbers.map((week) => ({ week })));
    return { byWeek: split.byWeek, leftover: [...split.rest, ...split.lost] };
  }, [items, weeksInfo]);

  // Создать пустую программу, если её ещё нет (для ручного добавления работ).
  const ensureProgram = async () => {
    if (program) return program;
    const prog = await api.createStudyProgram({
      student: student.id, group: group?.id || null,
      title: `Каникулярное задание · ${student.name}`,
      year, season: 'summer', exam_type: 'ege_base',
      config, profile_snapshot: profile, status: 'issued',
      ...(campaignId ? { campaign: campaignId } : {}),
    });
    programRef.current = prog;
    setProgram(prog);
    return prog;
  };
  // Из окон: программа могла появиться только что, до перерисовки.
  const refreshItems = () => loadItems(programRef.current?.id);

  // Сохранить патч в program.config (создаёт программу при необходимости). Возвращает новый config.
  const patchConfig = async (patch) => {
    const prog = await ensureProgram();
    const nextConfig = { ...config, ...patch };
    await api.updateStudyProgram(prog.id, { config: nextConfig });
    setProgram((p) => (p ? { ...p, config: nextConfig } : p));
    setConfig(nextConfig);
    return nextConfig;
  };

  // ── Файлы недели (config.weekFiles[week]) ──
  const handleWeekPickFiles = async (picked) => {
    const wk = weekPicker;
    if (wk == null) return;
    const cur = config.weekFiles?.[wk] || [];
    const merged = [...cur, ...picked.filter((p) => !cur.some((a) => a.id === p.id))];
    try {
      await patchConfig({ weekFiles: { ...(config.weekFiles || {}), [wk]: merged } });
      message.success('Файлы прикреплены');
    } catch { message.error('Не удалось прикрепить файлы'); }
    setWeekPicker(null);
  };

  const removeWeekFile = async (wk, id) => {
    const next = (config.weekFiles?.[wk] || []).filter((a) => a.id !== id);
    try { await patchConfig({ weekFiles: { ...(config.weekFiles || {}), [wk]: next } }); }
    catch { message.error('Не удалось открепить файл'); }
  };

  const setWeekFileNote = async (wk, id, note) => {
    const cur = config.weekFiles?.[wk] || [];
    if (!cur.some((a) => a.id === id && (a.note || '') !== (note || ''))) return;
    const next = cur.map((a) => (a.id === id ? { ...a, note } : a));
    try { await patchConfig({ weekFiles: { ...(config.weekFiles || {}), [wk]: next } }); }
    catch { message.error('Не удалось сохранить пояснение'); }
  };

  // ── Дополнительное задание (config.extra = { text, files, links }) ──
  const extra = config.extra || { text: '', files: [], links: [] };
  const patchExtra = (patch) => patchConfig({ extra: { text: '', files: [], links: [], ...extra, ...patch } });

  const handleExtraPickFiles = async (picked) => {
    const cur = extra.files || [];
    const merged = [...cur, ...picked.filter((p) => !cur.some((a) => a.id === p.id))];
    try { await patchExtra({ files: merged }); message.success('Файлы прикреплены'); }
    catch { message.error('Не удалось прикрепить файлы'); }
    setExtraPicker(false);
  };

  // Кампания-черновик скрывает и свои программы; у индивидуальной — её статус.
  const isDraft = campaign ? campaign.status === 'draft' : program?.status === 'draft';

  const build = async () => {
    setBuilding(true);
    try {
      const folder = await loadPersonalFolder(campaign);
      const { program: prog, items: built, kept, similarFailed } = await assembleSummerProgram({
        student, profile, history, folder, config, group, year, topicsById: topicTitle, campaignId, commonBlocks: campaignBlocks,
        weekNumbers: personalPeriods(weeksInfo, campaignBlocks).map((w) => w.week),
        periodNames: new Map(weeksInfo.map((w) => [w.week, w.name])),
      });
      if (similarFailed) message.warning('Сервис похожих задач не ответил — задачи подобраны по подтемам ошибок');
      setProgram(prog);
      await loadItems(prog.id);
      if (kept) {
        message.info('Слабых тем с задачами в банке не нашлось — программа осталась прежней');
      } else if (!built.length) {
        message.info('Слабых тем не нашлось — добавьте работы по неделям вручную');
      } else {
        const seen = !campaign || campaign.status === 'issued';
        message.success(`${seen ? 'Программа собрана и выдана' : 'Программа собрана. Ученик увидит её, когда вы выдадите задание классу'}. ${folderNote(folder)}`, 6);
      }
    } catch (e) {
      console.error(e);
      message.error('Не удалось собрать программу. Обновите страницу и проверьте план');
      if (program) await loadItems(program.id);
    } finally {
      setBuilding(false);
    }
  };

  // «Пересобрать» удаляет собранные раньше работы вместе с результатами —
  // сначала спрашиваем, по свежим данным.
  const handleBuild = async () => {
    if (!student) return;
    if (!program) { build(); return; }
    setBuilding(true);
    let auto; let done;
    try {
      const current = await api.getProgramItems(program.id, { strict: true });
      auto = current.filter(isAutoItem);
      const sessions = auto.map((it) => it.session).filter(Boolean);
      const atts = sessions.length
        ? await api.getAttemptsBySessions(sessions, { fields: 'id,session,status,score,total,submitted_at,created', strict: true })
        : [];
      done = [...sessionFacts(atts).values()].filter((f) => f.done).length;
    } catch {
      message.error('Не удалось проверить, что ученик уже сдал. Попробуйте ещё раз');
      return;
    } finally {
      setBuilding(false);
    }
    if (!auto.length) { build(); return; }
    modal.confirm({
      title: 'Пересобрать программу?',
      content: (
        <Space direction="vertical" size={6}>
          <Text>Работы, собранные раньше по слабым темам ({auto.length}), заменятся новыми.</Text>
          {done > 0 && <Text type="danger">Сдано работ из них: {done}. Эти результаты удалятся без возможности вернуть.</Text>}
          <Text type="secondary">Работы, которые вы добавили сами, останутся.</Text>
        </Space>
      ),
      okText: 'Пересобрать', okButtonProps: { danger: done > 0 }, cancelText: 'Отмена',
      onOk: () => { build(); },
    });
  };

  // Индивидуальная программа без кампании: открыть её ученику.
  const handleIssueProgram = async () => {
    try {
      await api.updateStudyProgram(program.id, { status: 'issued' });
      setProgram((p) => ({ ...p, status: 'issued' }));
      message.success('Программа выдана ученику');
    } catch {
      message.error('Не удалось выдать программу');
    }
  };

  // Добавление работы в неделю (выбор существующей / генерация из банка).
  const handleAddWork = async (payload) => {
    try {
      const prog = await ensureProgram();
      if (payload.mode === 'existing') {
        await addExistingWorkItem({ programId: prog.id, week: addWeek, work: payload.work });
      } else {
        // Решённое раньше и занятое другими работами второй раз не даём.
        const taken = await loadTakenTaskIds({ blocks: campaignBlocks, items });
        const res = await generateWorkItem({
          programId: prog.id, week: addWeek, student, gradeNum, folder: await loadPersonalFolder(campaign),
          avoid: new Set([...(history?.seen || []), ...taken]),
          filters: payload.filters, count: payload.count, title: payload.title,
        });
        if (!res) { message.warning('По этим условиям не осталось задач, которых ученик ещё не решал'); return; }
      }
      await loadItems(prog.id);
      setAddWeek(null);
      message.success('Работа добавлена');
    } catch (e) {
      console.error(e);
      message.error('Не удалось добавить работу');
    }
  };

  // Перенести элемент в другую неделю.
  const handleMoveItem = async (item, week) => {
    try {
      await api.updateProgramItem(item.id, { params: { ...(item.params || {}), week } });
      await loadItems(program.id);
    } catch {
      message.error('Не удалось перенести');
    }
  };

  // Прикрепление файлов из Библиотеки к элементу (params.attachments).
  const handlePickFiles = async (picked) => {
    if (!pickerItem) return;
    const cur = pickerItem.params?.attachments || [];
    const merged = [...cur, ...picked.filter((p) => !cur.some((a) => a.id === p.id))];
    try {
      await api.updateProgramItem(pickerItem.id, { params: { ...(pickerItem.params || {}), attachments: merged } });
      await loadItems(program.id);
      message.success('Файлы прикреплены');
    } catch {
      message.error('Не удалось прикрепить файлы');
    }
  };

  const handleRemoveAttachment = async (item, fileId) => {
    const next = (item.params?.attachments || []).filter((a) => a.id !== fileId);
    try {
      await api.updateProgramItem(item.id, { params: { ...(item.params || {}), attachments: next } });
      await loadItems(program.id);
    } catch {
      message.error('Не удалось открепить файл');
    }
  };

  // Удалить элемент с выдачей и результатами этого ученика. Работу — только
  // если её собрала программа и больше никому не выдавали (programRemoval.js).
  const handleDeleteItem = async (item) => {
    try {
      const plan = await loadRemovalPlan(api, [item]);
      await api.deleteProgramItem(item.id);
      await runRemoval(api, plan);
      await loadItems(program.id);
      message.success('Элемент удалён');
    } catch {
      message.error('Не удалось удалить элемент');
    }
  };

  const handleDeleteProgram = async () => {
    if (!program) return;
    try {
      const plan = await loadRemovalPlan(api, await api.getProgramItems(program.id, { strict: true }));
      await api.deleteStudyProgram(program.id);
      await runRemoval(api, plan);
      setProgram(null);
      setItems([]);
      message.success('Программа удалена');
    } catch {
      message.error('Не удалось удалить программу');
    }
  };

  const profileColumns = [
    {
      title: 'Тема', key: 'topic',
      render: (_, r) => {
        const t = topicTitle.get(r.topicId);
        const num = r.egeNumber ? `№${r.egeNumber} — ` : '';
        return <Text>{num}{t?.title || r.topicId}</Text>;
      },
    },
    { title: 'Раздел', dataIndex: 'section', width: 110, render: (s) => s || '—' },
    {
      title: 'Верно', key: 'rate', width: 120,
      render: (_, r) => r.correctRate == null ? '—'
        : <Text>{Math.round(r.recencyWeightedRate * 100)}% <Text type="secondary">({r.correct}/{r.attempts})</Text></Text>,
    },
    { title: 'Тренд', key: 'trend', width: 70, align: 'center', render: (_, r) => trendIcon(r.trend) },
    {
      title: 'Статус', key: 'status', width: 130,
      render: (_, r) => {
        const c = STATUS_CHIP[r.status];
        return (
          <Space size={4}>
            <Chip tone={c.tone} dot={false}>{c.label}</Chip>
            {r.lowConfidence && r.status !== WEAK_STATUS.NODATA && (
              <Tooltip title="Мало данных — статус ориентировочный"><Tag color="default">?</Tag></Tooltip>
            )}
          </Space>
        );
      },
    },
  ];

  // Колонки таблицы элементов одной недели.
  const itemColumns = [
    {
      title: 'Работа', key: 'title',
      render: (_, r) => (
        <Space size={6}>
          <Tag color={BLOCK_TONE[r.block_type] === 'rose' ? 'red' : undefined} bordered>
            {BLOCK_LABEL[r.block_type] || r.block_type}
          </Tag>
          <Text>{r.title}</Text>
        </Space>
      ),
    },
    {
      title: 'Статус', key: 'fact', width: 200,
      render: (_, r) => {
        if (!r.session) return <Text type="secondary" style={{ fontSize: 12 }}>без выдачи</Text>;
        if (factLoading) return <Text type="secondary">…</Text>;
        const f = factBySession.get(r.session);
        if (!f) return <SubmitChip kind="none" title="Ученик не открывал работу">не приступал</SubmitChip>;
        const when = f.at ? dayjs(f.at).format('D MMMM, HH:mm') : null;
        if (!f.done) {
          return (
            <SubmitChip kind="in_progress" title={`Попытка начата, но не сдана${when ? ` · ${when}` : ''}`}>
              решает
            </SubmitChip>
          );
        }
        return (
          <Space size={6}>
            <SubmitChip kind="passed" title={`Сдано${when ? ` ${when}` : ''}${f.tries > 1 ? ` · попыток: ${f.tries}` : ''}`}>
              сдано
            </SubmitChip>
            {f.total ? (
              <Text style={{ fontSize: 12 }}>
                <Text strong>{f.score}/{f.total}</Text>{' '}
                <Text type="secondary">{Math.round(f.quality * 100)}%</Text>
              </Text>
            ) : null}
          </Space>
        );
      },
    },
    {
      title: 'Ссылка', key: 'link', width: 140,
      render: (_, r) => r.session ? (
        <Space size={6}>
          <a href={buildStudentUrl(r.session)} target="_blank" rel="noreferrer">открыть <ExportOutlined /></a>
          <Tooltip title="Скопировать">
            <CopyOutlined onClick={() => { navigator.clipboard.writeText(buildStudentUrl(r.session)); message.success('Скопировано'); }} />
          </Tooltip>
        </Space>
      ) : <Text type="secondary">—</Text>,
    },
    {
      title: 'Файлы', key: 'files', width: 200,
      render: (_, r) => {
        const atts = r.params?.attachments || [];
        return (
          <Space direction="vertical" size={2} style={{ width: '100%' }}>
            {atts.map((a) => (
              <Space key={a.id} size={4}>
                <a href={a.url} target="_blank" rel="noreferrer">{a.title || 'файл'}</a>
                <Tooltip title="Открепить">
                  <DeleteOutlined style={{ color: '#bbb' }} onClick={() => handleRemoveAttachment(r, a.id)} />
                </Tooltip>
              </Space>
            ))}
            <Button size="small" type="link" icon={<PaperClipOutlined />} style={{ paddingLeft: 0 }}
              onClick={() => setPickerItem(r)}>Прикрепить</Button>
          </Space>
        );
      },
    },
    {
      title: 'Перенести', key: 'move', width: 130,
      render: (_, r) => (
        <Select
          size="small" style={{ width: 110 }} value={r.params?.week}
          onChange={(w) => handleMoveItem(r, w)}
          options={weeksInfo.map((w) => ({ value: w.week, label: w.name }))}
        />
      ),
    },
    {
      title: '', key: 'actions', width: 80, align: 'right',
      render: (_, r) => (
        <Space size={4}>
          <Tooltip title={r.params?.workId ? 'Название и задачи' : 'Название и пояснение'}>
            <Button size="small" type="text" icon={<EditOutlined />} aria-label={`Изменить работу «${r.title}»`} onClick={() => setTasksItem(r)} />
          </Tooltip>
          <Popconfirm
            title="Удалить работу из программы?"
            description={isOwnWork(r)
              ? 'Выдача и результаты этого ученика удалятся вместе с работой.'
              : 'Выдача и результаты этого ученика удалятся. Сама работа останется в «Моих работах».'}
            okText="Удалить" okType="danger" cancelText="Отмена"
            onConfirm={() => handleDeleteItem(r)}
          >
            <Tooltip title="Удалить"><Button size="small" type="text" danger icon={<DeleteOutlined />} /></Tooltip>
          </Popconfirm>
        </Space>
      ),
    },
  ];

  if (loadingMeta) return <div style={{ textAlign: 'center', padding: 48 }}><Spin /></div>;
  if (loadFailed) {
    return (
      <EmptyState title="Не удалось загрузить программу" description="Проверьте связь и попробуйте ещё раз."
        cta="Повторить" onCta={() => setLoadKey((k) => k + 1)} />
    );
  }
  if (!student) return <EmptyState title="Ученик не найден" />;

  if (printOpen) {
    return (
      <SummerProgramPrintView
        student={student}
        group={group}
        program={program}
        weeksInfo={weeksInfo}
        byWeek={byWeek}
        doneSessions={doneSessions}
        extra={extra}
        leftover={leftover}
        campaignBlocks={campaignBlocks}
        onClose={() => setPrintOpen(false)}
      />
    );
  }

  return (
    <div>
      <WorkspacePageHeader
        accent="violet"
        title={`Каникулярное задание · ${student.name}`}
        subtitle={`${group?.name || 'без группы'}${group?.grade ? ` · ${group.grade} кл.` : ''} · ${year}`}
        extra={
          <Space>
            <Button icon={<ArrowLeftOutlined />} onClick={() => navigate('/app/summer')}>К списку</Button>
            {program && (
              <Button icon={<EyeOutlined />} onClick={() => setPreview(true)}>Глазами ученика</Button>
            )}
            {program && (
              <Button icon={<ShareAltOutlined />} onClick={() => setMemoOpen(true)}>Памятка ученику</Button>
            )}
            {program && (
              <Popconfirm
                title="Удалить всю программу?"
                description="Удалятся выдачи и результаты этого ученика и работы, собранные программой. Работы, которые вы выбрали сами, останутся."
                okText="Удалить" okType="danger" cancelText="Отмена"
                onConfirm={handleDeleteProgram}
              >
                <Button danger icon={<DeleteOutlined />}>Удалить программу</Button>
              </Popconfirm>
            )}
            <Button type="primary" icon={<ThunderboltOutlined />} loading={building}
              disabled={loadingProfile || !!profileError || !history} title={profileError ? 'Не удалось загрузить результаты ученика — обновите страницу' : undefined}
              onClick={handleBuild}>
              {program ? 'Пересобрать по слабым темам' : 'Собрать по слабым темам'}
            </Button>
          </Space>
        }
      />

      {isDraft && (
        <Alert
          type="warning" showIcon style={{ marginBottom: 12 }}
          message={campaign ? 'Задание в черновике — ученик его пока не видит' : 'Черновик — ученик этой программы пока не видит'}
          action={campaign
            ? <Button size="small" onClick={() => navigate(`/app/summer/campaign/${campaignId}`)}>К заданию класса</Button>
            : <Button size="small" type="primary" onClick={handleIssueProgram}>Выдать ученику</Button>}
        />
      )}

      {!student.telegram_id && (
        <Card size="small" style={{ marginBottom: 12 }}>
          <Text type="warning">У ученика не указан telegram_id — внешние результаты решу матчатся по имени (менее надёжно).</Text>
        </Card>
      )}

      <StudentFactSummary fact={fact} loading={factLoading} />

      <Row gutter={16}>
        {/* Профиль слабостей */}
        <Col xs={24} lg={14}>
          <Card
            size="small"
            title={<Space>Профиль слабостей <Text type="secondary">слабых тем: {weakCount}</Text></Space>}
            extra={<Button size="small" type="primary" ghost onClick={() => setPractice({ week: weeksInfo.length ? personalPeriods(weeksInfo, campaignBlocks)[0]?.week ?? null : null })}>Подобрать задачи</Button>}
            styles={{ body: { padding: 0 } }}
          >
            {loadingProfile ? (
              <div style={{ textAlign: 'center', padding: 32 }}><Spin /></div>
            ) : profile.length ? (
              <Table size="small" rowKey="topicId" columns={profileColumns} dataSource={profile}
                pagination={false} scroll={{ y: 360 }} />
            ) : (
              <div style={{ padding: 24 }}>
                <EmptyState title="Нет данных по ученику"
                  description="Нет прохождений в Lemma и внешних результатов решу. Можно вручную добавлять работы по неделям." />
              </div>
            )}
          </Card>
        </Col>

        {/* Авто-сборка по слабым темам */}
        <Col xs={24} lg={10}>
          <Card
            size="small"
            title="Авто-сборка по слабым темам"
            extra={
              staged ? <Text type="secondary" style={{ fontSize: 12 }}>Даты — по этапам задания</Text> : <Space size={6}>
                <Text type="secondary" style={{ fontSize: 12 }}>Каникулы:</Text>
                <DatePicker.RangePicker
                  size="small" format="DD.MM" allowClear={false}
                  value={config.startDate && config.endDate ? [dayjs(config.startDate), dayjs(config.endDate)] : null}
                  onChange={(range) => setConfig((c) => ({
                    ...c,
                    startDate: range?.[0] ? range[0].format('YYYY-MM-DD') : null,
                    endDate: range?.[1] ? range[1].format('YYYY-MM-DD') : null,
                  }))}
                />
                <Text type="secondary" style={{ fontSize: 12 }}>{weeksInfo.length} нед.</Text>
              </Space>
            }
          >
            <Space direction="vertical" style={{ width: '100%' }} size={12}>
              <Text type="secondary" style={{ fontSize: 12 }}>
                «Собрать по слабым темам» берёт сначала задачи, похожие на те, где ученик ошибся, и раскладывает
                их {staged ? 'по этапам личной работы' : 'по неделям'}. Решённое раньше не повторяется.
              </Text>
              <BlockRow
                label="Алгебра — слабые темы" checked={config.blocks.algebra.enabled}
                onToggle={(v) => setBlock('algebra', { enabled: v })}
              >
                <NumPair a={config.blocks.algebra.perTopic} aLabel="задач/тему"
                  b={config.blocks.algebra.maxTopics} bLabel="макс. тем"
                  onA={(v) => setBlock('algebra', { perTopic: v })} onB={(v) => setBlock('algebra', { maxTopics: v })} />
              </BlockRow>
              <BlockRow
                label="Геометрия — слабые темы" checked={config.blocks.geometry.enabled}
                onToggle={(v) => setBlock('geometry', { enabled: v })}
              >
                <NumPair a={config.blocks.geometry.perTopic} aLabel="задач/тему"
                  b={config.blocks.geometry.maxTopics} bLabel="макс. тем"
                  onA={(v) => setBlock('geometry', { perTopic: v })} onB={(v) => setBlock('geometry', { maxTopics: v })} />
              </BlockRow>
              <SingleWorkChoice staged={staged} value={!!config.single} onChange={(single) => setConfig((c) => ({ ...c, single }))} />
            </Space>
          </Card>
        </Col>
      </Row>

      {/* Общее задание класса — статус именно этого ученика */}
      {campaignBlocks.length > 0 && (
        <>
          <Divider orientation="left" style={{ marginTop: 20 }}>Общее задание класса</Divider>
          <Card size="small" styles={{ body: { padding: 12 } }}>
            <Space direction="vertical" size={8} style={{ width: '100%' }}>
              {campaignBlocks.map((b) => {
                const f = b.session_id ? blockFacts.get(b.session_id) : null;
                return (
                  <Space key={b.id} size={8} wrap>
                    <Text strong>{b.title || 'Общее задание'}</Text>
                    {!b.session_id ? (
                      <Text type="secondary" style={{ fontSize: 12 }}>без выдачи</Text>
                    ) : f?.done ? (
                      <Space size={6}>
                        <SubmitChip kind="passed" title={f.at ? `Сдано ${dayjs(f.at).format('D MMMM, HH:mm')}` : undefined}>
                          сдано
                        </SubmitChip>
                        {f.total ? (
                          <Text style={{ fontSize: 12 }}>
                            <Text strong>{f.score}/{f.total}</Text>{' '}
                            <Text type="secondary">{Math.round(f.quality * 100)}%</Text>
                          </Text>
                        ) : null}
                      </Space>
                    ) : f ? (
                      <SubmitChip kind="in_progress">решает</SubmitChip>
                    ) : (
                      <SubmitChip kind="none" title="Нет попытки от этого ученика (решение без входа в аккаунт сюда не попадает)">
                        не приступал
                      </SubmitChip>
                    )}
                    {b.session_id && (
                      <a href={buildStudentUrl(b.session_id)} target="_blank" rel="noreferrer">
                        открыть <ExportOutlined />
                      </a>
                    )}
                  </Space>
                );
              })}
            </Space>
          </Card>
        </>
      )}

      {/* Доска по неделям */}
      <Divider orientation="left" style={{ marginTop: 20 }}>{staged ? 'План по этапам' : 'План по неделям'}</Divider>

      {!weeksInfo.length ? (
        <EmptyState title="Укажите даты каникул" description="Сверху в «Авто-сборке» задайте диапазон каникул." />
      ) : (
        <Space direction="vertical" size={12} style={{ width: '100%' }}>
          {weeksInfo.map((w) => {
            const list = byWeek.get(w.week) || [];
            const wk = weekFact(list);
            return (
              <Card
                key={w.week}
                size="small"
                title={
                  <Space>
                    <Chip tone="blue" dot={false}>{w.name}</Chip>
                    <Text type="secondary">{w.label}</Text>
                    {wk.total > 0 && !factLoading && (
                      <Chip tone={wk.done === wk.total ? 'teal' : (wk.done || wk.inProgress ? 'amber' : 'neutral')}>
                        сдано {wk.done} из {wk.total}
                      </Chip>
                    )}
                  </Space>
                }
                extra={
                  <Space size={4}>
                    <Button size="small" icon={<PaperClipOutlined />} onClick={() => setWeekPicker(w.week)}>{w.stage ? 'Файл этапа' : 'Файл недели'}</Button>
                    <Button size="small" icon={<PlusOutlined />} onClick={() => setAddWeek(w.week)}>Добавить работу</Button>
                    <Button size="small" type="primary" ghost onClick={() => setPractice({ week: w.week })}>Подобрать задачи</Button>
                  </Space>
                }
                styles={{ body: { padding: 12 } }}
              >
                {list.length ? (
                  <Table size="small" rowKey="id" columns={itemColumns} dataSource={list} pagination={false} showHeader={false}
                    style={{ marginLeft: -12, marginRight: -12 }} />
                ) : (
                  <Text type="secondary">Пусто — добавьте работу или соберите по слабым темам.</Text>
                )}
                <WeekFiles
                  files={config.weekFiles?.[w.week] || []}
                  onRemove={(id) => removeWeekFile(w.week, id)}
                  onNote={(id, note) => setWeekFileNote(w.week, id, note)}
                />
              </Card>
            );
          })}

          {leftover.length > 0 && (
            <Card
              size="small"
              title={
                <Space>
                  <Text type="secondary">{staged ? 'Вне этапов' : 'Вне недель'}</Text>
                  {!factLoading && weekFact(leftover).total > 0 && (
                    <Chip tone="neutral">сдано {weekFact(leftover).done} из {weekFact(leftover).total}</Chip>
                  )}
                </Space>
              }
              styles={{ body: { padding: 0 } }}
            >
              <Table size="small" rowKey="id" columns={itemColumns} dataSource={leftover} pagination={false} showHeader={false} />
            </Card>
          )}
        </Space>
      )}

      {/* Дополнительное (творческое) задание вне недель */}
      <Divider orientation="left" style={{ marginTop: 24 }}>Дополнительное задание</Divider>
      <ExtraTaskEditor
        extra={extra}
        onSaveText={(text) => patchExtra({ text })}
        onPickFiles={() => setExtraPicker(true)}
        onRemoveFile={(id) => patchExtra({ files: (extra.files || []).filter((f) => f.id !== id) })}
        onFileNote={(id, note) => patchExtra({ files: (extra.files || []).map((f) => (f.id === id ? { ...f, note } : f)) })}
        onSaveLinks={(links) => patchExtra({ links })}
      />

      <MaterialPickerModal
        open={!!pickerItem}
        onClose={() => setPickerItem(null)}
        existingIds={(pickerItem?.params?.attachments || []).map((a) => a.id)}
        onPick={handlePickFiles}
      />

      <MaterialPickerModal
        open={weekPicker != null}
        onClose={() => setWeekPicker(null)}
        existingIds={(config.weekFiles?.[weekPicker] || []).map((a) => a.id)}
        onPick={handleWeekPickFiles}
      />

      <MaterialPickerModal
        open={extraPicker}
        onClose={() => setExtraPicker(false)}
        existingIds={(extra.files || []).map((a) => a.id)}
        onPick={handleExtraPickFiles}
      />

      <AddWorkModal
        open={addWeek != null}
        place={weeksInfo.find((w) => w.week === addWeek)?.name}
        topics={topics || []}
        subtopics={subtopics || []}
        onClose={() => setAddWeek(null)}
        onAdd={handleAddWork}
      />

      <PracticeModal
        open={!!practice} student={student} week={practice?.week} group={group} campaign={campaign} periods={weeksInfo}
        blocks={campaignBlocks} items={items} getProgram={ensureProgram}
        onClose={() => setPractice(null)} onDone={() => refreshItems()}
      />

      <WorkTasksDrawer
        target={tasksItem ? { item: tasksItem } : null} student={student} campaign={campaign}
        back={`/app/summer/${studentId}${campaignId ? `?campaign=${campaignId}` : ''}`}
        onClose={() => setTasksItem(null)} onChanged={() => refreshItems()}
      />

      <Drawer
        title={`Глазами ученика · ${student.name}`}
        open={preview}
        onClose={() => setPreview(false)}
        width={520}
      >
        <StudentPreview weeksInfo={weeksInfo} byWeek={byWeek} studentName={student?.name} weekFiles={config.weekFiles || {}} extra={extra} campaignBlocks={campaignBlocks} campaign={campaign} isDraft={isDraft} />
      </Drawer>

      <ShareMemoModal
        open={memoOpen}
        onClose={() => setMemoOpen(false)}
        student={student}
        program={program}
        weeksInfo={weeksInfo}
        byWeek={byWeek}
        campaignBlocks={campaignBlocks}
        doneSessions={doneSessions}
        onPrint={() => { setMemoOpen(false); setPrintOpen(true); }}
        onSaveConfig={async (patch) => {
          if (!program) return;
          const cfg = { ...(program.config || {}), ...patch };
          await api.updateStudyProgram(program.id, { config: cfg });
          setProgram((p) => ({ ...p, config: cfg }));
        }}
      />
    </div>
  );
}

// ─── Сводка выполнения по ученику (тот же язык, что в списке кампании) ───────
function StudentFactSummary({ fact, loading }) {
  if (!fact) return null;
  const dash = loading ? '…' : null;
  const activity = lastActivityLabel(fact.lastActivity);
  const pct = fact.works ? Math.round((fact.done / fact.works) * 100) : 0;

  if (!fact.works && !loading) {
    return (
      <Card size="small" style={{ marginBottom: 16 }}>
        <Text type="secondary" style={{ fontSize: 12 }}>
          Выполнение считается по выданным работам. В плане их пока нет — файлы, ссылки
          и устный счёт факта выполнения не оставляют.
        </Text>
      </Card>
    );
  }

  const cells = [
    { label: 'Сдано работ', value: dash ?? `${fact.done} из ${fact.works}`, color: '#52c41a' },
    ...(fact.inProgress > 0 ? [{ label: 'Решает сейчас', value: fact.inProgress, color: '#1677ff' }] : []),
    { label: 'Решаемость', value: dash ?? (fact.quality == null ? '—' : `${Math.round(fact.quality * 100)}%`) },
    { label: 'Активность', value: dash ?? (activity || '—') },
  ];

  return (
    <Card size="small" style={{ marginBottom: 16 }}>
      <Space size={32} wrap style={{ width: '100%' }}>
        {cells.map(({ label, value, color }) => (
          <span key={label}>
            <Text type="secondary" style={{ fontSize: 12 }}>{label}</Text><br />
            <Text strong style={{ fontSize: 20, color }}>{value}</Text>
          </span>
        ))}
        <span>
          <Text type="secondary" style={{ fontSize: 12 }}>Темп</Text><br />
          {loading ? <Text strong style={{ fontSize: 20 }}>…</Text> : (
            <Tooltip title={fact.expected == null
              ? 'Даты каникул не заданы — темп относительно плана не считается'
              : `Ожидалось к сегодня: ${fact.expected} из ${fact.works}`}
            >
              <span style={{ display: 'inline-block', marginTop: 4 }}>
                <Chip tone={PACE_TONE[fact.pace]}>
                  {PACE_LABEL[fact.pace]}{fact.behindBy > 0 ? ` на ${fact.behindBy}` : ''}
                </Chip>
              </span>
            </Tooltip>
          )}
        </span>
        <div style={{ flex: 1, minWidth: 200 }}>
          <Progress
            percent={pct}
            size="small"
            status={loading ? 'active' : (fact.pace === PACE.BEHIND ? 'exception' : (fact.done >= fact.works ? 'success' : 'normal'))}
            format={() => `${fact.done}/${fact.works} работ сдано`}
          />
        </div>
      </Space>
    </Card>
  );
}

// ─── Предпросмотр ученического вида (read-only, без зависимости от student-CSS) ───
function StudentPreview({ weeksInfo, byWeek, studentName, weekFiles = {}, extra, campaignBlocks = [], campaign = null, isDraft = false }) {
  const hasExtra = extra && (extra.text?.trim() || (extra.files || []).length || (extra.links || []).length);
  const due = dueRule(campaign);
  const instructions = campaign?.instructions?.trim() || '';
  if (!weeksInfo.length && !hasExtra && !campaignBlocks.length && !instructions) return <EmptyState title="Нет недель" />;
  return (
    <Space direction="vertical" size={12} style={{ width: '100%' }}>
      <Text type="secondary">
        {isDraft ? 'Так план будет выглядеть у ученика после выдачи.' : 'Так план выглядит у ученика.'}
      </Text>
      {due && <Alert type="info" message={due} />}
      {instructions && (
        <Card size="small" title="Что нужно сделать" style={{ borderColor: '#d3adf7' }}>
          <MathRenderer text={instructions} inline={false} />
        </Card>
      )}
      {campaignBlocks.map((b) => (
        <Card key={b.id} size="small" title={`📋 ${b.title || 'Общее задание'}`}
          extra={<Text type="secondary">{weeksInfo.find((w) => w.week === Number(b.week))?.name || 'на всё время'}</Text>}
          style={{ borderColor: '#d3adf7' }}>
          {b.description && <div style={{ marginBottom: 6 }}><MathRenderer text={b.description} inline={false} /></div>}
          {b.session_id && (
            <div style={{ marginBottom: 4 }}>
              <a href={buildStudentUrl(b.session_id)} target="_blank" rel="noreferrer">
                🔗 {b.work_title || 'Работа'}
              </a>
            </div>
          )}
          {b.url && (
            <div style={{ marginBottom: 4 }}>
              <a href={b.url} target="_blank" rel="noreferrer">↗ {b.url_label || b.url}</a>
            </div>
          )}
          {(b.files || []).map((f) => (
            <div key={f.id} style={{ marginTop: 4 }}>
              <a href={f.url} target="_blank" rel="noreferrer"><PaperClipOutlined /> {f.title || 'файл'}</a>
            </div>
          ))}
        </Card>
      ))}
      {weeksInfo.map((w) => {
        const list = byWeek.get(w.week) || [];
        const files = weekFiles[w.week] || [];
        return (
          <Card key={w.week} size="small" title={<>{w.name} · <Text type="secondary">{w.label}</Text></>}>
            {list.length ? (
              <List
                size="small"
                dataSource={list}
                renderItem={(it) => (
                  <List.Item actions={it.session ? [<a key="go" href={buildStudentUrl(it.session)} target="_blank" rel="noreferrer">Решать</a>] : []}>
                    <Space size={6}>
                      <Tag>{BLOCK_LABEL[it.block_type] || it.block_type}</Tag>
                      <Text>{withoutOwnName(it.title, studentName)}</Text>
                    </Space>
                  </List.Item>
                )}
              />
            ) : <Text type="secondary">{w.stage ? 'В этом этапе заданий нет' : 'На эту неделю заданий нет'}</Text>}
            {files.map((f) => (
              <div key={f.id} style={{ marginTop: 6 }}>
                <a href={f.url} target="_blank" rel="noreferrer"><PaperClipOutlined /> {f.title || 'файл'}</a>
                {f.note && <Text type="secondary" style={{ fontSize: 12, display: 'block' }}>{f.note}</Text>}
              </div>
            ))}
          </Card>
        );
      })}
      {hasExtra && (
        <Card size="small" title="✨ Дополнительное задание">
          {extra.text?.trim() && <div style={{ marginBottom: 8 }}><MathRenderer text={extra.text} inline={false} /></div>}
          {(extra.files || []).map((f) => (
            <div key={f.id} style={{ marginTop: 4 }}>
              <a href={f.url} target="_blank" rel="noreferrer"><PaperClipOutlined /> {f.title || 'файл'}</a>
              {f.note && <Text type="secondary" style={{ fontSize: 12, display: 'block' }}>{f.note}</Text>}
            </div>
          ))}
          {(extra.links || []).map((l, i) => (
            <div key={i} style={{ marginTop: 4 }}>
              <a href={l.url} target="_blank" rel="noreferrer"><ExportOutlined /> {l.label || l.url}</a>
            </div>
          ))}
        </Card>
      )}
    </Space>
  );
}

// ─── Файлы недели (учительский редактор) ───
function WeekFiles({ files, onRemove, onNote }) {
  if (!files.length) return null;
  return (
    <div style={{ marginTop: 8, borderTop: '1px dashed #eee', paddingTop: 8 }}>
      <Text type="secondary" style={{ fontSize: 12 }}><PaperClipOutlined /> Файлы для ученика</Text>
      <Space direction="vertical" size={6} style={{ width: '100%', marginTop: 6 }}>
        {files.map((f) => (
          <FileRow key={f.id} file={f} onRemove={() => onRemove(f.id)} onNote={(note) => onNote(f.id, note)} />
        ))}
      </Space>
    </div>
  );
}

// Строка файла с inline-пояснением (персист на blur).
function FileRow({ file, onRemove, onNote }) {
  const [note, setNote] = useState(file.note || '');
  useEffect(() => { setNote(file.note || ''); }, [file.note]);
  return (
    <Space size={6} align="start" style={{ width: '100%' }}>
      <a href={file.url} target="_blank" rel="noreferrer" style={{ whiteSpace: 'nowrap' }}>
        <PaperClipOutlined /> {file.title || 'файл'}
      </a>
      <Input
        size="small" placeholder="пояснение к файлу (необязательно)"
        value={note} onChange={(e) => setNote(e.target.value)} onBlur={() => onNote(note)}
        style={{ flex: 1, minWidth: 140 }}
      />
      <Tooltip title="Открепить"><DeleteOutlined style={{ color: '#bbb' }} onClick={onRemove} /></Tooltip>
    </Space>
  );
}

// ─── Редактор дополнительного (творческого) задания ───
function ExtraTaskEditor({ extra, onSaveText, onPickFiles, onRemoveFile, onFileNote, onSaveLinks }) {
  const [text, setText] = useState(extra.text || '');
  const [links, setLinks] = useState(extra.links || []);
  useEffect(() => { setText(extra.text || ''); }, [extra.text]);
  useEffect(() => { setLinks(extra.links || []); }, [extra.links]);

  const updateLink = (i, patch) => setLinks((ls) => ls.map((l, idx) => (idx === i ? { ...l, ...patch } : l)));
  const addLink = () => setLinks((ls) => [...ls, { url: '', label: '' }]);
  const removeLink = (i) => { const next = links.filter((_, idx) => idx !== i); setLinks(next); onSaveLinks(next); };

  return (
    <Card size="small">
      <Space direction="vertical" size={12} style={{ width: '100%' }}>
        <div onBlur={() => { if (text !== (extra.text || '')) onSaveText(text); }}>
          <Text type="secondary" style={{ fontSize: 12 }}>
            Необязательное задание (например, творческое или проектное). Появится у ученика отдельным блоком, если заполнено.
            Поддерживается Markdown: <Text code>[текст](https://…)</Text> — ссылка, <Text code>**жирный**</Text>, списки, формулы <Text code>$x^2$</Text>.
          </Text>
          <div style={{ marginTop: 6 }}>
            <LatexField
              mode="code" rows={4} value={text} onChange={(val) => setText(val)}
              placeholder="Текст задания. Markdown: ссылки на долги — [Тест по производной](https://…)"
            />
          </div>
          {text.trim() && (
            <div style={{ marginTop: 8, padding: '8px 10px', background: '#fafafa', border: '1px solid #f0f0f0', borderRadius: 6 }}>
              <Text type="secondary" style={{ fontSize: 11 }}>Предпросмотр:</Text>
              <div style={{ marginTop: 2 }}><MathRenderer text={text} inline={false} /></div>
            </div>
          )}
        </div>

        <div>
          <Space style={{ width: '100%', justifyContent: 'space-between' }}>
            <Text strong style={{ fontSize: 13 }}>Файлы</Text>
            <Button size="small" type="link" icon={<PaperClipOutlined />} onClick={onPickFiles} style={{ paddingLeft: 0 }}>
              Прикрепить
            </Button>
          </Space>
          {(extra.files || []).length ? (
            <Space direction="vertical" size={6} style={{ width: '100%', marginTop: 4 }}>
              {extra.files.map((f) => (
                <FileRow key={f.id} file={f} onRemove={() => onRemoveFile(f.id)} onNote={(note) => onFileNote(f.id, note)} />
              ))}
            </Space>
          ) : <Text type="secondary" style={{ fontSize: 12, display: 'block' }}>Файлы не прикреплены</Text>}
        </div>

        <div>
          <Space style={{ width: '100%', justifyContent: 'space-between' }}>
            <Text strong style={{ fontSize: 13 }}>Ссылки</Text>
            <Button size="small" type="link" icon={<PlusOutlined />} onClick={addLink} style={{ paddingLeft: 0 }}>
              Добавить ссылку
            </Button>
          </Space>
          {links.length ? (
            <Space direction="vertical" size={6} style={{ width: '100%', marginTop: 4 }}>
              {links.map((l, i) => (
                <Space key={i} size={6} style={{ width: '100%' }}>
                  <Input
                    size="small" placeholder="https://…" value={l.url}
                    onChange={(e) => updateLink(i, { url: e.target.value })} onBlur={() => onSaveLinks(links)}
                    style={{ flex: 1, minWidth: 160 }}
                  />
                  <Input
                    size="small" placeholder="подпись" value={l.label}
                    onChange={(e) => updateLink(i, { label: e.target.value })} onBlur={() => onSaveLinks(links)}
                    style={{ width: 160 }}
                  />
                  <Tooltip title="Удалить"><DeleteOutlined style={{ color: '#bbb' }} onClick={() => removeLink(i)} /></Tooltip>
                </Space>
              ))}
            </Space>
          ) : <Text type="secondary" style={{ fontSize: 12, display: 'block' }}>Ссылки не добавлены</Text>}
        </div>
      </Space>
    </Card>
  );
}

// ─── Модал «Памятка ученику» (страница со ссылками + прогресс + напутствие) ───
function ShareMemoModal({ open, onClose, student, program, weeksInfo, byWeek, campaignBlocks = [], doneSessions, onSaveConfig, onPrint }) {
  const { message } = App.useApp();
  const [intro, setIntro] = useState('');
  const [printNote, setPrintNote] = useState('');
  useEffect(() => {
    if (open) {
      setIntro(program?.config?.intro || '');
      setPrintNote(program?.config?.printNote || '');
    }
  }, [open, program]);

  const studentName = student?.name || '';
  const period = useMemo(() => {
    if (!weeksInfo.length) return '';
    const fmt = (d) => d.toLocaleDateString('ru', { day: 'numeric', month: 'long' });
    return `${fmt(weeksInfo[0].from)} – ${fmt(weeksInfo[weeksInfo.length - 1].to)}`;
  }, [weeksInfo]);

  const { total, done } = useMemo(() => {
    const all = [...byWeek.values()].flat().filter((i) => i.session);
    return { total: all.length, done: all.filter((i) => doneSessions.has(i.session)).length };
  }, [byWeek, doneSessions]);
  const pct = total ? Math.round((done / total) * 100) : 0;

  const buildText = () => {
    const lines = [];
    if (intro.trim()) lines.push(intro.trim(), '');
    lines.push(`Каникулярное задание — ${studentName}`);
    if (period) lines.push(period);
    lines.push('');
    // Общее задание класса — в своём этапе, без периода — сверху.
    const shared = blocksByPeriod(campaignBlocks.filter((b) => b.session_id), weeksInfo);
    const sharedLine = (b) => `• ${b.title || b.work_title || 'Общее задание'}: ${buildStudentUrl(b.session_id)}`;
    if (shared.top.length) lines.push('📋 Общее задание', ...shared.top.map(sharedLine), '');
    for (const w of weeksInfo) {
      const list = byWeek.get(w.week) || [];
      const common = shared.byWeek.get(w.week) || [];
      if (!list.length && !common.length) continue;
      lines.push(`📅 ${w.name} · ${w.label}`, ...common.map(sharedLine));
      for (const it of list) lines.push(it.session ? `• ${it.title}: ${buildStudentUrl(it.session)}` : `• ${it.title}`);
      lines.push('');
    }
    return lines.join('\n').trim();
  };

  // Сохранить тексты, если они изменились (чтобы не писать лишний раз в БД).
  const persist = async () => {
    if (intro !== (program?.config?.intro || '') || printNote !== (program?.config?.printNote || '')) {
      await onSaveConfig?.({ intro, printNote });
    }
  };

  const handleCopy = async () => {
    await persist();
    try { await navigator.clipboard.writeText(buildText()); message.success('Скопировано — вставьте в сообщение ученику'); }
    catch { message.error('Не удалось скопировать'); }
  };

  // Открыть полноэкранный красивый вид для печати/PDF (сначала сохранив тексты).
  const handleOpenPrint = async () => {
    await persist();
    onPrint?.();
  };

  // Закрытие модалки (крестик/«Отмена»/клик вне) — тоже сохраняем, чтобы текст не пропал.
  const handleClose = async () => {
    await persist();
    onClose?.();
  };

  return (
    <Modal
      open={open} onCancel={handleClose} width={640}
      title={`Памятка ученику · ${studentName}`}
      footer={[
        <Button key="copy" icon={<CopyOutlined />} onClick={handleCopy}>Скопировать текст</Button>,
        <Button key="print" type="primary" icon={<PrinterOutlined />} onClick={handleOpenPrint}>Красивый PDF / печать</Button>,
      ]}
    >
      <Space direction="vertical" size={12} style={{ width: '100%' }}>
        <div>
          <Text type="secondary" style={{ fontSize: 12 }}>Напутствие (попадёт в начало):</Text>
          <Input.TextArea
            rows={3} value={intro} onChange={(e) => setIntro(e.target.value)}
            placeholder="Например: Привет! Вот задание на каникулы — делай по чуть-чуть каждую неделю 💪"
          />
        </div>
        <div>
          <Text type="secondary" style={{ fontSize: 12 }}>Текст в памятке (под напутствием, в PDF):</Text>
          <Input.TextArea
            rows={3} value={printNote} onChange={(e) => setPrintNote(e.target.value)}
            placeholder="Например: как сдавать работу, дедлайны, что делать при трудностях…"
          />
        </div>
        <div>
          <Text type="secondary" style={{ fontSize: 12 }}>Выполнено {done} из {total}</Text>
          <Progress percent={pct} size="small" />
        </div>
        <div style={{ maxHeight: 340, overflowY: 'auto' }}>
          {weeksInfo.map((w) => {
            const list = byWeek.get(w.week) || [];
            if (!list.length) return null;
            return (
              <div key={w.week} style={{ marginBottom: 10 }}>
                <Text strong>{w.name}</Text> <Text type="secondary">· {w.label}</Text>
                <ul style={{ margin: '4px 0', paddingLeft: 20 }}>
                  {list.map((it) => (
                    <li key={it.id} style={{ margin: '2px 0' }}>
                      {it.session && doneSessions.has(it.session) ? '✅ ' : ''}{it.title}
                      {it.session && <> — <a href={buildStudentUrl(it.session)} target="_blank" rel="noreferrer">ссылка</a></>}
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      </Space>
    </Modal>
  );
}

// ─── Модал «Добавить работу» ───
// Простой генератор тренажёров (в основном под устный счёт): каскад
// Контекст → Тема → Подтема + сложность. Для предметных работ — полноценные рабочие листы.
function AddWorkModal({ open, place, topics, subtopics, onClose, onAdd }) {
  const [mode, setMode] = useState('existing');
  const [works, setWorks] = useState([]);
  const [loadingWorks, setLoadingWorks] = useState(false);
  const [workId, setWorkId] = useState(null);
  // Каскад генерации:
  const [context, setContext] = useState(null);
  const [topicId, setTopicId] = useState(null);
  const [subtopicId, setSubtopicId] = useState(null);
  const [difficulty, setDifficulty] = useState(null);
  const [count, setCount] = useState(10);
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setMode('existing'); setWorkId(null);
    setContext(null); setTopicId(null); setSubtopicId(null); setDifficulty(null);
    setCount(10); setTitle('');
    setLoadingWorks(true);
    api.getWorks().then((w) => setWorks(w)).catch(() => setWorks([])).finally(() => setLoadingWorks(false));
  }, [open]);

  // Контексты — уникальные exam_type из тем.
  const contextOpts = useMemo(() => {
    const set = new Set((topics || []).map((t) => t.exam_type).filter(Boolean));
    return [...set].map((c) => ({ value: c, label: CONTEXT_LABELS[c] || c }));
  }, [topics]);

  // Темы выбранного контекста.
  const topicOpts = useMemo(() => (topics || [])
    .filter((t) => !context || t.exam_type === context)
    .map((t) => ({ value: t.id, label: topicOptionLabel(t) })),
  [topics, context]);

  // Подтемы выбранной темы.
  const subtopicOpts = useMemo(() => (subtopics || [])
    .filter((s) => topicId && s.topic === topicId)
    .map((s) => ({ value: s.id, label: s.name })),
  [subtopics, topicId]);

  const topicById = useMemo(() => new Map((topics || []).map((t) => [t.id, t])), [topics]);

  const confirm = async () => {
    setBusy(true);
    try {
      if (mode === 'existing') {
        const work = works.find((w) => w.id === workId);
        if (!work) return;
        await onAdd({ mode: 'existing', work });
      } else {
        const t = topicById.get(topicId);
        const finalTitle = title.trim()
          || (t ? (topicOptionLabel(t)) : (CONTEXT_LABELS[context] || 'Работа'));
        const filters = {
          exam_type: context || undefined,
          topic: topicId || undefined,
          subtopic: subtopicId || undefined,
          difficulty: difficulty || undefined,
        };
        await onAdd({ mode: 'generate', filters, count, title: finalTitle });
      }
    } finally {
      setBusy(false);
    }
  };

  const canConfirm = mode === 'existing' ? !!workId : !!context;

  return (
    <Modal
      open={open}
      onCancel={onClose}
      onOk={confirm}
      okText="Добавить"
      okButtonProps={{ disabled: !canConfirm, loading: busy }}
      title={place ? `Добавить работу · ${place}` : 'Добавить работу'}
    >
      <Radio.Group value={mode} onChange={(e) => setMode(e.target.value)} style={{ marginBottom: 16 }}>
        <Radio.Button value="existing">Выбрать существующую</Radio.Button>
        <Radio.Button value="generate">Сгенерировать из банка</Radio.Button>
      </Radio.Group>

      {mode === 'existing' ? (
        <Select
          showSearch optionFilterProp="label"
          style={{ width: '100%' }}
          placeholder="Выберите работу"
          loading={loadingWorks}
          value={workId}
          onChange={setWorkId}
          options={works.map((w) => ({ value: w.id, label: w.title || w.id }))}
        />
      ) : (
        <Space direction="vertical" style={{ width: '100%' }} size={10}>
          <div>
            <Text type="secondary" style={{ fontSize: 12 }}>Контекст:</Text>
            <Select
              style={{ width: '100%', marginTop: 4 }}
              placeholder="Выберите контекст"
              value={context}
              onChange={(v) => { setContext(v); setTopicId(null); setSubtopicId(null); }}
              options={contextOpts}
            />
          </div>
          <div>
            <Text type="secondary" style={{ fontSize: 12 }}>Тема (необязательно):</Text>
            <Select
              showSearch optionFilterProp="label" allowClear
              style={{ width: '100%', marginTop: 4 }}
              placeholder="Любая тема контекста"
              disabled={!context}
              value={topicId}
              onChange={(v) => { setTopicId(v); setSubtopicId(null); }}
              options={topicOpts}
              {...TOPIC_SELECT}
            />
          </div>
          <div>
            <Text type="secondary" style={{ fontSize: 12 }}>Подтема (необязательно):</Text>
            <Select
              showSearch optionFilterProp="label" allowClear
              style={{ width: '100%', marginTop: 4 }}
              placeholder={topicId ? 'Любая подтема темы' : 'Сначала выберите тему'}
              disabled={!topicId || !subtopicOpts.length}
              value={subtopicId}
              onChange={setSubtopicId}
              options={subtopicOpts}
              {...TOPIC_SELECT}
            />
          </div>
          <Space size={16} wrap>
            <Space size={6}>
              <Text type="secondary" style={{ fontSize: 12 }}>Сложность:</Text>
              <Select
                allowClear size="small" style={{ width: 130 }} placeholder="Любая"
                value={difficulty} onChange={setDifficulty} options={DIFFICULTY_OPTS}
              />
            </Space>
            <Space size={6}>
              <Text type="secondary" style={{ fontSize: 12 }}>Задач:</Text>
              <InputNumber min={1} max={40} size="small" value={count} onChange={(v) => setCount(v || 10)} style={{ width: 70 }} />
            </Space>
          </Space>
          <Input size="small" placeholder="Название (необязательно)" value={title}
            onChange={(e) => setTitle(e.target.value)} />
          <Text type="secondary" style={{ fontSize: 12 }}>
            Задачи берутся из существующего банка — новые в базе не создаются. Это простой
            генератор тренажёров (например, устный счёт); предметные работы удобнее собирать
            через «Рабочие листы».
          </Text>
        </Space>
      )}
    </Modal>
  );
}

function BlockRow({ label, hint, checked, onToggle, children }) {
  return (
    <div>
      <Space align="start" style={{ width: '100%', justifyContent: 'space-between' }}>
        <div>
          <Text strong>{label}</Text>
          {hint && <div><Text type="secondary" style={{ fontSize: 12 }}>{hint}</Text></div>}
        </div>
        <Switch checked={checked} onChange={onToggle} />
      </Space>
      {checked && children && <div style={{ marginTop: 8 }}>{children}</div>}
    </div>
  );
}

function NumPair({ a, aLabel, b, bLabel, onA, onB }) {
  return (
    <Space size={16} wrap>
      <Space size={6}>
        <InputNumber min={1} max={20} size="small" value={a} onChange={onA} style={{ width: 64 }} />
        <Text type="secondary" style={{ fontSize: 12 }}>{aLabel}</Text>
      </Space>
      <Space size={6}>
        <InputNumber min={1} max={20} size="small" value={b} onChange={onB} style={{ width: 64 }} />
        <Text type="secondary" style={{ fontSize: 12 }}>{bLabel}</Text>
      </Space>
    </Space>
  );
}
