import { lazy, Suspense, useState, useEffect, useCallback, useMemo } from 'react';
import {
  BrowserRouter, Routes, Route, Navigate,
  useNavigate, useLocation, useParams, useSearchParams, Outlet,
} from 'react-router-dom';
import { Layout, Menu, ConfigProvider, Spin, Drawer, Button, Grid, Breadcrumb } from 'antd';
import { hybridTheme } from './theme/hybrid';
import ErrorBoundary from './components/ErrorBoundary';
import {
  FileTextOutlined, FileSearchOutlined, BookOutlined, FileAddOutlined, ThunderboltOutlined,
  UploadOutlined, ImportOutlined, DatabaseOutlined, SolutionOutlined, EditOutlined, EllipsisOutlined,
  TeamOutlined, TrophyOutlined, BarChartOutlined, ReadOutlined, PlayCircleOutlined,
  SnippetsOutlined, FolderOutlined, CompassOutlined, UnorderedListOutlined, CheckSquareOutlined,
  FormOutlined, QrcodeOutlined, PictureOutlined, UserOutlined,
  BranchesOutlined, KeyOutlined,
  FunctionOutlined, AppstoreOutlined, BulbOutlined, MenuOutlined,
  MenuFoldOutlined, MenuUnfoldOutlined,
  ExperimentOutlined, HomeOutlined, CalendarOutlined, ProfileOutlined,
  FilterOutlined, CodeSandboxOutlined, RadiusSettingOutlined,
  BorderOutlined, IdcardOutlined, MessageOutlined,
} from '@ant-design/icons';
// ── Ленивая загрузка страниц-компонентов ────────────────────────────────────
// Все компоненты ниже используются ТОЛЬКО как элементы маршрутов (через page-
// wrapper'ы или напрямую в <Route element>). Грузим их по требованию, чтобы не
// раздувать главный бандл. Граница Suspense — вокруг <Outlet/> в AppLayout.
// Шелл-компоненты (LoginPage, ProtectedRoute, UserMenu, контексты) остаются
// статическими импортами — они нужны на каждом экране.
const TaskList = lazy(() => import('./components/TaskList'));
const TaskDesk = lazy(() => import('./components/task-desk/TaskDesk'));
const TaskBasketBar = lazy(() => import('./components/task-basket/TaskBasketBar'));
const TodayDashboard = lazy(() => import('./components/workspace/TodayDashboard'));
const AssignmentPage = lazy(() => import('./components/workspace/AssignmentPage'));
const GroupManager = lazy(() => import('./components/workspace/GroupManager'));
const GroupDetail = lazy(() => import('./components/workspace/GroupDetail'));
const GradeJournal = lazy(() => import('./components/workspace/GradeJournal'));
const YearRolloverWizard = lazy(() => import('./components/workspace/rollover/YearRolloverWizard'));
const KtpList = lazy(() => import('./components/workspace/KtpList'));
const KtpEditor = lazy(() => import('./components/workspace/KtpEditor'));
const TeacherCalendar = lazy(() => import('./components/workspace/TeacherCalendar'));
const NotesWorkspace = lazy(() => import('./components/workspace/NotesWorkspace'));
const TodosPage = lazy(() => import('./components/workspace/TodosPage'));
const MaterialsLibrary = lazy(() => import('./components/workspace/MaterialsLibrary'));
const VacationCampaignList = lazy(() => import('./components/workspace/summer/VacationCampaignList'));
const VacationCampaignDetail = lazy(() => import('./components/workspace/summer/VacationCampaignDetail'));
const SummerProgramList = lazy(() => import('./components/workspace/summer/SummerProgramList'));
const StudentProgramEditor = lazy(() => import('./components/workspace/summer/StudentProgramEditor'));
const TaskSheetGenerator = lazy(() => import('./components/OralWorksheetGenerator'));
const TaskGeneratorCatalog = lazy(() => import('./components/TaskGeneratorCatalog'));
const TestWorkGenerator = lazy(() => import('./components/TestWorkGenerator'));
const EntranceTestGenerator = lazy(() => import('./components/EntranceTestGenerator'));
const EgeVariantGenerator = lazy(() => import('./components/EgeVariantGenerator'));
const TextTaskGenerator = lazy(() => import('./components/text-tasks/TextTaskGenerator'));
const EgeProfileVariantGenerator = lazy(() => import('./components/EgeProfileVariantGenerator'));
const OgeVariantGenerator = lazy(() => import('./components/OgeVariantGenerator'));
const TaskBank = lazy(() => import('./components/bank/TaskBank'));
const TheoryBrowser = lazy(() => import('./components/TheoryBrowser'));
const TheoryEditor = lazy(() => import('./components/TheoryEditor'));
const ExcalidrawSection = lazy(() => import('./components/ExcalidrawSection'));
const TheoryArticleView = lazy(() => import('./components/TheoryArticleView'));
const TheoryCategoryManager = lazy(() => import('./components/TheoryCategoryManager'));
const TheoryPrintBuilder = lazy(() => import('./components/TheoryPrintBuilder'));
const ListokLibrary = lazy(() => import('./components/listki/ListokLibrary'));
const ListokView = lazy(() => import('./components/listki/ListokView'));
const ListokEditor = lazy(() => import('./components/listki/ListokEditor'));
const TaskImporter = lazy(() => import('./components/TaskImporter'));
const WorkManager = lazy(() => import('./components/WorkManager'));
const HermesPage = lazy(() => import('./components/hermes/HermesPage'));
const WorkResultsPage = lazy(() => import('./components/works/WorkResultsPage'));
const WorkImporter = lazy(() => import('./components/work-import/WorkImporter'));
const WorkEditorPage = lazy(() => import('./components/WorkEditorPage'));
const StudentProgressDashboard = lazy(() => import('./components/StudentProgressDashboard'));
const StudentDetailPage = lazy(() => import('./components/StudentDetailPage'));
const AchievementManager = lazy(() => import('./components/AchievementManager'));
const GeometryTaskList = lazy(() => import('./components/GeometryTaskList'));
const GeometryTopicManager = lazy(() => import('./components/geometry/GeometryTopicManager'));
const GeometryWorksPage = lazy(() => import('./components/geometry/works/GeometryWorksPage'));
const GeometryWorkEditor = lazy(() => import('./components/geometry/works/GeometryWorkEditor'));
const SectionGenerator = lazy(() => import('./components/geometry/sections/SectionGenerator'));
const StereoEditor = lazy(() => import('./components/stereo/StereoEditor'));
const PlanimEditor = lazy(() => import('./components/planim/PlanimEditor'));
const TDFManager = lazy(() => import('./components/tdf/TDFManager'));
const TDFEditor = lazy(() => import('./components/tdf/TDFEditor'));
const TDFVariantBuilder = lazy(() => import('./components/tdf/TDFVariantBuilder'));
const FormulaSheetGenerator = lazy(() => import('./components/FormulaSheetGenerator'));
const QRWorksheetGenerator = lazy(() => import('./components/QRWorksheetGenerator'));
const PixelArtWorksheet = lazy(() => import('./components/PixelArtWorksheet'));
const TeamPixelArtWorksheet = lazy(() => import('./components/TeamPixelArtWorksheet'));
const RouteSheetGenerator = lazy(() => import('./components/RouteSheetGenerator'));
const ErrorHeatmap = lazy(() => import('./components/ErrorHeatmap'));
const UnitCircleGenerator = lazy(() => import('./components/UnitCircleGenerator'));
const UnitCircleCryptogramGenerator = lazy(() => import('./components/UnitCircleCryptogramGenerator'));
const CryptogramGenerator = lazy(() => import('./components/CryptogramGenerator'));
const TrigValuesGenerator = lazy(() => import('./components/TrigValuesGenerator'));
const TrigExpressionsGenerator = lazy(() => import('./components/TrigExpressionsGenerator'));
const InverseTrigGenerator = lazy(() => import('./components/InverseTrigGenerator'));
const TrigEquationsGenerator = lazy(() => import('./components/TrigEquationsGenerator'));
const TrigEquationsAdvancedGenerator = lazy(() => import('./components/TrigEquationsAdvancedGenerator'));
const ReductionFormulasGenerator = lazy(() => import('./components/ReductionFormulasGenerator'));
const AdditionFormulasGenerator = lazy(() => import('./components/AdditionFormulasGenerator'));
const TrigMixedGenerator = lazy(() => import('./components/TrigMixedGenerator'));
const DoubleAngleGenerator = lazy(() => import('./components/DoubleAngleGenerator'));
const TrigByValueGenerator = lazy(() => import('./components/TrigByValueGenerator'));
const TrigEquationsEgeGenerator = lazy(() => import('./components/TrigEquationsEgeGenerator'));
const TrigInequalitiesGenerator = lazy(() => import('./components/TrigInequalitiesGenerator'));
const TrigBasicsGenerator = lazy(() => import('./components/TrigBasicsGenerator'));
const OralCountingGenerator = lazy(() => import('./components/OralCountingGenerator'));
const LogExpEquationsGenerator = lazy(() => import('./components/LogExpEquationsGenerator'));
const OralPowersRootsGenerator = lazy(() => import('./components/OralPowersRootsGenerator'));
const OralFsuGenerator = lazy(() => import('./components/OralFsuGenerator'));
const OralLogarithmsGenerator = lazy(() => import('./components/OralLogarithmsGenerator'));
const OralEgeBaseGenerator = lazy(() => import('./components/OralEgeBaseGenerator'));
const OralFractionsGenerator = lazy(() => import('./components/OralFractionsGenerator'));
const OralMixedGenerator = lazy(() => import('./components/OralMixedGenerator'));
const LinearEquationsGenerator = lazy(() => import('./components/LinearEquationsGenerator'));
const QuadraticEquationsGenerator = lazy(() => import('./components/QuadraticEquationsGenerator'));
const IrrationalEquationsGenerator = lazy(() => import('./components/IrrationalEquationsGenerator'));
const QuadraticInequalitiesGenerator = lazy(() => import('./components/QuadraticInequalitiesGenerator'));
const LinearInequalitiesGenerator = lazy(() => import('./components/LinearInequalitiesGenerator'));
const LinearSystemsGenerator = lazy(() => import('./components/LinearSystemsGenerator'));
const QuadraticSystemsGenerator = lazy(() => import('./components/QuadraticSystemsGenerator'));
const DoubleInequalitiesGenerator = lazy(() => import('./components/DoubleInequalitiesGenerator'));
const IntervalMethodGenerator = lazy(() => import('./components/IntervalMethodGenerator'));
const TrainerLab = lazy(() => import('./components/lab/trainer/TrainerLab'));
const ExamTicketsPage = lazy(() => import('./components/lab/tickets/ExamTicketsPage'));
const GraphTasksGenerator = lazy(() => import('./components/functions/GraphTasksGenerator'));
const DerivativesGenerator = lazy(() => import('./components/functions/DerivativesGenerator'));
const ChartTasksGenerator = lazy(() => import('./components/functions/ChartTasksGenerator'));
const MarathonGenerator = lazy(() => import('./components/MarathonGenerator'));
const ClassifySheetGenerator = lazy(() => import('./components/classify/ClassifySheetGenerator'));
const CrosswordGenerator = lazy(() => import('./components/CrosswordGenerator'));
const NonogramGenerator = lazy(() => import('./components/nonogram/NonogramGenerator'));
const EgeScoreCalculator = lazy(() => import('./components/EgeScoreCalculator'));
const MCTestGenerator = lazy(() => import('./components/MCTestGenerator'));
import { api } from './services/pocketbase';
import { ReferenceDataProvider, useReferenceData } from './contexts/ReferenceDataContext';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import LoginPage from './components/auth/LoginPage';
import ProtectedRoute from './components/auth/ProtectedRoute';
import UserMenu from './components/auth/UserMenu';
const UserManager = lazy(() => import('./components/auth/UserManager'));
const AuditLogPage = lazy(() => import('./components/auth/AuditLogPage'));
import { useVersionSync } from './shared/version/useVersionSync';
import { filtersToSearch, parseFiltersFromSearch } from './utils/taskListLink';
import { useHermesAccess } from './hooks/useHermesChat';
import { filterMenuItems, menuParents, WORKSPACE_MORE } from './utils/menuAccess';
import {
  buildTaskGeneratorMenu, TASK_GENERATOR_CATALOG, TASK_GENERATOR_MENU_GROUP, TASK_GENERATORS,
} from './utils/taskGeneratorCatalog';
import lemmaWordmark from './assets/lemma-wordmark.svg';
import 'katex/dist/katex.min.css';
import './theme/tokens.css';
import './App.css';

