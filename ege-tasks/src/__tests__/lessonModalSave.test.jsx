import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { App } from 'antd';
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom';

// Окно урока (3.9.635): правки не теряются, чужие не затираются, ученикам
// ничего не открывается до «Сохранить».
const api = vi.hoisted(() => Object.fromEntries([
  'getLesson', 'getLessons', 'updateLesson', 'createSession', 'getSessionsByIds', 'getSessionsByWorks', 'getSessionsByWork',
  'getSessionsByMCTests', 'getMCTestsLight', 'getGeometryWorksLight', 'getProgramWorkIds', 'getLessonNote', 'getWork', 'setWorkShowSharing',
].map((k) => [k, vi.fn()])));
vi.mock('../shared/services/pocketbase', () => ({ api }));
vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({ teacher: { id: 'me' }, canEdit: true, canDelete: true }), useOptionalAuth: () => ({ canEdit: true }),
}));
vi.mock('../components/workspace/AttendanceRoster', () => ({ default: () => null }));
vi.mock('../components/workspace/calendar/LessonJournalBlock', () => ({ default: () => null }));
import LessonModal from '../components/workspace/calendar/LessonModal';

const group = { id: 'g', name: '11 А', kind: 'class', student_schedule: true };
const lesson = {
  id: 'l', title: 'Логарифмы', group: 'g', owner: 'me', status: 'planned', time_slot: '1', materials: [],
  date_plan: new Date(2026, 11, 14, 10, 15).toISOString(), conference_url: '', expand: { group },
};
const works = [{ id: 'w1', title: 'Проверочная' }];
const props = { onSaved: vi.fn(), onCancel: vi.fn(), onOpenNote: vi.fn(), onOpenMaterial: vi.fn(), onDelete: vi.fn(), onRepeat: vi.fn() };
const Where = () => { const go = useNavigate(); return <><output>{useLocation().pathname}</output><button type="button" onClick={() => go('/other')}>меню</button></>; };
const open = (initial = lesson) => render(
  <MemoryRouter initialEntries={['/cal']}><App><LessonModal open initial={initial} groups={[group]} works={works} canEdit {...props} /><Where /></App></MemoryRouter>,
);
const window_ = async () => (await screen.findAllByRole('dialog'))[0];
const typeTitle = async (value) => fireEvent.change(await screen.findByDisplayValue('Логарифмы'), { target: { value } });
const question = () => screen.findByText('Сохранить правки в уроке?').then((n) => n.closest('[role="dialog"]'));
const press = (root, name) => fireEvent.click(within(root).getByRole('button', { name }));

beforeEach(() => {
  Object.values(api).forEach((f) => f.mockReset().mockResolvedValue([]));
  Object.values(props).forEach((f) => f.mockReset());
  api.getProgramWorkIds.mockResolvedValue(new Set());
  api.getLessonNote.mockResolvedValue(null);
  api.getLesson.mockResolvedValue(lesson);
  api.updateLesson.mockImplementation(async (id, patch) => ({ ...lesson, ...patch }));
  api.createSession.mockResolvedValue({ id: 's1', work: 'w1', is_open: true });
});
afterEach(cleanup);

