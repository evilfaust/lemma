import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { Button, Dropdown } from 'antd';
import {
  CameraOutlined, CheckCircleFilled, ClockCircleOutlined, DownloadOutlined, FileTextOutlined,
  LockOutlined, LogoutOutlined, MobileOutlined, MoonOutlined, PlayCircleOutlined, ReadOutlined, RightOutlined,
  SunOutlined, CalendarOutlined, VideoCameraOutlined, FundProjectionScreenOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import { api } from '../../shared/services/pocketbase';
import { addressOf } from '../../utils/studentAddress';
import { retakeLabel } from '../../utils/attemptRetake';
import {
  currentLesson, nextLesson, lessonTimeLabel, untilLabel, unfinishedAttempts, recentResults, retakeOffers,
  todoList, todayLabel, relDayLabel, assignedGroupTests,
} from '../../utils/studentHome';
import { useStereoFeed, LiveRoomCards, TeacherMaterials, hasTeacherMaterials } from './StudentStereoFeed';
import { InstallAppCard, useInstallAction } from '../../student/pwa/InstallApp';
import './studentHome.css';
import StudentRemediationOffers from './StudentRemediationOffers';
import { useRemediationOffers } from '../../hooks/useRemediationOffers';
import StudentTrainersFeed from '../lab/trainer/StudentTrainersFeed';
import StudentAvatar from '../students/StudentAvatar';
import LessonClassmates from './LessonClassmates';
import StudentStoryLauncher from '../stories/StudentStoryLauncher';
import StudentDailyTodo, { useDailyHome } from './StudentDailyTodo';
import useVacationTodo from './useVacationTodo';
import LemMascot from './LemMascot';
import { homeLemState, inVacationRange, dayPart, GREETINGS } from '../../utils/lemHome';

// Формулы в тексте задания — отдельным чанком (v3.9.374): ради одного
// описания главная тянула markdown, KaTeX и движки чертежей (~250 КБ сжатых).
// Пока чанк едет, текст виден как есть.
const MathRenderer = lazy(() => import('../MathRenderer'));
const StudentAvatarModal = lazy(() => import('./StudentAvatarModal'));
const StoryRewardCards = lazy(() => import('../stories/StoryRewardCards'));
const StoryReplyCards = lazy(() => import('../stories/StoryReplyCards'));

/**
 * Главная вошедшего ученика (v3.9.316) — лента «что делать», блоки по
 * срочности: Сейчас (эфир, недорешённый тест, идущий урок) → Сделать (ДЗ) →
 * Ближайший урок → От учителя → Последние результаты.
 * Пустые блоки не показываются. Раскладка данных — `utils/studentHome.js`.
 */

const TODO_SHOW = 5;
const DAY_MS = 24 * 3600 * 1000;

const KIND_ICON = {
  work: <PlayCircleOutlined />,
  show: <ReadOutlined />,
  file: <DownloadOutlined />,
  text: <FileTextOutlined />,
};

function Section({ title, extra, children }) {
  return (
    <section className="sh-section">
      <div className="sh-section-head">
        <h2 className="sh-section-title">{title}</h2>
        {extra}
      </div>
      {children}
    </section>
  );
}

function MoreLink({ onClick, children }) {
  return (
    <button type="button" className="sh-more" onClick={onClick}>
      {children} <RightOutlined />
    </button>
  );
}

function TodoRow({ row }) {
  const { link } = row;
  return (
    <div className={`sh-todo${row.done ? ' is-done' : ''}`}>
      <span className="sh-todo-icon">{row.done ? <CheckCircleFilled /> : KIND_ICON[row.kind] || KIND_ICON.text}</span>
      <div className="sh-todo-main">
        {row.kind === 'text' && row.item.description
          ? <div className="sh-todo-text">
              <Suspense fallback={row.item.description}>
                <MathRenderer text={row.item.description} inline={false} />
              </Suspense>
            </div>
          : <div className="sh-todo-title">{row.title}</div>}
        <div className="sh-todo-due">
          {row.done ? 'сдано' : row.dueLabel}
          {row.retake && <span className="sh-retake-note"> · можно пересдать</span>}
        </div>
      </div>
      {link && row.retake && (
        <Button size="small" className="sh-btn" href={link.href}>Пересдать</Button>
      )}
      {link && !row.done && (
        <Button
          size="small"
          type={row.kind === 'work' ? 'primary' : 'default'}
          className="sh-btn"
          href={link.href}
          target={link.external ? '_blank' : undefined}
        >
          {link.action}
        </Button>
      )}
    </div>
  );
}

/** Подсказка Лема первой строкой списка: поза слева, заголовок и фраза. */
function LemHint({ lem, once }) {
  return (
    <div className={`sh-lem-hint sh-lem-hint--${lem.pose}`} role="note">
      <LemMascot pose={lem.pose} size={lem.pose === 'tired' ? 58 : 72} className="sh-lem-hint-img" animate once={once} />
      <div className="sh-lem-hint-main">
        {lem.title && <div className="sh-lem-hint-title">{lem.title}</div>}
        {lem.text && <div className="sh-lem-hint-text">{lem.text}</div>}
      </div>
    </div>
  );
}

/** Что Лем уже праздновал: { session, day } — радость держится до конца дня. */
const cheerKey = (id) => `lemma-lem-cheer:${id}`;
function readCheer(id) {
  try { return JSON.parse(localStorage.getItem(cheerKey(id)) || 'null'); } catch { return null; }
}

function ResultRow({ r }) {
  if (r.hidden) {
    return (
      <a className="sh-result sh-result--hidden" href={`/student/${r.sessionId}`}>
        <div className="sh-result-main">
          <div className="sh-result-title">{r.title}</div>
          <div className="sh-result-note">Сдано · результат появится позже</div>
          {r.retake && <div className="sh-retake-note">{retakeLabel(r.retake)}</div>}
        </div>
        <div className="sh-result-score">
          <span>{relDayLabel(r.date)}</span>
        </div>
      </a>
    );
  }
  const tone = r.pct >= 85 ? 'good' : r.pct >= 50 ? 'mid' : 'low';
  return (
    <a className="sh-result" href={`/student/${r.sessionId}`}>
      <div className="sh-result-main">
        <div className="sh-result-title">{r.title}</div>
        <div className="sh-result-bar"><span className={`is-${tone}`} style={{ width: `${r.pct}%` }} /></div>
        {r.retake && <div className="sh-retake-note">{retakeLabel(r.retake)}</div>}
      </div>
      <div className="sh-result-score">
        <b>{r.score}</b>/{r.total}
        <span>{relDayLabel(r.date)}</span>
      </div>
    </a>
  );
}

export default function StudentHome({ student, isDark, onToggleTheme, onLogout, onChangePassword, onAvatarSaved, go, hasSummer }) {
  const [lessonsData, setLessonsData] = useState(undefined); // undefined — грузим, null — недоступно
  const [attempts, setAttempts] = useState(undefined);
  const [hasLabTrainers, setHasLabTrainers] = useState(false);
  const [hasDailyTests, setHasDailyTests] = useState(false);
  const [dailyUnread, setDailyUnread] = useState(0);
  const [avatarOpen, setAvatarOpen] = useState(false);
  const [now, setNow] = useState(() => dayjs());
  const feed = useStereoFeed();
  const install = useInstallAction();

  useEffect(() => {
    let cancelled = false;
    setHasDailyTests(false); setDailyUnread(0);
    const refresh = () => api.getMyDailyTestSummary()
      .then(result => { if (!cancelled) { setHasDailyTests(result.has_tests); setDailyUnread(result.unread || 0); } })
      .catch(() => { /* При ошибке не показываем кнопку без подтверждённых назначений. */ });
    refresh();
    const timer = setInterval(refresh, 60000);
    window.addEventListener('focus', refresh);
    return () => { cancelled = true; clearInterval(timer); window.removeEventListener('focus', refresh); };
  }, [student.id]);

  useEffect(() => {
    let cancelled = false;
    const t = Date.now();
    api.getMyLessons({
      from: new Date(t - 8 * DAY_MS).toISOString(),
      to: new Date(t + 30 * DAY_MS).toISOString(),
    })
      .then((res) => { if (!cancelled) setLessonsData(res); })
      .catch(() => { if (!cancelled) setLessonsData(null); });
    api.getRecentStudentAttempts(student.id)
      .then((res) => { if (!cancelled) setAttempts(res || []); })
      .catch(() => { if (!cancelled) setAttempts([]); });
    return () => { cancelled = true; };
  }, [student.id]);

  // «Идёт сейчас» и отсчёт до урока живут по минутам.
  useEffect(() => {
    const timer = setInterval(() => setNow(dayjs()), 60 * 1000);
    return () => clearInterval(timer);
  }, []);

  const lessons = lessonsData?.lessons || [];
  const groups = lessonsData?.groups || [];
  const groupsById = useMemo(() => new Map(groups.map((g) => [g.id, g])), [groups]);

  const nowLesson = useMemo(() => currentLesson(lessons, now), [lessons, now]);
  const upcoming = useMemo(() => nextLesson(lessons, now), [lessons, now]);
  const todos = useMemo(() => todoList(lessons, attempts || [], now), [lessons, attempts, now]);
  // Каникулы (v3.9.551): несданные работы начавшихся этапов — в список «Сделать».
  const vacation = useVacationTodo(student, hasSummer);
  // Общая работа каникул назначена классу и приходит ещё и тестом группы. Её
  // место — в каникулах, со своим этапом: здесь она стояла бы второй раз и раньше срока.
  const assigned = useMemo(
    () => assignedGroupTests(feed?.tests || [], now).filter((t) => !vacation.blockSessions?.has(t.id)),
    [feed, now, vacation.blockSessions],
  );
  const assignedIds = useMemo(() => new Set(assigned.map((s) => s.id)), [assigned]);
  const unfinished = useMemo(() => unfinishedAttempts(attempts || [], now).filter((s) => !assignedIds.has(s.sessionId)), [attempts, now, assignedIds]);
  const results = useMemo(() => recentResults(attempts || []), [attempts]);
  const retakes = useMemo(() => retakeOffers(attempts || [], now), [attempts, now]);

  const remediationOffers = useRemediationOffers(student.id);
  const loading = lessonsData === undefined || attempts === undefined;
  const name = addressOf(student) || student.name;
  const className = groups.length === 1 ? groups[0].name : (student.student_class || '');
  const groupLabel = (id) => (groups.length > 1 ? groupsById.get(id)?.name : '');

  const rooms = feed?.rooms || [];
  const hasNow = rooms.length > 0 || unfinished.length > 0 || retakes.length > 0 || !!nowLesson;
  const openTodos = todos.filter((r) => !r.done);
  // Домашние тесты и РНО — первыми в «Сделать» (этап 3 DAILY_TESTS_REDESIGN.md).
  const { rows: dailyRows } = useDailyHome(student.id);
  const todoCount = openTodos.length + dailyRows.length + vacation.rows.length;
  const allTodos = useMemo(
    () => [...todos.filter((r) => !r.done), ...vacation.rows, ...todos.filter((r) => r.done)],
    [todos, vacation.rows],
  );
  // Лем (v3.9.566): один на экране, место и поза — по происходящему.
  const hasTodoSection = groups.length > 0 || dailyRows.length > 0 || vacation.rows.length > 0;
  const [seenCheer] = useState(() => readCheer(student.id));
  const lemRaw = useMemo(() => homeLemState({
    now, seed: student.id, nowLesson, upcoming, todos, assigned, vacation, dailyCount: dailyRows.length,
    inVacation: inVacationRange(vacation.range, now), results, seenCheer, hasTodoSection,
  }), [now, student.id, nowLesson, upcoming, todos, assigned, vacation, dailyRows.length, results, seenCheer, hasTodoSection]);
  // Место без своего блока на экране — Лем остаётся в шапке.
  const lemPlaced = (lemRaw.slot === 'tests' && !assigned.length) || (lemRaw.slot === 'todo' && !hasTodoSection)
    || (lemRaw.slot === 'lesson' && !upcoming);
  const lem = loading ? null : (lemPlaced ? { ...lemRaw, slot: 'head', text: lemRaw.text || lemRaw.title } : lemRaw);
  // Анимация Лема на главной — не чаще раза в день на позу (v3.9.587): иначе
  // он махал бы при каждом возвращении из теста.
  const lemOnce = lem ? `home:${student.id}:${lem.pose}` : undefined;
  useEffect(() => {
    if (!lem?.cheerSession || seenCheer?.session === lem.cheerSession) return;
    try {
      localStorage.setItem(cheerKey(student.id), JSON.stringify({ session: lem.cheerSession, day: dayjs().format('YYYY-MM-DD') }));
    } catch { /* приватный режим — порадуется ещё раз */ }
  }, [lem?.cheerSession, seenCheer, student.id]);

  const shownTodos = allTodos.slice(0, TODO_SHOW);
  const hiddenTodos = allTodos.length - shownTodos.length;
  const hasRemediation = remediationOffers.attempts.length > 0 || remediationOffers.error;
  const nothing = !loading && !remediationOffers.loading && !hasRemediation && !hasNow && !groups.length && !results.length
    && !hasTeacherMaterials(feed) && !hasSummer && !assigned.length && !hasLabTrainers && !hasDailyTests;

  const menu = {
    items: [
      { key: 'who', label: <span className="sh-menu-who">{student.name}<br /><small>{student.username}</small></span>, disabled: true },
      { type: 'divider' },
      { key: 'avatar', icon: <CameraOutlined />, label: 'Мой аватар' },
      { key: 'password', icon: <LockOutlined />, label: 'Сменить пароль' },
      ...(install.platform ? [{ key: 'install', icon: <MobileOutlined />, label: 'Установить на телефон' }] : []),
      { key: 'logout', icon: <LogoutOutlined />, label: 'Выйти', danger: true },
    ],
    onClick: ({ key }) => {
      if (key === 'avatar') setAvatarOpen(true);
      if (key === 'logout') onLogout();
      if (key === 'password') onChangePassword();
      if (key === 'install') install.start();
    },
  };

  return (
    <div className="sh">
      {/* Шапка (v3.9.568): строка «дата · класс + кнопки», под ней карточка
          приветствия. Лем стоит в карточке справа на её нижнем краю — под ним
          сплошной фон карточки, а не градиент страницы. */}
      <header className="sh-head">
        <div className="sh-top">
          <div className="sh-date">
            {todayLabel(now)}
            {className && <span className="sh-class">{className}</span>}
          </div>
          <div className="sh-head-actions">
            <button
              type="button"
              className="student-theme-toggle"
              onClick={onToggleTheme}
              title={isDark ? 'Светлая тема' : 'Тёмная тема'}
              aria-label={isDark ? 'Светлая тема' : 'Тёмная тема'}
            >
              {isDark ? <SunOutlined aria-hidden="true" /> : <MoonOutlined aria-hidden="true" />}
            </button>
            <StudentStoryLauncher studentId={student.id} />
            <Dropdown menu={menu} trigger={['click']} placement="bottomRight">
              <button type="button" className="sh-avatar" title="Профиль" aria-label="Профиль">
                <StudentAvatar student={student} size={36} />
              </button>
            </Dropdown>
          </div>
        </div>
        <div className={`sh-hero${lem?.slot === 'head' ? ' sh-hero--lem' : ''}`}>
          <div className="sh-hero-text">
            <div className="sh-hello">{GREETINGS[dayPart(now)]}, {name}!</div>
            {lem?.slot === 'head' && lem.text && <div className="sh-lem-say">{lem.text}</div>}
          </div>
          {lem?.slot === 'head' && (
            <LemMascot key={lem.pose} pose={lem.pose} size={112} className="sh-hero-lem" animate once={lemOnce} />
          )}
        </div>
      </header>

      {hasDailyTests && <Button className="sh-daily-button" size="large" onClick={() => go('daily-tests')}>
        <CalendarOutlined aria-hidden /> Домашние тесты {dailyUnread > 0 && <span aria-label="Непрочитанные уведомления">· {dailyUnread}</span>} <RightOutlined aria-hidden />
      </Button>}

      {avatarOpen && (
        <Suspense fallback={null}>
          <StudentAvatarModal student={student} onClose={() => setAvatarOpen(false)} onSaved={onAvatarSaved} />
        </Suspense>
      )}

      <InstallAppCard />
      <Suspense fallback={null}><StoryRewardCards key={student.id} studentId={student.id} onOpenCollection={() => {
        sessionStorage.setItem(`lemma-artifacts-jump:${student.id}`, '1'); go('gallery');
      }} /></Suspense>
      <Suspense fallback={null}><StoryReplyCards key={student.id} studentId={student.id} onOpenHistory={() => {
        sessionStorage.setItem(`lemma-story-replies-jump:${student.id}`, '1'); go('gallery');
      }} /></Suspense>
      <StudentTrainersFeed key={student.id} studentId={student.id} onPresence={setHasLabTrainers} />

      {/* Пока едут уроки и попытки, лента пуста — без крутилки казалось, что
          у ученика ничего нет или приложение зависло (v3.9.373). */}
      {loading && (
        <div className="sh-loading" role="status">
          <span className="boot-spinner boot-spinner--sm" aria-hidden />
          Загружаем уроки и результаты…
        </div>
      )}

      {hasNow && (
        <Section title="Сейчас">
          <div className="sh-now">
            <LiveRoomCards rooms={rooms} />
            {nowLesson && (
              <div className="sh-now-card sh-now-card--lesson">
                <div className="sh-now-lesson-head">
                  <button type="button" className="sh-now-lesson-link" onClick={() => go('courses', nowLesson)}>
                    <span className="sh-now-badge">идёт урок</span>
                    <span className="sh-now-main">
                      <span className="sh-now-title">{nowLesson.title || 'Урок'}</span>
                      <span className="sh-now-sub">
                        {lessonTimeLabel(nowLesson)}
                        {groupLabel(nowLesson.group) && <> · {groupLabel(nowLesson.group)}</>}
                      </span>
                    </span>
                    <RightOutlined className="sh-now-go" aria-hidden="true" />
                  </button>
                  {nowLesson.conference_url && (
                    <Button type="primary" icon={<VideoCameraOutlined />} href={nowLesson.conference_url} target="_blank" className="sh-btn">
                      Подключиться
                    </Button>
                  )}
                </div>
                <LessonClassmates lessonId={nowLesson.id} studentId={student.id} />
              </div>
            )}
            {unfinished.map((u) => (
              <a key={u.sessionId} className="sh-now-card" href={`/student/${u.sessionId}`}>
                <span className={`sh-now-badge ${u.issued ? 'sh-now-badge--retake' : 'sh-now-badge--test'}`}>
                  {u.issued ? 'новая попытка' : 'не закончен'}
                </span>
                <div className="sh-now-main">
                  <div className="sh-now-title">{u.title}</div>
                  <div className="sh-now-sub">
                    {u.issued ? `учитель дал ещё попытку · ${relDayLabel(u.started, now)}` : `начат ${relDayLabel(u.started, now)}`}
                  </div>
                </div>
                <span className="sh-now-go">{u.issued ? 'Начать' : 'Продолжить'} <RightOutlined /></span>
              </a>
            ))}
            {retakes.map((r) => (
              <a key={`retake-${r.sessionId}`} className="sh-now-card" href={`/student/${r.sessionId}`}>
                <span className="sh-now-badge sh-now-badge--retake">можно пересдать</span>
                <div className="sh-now-main">
                  <div className="sh-now-title">{r.title}</div>
                  <div className="sh-now-sub">
                    {r.pct != null ? `лучший результат ${r.pct}% · ` : ''}{retakeLabel(r).replace('Можно пересдать · ', '')}
                  </div>
                </div>
                <span className="sh-now-go">Пересдать <RightOutlined /></span>
              </a>
            ))}
          </div>
        </Section>
      )}

      {assigned.length > 0 && (
        <Section title={`Тесты от учителя · ${assigned.length}`}>
          <div className="sh-card sh-list">
            {lem?.slot === 'tests' && <LemHint lem={lem} once={lemOnce} />}
            {assigned.map((test) => (
              <div key={test.id} className="sh-todo">
                <div className="sh-todo-icon"><PlayCircleOutlined /></div>
                <div className="sh-todo-main">
                  <div className="sh-todo-title">{test.title}</div>
                  <div className={`sh-todo-due${test.overdue ? ' sh-assigned-overdue' : ''}`}>{test.dueLabel}</div>
                  {test.status === 'started' && <div className="sh-todo-due">Начат, ответы ещё не отправлены</div>}
                </div>
                <Button size="small" type="primary" className="sh-btn" href={`/student/${test.id}`}>{test.action}</Button>
              </div>
            ))}
          </div>
        </Section>
      )}

      {(groups.length > 0 || dailyRows.length > 0 || vacation.rows.length > 0) && (
        <Section
          title={todoCount ? `Сделать · ${todoCount}` : 'Сделать'}
          extra={groups.length > 0 ? <MoreLink onClick={() => go('courses')}>Уроки и ДЗ</MoreLink> : null}
        >
          {allTodos.length === 0 && dailyRows.length === 0
            ? <div className="sh-empty">Домашних заданий нет.</div>
            : (
              <div className="sh-card sh-list">
                {lem?.slot === 'todo' && <LemHint lem={lem} once={lemOnce} />}
                <StudentDailyTodo rows={dailyRows} go={go} />
                {shownTodos.map((row) => <TodoRow key={row.key} row={row} />)}
                {hiddenTodos > 0 && (
                  <button type="button" className="sh-list-more" onClick={() => go('courses')}>
                    Ещё {hiddenTodos} — во всех уроках
                  </button>
                )}
              </div>
            )}
        </Section>
      )}

      {upcoming && (
        <Section title="Ближайший урок">
          <button type="button" className={`sh-card sh-lesson${lem?.slot === 'lesson' ? ' sh-lesson--lem' : ''}`} onClick={() => go('courses')}>
            <div className="sh-lesson-date">
              <span className="sh-lesson-day">{dayjs(upcoming.date_plan).format('D')}</span>
              <span className="sh-lesson-mon">{dayjs(upcoming.date_plan).locale('ru').format('MMM')}</span>
            </div>
            <div className="sh-lesson-main">
              <div className="sh-lesson-title">{upcoming.title || 'Урок'}</div>
              <div className="sh-lesson-sub">
                <ClockCircleOutlined /> {lessonTimeLabel(upcoming)}
                {groupLabel(upcoming.group) && <> · {groupLabel(upcoming.group)}</>}
              </div>
              <div className="sh-lesson-until">{untilLabel(upcoming, now)}</div>
            </div>
            {lem?.slot === 'lesson' && <LemMascot pose={lem.pose} size={80} className="sh-lesson-lem" animate once={lemOnce} />}
            <RightOutlined className="sh-lesson-arrow" />
          </button>
        </Section>
      )}

      {hasSummer && (
        <Section title="Каникулярное задание">
          <button type="button" className="sh-card sh-lesson" onClick={() => go('program')}>
            <span className="sh-summer-icon"><CalendarOutlined /></span>
            <div className="sh-lesson-main">
              <div className="sh-lesson-title">Моя программа на каникулы</div>
              <div className="sh-lesson-sub">
                {vacation.due > 0
                  ? (vacation.rows.length
                    ? `Сделано ${vacation.done} из ${vacation.due} · осталось ${vacation.rows.length}`
                    : `Всё, что пора, сделано: ${vacation.done} из ${vacation.due}`)
                  : 'Задания по неделям и что уже сделано'}
              </div>
            </div>
            <RightOutlined className="sh-lesson-arrow" />
          </button>
        </Section>
      )}

      {hasTeacherMaterials(feed) && (
        <Section title="От учителя">
          <div className="sh-materials"><TeacherMaterials feed={feed} /></div>
        </Section>
      )}

      {results.length > 0 && (
        <Section title="Последние результаты" extra={<MoreLink onClick={() => go('progress')}>Весь прогресс</MoreLink>}>
          <div className="sh-card sh-list">
            {results.map((r) => <ResultRow key={r.sessionId} r={r} />)}
          </div>
        </Section>
      )}

      {nothing && (
        <div className="sh-card sh-welcome">
          <FundProjectionScreenOutlined className="sh-welcome-icon" />
          <div className="sh-welcome-title">Пока здесь пусто</div>
          <div className="sh-welcome-text">
            Здесь появятся домашние задания, ближайшие уроки и результаты тестов,
            когда учитель откроет их твоему классу.
          </div>
        </div>
      )}

      <StudentRemediationOffers {...remediationOffers} />

      {install.modal}
    </div>
  );
}