const { Header, Content, Sider } = Layout;

// Версия приложения (впекается при сборке из package.json через vite define)
/* global __APP_VERSION__ */
const APP_VERSION = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '';
const DailyTestsPage = lazy(() => import('./components/workspace/daily-tests/DailyTestsPage'));
const StoriesPage = lazy(() => import('./components/workspace/stories/StoriesPage'));
const SIDER_COLLAPSED_KEY = 'lemma-sider-collapsed';

// ── Route path constants ────────────────────────────────────────────────────
export const R = {
  // Моё пространство (учительское фло)
  TODAY:               '/app/today',
  ASSIGNMENT:          '/app/today/assignments/:sessionId',
  GROUPS:              '/app/groups',
  GROUP_ROLLOVER:      '/app/groups/rollover',
  GROUP_DETAIL:        '/app/groups/:groupId',
  JOURNAL:             '/app/journal',
  DAILY_TESTS:         '/app/daily-tests',
  STORIES:             '/app/stories',
  KTP:                 '/app/ktp',
  KTP_EDITOR:          '/app/ktp/:courseId',
  CALENDAR:            '/app/calendar',
  NOTES:               '/app/notes',
  TODOS:               '/app/todos',
  MATERIALS:           '/app/materials',
  SUMMER:              '/app/summer',
  SUMMER_CAMPAIGN:     '/app/summer/campaign/:campaignId',
  SUMMER_INDIVIDUAL:   '/app/summer/individual',
  SUMMER_STUDENT:      '/app/summer/:studentId',
  TASKS:               '/app/tasks',
  TASK_DESK:           '/app/task-desk', // не /app/tasks…: там регэксп старой страницы
  BANK:                '/app/bank',
  // старые адреса «Аналитики» и «Каталога» — переадресуются в «Банк задач»
  STATS:               '/app/stats',
  CATALOG:             '/app/catalog',
  // Рабочие листы
  GENERATOR:           '/app/worksheets/oral',
  EGE_VARIANT:         '/app/worksheets/ege-variant',
  EGE_PROFILE_VARIANT: '/app/worksheets/ege-profile-variant',
  OGE_VARIANT:         '/app/worksheets/oge-variant',
  EGE_SCORE_CALC:      '/app/worksheets/ege-score-calc',
  TEST:                '/app/worksheets/test',
  ENTRANCE_TEST:       '/app/worksheets/entrance-test',
  MC_TEST:             '/app/worksheets/mc-test',
  MC_TEST_EDIT:        '/app/worksheets/mc-test/:testId',
  // Геймификация
  QR:                  '/app/gamification/qr-worksheet',
  PIXEL_ART:           '/app/gamification/pixel-art',
  PIXEL_ART_TEAM:      '/app/gamification/pixel-art-team',
  CRYPTOGRAM:          '/app/gamification/cryptogram',
  ROUTE_SHEET:         '/app/gamification/route-sheet',
  MARATHON:            '/app/gamification/marathon',
  CLASSIFY:            '/app/gamification/classify',
  CROSSWORD:           '/app/gamification/crossword',
  NONOGRAM:            '/app/gamification/nonogram',
  ACHIEVEMENTS:        '/app/gamification/achievements',
  // Работы
  WORKS:               '/app/works',
  WORKS_COMPARE:       '/app/works/compare',
  WORK_IMPORT:         '/app/works/import',
  WORK_EDITOR:         '/app/works/:workId/edit',
  WORK_RESULTS:        '/app/works/:workId/results',
  TEST_RESULTS:        '/app/works/tests/:testId/results',
  // Ученики (пункт «Моего пространства», v3.9.582)
  STUDENTS:            '/app/students',
  STUDENT_DETAIL:      '/app/students/:studentId',
  // Прежние адреса (до 3.9.582) — переадресуются
  OLD_STUDENTS_HEATMAP: '/app/students/heatmap',
  OLD_ACHIEVEMENTS:     '/app/students/achievements',
  // Прочее
  IMPORT:              '/app/import',
  GEOMETRY_TASKS:      '/app/geometry/tasks',
  GEOMETRY_TOPICS:     '/app/geometry/topics',
  GEOMETRY_WORKS:      '/app/geometry/works',
  GEOMETRY_WORK:       '/app/geometry/works/:workId',
  GEOMETRY_SECTIONS:   '/app/geometry/sections',
  GEOMETRY_STEREO:     '/app/geometry/stereo',
  GEOMETRY_PLANIM:     '/app/geometry/planim',
  // ТДФ
  TDF:                 '/app/tdf',
  TDF_EDITOR:          '/app/tdf/sets/:setId/edit',
  TDF_VARIANTS:        '/app/tdf/sets/:setId/variants',
  TDF_FLASHCARDS:      '/app/tdf/sets/:setId/flashcards',
  FORMULA_SHEET:       '/app/tdf/formula-sheet',
  // Генератор задач. Адреса листов также используются сохранёнными работами.
  TASK_GENERATOR_CATALOG: TASK_GENERATOR_CATALOG.path,
  ...Object.fromEntries(Object.entries(TASK_GENERATORS).map(([key, { path }]) => [key, path])),
  // Теория
  THEORY:              '/app/theory',
  THEORY_NEW:          '/app/theory/articles/new',
  THEORY_VIEW:         '/app/theory/articles/:articleId',
  THEORY_EDIT:         '/app/theory/articles/:articleId/edit',
  THEORY_PRINT:        '/app/theory/print',
  THEORY_CATEGORIES:   '/app/theory/categories',
  // Листки
  LISTKI:              '/app/listki',
  LISTOK_VIEW:         '/app/listki/:sheetId',
  LISTOK_EDIT:         '/app/listki/:sheetId/edit',
  // Лаборатория
  EXCALIDRAW:          '/app/lab/excalidraw',
  LAB_TRAINERS:        '/app/lab/trainers',
  INTERVAL_LAB:        '/app/lab/intervals',
  EXAM_TICKETS:        '/app/lab/tickets',
  // Администрирование
  HERMES:              '/app/hermes',
  ADMIN_USERS:         '/app/admin/users',
  ADMIN_AUDIT:         '/app/admin/audit',
};

