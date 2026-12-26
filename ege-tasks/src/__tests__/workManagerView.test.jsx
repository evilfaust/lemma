// «Мои работы» (v3.9.620): фильтры на месте и их память, ошибка загрузки,
// возврат к работе, поиск по коду задачи, раскрытие без выдачи. v3.9.621 —
// разделы «что с работой стало», «Выдать», личные работы пачкой, выбор нескольких.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { App } from 'antd';
import { MemoryRouter } from 'react-router-dom';

const { api, auth, topics } = vi.hoisted(() => ({
  api: Object.fromEntries([
    'getWorks', 'getWorkFolders', 'getWorkStats', 'getSessionsByWork', 'getSessionByWork', 'getVariantsByWork',
    'findWorksByTaskCode', 'getMCTests', 'getSessionsByMCTests', 'archiveWork', 'unarchiveWork', 'updateWork',
    'createSession', 'getLessonsByMaterialId',
  ].map(key => [key, vi.fn()])),
  auth: { canEdit: true, teacher: { id: 't1' } },
  topics: [],
}));
vi.mock('../services/pocketbase', () => ({ api }));
vi.mock('../contexts/ReferenceDataContext', () => ({ useReferenceData: () => ({ topics }) }));
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => auth, useOptionalAuth: () => auth }));
vi.mock('../hooks/useWorkClassGroups', () => ({ default: () => [] }));
vi.mock('../components/worksheet/GeneratorSheetsTab', () => ({ default: () => null }));
vi.mock('../components/results/ResultWorkspace', () => ({ default: () => null }));
vi.mock('../components/worksheet/SessionGroupsSelect', () => ({ default: () => null }));

const WORKS = [
  { id: 'w1', title: 'Логарифмы', created: '2026-12-03', archived: false, owner: 't1' },
  { id: 'w2', title: 'Векторы', created: '2026-12-02', archived: false, owner: 't1' },
  { id: 'w3', title: 'Старая СР', created: '2026-01-01', archived: true, owner: 't1' },
];
let WorkManager;
const open = (props = {}) => render(<MemoryRouter><App><WorkManager {...props} /></App></MemoryRouter>);
const search = text => fireEvent.change(screen.getByLabelText('Поиск по своим работам'), { target: { value: text } });
const row = title => screen.getByRole('button', { name: title }).closest('.wm-item');
const pressIn = (title, name) => fireEvent.click(within(row(title)).getByRole('button', { name }));
const choose = async name => fireEvent.click(await screen.findByRole('menuitem', { name }));
const place = name => screen.getByRole('button', { name });
const titles = () => [...document.querySelectorAll('.wm-item .wm-row-title')].map(el => el.textContent);
const fate = (extra = {}) => ({
  variants: 2, tasks_min: 8, tasks_max: 8, done: 0, started: 0, score: 0, max: 0,
  lessons: 0, last_at: '', last_group: '', last_deliver: '', show: 0, programs: 0, students: 0, ...extra,
});
const stat = ({ session = null, avgScore = null, ...rest } = {}) => ({
  sessions: session ? 1 : 0, attempts: rest.done || 0, avgScore, session, fate: fate(rest),
});

beforeEach(async () => {
  vi.resetAllMocks();
  vi.resetModules(); // память списка живёт в модуле
  sessionStorage.clear();
  api.getWorks.mockResolvedValue(WORKS);
  api.getWorkFolders.mockResolvedValue([]);
  api.getWorkStats.mockResolvedValue({});
  api.getSessionsByWork.mockResolvedValue([]);
  api.getSessionByWork.mockResolvedValue(null);
  api.getLessonsByMaterialId.mockResolvedValue([]);
  api.getMCTests.mockResolvedValue([]);
  api.getSessionsByMCTests.mockResolvedValue([]);
  api.findWorksByTaskCode.mockResolvedValue(null);
  ({ default: WorkManager } = await import('../components/WorkManager'));
});
afterEach(cleanup);

