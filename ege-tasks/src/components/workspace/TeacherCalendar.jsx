import { Children, cloneElement, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, dayjsLocalizer, Views } from 'react-big-calendar';
import withDragAndDrop from 'react-big-calendar/lib/addons/dragAndDrop';
import { Alert, App, Button, Segmented, Select, Tooltip } from 'antd';
import {
  CalendarOutlined, PlusOutlined, LeftOutlined, RightOutlined,
  LayoutOutlined, ColumnHeightOutlined, CompressOutlined,
  BankOutlined, BulbOutlined, CheckSquareOutlined, FlagOutlined, MobileOutlined,
} from '@ant-design/icons';
import { useNavigate, useSearchParams } from 'react-router-dom';
import dayjs from 'dayjs';
import 'dayjs/locale/ru';
import localeData from 'dayjs/plugin/localeData';
import weekday from 'dayjs/plugin/weekday';
import localizedFormat from 'dayjs/plugin/localizedFormat';
import { WorkspacePageHeader, groupHex, lessonHex, registerGroupColors } from './ui';
import { api } from '../../shared/services/pocketbase';
import { useAuth } from '../../contexts/AuthContext';
import { assignmentPath } from '../../utils/assignmentAttention';
import LessonModal from './calendar/LessonModal';
import EventChip from './calendar/EventChip';
import WeekByPairs from './calendar/WeekByPairs';
import RightRail from './calendar/RightRail';
import EventInspector from './calendar/EventInspector';
import CreateEventModal from './calendar/CreateEventModal';
import RepeatLessonModal from './calendar/RepeatLessonModal';
import SchoolEventModal from './calendar/SchoolEventModal';
import MobileCalendar from './calendar/MobileCalendar';
import LessonSheet from './calendar/LessonSheet';
import QuickAddFab from './calendar/QuickAddFab';
import QuickCaptureSheet from './calendar/QuickCaptureSheet';
import CalendarSubscribeModal from './calendar/CalendarSubscribeModal';
import { movedLesson } from './lessonTime';
import useIsMobile from '../../hooks/useIsMobile';
import { CalendarContext, useCalendarCtx } from './calendar/CalendarContext';
import {
  buildEvents, sortMonthEvents, weekSummary, todayTodos, periodTitle,
} from './calendar/calendarUtils';
import { KIND_COLORS } from '../../shared/services/pb/schoolEvents';
import 'react-big-calendar/lib/css/react-big-calendar.css';
import 'react-big-calendar/lib/addons/dragAndDrop/styles.css';
import './TeacherCalendar.css';
import './calendar/calendar.css';
import { materialPath } from '../../utils/lessonMaterials';

dayjs.extend(localeData);
dayjs.extend(weekday);
dayjs.extend(localizedFormat);
dayjs.locale('ru');

const localizer = dayjsLocalizer(dayjs);
const DnDCalendar = withDragAndDrop(Calendar);

const RU_MESSAGES = {
  date: 'Дата', time: 'Время', event: 'Событие', allDay: 'Весь день',
  week: 'Неделя', work_week: 'Раб. неделя', day: 'День', month: 'Месяц',
  previous: 'Назад', next: 'Вперёд', today: 'Сегодня', agenda: 'Список',
  noEventsInRange: 'Нет событий в этом периоде',
  showMore: (n) => `+ ещё ${n}`,
};

const VIEW_OPTIONS = [
  { value: Views.MONTH, label: 'Месяц' },
  { value: Views.WEEK, label: 'Неделя' },
  { value: Views.DAY, label: 'День' },
  { value: Views.AGENDA, label: 'Список' },
];

// Вид календаря запоминается в этом браузере (v3.9.617). Дата — нет:
// календарь всегда открывается на сегодняшнем дне.
const PREFS_KEY = 'calendar.prefs';
const readPrefs = () => {
  try {
    const p = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}');
    return p && typeof p === 'object' ? p : {};
  } catch { return {}; }
};
const savePrefs = (patch) => {
  try { localStorage.setItem(PREFS_KEY, JSON.stringify({ ...readPrefs(), ...patch })); } catch { /* приватный режим */ }
};