// Вспомогательная функция для построения конкретного URL из шаблона с параметрами
export function route(template, params) {
  return Object.entries(params).reduce(
    (url, [k, v]) => url.replace(`:${k}`, encodeURIComponent(v)),
    template,
  );
}

// ── Метаданные маршрутов (для заголовка, подсветки меню, отступов) ──────────
// Порядок важен: более специфичные паттерны — первее
const ROUTE_META = [
  // Моё пространство (учительское фло)
  { re: /^\/app\/today$/,         menuKey: 'today', menuGroup: 'workspace-group', title: 'Сегодня' },
  { re: /^\/app\/today\/assignments\/[^/]+$/, menuKey: 'today', menuGroup: 'workspace-group', title: 'Выданная работа' },
  { re: /^\/app\/groups\/rollover$/, menuKey: 'groups', menuGroup: 'workspace-group', title: 'Новый учебный год' },
  { re: /^\/app\/groups\/[^/]+$/, menuKey: 'groups', menuGroup: 'workspace-group', title: 'Группа' },
  { re: /^\/app\/groups$/,        menuKey: 'groups', menuGroup: 'workspace-group', title: 'Классы и группы' },
  { re: /^\/app\/journal$/,       menuKey: 'journal', menuGroup: 'workspace-group', title: 'Журнал' },
  { re: /^\/app\/daily-tests$/, menuKey: 'daily-tests', menuGroup: 'workspace-group', title: 'Домашние тесты' },
  { re: /^\/app\/stories$/, menuKey: 'stories', menuGroup: 'workspace-group', title: 'Сторис' },
  { re: /^\/app\/ktp\/[^/]+$/,    menuKey: 'ktp', menuGroup: 'workspace-group', title: 'КТП' },
  { re: /^\/app\/ktp$/,           menuKey: 'ktp', menuGroup: 'workspace-group', title: 'КТП — планирование' },
  { re: /^\/app\/calendar$/,      menuKey: 'calendar', menuGroup: 'workspace-group', title: 'Календарь' },
  { re: /^\/app\/hermes$/,        menuKey: 'hermes', title: 'Гермес', noMargin: true },
  { re: /^\/app\/notes$/,         menuKey: 'notes', menuGroup: 'workspace-group', title: 'Заметки', noMargin: true },
  { re: /^\/app\/todos$/,         menuKey: 'todos', menuGroup: 'workspace-group', title: 'Дела' },
  { re: /^\/app\/materials$/,     menuKey: 'materials', menuGroup: 'workspace-group', title: 'Библиотека материалов' },
  { re: /^\/app\/summer\/campaign\/[^/]+$/, menuKey: 'summer', menuGroup: 'workspace-group', title: 'Каникулярное задание' },
  { re: /^\/app\/summer\/individual$/,     menuKey: 'summer', menuGroup: 'workspace-group', title: 'Индивидуальные программы' },
  { re: /^\/app\/summer\/[^/]+$/,          menuKey: 'summer', menuGroup: 'workspace-group', title: 'Программа ученика' },
  { re: /^\/app\/summer$/,                 menuKey: 'summer', menuGroup: 'workspace-group', title: 'Каникулярные задания' },
  // Ученики — в «Моём пространстве» рядом с классами (v3.9.582)
  { re: /^\/app\/students\/[^/]+$/,        menuKey: 'students', menuGroup: 'workspace-group', title: 'Карточка ученика',
    parent: { label: 'Ученики', path: '/app/students' } },
  { re: /^\/app\/students$/,               menuKey: 'students', menuGroup: 'workspace-group', title: 'Ученики' },
  // Работы (detail)
  { re: /^\/app\/works\/compare$/,       menuKey: 'work-manager', title: 'Тепловая карта ошибок',
    parent: { label: 'Мои работы', path: '/app/works' } },
  { re: /^\/app\/works\/(tests\/)?[^/]+\/results$/, menuKey: 'work-manager', title: 'Результаты',
    parent: { label: 'Мои работы', path: '/app/works' } },
  // Ключ «Моих работ»: у них оболочка с overflow: clip, без неё не липнут панели редактора.
  { re: /^\/app\/works\/[^/]+\/edit/, menuKey: 'work-manager', title: 'Редактор работы',
    parent: { label: 'Мои работы', path: '/app/works' } },
  // ТДФ (detail)
  { re: /^\/app\/tdf\/sets\/[^/]+\/edit/,      menuKey: 'tdf',           menuGroup: 'tdf-group', title: 'ТДФ — Редактор конспекта' },
  { re: /^\/app\/tdf\/sets\/[^/]+\/variants/,  menuKey: 'tdf',           menuGroup: 'tdf-group', title: 'ТДФ — Варианты' },
  // Теория (detail + editor)
  { re: /^\/app\/theory\/articles\/new$/,          menuKey: 'theory-editor',  menuGroup: 'theory', title: 'Теория — Новая статья',  noMargin: true },
  { re: /^\/app\/theory\/articles\/[^/]+\/edit$/,  menuKey: 'theory-editor',  menuGroup: 'theory', title: 'Теория — Редактор',       noMargin: true },
  { re: /^\/app\/theory\/articles\/[^/]+$/,        menuKey: 'theory-browser', menuGroup: 'theory', title: 'Теория — Просмотр',       noMargin: true },
  // MC-тест (edit с id)
  { re: /^\/app\/worksheets\/mc-test\/.+/, menuKey: 'mc-test', menuGroup: 'worksheets-group', title: 'Тесты с выбором' },
  // Простые маршруты
  { re: /^\/app\/tasks/,                   menuKey: 'tasks',                   title: 'Все задачи' },
  { re: /^\/app\/task-desk/,               menuKey: 'task-desk',               title: 'Задачи: новый вид' },
  { re: /^\/app\/bank/,                    menuKey: 'bank',                    title: 'Банк задач' },
  { re: /^\/app\/worksheets\/oral/,        menuKey: 'generator',         menuGroup: 'worksheets-group', title: 'Подбор из банка' },
  { re: /^\/app\/worksheets\/ege-variant/, menuKey: 'ege-variant',       menuGroup: 'worksheets-group', title: 'Варианты ЕГЭ (базовый уровень)' },
  { re: /^\/app\/worksheets\/ege-profile-variant/, menuKey: 'ege-profile-variant', menuGroup: 'worksheets-group', title: 'Варианты ЕГЭ (профильный уровень)' },
  { re: /^\/app\/worksheets\/oge-variant/, menuKey: 'oge-variant',       menuGroup: 'worksheets-group', title: 'Варианты ОГЭ (9 класс)' },
  { re: /^\/app\/worksheets\/ege-score/,   menuKey: 'ege-score-calc',    menuGroup: 'worksheets-group', title: 'Калькулятор баллов ЕГЭ' },
  { re: /^\/app\/worksheets\/entrance-test/, menuKey: 'entrance-test',   menuGroup: 'worksheets-group', title: 'Входная контрольная работа' },
  { re: /^\/app\/worksheets\/test/,        menuKey: 'test-generator',    menuGroup: 'worksheets-group', title: 'Контрольные работы' },
  { re: /^\/app\/worksheets\/mc-test$/,    menuKey: 'mc-test',           menuGroup: 'worksheets-group', title: 'Тесты с выбором' },
  { re: /^\/app\/gamification\/qr/,        menuKey: 'qr-worksheet',      menuGroup: 'gamification-group', title: 'QR-листы' },
  { re: /^\/app\/gamification\/pixel-art-team/, menuKey: 'pixel-art-team', menuGroup: 'gamification-group', title: 'Командный пиксель-арт' },
  { re: /^\/app\/gamification\/pixel-art$/, menuKey: 'pixel-art',        menuGroup: 'gamification-group', title: 'Пиксель-арт раскраска' },
  { re: /^\/app\/gamification\/cryptogram/, menuKey: 'cryptogram',       menuGroup: 'gamification-group', title: 'Шифровки' },
  { re: /^\/app\/gamification\/route/,     menuKey: 'route-sheet',       menuGroup: 'gamification-group', title: 'Маршрутный лист' },
  { re: /^\/app\/gamification\/marathon/,  menuKey: 'marathon',          menuGroup: 'gamification-group', title: 'Марафон — подготовка и проведение' },
  { re: /^\/app\/gamification\/crossword/, menuKey: 'crossword',         menuGroup: 'gamification-group', title: 'Генератор кроссвордов' },
  { re: /^\/app\/gamification\/nonogram/,  menuKey: 'nonogram',          menuGroup: 'gamification-group', title: 'Японский кроссворд' },
  { re: /^\/app\/gamification\/classify/,  menuKey: 'classify',          menuGroup: 'gamification-group', title: 'Сортировщик — лист на классификацию' },
  { re: /^\/app\/gamification\/achievements/, menuKey: 'achievements', menuGroup: 'gamification-group', title: 'Достижения учеников' },
  { re: /^\/app\/works$/,                  menuKey: 'work-manager',              title: 'Мои работы' },
  { re: /^\/app\/import/,                  menuKey: 'import',                    title: 'Импорт задач' },
  { re: /^\/app\/geometry\/tasks/,         menuKey: 'geometry-tasks',   menuGroup: 'geometry', title: 'Геометрические задачи' },
  { re: /^\/app\/geometry\/topics/,        menuKey: 'geometry-topics',  menuGroup: 'geometry', title: 'Геометрия — Темы и подтемы' },
  { re: /^\/app\/geometry\/works$/,        menuKey: 'geometry-works',   menuGroup: 'geometry', title: 'Геометрия — Работы' },
  { re: /^\/app\/geometry\/sections/,      menuKey: 'geometry-sections', menuGroup: 'geometry', title: 'Геометрия — Генератор задач' },
  { re: /^\/app\/geometry\/works\/[^/]+/,  menuKey: 'geometry-work',    menuGroup: 'geometry', title: 'Геометрия — Работа' },
  { re: /^\/app\/geometry\/stereo/,        menuKey: 'geometry-stereo',  menuGroup: 'geometry', title: 'Геометрия — Стереометрия' },
  { re: /^\/app\/geometry\/planim/,        menuKey: 'geometry-planim',  menuGroup: 'geometry', title: 'Геометрия — Планиметрия' },
  { re: /^\/app\/tdf$/,                    menuKey: 'tdf',              menuGroup: 'tdf-group', title: 'ТДФ — Теоремы, Определения, Формулы' },
  { re: /^\/app\/tdf\/formula-sheet/,      menuKey: 'formula-sheet',    menuGroup: 'tdf-group', title: 'ТДФ — Листы формул' },
  { re: /^\/app\/theory\/print/,           menuKey: 'theory-print',     menuGroup: 'theory', title: 'Теория — Конспекты', noMargin: true },
  { re: /^\/app\/theory\/categories/,      menuKey: 'theory-categories', menuGroup: 'theory', title: 'Теория — Категории' },
  { re: /^\/app\/theory$/,                 menuKey: 'theory-browser',   menuGroup: 'theory', title: 'Теория — Библиотека' },
  // Листки
  { re: /^\/app\/listki\/[^/]+\/edit$/,    menuKey: 'listki', menuGroup: 'listki', title: 'Листки — Редактор' },
  { re: /^\/app\/listki\/[^/]+$/,          menuKey: 'listki', menuGroup: 'listki', title: 'Листки — Просмотр' },
  { re: /^\/app\/listki$/,                 menuKey: 'listki', menuGroup: 'listki', title: 'Листки' },
  { re: /^\/app\/lab\/(trainers|intervals)/, menuKey: 'lab-trainers', menuGroup: 'lab', title: 'Лаборатория — Тренажёры' },
  { re: /^\/app\/lab\/tickets/,           menuKey: 'exam-tickets',     menuGroup: 'lab', title: 'Экзаменационные билеты' },
  { re: /^\/app\/lab\/excalidraw/,         menuKey: 'excalidraw',       menuGroup: 'lab', title: 'Excalidraw', noMargin: true },
  { re: /^\/app\/admin\/users/,            menuKey: 'admin-users',      menuGroup: 'admin-group', title: 'Управление пользователями' },
  { re: /^\/app\/admin\/audit/,            menuKey: 'admin-audit',      menuGroup: 'admin-group', title: 'Журнал действий' },
];