describe('«Мои работы»: список', () => {
  it('архив отбирается на месте; «В архив» убирает карточку без перезагрузки списка', async () => {
    api.archiveWork.mockResolvedValue({});
    open();
    await screen.findByText('Логарифмы');
    expect(screen.queryByText('Старая СР')).toBeNull();
    expect(api.getWorks).toHaveBeenCalledWith({ includeArchived: true, strict: true });

    pressIn('Векторы', 'Все действия');
    await choose(/В архив/);
    await waitFor(() => expect(screen.queryByText('Векторы')).toBeNull());
    expect(api.archiveWork).toHaveBeenCalledWith('w2');
    expect(api.getWorks).toHaveBeenCalledTimes(1);

    fireEvent.click(place('Архив2'));
    expect(titles()).toEqual(['Векторы', 'Старая СР']);
  });

  it('сбой загрузки — ошибка с повтором, а не «Нет работ»', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    api.getWorks.mockRejectedValueOnce(new Error('нет связи'));
    open();
    expect(await screen.findByText('Не удалось загрузить работы')).toBeTruthy();
    expect(screen.queryByText('Нет работ')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));
    expect(await screen.findByText('Логарифмы')).toBeTruthy();
    expect(screen.queryByText('Не удалось загрузить работы')).toBeNull();
  });

  it('после редактора: прежний список сразу, к той же работе, поиск на месте', async () => {
    const onEditWork = vi.fn();
    const scrolled = vi.fn();
    Element.prototype.scrollIntoView = function scrollIntoView() { scrolled(this.id); };
    const { unmount } = open({ onEditWork });
    await screen.findByText('Логарифмы');
    search('вект');
    await waitFor(() => expect(screen.queryByText('Логарифмы')).toBeNull());
    pressIn('Векторы', 'Редактировать');
    expect(onEditWork).toHaveBeenCalledWith('w2');
    unmount();

    api.getWorks.mockReturnValue(new Promise(() => {})); // свежий список ещё в пути
    open({ onEditWork });
    expect(screen.getByText('Векторы')).toBeTruthy();
    expect(screen.getByLabelText('Поиск по своим работам').value).toBe('вект');
    expect(scrolled).toHaveBeenCalledWith('work-w2');

    search('нет такой');
    fireEvent.click(await screen.findByRole('button', { name: 'Сбросить поиск и класс' }));
    expect(await screen.findByText('Логарифмы')).toBeTruthy();
  });

  it('находит работу по коду задачи', async () => {
    api.findWorksByTaskCode.mockImplementation(async query => (query === 'П12-034' ? { taskIds: ['k1'], workIds: ['w2'] } : null));
    open();
    await screen.findByText('Логарифмы');
    search('П12-034');
    await waitFor(() => expect(screen.queryByText('Логарифмы')).toBeNull());
    expect(await screen.findByText('Векторы')).toBeTruthy();
  });

  it('поиск не рисует список заново и читает тесты один раз', async () => {
    open();
    await screen.findByText('Логарифмы');
    const before = row('Логарифмы');
    search('лог');
    await screen.findByRole('heading', { name: 'Тесты с выбором' });
    expect(row('Логарифмы')).toBe(before);
    search('');
    await screen.findByText('Векторы');
    search('век');
    await waitFor(() => expect(screen.queryByText('Логарифмы')).toBeNull());
    expect(api.getMCTests).toHaveBeenCalledTimes(1);
  });
});

it('запомненная вкладка, к которой закрыли доступ, не оставляет страницу пустой', async () => {
  sessionStorage.setItem('wm.view', JSON.stringify({ teacherId: 't1', at: Date.now(), view: { tab: 'daily' } }));
  open();
  expect(await screen.findByText('Логарифмы')).toBeVisible();
});

