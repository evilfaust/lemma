import { useState, useMemo, useEffect, lazy, Suspense } from 'react';
import { App, ConfigProvider, Button, notification, theme } from 'antd';
import { ArrowLeftOutlined, TrophyOutlined, BarChartOutlined, CalendarOutlined, HomeOutlined, SunOutlined, MoonOutlined, LoginOutlined, ReadOutlined } from '@ant-design/icons';

// Нижнее меню кабинета ученика (показывается залогиненному на всех экранах, кроме теста).
// go(key) — навигация: в кабинете меняет homeView, на странице сессии ведёт на /student/.
// «Выйти» — в меню профиля на главной (v3.9.316), каникулярное — только пока есть программа.
function StudentBottomNav({ active, go, hasSummer }) {
  const Item = ({ k, icon, label }) => (
    <button
      type="button"
      className={`student-bnav-item${active === k ? ' is-active' : ''}`}
      style={{ minWidth: 0 }}
      onClick={() => go(k)}
    >
      {icon}
      <span style={{ maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis' }}>{label}</span>
    </button>
  );
  return (
    <nav className="student-bnav">
      <Item k="home" icon={<HomeOutlined />} label="Главная" />
      <Item k="courses" icon={<ReadOutlined />} label="Уроки" />
      {hasSummer && <Item k="program" icon={<CalendarOutlined />} label="Каникулы" />}
      <Item k="progress" icon={<BarChartOutlined />} label="Прогресс" />
      <Item k="gallery" icon={<TrophyOutlined />} label="Достижения" />
    </nav>
  );
}

// Каникулярное задание видно, пока у ученика есть текущая программа: по датам
// каникул и сроку кампании (зимой, весной, летом), а не по месяцам года.
function useHasSummerProgram(student) {
  const [has, setHas] = useState(false);
  useEffect(() => {
    if (!student?.id) { setHas(false); return undefined; }
    let cancelled = false;
    api.getCurrentStudyProgram(student.id)
      .then((cur) => { if (!cancelled) setHas(!!cur); })
      .catch(() => { if (!cancelled) setHas(false); });
    return () => { cancelled = true; };
  }, [student?.id]);
  return has;
}

// Кнопка смены темы в правом верхнем углу (на всех экранах ученика).
function ThemeCornerBtn({ isDark, onToggle }) {
  return (
    <button
      type="button"
      className="student-theme-toggle student-theme-corner"
      onClick={onToggle}
      title={isDark ? 'Светлая тема' : 'Тёмная тема'}
    >
      {isDark ? <SunOutlined /> : <MoonOutlined />}
    </button>
  );
}
import { useStudentSession } from './hooks/useStudentSession';
import StudentAuthPage from './components/student/StudentAuthPage';
import StudentPasswordChange from './components/student/StudentPasswordChange';
import StudentEntryPage from './components/student/StudentEntryPage';
import { api } from './services/pocketbase';
import { useAppUpdate, AppUpdateBanner } from './student/pwa/useAppUpdate';
import { isCabinetPath } from './student/pwa/appUpdate';
import { InstallAppCard } from './student/pwa/InstallApp';
import BootSpinner from './student/pwa/BootSpinner';
import PullToRefresh from './student/pwa/PullToRefresh';
import MarathonLiveBoard from './components/marathon/MarathonLiveBoard';
import StudentHome from './components/student/StudentHome';
import { roomCodeFromPath, manualIdFromPath } from './utils/stereo/room';
import { CUBE_MANUAL_SET_TITLE, manualSetIdFromPath } from './utils/stereo/manualSetLink';
import { workFromLocation } from './utils/geometryWorkLink';
import { showFromLocation } from './utils/workShowLink';
import { articleIdFromPath } from './utils/theoryLink';
import { studentWorkTitle } from './utils/studentWorkTitle';
import { trainerFromPath, trainerByKey } from './utils/lab/trainers';

// Экраны выдачи и разделы кабинета — отдельными чанками (v3.9.374): с ними
// в старт уезжали markdown, KaTeX и движок стереометрии, а на главной они не
// нужны. Старт ученика 857 → ~350 КБ сжатых скриптов.
const StudentTestPage = lazy(() => import('./components/student/StudentTestPage'));
const StudentMCTestPage = lazy(() => import('./components/student/StudentMCTestPage'));
const StudentResultPage = lazy(() => import('./components/student/StudentResultPage'));
const AchievementGallery = lazy(() => import('./components/student/AchievementGallery'));
const StudentProgressPage = lazy(() => import('./components/student/StudentProgressPage'));
const StudentSummerProgram = lazy(() => import('./components/student/StudentSummerProgram'));
const StudentCoursePortal = lazy(() => import('./components/student/StudentCoursePortal'));
const StudentDailyTests = lazy(() => import('./components/student/StudentDailyTests'));
// Эфир стереочертежа — отдельный чанк: у остальных учеников он не грузится.
const StudentStereoBoard = lazy(() => import('./components/stereo/StudentStereoBoard'));
const StudentStereoManual = lazy(() => import('./components/stereo/StudentStereoManual'));
const StudentCubeManualSet = lazy(() => import('./components/stereo/StudentCubeManualSet'));
const StudentGeometryWork = lazy(() => import('./components/geometry/student/StudentGeometryWork'));
// Работа в режиме показа (только условия, без выдачи) — /r/<id>
const StudentWorkShow = lazy(() => import('./components/student/StudentWorkShow'));
const StudentTrainerLab = lazy(() => import('./components/lab/trainer/StudentTrainerLab'));
// Статья теории по ссылке — отдельный чанк (markdown + KaTeX + стили темы).
const StudentTheoryArticle = lazy(() => import('./components/theory/StudentTheoryArticle'));
import 'katex/dist/katex.min.css';
import './StudentApp.css';

function StudentHomeLanding({ isDark, onToggleTheme, student, authChecked, onAuthSuccess, onLogout, hasSummer }) {
  const [dailyReturn] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('v') === 'daily-tests' ? { assignment: params.get('assignment') || '' } : null;
  });
  const [homeView, setHomeView] = useState(() => {
    const v = new URLSearchParams(window.location.search).get('v');
    return ['program', 'progress', 'gallery', 'courses', 'daily-tests'].includes(v) ? v : null;
  });

  // «Подробнее» у результата в уроке ведёт на экран результата выдачи; попытку
  // без выдачи открывает разбор в «Прогрессе» (v3.9.358).
  const [progressAttempt, setProgressAttempt] = useState(null);
  const [lessonTarget, setLessonTarget] = useState(null);
  const [solvingDaily, setSolvingDaily] = useState(false);

  // Минимальный псевдо-session для страниц прогресса/галереи
  const homeStudentSession = useMemo(() => ({ student, attempt: null, session: null }), [student]);

  const handleAuthSuccess = (s) => {
    onAuthSuccess(s);
    setHomeView(dailyReturn ? 'daily-tests' : null);
    if (dailyReturn) window.history.replaceState(null, '', `/student/?v=daily-tests${dailyReturn.assignment ? `&assignment=${encodeURIComponent(dailyReturn.assignment)}` : ''}`);
  };

  const go = (k, lesson = null) => {
    if (k !== 'progress') setProgressAttempt(null);
    setLessonTarget(lesson);
    setHomeView(k === 'home' ? null : k);
    const url = new URL(window.location.href);
    if (k === 'home') url.searchParams.delete('v'); else url.searchParams.set('v', k);
    url.searchParams.delete('assignment');
    window.history.replaceState(null, '', url.pathname + url.search);
    window.scrollTo(0, 0);
  };
  const navBar = <StudentBottomNav active={homeView || 'home'} go={go} hasSummer={hasSummer || homeView === 'program'} />;
  const themeCorner = <ThemeCornerBtn isDark={isDark} onToggle={onToggleTheme} />;
  const backBar = (
    <div className="student-top-bar">
      <div className="student-top-bar-left">
        <button
          className="student-theme-toggle student-top-bar-back"
          onClick={() => setHomeView(null)}
          title="Назад"
        >
          <ArrowLeftOutlined />
          <span className="student-top-bar-back-label">Назад</span>
        </button>
      </div>
      <div className="student-top-bar-right">{themeCorner}</div>
    </div>
  );

  // ---- Страница авторизации ----
  if (homeView === 'login' || homeView === 'register') {
    return (
      <div className={`student-app${isDark ? ' student-theme-dark' : ''}`}>
        {backBar}
        <StudentAuthPage onAuthSuccess={handleAuthSuccess} initialTab={homeView} cabinet />
      </div>
    );
  }

  // ---- Смена пароля (меню профиля) ----
  if (homeView === 'password' && student) {
    return (
      <div className={`student-app${isDark ? ' student-theme-dark' : ''}`}>
        {backBar}
        <StudentPasswordChange
          student={student}
          voluntary
          onDone={(rec) => { onAuthSuccess(rec); setHomeView(null); }}
          onLater={() => setHomeView(null)}
        />
      </div>
    );
  }

  // ---- Разделы кабинета ----
  const SECTIONS = {
    courses: () => (
      <StudentCoursePortal
        student={student}
        initialLesson={lessonTarget}
        onOpenAttempt={(id, path) => {
          // Экран результата выдачи — как с главной; без выдачи — разбор в «Прогрессе»
          if (path) { window.location.assign(path); return; }
          setProgressAttempt(id); go('progress');
        }}
      />
    ),
    program: () => <StudentSummerProgram student={student} />,
    'daily-tests': () => <StudentDailyTests student={student} onSolvingChange={setSolvingDaily} />,
    progress: () => <StudentProgressPage studentSession={homeStudentSession} initialAttemptId={progressAttempt} />,
    gallery: () => <AchievementGallery studentSession={homeStudentSession} />,
  };
  if (student && SECTIONS[homeView]) {
    return (
      <div className={`student-app student-has-bnav${isDark ? ' student-theme-dark' : ''}`}>
        {themeCorner}
        <Suspense fallback={<BootSpinner inline />}>
          {SECTIONS[homeView]()}
        </Suspense>
        {!solvingDaily && navBar}
      </div>
    );
  }

  const legal = (
    <div className="student-home-legal">
      Lemma &copy; 2026 Oleg Pavlyuchenko ·{' '}
      <a href="https://github.com/evilfaust/lemma" target="_blank" rel="noreferrer">
        AGPL-3.0, исходный код
      </a>
    </div>
  );

  // ---- Главная вошедшего: лента «что делать» (v3.9.316) ----
  if (student) {
    return (
      <div className={`student-home student-home--cabinet student-has-bnav${isDark ? ' student-theme-dark' : ''}`}>
        <StudentHome
          student={student}
          isDark={isDark}
          onToggleTheme={onToggleTheme}
          onLogout={onLogout}
          onChangePassword={() => go('password')}
          onAvatarSaved={onAuthSuccess}
          go={go}
          hasSummer={hasSummer}
        />
        {legal}
        {navBar}
      </div>
    );
  }

  // ---- Гость: вход или регистрация ----
  return (
    <div className={`student-home${isDark ? ' student-theme-dark' : ''}`}>
      {themeCorner}
      <div className="student-home-card">
        <div className="student-home-logo">
          <img src="/lemma-logo-v2.png" alt="Лемма" />
        </div>
        <h1 className="student-home-title">Кабинет ученика</h1>
        <p className="student-home-guest-lead">
          Уроки, домашние задания и результаты тестов — в одном месте.
        </p>

        {authChecked && (
          <>
            <Button
              type="primary"
              className="student-home-guest-login"
              icon={<LoginOutlined />}
              onClick={() => setHomeView('login')}
            >
              Войти
            </Button>
            <button type="button" className="student-home-guest-register" onClick={() => setHomeView('register')}>
              Нет логина? <b>Зарегистрироваться</b>
            </button>
          </>
        )}

      </div>
      <InstallAppCard className="pwa-install--guest" />
      {legal}
    </div>
  );
}

