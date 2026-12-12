import { describe, it, expect } from 'vitest';
import {
  parseDate, programEnd, programVisible, pickCurrentProgram, defaultVacationRange,
  deadlineLabel, SHOW_AFTER_DAYS, UNDATED_DAYS, campaignRange, blocksByWeek,
} from '../shared/utils/vacationProgram';

const at = (s) => new Date(s);

describe('parseDate', () => {
  it('понимает день, формат PocketBase с пробелом и ISO', () => {
    expect(parseDate('2026-07-01').getDate()).toBe(1);
    expect(parseDate('2026-12-29 21:00:00.000Z').toISOString()).toBe('2026-12-29T21:00:00.000Z');
    expect(parseDate('2026-12-29T21:00:00Z').toISOString()).toBe('2026-12-29T21:00:00.000Z');
  });
  it('пусто и мусор — null', () => {
    expect(parseDate('')).toBeNull();
    expect(parseDate(null)).toBeNull();
    expect(parseDate('завтра')).toBeNull();
  });
});

describe('programEnd', () => {
  it('берёт позднее из конца каникул и срока кампании', () => {
    const p = { config: { endDate: '2027-01-08' } };
    expect(programEnd(p, { deadline: '2027-01-11 21:00:00.000Z' }).toISOString())
      .toBe('2027-01-11T21:00:00.000Z');
    expect(programEnd(p, null).getDate()).toBe(8);
    expect(programEnd({}, null)).toBeNull();
  });
});

describe('programVisible', () => {
  const winter = { status: 'issued', created: '2026-12-15 10:00:00.000Z', config: { startDate: '2026-12-29', endDate: '2027-01-11' } };

  it('зимняя программа видна в декабре и в январе — через Новый год', () => {
    expect(programVisible(winter, null, at('2026-12-16T12:00:00'))).toBe(true);
    expect(programVisible(winter, null, at('2027-01-05T12:00:00'))).toBe(true);
  });

  it('видна ещё SHOW_AFTER_DAYS после конца, потом нет', () => {
    expect(SHOW_AFTER_DAYS).toBe(21);
    expect(programVisible(winter, null, at('2027-02-01T23:00:00'))).toBe(true);
    expect(programVisible(winter, null, at('2027-02-03T12:00:00'))).toBe(false);
  });

  it('прошлое лето в декабре не видно', () => {
    const summer = { status: 'issued', created: '2026-06-10', config: { startDate: '2026-07-01', endDate: '2026-08-31' } };
    expect(programVisible(summer, null, at('2026-12-12T12:00:00'))).toBe(false);
  });

  it('срок кампании продлевает видимость', () => {
    const p = { status: 'issued', config: { endDate: '2026-08-31' } };
    expect(programVisible(p, { deadline: '2026-09-30 21:00:00.000Z' }, at('2026-10-10T12:00:00'))).toBe(true);
  });

  it('без дат — UNDATED_DAYS с создания', () => {
    const p = { status: 'draft', created: '2026-12-01 10:00:00.000Z' };
    expect(UNDATED_DAYS).toBe(120);
    expect(programVisible(p, null, at('2027-03-01T12:00:00'))).toBe(true);
    expect(programVisible(p, null, at('2027-05-01T12:00:00'))).toBe(false);
  });

  it('архив не виден', () => {
    expect(programVisible({ ...winter, status: 'archived' }, null, at('2026-12-20T12:00:00'))).toBe(false);
    expect(programVisible(winter, { status: 'archived' }, at('2026-12-20T12:00:00'))).toBe(false);
  });
});

describe('pickCurrentProgram', () => {
  const summer = { id: 's', status: 'issued', created: '2026-06-10 10:00:00.000Z', config: { endDate: '2026-08-31' } };
  const winter = { id: 'w', status: 'draft', campaign: 'c1', created: '2026-12-10 10:00:00.000Z' };

  it('выбирает свежую видимую программу и отдаёт её кампанию', () => {
    const camps = new Map([['c1', { id: 'c1', deadline: '2027-01-11 21:00:00.000Z' }]]);
    const res = pickCurrentProgram([summer, winter], camps, at('2026-12-20T12:00:00'));
    expect(res.program.id).toBe('w');
    expect(res.campaign.id).toBe('c1');
  });

  it('летом — летняя, если зимней ещё нет', () => {
    expect(pickCurrentProgram([summer], new Map(), at('2026-07-15T12:00:00')).program.id).toBe('s');
  });

  it('ничего видимого — null', () => {
    expect(pickCurrentProgram([summer], new Map(), at('2026-12-20T12:00:00'))).toBeNull();
    expect(pickCurrentProgram([], new Map())).toBeNull();
  });
});

describe('defaultVacationRange', () => {
  it('есть срок кампании — от сегодня до срока', () => {
    expect(defaultVacationRange({ now: at('2026-12-15T10:00:00'), deadline: '2027-01-11' }))
      .toEqual({ startDate: '2026-12-15', endDate: '2027-01-11' });
  });
  it('зимой без срока — две недели, а не июль', () => {
    expect(defaultVacationRange({ now: at('2026-12-15T10:00:00') }))
      .toEqual({ startDate: '2026-12-15', endDate: '2026-12-28' });
  });
  it('в мае — лето целиком, в августе — с сегодняшнего дня', () => {
    expect(defaultVacationRange({ now: at('2026-05-20T10:00:00') }))
      .toEqual({ startDate: '2026-07-01', endDate: '2026-08-31' });
    expect(defaultVacationRange({ now: at('2026-08-10T10:00:00') }))
      .toEqual({ startDate: '2026-08-10', endDate: '2026-08-31' });
  });
  it('срок в прошлом не считается', () => {
    expect(defaultVacationRange({ now: at('2026-12-15T10:00:00'), deadline: '2026-12-01' }).endDate)
      .toBe('2026-12-28');
  });
});

describe('deadlineLabel', () => {
  it('день и месяц или null', () => {
    expect(deadlineLabel('2027-01-11')).toBe('11 января');
    expect(deadlineLabel('')).toBeNull();
  });
});

describe('campaignRange / blocksByWeek', () => {
  it('даты из template_config, иначе — от создания до срока', () => {
    expect(campaignRange({ template_config: { startDate: '2026-12-29', endDate: '2027-01-11' } }))
      .toEqual({ startDate: '2026-12-29', endDate: '2027-01-11' });
    expect(campaignRange({ created: '2026-12-15 10:00:00.000Z', deadline: '2027-01-11', template_config: { blocks: [] } }))
      .toEqual({ startDate: '2026-12-15', endDate: '2027-01-11' });
  });

  it('блоки без недели и вне диапазона — сверху, остальные по неделям', () => {
    const { top, byWeek } = blocksByWeek([
      { id: 'a' }, { id: 'b', week: 2 }, { id: 'c', week: 2 }, { id: 'd', week: 9 }, { id: 'e', week: null },
    ], 3);
    expect(top.map((b) => b.id)).toEqual(['a', 'd', 'e']);
    expect(byWeek.get(2).map((b) => b.id)).toEqual(['b', 'c']);
  });
});