const generatorRouteMeta = new Map(
  Object.values(TASK_GENERATORS).map(({ path, label, examNumber }) => [
    path,
    {
      menuKey: 'task-generator-catalog',
      title: examNumber ? `${label} · ЕГЭ база №${examNumber}` : label,
      parent: TASK_GENERATOR_CATALOG,
    },
  ]),
);
generatorRouteMeta.set(R.TASK_GENERATOR_CATALOG, {
  menuKey: 'task-generator-catalog',
  title: TASK_GENERATOR_CATALOG.label,
});

function getRouteMeta(pathname) {
  return generatorRouteMeta.get(pathname.replace(/\/$/, ''))
    ?? ROUTE_META.find(m => m.re.test(pathname))
    ?? {};
}

// ── Маппинг menuKey → путь (для навигации по клику в меню) ─────────────────
const MENU_KEY_PATH = {
  today:                    R.TODAY,
  groups:                   R.GROUPS,
  journal:                  R.JOURNAL,
  'daily-tests':            R.DAILY_TESTS,
  stories:                  R.STORIES,
  ktp:                      R.KTP,
  calendar:                 R.CALENDAR,
  notes:                    R.NOTES,
  todos:                    R.TODOS,
  materials:                R.MATERIALS,
  summer:                   R.SUMMER,
  tasks:                    R.TASKS,
  'task-desk':              R.TASK_DESK,
  bank:                     R.BANK,
  generator:                R.GENERATOR,
  'ege-variant':            R.EGE_VARIANT,
  'ege-profile-variant':    R.EGE_PROFILE_VARIANT,
  'oge-variant':            R.OGE_VARIANT,
  'ege-score-calc':         R.EGE_SCORE_CALC,
  'test-generator':         R.TEST,
  'entrance-test':          R.ENTRANCE_TEST,
  'mc-test':                R.MC_TEST,
  'qr-worksheet':           R.QR,
  'pixel-art':              R.PIXEL_ART,
  'pixel-art-team':         R.PIXEL_ART_TEAM,
  cryptogram:               R.CRYPTOGRAM,
  'route-sheet':            R.ROUTE_SHEET,
  marathon:                 R.MARATHON,
  crossword:                R.CROSSWORD,
  nonogram:                 R.NONOGRAM,
  classify:                 R.CLASSIFY,
  'work-manager':           R.WORKS,
  'work-import':            R.WORK_IMPORT,
  students:                 R.STUDENTS,
  achievements:             R.ACHIEVEMENTS,
  import:                   R.IMPORT,
  'geometry-tasks':         R.GEOMETRY_TASKS,
  'geometry-topics':        R.GEOMETRY_TOPICS,
  'geometry-works':         R.GEOMETRY_WORKS,
  'geometry-sections':      R.GEOMETRY_SECTIONS,
  'geometry-stereo':        R.GEOMETRY_STEREO,
  'geometry-planim':        R.GEOMETRY_PLANIM,
  tdf:                      R.TDF,
  'formula-sheet':          R.FORMULA_SHEET,
  'theory-browser':         R.THEORY,
  'theory-editor':          R.THEORY_NEW,
  'theory-print':           R.THEORY_PRINT,
  'theory-categories':      R.THEORY_CATEGORIES,
  'listki':                 R.LISTKI,
  excalidraw:               R.EXCALIDRAW,
  'lab-trainers':           R.LAB_TRAINERS,
  'exam-tickets':           R.EXAM_TICKETS,
  hermes:                   R.HERMES,
  'admin-users':            R.ADMIN_USERS,
  'admin-audit':            R.ADMIN_AUDIT,
};

// ── Метаданные групп меню (для хлебных крошек) ──────────────────────────────
const GROUP_META = {
  'workspace-group':    { label: 'Моё пространство', path: R.GROUPS },
  'worksheets-group':   { label: 'Рабочие листы' },
  'gamification-group': { label: 'Геймификация' },
  geometry:             { label: 'Геометрия',    path: R.GEOMETRY_TASKS },
  'tdf-group':          { label: 'ТДФ',          path: R.TDF },
  theory:               { label: 'Теория',        path: R.THEORY },
  listki:               { label: 'Листки',        path: R.LISTKI },
  lab:                  { label: 'Лаборатория' },
  'admin-group':        { label: 'Администрирование' },
};

// Явные родители для страниц без menuGroup
const PARENT_META = {
  'geometry-work': { label: 'Работы по геометрии', path: R.GEOMETRY_WORKS },
  'work-import': { label: 'Мои работы', path: R.WORKS },
};

// ── Вспомогательный Suspense-лоадер ─────────────────────────────────────────
function LazyFallback() {
  return <div style={{ textAlign: 'center', padding: 48 }}><Spin size="large" /></div>;
}

// ── Page wrappers (читают params/searchParams, прокидывают navigate-колбэки) ─

function TasksPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const filters = parseFiltersFromSearch(searchParams);
  return (
    <TaskList
      initialFilters={filters}
      initialFiltersToken={searchParams.toString()}
      onOpenWorkEditor={(workId) => navigate(route(R.WORK_EDITOR, { workId }))}
    />
  );
}

function TaskDeskPage() {
  const navigate = useNavigate();
  return <TaskDesk onOpenWork={(workId) => navigate(route(R.WORK_EDITOR, { workId }))} />;
}

function BankPage() {
  const navigate = useNavigate();
  const { canEdit } = useAuth();
  const { topics } = useReferenceData();
  const openWork = (workId) => navigate(route(R.WORK_EDITOR, { workId }));
  return (
    <>
      <TaskBank
        onOpenTasks={(filters) => navigate(R.TASKS + filtersToSearch(filters))}
        onOpenWork={openWork}
        onOpenImport={() => navigate(R.IMPORT)}
      />
      {canEdit && <TaskBasketBar topics={topics} onOpenWorkEditor={openWork} />}
    </>
  );
}

function MCTestPage() {
  const { testId } = useParams();
  return <MCTestGenerator initialMcTestId={testId ?? null} />;
}

