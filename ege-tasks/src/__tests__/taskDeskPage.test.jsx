import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { App } from 'antd';
import { MemoryRouter, useLocation } from 'react-router-dom';

// Новая страница задач (v3.9.659): «Редактировать» на каждой задаче, отбор в
// адресе, отмеченные, сбой чтения.

const api = vi.hoisted(() => Object.fromEntries([
  'getTaskDesk', 'searchTaskDesk', 'getStudentsTaskScores', 'getTeachingGroups', 'getStudentsByGroup', 'getTasksByIds', 'getShownTaskImages',
  'getTaskImageUrl', 'getTaskImages', 'getTaskStanding', 'getTaskAnswerHistory', 'updateTask', 'createTask', 'copyTask', 'getWorks',
  'getAttemptsCountByWork', 'getVariantsByWorks', 'addTasksToWork',
].map((name) => [name, vi.fn()])));
const auth = vi.hoisted(() => ({ canEdit: true, canDelete: true, aiEnabled: false, hasSection: () => false, teacher: { id: 'me' } }));
vi.mock('../services/pocketbase', () => ({ api }));
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('../contexts/ReferenceDataContext', () => ({
  useReferenceData: () => ({
    topics: [{ id: 'b13', title: 'Стереометрия', exam_type: 'ege_base', ege_number: 13 }, { id: 'p1', title: 'Планиметрия', exam_type: 'ege_profile', ege_number: 1 }],
    subtopics: [], tags: [], sources: [], years: [],
  }),
}));
vi.mock('../components/MathRenderer', () => ({ default: ({ text }) => <span>{text}</span> }));
vi.mock('../components/SimilarTasksPanel', () => ({ default: () => null }));
const searchTasksByMeaning = vi.hoisted(() => vi.fn());
vi.mock('../utils/taskTextSearch', () => ({ searchTasksByMeaning }));
vi.mock('../components/TaskEditModal', () => ({
  default: ({ task, visible, nav, onSave, onClose }) => (visible ? (
    <div data-testid="editor">
      {task ? task.code : 'новая'} {nav?.label}
      <button type="button" onClick={() => nav.next()}>дальше</button>
      <button type="button" onClick={async () => { await onSave(task?.id ?? null, { answer: '77' }); onClose(); }}>сохранить</button>
    </div>
  ) : null),
}));

// eslint-disable-next-line import/first
import TaskDesk from '../components/task-desk/TaskDesk';

const entry = (id, code, topic) => ({ id, code, topic, subtopic: [], tags: [], difficulty: '1', source: '', year: 0, created: '2026-01-01', flags: 2, works: 0, solved: 0, correct: 0 });
const TASKS = {
  t1: { id: 't1', code: 'Б13-001', topic: 'b13', statement_md: 'Объем конуса', answer: '5' },
  t2: { id: 't2', code: 'Б13-002', topic: 'b13', statement_md: 'Высота цилиндра', answer: '6' },
  t3: { id: 't3', code: 'П1-001', topic: 'p1', statement_md: 'Угол', answer: '7' },
};
let address;
const Address = () => { address = decodeURIComponent(useLocation().search.replace(/\+/g, ' ')); return null; };
const open = (path = '/app/task-desk') => render(
  <App><MemoryRouter initialEntries={[path]}><Address /><TaskDesk /></MemoryRouter></App>,
);
const row = async (code) => (await screen.findByRole('button', { name: code })).closest('article');

beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear();
  Object.assign(auth, { canEdit: true, canDelete: true, aiEnabled: false });
  api.getTaskDesk.mockResolvedValue([entry('t1', 'Б13-001', 'b13'), entry('t2', 'Б13-002', 'b13'), entry('t3', 'П1-001', 'p1')]);
  api.getTeachingGroups.mockResolvedValue([{ id: 'g1', name: '11 БАЗА' }]);
  api.getTasksByIds.mockImplementation(async (ids) => ids.map((id) => TASKS[id]).filter(Boolean));
  api.getTaskImageUrl.mockReturnValue('');
  api.getTaskImages.mockResolvedValue({ condition: [], solution: [], criteria: [] });
  api.getTaskStanding.mockResolvedValue({ works: [], hidden: 0, own: { c: 0, n: 0 }, reshu: { c: 0, n: 0 } });
  api.getTaskAnswerHistory.mockResolvedValue([]);
});
afterEach(cleanup);