// Цвет строки состояния телефона — под тему (в установленном приложении она видна).
const THEME_COLOR = { light: '#f8f9ff', dark: '#0d0d1a' };

function StudentScreens() {
  // Detect marathon-live route: /student/marathon-live/{marathonId}
  const marathonLiveMatch = useMemo(
    () => window.location.pathname.match(/\/student\/marathon-live\/([^/]+)/),
    []
  );
  // Эфир стереочертежа: /b/{code} (или /student/b/{code})
  const stereoCode = useMemo(() => roomCodeFromPath(window.location.pathname), []);
  // Пошаговое пособие: /s/{id} (или /student/s/{id})
  const manualId = useMemo(() => manualIdFromPath(window.location.pathname), []);
  const manualSetId = useMemo(() => manualSetIdFromPath(window.location.pathname), []);
  // Работа по геометрии: /w/{id} (или /student/w/{id}), вариант — ?v=N
  const geoWork = useMemo(() => workFromLocation(window.location.pathname, window.location.search), []);
  // Работа в режиме показа: /r/{id} (или /student/r/{id}), вариант — ?v=N
  const shownWork = useMemo(() => showFromLocation(window.location.pathname, window.location.search), []);
  // Статья теории по ссылке: /t/{id} (или /student/t/{id})
  const theoryArticleId = useMemo(() => articleIdFromPath(window.location.pathname), []);
  // Тренажёры лаборатории: /student/lab/<ключ>; /student/lab-interval — метод интервалов
  const labTrainer = useMemo(() => trainerFromPath(window.location.pathname), []);

  const generateDeviceId = () => {
    if (globalThis.crypto?.randomUUID) {
      return globalThis.crypto.randomUUID();
    }

    if (globalThis.crypto?.getRandomValues) {
      const bytes = new Uint8Array(16);
      globalThis.crypto.getRandomValues(bytes);
      // RFC 4122 variant and version 4
      bytes[6] = (bytes[6] & 0x0f) | 0x40;
      bytes[8] = (bytes[8] & 0x3f) | 0x80;
      const hex = Array.from(bytes, b => b.toString(16).padStart(2, '0'));
      return `${hex.slice(0, 4).join('')}-${hex.slice(4, 6).join('')}-${hex.slice(6, 8).join('')}-${hex.slice(8, 10).join('')}-${hex.slice(10, 16).join('')}`;
    }

    return `device-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  };

  // Извлекаем sessionId из URL: /student/{sessionId}
  // marathon-live — специальный маршрут, не является sessionId
  const sessionId = useMemo(() => {
    if (marathonLiveMatch || stereoCode || manualId || manualSetId || geoWork || shownWork || theoryArticleId || labTrainer) return '';
    const parts = window.location.pathname.split('/student/');
    return parts[1]?.split('/')[0] || '';
  }, [marathonLiveMatch, stereoCode, manualId, manualSetId, geoWork, shownWork, theoryArticleId, labTrainer]);

  // device_id: генерируем или берём из localStorage
  const [deviceId] = useState(() => {
    let id = localStorage.getItem('ege_device_id');
    if (!id) {
      id = generateDeviceId();
      localStorage.setItem('ege_device_id', id);
    }
    return id;
  });

  const [student, setStudent] = useState(null);
  const [authChecked, setAuthChecked] = useState(false);
  const { modal } = App.useApp();

  // Тема: светлая / тёмная
  const [isDark, setIsDark] = useState(() => localStorage.getItem('student-theme') === 'dark');
  const toggleTheme = () => {
    setIsDark(prev => {
      const next = !prev;
      localStorage.setItem('student-theme', next ? 'dark' : 'light');
      return next;
    });
  };

  useEffect(() => {
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = isDark ? THEME_COLOR.dark : THEME_COLOR.light;
    // Фон под страницей (видно при оттягивании) — в тон теме; класс ставит
    // ещё заставка в student.html.
    document.documentElement.classList.toggle('boot-dark', isDark);
  }, [isDark]);

  // Проверить авторизацию при загрузке
  useEffect(() => {
    if (api.isStudentAuthenticated()) {
      setStudent(api.getAuthStudent());
      // Продлить вход: установленное приложение открывают неделями без входа,
      // и без продления токен однажды истёк бы посреди недели (v3.9.369).
      api.refreshStudentAuth().then((rec) => {
        if (rec === null) setStudent(null);
        else if (rec) setStudent(rec);
      });
    }
    setAuthChecked(true);
  }, []);

  const [remediationAttemptId] = useState(() => new URLSearchParams(window.location.search).get('remediation'));
  const studentSession = useStudentSession(authChecked ? sessionId : null, deviceId, student?.id || null, remediationAttemptId);
  const { attempt, session } = studentSession;
  const [viewOverride, setViewOverride] = useState(null); // Для ручной смены экрана (например, галерея)
  // Пароль выдал учитель → «Придумай свой пароль»; «Позже» — до конца вкладки (v3.9.294).
  const [pwLater, setPwLater] = useState(() => {
    try { return sessionStorage.getItem('student.pwLater') === '1'; } catch { return false; }
  });
  const postponePassword = () => {
    try { sessionStorage.setItem('student.pwLater', '1'); } catch { /* приватный режим */ }
    setPwLater(true);
  };
  const canOpenAchievements = !!attempt;
  const hasSummer = useHasSummerProgram(student);

  const handleAuthSuccess = (authStudent) => {
    setStudent(authStudent);
  };

  const handleLogout = () => {
    api.logoutStudent();
    setStudent(null);
    window.location.reload(); // Перезагрузить для сброса состояния
  };

  // Определяем текущий экран на основе состояния attempt
  const currentView = useMemo(() => {
    if (!authChecked) return 'loading';
    if (!student) return 'auth';
    if (viewOverride) return viewOverride;
    if (!attempt) return 'entry';
    if (attempt.status === 'started') return 'test';
    return 'result'; // submitted или corrected
  }, [authChecked, student, attempt, viewOverride]);

  // Пока ученик решает, заранее тянем экран результата: после «Отправить»
  // он нужен сразу, а сеть у ученика может быть плохой (v3.9.374).
  useEffect(() => {
    if (currentView === 'test') import('./components/student/StudentResultPage').catch(() => {});
  }, [currentView]);

  if (marathonLiveMatch) {
    return <MarathonLiveBoard marathonId={marathonLiveMatch[1]} />;
  }

  if (theoryArticleId) {
    return (
      <Suspense fallback={<BootSpinner />}>
        <StudentTheoryArticle id={theoryArticleId} />
      </Suspense>
    );
  }

  if (geoWork) {
    return (
      <Suspense fallback={<BootSpinner />}>
        <StudentGeometryWork id={geoWork.id} variant={geoWork.variant} />
      </Suspense>
    );
  }

  if (shownWork) {
    return (
      <Suspense fallback={<BootSpinner />}>
        <StudentWorkShow id={shownWork.id} variant={shownWork.variant} />
      </Suspense>
    );
  }

  if (manualId) {
    return (
      <Suspense fallback={<BootSpinner />}>
        <StudentStereoManual id={manualId} />
      </Suspense>
    );
  }

  if (stereoCode) {
    return (
      <Suspense fallback={<BootSpinner />}>
        <StudentStereoBoard code={stereoCode} />
      </Suspense>
    );
  }

  if (currentView === 'loading') {
    return <BootSpinner />;
  }

  const antdTheme = {
    token: { colorPrimary: '#4361ee', fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, sans-serif' },
    algorithm: isDark ? theme.darkAlgorithm : theme.defaultAlgorithm,
  };

  if (student?.must_change_password && !pwLater) {
    return (
      <ConfigProvider theme={antdTheme}>
        <div className={`student-app${isDark ? ' student-theme-dark' : ''}`}>
          <StudentPasswordChange student={student} onDone={setStudent} onLater={postponePassword} />
        </div>
      </ConfigProvider>
    );
  }

  if (labTrainer) {
    return (
      <ConfigProvider theme={antdTheme}>
        <div className={`student-app${isDark ? ' student-theme-dark' : ''}`}>
          {!student ? <><div style={{ padding: 16 }}><a href="/student/">← Главная</a></div><StudentAuthPage sessionTitle={`Тренажёр · ${trainerByKey(labTrainer).title}`} onAuthSuccess={handleAuthSuccess} inline /></> :
            <Suspense fallback={<BootSpinner />}><StudentTrainerLab key={student.id} trainer={labTrainer} /></Suspense>}
        </div>
      </ConfigProvider>
    );
  }

  if (manualSetId) {
    if (student) {
      return (
        <Suspense fallback={<BootSpinner />}>
          <StudentCubeManualSet key={`${student.id}:${manualSetId}`} id={manualSetId} />
        </Suspense>
      );
    }
    return (
      <ConfigProvider theme={antdTheme}>
        <div className={`student-app${isDark ? ' student-theme-dark' : ''}`}>
          <div style={{ padding: 16 }}><a href="/student/">← Главная</a></div>
          <StudentAuthPage sessionTitle={CUBE_MANUAL_SET_TITLE} onAuthSuccess={handleAuthSuccess} inline />
        </div>
      </ConfigProvider>
    );
  }

  if (!sessionId) {
    return (
      <ConfigProvider theme={antdTheme}>
        <StudentHomeLanding
          isDark={isDark}
          onToggleTheme={toggleTheme}
          student={student}
          authChecked={authChecked}
          onAuthSuccess={handleAuthSuccess}
          onLogout={handleLogout}
          hasSummer={hasSummer}
        />
      </ConfigProvider>
    );
  }

  const showSessionNav = !!student && !['test', 'auth'].includes(currentView);
  const sessionNavActive = currentView === 'progress' ? 'progress' : currentView === 'gallery' ? 'gallery' : null;
  const goCabinet = (k) => {
    const map = {
      home: '/student/', courses: '/student/?v=courses', program: '/student/?v=program',
      progress: '/student/?v=progress', gallery: '/student/?v=gallery',
      'daily-tests': '/student/?v=daily-tests',
    };
    window.location.href = map[k] || '/student/';
  };
  // Уйти посреди теста: ответы уже на устройстве и в попытке на сервере,
  // а недорешённый тест главная показывает в «Сейчас» — к нему можно вернуться.
  const confirmLeaveTest = (e) => {
    e.preventDefault();
    modal.confirm({
      title: 'Выйти на главную?',
      content: 'Ответы сохранятся — работу можно будет продолжить с главной.',
      okText: 'На главную',
      cancelText: 'Остаться',
      onOk: () => { window.location.href = '/student/'; },
    });
  };

  return (
    <ConfigProvider theme={antdTheme}>
      <div className={`student-app${showSessionNav ? ' student-has-bnav' : ''}${isDark ? ' student-theme-dark' : ''}`}>
        {/* Верхняя панель: «Главная» (где нет нижнего меню), «Назад» (для
            прогресса/галереи) + тема в углу. С v3.9.372 — на каждом экране
            выдачи, и на входе тоже: в установленном приложении нет кнопки
            «назад», а без входа нет и нижнего меню. */}
        <div className="student-top-bar">
          <div className="student-top-bar-left">
            {!showSessionNav && (
              <a
                className="student-theme-toggle student-top-bar-back"
                href="/student/"
                title="Главная"
                onClick={currentView === 'test' ? confirmLeaveTest : undefined}
              >
                <HomeOutlined />
                <span className="student-top-bar-back-label">Главная</span>
              </a>
            )}
            {(currentView === 'gallery' || currentView === 'progress') && (
              <button
                className="student-theme-toggle student-top-bar-back"
                onClick={() => setViewOverride(null)}
                title="Назад"
              >
                <ArrowLeftOutlined />
                <span className="student-top-bar-back-label">Назад</span>
              </button>
            )}
          </div>
          <div className="student-top-bar-right">
            <button
              className="student-theme-toggle"
              onClick={toggleTheme}
              title={isDark ? 'Светлая тема' : 'Тёмная тема'}
            >
              {isDark ? <SunOutlined /> : <MoonOutlined />}
            </button>
          </div>
        </div>

        {currentView === 'auth' && (
          <StudentAuthPage
            onAuthSuccess={handleAuthSuccess}
            sessionTitle={studentWorkTitle(session, '')}
            session={session}
          />
        )}

        {currentView === 'entry' && (
          <StudentEntryPage
            sessionId={sessionId}
            deviceId={deviceId}
            studentSession={studentSession}
          />
        )}

        <Suspense fallback={<BootSpinner inline />}>
          {currentView === 'test' && (
            session?.mc_test
              ? <StudentMCTestPage key={attempt.id} studentSession={studentSession} />
              : <StudentTestPage key={attempt.id} studentSession={studentSession} />
          )}

          {currentView === 'result' && (
            <StudentResultPage
              studentSession={studentSession}
              sessionId={sessionId}
              deviceId={deviceId}
              onNavigateToGallery={() => setViewOverride('gallery')}
            />
          )}

          {currentView === 'gallery' && (
            <AchievementGallery
              studentSession={studentSession}
            />
          )}

          {currentView === 'progress' && (
            <StudentProgressPage
              studentSession={studentSession}
            />
          )}
        </Suspense>

        {showSessionNav && (
          <StudentBottomNav active={sessionNavActive} go={goCabinet} hasSummer={hasSummer} />
        )}
      </div>
    </ConfigProvider>
  );
}

/**
 * Ученическое приложение целиком. Обёртка над экранами — ради обновления на
 * телефоне (PWA, v3.9.369): проверка версии работает на любом экране, а
 * плашка «Вышло обновление» не зависит от того, какой экран сейчас открыт.
 */
function StudentApp() {
  const update = useAppUpdate({ refreshOnResume: isCabinetPath(window.location.pathname) });
  return (
    <>
      <StudentScreens />
      <AppUpdateBanner update={update} />
      <PullToRefresh />
    </>
  );
}

export default StudentApp;
