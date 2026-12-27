import { describe, it, expect, vi } from 'vitest';
import { ANY, buildBoard } from '../components/workspace/summer/campaign/boardModel';
import { alreadyIssued, issueToStudents, openForStudents } from '../components/workspace/summer/campaign/issueWork';

const campaign = {
  id: 'c1', group: 'g1', template_config: { stages: [
    { n: 1, title: 'Общая часть', startDate: '2027-01-03', endDate: '2027-01-07' },
    { n: 2, title: 'Личная работа', startDate: '2027-01-08', endDate: '2027-01-12' },
  ] },
};
const anya = { id: 's1', name: 'Аня' };
const borya = { id: 's2', name: 'Боря' };
const base = {
  students: [anya, borya],
  programs: { s1: { id: 'p1', config: {} }, s2: { id: 'p2', config: {} } },
  items: [
    { id: 'i1', program: 'p1', session: 'se1', title: 'Работа Ани', params: { week: 2 } },
    { id: 'i2', program: 'p2', session: 'se2', title: 'Работа Бори', params: { week: 2 } },
  ],
  blocks: [{ id: 'b1', title: 'Для всех', session_id: 'sh', week: 1 }, { id: 'b2', title: 'Ссылка', url: 'x' }],
  attempts: [
    { id: 'a1', session: 'sh', student: 's1', status: 'submitted', score: 3, total: 4, submitted_at: '2027-01-04T10:00:00Z' },
    { id: 'a2', session: 'se1', student: 's1', status: 'started', created: '2027-01-09T10:00:00Z' },
  ],
  campaign,
};

describe('таблица «ученик × этап»', () => {
  it('клетки: общая работа по своим попыткам, личная — по своей выдаче', () => {
    const { columns, rows } = buildBoard({ ...base, now: new Date(2027, 0, 9) });
    expect(columns.map((c) => [c.key, c.phase, c.done, c.total])).toEqual([['1', 'after', 1, 2], ['2', 'now', 0, 2]]);
    const state = (i, k) => rows[i].cells[k].works.map((w) => w.state);
    expect([state(0, '1'), state(0, '2'), state(1, '1'), state(1, '2')]).toEqual([['done'], ['progress'], ['late'], ['open']]);
    expect(rows[0].cells['1'].works[0].fact).toMatchObject({ score: 3, total: 4 });
  });

  it('будущий этап не «не сдан»; работа без этапа или с убранным — в «На всё время»', () => {
    const items = [...base.items, { id: 'i3', program: 'p1', session: 'x', params: {} }, { id: 'i4', program: 'p1', session: 'y', params: { week: 7 } }];
    const { columns, rows } = buildBoard({ ...base, items, now: new Date(2027, 0, 4) });
    expect(columns[0].key).toBe(ANY);
    expect(rows[0].cells[ANY].works.map((w) => w.item.id)).toEqual(['i3', 'i4']);
    expect(rows[1].cells['2'].works[0].state).toBe('soon');
  });

  it('без этапов — только занятые недели', () => {
    const summer = { id: 'c', template_config: { startDate: '2027-06-01', endDate: '2027-08-31' } };
    expect(buildBoard({ ...base, campaign: summer }).columns.map((c) => c.name)).toEqual(['Неделя 1', 'Неделя 2']);
  });
});

describe('выдача нескольким', () => {
  const makeApi = () => ({
    getStudyProgramForCampaign: vi.fn(async (id) => (id === 's1' ? { id: 'p1' } : null)),
    getProgramItems: vi.fn(async () => [{ order: 4, params: { workId: 'other' } }]),
    createStudyProgram: vi.fn(async (d) => ({ id: `new-${d.student}`, ...d })),
    createSession: vi.fn(async (d) => ({ id: `se-${d.work}` })),
    createMCTestSession: vi.fn(async () => ({ id: 'se-test' })),
    createProgramItem: vi.fn(async () => ({})),
    deleteSession: vi.fn(async () => true),
  });
  const pick = { kind: 'work', id: 'w1', title: 'Вариант 7' };
  const args = { students: [anya, borya], campaign, week: 2, pick, title: 'Вариант 7', note: '' };

  it('каждому своя выдача; программы нет — создаётся с датами кампании', async () => {
    const api = makeApi();
    const res = await issueToStudents(api, args);
    expect(res.issued.map((s) => s.id)).toEqual(['s1', 's2']);
    expect(api.createSession).toHaveBeenCalledTimes(2);
    expect(api.createStudyProgram).toHaveBeenCalledTimes(1);
    expect(api.createStudyProgram.mock.calls[0][0]).toMatchObject({ student: 's2', campaign: 'c1', config: { startDate: '2027-01-03', endDate: '2027-01-12' } });
    expect(api.createProgramItem.mock.calls[0][0]).toMatchObject({ program: 'p1', order: 5, params: { week: 2, workId: 'w1', ownWork: false } });
  });

  it('у кого работа уже есть — пропуск; тест отличается от работы', async () => {
    const api = makeApi();
    api.getProgramItems.mockResolvedValue([{ order: 0, params: { workId: 'w1' } }]);
    const res = await issueToStudents(api, { ...args, students: [anya] });
    expect(res.skipped).toEqual([anya]);
    expect(api.createSession).not.toHaveBeenCalled();
    const items = [{ program: 'p1', params: { mcTestId: 'w1' } }];
    expect(alreadyIssued({ programs: base.programs, items, pick }).size).toBe(0);
    expect([...alreadyIssued({ programs: base.programs, items, pick: { kind: 'test', id: 'w1' } })]).toEqual(['s1']);
  });

  it('пункт не создался — выдача убирается, остальные получают работу', async () => {
    const api = makeApi();
    api.createProgramItem.mockRejectedValueOnce(new Error('сеть'));
    const res = await issueToStudents(api, args);
    expect(api.deleteSession).toHaveBeenCalledWith('se-w1');
    expect(res.failed).toEqual([anya]);
    expect(res.issued).toEqual([borya]);
  });

  it('программа не прочиталась — второй не заводим', async () => {
    const api = makeApi();
    api.getStudyProgramForCampaign.mockRejectedValue(new Error('сеть'));
    const res = await openForStudents(api, { students: [borya], campaign });
    expect(res.failed).toEqual([borya]);
    expect(api.createStudyProgram).not.toHaveBeenCalled();
  });
});
