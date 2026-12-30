import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { App as AntApp } from 'antd';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';

// Экраны перестроенного раздела «Ученики» (v3.9.582): список по годам с
// учениками «без аккаунта» и карточка ученика вкладками.

const api = vi.hoisted(() => ({
  getStudents: vi.fn(),
  getAttemptsForRegisteredStudents: vi.fn(),
  getWorks: vi.fn(),
  getAchievements: vi.fn(),
  getTeachingGroups: vi.fn(),
  getTeachers: vi.fn(),
  getMembershipsByYear: vi.fn(),
  previewMergeStudents: vi.fn(),
  getAttemptsByStudentAllWithWorks: vi.fn(),
  getAttendanceByStudent: vi.fn(),
  getNotesByStudent: vi.fn(),
  getStudentMemberships: vi.fn(),
  getAttemptAnswersByAttemptsDetailed: vi.fn(),
  getTaskImageUrl: vi.fn(() => ''),
}));
vi.mock('../services/pocketbase', () => ({ api }));
vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({ canEdit: true, isSuperAdmin: true, teacher: { id: 't1' } }),
}));
vi.mock('../components/StudentDetailCharts', () => ({
  ScoreChart: ({ onPointClick, data }) => (
    <button type="button" onClick={() => onPointClick(data[0])}>точка графика</button>
  ),
  AttemptDetails: () => null,
}));
vi.mock('../components/students/StudentAvatar', () => ({ default: () => null }));
vi.mock('../components/students/StudentEditModal', () => ({ default: () => null }));

const { default: StudentProgressDashboard } = await import('../components/StudentProgressDashboard');
const { default: StudentDetailPage } = await import('../components/StudentDetailPage');
const { currentAcademicYear } = await import('../utils/academicYear');

const CUR = currentAcademicYear();

function Where() {
  const loc = useLocation();
  return <div data-testid="where">{loc.pathname + loc.search}</div>;
}

describe('список «Ученики»', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.getStudents.mockResolvedValue([
      { id: 'ann', name: 'Анна Смирнова', username: 'ann', teaching_group: 'g1', created: '2026-09-01' },
      { id: 'kid', name: 'Кирилл Вписанный', teaching_group: 'g1', external: true, created: '2026-09-01' },
      { id: 'old', name: 'Олег Прошлогодний', username: 'oleg', teaching_group: 'g0', created: '2025-09-01' },
    ]);
    api.getAttemptsForRegisteredStudents.mockResolvedValue([]);
    api.getWorks.mockResolvedValue([]);
    api.getAchievements.mockResolvedValue([]);
    api.getTeachingGroups.mockResolvedValue([
      { id: 'g1', name: '11 А', year: CUR },
      { id: 'g0', name: '10 А', year: '2000/2001' },
    ]);
    api.getTeachers.mockResolvedValue([]);
    api.getMembershipsByYear.mockResolvedValue([]);
  });

  const renderList = () => render(
    <AntApp>
      <MemoryRouter initialEntries={['/app/students']}>
        <Routes>
          <Route path="/app/students" element={<StudentProgressDashboard onOpenStudent={() => {}} onOpenHeatmap={() => {}} />} />
          <Route path="*" element={<Where />} />
        </Routes>
      </MemoryRouter>
    </AntApp>,
  );

  it('по умолчанию — текущий год; ученик «без аккаунта» виден, прошлогодний — нет; «Все годы» показывает всех', async () => {
    renderList();
    expect(await screen.findByRole('heading', { name: 'Ученики' })).toBeInTheDocument();
    expect(await screen.findByText('Анна Смирнова')).toBeInTheDocument();
    expect(screen.getByText('Кирилл Вписанный')).toBeInTheDocument();
    expect(screen.getAllByText('без аккаунта').length).toBeGreaterThan(0);
    expect(screen.queryByText('Олег Прошлогодний')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Тепловая карта/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Объединить аккаунты/ })).toBeInTheDocument();

    fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Учебный год' }));
    fireEvent.click(await screen.findByTitle('Все годы'));
    expect(await screen.findByText('Олег Прошлогодний')).toBeInTheDocument();
  });

  it('поиск сужает список, «Открыть класс» ведёт в карточку класса', async () => {
    renderList();
    await screen.findByText('Анна Смирнова');
    fireEvent.change(screen.getByRole('searchbox', { name: 'Поиск ученика' }), { target: { value: 'кирилл' } });
    await waitFor(() => expect(screen.queryByText('Анна Смирнова')).not.toBeInTheDocument());
    expect(screen.getByText('Кирилл Вписанный')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Открыть класс' }));
    expect(await screen.findByTestId('where')).toHaveTextContent('/app/groups/g1');
  });
});