describe('«Мои работы»: карточка', () => {
  it('раскрытие не создаёт выдачу; кнопка открывает приём и обновляет строку', async () => {
    open();
    fireEvent.click(await screen.findByText('Логарифмы'));
    const button = await screen.findByRole('button', { name: /Открыть приём/ }, { timeout: 5000 });
    expect(api.createSession).not.toHaveBeenCalled();
    expect(api.getVariantsByWork).not.toHaveBeenCalled(); // варианты — по открытию вкладки

    const session = { id: 's1', work: 'w1', is_open: true, student_title: 'Логарифмы' };
    api.createSession.mockResolvedValue(session);
    api.getWorkStats.mockResolvedValue({ w1: stat({ session }) });
    fireEvent.click(button);
    await waitFor(() => expect(api.createSession).toHaveBeenCalledWith({ work: 'w1', is_open: true, student_title: 'Логарифмы' }));
    expect(await within(row('Логарифмы')).findByText('приём открыт, ответов пока нет')).toBeTruthy();
    expect(api.getWorkStats).toHaveBeenLastCalledWith(['w1']);
  });
});

describe('«Мои работы»: что с работой стало (v3.9.621)', () => {
  const STATS = {
    w1: stat({ lessons: 1, last_at: '2026-12-09', last_group: '10 БАЗА', last_deliver: 'online', done: 11, avgScore: 67, session: { id: 's1', is_open: true } }),
    w2: stat(),
  };

  it('у строки — где давали и балл; разделы отбирают; кнопка одна', async () => {
    api.getWorkStats.mockResolvedValue(STATS);
    open();
    expect(await screen.findByText(/^урок 9 декабря/)).toBeTruthy();
    expect(within(row('Логарифмы')).getByText('сдали 11')).toBeTruthy();
    expect(within(row('Логарифмы')).getByText('67%')).toBeTruthy();
    expect(within(row('Логарифмы')).queryByRole('button', { name: 'Выдать' })).toBeNull();
    expect(within(row('Векторы')).getByText('2 варианта по 8 задач')).toBeTruthy();
    expect(within(row('Векторы')).queryByRole('button', { name: 'Результаты' })).toBeNull();

    fireEvent.click(place('Ещё не выдавали1'));
    expect(titles()).toEqual(['Векторы']);
    fireEvent.click(place('Есть результаты1'));
    expect(titles()).toEqual(['Логарифмы']);
    pressIn('Логарифмы', 'Результаты');
    expect(await screen.findByRole('tab', { name: /Результаты · 11/, selected: true })).toBeTruthy();
  });

  it('«Выдать → Ссылкой»: приём открыт, работа остаётся на экране, пока раскрыта', async () => {
    api.getWorkStats.mockResolvedValue(STATS);
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Ещё не выдавали1' }));
    const session = { id: 's9', work: 'w2', is_open: true };
    api.createSession.mockResolvedValue(session);
    api.getWorkStats.mockResolvedValue({ w2: stat({ session }) });
    pressIn('Векторы', 'Выдать');
    expect(api.createSession).not.toHaveBeenCalled(); // меню ещё ничего не открыло
    await choose(/Ссылкой ученикам/);
    await waitFor(() => expect(api.createSession).toHaveBeenCalledTimes(1));
    expect(api.createSession.mock.calls[0][0]).toMatchObject({ work: 'w2', is_open: true });
    expect(await screen.findByRole('button', { name: 'Ещё не выдавали0' })).toBeTruthy();
    expect(titles()).toEqual(['Векторы']);
    fireEvent.click(screen.getByRole('button', { name: 'Векторы' }));
    expect(await screen.findByText('Все работы уже выданы')).toBeTruthy();
  });

  it('личные работы учеников — одной строкой; одиночные и темы не склеиваются', async () => {
    api.getWorks.mockResolvedValue([
      { id: 'p1', title: '11 БАЗА. Каникулярное ДЗ — Иванов Пётр', folder: 'Каникулы', created: '2026-12-03' },
      { id: 'p2', title: '11 БАЗА. Каникулярное ДЗ — Сидорова Анна', folder: 'Каникулы', created: '2026-12-02' },
      { id: 'g1', title: 'Геометрия — Площади', created: '2026-12-01' },
      { id: 'g2', title: 'Геометрия — Углы', created: '2026-11-30' },
    ]);
    api.getWorkStats.mockResolvedValue({ p1: stat({ programs: 1, students: 1, done: 1, avgScore: 50 }), p2: stat({ programs: 1, students: 1 }), g1: stat(), g2: stat() });
    open();
    expect(await screen.findByText('2 личные работы')).toBeTruthy();
    expect(screen.getByText('сдали 1 из 2')).toBeTruthy();
    expect(screen.getByText('папка «Каникулы»')).toBeTruthy();
    expect(titles()).toEqual(['Геометрия — Площади', 'Геометрия — Углы']);
    fireEvent.click(screen.getByRole('button', { name: 'Показать: 11 БАЗА. Каникулярное ДЗ' }));
    expect(titles().slice(0, 2)).toEqual(['Иванов Пётр', 'Сидорова Анна']);
  });

  it('сводка не прочиталась — об этом сказано, «ещё не выдавали» не выдумываем', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    api.getWorkStats.mockRejectedValue(new Error('нет связи'));
    open();
    expect(await screen.findByText('Не удалось узнать, где давали работы и кто их сдал')).toBeTruthy();
    expect(screen.queryByText(/не выдавали/i)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Выдать' })).toBeNull();
    expect(titles()).toEqual(['Логарифмы', 'Векторы']);
  });

  it('поиск внутри раздела подсказывает, что нашлось в других местах', async () => {
    api.getWorkStats.mockResolvedValue(STATS);
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Есть результаты1' }));
    search('вект');
    fireEvent.click(await screen.findByRole('button', { name: 'Искать во всех работах' }));
    expect(titles()).toEqual(['Векторы']);
    search('стар');
    fireEvent.click(await screen.findByRole('button', { name: 'Показать архив' }));
    expect(titles()).toEqual(['Старая СР']);
  });
});