describe('«Редактировать»', () => {
  it('на каждой строке сразу открывает окно правки, сохранённое видно в списке', async () => {
    open();
    const first = await row('Б13-001');
    await within(first).findByText('Объем конуса');
    api.updateTask.mockResolvedValue({ ...TASKS.t1, answer: '77' });
    fireEvent.click(within(first).getByRole('button', { name: 'Редактировать Б13-001' }));
    expect(await screen.findByTestId('editor')).toHaveTextContent('Б13-001 1 из 2');
    expect(address).not.toMatch(/task=/); // задача справа при этом не открывается
    fireEvent.click(screen.getByText('сохранить'));
    await waitFor(() => expect(api.updateTask).toHaveBeenCalledWith('t1', { answer: '77' }));
    expect(await within(await row('Б13-001')).findByText('77')).toBeTruthy();
    expect(screen.queryByTestId('editor')).toBeNull();
  });

  it('есть и на карточках, и у открытой задачи; из окна — к следующей', async () => {
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Карточки' }));
    await screen.findByText('Объем конуса');
    expect(screen.getAllByRole('button', { name: /^Редактировать / })).toHaveLength(2);
    fireEvent.click(await row('Б13-001'));
    const panel = await screen.findByRole('complementary', { name: 'Задача Б13-001' });
    fireEvent.click(within(panel).getByRole('button', { name: /Редактировать/ }));
    fireEvent.click(await screen.findByText('дальше'));
    await waitFor(() => expect(screen.getByTestId('editor')).toHaveTextContent('Б13-002 2 из 2'));
  });

  it('тому, кто только смотрит, правки нет', async () => {
    auth.canEdit = false;
    open();
    await row('Б13-001');
    expect(screen.queryByRole('button', { name: /Редактировать|Новая задача/ })).toBeNull();
    expect(screen.queryByRole('checkbox')).toBeNull();
  });
});