describe('карточка ученика вкладками', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.getStudents.mockResolvedValue([{ id: 'ann', name: 'Анна Смирнова', username: 'ann', created: '2026-09-01', owner: 't1' }]);
    api.getAttemptsByStudentAllWithWorks.mockResolvedValue([
      { id: 'a1', status: 'submitted', score: 3, total: 4, created: '2026-10-01 10:00:00Z', expand: { session: { work: 'w1', expand: { work: { id: 'w1', title: 'Дроби' } } } } },
      { id: 'a2', status: 'submitted', score: 2, total: 4, created: '2026-10-05 10:00:00Z', expand: { session: { work: 'w1', expand: { work: { id: 'w1', title: 'Дроби' } } } } },
    ]);
    api.getAchievements.mockResolvedValue([]);
    api.getAttendanceByStudent.mockResolvedValue([]);
    api.getNotesByStudent.mockResolvedValue([]);
    api.getStudentMemberships.mockResolvedValue([
      { id: 'm1', year: CUR, status: 'active', expand: { group: { name: '11 А' } } },
    ]);
    api.getAttemptAnswersByAttemptsDetailed.mockResolvedValue([]);
  });

  const renderCard = (entry = '/app/students/ann') => render(
    <AntApp>
      <MemoryRouter initialEntries={[entry]}>
        <Routes>
          <Route path="/app/students/:id" element={<><StudentDetailPage studentId="ann" onBack={() => {}} /><Where /></>} />
        </Routes>
      </MemoryRouter>
    </AntApp>,
  );

  it('семь вкладок; вкладка пишется в адрес, ссылка открывает нужную', async () => {
    renderCard();
    expect(await screen.findByRole('heading', { name: 'Анна Смирнова' })).toBeInTheDocument();
    const tabs = screen.getAllByRole('tab').map((t) => t.textContent);
    expect(tabs).toEqual(['Обзор', 'Журнал', expect.stringMatching(/^Ошибки/), 'Работы2', 'Уроки', 'Награды', 'История обучения']);
    expect(screen.getByText(/Результаты по темам/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'История обучения' }));
    expect(await screen.findByText('11 А')).toBeInTheDocument();
    expect(screen.getByTestId('where')).toHaveTextContent('?tab=history');

    fireEvent.click(screen.getByRole('tab', { name: 'Уроки' }));
    expect(await screen.findByText(/Отметок посещаемости и заметок уроков пока нет/)).toBeInTheDocument();
  });

  it('точка графика открывает «Работы» с историей попыток и прокручивает к ней', async () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    renderCard();
    fireEvent.click(await screen.findByRole('button', { name: 'точка графика' }));
    const panel = await screen.findByRole('tabpanel');
    expect(within(panel).getByText(/История попыток \(2\)/)).toBeInTheDocument();
    expect(screen.getByTestId('where')).toHaveTextContent('?tab=works');
    await waitFor(() => expect(scroll).toHaveBeenCalled());
  });

  it('прямая ссылка ?tab=awards', async () => {
    renderCard('/app/students/ann?tab=awards');
    expect(await screen.findByText('Достижений пока нет')).toBeInTheDocument();
  });
});
