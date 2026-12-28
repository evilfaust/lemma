import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { App } from 'antd';
import { MemoryRouter, useLocation } from 'react-router-dom';

const api = vi.hoisted(() => Object.fromEntries([
  'getLessons', 'getSchoolEvents', 'getTeachingGroups', 'getWorks', 'getTodos', 'getDeskJournal', 'getStoryManagement',
  'getFreshAttempts', 'getFreshAnswers', 'getDeadlineAssignments', 'getAssignmentProgress', 'getCampaigns',
  'getLesson', 'updateLesson', 'getStudentsByGroup', 'getLessonAttendance', 'completeTodo',
].map((k) => [k, vi.fn()])));
vi.mock('../shared/services/pocketbase', () => ({ api }));
vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({ teacher: { id: 'me', name: 'Анна Петровна' }, canEdit: true, hasSection: () => false }),
}));
vi.mock('../components/workspace/calendar/LessonSheet', () => ({ default: () => null }));
vi.mock('../components/workspace/calendar/LessonModal', () => ({ default: ({ open, initial, onOpenMaterial }) => (open ? (
  <div>форма урока {initial.id}<button type="button" onClick={() => onOpenMaterial('t1', 'mc_test')}>тест урока</button></div>
) : null) }));
vi.mock('../components/workspace/calendar/CreateEventModal', () => ({ default: () => null }));
import TodayDashboard from '../components/workspace/TodayDashboard';

