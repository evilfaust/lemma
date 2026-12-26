import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { App, Spin } from 'antd';
import {
  BankOutlined, BulbOutlined, CalendarOutlined, CheckOutlined, CheckSquareOutlined, ClockCircleOutlined,
  EditOutlined, PlusOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import 'dayjs/locale/ru';
import { api } from '../../shared/services/pocketbase';
import { useAuth } from '../../contexts/AuthContext';
import { Chip, groupHex, lessonHex, SectionCard } from './ui';
import { lessonStart, lessonStartEnd } from './lessonTime';
import { KIND_COLORS } from '../../shared/services/pb/schoolEvents';
import WeekNavigator from './today/WeekNavigator';
import NowHero from './today/NowHero';
import DeskQueue from './today/DeskQueue';
import FreshResults from './today/FreshResults';
import CloseLessonModal from './today/CloseLessonModal';
import VacationCampaignsCard from './today/VacationCampaignsCard';
import useAssignmentAttention from './today/useAssignmentAttention';
import useTodayDesk from './today/useTodayDesk';
import { assignmentNeedsAttention } from '../../utils/assignmentAttention';
import {
  dayPhase, deskQueue, DESK_DAYS_AHEAD, DESK_DAYS_BACK, dueTodos, plural, unclosedLessons,
} from '../../utils/todayDesk';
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

function greeting() {
  const h = new Date().getHours();
  if (h < 6) return 'Доброй ночи';
  if (h < 12) return 'Доброе утро';
  if (h < 18) return 'Добрый день';
  return 'Добрый вечер';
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
  // Уроки вокруг сегодняшнего дня: главная карточка и «За мной» не зависят от
  // того, какую неделю листает учитель.
  const [near, setNear] = useState({ lessons: [], loading: true, error: false });
  const [assignmentRefresh, setAssignmentRefresh] = useState(0);
  const assignments = useAssignmentAttention(assignmentRefresh);
  const desk = useTodayDesk({ canEdit });
  const { setTodos } = desk;
  const [schoolEvents, setSchoolEvents] = useState([]);
  const [loading, setLoading] = useState(true);

  // Уроки и быстрый ввод прямо с дашборда — без ухода в календарь.
  const [sheetLesson, setSheetLesson] = useState(null);  // карточка урока
  const [createDay, setCreateDay] = useState(null);      // CreateEventModal (урок на день)
  const [capture, setCapture] = useState(null);          // 'todo' | 'idea'
  const [editing, setEditing] = useState(null);          // LessonModal
  const [closing, setClosing] = useState(null);          // «Закрыть урок»
  const [savingLesson, setSavingLesson] = useState(false);
  const [groups, setGroups] = useState([]);
  const [works, setWorks] = useState([]);
  const worksLoaded = useRef(false);

  const now = useMemo(() => new Date(nowTick), [nowTick]);
  const today = useMemo(() => dayjs(nowTick), [nowTick]);
  const todayKey = today.format('YYYY-MM-DD');

  // Тик «текущего времени» — раз в минуту обновляет hero/прогресс.
  useEffect(() => {
    const id = setInterval(() => setNowTick(Date.now()), 60 * 1000);
    return () => clearInterval(id);
  }, []);

  // Уроки вокруг сегодня; todayKey — вкладка, открытая со вчера, перечитает их.
  const loadNear = useCallback(async () => {
    const day = dayjs(todayKey);
    try {
      const lessons = await api.getLessons({
        from: day.subtract(DESK_DAYS_BACK, 'day').startOf('day').toISOString(),
        to: day.add(DESK_DAYS_AHEAD, 'day').endOf('day').toISOString(),
        strict: true,
      });
      setNear({ lessons, loading: false, error: false });
    } catch {
      setNear((p) => ({ ...p, loading: false, error: true }));
    }
  }, [todayKey]);
  useEffect(() => { loadNear(); }, [loadNear]);

  // Уроки видимой недели.
  const loadWeek = useCallback(async (ws) => {
    setLoading(true);
    try {
      const from = ws.startOf('day').toISOString();
      const to = ws.add(6, 'day').endOf('day').toISOString();
      const [all, se] = await Promise.all([
        // Один запрос и на неделю, и на ДЗ «к след.», заданное раньше неё.
        api.getLessons({ from: ws.subtract(HW_DAYS_BACK, 'day').startOf('day').toISOString(), to, strict: true }),
        api.getSchoolEvents({ from, to }).catch(() => []),
      ]);
      const l = all.filter((x) => !dayjs(x.date_plan).isBefore(ws.startOf('day')));
      setHwLessons(all);
      setWeekLessons(l);
      setSchoolEvents(se);
    } catch {
      message.error('Не удалось загрузить расписание');
    } finally {
      setLoading(false);
    }
  }, [message]);

  useEffect(() => { loadWeek(weekStart); }, [weekStart, loadWeek]);

  const reloadLessons = useCallback(() => { loadWeek(weekStart); loadNear(); }, [loadWeek, loadNear, weekStart]);

  const hw = useMemo(() => resolveHomework(hwLessons, studentItems), [hwLessons]);
  const nearHw = useMemo(() => resolveHomework(near.lessons, studentItems), [near.lessons]);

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

  const teacherId = teacher?.id || '';
  const current = useMemo(() => dayPhase(near.lessons, now, teacherId), [near.lessons, now, teacherId]);

  // «За мной» — только моё: superadmin'у общие запросы отдают дела всей школы.
  const queue = useMemo(() => {
    const own = (x) => !x.owner || x.owner === teacherId;
    return deskQueue({
      // Урок из главной карточки второй раз не показываем.
      lessons: unclosedLessons(near.lessons, now, teacherId)
        .filter((l) => !(current.phase === 'close' && current.lesson.id === l.id)),
      todos: dueTodos(desk.todos.filter(own), now),
      stories: desk.stories,
      attention: assignments.sessions.filter((s) => own(s)
        && assignmentNeedsAttention(s, assignments.progress?.get(s.id), nowTick)),
      gaps: desk.journal.gaps,
    });
  }, [near.lessons, now, nowTick, teacherId, current, desk.todos, desk.stories, desk.journal, assignments]);
  const failed = [
    ...(near.error ? ['уроки'] : []), ...desk.failed, ...(assignments.error ? ['сроки сдачи'] : []),
  ];
  const retryDesk = () => { loadNear(); desk.reload(); setAssignmentRefresh((n) => n + 1); };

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
    setHwLessons(put);
    setNear((p) => ({ ...p, lessons: put(p.lessons) }));
    setSheetLesson((prev) => (prev?.id === updated.id ? { ...prev, ...updated } : prev));
  }, []);

  const openCreate = useCallback((d) => {
    ensureWorks();
    setCreateDay(d.toDate());
  }, [ensureWorks]);

  // Материалы урока добавляются в самом уроке: там известны класс и дата.
  const openEdit = useCallback((l) => { ensureWorks(); setSheetLesson(null); setEditing(l); }, [ensureWorks]);

  const handleSaveLesson = async (data) => {
    setSavingLesson(true);
    try {
      await saveLesson(editing?.id, data);
      setEditing(null);
      reloadLessons();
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
      reloadLessons();
    } catch { message.error('Не удалось удалить урок'); }
  };

  const onCaptured = useCallback((kind, rec) => {
    if (kind === 'todo') setTodos((p) => [rec, ...p]);
  }, [setTodos]);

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

  if (near.loading) {
    return <div style={{ textAlign: 'center', padding: 64 }}><Spin size="large" /></div>;
  }

  const firstName = teacher?.name ? teacher.name.split(' ')[0] : '';
  const scheduleTitle = isSelectedToday ? 'Расписание на сегодня' : `Расписание · ${cap(selectedDate.format('dddd, D MMMM'))}`;
  const doneToday = selectedLessons.filter((l) => l.status === 'done').length;

  return (
    <div className="td-page">
      {/* Шапка + навигатор недели */}
      <div className="td-head">
        <div>
          <div className="td-head__eyebrow">{cap(today.format('dddd, D MMMM'))}</div>
          <h1 className="td-head__title">{greeting()}{firstName ? `, ${firstName}` : ''}</h1>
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

      <div className="td-cols">
        <div className="td-col">
          {near.error && !near.lessons.length ? null : (
            <NowHero
              phase={current.phase}
              lesson={current.lesson}
              now={now}
              homework={current.lesson ? nearHw.incoming.get(current.lesson.id) : []}
              canEdit={canEdit}
              onOpen={() => setSheetLesson(current.lesson)}
              onMaterials={() => openEdit(current.lesson)}
              onNote={() => openNote(current.lesson)}
              onClose={() => setClosing(current.lesson)}
              onCreate={() => openCreate(today)}
            />
          )}

          <SectionCard
            icon={<ClockCircleOutlined />}
            iconColor="var(--accent)"
            title={scheduleTitle}
            meta={selectedLessons.length ? `${selectedLessons.length} ${plural(selectedLessons.length, 'урок', 'урока', 'уроков')}${doneToday ? ` · ${doneToday} ${plural(doneToday, 'проведён', 'проведено', 'проведено')}` : ''}` : null}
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
              const cancelled = l.status === 'cancelled';
              const live = isSelectedToday && l.status !== 'done' && !cancelled && start <= now && now < end;
              const status = cancelled ? 'cancelled' : l.status === 'done' ? 'done' : live ? 'now' : (l.status || 'planned');
              const dotColor = status === 'done' ? '#0D9488' : status === 'now' ? '#2B4BFF' : '#9AA0AC';
              const dotRing = status === 'done' ? '#D1FAE5' : status === 'now' ? '#E7ECFF' : '#F3F4F6';
              const unclosed = status === 'planned' && end <= now;
              const tone = status === 'done' ? 'teal' : status === 'now' ? 'blue' : unclosed ? 'amber' : 'neutral';
              const ghex = lessonHex(l);
              const mats = matCount(l);
              const canAddMats = canEdit && mats === 0 && (status === 'planned' || status === 'now');
              return (
                <div key={l.id} className={`td-lesson${live ? ' td-lesson--now' : ''}${cancelled ? ' td-lesson--off' : ''}`} onClick={() => setSheetLesson(l)}>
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
                      <Chip tone={tone} dot>{status === 'now' ? 'идёт сейчас' : status === 'done' ? 'проведён' : cancelled ? 'отменён' : unclosed ? 'не закрыт' : 'запланирован'}</Chip>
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
                    </div>
                  </div>
                  <div className="td-lesson__actions" onClick={(e) => e.stopPropagation()}>
                    {canAddMats && (
                      <button type="button" className="td-addmat" onClick={() => openEdit(l)}>
                        <PlusOutlined /> Материалы
                      </button>
                    )}
                    {canEdit && status !== 'done' && !cancelled && start <= now && (
                      <button type="button" className="td-iconbtn td-iconbtn--done" title="Закрыть урок" aria-label={`Закрыть урок: ${l.title}`} onClick={() => setClosing(l)}>
                        <CheckOutlined />
                      </button>
                    )}
                    <button type="button" className="td-iconbtn td-iconbtn--note" title="Заметка урока" onClick={() => openNote(l)}>
                      <EditOutlined />
                    </button>
                  </div>
                </div>
              );
            }) : loading ? <div className="ws-card__empty"><Spin size="small" /></div> : (
              <div className="ws-card__empty">
                {isSelectedToday ? 'На сегодня уроков нет — спланируйте занятие.' : 'В этот день уроков нет.'}
              </div>
            )}
            </div>
          </SectionCard>

        </div>

        {/* Правый рейл */}
        <div className="td-col">
          <DeskQueue
            items={queue}
            loading={desk.loading || assignments.loading}
            failed={failed}
            onRetry={retryDesk}
            now={now}
            progress={assignments.progress}
            groups={desk.journal.groups}
            canEdit={canEdit}
            onCloseLesson={setClosing}
            onOpenLesson={setSheetLesson}
            onCompleteTodo={completeTodo}
          />

          <FreshResults {...desk.fresh} onRetry={desk.reload} now={now} />

          <VacationCampaignsCard now={now} />

          <div className="td-quick">
            {canEdit && (
              <>
                <button type="button" onClick={() => setCapture('todo')}><PlusOutlined /> Дело</button>
                <button type="button" onClick={() => setCapture('idea')}><PlusOutlined /> Мысль</button>
              </>
            )}
            <button type="button" className="td-quick__link" onClick={() => navigate('/app/todos')}>Все дела</button>
            <button type="button" className="td-quick__link" onClick={() => navigate('/app/notes')}>Заметки</button>
          </div>
        </div>
      </div>

      <CloseLessonModal
        lesson={closing}
        onClose={() => setClosing(null)}
        onSaved={patchLesson}
        onOpenCard={(l) => { setClosing(null); setSheetLesson(l); }}
      />

      <LessonSheet
        lesson={sheetLesson}
        onClose={() => setSheetLesson(null)}
        onChange={patchLesson}
        onEdit={openEdit}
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
          reloadLessons();
          desk.reload();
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