function WorksPage() {
  const navigate = useNavigate();
  const { canEdit } = useAuth();
  const { topics } = useReferenceData();
  const openWork = (workId) => navigate(route(R.WORK_EDITOR, { workId }));
  // «Распечатать» в списке — сразу печатный лист, после него обратно в список.
  const printWork = (workId) => navigate(`${route(R.WORK_EDITOR, { workId })}?print=1`);
  return (
    <>
      <WorkManager
        onEditWork={openWork}
        onPrintWork={printWork}
        onEditMCTest={(mcId) => navigate(route(R.MC_TEST_EDIT, { testId: mcId }))}
        onOpenResults={(workId) => navigate(route(R.WORK_RESULTS, { workId }))}
        onOpenTestResults={(testId) => navigate(route(R.TEST_RESULTS, { testId }))}
      />
      {canEdit && <TaskBasketBar topics={topics} onOpenWorkEditor={openWork} />}
    </>
  );
}

function WorkResultsRoute() {
  const navigate = useNavigate();
  const { workId, testId } = useParams();
  return <WorkResultsPage key={workId || testId} workId={workId} testId={testId} onBack={() => navigate(R.WORKS)} />;
}

function WorkEditorRoute() {
  const { workId } = useParams();
  return <WorkEditorPage initialWorkId={workId === 'new' ? null : workId} />;
}

function StudentsPage() {
  const navigate = useNavigate();
  return (
    <StudentProgressDashboard
      onOpenWork={(workId) => navigate(route(R.WORK_EDITOR, { workId }))}
      onOpenStudent={(studentId) => navigate(route(R.STUDENT_DETAIL, { studentId }))}
      onOpenHeatmap={() => navigate(R.WORKS_COMPARE)}
    />
  );
}

// Тепловая карта ошибок по выбранным работам (до 3.9.582 — «Ученики → Тепловая
// карта»). ?works=id1,id2 — работы выбраны заранее, карта строится сразу.
function WorksComparePage() {
  const [searchParams] = useSearchParams();
  const initialWorkIds = (searchParams.get('works') || '').split(',').map((id) => id.trim()).filter(Boolean);
  return <ErrorHeatmap key={initialWorkIds.join(',')} initialWorkIds={initialWorkIds} autoBuild={initialWorkIds.length > 0} />;
}

function StudentDetailRoute() {
  const { studentId } = useParams();
  const navigate = useNavigate();
  return (
    <StudentDetailPage
      studentId={studentId}
      // В карточку приходят из класса, журнала, дел — «Назад» ведёт туда же.
      onBack={() => (window.history.state?.idx > 0 ? navigate(-1) : navigate(R.STUDENTS))}
      onOpenWork={(workId) => navigate(route(R.WORK_EDITOR, { workId }))}
      onOpenNote={(noteId) => navigate(`${R.NOTES}?note=${noteId}`)}
    />
  );
}

function TDFPage() {
  const navigate = useNavigate();
  return (
    <TDFManager
      onOpenEditor={(id) => navigate(route(R.TDF_EDITOR, { setId: id }))}
      onOpenVariants={(id) => navigate(route(R.TDF_VARIANTS, { setId: id }))}
    />
  );
}

function TDFEditorRoute() {
  const { setId } = useParams();
  const navigate = useNavigate();
  return <TDFEditor setId={setId} onBack={() => navigate(R.TDF)} onOpenVariants={() => navigate(route(R.TDF_VARIANTS, { setId }))} />;
}

function TDFVariantsRoute() {
  const { setId } = useParams();
  const navigate = useNavigate();
  return <TDFVariantBuilder setId={setId} onBack={() => navigate(R.TDF)} onOpenMaterial={() => navigate(route(R.TDF_EDITOR, { setId }))} />;
}



function TheoryPage() {
  const navigate = useNavigate();
  return (
    <TheoryBrowser
      onEditArticle={(id) => navigate(route(R.THEORY_EDIT, { articleId: id }))}
      onViewArticle={(id) => navigate(route(R.THEORY_VIEW, { articleId: id }))}
      onCreateArticle={() => navigate(R.THEORY_NEW)}
    />
  );
}

function TheoryArticleRoute() {
  const { articleId } = useParams();
  const navigate = useNavigate();
  return (
    <TheoryArticleView
      articleId={articleId}
      onBack={() => navigate(R.THEORY)}
      onEdit={(id) => navigate(route(R.THEORY_EDIT, { articleId: id }))}
    />
  );
}

function TheoryEditorRoute() {
  const { articleId } = useParams();
  const navigate = useNavigate();
  const { reloadData } = useReferenceData();
  return (
    <Suspense fallback={<LazyFallback />}>
      <TheoryEditor
        articleId={articleId ?? null}
        onBack={() => navigate(R.THEORY)}
        onSaved={(newId) => {
          reloadData();
          // После создания новой статьи — заменяем URL на edit-режим
          if (!articleId && newId) {
            navigate(route(R.THEORY_EDIT, { articleId: newId }), { replace: true });
          }
        }}
      />
    </Suspense>
  );
}

function TheoryPrintRoute() {
  const navigate = useNavigate();
  return <TheoryPrintBuilder onBack={() => navigate(R.THEORY)} />;
}

// ── AppLayout (шапка, боковое меню, контентная область) ─────────────────────

