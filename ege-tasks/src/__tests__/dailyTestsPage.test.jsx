import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { App } from 'antd';
import { classes, day, overview, series, test } from './helpers/dailyDeskData';

const api = vi.hoisted(() => Object.fromEntries(['getDailyTestsOverview', 'getSchoolEvents', 'manageDailyTests', 'getDailyTests', 'getDailyTestReview', 'getDailyTestPreview',
  'getDailyTestAnalytics', 'getDailyTestCoverage', 'getDailyHistoryPlan', 'getRelatedResults', 'getWorks'].map(name => [name, vi.fn()])));
vi.mock('../shared/services/pocketbase', () => ({ api }));
const auth = vi.hoisted(() => ({ canEdit: true }));
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => auth, useOptionalAuth: () => auth }));
vi.mock('../components/MathRenderer', () => ({ default: ({ text }) => <div>{text}</div> }));
vi.mock('../components/TaskSelectModal', () => ({ default: () => null }));
vi.mock('../components/results/RelatedResultsTable', () => ({ default: () => <div>Все сданные работы</div> }));
vi.mock('../components/workspace/daily-tests/DailyTestVariantEditor', () => ({ default: ({ data, onSaved }) => <div>Редактор: {data.test.title}<button type="button">Правка</button><button type="button" onClick={onSaved}>Сохранить в тесте</button></div> }));
const reference = vi.hoisted(() => ({
  egeBaseTopics: Array.from({ length: 21 }, (_, i) => ({ id: `topic${i + 1}`, ege_number: i + 1, title: `ЕГЭ-База. №${i + 1} Тема ${i + 1}` })), subtopics: [], topics: [],
}));
vi.mock('../contexts/ReferenceDataContext', () => ({ useReferenceData: () => reference }));
import DailyTestsPage from '../components/workspace/daily-tests/DailyTestsPage';

let address;
const Address = () => { const { search } = useLocation(); address = search; return null; };
const mount = (search = '') => render(<MemoryRouter initialEntries={[`/app/daily-tests${search}`]}><App><DailyTestsPage /><Address /></App></MemoryRouter>);
const section = async title => within((await screen.findByRole('heading', { name: title })).closest('section'));
const menu = async (row, item) => {
  fireEvent.click(await screen.findByRole('button', { name: `Ещё: ${row}` }));
  if (item) fireEvent.click(await screen.findByRole('menuitem', { name: item }));
};
const title = n => { const [, month, date] = day(n).split('-').map(Number); return `Тест ${date} ${['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'][month - 1]}`; };

beforeEach(() => {
  vi.resetAllMocks();
  auth.canEdit = true;
  window.scrollTo = vi.fn();
  api.getSchoolEvents.mockResolvedValue([]);
  api.getDailyTestAnalytics.mockRejectedValue(new Error('Не нужна'));
  api.getDailyTestCoverage.mockResolvedValue({ tests: 0, untagged: 0, items: [] });
  api.manageDailyTests.mockResolvedValue({});
});