describe('окно урока: правки', () => {
  it('без правок закрывается сразу', async () => {
    open();
    await screen.findByDisplayValue('Логарифмы');
    press(await window_(), 'Отмена');
    expect(props.onCancel).toHaveBeenCalled();
    expect(screen.queryByText('Сохранить правки в уроке?')).toBeNull();
  });

  it('с правками спрашивает; «Вернуться» оставляет, «Не сохранять» закрывает без записи', async () => {
    open();
    await typeTitle('Новая тема');
    press(await window_(), 'Отмена');
    press(await question(), 'Вернуться');
    expect(props.onCancel).not.toHaveBeenCalled();
    expect(screen.getByDisplayValue('Новая тема')).toBeInTheDocument();
    press(await window_(), 'Отмена');
    press(await question(), 'Не сохранять');
    expect(props.onCancel).toHaveBeenCalled();
    expect(api.updateLesson).not.toHaveBeenCalled();
  });

  it('уход по меню тоже спрашивает; «Сохранить» пишет только изменённое и уводит', async () => {
    open();
    await typeTitle('Новая тема');
    fireEvent.click(screen.getByText('меню'));
    const ask = await question();
    expect(screen.getByText('/cal')).toBeInTheDocument();
    press(ask, 'Сохранить');
    expect(await screen.findByText('/other')).toBeInTheDocument();
    expect(api.updateLesson).toHaveBeenCalledWith('l', { title: 'Новая тема' });
  });

  it('сбой записи: окно и правки остаются', async () => {
    api.updateLesson.mockRejectedValue(new Error('нет сети'));
    open();
    await typeTitle('Новая тема');
    press(await window_(), 'Сохранить');
    expect(await screen.findByText(/Правки остались в окне/)).toBeInTheDocument();
    expect(props.onSaved).not.toHaveBeenCalled();
    expect(screen.getByDisplayValue('Новая тема')).toBeInTheDocument();
  });

  it('тему поменяли в другом месте — спрашивает, прежде чем заменить', async () => {
    api.getLesson.mockResolvedValue({ ...lesson, title: 'Тема коллеги' });
    open();
    await typeTitle('Моя тема');
    press(await window_(), 'Сохранить');
    expect(await screen.findByText(/Там поменяли: тема/)).toBeInTheDocument();
    expect(api.updateLesson).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Записать мои' }));
    await waitFor(() => expect(api.updateLesson).toHaveBeenCalledWith('l', { title: 'Моя тема' }));
  });

  it('набранный, но не добавленный текст ДЗ сохраняется', async () => {
    open();
    fireEvent.change(await screen.findByPlaceholderText(/Текст/), { target: { value: '№ 5–7' } });
    press(await window_(), 'Сохранить');
    await waitFor(() => expect(api.updateLesson).toHaveBeenCalled());
    expect(api.updateLesson.mock.calls[0][1].materials).toEqual([expect.objectContaining({ type: 'text', text: '№ 5–7' })]);
  });
});

describe('окно урока: приём открывается только сохранением', () => {
  const online = { ...lesson, materials: [{ type: 'work', id: 'w1', title: 'Проверочная' }] };
  const goOnline = async () => {
    await screen.findByText('Проверочная');
    fireEvent.mouseDown(document.querySelector('.lm-deliver .ant-select-selector'));
    fireEvent.click(await screen.findByText('Решать онлайн'));
    await screen.findByText('приём откроется, когда сохраните урок');
  };

  it('«Не сохранять» — ничего не открыто', async () => {
    api.getLesson.mockResolvedValue(online);
    open(online);
    await goOnline();
    press(await window_(), 'Отмена');
    press(await question(), 'Не сохранять');
    expect(api.createSession).not.toHaveBeenCalled();
    expect(api.setWorkShowSharing).not.toHaveBeenCalled();
  });

  it('«Сохранить» открывает приём и пишет его в урок', async () => {
    api.getLesson.mockResolvedValue(online);
    open(online);
    await goOnline();
    press(await window_(), 'Сохранить');
    await waitFor(() => expect(props.onSaved).toHaveBeenCalled());
    expect(api.createSession).toHaveBeenCalledTimes(1);
    expect(api.updateLesson.mock.calls[0][1].materials[0]).toMatchObject({ id: 'w1', deliver: 'online', session: 's1' });
    expect(await screen.findByText(/приём открыт: «Проверочная»/)).toBeInTheDocument();
  });

  it('приём не открылся — урок не записан, правки в окне', async () => {
    api.getLesson.mockResolvedValue(online);
    api.createSession.mockRejectedValue(new Error('нет сети'));
    open(online);
    await goOnline();
    press(await window_(), 'Сохранить');
    expect(await screen.findByText(/не открылся приём «Проверочная»/)).toBeInTheDocument();
    expect(api.updateLesson).not.toHaveBeenCalled();
  });
});