function AppLayout() {
  const location = useLocation();
  const navigate = useNavigate();
  const screens = Grid.useBreakpoint();
  const isDesktop = !!screens.lg;
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [openKeys, setOpenKeys] = useState([]);
  // Всплывающие группы свёрнутого меню — отдельно от раскрытых в развёрнутом.
  const [compactOpenKeys, setCompactOpenKeys] = useState([]);
  // Свёрнутое боковое меню (десктоп): состояние переживает перезагрузку
  const [siderCollapsed, setSiderCollapsed] = useState(() => {
    try { return localStorage.getItem(SIDER_COLLAPSED_KEY) === '1'; } catch { return false; }
  });

  const toggleSider = useCallback(() => {
    setSiderCollapsed((v) => {
      const next = !v;
      try { localStorage.setItem(SIDER_COLLAPSED_KEY, next ? '1' : '0'); } catch { /* private mode */ }
      return next;
    });
  }, []);

  useVersionSync();

  useEffect(() => {
    if (api.isStudentAuthenticated()) {
      api.logoutStudent();
    }
  }, []);

  const meta = getRouteMeta(location.pathname);
  const { menuKey = '', menuGroup, title = '', noMargin = false } = meta;

  const { hasSection, canEdit, isSuperAdmin } = useAuth();
  // Раздел только владельца Гермеса: решает сервер, остальных не спрашиваем.
  const showHermes = useHermesAccess(isSuperAdmin);
  const canShowTaskBasket = canEdit && ['tasks', 'bank', 'work-manager'].includes(menuKey);
  const generatorMenu = useMemo(() => buildTaskGeneratorMenu(hasSection), [hasSection]);
  const pathname = location.pathname.replace(/\/$/, '');
  const clickedGenerator = generatorMenu.links.get(location.state?.taskGeneratorMenuKey);
  const activeGenerator = clickedGenerator?.path === pathname ? clickedGenerator
    : [...generatorMenu.links.values()].find(item => item.path === pathname);
  const generatorParents = activeGenerator?.parents;
  const selectedMenuKey = activeGenerator?.key ?? menuKey;

  // Хлебные крошки: группа (или явный родитель) → текущая страница
  const breadcrumbParent = meta.parent ?? (menuGroup ? GROUP_META[menuGroup] : null)
    ?? (menuKey ? PARENT_META[menuKey] : null);
  const breadcrumbItems = breadcrumbParent ? [
    breadcrumbParent.path
      ? { title: <a onClick={(e) => { e.preventDefault(); navigate(breadcrumbParent.path); }} style={{ cursor: 'pointer' }}>{breadcrumbParent.label}</a> }
      : { title: <span>{breadcrumbParent.label}</span> },
    { title },
  ] : null;

  useEffect(() => {
    const parents = generatorParents ?? menuParents(menuGroup, menuKey);
    if (parents.length) {
      setOpenKeys(prev => parents.every(key => prev.includes(key))
        ? prev : [...new Set([...prev, ...parents])]);
    }
  }, [menuGroup, menuKey, generatorParents]);

  const handleMenuClick = ({ key }) => {
    setCompactOpenKeys([]);
    const generator = generatorMenu.links.get(key);
    if (generator) {
      navigate(generator.path, { state: { taskGeneratorMenuKey: key } });
    } else {
      const path = MENU_KEY_PATH[key];
      if (path) navigate(path);
    }
    setMobileDrawerOpen(false);
  };

  // Полный список пунктов меню с маркировкой секции.
  // section: ключ из ALL_SECTIONS (см. contexts/AuthContext). Если пользователь
  // не имеет доступа к этой секции — пункт скрывается из меню.
  const allMenuItems = [
    {
      key: 'workspace-group', icon: <HomeOutlined />, label: 'Моё пространство', section: 'workspace',
      children: [
        { key: 'today', icon: <HomeOutlined />, label: 'Сегодня' },
        { key: 'groups', icon: <TeamOutlined />, label: 'Классы и группы' },
        // Своя секция: доступ к ученикам выдаётся отдельно от «Моего пространства».
        { key: 'students', icon: <UserOutlined />, label: 'Ученики', section: 'students' },
        { key: 'calendar', icon: <CalendarOutlined />, label: 'Календарь' },
        { key: 'journal', icon: <SolutionOutlined />, label: 'Журнал' },
        // Остальное — под «Ещё» (v3.9.617). Новый пункт — и в WORKSPACE_MORE_KEYS.
        {
          key: WORKSPACE_MORE, icon: <EllipsisOutlined />, label: 'Ещё',
          children: [
            { key: 'summer', icon: <CalendarOutlined />, label: 'Каникулярные задания', editOnly: true },
            { key: 'stories', icon: <PlayCircleOutlined />, label: 'Сторис', section: 'workspace', editOnly: true },
            { key: 'daily-tests', icon: <CalendarOutlined />, label: 'Домашние тесты', section: 'workspace', editOnly: true },
            { key: 'notes', icon: <FileTextOutlined />, label: 'Заметки' },
            { key: 'todos', icon: <CheckSquareOutlined />, label: 'Дела' },
            { key: 'materials', icon: <FolderOutlined />, label: 'Библиотека' },
            { key: 'ktp', icon: <SnippetsOutlined />, label: 'КТП' },
          ],
        },
      ],
    },
    ...(showHermes ? [{ key: 'hermes', icon: <MessageOutlined />, label: 'Гермес' }] : []),
    { key: 'tasks',  icon: <FileTextOutlined />,  label: 'Все задачи', section: 'tasks' },
    { key: 'task-desk', icon: <UnorderedListOutlined />, label: 'Задачи: новый вид', section: 'tasks' },
    { key: 'bank',   icon: <DatabaseOutlined />,   label: 'Банк задач', section: 'tasks' },
    ...(generatorMenu.items.length ? [{
      key: TASK_GENERATOR_MENU_GROUP,
      icon: <ThunderboltOutlined />,
      label: TASK_GENERATOR_CATALOG.label,
      className: 'task-generator-menu',
      children: generatorMenu.items,
    }] : []),
    {
      key: 'worksheets-group', icon: <AppstoreOutlined />, label: 'Рабочие листы', section: 'worksheets',
      children: [
        { key: 'generator',       icon: <FileSearchOutlined />, label: 'Подбор из банка' },
        { key: 'ege-variant',     icon: <FileAddOutlined />,    label: 'Варианты ЕГЭ (база)' },
        { key: 'ege-profile-variant', icon: <FileAddOutlined />, label: 'Варианты ЕГЭ (профиль)' },
        { key: 'oge-variant',     icon: <FileAddOutlined />,    label: 'Варианты ОГЭ (9 класс)' },
        { key: 'ege-score-calc',  icon: <BarChartOutlined />,   label: 'Калькулятор баллов' },
        { key: 'test-generator',  icon: <SnippetsOutlined />,   label: 'Контрольные работы' },
        { key: 'entrance-test',   icon: <ProfileOutlined />,    label: 'Входная контрольная' },
        { key: 'mc-test',         icon: <FormOutlined />,       label: 'Тесты с выбором' },
      ],
    },
    {
      key: 'gamification-group', icon: <BulbOutlined />, label: 'Геймификация', section: 'gamification',
      children: [
        { key: 'qr-worksheet',    icon: <QrcodeOutlined />,    label: 'QR-листы' },
        { key: 'pixel-art',       icon: <PictureOutlined />,   label: 'Пиксель-арт' },
        { key: 'pixel-art-team',  icon: <TeamOutlined />,      label: 'Командный пиксель-арт' },
        { key: 'cryptogram',      icon: <KeyOutlined />,       label: 'Шифровки' },
        { key: 'route-sheet',     icon: <BranchesOutlined />,  label: 'Маршрутный лист' },
        { key: 'marathon',        icon: <TrophyOutlined />,    label: 'Марафон' },
        { key: 'crossword',       icon: <AppstoreOutlined />,  label: 'Кроссворды' },
        { key: 'nonogram',        icon: <BorderOutlined />,    label: 'Японский кроссворд' },
        { key: 'classify',        icon: <FilterOutlined />,    label: 'Сортировщик', editOnly: true },
        // До 3.9.582 жил в «Учениках» — права те же: секция students + редактор.
        { key: 'achievements',    icon: <TrophyOutlined />,    label: 'Достижения', section: 'students', editOnly: true },
      ],
    },
    { key: 'work-manager', icon: <SolutionOutlined />, label: 'Мои работы', section: 'works' },
    { key: 'import', icon: <UploadOutlined />, label: 'Импорт задач', section: 'import', editOnly: true },
    { key: 'work-import', icon: <ImportOutlined />, label: 'Импорт работы', section: 'import', editOnly: true },
    {
      key: 'geometry', icon: <CompassOutlined />, label: 'Геометрия', section: 'geometry',
      children: [
        { key: 'geometry-tasks',   icon: <UnorderedListOutlined />, label: 'Задачи' },
        { key: 'geometry-works',   icon: <FileTextOutlined />,      label: 'Работы' },
        { key: 'geometry-sections', icon: <ThunderboltOutlined />,  label: 'Генератор задач' },
        { key: 'geometry-planim',  icon: <RadiusSettingOutlined />, label: 'Планиметрия' },
        { key: 'geometry-stereo',  icon: <CodeSandboxOutlined />,   label: 'Стереометрия' },
        { key: 'geometry-topics',  icon: <FolderOutlined />,        label: 'Темы и подтемы', editOnly: true },
      ],
    },
    {
      key: 'tdf-group', icon: <FormOutlined />, label: 'ТДФ', section: 'tdf',
      children: [
        { key: 'tdf',           icon: <UnorderedListOutlined />, label: 'Наборы' },
        { key: 'formula-sheet', icon: <FunctionOutlined />,     label: 'Листы формул' },
      ],
    },
    {
      key: 'theory', icon: <BookOutlined />, label: 'Теория', section: 'theory',
      children: [
        { key: 'theory-browser',    icon: <ReadOutlined />,    label: 'Библиотека' },
        { key: 'theory-editor',     icon: <EditOutlined />,    label: 'Редактор', editOnly: true },
        { key: 'theory-print',      icon: <SnippetsOutlined />, label: 'Конспекты' },
        { key: 'theory-categories', icon: <FolderOutlined />,  label: 'Категории', editOnly: true },
      ],
    },
    { key: 'listki', icon: <ReadOutlined />, label: 'Листки', section: 'listki' },
    {
      key: 'lab', icon: <EditOutlined />, label: 'Лаборатория', section: 'lab',
      children: [
        { key: 'exam-tickets', icon: <IdcardOutlined />, label: 'Экзаменационные билеты' },
        { key: 'lab-trainers', icon: <ExperimentOutlined />, label: 'Тренажёры', editOnly: true },
        { key: 'excalidraw', icon: <EditOutlined />, label: 'Excalidraw' },
      ],
    },
    {
      key: 'admin-group', icon: <KeyOutlined />, label: 'Администрирование', section: 'admin',
      children: [
        { key: 'admin-users', icon: <TeamOutlined />, label: 'Пользователи' },
        { key: 'admin-audit', icon: <FileSearchOutlined />, label: 'Журнал действий' },
      ],
    },
  ];

  // Фильтрация меню по доступным секциям + правам на редактирование.
  // editOnly: true → пункт виден только editor/superadmin (не viewer).
  // Свойства `section`/`editOnly` удаляем из объекта, чтобы они не попали
  // в DOM (Ant Design ругается на неизвестные пропсы).
  const menuItems = filterMenuItems(allMenuItems, { hasSection, canEdit });

  const menuCollapsed = isDesktop && siderCollapsed;

  const menuEl = (
    <Menu
      mode="inline"
      selectedKeys={selectedMenuKey ? [selectedMenuKey] : []}
      openKeys={menuCollapsed ? compactOpenKeys : openKeys}
      onOpenChange={menuCollapsed ? setCompactOpenKeys : setOpenKeys}
      items={menuItems}
      onClick={handleMenuClick}
      style={{ borderRight: 0 }}
    />
  );

  // В свёрнутом виде подписи прячем, но ссылка на исходники остаётся на самом
  // логотипе (title + href) — это выполнение §13 AGPL, убирать её нельзя.
  const logo = (
    <div style={{
      minHeight: 64, display: 'flex', flexDirection: 'column', alignItems: 'center',
      justifyContent: 'center', padding: menuCollapsed ? '10px 8px' : '8px 16px 6px',
      flexShrink: 0, gap: 2, overflow: 'hidden',
    }}>
      <a
        href="https://github.com/evilfaust/lemma"
        target="_blank"
        rel="noreferrer"
        title={`Lemma${APP_VERSION ? ` v${APP_VERSION}` : ''} © 2026 Oleg Pavlyuchenko. Лицензия AGPL-3.0 — исходный код открыт`}
        style={{ display: 'flex', alignItems: 'center', gap: 8, lineHeight: 0, maxWidth: '100%' }}
      >
        <img
          src="/lemma-mark-v2.png"
          alt={menuCollapsed ? 'Lemma' : ''}
          width={menuCollapsed ? 34 : 38}
          height={menuCollapsed ? 34 : 38}
        />
        {!menuCollapsed && (
          <img src={lemmaWordmark} alt="Lemma" width={118} height={26} />
        )}
      </a>
      {!menuCollapsed && APP_VERSION && (
        <span style={{ fontSize: 10, lineHeight: 1, color: '#bfbfbf', letterSpacing: 0.2 }}>
          v{APP_VERSION}
        </span>
      )}
      {!menuCollapsed && (
        <a
          href="https://github.com/evilfaust/lemma"
          target="_blank"
          rel="noreferrer"
          title="Lemma © 2026 Oleg Pavlyuchenko. Лицензия AGPL-3.0 — исходный код открыт"
          style={{ fontSize: 9, lineHeight: 1, color: '#d9d9d9', letterSpacing: 0.2, textDecoration: 'none' }}
        >
          © Oleg Pavlyuchenko · AGPL-3.0
        </a>
      )}
    </div>
  );

  return (
    <Layout style={{ minHeight: '100vh' }}>
      {isDesktop && (
        <Sider
          width={220}
          collapsible
          collapsed={siderCollapsed}
          collapsedWidth={64}
          trigger={null}
          style={{ background: '#fff', boxShadow: '2px 0 8px rgba(0,0,0,0.05)' }}
        >
          {logo}
          {menuEl}
        </Sider>
      )}

      {!isDesktop && (
        <Drawer
          open={mobileDrawerOpen}
          onClose={() => setMobileDrawerOpen(false)}
          placement="left"
          width={260}
          styles={{ body: { padding: 0, overflowX: 'hidden' }, header: { display: 'none' } }}
          style={{ padding: 0 }}
        >
          {logo}
          {menuEl}
        </Drawer>
      )}

      <Layout>
        <Header style={{
          background: '#fff',
          padding: isDesktop ? '0 24px' : '0 12px',
          boxShadow: '0 2px 8px rgba(0,0,0,0.05)',
          display: 'flex', alignItems: 'center', gap: 8,
        }}>
          {!isDesktop && (
            <Button
              type="text"
              icon={<MenuOutlined style={{ fontSize: 20 }} />}
              onClick={() => setMobileDrawerOpen(true)}
              style={{ flexShrink: 0, width: 40, height: 40 }}
            />
          )}
          {isDesktop && (
            <Button
              type="text"
              aria-label={siderCollapsed ? 'Развернуть меню' : 'Свернуть меню'}
              title={siderCollapsed ? 'Развернуть меню' : 'Свернуть меню'}
              icon={siderCollapsed
                ? <MenuUnfoldOutlined style={{ fontSize: 18 }} />
                : <MenuFoldOutlined style={{ fontSize: 18 }} />}
              onClick={toggleSider}
              style={{ flexShrink: 0, width: 40, height: 40 }}
            />
          )}
          {breadcrumbItems ? (
            <Breadcrumb
              items={breadcrumbItems}
              style={{ flex: 1, fontSize: isDesktop ? 15 : 13 }}
            />
          ) : (
            <span style={{
              fontSize: isDesktop ? 20 : 16,
              fontWeight: 500, flex: 1,
              overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
            }}>
              {title}
            </span>
          )}
          <UserMenu compact={!isDesktop} />
        </Header>

        <Content style={{
          margin: noMargin ? 0 : (isDesktop ? '24px 16px 0' : '12px 8px 0'),
          // clip — чтобы внутри работали липкие панели (задачи, редактор работы, домашние тесты).
          overflow: canShowTaskBasket || ['daily-tests', 'task-desk'].includes(menuKey) ? 'clip' : 'hidden',
        }}>
          <div style={{
            padding: noMargin ? 0 : (isDesktop ? 24 : 16),
            minHeight: noMargin ? undefined : 360,
            height: noMargin ? '100%' : undefined,
            background: '#fff',
            borderRadius: noMargin ? 0 : 8,
          }}>
            <ErrorBoundary source="route" resetKeys={[location.pathname]}>
              <Suspense fallback={<LazyFallback />}>
                <Outlet />
              </Suspense>
            </ErrorBoundary>
          </div>
        </Content>
      </Layout>
    </Layout>
  );
}