describe('поиск по смыслу', () => {
  const found = { found: new Map([['t3', 0.8], ['t1', 0.7], ['t2', 0.69]]), groups: new Map([['t3', 0], ['t1', 1], ['t2', 1]]) };
  const codes = () => screen.getAllByRole('article').map((item) => item.dataset.task);
  beforeEach(() => { auth.aiEnabled = true; searchTasksByMeaning.mockResolvedValue(found); });

  it('в том же списке: ближайшие первыми, одинаковые свёрнуты, «Редактировать» на месте', async () => {
    api.searchTaskDesk.mockResolvedValue(new Map());
    open('/app/task-desk?q=объем тела');
    fireEvent.click(await screen.findByRole('button', { name: 'По смыслу' }));
    await row('П1-001');
    expect(searchTasksByMeaning.mock.calls[0][0]).toBe('объем тела');
    expect(codes()).toEqual(['t3', 't1']);
    expect(screen.getByRole('status')).toHaveTextContent('3 задачи, без повторов — 2');
    expect(address).toMatch(/mean=1/);
    fireEvent.click(screen.getByRole('button', { name: 'и ещё 1 такая же' }));
    expect(codes()).toEqual(['t3', 't1', 't2']);
    expect(screen.getByRole('button', { name: 'Редактировать Б13-002' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Свернуть такие же' }));
    expect(codes()).toEqual(['t3', 't1']);
  });

  it('код ищется по словам и в этом режиме', async () => {
    api.searchTaskDesk.mockResolvedValue(new Map([['t2', 1]]));
    open('/app/task-desk?q=Б13-002&mean=1');
    await row('Б13-002');
    expect(searchTasksByMeaning).not.toHaveBeenCalled();
  });

  it('не ответил — так и сказано, и можно искать по словам', async () => {
    searchTasksByMeaning.mockRejectedValue(new Error('503'));
    api.searchTaskDesk.mockResolvedValue(new Map([['t1', 1]]));
    open('/app/task-desk?q=конус&mean=1&sort=near');
    expect(await screen.findByText(/Поиск по смыслу сейчас не отвечает/)).toBeTruthy();
    expect(screen.queryByText(/Ничего не нашлось/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Искать по словам' }));
    await row('Б13-001');
    expect(address).not.toMatch(/mean|sort/);
  });

  it('кому ИИ выключен, переключателя не видит', async () => {
    auth.aiEnabled = false;
    api.searchTaskDesk.mockResolvedValue(new Map([['t1', 1]]));
    open('/app/task-desk?q=конус&mean=1');
    await row('Б13-001');
    expect(screen.queryByRole('button', { name: 'По смыслу' })).toBeNull();
    expect(searchTasksByMeaning).not.toHaveBeenCalled();
  });
});

describe('отбор', () => {
  it('открывается тем, что в адресе; клавиши листают задачи', async () => {
    open('/app/task-desk?topic=p1&task=t3');
    expect(await screen.findByRole('complementary', { name: 'Задача П1-001' })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('П1 · Планиметрия');
    fireEvent.keyDown(document.body, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('complementary')).toBeNull());
    expect(address).toBe('?topic=p1');
  });

  it('стрелка вниз — следующая задача, в поле ввода — нет', async () => {
    open('/app/task-desk?exam=ege_base&task=t1');
    await screen.findByRole('complementary', { name: 'Задача Б13-001' });
    fireEvent.keyDown(screen.getByLabelText('Поиск задач'), { key: 'ArrowDown' });
    expect(address).toMatch(/task=t1/);
    fireEvent.keyDown(document.body, { key: 'ArrowDown' });
    expect(await screen.findByRole('complementary', { name: 'Задача Б13-002' })).toBeTruthy();
  });

  it('поиск идёт по всему банку и попадает в адрес', async () => {
    api.searchTaskDesk.mockResolvedValue(new Map([['t3', 1], ['t2', 0]]));
    open();
    await row('Б13-001');
    fireEvent.change(screen.getByLabelText('Поиск задач'), { target: { value: 'угол' } });
    await row('П1-001');
    expect(api.searchTaskDesk).toHaveBeenCalledWith('угол');
    expect(address).toMatch(/q=угол/);
    expect(screen.getByText(/Ещё в 1 задаче/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Показать и их' }));
    expect(await row('Б13-002')).toBeTruthy();
  });

  it('класс: «не решали» считает по ответам учеников класса', async () => {
    api.getStudentsByGroup.mockResolvedValue([{ id: 'u1' }]);
    api.getStudentsTaskScores.mockResolvedValue(new Map([['t1', { n: 5, c: 1, at: '2026-11-18' }]]));
    open('/app/task-desk?exam=ege_base&class=g1');
    expect(await screen.findByText(/11 БАЗА: верно 1 из 5/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'не решали' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Б13-001' })).toBeNull());
    expect(await row('Б13-002')).toBeTruthy();
  });

  it('класс не прочитался — список «не решали» не показываем', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    api.getStudentsByGroup.mockRejectedValue(new Error('нет связи'));
    open('/app/task-desk?exam=ege_base&class=g1&mode=new');
    expect(await screen.findByText(/Не узнали, что решал класс/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Б13-001' })).toBeNull();
  });
});

describe('отмеченные', () => {
  it('переживают смену темы и уходят в готовую работу', async () => {
    api.getWorks.mockResolvedValue([{ id: 'w1', title: 'Стереометрия, 11 класс', created: '2026-12-01' }]);
    api.getAttemptsCountByWork.mockResolvedValue(0);
    api.getVariantsByWorks.mockResolvedValue([{ id: 'v1', number: 1, tasks: ['t1'] }]);
    api.addTasksToWork.mockResolvedValue(1);
    open();
    fireEvent.click(within(await row('Б13-002')).getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: /Все темы/ }));
    const bar = await screen.findByRole('region', { name: 'Отмеченные задачи' });
    expect(bar).toHaveTextContent('Отмечено 1');
    fireEvent.click(within(bar).getByRole('button', { name: 'В готовую работу…' }));
    fireEvent.click(await screen.findByText('Стереометрия, 11 класс'));
    await screen.findByText(/Вариант 1, 1 задача/);
    fireEvent.click(screen.getByRole('button', { name: 'Добавить' }));
    await waitFor(() => expect(api.addTasksToWork).toHaveBeenCalledWith('w1', ['v1'], ['t2']));
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Отмеченные задачи' })).toBeNull());
  });
});

it('банк не прочитался — говорит об этом, а не «Ничего не нашлось»', async () => {
  vi.resetModules();
  const Fresh = (await import('../components/task-desk/TaskDesk')).default;
  vi.spyOn(console, 'error').mockImplementation(() => {});
  api.getTaskDesk.mockRejectedValueOnce(new Error('нет связи'));
  await act(async () => { render(<App><MemoryRouter><Fresh /></MemoryRouter></App>); });
  expect(screen.getByText(/Не удалось прочитать список задач/)).toBeTruthy();
  expect(screen.queryByText(/Ничего не нашлось/)).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));
  expect(await screen.findByRole('button', { name: 'Б13-001' })).toBeTruthy();
});