describe('«Мои работы»: несколько сразу (v3.9.621)', () => {
  it('в архив — выбранные; что не записалось, остаётся выбранным', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    api.archiveWork.mockImplementation(async (id) => { if (id === 'w2') throw new Error('сбой'); });
    open();
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Выбрать «Логарифмы»' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Выбрать «Векторы»' }));
    expect(screen.queryByRole('tab', { name: 'Выдача' })).toBeNull(); // галочка строку не раскрывает
    const bar = screen.getByRole('toolbar');
    expect(within(bar).getByText('Выбрано 2')).toBeTruthy();
    fireEvent.click(within(bar).getByRole('button', { name: 'В архив' }));
    expect(await screen.findByText('Не удалось убрать в архив: 1 из 2')).toBeTruthy();
    expect(titles()).toEqual(['Векторы']);
    expect(within(screen.getByRole('toolbar')).getByText('Выбрано 1')).toBeTruthy();
  });

  it('в папку — все выбранные одной правкой; смена раздела снимает выбор', async () => {
    api.updateWork.mockImplementation(async (id, { folder, folderPath }) => ({ id, folder, folder_path: folderPath }));
    open();
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Выбрать «Логарифмы»' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Выбрать «Векторы»' }));
    fireEvent.click(within(screen.getByRole('toolbar')).getByRole('button', { name: 'В папку' }));
    const dialog = await screen.findByRole('dialog', { name: 'Папка для выбранного: 2 работы' });
    fireEvent.change(within(dialog).getByLabelText('Новая папка'), { target: { value: 'Зачёт' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Сохранить' }));
    expect(await screen.findByRole('button', { name: 'Зачёт, работ: 2' })).toBeTruthy();
    expect(api.updateWork.mock.calls.map(([id]) => id).sort()).toEqual(['w1', 'w2']);
    expect(screen.queryByRole('toolbar')).toBeNull();

    fireEvent.click(screen.getByRole('checkbox', { name: 'Выбрать «Векторы»' }));
    fireEvent.click(place('Без папки0'));
    expect(screen.queryByRole('toolbar')).toBeNull();
  });

  it('смотрящему выбирать и выдавать нечего', async () => {
    auth.canEdit = false;
    try {
      api.getWorkStats.mockResolvedValue({ w1: stat(), w2: stat() });
      open();
      await screen.findByText('Логарифмы');
      expect(screen.queryByRole('checkbox')).toBeNull();
      expect(screen.queryByRole('button', { name: 'Выдать' })).toBeNull();
    } finally { auth.canEdit = true; }
  });
});