// ── App (корень: провайдеры + роутер) ────────────────────────────────────────

function App() {
  return (
    <ConfigProvider theme={hybridTheme}>
      <BrowserRouter>
        <AuthProvider>
        <ReferenceDataProvider>
          <Routes>
            {/* Страница входа — не требует авторизации */}
            <Route path="/login" element={<LoginPage />} />

            {/* Редирект с корня → «Сегодня» (дом = рабочее пространство учителя) */}
            <Route path="/" element={<Navigate to={R.TODAY} replace />} />
            <Route path="/app" element={<Navigate to={R.TODAY} replace />} />

            {/* Все учительские страницы — за защитой авторизации */}
            <Route element={<ProtectedRoute />}>
            <Route element={<AppLayout />}>
              {/* Моё пространство (учительское фло) */}
              <Route path={R.TODAY}         element={<TodayDashboard />} />
              <Route path={R.ASSIGNMENT}    element={<AssignmentPage />} />
              <Route path={R.GROUPS}        element={<GroupManager />} />
              <Route path={R.GROUP_DETAIL}  element={<GroupDetail />} />
              <Route path={R.JOURNAL}       element={<GradeJournal />} />
              <Route element={<ProtectedRoute requireSection="workspace" requireEdit />}>
                <Route path={R.DAILY_TESTS} element={<DailyTestsPage />} />
                <Route path={R.STORIES} element={<StoriesPage />} />
              </Route>
              <Route path={R.KTP}           element={<KtpList />} />
              <Route path={R.KTP_EDITOR}    element={<KtpEditor />} />
              <Route path={R.CALENDAR}      element={<TeacherCalendar />} />
              <Route path={R.NOTES}         element={<NotesWorkspace />} />
              <Route path={R.TODOS}         element={<TodosPage />} />
              <Route path={R.MATERIALS}     element={<MaterialsLibrary />} />

              {/* Задачи */}
              <Route path={R.TASKS}   element={<TasksPage />} />
              <Route path={R.TASK_DESK} element={<TaskDeskPage />} />
              <Route path={R.BANK}    element={<BankPage />} />
              <Route path={R.STATS}   element={<Navigate to={R.BANK} replace />} />
              <Route path={R.CATALOG} element={<Navigate to={`${R.BANK}?tab=topics`} replace />} />

              {/* Рабочие листы */}
              <Route path={R.GENERATOR}      element={<TaskSheetGenerator />} />
              <Route path={R.EGE_VARIANT}    element={<EgeVariantGenerator />} />
              <Route path={R.EGE_PROFILE_VARIANT} element={<EgeProfileVariantGenerator />} />
              <Route path={R.OGE_VARIANT}    element={<OgeVariantGenerator />} />
              <Route path={R.EGE_SCORE_CALC} element={<EgeScoreCalculator />} />
              <Route path={R.TEST}           element={<TestWorkGenerator />} />
              <Route path={R.ENTRANCE_TEST}  element={<EntranceTestGenerator />} />
              <Route path={R.MC_TEST}        element={<MCTestPage />} />
              <Route path={R.MC_TEST_EDIT}   element={<MCTestPage />} />

              {/* Геймификация */}
              <Route path={R.QR}             element={<QRWorksheetGenerator />} />
              <Route path={R.PIXEL_ART}      element={<PixelArtWorksheet />} />
              <Route path={R.PIXEL_ART_TEAM} element={<TeamPixelArtWorksheet />} />
              <Route path={R.CRYPTOGRAM}     element={<CryptogramGenerator />} />
              <Route path={R.ROUTE_SHEET}    element={<RouteSheetGenerator />} />
              <Route path={R.MARATHON}       element={<MarathonGenerator />} />
              <Route path={R.CROSSWORD}     element={<CrosswordGenerator />} />
              <Route path={R.NONOGRAM}      element={<NonogramGenerator />} />

              {/* Работы — список и сравнение работ (тепловая карта ошибок) */}
              <Route path={R.WORKS}         element={<WorksPage />} />
              <Route path={R.WORKS_COMPARE} element={<WorksComparePage />} />
              <Route path={R.WORK_RESULTS}  element={<WorkResultsRoute />} />
              <Route path={R.TEST_RESULTS}  element={<WorkResultsRoute />} />

              {/* Ученики (viewer тоже видит) */}
              <Route path={R.STUDENTS}         element={<StudentsPage />} />
              <Route path={R.OLD_STUDENTS_HEATMAP} element={<Navigate to={R.WORKS_COMPARE} replace />} />
              <Route path={R.OLD_ACHIEVEMENTS} element={<Navigate to={R.ACHIEVEMENTS} replace />} />
              <Route path={R.STUDENT_DETAIL}   element={<StudentDetailRoute />} />

              {/* Геометрия — список (viewer тоже видит) */}
              <Route path={R.GEOMETRY_TASKS}   element={<GeometryTaskList />} />
              <Route path={R.GEOMETRY_WORKS}   element={<GeometryWorksPage />} />
              <Route path={R.GEOMETRY_WORK}    element={<GeometryWorkEditor />} />
              <Route path={R.GEOMETRY_SECTIONS} element={<SectionGenerator />} />
              <Route path={R.GEOMETRY_STEREO}  element={<StereoEditor />} />
              <Route path={R.GEOMETRY_PLANIM}  element={<PlanimEditor />} />

              {/* ТДФ — viewer тоже видит */}
              <Route path={R.TDF}          element={<TDFPage />} />
              <Route path={R.TDF_FLASHCARDS} element={<Navigate to={R.TDF} replace />} />
              <Route path={R.FORMULA_SHEET}  element={<FormulaSheetGenerator />} />

              <Route path={R.TASK_GENERATOR_CATALOG} element={<TaskGeneratorCatalog />} />

              {/* Тригонометрия */}
              <Route path={R.TRIG_MIXED}         element={<TrigMixedGenerator />} />
              <Route path={R.UNIT_CIRCLE}        element={<UnitCircleGenerator />} />
              <Route path={R.TRIG_VALUES}        element={<TrigValuesGenerator />} />
              <Route path={R.TRIG_EXPRESSIONS}   element={<TrigExpressionsGenerator />} />
              <Route path={R.INVERSE_TRIG}       element={<InverseTrigGenerator />} />
              <Route path={R.TRIG_EQUATIONS}     element={<TrigEquationsGenerator />} />
              <Route path={R.TRIG_EQUATIONS_ADV} element={<TrigEquationsAdvancedGenerator />} />
              <Route path={R.REDUCTION}          element={<ReductionFormulasGenerator />} />
              <Route path={R.ADDITION}           element={<AdditionFormulasGenerator />} />
              <Route path={R.DOUBLE_ANGLE}       element={<DoubleAngleGenerator />} />
              <Route path={R.TRIG_BY_VALUE}      element={<TrigByValueGenerator />} />
              <Route path={R.TRIG_EQUATIONS_EGE} element={<TrigEquationsEgeGenerator />} />
              <Route path={R.TRIG_INEQUALITIES}  element={<TrigInequalitiesGenerator />} />
              <Route path={R.TRIG_BASICS}        element={<TrigBasicsGenerator />} />
              <Route path={R.TRIG_CRYPTOGRAM}    element={<UnitCircleCryptogramGenerator />} />

              {/* Арифметика */}
              <Route path={R.ORAL_COUNTING} element={<OralCountingGenerator />} />
              <Route path={R.LOG_EXP_EQUATIONS} element={<LogExpEquationsGenerator />} />
              <Route path={R.POWERS_ROOTS} element={<OralPowersRootsGenerator />} />
              <Route path={R.FSU} element={<OralFsuGenerator />} />
              <Route path={R.LOGARITHMS} element={<OralLogarithmsGenerator />} />
              <Route path={R.EGE_BASE_ORAL} element={<OralEgeBaseGenerator />} />
              <Route path={R.FRACTIONS_ORAL} element={<OralFractionsGenerator />} />
              <Route path={R.ORAL_MIXED} element={<OralMixedGenerator />} />

              {/* Уравнения */}
              <Route path={R.LINEAR_EQUATIONS} element={<LinearEquationsGenerator />} />
              <Route path={R.QUADRATIC_EQUATIONS} element={<QuadraticEquationsGenerator />} />
              <Route path={R.IRRATIONAL_EQUATIONS} element={<IrrationalEquationsGenerator />} />
              <Route path={R.QUADRATIC_INEQUALITIES} element={<QuadraticInequalitiesGenerator />} />
              <Route path={R.LINEAR_INEQUALITIES} element={<LinearInequalitiesGenerator />} />
              <Route path={R.DOUBLE_INEQUALITIES} element={<DoubleInequalitiesGenerator />} />
              <Route path={R.INTERVAL_METHOD} element={<IntervalMethodGenerator />} />
              <Route path={R.LINEAR_SYSTEMS} element={<LinearSystemsGenerator />} />
              <Route path={R.QUADRATIC_SYSTEMS} element={<QuadraticSystemsGenerator />} />

              {/* Функции */}
              <Route path={R.GRAPH_DERIVATIVE} element={<GraphTasksGenerator />} />
              <Route path={R.DERIVATIVES} element={<DerivativesGenerator />} />
              <Route path={R.CHART_READING} element={<ChartTasksGenerator />} />
              <Route element={<ProtectedRoute requireSection="worksheets" />}>
                <Route path={R.EVERYDAY_MATH} element={<TextTaskGenerator key="everyday_math" generator="everyday_math" examNumber={1} />} />
                <Route path={R.FORMULA_CALC} element={<TextTaskGenerator key="formula_calc" generator="formula_calc" examNumber={4} />} />
                <Route path={R.PERCENTS} element={<TextTaskGenerator key="percent_calc" generator="percent_calc" examNumber={15} />} />
                <Route path={R.WORD_PROBLEMS} element={<TextTaskGenerator key="word_problems" generator="word_problems" examNumber={20} />} />
                <Route path={R.GRID_AREA} element={<TextTaskGenerator key="grid_area" generator="grid_area" examNumber={9} />} />
                <Route path={R.PLANIMETRY} element={<TextTaskGenerator key="planimetry" generator="planimetry" examNumber={12} />} />
                <Route path={R.APPLIED_GEOMETRY} element={<TextTaskGenerator key="applied_geometry" generator="applied_geometry" examNumber={10} />} />
                <Route path={R.UNITS_MATCH} element={<TextTaskGenerator key="units_match" generator="units_match" examNumber={2} />} />
                <Route path={R.PROBABILITY} element={<TextTaskGenerator key="probability" generator="probability" examNumber={5} />} />
                <Route path={R.TABLE_CHOICE} element={<TextTaskGenerator key="table_choice" generator="table_choice" examNumber={6} />} />
                <Route path={R.BASE18} element={<TextTaskGenerator key="base18_matching" generator="base18_matching" examNumber={18} />} />
              </Route>

              {/* Теория — просмотр (viewer тоже) */}
              <Route path={R.THEORY}            element={<TheoryPage />} />
              <Route path={R.THEORY_VIEW}       element={<TheoryArticleRoute />} />
              <Route path={R.THEORY_PRINT}      element={<TheoryPrintRoute />} />

              {/* Листки — библиотека и просмотр (доступно и viewer) */}
              <Route path={R.LISTKI}      element={<ListokLibrary />} />
              <Route path={R.LISTOK_VIEW} element={<ListokView />} />

              {/* Лаборатория */}
              <Route element={<ProtectedRoute requireSection="lab" requireEdit />}>
                <Route path={R.LAB_TRAINERS} element={<TrainerLab />} />
                {/* Прежний адрес (3.9.573–575) — тренажёр метода интервалов */}
                <Route path={R.INTERVAL_LAB} element={<Navigate to={`${R.LAB_TRAINERS}?t=interval`} replace />} />
              </Route>
              <Route element={<ProtectedRoute requireSection="lab" />}>
                <Route path={R.EXAM_TICKETS} element={<ExamTicketsPage />} />
              </Route>
              <Route path={R.EXCALIDRAW} element={
                <Suspense fallback={<LazyFallback />}>
                  <ExcalidrawSection />
                </Suspense>
              } />
            </Route>
            </Route>

            {/* Маршруты ТОЛЬКО для editor/superadmin — viewer редиректится на /app/tasks */}
            <Route element={<ProtectedRoute requireEdit />}>
              <Route element={<AppLayout />}>
                <Route path={R.WORK_IMPORT}      element={<WorkImporter />} />
                <Route path={R.WORK_EDITOR}      element={<WorkEditorRoute />} />
                <Route path={R.LISTOK_EDIT}      element={<ListokEditor />} />
                <Route path={R.IMPORT}           element={<TaskImporter />} />
                <Route path={R.ACHIEVEMENTS}     element={<AchievementManager />} />
                <Route path={R.GEOMETRY_TOPICS}  element={<GeometryTopicManager />} />
                <Route path={R.TDF_EDITOR}       element={<TDFEditorRoute />} />
                <Route path={R.TDF_VARIANTS}     element={<TDFVariantsRoute />} />
                <Route path={R.THEORY_NEW}       element={<TheoryEditorRoute />} />
                <Route path={R.THEORY_EDIT}      element={<TheoryEditorRoute />} />
                <Route path={R.THEORY_CATEGORIES} element={<TheoryCategoryManager />} />
                <Route path={R.GROUP_ROLLOVER}    element={<YearRolloverWizard />} />
                <Route path={R.SUMMER}             element={<VacationCampaignList />} />
                <Route path={R.SUMMER_CAMPAIGN}   element={<VacationCampaignDetail />} />
                <Route path={R.SUMMER_INDIVIDUAL} element={<SummerProgramList />} />
                <Route path={R.SUMMER_STUDENT}    element={<StudentProgramEditor />} />
                <Route path={R.CLASSIFY}          element={<ClassifySheetGenerator />} />
              </Route>
            </Route>

            {/* Администрирование — только superadmin */}
            <Route element={<ProtectedRoute requireSuperAdmin />}>
              <Route element={<AppLayout />}>
                <Route path={R.HERMES} element={<HermesPage />} />
                <Route path={R.ADMIN_USERS} element={<UserManager />} />
                <Route path={R.ADMIN_AUDIT} element={<AuditLogPage />} />
              </Route>
            </Route>

            {/* Fallback: любой /app/* который не совпал → задачи (тоже под защитой) */}
            <Route element={<ProtectedRoute />}>
              <Route path="/app/*" element={<Navigate to={R.TODAY} replace />} />
            </Route>
          </Routes>
        </ReferenceDataProvider>
        </AuthProvider>
      </BrowserRouter>
    </ConfigProvider>
  );
}

export default App;
