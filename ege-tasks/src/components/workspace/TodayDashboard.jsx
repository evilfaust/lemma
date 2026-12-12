import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { App, Checkbox, Spin } from 'antd';
import {
  BankOutlined, BulbOutlined, CalendarOutlined, CheckOutlined, CheckSquareOutlined, ClockCircleOutlined,
  EditOutlined, FileTextOutlined, InboxOutlined, PlusOutlined, PushpinFilled, ToolOutlined,
  WarningOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import 'dayjs/locale/ru';
import { api } from '../../shared/services/pocketbase';
import { useAuth } from '../../contexts/AuthContext';
import { Chip, groupHex, lessonHex, SectionCard } from './ui';
import { lessonStart, lessonStartEnd, lessonProgress } from './lessonTime';
import { KIND_COLORS } from '../../shared/services/pb/schoolEvents';
import WeekNavigator from './today/WeekNavigator';
import NowHero from './today/NowHero';
import VacationCampaignsCard from './today/VacationCampaignsCard';
import KpiCluster from './today/KpiCluster';
import useAssignmentAttention from './today/useAssignmentAttention';
import { assignmentDeadlineTime, assignmentNeedsAttention, assignmentPath } from '../../utils/assignmentAttention';
import { studentWorkTitle } from '../../utils/studentWorkTitle';
import LessonSheet from './calendar/LessonSheet';
import LessonModal from './calendar/LessonModal';
import CreateEventModal from './calendar/CreateEventModal';
import QuickAddFab from './calendar/QuickAddFab';
import QuickCaptureSheet from './calendar/QuickCaptureSheet';
import { saveLesson } from './calendar/lessonActions';
import useIsMobile from '../../hooks/useIsMobile';
import { materialVisible, resolveHomework, studentFacing } from '../../utils/homework';
import useSwipe from '../../hooks/useSwipe';
import './today/today.css';

dayjs.locale('ru');

const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const WD_SHORT = ['ВС', 'ПН', 'ВТ', 'СР', 'ЧТ', 'ПТ', 'СБ'];

function plural(n, one, few, many) {
  const m10 = n % 10; const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20)) return few;
  return many;
}

function greeting() {
  const h = new Date().getHours();
  if (h < 6) return 'Доброй ночи';
  if (h < 12) return 'Доброе утро';
  if (h < 18) return 'Добрый день';
  return 'Добрый вечер';
}

function AssignmentAttentionList({ assignments, attention }) {
  if (assignments.loading) return <div className="ws-card__empty"><Spin size="small" /></div>;
  if (assignments.error) return <div className="ws-card__empty">Не удалось загрузить выдачи.</div>;
  if (!attention.length) return <div className="ws-card__empty">Все выданные работы под контролем.</div>;

  return attention.map((session) => {
    const progress = assignments.progress?.get(session.id);
    const reason = !progress ? 'Сводка пока недоступна'
      : progress.expected ? `Не сдали ${progress.missing} из ${progress.expected}`
      : `Посмотреть итоги · сдано попыток: ${progress.submittedAttempts}`;
    return (
      <Link key={session.id} className="td-att" to={assignmentPath(session.id)}>
        <span className="td-att__bar" style={{ background: progress?.expected ? 'var(--c-rose)' : 'var(--c-amber)' }} />
        <div className="td-att__main">
          <div className="td-att__toprow">
            <span className="td-att__title">{studentWorkTitle(session, 'Работа')}</span>
          </div>
          <div className="td-att__sub">{reason} · срок {dayjs(assignmentDeadlineTime(session.deadline)).format('DD.MM HH:mm')}</div>
        </div>
        <span aria-hidden="true">→</span>
      </Link>
    );
  });
}

const lessonTopic = (l) => l.expand?.ktp_entry?.title || '';
const matCount = (l) => (Array.isArray(l.materials) ? l.materials.length : 0);