const group = { id: 'g', name: '11 А', kind: 'class', student_schedule: true };
const lesson = (id, d, extra = {}) => ({
  id, title: `Урок ${id}`, group: 'g', owner: 'me', status: 'planned', materials: [], date_plan: d.toISOString(), expand: { group }, ...extra,
});
const Where = () => { const { pathname, search } = useLocation(); return <output>{decodeURIComponent(pathname + search)}</output>; };
const open = () => render(<MemoryRouter><App><TodayDashboard /><Where /></App></MemoryRouter>);
let lessons;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 14, 16, 0) });
  Object.values(api).forEach((f) => f.mockReset().mockResolvedValue([]));
  lessons = [
    lesson('past', new Date(2026, 11, 10, 10, 15)),
    lesson('last', new Date(2026, 11, 14, 14, 5)),
    lesson('off', new Date(2026, 11, 14, 12, 0), { status: 'cancelled' }),
    lesson('soon', new Date(2026, 11, 16, 10, 15)),
  ];
  api.getLessons.mockImplementation(async () => lessons);
  api.getDeskJournal.mockResolvedValue({ columns: [], marks: [], attendance: [], rosters: new Map(), groups: new Map() });
  api.getStoryManagement.mockResolvedValue({ submissions: [] });
  api.getAssignmentProgress.mockResolvedValue(new Map());
  api.getLesson.mockImplementation(async (id) => lessons.find((l) => l.id === id));
  api.getStudentsByGroup.mockResolvedValue([{ id: 's', name: 'Иванов' }]);
  api.updateLesson.mockResolvedValue({});
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('«Сегодня»', () => {
  it('закрывает урок одним окном: ДЗ дописывается к свежим материалам, карточка идёт дальше', async () => {
    open();
    fireEvent.click(await screen.findByRole('button', { name: /^check-square Закрыть урок$/ }));
    const dialog = await screen.findByRole('dialog');
    await within(dialog).findByText('Иванов');
    lessons[1] = { ...lessons[1], materials: [{ type: 'work', id: 'w' }] }; // добавили в другой вкладке
    fireEvent.change(within(dialog).getByLabelText('Задано к следующему уроку'), { target: { value: ' № 4–8 ' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Урок проведён' }));
    await waitFor(() => expect(api.updateLesson).toHaveBeenCalledWith('last', {
      status: 'done',
      materials: [{ type: 'work', id: 'w' }, { type: 'text', text: '№ 4–8', visible: true, role: 'homework', due: 'next' }],
    }));
    expect(await screen.findByText(/На сегодня всё · Среда, 16 декабря/)).toBeInTheDocument();
    expect(screen.getByText('Задано к уроку: № 4–8')).toBeInTheDocument();
  });

  it('без задания материалы не трогает', async () => {
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Закрыть: Урок past' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Урок проведён' }));
    await waitFor(() => expect(api.updateLesson).toHaveBeenCalledWith('past', { status: 'done' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Закрыть: Урок past' })).not.toBeInTheDocument());
  });

  it('отменённый урок подписан отменённым и ничего не просит', async () => {
    open();
    const row = (await screen.findByText('Урок off')).closest('.td-lesson');
    expect(within(row).getByText('отменён')).toBeInTheDocument();
    expect(within(row).queryByText(/Материалы/)).not.toBeInTheDocument();
    expect(within(row).queryByLabelText(/Закрыть урок/)).not.toBeInTheDocument();
  });

  it('«Материалы» открывают форму этого урока, а не пустой генератор', async () => {
    open();
    // Кнопка без материалов — только у «last»: прочие сегодня отменены.
    fireEvent.click(await screen.findByRole('button', { name: /Материалы/ }));
    expect(await screen.findByText('форма урока last')).toBeInTheDocument();
    // Тест открывается в редакторе тестов, а не как работа.
    fireEvent.click(screen.getByRole('button', { name: 'тест урока' }));
    expect(await screen.findByText('/app/worksheets/mc-test/t1')).toBeInTheDocument();
  });

  it('пишет «Всё закрыто» только когда всё прочитано', async () => {
    lessons = [];
    const view = open();
    expect(await screen.findByText('Всё закрыто')).toBeInTheDocument();
    view.unmount();
    api.getDeskJournal.mockRejectedValue(new Error('нет сети'));
    open();
    expect(await screen.findByText(/Не удалось проверить: журнал/)).toBeInTheDocument();
    expect(screen.queryByText('Всё закрыто')).not.toBeInTheDocument();
  });

  it('пробел журнала: названы экзамен и ученик, «Внести» передаёт журналу колонки', async () => {
    lessons = [];
    const block = { id: 'B', kind: 'exam', title: 'Зимний экзамен' };
    const col = (id, role) => ({ id, role, title: id, group: 'g', block: 'B', date: '2026-12-12 12:00:00.000Z', expand: { block } });
    api.getDeskJournal.mockResolvedValue({
      columns: [col('p1', 'work'), col('tot', 'total')], attendance: [],
      marks: [{ col: 'tot', student: 's1', value: '5' }],
      rosters: new Map([['g', [{ id: 's1', name: 'Алексеева Мария' }, { id: 's2', name: 'Борисов Илья' }]]]),
      groups: new Map([['g', group]]),
    });
    open();
    expect(await screen.findByText('Зимний экзамен')).toBeInTheDocument();
    expect(screen.getByText(/^нет отметок: Борисов Илья · 12 дек/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Внести: Зимний экзамен' }));
    expect(await screen.findByText('/app/journal?group=g&gaps=p1,tot')).toBeInTheDocument();
  });

  it('чужие выдачи и дела в «За мной» не попадают (superadmin читает все)', async () => {
    lessons = [];
    const s = (id, owner) => ({ id, owner, deadline: '2026-12-01 10:00:00.000Z', student_title: `Выдача ${id}` });
    api.getDeadlineAssignments.mockResolvedValue([s('моя', 'me'), s('чужая', 'other')]);
    api.getTodos.mockResolvedValue([{ id: 't', owner: 'other', title: 'Чужое дело', due_date: '2026-12-10 00:00:00.000Z' }]);
    open();
    expect(await screen.findByText('Выдача моя')).toBeInTheDocument();
    expect(screen.queryByText('Выдача чужая')).not.toBeInTheDocument();
    expect(screen.queryByText('Чужое дело')).not.toBeInTheDocument();
  });
});