// Ячейка месяца с кнопкой быстрого создания (появляется на hover).
function MonthDateCell({ children, value }) {
  const { onCreateInSlot, canEdit } = useCalendarCtx();
  if (!canEdit) return children;
  const child = Children.only(children);
  return cloneElement(child, { className: `${child.props.className || ''} cal-monthcell` }, (
    <span className="cal-cell-add" title="Создать"
      onClick={(e) => { e.stopPropagation(); onCreateInSlot(value, null); }}>
      <PlusOutlined />
    </span>
  ));
}

export default function TeacherCalendar() {
  const { message } = App.useApp();
  const navigate = useNavigate();
  const { canEdit, canDelete, teacher } = useAuth();
  const isMobile = useIsMobile();

  const [groups, setGroups] = useState([]);
  const [works, setWorks] = useState([]);
  const [lessons, setLessons] = useState([]);
  const [deadlines, setDeadlines] = useState([]);
  const [todos, setTodos] = useState([]);
  const [schoolEvents, setSchoolEvents] = useState([]);

  const [filters, setFilters] = useState({ school: true, lesson: true, deadline: true, todo: true });
  // ?group=<класс> — ссылка «Уроки курса»: фильтр на этот заход, без запоминания.
  const [searchParams] = useSearchParams();
  const [groupFilter, setGroupFilterState] = useState(() => searchParams.get('group') || readPrefs().group || null);
  const [view, setViewState] = useState(() => {
    const saved = readPrefs().view;
    return VIEW_OPTIONS.some((o) => o.value === saved) ? saved : Views.MONTH;
  });
  const [date, setDate] = useState(new Date());
  const [density, setDensityState] = useState(() => (readPrefs().density === 'compact' ? 'compact' : 'comfortable'));
  const [showRail, setShowRailState] = useState(() => readPrefs().rail !== false);
  const setGroupFilter = useCallback((id) => { setGroupFilterState(id || null); savePrefs({ group: id || null }); }, []);
  const setView = useCallback((v) => { setViewState(v); savePrefs({ view: v }); }, []);
  const setDensity = (v) => { setDensityState(v); savePrefs({ density: v }); };
  const setShowRail = (v) => { setShowRailState(v); savePrefs({ rail: v }); };

  const [selected, setSelected] = useState(null);       // событие в инспекторе
  const [modalOpen, setModalOpen] = useState(false);    // LessonModal
  const [editing, setEditing] = useState(null);
  const [createState, setCreateState] = useState(null); // { type, day, pair } | null
  const [repeatBase, setRepeatBase] = useState(null);   // урок для «Повторить серией»
  const [repeating, setRepeating] = useState(false);
  const [repeatDone, setRepeatDone] = useState([]);     // даты серии, созданные до обрыва связи
  const [editingEvent, setEditingEvent] = useState(null); // школьное мероприятие в правке
  const [sheetLesson, setSheetLesson] = useState(null);   // карточка урока (телефон)
  const [capture, setCapture] = useState(null);           // быстрый ввод: 'todo' | 'idea'
  const repeatBroken = useRef(false);
  const [failed, setFailed] = useState([]);               // что не прочиталось — плашкой над сеткой
  const [subscribeOpen, setSubscribeOpen] = useState(false); // подписка .ics на телефон

  // Каждая часть — сама по себе: не прочиталась одна — остальные видны, прежние
  // данные на месте, а плашка говорит, чего не хватает. Пустая сетка без
  // объяснения выглядела как «уроков нет» (v3.9.635).
  const request = useRef(0);
  const load = useCallback(async () => {
    const mine = ++request.current;
    const strict = { strict: true };
    const parts = [
      ['классы', api.getTeachingGroups(), (g) => {
        // Класс из запомненного фильтра ушёл в архив или в прошлый год —
        // иначе календарь открывался бы пустым без видимой причины.
        if (g.length) setGroupFilterState((id) => (id && !g.some((x) => x.id === id) ? null : id));
        setGroups(g);
      }],
      ['уроки', api.getLessons(strict), setLessons],
      ['дедлайны', api.getSessionsWithDeadline(strict), setDeadlines],
      ['работы', api.getWorks(strict), setWorks],
      ['дела', api.getTodos(strict), setTodos],
      ['мероприятия', api.getSchoolEvents(strict), setSchoolEvents],
    ];
    const results = await Promise.allSettled(parts.map(([, promise]) => promise));
    if (mine !== request.current) return; // уже идёт более свежая загрузка
    results.forEach((res, i) => { if (res.status === 'fulfilled') parts[i][2](res.value); });
    setFailed(parts.filter((_, i) => results[i].status === 'rejected').map(([name]) => name));
  }, []);

  useEffect(() => { load(); }, [load]);

  const events = useMemo(
    () => buildEvents({
      lessons, deadlines, todos, schoolEvents, filters, groupFilter, myTeacherId: teacher?.id,
    }),
    [lessons, deadlines, todos, schoolEvents, filters, groupFilter, teacher?.id],
  );

  const summary = useMemo(
    () => weekSummary({ lessons, deadlines, todos, date }),
    [lessons, deadlines, todos, date],
  );
  const railTodos = useMemo(() => todayTodos(todos), [todos]);
  const counts = useMemo(() => ({
    school: schoolEvents.length,
    lesson: lessons.filter((l) => !groupFilter || l.group === groupFilter).length,
    deadline: deadlines.length,
    todo: todos.filter((t) => !t.done && (!groupFilter || t.group === groupFilter)).length,
  }), [lessons, deadlines, todos, schoolEvents, groupFilter]);

  // ── Переключение действий с делом (оптимистично) ──
  const toggleTodo = useCallback(async (todo) => {
    const next = !todo.done;
    setTodos((prev) => prev.map((t) => (t.id === todo.id ? { ...t, done: next } : t)));
    try {
      if (next) await api.completeTodo(todo);
      else await api.updateTodo(todo.id, { done: false });
      load();
    } catch {
      message.error('Не удалось обновить дело');
      load();
    }
  }, [load, message]);

  const openInspector = useCallback((event) => setSelected(event), []);

  // Карточка урока правит статус сама — здесь только подменяем запись в списке.
  const patchLesson = useCallback((updated) => {
    setLessons((prev) => prev.map((l) => (l.id === updated.id ? { ...l, ...updated } : l)));
    setSheetLesson((prev) => (prev?.id === updated.id ? { ...prev, ...updated } : prev));
  }, []);

  // ── «Провёл» одной кнопкой: planned ⇄ done (оптимистично) ──
  // Отменённый урок трогать не даём — его статус выставлен осознанно, возврат
  // в работу идёт через модалку правки.
  const toggleLessonDone = useCallback(async (lesson) => {
    if (!canEdit || lesson.status === 'cancelled') return;
    const next = lesson.status === 'done' ? 'planned' : 'done';
    setLessons((prev) => prev.map((l) => (l.id === lesson.id ? { ...l, status: next } : l)));
    // Инспектор держит СНИМОК события — без этого кнопка в нём не перерисуется.
    setSelected((prev) => (prev?.resource?.raw?.id === lesson.id
      ? { ...prev, resource: { ...prev.resource, status: next, raw: { ...prev.resource.raw, status: next } } }
      : prev));
    try {
      await api.updateLesson(lesson.id, { status: next });
      message.success(next === 'done' ? 'Урок отмечен проведённым' : 'Урок снова запланирован');
    } catch {
      message.error('Не удалось обновить урок');
      load();
    }
  }, [canEdit, load, message]);

  // ── Цвет класса из легенды (оптимистично) ──
  // Меняем и сам список групп, и копию группы в expand'ах уроков/дел: события
  // берут цвет оттуда, поэтому сетка перекрашивается сразу.
  const setGroupColor = useCallback(async (group, color) => {
    if (!canEdit || group.color === color) return;
    const paint = (rec) => (rec?.expand?.group?.id === group.id
      ? { ...rec, expand: { ...rec.expand, group: { ...rec.expand.group, color } } }
      : rec);
    setGroups((prev) => prev.map((g) => (g.id === group.id ? { ...g, color } : g)));
    setLessons((prev) => prev.map(paint));
    setTodos((prev) => prev.map(paint));
    registerGroupColors([{ ...group, color }]);
    try {
      await api.updateTeachingGroup(group.id, { color });
    } catch {
      message.error('Не удалось сохранить цвет класса');
      load();
    }
  }, [canEdit, load, message]);

  const openCreate = useCallback((day, pair, keepTime = false) => {
    if (!canEdit) return;
    setCreateState({ type: 'lesson', day, pair, keepTime });
  }, [canEdit]);

  // ── eventPropGetter: фон/класс обёртки по типу ──
  const eventPropGetter = useCallback((event) => {
    const r = event.resource || {};
    if (r.type === 'school') {
      // Цвет автора, иначе — по типу мероприятия (каникулы зелёные и т.д.).
      const hex = groupHex(r.color || KIND_COLORS[r.kind] || 'slate');
      return {
        className: 'rbc-evt-school',
        style: { backgroundColor: hex.soft, borderLeftColor: hex.base, color: hex.ink },
      };
    }
    if (r.type === 'deadline') return { className: 'rbc-evt-deadline-soft' };
    if (r.type === 'todo') return { className: `rbc-evt-todo${r.done ? ' is-done' : ''}` };
    const hex = lessonHex(r.raw);
    let cls = 'rbc-evt-lesson';
    if (r.status === 'done') cls += ' rbc-evt-done';
    else if (r.status === 'cancelled') cls += ' rbc-evt-cancelled';
    else {
      const now = Date.now();
      if (now >= +event.start && now <= +event.end) cls += ' is-now';
    }
    const style = (r.status === 'cancelled')
      ? undefined
      : { backgroundColor: hex.base, borderColor: hex.base };
    return { className: cls, style };
  }, []);

  const dayPropGetter = useCallback((d) => {
    const wd = dayjs(d).day();
    if (wd === 0 || wd === 6) return { className: 'cal-weekend' };
    return {};
  }, []);

  // ── Перенос мышью ── В «Месяце» (и в строке «весь день») меняют только день,
  // в «Дне» — ещё и время; пара урока едет вместе с ним (`movedLesson`).
  const onEventDrop = useCallback(async ({ event, start, isAllDay }) => {
    if (!canEdit) return;
    const { type, raw } = event.resource || {};
    const keepTime = view === Views.MONTH || !!isAllDay;
    const at = (old) => {
      const was = dayjs(old);
      return (keepTime ? dayjs(start).hour(was.hour()).minute(was.minute()).second(was.second()) : dayjs(start)).toISOString();
    };
    const put = (patch) => (list) => list.map((x) => (x.id === raw.id ? { ...x, ...patch } : x));
    try {
      if (type === 'lesson') {
        const patch = movedLesson(raw, start, { keepTime });
        setLessons(put(patch));
        await api.updateLesson(raw.id, patch);
      } else if (type === 'deadline') {
        const patch = { deadline: at(raw.deadline) };
        setDeadlines(put(patch));
        await api.updateSession(raw.id, patch);
      } else if (type === 'todo') {
        const patch = { due_date: at(raw.due_date) };
        setTodos(put(patch));
        await api.updateTodo(raw.id, patch);
      }
    } catch {
      message.error(`Не удалось перенести ${{ lesson: 'урок', deadline: 'дедлайн', todo: 'дело' }[type]}`);
      load();
    }
  }, [canEdit, view, load, message]);

  // В виде «День» выбирают время, в «Месяце» — только день (приходит полночью).
  const onSelectSlot = useCallback(({ start }) => {
    openCreate(start, null, !!(start.getHours() || start.getMinutes()));
  }, [openCreate]);

  // ── Инспектор → правка ──
  const handleEditFromInspector = (event) => {
    const r = event.resource;
    setSelected(null);
    if (r.type === 'lesson') { setEditing(r.raw); setModalOpen(true); }
    else if (r.type === 'school') { setEditingEvent(r.raw); }
    else if (r.type === 'todo') { navigate('/app/todos'); }
  };

  const handleDeleteFromInspector = async (event) => {
    const r = event.resource;
    try {
      if (r.type === 'lesson') await api.deleteLesson(r.raw.id);
      else if (r.type === 'school') await api.deleteSchoolEvent(r.raw.id);
      else if (r.type === 'todo') await api.deleteTodo(r.raw.id);
      setSelected(null);
      load();
    } catch {
      message.error('Не удалось удалить');
    }
  };

  const closeRepeat = () => { setRepeatBase(null); setRepeatDone([]); repeatBroken.current = false; };

  // Серия занятий: создаём копии базового урока по расписанию. Связь оборвалась
  // посередине — перед продолжением перечитываем уроки: ответ мог потеряться
  // уже после записи, и такое занятие второй раз не создаём.
  const handleRepeat = async (payloads) => {
    setRepeating(true);
    const done = new Set(repeatDone);
    const stamp = (l) => dayjs(l.date_plan).valueOf();
    try {
      if (repeatDone.length || repeatBroken.current) {
        const existing = await api.getLessons({
          from: payloads[0].date_plan, to: dayjs(payloads[payloads.length - 1].date_plan).add(1, 'minute').toISOString(), strict: true,
        });
        payloads.forEach((p) => {
          if (existing.some((l) => stamp(l) === stamp(p) && l.title === p.title && (l.group || '') === p.group)) done.add(p.date_plan);
        });
      }
      for (const p of payloads) {
        if (done.has(p.date_plan)) continue;
        // eslint-disable-next-line no-await-in-loop
        await api.createLesson(p);
        done.add(p.date_plan);
      }
      message.success(`Создано занятий: ${payloads.length}`);
      closeRepeat();
    } catch {
      repeatBroken.current = true;
      setRepeatDone([...done]);
      const n = payloads.filter((p) => done.has(p.date_plan)).length;
      message.error(`Серия создана не вся: ${n} из ${payloads.length}. Нажмите «Создать» ещё раз — добавятся только недостающие`, 8);
    } finally {
      setRepeating(false);
      load();
    }
  };

  const handleDeleteLesson = async () => {
    if (!editing?.id) return;
    try {
      await api.deleteLesson(editing.id);
      setModalOpen(false); setEditing(null); load();
    } catch {
      message.error('Не удалось удалить урок');
    }
  };

  const handleOpenNote = async (lesson) => {
    try {
      const note = await api.getOrCreateLessonNote(lesson);
      navigate(`/app/notes?note=${note.id}`);
    } catch {
      message.error('Не удалось открыть заметку урока');
    }
  };

  // Работа урока: обычная — в редактор работ, геометрическая и тест — в свои
  const workPath = (id, type) => materialPath(id, type);

  const handleOpenMaterial = (workId, type) => {
    setModalOpen(false);
    navigate(workPath(workId, type));
  };

  const handleOpenWork = (workId, type) => {
    setSelected(null);
    navigate(workPath(workId, type));
  };

  const handleOpenNoteById = (noteId) => {
    setSelected(null);
    navigate(`/app/notes?note=${noteId}`);
  };

  // ── Навигация периода ──
  const navPeriod = (dir) => {
    const unit = view === Views.WEEK ? 'week' : view === Views.DAY ? 'day' : 'month';
    setDate((d) => (dir === 0 ? new Date() : dayjs(d)[dir > 0 ? 'add' : 'subtract'](1, unit).toDate()));
  };

  const ctx = useMemo(() => ({
    onToggleTodo: toggleTodo,
    onToggleLessonDone: toggleLessonDone,
    onSelectEvent: openInspector,
    onCreateInSlot: openCreate,
    canEdit,
    density,
  }), [toggleTodo, toggleLessonDone, openInspector, openCreate, canEdit, density]);

  const components = useMemo(() => ({
    event: EventChip,
    dateCellWrapper: MonthDateCell,
  }), []);

  const minHeight = density === 'compact' ? 96 : 118;

  return (
    <CalendarContext.Provider value={ctx}>
      {failed.length > 0 && (
        <Alert type="warning" showIcon style={{ marginBottom: 12 }}
          message={`Не загрузились: ${failed.join(', ')}`}
          description="Календарь показан не полностью. Проверьте связь и повторите."
          action={<Button size="small" onClick={load}>Повторить</Button>} />
      )}
      {isMobile ? (
        <MobileCalendar
          events={events}
          date={date}
          onDateChange={setDate}
          groups={groups}
          groupFilter={groupFilter}
          setGroupFilter={setGroupFilter}
          onOpenLesson={setSheetLesson}
          onOpenEvent={openInspector}
          onToggleTodo={toggleTodo}
          onToggleLessonDone={toggleLessonDone}
          onCreate={openCreate}
          onSubscribe={() => setSubscribeOpen(true)}
          canEdit={canEdit}
        />
      ) : (
        <>
        <WorkspacePageHeader
          icon={<CalendarOutlined />}
          accent="blue"
          title="Календарь"
          subtitle="Уроки · дедлайны · дела на одной сетке"
          extra={(
            <>
              <Select
                allowClear style={{ minWidth: 160 }} placeholder="Все группы"
                value={groupFilter} onChange={setGroupFilter}
                options={groups.map((g) => ({ value: g.id, label: g.name }))}
              />
              <Tooltip title={density === 'comfortable' ? 'Компактная сетка' : 'Просторная сетка'}>
                <Button icon={density === 'comfortable' ? <CompressOutlined /> : <ColumnHeightOutlined />}
                  onClick={() => setDensity(density === 'comfortable' ? 'compact' : 'comfortable')} />
              </Tooltip>
              <Tooltip title="Уроки, мероприятия и дела — в календаре iPhone, Google или Яндекса">
                <Button icon={<MobileOutlined />} onClick={() => setSubscribeOpen(true)}>
                  На телефон
                </Button>
              </Tooltip>
              <Tooltip title={showRail ? 'Скрыть панель' : 'Показать панель'}>
                <Button icon={<LayoutOutlined />} type={showRail ? 'default' : 'text'}
                  onClick={() => setShowRail(!showRail)} />
              </Tooltip>
              {canEdit && (
                <Button type="primary" icon={<PlusOutlined />} onClick={() => setCreateState({ type: 'lesson', day: date, pair: null })}>
                  Создать
                </Button>
              )}
            </>
          )}
        />

        {/* Toolbar */}
        <div className="cal-toolbar">
          <div className="cal-nav">
            <Button onClick={() => navPeriod(0)}>Сегодня</Button>
            <Button icon={<LeftOutlined />} onClick={() => navPeriod(-1)} />
            <Button icon={<RightOutlined />} onClick={() => navPeriod(1)} />
          </div>
          <div className="cal-period">{periodTitle(date, view === Views.WEEK ? 'week' : view === Views.DAY ? 'day' : 'month')}</div>
          <Segmented options={VIEW_OPTIONS} value={view} onChange={setView} />
        </div>

        <div className={`cal-layout${showRail ? '' : ' no-rail'}`}>
          <div className="cal-main teacher-calendar-wrap" style={{ '--cal-cell-min': `${minHeight}px` }}>
            <DnDCalendar
              localizer={localizer}
              events={events}
              messages={RU_MESSAGES}
              culture="ru"
              views={{ month: true, week: WeekByPairs, day: true, agenda: true }}
              view={view}
              onView={setView}
              date={date}
              onNavigate={setDate}
              toolbar={false}
              popup
              selectable={canEdit}
              resizable={false}
              onEventDrop={onEventDrop}
              onSelectSlot={onSelectSlot}
              onSelectEvent={openInspector}
              eventPropGetter={eventPropGetter}
              dayPropGetter={dayPropGetter}
              components={components}
              draggableAccessor={(e) => canEdit && e.resource?.type !== 'school'}
              dayLayoutAlgorithm="no-overlap"
              allDayAccessor="allDay"
              style={{ height: 'calc(100vh - 250px)', minHeight: 520 }}
            />
          </div>

          {showRail && (
            <RightRail
              summary={summary}
              filters={filters}
              setFilters={setFilters}
              counts={counts}
              groups={groups}
              groupFilter={groupFilter}
              setGroupFilter={setGroupFilter}
              today={railTodos}
              onToggleTodo={toggleTodo}
              onSelectTodo={(t) => openInspector({ id: `td_${t.id}`, title: t.title, resource: { type: 'todo', raw: t, groupId: t.group || '', groupName: t.expand?.group?.name, done: !!t.done, priority: t.priority } })}
              onCreateTodo={() => setCreateState({ type: 'todo', day: new Date(), pair: null })}
              onSetGroupColor={setGroupColor}
              canEdit={canEdit}
            />
          )}
        </div>
        </>
      )}

      <EventInspector
        event={selected}
        onClose={() => setSelected(null)}
        onEdit={handleEditFromInspector}
        onDelete={handleDeleteFromInspector}
        onToggleTodo={(t) => { toggleTodo(t); setSelected(null); }}
        onToggleLessonDone={toggleLessonDone}
        onOpenWork={handleOpenWork}
        onOpenAssignment={(id) => navigate(assignmentPath(id))}
        onOpenNote={handleOpenNoteById}
        canEdit={canEdit}
        canDelete={canDelete}
        myTeacherId={teacher?.id}
      />

      <CreateEventModal
        open={!!createState}
        type={createState?.type}
        day={createState?.day}
        pair={createState?.pair}
        keepTime={!!createState?.keepTime}
        groupId={groupFilter}
        groups={groups}
        works={works}
        onClose={() => setCreateState(null)}
        onCreated={(rec, opts) => {
          load();
          // «Создать и открыть» — сразу в окно урока за материалами.
          if (opts?.open && rec) { setEditing(rec); setModalOpen(true); }
        }}
      />

      <LessonModal
        open={modalOpen}
        initial={editing}
        groups={groups}
        works={works}
        worksFailed={failed.includes('работы')}
        onReloadWorks={load}
        canEdit={canEdit}
        onSaved={() => { setModalOpen(false); setEditing(null); load(); }}
        onDelete={handleDeleteLesson}
        onOpenNote={handleOpenNote}
        onOpenMaterial={handleOpenMaterial}
        onRepeat={(lesson) => { setModalOpen(false); setEditing(null); setRepeatBase(lesson); }}
        onCancel={() => { setModalOpen(false); setEditing(null); }}
      />

      <SchoolEventModal
        open={!!editingEvent}
        initial={editingEvent}
        onClose={() => setEditingEvent(null)}
        onSaved={load}
      />

      <RepeatLessonModal
        open={!!repeatBase}
        base={repeatBase}
        groups={groups}
        saving={repeating}
        onConfirm={handleRepeat}
        done={repeatDone}
        onCancel={closeRepeat}
      />

      <LessonSheet
        lesson={sheetLesson}
        onClose={() => setSheetLesson(null)}
        onChange={patchLesson}
        onEdit={(l) => { setSheetLesson(null); setEditing(l); setModalOpen(true); }}
        canEdit={canEdit}
        myTeacherId={teacher?.id}
      />

      <CalendarSubscribeModal open={subscribeOpen} onClose={() => setSubscribeOpen(false)} />

      <QuickCaptureSheet
        mode={capture}
        day={date}
        groups={groups}
        onClose={() => setCapture(null)}
        onCreated={load}
      />

      {isMobile && canEdit && (
        <QuickAddFab actions={[
          { key: 'lesson', label: 'Урок', hint: `на ${dayjs(date).format('D MMMM')}`, icon: <CalendarOutlined />, color: '#2B4BFF', soft: '#E7ECFF', onClick: () => openCreate(date, null) },
          { key: 'todo', label: 'Дело', hint: 'с напоминанием в календаре', icon: <CheckSquareOutlined />, color: '#0D9488', soft: '#CCFBF1', onClick: () => setCapture('todo') },
          { key: 'idea', label: 'Мысль', hint: 'в инбокс заметок', icon: <BulbOutlined />, color: '#D97706', soft: '#FEF3C7', onClick: () => setCapture('idea') },
          { key: 'deadline', label: 'Дедлайн работы', icon: <FlagOutlined />, color: '#B45309', soft: '#FFEDD5', onClick: () => setCreateState({ type: 'deadline', day: date, pair: null }) },
          { key: 'school', label: 'Школьное мероприятие', icon: <BankOutlined />, color: '#475569', soft: '#F1F5F9', onClick: () => setCreateState({ type: 'school', day: date, pair: null }) },
        ]} />
      )}
    </CalendarContext.Provider>
  );
}
