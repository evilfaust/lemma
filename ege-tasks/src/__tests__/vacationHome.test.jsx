/**
 * Главная «Каникулярных заданий» (v3.9.633): разделы, статусы, предупреждения,
 * смена статуса и новое задание на основе прежнего.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { App as AntApp } from 'antd';
import {
  campaignDates, campaignNotes, describeCampaign, homeSections, mainAction, menuStatuses,
  moveStages, overlapping, seasonOf, statusOf, suggestTitle,
} from '../components/workspace/summer/home/homeModel';
import { changeCampaignStatus, createCampaignFrom } from '../components/workspace/summer/home/campaignActions';

const NOW = new Date(2027, 0, 5, 12);
const winter = (extra = {}, tc = {}) => ({
  id: 'w', title: '11 БАЗА', status: 'issued', group: 'g1', expand: { group: { id: 'g1', name: '11 БАЗА' } },
  template_config: { startDate: '2027-01-03', endDate: '2027-01-12', blocks: [], ...tc }, ...extra,
});
const stages = [
  { n: 1, title: 'Общая часть', startDate: '2027-01-03', endDate: '2027-01-07' },
  { n: 2, title: 'Личная работа', startDate: '2027-01-08', endDate: '2027-01-12' },
];

describe('homeModel', () => {
  it('вид задания: статус и даты, последний день — включительно', () => {
    const kind = (c, now = NOW) => describeCampaign(c, now).kind;
    expect(kind(winter())).toBe('running');
    expect(kind(winter(), new Date(2027, 0, 12, 23))).toBe('running');
    expect(kind(winter(), new Date(2027, 0, 13))).toBe('over');
    expect(kind(winter(), new Date(2026, 11, 27))).toBe('scheduled');
    expect(kind(winter({ status: 'draft' }))).toBe('draft');
    expect(kind(winter({ status: 'archived' }))).toBe('archived');
    // Срок позже каникул — ещё сдают; дата PocketBase в местном дне.
    expect(kind(winter({ deadline: new Date(2027, 0, 15, 20).toISOString().replace('T', ' ') }), new Date(2027, 0, 14))).toBe('running');
    expect(campaignDates(winter(), new Date(2026, 11, 27)).daysToStart).toBe(7);
  });

  it('разделы: одна зима — один учебный год, забытое в архиве раскрывает прошедшее', () => {
    const summer = winter({ id: 's' }, { startDate: '2026-06-26', endDate: '2026-08-31' });
    const dec = winter({ id: 'd', status: 'archived' }, { startDate: '2026-12-29', endDate: '2027-01-02' });
    const jan = winter({ id: 'j', status: 'archived' });
    const out = homeSections([summer, dec, jan, winter(), winter({ id: 'n', status: 'draft' })], NOW);
    expect(out.now.map((r) => r.id)).toEqual(['w']);
    expect(out.next.map((r) => r.id)).toEqual(['n']);
    expect(out.past.map((y) => [y.year, y.rows.map((r) => r.id)])).toEqual([['2026/2027', ['j', 'd']], ['2025/2026', ['s']]]);
    expect(out.openPast).toBe(true);
    expect(homeSections([winter(), summer], NOW).openPast).toBe(false);
    expect(homeSections([summer], NOW).openPast).toBe(true);
    expect(homeSections([], NOW).openPast).toBe(false);
  });

  it('статус словами: этап, дни до начала, видят ли ученики', () => {
    const text = (c, now = NOW) => statusOf(describeCampaign(c, now), now).text;
    expect(text(winter({}, { stages }))).toBe('Идёт «Общая часть»');
    expect(text(winter())).toBe('Идёт');
    expect(text(winter(), new Date(2026, 11, 27))).toBe('Выдано, начнётся через 7 дней');
    expect(text(winter(), new Date(2027, 0, 2))).toBe('Выдано, начнётся завтра');
    expect(text(winter({ status: 'draft' }))).toMatch(/ученики не видят/);
    expect(text(winter({ status: 'archived' }))).toMatch(/ученики не видят/);
    expect(text(winter(), new Date(2027, 1, 1))).toBe('Закончилось');
  });

  it('предупреждения: без программы — отдельно от «не приступили»', () => {
    const summary = {
      students: [{ id: 'a', name: 'Аня' }, { id: 'b', name: 'Боря' }, { id: 'c', name: 'Вера' }],
      programs: { a: { id: 'pa' }, b: { id: 'pb' } }, itemsCount: 2, blocksCount: 1,
      byStudent: { a: { pace: 'behind' }, b: { pace: 'not_started' }, c: { pace: 'not_started' } },
    };
    const notes = (c, s = summary, now = NOW) => campaignNotes(describeCampaign(c, now), s)
      .map((n) => [n.key, n.students?.map((x) => x.id).join()]);
    expect(notes(winter())).toEqual([['without', 'c'], ['behind', 'a'], ['idle', 'b']]);
    // До начала каникул темпа нет.
    expect(notes(winter(), summary, new Date(2026, 11, 27))).toEqual([['without', 'c']]);
    expect(notes(winter({ status: 'draft' }), null)).toEqual([['late', undefined]]);
    expect(notes(winter({ group: '' }), null)).toEqual([['group', undefined]]);
    expect(notes(winter({ status: 'archived' }))).toEqual([['forgotten', undefined]]);
    expect(notes(winter(), summary, new Date(2027, 1, 1))).toEqual([]);
    // Живой случай: сдать до 12 января, каникулы до 20-го.
    const late = campaignNotes(describeCampaign(winter({ deadline: '2027-01-12' }, { endDate: '2027-01-20' }), NOW), null);
    expect(late[0].text).toBe('Сдать до 12 января, а каникулы до 20 января');
  });

  it('кнопка и меню: без дублей и без возврата прошедшего в черновик', () => {
    const at = (c, now = NOW) => describeCampaign(c, now);
    const menu = (r) => menuStatuses(r).map((x) => x.status);
    expect(mainAction(at(winter()))).toBeNull();
    expect(menu(at(winter()))).toEqual(['draft', 'archived']);
    expect(mainAction(at(winter({ status: 'draft' }))).status).toBe('issued');
    expect(menu(at(winter({ status: 'draft' })))).toEqual(['archived']);
    expect(mainAction(at(winter({ status: 'archived' }))).status).toBe('issued');
    const over = new Date(2027, 1, 1);
    expect(mainAction(at(winter(), over)).status).toBe('archived');
    expect(menu(at(winter(), over))).toEqual([]);
    expect(menu(at(winter({ status: 'archived' }), over))).toEqual(['issued']);
  });

  it('название и время года', () => {
    expect(suggestTitle({ groupName: '10 БАЗА', startDate: '2027-01-03', endDate: '2027-01-12' })).toBe('10 БАЗА (зима 26/27)');
    expect(suggestTitle({ groupName: '10 БАЗА', startDate: '2026-12-29', endDate: '2027-01-12' })).toBe('10 БАЗА (зима 26/27)');
    expect(suggestTitle({ groupName: '9 А', startDate: '2026-10-26', endDate: '2026-11-04' })).toBe('9 А (осень 2026)');
    expect(suggestTitle({ groupName: '9 А' })).toBe('9 А');
    expect(seasonOf('2027-05-25', '2027-08-31')).toBe('Лето');
    expect(seasonOf('2027-03-26', '2027-04-03')).toBe('Весна');
  });

  it('пересечение: тот же класс, те же дни, архив не мешает', () => {
    const q = { groupId: 'g1', startDate: '2027-01-12', endDate: '2027-01-20' };
    expect(overlapping([winter(), winter({ id: 'x', group: 'g2' }), winter({ id: 'y', status: 'archived' })], q).map((c) => c.id)).toEqual(['w']);
    expect(overlapping([winter()], { ...q, startDate: '2027-01-13' })).toEqual([]);
  });

  it('этапы на другие даты: сдвиг, номера прежние, не помещаются — null', () => {
    const c = winter({}, { stages: [{ ...stages[1], n: 5 }, stages[0]] });
    expect(moveStages(c, { startDate: '2027-03-26', endDate: '2027-04-06' })).toEqual([
      { n: 1, title: 'Общая часть', startDate: '2027-03-26', endDate: '2027-03-30' },
      { n: 5, title: 'Личная работа', startDate: '2027-03-31', endDate: '2027-04-06' },
    ]);
    expect(moveStages(c, { startDate: '2027-03-26', endDate: '2027-03-29' })).toBeNull();
    expect(moveStages(winter(), { startDate: '2027-03-26', endDate: '2027-03-29' })).toEqual([]);
  });
});

describe('campaignActions', () => {
  const block = { id: 'b1', title: 'Общая', week: 1, work_id: 'w1', session_id: 'old', class_session: true };

  it('статус пишется отдельно от остального, общие работы назначаются классу', async () => {
    const api = {
      getCampaign: vi.fn(async () => winter({ status: 'draft' }, { blocks: [block] })),
      updateCampaign: vi.fn(async (id, d) => ({ id, ...d })),
      updateSession: vi.fn(async () => ({})),
    };
    const res = await changeCampaignStatus(api, 'w', 'issued');
    expect(api.updateCampaign).toHaveBeenCalledWith('w', { status: 'issued' });
    expect(api.updateSession).toHaveBeenCalledWith('old', { groups: ['g1'] });
    expect(res.sessionsFailed).toBe(false);
    expect(res.campaign.expand.group.name).toBe('11 БАЗА');
    api.updateSession.mockRejectedValueOnce(new Error('сеть'));
    expect((await changeCampaignStatus(api, 'w', 'issued')).sessionsFailed).toBe(true);
  });

  it('копия: свои выдачи без класса, чужие результаты не задеты; сбой прибирает за собой', async () => {
    let n = 0;
    const api = {
      createSession: vi.fn(async () => ({ id: `new${++n}` })),
      createMCTestSession: vi.fn(async () => ({ id: `new${++n}` })),
      createCampaign: vi.fn(async (d) => ({ id: 'c2', ...d })),
      deleteSession: vi.fn(async () => true),
    };
    const base = winter({}, { stages, blocks: [block, { id: 'b2', title: 'Тест', mc_test_id: 't1', session_id: 'old2' }, { id: 'b3', title: 'Ссылка', url: 'https://example.com' }] });
    const data = { title: '10 БАЗА', group: 'g2', startDate: '2027-01-03', endDate: '2027-01-12', deadline: '2027-01-12', base };
    const rec = await createCampaignFrom(api, data);
    expect(api.createSession).toHaveBeenCalledWith(expect.objectContaining({ work: 'w1', groups: [] }));
    expect(rec.template_config.blocks.map((b) => [b.title, b.session_id, b.class_session])).toEqual([
      ['Общая', 'new1', true], ['Тест', 'new2', true], ['Ссылка', null, false],
    ]);
    expect(rec.template_config.blocks[0].week).toBe(1);
    expect(rec.template_config.blocks[0].id).not.toBe('b1');
    expect(rec.template_config.stages.map((s) => s.n)).toEqual([1, 2]);
    expect(rec).toMatchObject({ season: 'Зима', year: 2027, group: 'g2' });
    expect(rec.status).toBeUndefined(); // черновик ставит API
    expect(new Date(rec.deadline).getDate()).toBe(12);

    api.createCampaign.mockRejectedValueOnce(new Error('сеть'));
    await expect(createCampaignFrom(api, data)).rejects.toThrow('сеть');
    expect(api.deleteSession.mock.calls.map((c) => c[0])).toEqual(['new3', 'new4']);
  });
});

// ─── Экран ───────────────────────────────────────────────────────────────────

const g1 = { id: 'g1', name: '11 БАЗА', year: '2026/2027' };
let list = [];
const api = {
  getCampaigns: vi.fn(async () => list),
  getTeachingGroups: vi.fn(async () => [g1, { id: 'g2', name: '10 БАЗА', year: '2026/2027' }]),
  getStudentsByGroup: vi.fn(async () => [{ id: 's1', name: 'Аня' }, { id: 's2', name: 'Боря' }]),
  getCampaignPrograms: vi.fn(async () => ({ s1: { id: 'p1', student: 's1', config: {} }, s2: { id: 'p2', student: 's2', config: {} } })),
  getCampaignProgramItems: vi.fn(async () => [{ id: 'i1', program: 'p1', session: 'se1', params: { week: 2 } }]),
  getAttemptsBySessions: vi.fn(async () => [{ id: 'a', session: 'shared', student: 's1', status: 'submitted', score: 3, total: 4 }]),
  getCampaign: vi.fn(async (id) => list.find((c) => c.id === id)),
  updateCampaign: vi.fn(async (id, d) => ({ id, ...d })),
  updateSession: vi.fn(async () => ({})),
};
vi.mock('../shared/services/pocketbase', () => ({ api }));
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ canDelete: true }) }));
const { default: VacationCampaignList } = await import('../components/workspace/summer/VacationCampaignList');

const renderPage = () => render(<MemoryRouter><AntApp><VacationCampaignList /></AntApp></MemoryRouter>);

describe('VacationCampaignList', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    list = [
      winter({}, { stages, blocks: [{ id: 'b', title: 'Общая', week: 1, work_id: 'x', session_id: 'shared' }] }),
      winter({ id: 'arch', title: 'Прошлое', status: 'archived' }, { startDate: '2026-10-26', endDate: '2026-11-04' }),
    ];
  });
  afterEach(() => { vi.useRealTimers(); });

  it('идущее задание: класс, этапы, сдано, кто не приступил; архив свёрнут и не читается', async () => {
    renderPage();
    const card = await screen.findByRole('article', { name: '11 БАЗА' });
    expect(screen.getByRole('heading', { name: 'Идут сейчас' })).toBeInTheDocument();
    // Название и чип класса: раньше класс на этой странице не показывался вовсе.
    expect(within(card).getAllByText('11 БАЗА')).toHaveLength(2);
    expect(within(card).getByText('Идёт «Общая часть»')).toBeInTheDocument();
    expect(await within(card).findByText('сдали 1 из 2')).toBeInTheDocument();
    expect(within(card).getByText('работы у 1 из 2')).toBeInTheDocument();
    expect(within(card).getByRole('progressbar')).toHaveAttribute('aria-valuenow', '33');
    expect(within(card).getByText(/Не приступили \(1\)/)).toBeInTheDocument();
    expect(within(card).getByRole('link', { name: 'Боря' })).toHaveAttribute('href', '/app/summer/s2?campaign=w');
    expect(screen.queryByText('Прошлое')).not.toBeInTheDocument();
    expect(api.getCampaignPrograms).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /Архив и прошедшие \(1\)/ }));
    expect(await screen.findByText('Прошлое')).toBeInTheDocument();
    await waitFor(() => expect(api.getCampaignPrograms).toHaveBeenCalledTimes(2));
  });

  it('сбой чтения списка — не «заданий нет»', async () => {
    api.getCampaigns.mockRejectedValueOnce(new Error('сеть'));
    renderPage();
    expect(await screen.findByText('Не удалось загрузить задания')).toBeInTheDocument();
    expect(screen.queryByText('Заданий пока нет')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));
    expect(await screen.findByRole('article', { name: '11 БАЗА' })).toBeInTheDocument();
  });

  it('сбой сводки назван, «Повторить» дочитывает', async () => {
    api.getCampaignPrograms.mockRejectedValueOnce(new Error('сеть'));
    renderPage();
    expect(await screen.findByText(/Не удалось прочитать работы/)).toBeInTheDocument();
    expect(screen.queryByText(/нет программы/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));
    expect(await screen.findByText('сдали 1 из 2')).toBeInTheDocument();
  });

  it('пустая страница предлагает создать задание', async () => {
    list = [];
    renderPage();
    expect(await screen.findByText('Заданий пока нет')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /Новое задание/ })).toHaveLength(2);
  });

  it('забытое в архиве видно сразу и выдаётся с вопросом', async () => {
    list = [winter({ status: 'archived' })];
    renderPage();
    const card = await screen.findByRole('article', { name: '11 БАЗА' });
    expect(within(card).getByText('Каникулы ещё идут')).toBeInTheDocument();
    fireEvent.click(within(card).getByRole('button', { name: 'Выдать классу' }));
    expect(api.updateCampaign).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole('button', { name: 'Выдать' }));
    await waitFor(() => expect(api.updateCampaign).toHaveBeenCalledWith('w', { status: 'issued' }));
    expect(await screen.findByRole('heading', { name: 'Идут сейчас' })).toBeInTheDocument();
  });

  it('«Такое же для другого класса» подставляет даты и предупреждает о втором задании', async () => {
    renderPage();
    const card = await screen.findByRole('article', { name: '11 БАЗА' });
    fireEvent.click(within(card).getByLabelText('Ещё действия'));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Такое же для другого класса' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByDisplayValue(/^3 \S+ 2027$/)).toBeInTheDocument();
    expect(within(dialog).getByText(/этапы: «Общая часть» 3–7 января/)).toBeInTheDocument();
    fireEvent.mouseDown(within(dialog).getAllByRole('combobox')[0]);
    fireEvent.click(await screen.findByTitle('10 БАЗА'));
    await waitFor(() => expect(within(dialog).getByDisplayValue('10 БАЗА (зима 26/27)')).toBeInTheDocument());
    expect(within(dialog).queryByText(/уже есть/)).not.toBeInTheDocument();
  });
});