// Пункты урока, которые видят ученики (v3.9.293): то же правило, что у хука
// /api/lessons/my. По ним считаются значки ДЗ в строке урока.
const studentItems = (l) => {
  const g = l.expand?.group;
  if (!studentFacing(g) || l.hidden_from_students) return [];
  return (l.materials || []).filter((m) => materialVisible(m, g.kind === 'course'));
};
const HW_DAYS_BACK = 45; // ДЗ «к след.» к урокам недели ищем на уроках за полтора месяца

export default function TodayDashboard() {
  const navigate = useNavigate();
  const { message } = App.useApp();
  const { teacher, canEdit } = useAuth();
  const isMobile = useIsMobile();

  const [nowTick, setNowTick] = useState(() => Date.now());
  const [weekStart, setWeekStart] = useState(() => dayjs().startOf('week'));
  const [selectedDate, setSelectedDate] = useState(() => dayjs());
  const [weekLessons, setWeekLessons] = useState([]);
  const [hwLessons, setHwLessons] = useState([]); // неделя + полтора месяца до неё — для ДЗ
  const [thisWeekLessons, setThisWeekLessons] = useState([]);
  const [assignmentRefresh, setAssignmentRefresh] = useState(0);
  const assignments = useAssignmentAttention(assignmentRefresh);
  const attentionRef = useRef(null);
  const [notes, setNotes] = useState([]);
  const [todos, setTodos] = useState([]);
  const [schoolEvents, setSchoolEvents] = useState([]);
  const [loading, setLoading] = useState(true);

  // Уроки и быстрый ввод прямо с дашборда — без ухода в календарь.
  const [sheetLesson, setSheetLesson] = useState(null);  // карточка урока
  const [createDay, setCreateDay] = useState(null);      // CreateEventModal (урок на день)
  const [capture, setCapture] = useState(null);          // 'todo' | 'idea'
  const [editing, setEditing] = useState(null);          // LessonModal
  const [savingLesson, setSavingLesson] = useState(false);
  const [groups, setGroups] = useState([]);
  const [works, setWorks] = useState([]);
  const worksLoaded = useRef(false);

  const now = useMemo(() => new Date(nowTick), [nowTick]);
  const today = useMemo(() => dayjs(nowTick), [nowTick]);
  const currentWeekStart = useMemo(() => today.startOf('week'), [today]);

  // Тик «текущего времени» — раз в минуту обновляет hero/прогресс.
  useEffect(() => {
    const id = setInterval(() => setNowTick(Date.now()), 60 * 1000);
    return () => clearInterval(id);
  }, []);

  // Заметки и дела.
  useEffect(() => {
    Promise.all([
      api.getNotes().catch(() => []),
      api.getTodos().catch(() => []),
    ]).then(([n, t]) => { setNotes(n); setTodos(t); });
  }, []);

  // Уроки видимой недели (+ снимок текущей недели для KPI/бэклога).
  const loadWeek = useCallback(async (ws) => {
    setLoading(true);
    try {
      const from = ws.startOf('day').toISOString();
      const to = ws.add(6, 'day').endOf('day').toISOString();
      const [all, se] = await Promise.all([
        // Один запрос и на неделю, и на ДЗ «к след.», заданное раньше неё.
        api.getLessons({ from: ws.subtract(HW_DAYS_BACK, 'day').startOf('day').toISOString(), to }),
        api.getSchoolEvents({ from, to }).catch(() => []),
      ]);
      const l = all.filter((x) => !dayjs(x.date_plan).isBefore(ws.startOf('day')));
      setHwLessons(all);
      setWeekLessons(l);
      setSchoolEvents(se);
      if (ws.isSame(dayjs().startOf('week'), 'day')) setThisWeekLessons(l);
    } catch {
      message.error('Не удалось загрузить расписание');
    } finally {
      setLoading(false);
    }
  }, [message]);

  useEffect(() => { loadWeek(weekStart); }, [weekStart, loadWeek]);

  const hw = useMemo(() => resolveHomework(hwLessons, studentItems), [hwLessons]);

  // Классы — для выбора в формах; работы (тяжелее) — только когда открыли форму урока.
  useEffect(() => { api.getTeachingGroups().then(setGroups).catch(() => {}); }, []);
  const ensureWorks = useCallback(() => {
    if (worksLoaded.current) return;
    worksLoaded.current = true;
    api.getWorks().then(setWorks).catch(() => { worksLoaded.current = false; });
  }, []);

  // Школьные мероприятия выбранного дня: многодневное (каникулы) показывается
  // в каждый день диапазона, поэтому сравниваем не дату начала, а вхождение.
  const daySchoolEvents = useMemo(() => schoolEvents.filter((e) => {
    const start = dayjs(e.date_start).startOf('day');
    const end = dayjs(e.date_end || e.date_start).endOf('day');
    return !selectedDate.isBefore(start) && !selectedDate.isAfter(end);
  }), [schoolEvents, selectedDate]);

  // ── Производные ──
  const countByDay = useMemo(() => {
    const m = new Map();
    for (const l of weekLessons) {
      const k = dayjs(l.date_plan).format('YYYY-MM-DD');
      m.set(k, (m.get(k) || 0) + 1);
    }
    return m;
  }, [weekLessons]);

  const isSelectedToday = selectedDate.isSame(today, 'day');

  const selectedLessons = useMemo(
    () => weekLessons
      .filter((l) => dayjs(l.date_plan).isSame(selectedDate, 'day'))
      .sort((a, b) => lessonStart(a) - lessonStart(b)),
    [weekLessons, selectedDate],
  );

  // Hero: текущий (live) или ближайший предстоящий урок сегодня.
  const hero = useMemo(() => {
    if (!isSelectedToday) return null;
    const active = (l) => l.status !== 'done' && l.status !== 'cancelled';
    const live = selectedLessons.find((l) => {
      if (!active(l)) return false;
      const { start, end } = lessonStartEnd(l);
      return start <= now && now < end;
    });
    const next = !live && selectedLessons.find((l) => active(l) && lessonStartEnd(l).start > now);
    const l = live || next;
    if (!l) return null;
    const { start, end } = lessonStartEnd(l);
    return {
      lesson: l,
      data: {
        live: !!live,
        startStr: dayjs(start).format('HH:mm'),
        endStr: dayjs(end).format('HH:mm'),
        groupName: l.expand?.group?.name || '',
        groupColor: lessonHex(l).base,
        subject: l.title,
        topic: lessonTopic(l),
        mats: matCount(l),
        progressPct: Math.max(0, Math.min(100, Math.round(lessonProgress(l, now) * 100))),
      },
    };
  }, [isSelectedToday, selectedLessons, now]);

  const todayLessonsCount = useMemo(
    () => thisWeekLessons.filter((l) => dayjs(l.date_plan).isSame(today, 'day')).length,
    [thisWeekLessons, today],
  );

  // Будущие уроки текущей недели без материалов.
  const prepBacklog = useMemo(() => {
    const startOfToday = today.startOf('day');
    return thisWeekLessons
      .filter((l) => matCount(l) === 0 && l.status !== 'cancelled' && dayjs(l.date_plan).isAfter(startOfToday))
      .sort((a, b) => new Date(a.date_plan) - new Date(b.date_plan))
      .slice(0, 5);
  }, [thisWeekLessons, today]);

  const deadlineHorizon = today.add(14, 'day').valueOf();
  const upcomingCount = assignments.sessions.filter((s) => {
    const deadline = assignmentDeadlineTime(s.deadline);
    return s.is_open !== false && deadline > nowTick && deadline <= deadlineHorizon;
  }).length;
  const attention = assignments.sessions.filter((s) =>
    assignmentNeedsAttention(s, assignments.progress?.get(s.id), nowTick));

  const dashboardNotes = useMemo(
    () => notes
      .filter((n) => !n.is_archived && (n.is_pinned || n.is_inbox))
      .sort((a, b) => (b.is_pinned - a.is_pinned) || (new Date(b.updated) - new Date(a.updated)))
      .slice(0, 6),
    [notes],
  );

  // Дела на сегодня и просроченные (открытые, со сроком ≤ конца дня).
  const todayTodos = useMemo(
    () => todos
      .filter((t) => !t.done && t.due_date && dayjs(t.due_date).isBefore(today.endOf('day')))
      .sort((a, b) => new Date(a.due_date) - new Date(b.due_date))
      .slice(0, 6),
    [todos, today],
  );

  // Отметить дело сделанным прямо с дашборда (с учётом повтора).
  const completeTodo = async (t) => {
    setTodos((prev) => prev.map((x) => (x.id === t.id ? { ...x, done: true } : x)));
    try {
      const { updated, next } = await api.completeTodo(t);
      setTodos((prev) => {
        let list = prev.map((x) => (x.id === t.id ? updated : x));
        if (next) list = [next, ...list];
        return list;
      });
    } catch {
      setTodos((prev) => prev.map((x) => (x.id === t.id ? { ...x, done: false } : x)));
      message.error('Не удалось сохранить');
    }
  };

  const inboxCount = useMemo(
    () => notes.filter((n) => n.is_inbox && !n.is_archived).length,
    [notes],
  );

  // ── Действия ──
  const openNote = useCallback(async (l) => {
    try {
      const note = await api.getOrCreateLessonNote(l);
      navigate(`/app/notes?note=${note.id}`);
    } catch { message.error('Не удалось открыть заметку'); }
  }, [navigate, message]);

  // Подменить урок во всех списках дашборда (после правки в карточке урока).
  const patchLesson = useCallback((updated) => {
    const put = (p) => p.map((x) => (x.id === updated.id ? { ...x, ...updated } : x));
    setWeekLessons(put);
    setThisWeekLessons(put);
    setSheetLesson((prev) => (prev?.id === updated.id ? { ...prev, ...updated } : prev));
  }, []);

  const finishLesson = useCallback(async (l) => {
    try {
      await api.updateLesson(l.id, { status: 'done' });
      patchLesson({ ...l, status: 'done' });
      message.success('Урок отмечен проведённым');
    } catch { message.error('Не удалось обновить урок'); }
  }, [message, patchLesson]);

  const openCreate = useCallback((d) => {
    ensureWorks();
    setCreateDay(d.toDate());
  }, [ensureWorks]);

  const handleSaveLesson = async (data) => {
    setSavingLesson(true);
    try {
      await saveLesson(editing?.id, data);
      setEditing(null);
      loadWeek(weekStart);
    } catch {
      message.error('Не удалось сохранить урок');
    } finally {
      setSavingLesson(false);
    }
  };

  const handleDeleteLesson = async () => {
    if (!editing?.id) return;
    try {
      await api.deleteLesson(editing.id);
      setEditing(null);
      loadWeek(weekStart);
    } catch { message.error('Не удалось удалить урок'); }
  };

  const onCaptured = useCallback((kind, rec) => {
    if (kind === 'todo') setTodos((p) => [rec, ...p]);
    else setNotes((p) => [rec, ...p]);
  }, []);

  const goToWeek = useCallback((ws) => {
    setWeekStart(ws);
    const t = dayjs();
    setSelectedDate(t.startOf('week').isSame(ws, 'day') ? t : ws);
  }, []);

  const selectDay = useCallback((d) => {
    setSelectedDate(d);
    if (!d.startOf('week').isSame(weekStart, 'day')) setWeekStart(d.startOf('week'));
  }, [weekStart]);

  // Свайп по расписанию листает дни.
  const scheduleSwipe = useSwipe({
    onLeft: () => selectDay(selectedDate.add(1, 'day')),
    onRight: () => selectDay(selectedDate.subtract(1, 'day')),
  });

  if (loading && !weekLessons.length) {
    return <div style={{ textAlign: 'center', padding: 64 }}><Spin size="large" /></div>;
  }

  const firstName = teacher?.name ? teacher.name.split(' ')[0] : '';
  const summaryLine = [
    `${todayLessonsCount} ${plural(todayLessonsCount, 'урок', 'урока', 'уроков')} сегодня`,
    assignments.loading || assignments.error ? null
      : `${upcomingCount} ${plural(upcomingCount, 'дедлайн', 'дедлайна', 'дедлайнов')} на 2 недели`,
    `${inboxCount} ${plural(inboxCount, 'заметка', 'заметки', 'заметок')} в инбоксе`,
  ].filter(Boolean).join(' · ');

  const assignmentCount = (count) => assignments.loading || assignments.error ? '—' : count;
  const kpis = [
    { key: 'lessons', label: 'Уроков сегодня', value: todayLessonsCount, tone: 'blue', icon: <ClockCircleOutlined />, onClick: () => navigate('/app/calendar') },
    { key: 'prep', label: 'К подготовке', value: prepBacklog.length, tone: 'amber', tag: 'неделя', alert: prepBacklog.length > 0, icon: <ToolOutlined />, onClick: () => navigate('/app/ktp') },
    { key: 'deadlines', label: 'Ближайших дедлайнов', value: assignmentCount(upcomingCount), tone: 'violet', tag: '2 нед.', icon: <CalendarOutlined />, onClick: () => navigate('/app/calendar') },
    { key: 'attention', label: 'Требуют внимания', value: assignmentCount(attention.length), tone: 'rose', alert: attention.length > 0, icon: <WarningOutlined />, onClick: () => attentionRef.current?.focus() },
  ];

  const scheduleTitle = isSelectedToday ? 'Расписание на сегодня' : `Расписание · ${cap(selectedDate.format('dddd, D MMMM'))}`;
  const doneToday = selectedLessons.filter((l) => l.status === 'done').length;

  return (
    <div className="td-page">
      {/* Шапка + навигатор недели */}
      <div className="td-head">
        <div>
          <div className="td-head__eyebrow">{cap(today.format('dddd, D MMMM'))}</div>
          <h1 className="td-head__title">{greeting()}{firstName ? `, ${firstName}` : ''}</h1>
          <div className="td-head__sub">{summaryLine}</div>
        </div>
        <WeekNavigator
          weekStart={weekStart}
          selectedDate={selectedDate}
          today={today}
          countByDay={countByDay}
          onPrev={() => goToWeek(weekStart.subtract(7, 'day'))}
          onNext={() => goToWeek(weekStart.add(7, 'day'))}
          onSelectDay={selectDay}
        />
      </div>

      {/* Hero + KPI */}
      <div className="td-hero-row">
        {hero ? (
          <NowHero
            data={hero.data}
            onAttendance={() => setSheetLesson(hero.lesson)}
            onMaterials={() => setSheetLesson(hero.lesson)}
            onNote={() => openNote(hero.lesson)}
            onFinish={() => finishLesson(hero.lesson)}
          />
        ) : (
          <div className="td-hero">
            <div className="td-hero__glow" />
            <div className="td-hero__inner">
              <div className="td-hero__top">
                <span className="td-hero__pulse" style={{ background: '#9FB4FF', boxShadow: 'none', animation: 'none' }} />
                <span className="td-hero__eyebrow">{isSelectedToday ? 'На сегодня' : cap(selectedDate.format('dddd, D MMMM'))}</span>
              </div>
              <div className="td-hero__topic" style={{ marginBottom: 6 }}>
                {isSelectedToday ? 'Уроков на сегодня больше нет' : 'Уроков не запланировано'}
              </div>
              <div className="td-hero__subject" style={{ color: '#9FB4FF' }}>
                Свободное окно — можно подготовить материалы к будущим урокам.
              </div>
            </div>
          </div>
        )}
        <KpiCluster items={kpis} />
      </div>

      {/* Двухколоночная сетка */}
      <div className="td-cols">
        {/* Левая колонка */}
        <div className="td-col">
          <SectionCard
            icon={<ClockCircleOutlined />}
            iconColor="var(--accent)"
            title={scheduleTitle}
            meta={selectedLessons.length ? `${selectedLessons.length} ${plural(selectedLessons.length, 'урок', 'урока', 'уроков')}${doneToday ? ` · ${doneToday} проведён` : ''}` : null}
            actionLabel={canEdit ? '+ Урок' : null}
            onAction={() => openCreate(selectedDate)}
          >
            <div {...scheduleSwipe}>
            {daySchoolEvents.length > 0 && (
              <div className="td-school">
                {daySchoolEvents.map((e) => {
                  const hex = groupHex(e.color || KIND_COLORS[e.kind] || 'slate');
                  return (
                    <span key={e.id} className="td-school__item"
                      style={{ color: hex.ink, background: hex.soft, borderColor: hex.base }}>
                      <BankOutlined /> {e.title}
                    </span>
                  );
                })}
              </div>
            )}
            {selectedLessons.length ? selectedLessons.map((l, i) => {
              const last = i === selectedLessons.length - 1;
              const { start, end } = lessonStartEnd(l);
              const live = isSelectedToday && l.status !== 'done' && l.status !== 'cancelled' && start <= now && now < end;
              const status = l.status === 'done' ? 'done' : live ? 'now' : (l.status || 'planned');
              const tone = status === 'done' ? 'teal' : status === 'now' ? 'blue' : 'neutral';
              const dotColor = status === 'done' ? '#0D9488' : status === 'now' ? '#2B4BFF' : '#9AA0AC';
              const dotRing = status === 'done' ? '#D1FAE5' : status === 'now' ? '#E7ECFF' : '#F3F4F6';
              const ghex = lessonHex(l);
              const mats = matCount(l);
              const needPrep = mats === 0 && status !== 'done';
              return (
                <div key={l.id} className={`td-lesson${live ? ' td-lesson--now' : ''}`} onClick={() => setSheetLesson(l)}>
                  <div className="td-lesson__time">
                    <div className="td-lesson__start">{dayjs(start).format('HH:mm')}</div>
                    <div className="td-lesson__end">{dayjs(end).format('HH:mm')}</div>
                  </div>
                  <div className="td-lesson__rail">
                    <span className="td-lesson__dot" style={{ background: dotColor, boxShadow: `0 0 0 3px ${dotRing}` }} />
                    {!last && <span className="td-lesson__line" />}
                  </div>
                  <div className="td-lesson__main">
                    <div className="td-lesson__titlerow">
                      <span className="td-lesson__subject">{l.title}</span>
                      {l.expand?.group?.name && (
                        <span className="lemma-chip" style={{ color: ghex.base, background: ghex.soft }}>{l.expand.group.name}</span>
                      )}
                    </div>
                    {lessonTopic(l) && <div className="td-lesson__topic">{lessonTopic(l)}</div>}
                    <div className="td-lesson__metarow">
                      <Chip tone={tone} dot>{status === 'now' ? 'идёт сейчас' : status === 'done' ? 'проведён' : 'запланирован'}</Chip>
                      {/* Урок коллеги: я здесь второй учитель, а не ведущий */}
                      {teacher?.id && l.owner && l.owner !== teacher.id && (
                        <span className="td-minichip" title="Вы второй учитель на этом уроке">
                          ведёт {l.expand?.owner?.name || l.expand?.owner?.username || 'коллега'}
                        </span>
                      )}
                      {mats > 0 && <span className="td-minichip">📎 {mats}</span>}
                      {(hw.incoming.get(l.id) || []).length > 0 && (
                        <span className="td-minichip td-minichip--hw"
                          title={(hw.incoming.get(l.id) || []).map(({ item, from: src }) => `${item.title || item.text || 'Задание'} (задано ${dayjs(src.date_plan).format('D MMM')})`).join('\n')}>
                          📌 ДЗ к уроку · {(hw.incoming.get(l.id) || []).length}
                        </span>
                      )}
                      {studentItems(l).some((m) => m.role === 'homework') && (
                        <span className="td-minichip" title="На этом уроке задано домашнее задание">🏠 задано</span>
                      )}
                      {needPrep && <span className="td-minichip td-minichip--warn">материалы не готовы</span>}
                    </div>
                  </div>
                  <div className="td-lesson__actions" onClick={(e) => e.stopPropagation()}>
                    {needPrep && (
                      <button type="button" className="td-prep-btn" onClick={() => navigate('/app/worksheets/test')}>Подготовить</button>
                    )}
                    {canEdit && status !== 'done' && (
                      <button type="button" className="td-iconbtn td-iconbtn--done" title="Отметить проведённым" onClick={() => finishLesson(l)}>
                        <CheckOutlined />
                      </button>
                    )}
                    <button type="button" className="td-iconbtn td-iconbtn--note" title="Заметка урока" onClick={() => openNote(l)}>
                      <EditOutlined />
                    </button>
                  </div>
                </div>
              );
            }) : (
              <div className="ws-card__empty">
                {isSelectedToday ? 'На сегодня уроков нет — спланируйте занятие.' : 'В этот день уроков нет.'}
              </div>
            )}
            </div>
          </SectionCard>

          <SectionCard
            icon={<ToolOutlined />}
            iconColor="var(--c-amber)"
            title="К подготовке на неделе"
            meta="материалы ещё не прикреплены"
            actionLabel="КТП →"
            onAction={() => navigate('/app/ktp')}
          >
            {prepBacklog.length ? prepBacklog.map((l) => {
              const d = dayjs(l.date_plan);
              const hex = lessonHex(l);
              return (
                <div key={l.id} className="td-prep" onClick={() => setSheetLesson(l)}>
                  <span className="td-prep__date" style={{ color: hex.base, background: hex.soft }}>
                    <span>{WD_SHORT[d.day()]}</span>
                    <span className="td-prep__date-num">{d.date()}</span>
                  </span>
                  <div className="td-prep__main">
                    <div className="td-prep__toprow">
                      <span className="td-prep__topic">{lessonTopic(l) || l.title}</span>
                      {l.expand?.group?.name && (
                        <span className="lemma-chip" style={{ color: hex.base, background: hex.soft }}>{l.expand.group.name}</span>
                      )}
                    </div>
                    <div className="td-prep__meta">{l.title} · нет материалов</div>
                  </div>
                  <button type="button" className="td-prep__btn" onClick={(e) => { e.stopPropagation(); navigate('/app/worksheets/test'); }}>Собрать урок</button>
                </div>
              );
            }) : (
              <div className="ws-card__empty">Все уроки недели обеспечены материалами 👍</div>
            )}
          </SectionCard>
        </div>

        {/* Правый рейл */}
        <div className="td-col">
          <div ref={attentionRef} tabIndex={-1} role="region" aria-label="Требует внимания">
            <SectionCard
              icon={<WarningOutlined />}
              iconColor="var(--c-rose)"
              title="Требует внимания"
              actionLabel={assignments.error || attention.some((s) => !assignments.progress?.get(s.id)) ? 'Обновить' : null}
              onAction={() => setAssignmentRefresh((n) => n + 1)}
            >
              <AssignmentAttentionList assignments={assignments} attention={attention} />
            </SectionCard>
          </div>

          <VacationCampaignsCard now={now} />

          <SectionCard
            icon={<CheckSquareOutlined />}
            iconColor="var(--c-teal)"
            title="Дела на сегодня"
            actionLabel="Все →"
            onAction={() => navigate('/app/todos')}
          >
            {todayTodos.length ? todayTodos.map((t) => {
              const overdue = dayjs(t.due_date).isBefore(today, 'day');
              return (
                <div key={t.id} className="td-todo">
                  <Checkbox checked={false} onChange={() => completeTodo(t)} disabled={!canEdit} />
                  <span className="td-todo__title" onClick={() => navigate('/app/todos')}>{t.title}</span>
                  <span className="td-todo__due" style={overdue ? { color: 'var(--c-rose)' } : undefined}>
                    {overdue ? dayjs(t.due_date).format('DD.MM') : 'сегодня'}
                  </span>
                </div>
              );
            }) : (
              <div className="ws-card__empty">На сегодня дел нет.</div>
            )}
            {canEdit && (
              <button type="button" className="td-note__inbox" onClick={() => setCapture('todo')}>
                <PlusOutlined /> Новое дело
              </button>
            )}
          </SectionCard>

          <SectionCard
            icon={<FileTextOutlined />}
            iconColor="var(--c-violet)"
            title="Заметки"
            actionLabel="Все →"
            onAction={() => navigate('/app/notes')}
          >
            {dashboardNotes.map((n) => (
              <div key={n.id} className="td-note" onClick={() => navigate(`/app/notes?note=${n.id}`)}>
                <span className="td-note__icon" style={{ color: n.is_pinned ? 'var(--c-amber)' : 'var(--ink-4)' }}>
                  {n.is_pinned ? <PushpinFilled /> : <InboxOutlined />}
                </span>
                <span className="td-note__title">{n.title?.trim() || 'Без названия'}</span>
                {n.expand?.group?.name && (
                  <span className="lemma-chip" style={{ color: groupHex(n.expand.group).base, background: groupHex(n.expand.group).soft }}>
                    {n.expand.group.name}
                  </span>
                )}
              </div>
            ))}
            {canEdit && (
              <button type="button" className="td-note__inbox" onClick={() => setCapture('idea')}>
                <PlusOutlined /> Бросить мысль в инбокс
              </button>
            )}
          </SectionCard>
        </div>
      </div>

      <LessonSheet
        lesson={sheetLesson}
        onClose={() => setSheetLesson(null)}
        onChange={patchLesson}
        onEdit={(l) => { setSheetLesson(null); ensureWorks(); setEditing(l); }}
        canEdit={canEdit}
        myTeacherId={teacher?.id}
      />

      <LessonModal
        open={!!editing}
        initial={editing}
        groups={groups}
        works={works}
        saving={savingLesson}
        canEdit={canEdit}
        onSave={handleSaveLesson}
        onDelete={handleDeleteLesson}
        onOpenNote={(l) => { setEditing(null); openNote(l); }}
        onOpenMaterial={(id) => { setEditing(null); navigate(`/app/works/${id}/edit`); }}
        onCancel={() => setEditing(null)}
      />

      <CreateEventModal
        open={!!createDay}
        type="lesson"
        day={createDay}
        pair={null}
        groups={groups}
        works={works}
        onClose={() => setCreateDay(null)}
        onCreated={() => {
          // Во вкладках модалки можно завести и дело, и дедлайн — обновляем всё.
          loadWeek(weekStart);
          api.getTodos().then(setTodos).catch(() => {});
          setAssignmentRefresh((n) => n + 1);
        }}
      />

      <QuickCaptureSheet
        mode={capture}
        day={selectedDate.toDate()}
        groups={groups}
        onClose={() => setCapture(null)}
        onCreated={onCaptured}
      />

      {isMobile && canEdit && (
        <QuickAddFab actions={[
          { key: 'lesson', label: 'Урок', hint: `на ${selectedDate.format('D MMMM')}`, icon: <CalendarOutlined />, color: '#2B4BFF', soft: '#E7ECFF', onClick: () => openCreate(selectedDate) },
          { key: 'todo', label: 'Дело', hint: 'появится в «Делах» и календаре', icon: <CheckSquareOutlined />, color: '#0D9488', soft: '#CCFBF1', onClick: () => setCapture('todo') },
          { key: 'idea', label: 'Мысль', hint: 'в инбокс заметок', icon: <BulbOutlined />, color: '#D97706', soft: '#FEF3C7', onClick: () => setCapture('idea') },
        ]} />
      )}
    </div>
  );
}
