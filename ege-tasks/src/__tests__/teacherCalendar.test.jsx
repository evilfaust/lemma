import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { App } from 'antd';
import { MemoryRouter } from 'react-router-dom';

const api = vi.hoisted(() => Object.fromEntries([
  'getTeachingGroups', 'getLessons', 'getSessionsWithDeadline', 'getWorks', 'getTodos', 'getSchoolEvents',
  'createLesson', 'updateLesson', 'updateSession', 'updateTodo', 'getLessonNote',
].map((k) => [k, vi.fn()])));
const grid = vi.hoisted(() => ({ props: null }));
vi.mock('../shared/services/pocketbase', () => ({ api }));
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ teacher: { id: 'me' }, canEdit: true, canDelete: true }) }));
vi.mock('../hooks/useIsMobile', () => ({ default: () => false }));
vi.mock('react-big-calendar/lib/addons/dragAndDrop', () => ({
  default: () => function Grid(props) { grid.props = props; return <div>{props.events.map((e) => <i key={e.id}>{e.title}</i>)}</div>; },
}));
vi.mock('../components/workspace/calendar/RightRail', () => ({ default: () => null }));
vi.mock('../components/workspace/calendar/CreateEventModal', () => ({ default: () => null }));
vi.mock('../components/workspace/calendar/LessonModal', () => ({
  default: ({ open, initial, onRepeat }) => (open ? <button type="button" onClick={() => onRepeat(initial)}>серия</button> : null),
}));
import TeacherCalendar from '../components/workspace/TeacherCalendar';

const at = (d, h, m) => new Date(2026, 11, d, h, m).toISOString();
const lesson = {
  id: 'l', title: 'Занятие 1', group: 'g', owner: 'me', status: 'planned', time_slot: '1', date_plan: at(14, 10, 15),
  materials: [{ type: 'text', text: '№ 4–8', role: 'homework' }],
};
const open = () => render(<MemoryRouter><App><TeacherCalendar /></App></MemoryRouter>);
const eventOf = (type) => grid.props.events.find((e) => e.resource.type === type);

beforeEach(() => {
  localStorage.clear();
  Object.values(api).forEach((f) => f.mockReset().mockResolvedValue([]));
  api.getTeachingGroups.mockResolvedValue([{ id: 'g', name: '11 А' }]);
  api.getLessons.mockResolvedValue([lesson]);
  api.getTodos.mockResolvedValue([{ id: 't', title: 'Проверить тетради', due_date: at(14, 9, 0) }]);
  api.getLessonNote.mockResolvedValue(null);
});
afterEach(cleanup);

describe('календарь учителя', () => {
  it('сбой связи назван, остальное видно, «Повторить» дочитывает', async () => {
    api.getLessons.mockRejectedValue(new Error('нет сети'));
    open();
    expect(await screen.findByText('Не загрузились: уроки')).toBeInTheDocument();
    expect(screen.getByText('Проверить тетради')).toBeInTheDocument();
    api.getLessons.mockResolvedValue([lesson]);
    fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));
    expect(await screen.findByText('Занятие 1')).toBeInTheDocument();
    expect(screen.queryByText(/Не загрузились/)).toBeNull();
  });

  it('в «Дне» вместе со временем переезжает пара; дело тоже переносится', async () => {
    localStorage.setItem('calendar.prefs', JSON.stringify({ view: 'day' }));
    open();
    await screen.findByText('Занятие 1');
    await act(() => grid.props.onEventDrop({ event: eventOf('lesson'), start: new Date(2026, 11, 14, 14, 0) }));
    expect(api.updateLesson).toHaveBeenCalledWith('l', { date_plan: at(14, 14, 5), time_slot: '3' });
    await act(() => grid.props.onEventDrop({ event: eventOf('todo'), start: new Date(2026, 11, 16, 0, 0), isAllDay: true }));
    expect(api.updateTodo).toHaveBeenCalledWith('t', { due_date: at(16, 9, 0) });
  });

  it('текстовый материал в боковой панели подписан своим текстом', async () => {
    open();
    await screen.findByText('Занятие 1');
    act(() => grid.props.onSelectEvent(eventOf('lesson')));
    expect(await screen.findByText('№ 4–8')).toBeInTheDocument();
    expect(screen.queryByText('Работа')).toBeNull();
  });

  it('серия оборвалась: повтор создаёт только недостающие, даже если ответ потерялся', async () => {
    const server = [lesson];
    api.getLessons.mockImplementation(async () => [...server]);
    let n = 0;
    api.createLesson.mockImplementation(async (p) => {
      n += 1;
      if (n === 4) throw new Error('нет сети');
      server.push({ ...p, id: `n${n}` });
      if (n === 3) throw new Error('ответ потерялся'); // записано, но мы об этом не знаем
      return p;
    });
    open();
    await screen.findByText('Занятие 1');
    act(() => grid.props.onSelectEvent(eventOf('lesson')));
    fireEvent.click(await screen.findByRole('button', { name: /Отметить посещаемость/ }));
    fireEvent.click(await screen.findByText('серия'));
    const dialog = (await screen.findByText('Повторить занятие серией')).closest('[role="dialog"]');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Создать 9 занятий' }));
    expect(await screen.findByText(/Серия создана не вся: 2 из 9/)).toBeInTheDocument();
    n = 10;
    fireEvent.click(await within(dialog).findByRole('button', { name: 'Создать 7 занятий' }));
    expect(await screen.findByText('Создано занятий: 9')).toBeInTheDocument();
    const dates = server.slice(1).map((l) => l.date_plan);
    expect(dates).toHaveLength(9);
    expect(new Set(dates).size).toBe(9);
    await waitFor(() => expect(screen.queryByText('Повторить занятие серией')).toBeNull());
  });
});