describe('«Домашние тесты»: список', () => {
  it('раскладывает тесты по тому, что с ними происходит; два класса — одна строка', async () => {
    api.getDailyTestsOverview.mockResolvedValue(overview([
      test('d1', 'b11', 3, { pack: 'p', state: 'draft' }), test('d2', 'b10', 3, { pack: 'p', state: 'draft' }),
      test('late', 'b11', -5, { state: 'draft' }), test('plan', 'b11', 2),
      test('past', 'b11', -4, { submitted: 2, review: 1, score: 15, max: 21 }), test('off', 'b11', -9, { state: 'cancelled' }),
    ]));
    mount();
    const drafts = await section('Черновики');
    expect(drafts.getAllByRole('article')).toHaveLength(1);
    expect(drafts.getByRole('article')).toHaveTextContent('11 БАЗА10 БАЗА');
    expect((await section('Не опубликованы, дата прошла')).getByRole('button', { name: 'Выбрать новую дату' })).toBeInTheDocument();
    expect((await section('Откроются сами')).getByRole('button', { name: 'Посмотреть' })).toBeInTheDocument();
    const past = await section('Прошли');
    expect(past.getByText('2 из 2')).toBeInTheDocument();
    expect(past.getByRole('button', { name: 'На проверку: 1' })).toBeInTheDocument();
    expect(await section('Отменены')).toBeTruthy();
    // Общий тест виден и в классе, у которого он второй.
    fireEvent.click(screen.getByRole('button', { name: '10 БАЗА', pressed: false }));
    expect(screen.getAllByRole('article')).toHaveLength(1);
    expect(screen.queryByText(/ЕДТ|сери/i)).not.toBeInTheDocument();
  });

  it('сбой загрузки не выглядит как пустой список и повторяется кнопкой', async () => {
    api.getDailyTestsOverview.mockRejectedValue(new Error('Нет связи с сервером'));
    mount();
    expect(await screen.findByText('Не удалось загрузить домашние тесты')).toBeInTheDocument();
    expect(screen.queryByText('Тестов пока нет')).not.toBeInTheDocument();
    api.getDailyTestsOverview.mockResolvedValue(overview([]));
    fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));
    expect(await screen.findByText('Тестов пока нет')).toBeInTheDocument();
    expect(screen.queryByText('Не удалось загрузить домашние тесты')).not.toBeInTheDocument();
  });

  it('прошлогодний класс не мешается в общем списке, но открывается своей кнопкой', async () => {
    api.getDailyTestsOverview.mockResolvedValue(overview([test('n', 'b11', 2), test('o', 'old', -200)]));
    mount();
    await section('Откроются сами');
    expect(screen.queryByRole('heading', { name: 'Прошли' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /9 А/ }));
    expect((await section('Прошли')).getAllByRole('article')).toHaveLength(1);
  });

  it('без права правки остаётся только чтение', async () => {
    auth.canEdit = false;
    api.getDailyTestsOverview.mockResolvedValue(overview([test('d', 'b11', 3, { state: 'draft' }), test('l', 'b11', 0)]));
    mount();
    expect((await section('Черновики')).getByRole('button', { name: 'Посмотреть' })).toBeInTheDocument();
    for (const name of ['Новый тест', 'Настройки', 'Проверить и опубликовать']) expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
    await menu(title(3));
    expect((await screen.findAllByRole('menuitem')).map(item => item.textContent)).toEqual(['Как видит ученик']);
  });
});

