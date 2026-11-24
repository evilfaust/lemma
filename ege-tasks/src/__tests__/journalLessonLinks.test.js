import { describe, it, expect } from 'vitest';
import { collectOnline, mergeColumns } from '../utils/classJournal';
import { journalLessonSessionIds } from '../utils/journalLessonLinks';

const workSession = { id: 's1', work: 'w1', created: '2026-11-20 12:00:00.000Z' };
const testSession = { id: 's2', mc_test: 't1', created: workSession.created };
const online = session => collectOnline([{ student: 'a', status: 'submitted', score: 5, total: 5, expand: { session } }]).columns;
const material = { type: 'work', id: 'w1', deliver: 'online', session: 's1' };
const lesson = (id = 'L1', group = 'g1', item = material) => ({
  id, group, date_plan: '2026-11-23T16:00:00+03:00', status: 'done', materials: [item],
});
const columns = (lessons, options = {}, stored = [], session = workSession) => mergeColumns(stored, online(session), {
  lessons, groupId: 'g1', ...options,
});

describe('автопривязка онлайн-колонки к уроку своего класса', () => {
  it('связывает виртуальную колонку и берёт дату урока, сохраняя название работы', () => {
    expect(columns([lesson()])[0]).toMatchObject({ lessonId: 'L1', lessonMode: 'auto', day: '2026-11-23', virtual: true });
  });
  it('одна работа в разных классах получает независимый урок каждого класса', () => {
    const lessons = [lesson(), lesson('L2', 'g2')];
    expect(columns(lessons)[0].lessonId).toBe('L1');
    expect(columns(lessons, { groupId: 'g2' })[0].lessonId).toBe('L2');
  });
  it('два урока одного класса требуют ручного выбора, дата совпадения не разрешает конфликт', () => {
    expect(columns([lesson(), lesson('L2')])[0].lessonId).toBe('');
  });
  it('дубли материалов одного урока не создают неоднозначность', () => {
    const l = lesson(); l.materials.push({ ...material, deliver: 'paper' });
    expect(columns([l])[0].lessonId).toBe('L1');
  });
  it('отменённый урок и материалы другого класса не привязываются', () => {
    expect(columns([{ ...lesson(), status: 'cancelled' }, lesson('L2', 'g2')])[0].lessonId).toBe('');
  });
  it('тест узнаётся по исходному mc_test; разные выдачи одного теста в двух уроках неоднозначны', () => {
    const l = lesson('L1', 'g1', { type: 'mc_test', id: 't1', session: 's2' });
    expect(columns([l], {}, [], testSession)[0].lessonId).toBe('L1');
    const other = lesson('L2', 'g1', { type: 'mc_test', id: 't1', session: 's3' });
    expect(columns([l, other], {}, [], testSession)[0].lessonId).toBe('');
  });
  it('поддерживает старую ссылку на выдачу и несколько выдач одной работы', () => {
    const sessions = new Map([['old', { id: 'old', work: 'w1' }]]);
    expect(columns([lesson('L1', 'g1', { type: 'session', id: 'old' })], { sessions })[0].lessonId).toBe('L1');
  });
  it('поддерживает сохранённый тест без попыток', () => {
    const stored = [{ id: 'c1', source: 'session', session: 's2' }];
    const result = mergeColumns(stored, new Map(), { groupId: 'g1', sessions: new Map([['s2', testSession]]),
      lessons: [lesson('L1', 'g1', { type: 'mc_test', id: 't1' })] });
    expect(result[0].lessonId).toBe('L1');
  });
  it('сохраняет прежний ручной выбор и явное «Без урока»', () => {
    const stored = [{ id: 'c1', source: 'work', work: 'w1', lesson: 'manual' }];
    expect(columns([lesson()], {}, stored)[0]).toMatchObject({ lessonId: 'manual', lessonMode: 'manual' });
    stored[0] = { ...stored[0], lesson: '', ref: { journalLessonMode: 'manual' } };
    expect(columns([lesson()], {}, stored)[0].lessonId).toBe('');
  });
  it('снимает сохранённую автоматическую связь при втором уроке или откреплении', () => {
    const stored = [{ id: 'c1', source: 'work', work: 'w1', lesson: 'L1', ref: { journalLessonMode: 'auto' } }];
    expect(columns([lesson(), lesson('L2')], {}, stored)[0].lessonId).toBe('');
    expect(columns([], {}, stored)[0].lessonId).toBe('');
    expect(columns([lesson('L3')], {}, stored)[0].lessonId).toBe('L3');
  });
  it('не привязывает бумажные колонки и ЕДТ по случайному совпадению', () => {
    expect(mergeColumns([{ id: 'c1', source: 'manual', work: 'w1' }], new Map(), {
      groupId: 'g1', lessons: [lesson()],
    })[0].lessonId).toBe('');
  });
  it('собирает выдачи без дублей для пакетной загрузки старого формата', () => {
    expect(journalLessonSessionIds([{ source: 'session', session: 's1' }], [lesson('L1', 'g1', {
      type: 'session', id: 's1',
    })])).toEqual(['s1']);
  });
  it('не выбирает единственный урок при недоступной старой выдаче другого урока класса', () => {
    expect(columns([lesson(), lesson('L2', 'g1', { type: 'session', id: 'unavailable' })])[0].lessonId).toBe('');
  });
});
