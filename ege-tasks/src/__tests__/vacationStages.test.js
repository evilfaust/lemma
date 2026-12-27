import { describe, it, expect } from 'vitest';
import {
  campaignStages, nextStageNumber, periodDue, periodLabel, periodPhase, personalPeriods,
  splitByPeriods, stagesError, suggestStages, weekPeriods,
} from '../shared/utils/vacationStages';

const camp = (stages) => ({ template_config: { stages } });
const S1 = { n: 1, title: 'Общая часть', startDate: '2027-01-03', endDate: '2027-01-07' };
const S2 = { n: 2, title: 'Личная работа', startDate: '2027-01-08', endDate: '2027-01-12' };

describe('этапы каникул', () => {
  it('порядок по датам, номер постоянный, битые пропускаются', () => {
    const list = campaignStages(camp([S2, S1, { n: 3, title: 'x', startDate: '2027-02-02', endDate: '2027-02-01' }, { ...S1, title: 'дубль' }, null]));
    expect(list.map((p) => [p.week, p.name, p.label])).toEqual([[1, 'Общая часть', '3–7 января'], [2, 'Личная работа', '8–12 января']]);
    expect(campaignStages(null)).toEqual([]);
    expect(campaignStages(camp([]))).toEqual([]);
  });

  it('подпись дат', () => {
    expect(periodLabel('2026-12-29', '2027-01-04')).toBe('29 декабря – 4 января');
    expect(periodLabel('2027-01-12', '2027-01-12')).toBe('12 января');
  });

  it('последний день входит в этап; этап ждём к концу, неделю — с начала', () => {
    const [stage] = campaignStages(camp([S1]));
    expect(periodPhase(stage, new Date(2027, 0, 2, 23))).toBe('before');
    expect(periodPhase(stage, new Date(2027, 0, 7, 23, 30))).toBe('now');
    expect(periodPhase(stage, new Date(2027, 0, 8))).toBe('after');
    expect(periodDue(stage, new Date(2027, 0, 5))).toBe(false);
    expect(periodDue(stage, new Date(2027, 0, 8))).toBe(true);
    expect(periodDue(weekPeriods('2027-01-03', '2027-01-09')[0], new Date(2027, 0, 3, 12))).toBe(true);
  });

  it('работа с пропавшим этапом не теряется', () => {
    const list = [{ id: 'a', params: { week: 1 } }, { id: 'b', params: {} }, { id: 'c', params: { week: 5 } }];
    const r = splitByPeriods(list, [{ week: 1 }]);
    expect(r.byWeek.get(1)[0].id).toBe('a');
    expect(r.rest.map((x) => x.id)).toEqual(['b']);
    expect(r.lost.map((x) => x.id)).toEqual(['c']);
  });

  it('новый номер больше и этапов, и уже занятых работами', () => {
    expect(nextStageNumber([S1, S2], [1, 5])).toBe(6);
    expect(nextStageNumber()).toBe(1);
  });

  it('заготовка: занятые недели становятся этапами с теми же номерами', () => {
    const r = suggestStages({ startDate: '2027-01-03', endDate: '2027-01-20', shared: [1], personal: [2, 2, 3] });
    expect(r.map((s) => [s.n, s.title])).toEqual([[1, 'Общая часть'], [2, 'Личная работа'], [3, 'Личная работа']]);
    expect(stagesError(r)).toBeNull();
  });

  it('заготовка с нуля — два этапа подряд без разрыва', () => {
    expect(suggestStages({ startDate: '2027-01-03', endDate: '2027-01-12' })).toEqual([
      { n: 1, title: 'Общая часть', startDate: '2027-01-03', endDate: '2027-01-07' },
      { n: 2, title: 'Личная работа', startDate: '2027-01-08', endDate: '2027-01-12' },
    ]);
  });

  it('ошибки этапов и куда класть личные работы', () => {
    expect(stagesError([{ ...S1, title: ' ' }])).toMatch(/название/);
    expect(stagesError([{ ...S1, endDate: '2027-01-01' }])).toMatch(/раньше начала/);
    const periods = campaignStages(camp([S1, S2]));
    expect(personalPeriods(periods, [{ week: 1, session_id: 's' }]).map((p) => p.week)).toEqual([2]);
    expect(personalPeriods(periods, []).length).toBe(2);
  });
});
