/** Проверка задания перед выдачей (v3.9.660). */
import { describe, expect, it } from 'vitest';
import { checkReadiness, volumeText } from '../components/workspace/summer/campaign/readiness';

const stages = [
  { n: 1, title: 'Общая часть', startDate: '2027-01-03', endDate: '2027-01-07' },
  { n: 2, title: 'Личная часть', startDate: '2027-01-08', endDate: '2027-01-12' },
];
const campaign = (over = {}) => ({ id: 'c', group: 'g', deadline: '2027-01-20 10:00:00.000Z', template_config: { stages }, ...over });
const students = [{ id: 's1', name: 'Аня' }, { id: 's2', name: 'Боря' }];
const programs = { s1: { id: 'p1' }, s2: { id: 'p2' } };
const block = { id: 'b', title: 'Общая', session_id: 'sb', work_id: 'wb', week: 1 };
const item = (id, program, week = 2) => ({ id, program, session: `s-${id}`, title: `Работа ${id}`, params: { week, workId: `w-${id}` } });
const items = [item('i1', 'p1'), item('i2', 'p2')];
const session = (id, work, over = {}) => [id, { id, work, is_open: true, ...over }];
const good = {
  campaign: campaign(), students, programs, items, blocks: [block],
  sessions: new Map([session('sb', 'wb'), session('s-i1', 'w-i1'), session('s-i2', 'w-i2')]),
  variants: [{ work: 'wb', tasks: ['t1'] }, { work: 'w-i1', tasks: ['t2', 't3'] }, { work: 'w-i2', tasks: ['t2'] }],
  tasks: new Map(['t1', 't2', 't3'].map((id) => [id, { id, code: id, answer: '1' }])),
};
const keys = (over = {}) => checkReadiness({ ...good, ...over }).problems.map((p) => p.key);
const withSession = (id, over) => new Map([...good.sessions, [id, { ...good.sessions.get(id), ...over }]]);

describe('checkReadiness', () => {
  it('всё в порядке — замечаний нет, объём считает общую и личную', () => {
    const { problems, volume } = checkReadiness(good);
    expect(problems).toEqual([]);
    expect(volume.map((v) => [v.student.name, v.tasks])).toEqual([['Аня', 3], ['Боря', 2]]);
    expect(volumeText(volume)).toBe('Задач у ученика: от 2 до 3. Больше всех: Аня — 3, Боря — 2.');
  });

  it('без программы — ученик назван и не считается забытым в этапе', () => {
    const { problems } = checkReadiness({ ...good, programs: { s1: programs.s1 }, items: [items[0]] });
    expect(problems).toEqual([expect.objectContaining({ key: 'without', tone: 'rose', names: ['Боря'] })]);
  });

  it('личную дали не всем', () => expect(keys({ items: [items[0]] })).toEqual(['missed:2']));

  it('закрытый приём и пропавшая выдача', () => {
    expect(keys({ sessions: withSession('s-i1', { is_open: false }) })).toEqual(['closed']);
    expect(keys({ sessions: new Map([...good.sessions].filter(([id]) => id !== 's-i2')) })).toEqual(['nosession']);
  });

  it('сроки: мягкий в конце этапа — норма, строгий и ранний — нет', () => {
    const end = { deadline: '2027-01-12 15:00:00.000Z' };
    expect(keys({ sessions: withSession('s-i1', end) })).toEqual([]);
    expect(keys({ sessions: withSession('s-i1', { ...end, strict_deadline: true }) })).toEqual(['strict']);
    expect(keys({ sessions: withSession('s-i1', { deadline: '2027-01-09 15:00:00.000Z' }) })).toEqual(['early']);
    expect(keys({ campaign: campaign({ deadline: '2027-01-10 10:00:00.000Z' }) })).toEqual(['deadline']);
  });

  it('этапы пересекаются одним днём', () => {
    const next = [stages[0], { ...stages[1], startDate: '2027-01-07' }];
    const { problems } = checkReadiness({ ...good, campaign: campaign({ template_config: { stages: next } }) });
    expect(problems[0].text).toMatch(/7 января входит в оба/);
  });

  it('задачи: без ответа, удалённые, пустая работа', () => {
    expect(keys({ tasks: new Map([...good.tasks, ['t1', { id: 't1', code: 'Б1', answer: '' }]]) })).toEqual(['noanswer']);
    expect(keys({ tasks: new Map([...good.tasks].filter(([id]) => id !== 't3')) })).toEqual(['lost']);
    expect(keys({ variants: good.variants.filter((v) => v.work !== 'wb') })).toEqual(['notasks']);
  });
});