describe('«Домашние тесты»: действия', () => {
  it('черновик удаляется после подтверждения, сразу у всех классов', async () => {
    api.getDailyTestsOverview.mockResolvedValue(overview([test('d1', 'b11', 3, { pack: 'p', state: 'draft' }), test('d2', 'b10', 3, { pack: 'p', state: 'draft' })]));
    mount();
    await menu(title(3), 'Удалить черновик');
    expect(await screen.findByText('Ученики их не видели. Задачи банка останутся.')).toBeInTheDocument();
    expect(api.manageDailyTests).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Удалить' }));
    await waitFor(() => expect(api.manageDailyTests).toHaveBeenCalledWith('delete', { ids: ['d1', 'd2'], confirmed: true }));
  });

  it('просроченные черновики убираются одной кнопкой', async () => {
    api.getDailyTestsOverview.mockResolvedValue(overview([test('x', 'b11', -5, { state: 'draft' }), test('y', 'b11', -3, { state: 'draft' }), test('z', 'b11', 3, { state: 'draft' })]));
    mount();
    fireEvent.click(await screen.findByRole('button', { name: 'Удалить оба' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Удалить' }));
    await waitFor(() => expect(api.manageDailyTests).toHaveBeenCalledWith('delete', { ids: ['x', 'y'], confirmed: true }));
  });

  it('сданный тест по умолчанию отменяется, а не стирается', async () => {
    api.getDailyTestsOverview.mockResolvedValue(overview([test('l', 'b11', 0, { opens_at: new Date(Date.now() - 3600000).toISOString(), submitted: 1, assigned: 2 })]));
    mount();
    await menu(title(0), 'Убрать тест');
    expect(await screen.findByRole('radio', { name: /Отменить/ })).toBeChecked();
    expect(screen.getByText(/Вместе с ответами и результатами 1 ученика/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Отменить тест' }));
    await waitFor(() => expect(api.manageDailyTests).toHaveBeenCalledWith('pack_cancel', { ids: ['l'] }));
  });

  it('у выданного меняется только срок, у черновика — и классы', async () => {
    api.getDailyTestsOverview.mockResolvedValue(overview([test('d', 'b11', 3, { state: 'draft' }), test('p', 'b11', 5)]));
    mount();
    await menu(title(5), 'Изменить даты');
    expect(await screen.findByText(/Тест уже выдан: классы не меняются/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Сдать до'), { target: { value: day(9) } });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));
    await waitFor(() => expect(api.manageDailyTests).toHaveBeenCalledTimes(1));
    const [action, body] = api.manageDailyTests.mock.calls[0];
    expect(action).toBe('pack_edit');
    expect(body).toMatchObject({ ids: ['p'], deadline: `${day(9)}T22:00:00+03:00`, strict_deadline: false });
    expect(body).not.toHaveProperty('groups');
  });

  it('повторить для другого класса: без класса не создаётся, потом открывается проверка', async () => {
    api.getDailyTestsOverview.mockResolvedValue(overview([test('p', 'b11', -4)]));
    api.manageDailyTests.mockResolvedValue({ tests: [{ id: 'copy' }] });
    api.getDailyTestPreview.mockReturnValue(new Promise(() => {}));
    mount();
    await menu(title(-4), 'Повторить для другого класса');
    fireEvent.click(await screen.findByRole('button', { name: 'Создать черновик' }));
    expect(await screen.findByText('Выберите хотя бы один класс')).toBeInTheDocument();
    expect(api.manageDailyTests).not.toHaveBeenCalled();
    fireEvent.click(within(screen.getByRole('group', { name: 'Классы' })).getByRole('button', { name: /10 БАЗА/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Создать черновик' }));
    await waitFor(() => expect(api.manageDailyTests).toHaveBeenCalledWith('pack_copy', expect.objectContaining({ from: 'p', id: expect.stringMatching(/^[a-f0-9]{15}$/), groups: [{ id: 'b10', recipients: null }] })));
    await waitFor(() => expect(address).toBe('?test=copy'));
  });

  it('добавить учеников: предлагаются только те, у кого теста нет', async () => {
    api.getDailyTestsOverview.mockResolvedValue(overview([test('p', 'b11', 2)]));
    api.getDailyTests.mockResolvedValue({ students: classes()[0].students, assignments: [{ id: 'as', test: 'p', student: 'a1' }], tests: [], series: [] });
    mount();
    await menu(title(2), /Добавить учеников/);
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Воронцов Илья' }));
    expect(screen.queryByRole('checkbox', { name: 'Белова Анна' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Выдать 1' }));
    await waitFor(() => expect(api.manageDailyTests).toHaveBeenCalledWith('add_participants', { id: 'p', students: ['a2'], deadline: '' }));
  });

  it('отказ сервера показан, окно остаётся открытым', async () => {
    api.getDailyTestsOverview.mockResolvedValue(overview([test('p', 'b11', 2)]));
    api.manageDailyTests.mockRejectedValue(new Error('Тест уже открылся'));
    mount();
    await menu(title(2), 'Изменить даты');
    fireEvent.click(await screen.findByRole('button', { name: 'Сохранить' }));
    expect(await screen.findByText('Тест уже открылся')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Сохранить' })).toBeInTheDocument();
  });
});

describe('«Домашние тесты»: настройки', () => {
  it('сохраняет обычные дни и только изменённые переключатели', async () => {
    api.getDailyTestsOverview.mockResolvedValue(overview([]));
    api.manageDailyTests.mockImplementation(async () => ({ series: series('s11', 'b11') }));
    mount();
    fireEvent.click(await screen.findByRole('button', { name: 'Настройки' }));
    fireEvent.click(await screen.findByRole('button', { name: 'вс' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Ученики могут исправить ошибки' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Засчитывать другую работу' }));
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));
    await waitFor(() => expect(api.manageDailyTests).toHaveBeenCalledTimes(3));
    expect(api.manageDailyTests.mock.calls).toEqual([
      ['class_schedule', { group: 'b11', schedule: { weekdays: [1, 2, 3, 4, 5, 6], opens_time: '08:00', deadline_time: '22:00', deadline_days: 1, strict: false } }],
      ['series_remediation', { id: 's11', enabled: false }],
      ['series_tool_settings', { id: 's11', settings: { manual: true, attempts: true, credits: false }, expected_settings: { manual: true, attempts: true, credits: true } }],
    ]);
  });

  it('выключенный на сервере общий переключатель показан снятыми галочками и включается вместе с первой', async () => {
    const [first, ...rest] = classes(), off = series('s11', 'b11', { tools_enabled: false });
    api.getDailyTestsOverview.mockResolvedValue(overview([], { classes: [{ ...first, series: [off] }, ...rest] }));
    api.manageDailyTests.mockImplementation(async () => ({ series: off }));
    mount();
    fireEvent.click(await screen.findByRole('button', { name: 'Настройки' }));
    const manual = await screen.findByRole('checkbox', { name: 'Исправлять ответы и баллы вручную' });
    expect(manual).not.toBeChecked();
    fireEvent.click(manual);
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));
    await waitFor(() => expect(api.manageDailyTests).toHaveBeenCalledTimes(3));
    expect(api.manageDailyTests.mock.calls.slice(1)).toEqual([
      ['series_tools', { id: 's11', enabled: true }],
      ['series_tool_settings', { id: 's11', settings: { manual: true, attempts: false, credits: false }, expected_settings: { manual: true, attempts: true, credits: true } }],
    ]);
  });
});

describe('«Домашние тесты»: результаты класса', () => {
  const item = { id: 't1', series: 's11', title: '', state: 'published', sequence: 1, opens_at: '2026-01-01T05:00:00Z', deadline: '2026-01-02T19:00:00Z' };
  const assignment = { id: 'as1', test: 't1', student: 'a1', student_name: 'Белова Анна', state: 'assigned', variant: 1, max_score: 21 };
  const data = more => ({ server_now: new Date().toISOString(), series: [series('s11', 'b11', { group_name: '11 БАЗА' })], tests: [item], assignments: [assignment], students: classes()[0].students, ...more });
  beforeEach(() => { api.getDailyTestsOverview.mockResolvedValue(overview([])); });

  it('показывает и тех, кому тест не выдан; работа ученика — в окне', async () => {
    api.getDailyTests.mockResolvedValue(data());
    api.getDailyTestReview.mockResolvedValue({ test: item, assignment: { ...assignment, responses: {}, results: [] }, tasks: [] });
    mount('?series=s11');
    expect(await screen.findByRole('heading', { name: 'Результаты: 11 БАЗА' })).toBeInTheDocument();
    expect(await screen.findByText('Воронцов Илья')).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: /Тест 1 января/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Просрочен' }));
    const dialog = (await screen.findByText('вариант 1')).closest('.ant-modal');
    expect(within(dialog).getAllByRole('tab').map(tab => tab.textContent)).toEqual(['Ответы', 'Срок и освобождение', 'Попытки и зачёт']);
  });

  it('ссылка на работу ученика открывает её один раз и убирает из адреса', async () => {
    api.getDailyTests.mockResolvedValue(data());
    api.getDailyTestReview.mockResolvedValue({ test: item, assignment: { ...assignment, responses: {}, results: [] }, tasks: [] });
    mount('?series=s11&assignment=as1');
    expect(await screen.findByText('вариант 1')).toBeInTheDocument();
    await waitFor(() => expect(address).toBe('?series=s11'));
    expect(api.getDailyTestReview).toHaveBeenCalledExactlyOnceWith('as1');
  });

  it('очередь письменных работ сохраняет баллы с ревизией', async () => {
    const pending = { ...assignment, state: 'submitted', grading_state: 'awaiting_review', revision: 2 };
    api.getDailyTests.mockResolvedValue(data({ assignments: [pending] }));
    api.getDailyTestReview.mockResolvedValue({ test: item, assignment: { ...pending, responses: { 14: 'Моё доказательство' }, results: [{ key: '14', score: null }] },
      tasks: [{ key: '14', number: 14, max_score: 2, statement_md: 'Докажите', solution_md: 'Закрытое решение', criteria_md: '', grading_mode: 'manual', response_type: 'written' }], files: [] });
    mount('?series=s11');
    expect(await screen.findByText('на проверку: 1')).toBeInTheDocument();
    fireEvent.click(await screen.findByRole('button', { name: 'Проверить' }));
    fireEvent.change(await screen.findByRole('spinbutton', { name: 'Балл за задание 14' }), { target: { value: '1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить проверку' }));
    await waitFor(() => expect(api.manageDailyTests).toHaveBeenCalledWith('grade', { id: 'as1', revision: 2, marks: [expect.objectContaining({ key: '14', score: 1 })] }));
  });

  it('без права правки: срок не меняется, история и работы читаются', async () => {
    auth.canEdit = false;
    api.getDailyTests.mockResolvedValue(data());
    api.getRelatedResults.mockResolvedValue({ results: [] });
    api.getDailyTestReview.mockResolvedValue({ test: item, assignment: { ...assignment, responses: {}, results: [] }, tasks: [] });
    mount('?series=s11');
    fireEvent.click(await screen.findByRole('button', { name: 'Просрочен' }));
    const dialog = (await screen.findByText('вариант 1')).closest('.ant-modal');
    expect(within(dialog).getAllByRole('tab').map(tab => tab.textContent)).toEqual(['Ответы', 'Попытки и зачёт']);
    fireEvent.click(screen.getByRole('button', { name: 'Ещё о результатах' }));
    expect((await screen.findAllByRole('menuitem')).map(node => node.textContent)).toEqual(['Все работы класса с баллами', 'Проверить прежние попытки']);
    fireEvent.click(screen.getByRole('menuitem', { name: 'Все работы класса с баллами' }));
    expect(await screen.findByText('Все сданные работы')).toBeInTheDocument();
    expect(api.manageDailyTests).not.toHaveBeenCalled();
  });

  it('сбой результатов — ошибка с повтором, а не пустая таблица', async () => {
    api.getDailyTests.mockRejectedValue(new Error('Нет связи с сервером'));
    mount('?series=s11');
    expect(await screen.findByText('Не удалось загрузить результаты')).toBeInTheDocument();
    expect(screen.queryByText('0 / 0')).not.toBeInTheDocument();
  });
});

describe('«Домашние тесты»: редактор вариантов', () => {
  beforeEach(() => { api.getDailyTestsOverview.mockResolvedValue(overview([test('d', 'b11', 3, { state: 'draft' })])); });

  it('после правки спрашивает перед уходом, после сохранения — нет', async () => {
    api.getDailyTestPreview.mockResolvedValue({ test: { ...test('d', 'b11', 3, { state: 'draft' }) }, snapshot: { variants: [] } });
    mount('?edit=d');
    fireEvent.pointerDown(await screen.findByRole('button', { name: 'Правка' }));
    fireEvent.click(screen.getByRole('button', { name: '‹ К задачам теста' }));
    expect(await screen.findByText('Уйти без сохранения?')).toBeInTheDocument();
    expect(address).toBe('?edit=d');
    fireEvent.click(screen.getByRole('button', { name: 'Остаться' }));
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить в тесте' }));
    await waitFor(() => expect(address).toBe('?test=d'));
  });

  it('опубликованный тест редактор не открывает', async () => {
    api.getDailyTestPreview.mockResolvedValue({ test: test('d', 'b11', 3), snapshot: { variants: [] } });
    mount('?edit=d');
    expect(await screen.findByText(/менять можно только черновик/)).toBeInTheDocument();
  });
});
