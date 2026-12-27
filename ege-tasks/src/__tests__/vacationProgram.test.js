import { describe, it, expect } from 'vitest';
import {
  parseDate, programEnd, programVisible, pickCurrentProgram, defaultVacationRange,
  deadlineLabel, SHOW_AFTER_DAYS, UNDATED_DAYS, campaignRange, blocksByPeriod, programPeriods, vacationTodos, activeCampaigns,
  classSessionPatches,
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
    const p = { status: 'issued', created: '2026-12-01 10:00:00.000Z' };
    expect(UNDATED_DAYS).toBe(120);
    expect(programVisible(p, null, at('2027-03-01T12:00:00'))).toBe(true);
    expect(programVisible(p, null, at('2027-05-01T12:00:00'))).toBe(false);
  });

  it('черновик не виден ученику, но виден учителю', () => {
    const now = at('2026-12-20T12:00:00');
    const draft = { ...winter, status: 'draft' };
    expect(programVisible(draft, null, now)).toBe(false);
    expect(programVisible(draft, null, now, { drafts: true })).toBe(true);
    // У программы кампании решает статус кампании.
    expect(programVisible(winter, { status: 'draft' }, now)).toBe(false);
    expect(programVisible(draft, { status: 'issued' }, now)).toBe(true);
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
    const camps = new Map([['c1', { id: 'c1', status: 'issued', deadline: '2027-01-11 21:00:00.000Z' }]]);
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

describe('campaignRange / blocksByPeriod', () => {
  it('даты из template_config, иначе — от создания до срока', () => {
    expect(campaignRange({ template_config: { startDate: '2026-12-29', endDate: '2027-01-11' } }))
      .toEqual({ startDate: '2026-12-29', endDate: '2027-01-11' });
    expect(campaignRange({ created: '2026-12-15 10:00:00.000Z', deadline: '2027-01-11', template_config: { blocks: [] } }))
      .toEqual({ startDate: '2026-12-15', endDate: '2027-01-11' });
  });

  it('блоки без недели и вне диапазона — сверху, остальные по неделям', () => {
    const { top, byWeek } = blocksByPeriod([
      { id: 'a' }, { id: 'b', week: 2 }, { id: 'c', week: 2 }, { id: 'd', week: 9 }, { id: 'e', week: null },
    ], [{ week: 1 }, { week: 2 }, { week: 3 }]);
    expect(top.map((b) => b.id).sort()).toEqual(['a', 'd', 'e']);
    expect(byWeek.get(2).map((b) => b.id)).toEqual(['b', 'c']);
  });
});

describe('этап 2: лента ученика и «Сегодня» (v3.9.551)', () => {
  const program = { id: 'p1', config: { startDate: '2026-12-29', endDate: '2027-01-11' } };
  const campaign = {
    id: 'c1', status: 'issued', deadline: '2027-01-11',
    template_config: {
      startDate: '2026-12-29', endDate: '2027-01-11',
      blocks: [
        { id: 'b1', title: 'Устный счёт', session_id: 'shared1', week: 2 },
        { id: 'b2', title: 'Повторить формулы', session_id: 'shared2' },
        { id: 'b3', title: 'Статья', url: 'https://example.com' },
      ],
    },
  };
  const items = [
    { id: 'i1', session: 's1', title: 'Логарифмы', params: { week: 1 } },
    { id: 'i2', session: 's2', title: 'Тригонометрия', params: { week: 2 } },
    { id: 'i3', session: 's3', title: 'Устный счёт', params: {} },
    { id: 'i4', session: null, title: 'Без выдачи', params: { week: 1 } },
  ];

  it('programPeriods: недели по датам программы, без дат — пусто', () => {
    expect(programPeriods(program, campaign).map((p) => p.name)).toEqual(['Неделя 1', 'Неделя 2']);
    expect(programPeriods({ config: {} }, null)).toEqual([]);
  });

  it('этапы кампании главнее дат программы: лента и подписи по ним', () => {
    const staged = { ...campaign, template_config: { ...campaign.template_config, stages: [
      { n: 2, title: 'Личная работа', startDate: '2027-01-08', endDate: '2027-01-12' },
      { n: 1, title: 'Общая часть', startDate: '2027-01-03', endDate: '2027-01-07' },
    ] } };
    expect(programPeriods(program, staged).map((p) => `${p.name}, ${p.label}`))
      .toEqual(['Общая часть, 3–7 января', 'Личная работа, 8–12 января']);
    const labels = (now) => Object.fromEntries(vacationTodos({
      program, campaign: staged, items, attempts: [], studentId: 'st1', now,
    }).rows.map((r) => [r.key, r.dueLabel]));
    // До каникул — ничего; в первый этап личная работа ещё не пора.
    expect(labels(new Date(2027, 0, 2))).toEqual({});
    const first = Object.values(labels(new Date(2027, 0, 5)));
    expect(first).toContain('каникулы · Общая часть · до 7 января');
    expect(first.some((l) => l.includes('Личная'))).toBe(false);
    const second = Object.values(labels(new Date(2027, 0, 9)));
    expect(second).toContain('каникулы · Общая часть — догнать');
    expect(second).toContain('каникулы · Личная работа · до 12 января');
  });

  it('vacationTodos: долг прошлой недели сверху, общий блок — по своим попыткам', () => {
    const attempts = [
      { session: 's2', status: 'submitted', student: 'st1' },
      // Общую выдачу сдал другой ученик — нашему она не засчитана.
      { session: 'shared1', status: 'submitted', student: 'st2' },
      { session: 's3', status: 'started', student: 'st1' },
    ];
    const res = vacationTodos({ program, campaign, items, attempts, studentId: 'st1', now: new Date(2027, 0, 6) });
    expect(res.rows.map((r) => r.title)).toEqual(['Логарифмы', 'Устный счёт', 'Устный счёт', 'Повторить формулы']);
    expect(res.rows[0].dueLabel).toBe('каникулы · неделя 1 — догнать');
    expect(res.rows[1].dueLabel).toMatch(/^каникулы · до 11 января/);
    expect(res.rows[0].link.href).toBe('/student/s1');
    expect(res).toMatchObject({ due: 5, done: 1 });
  });

  it('vacationTodos: до начала каникул пусто, без программы пусто', () => {
    expect(vacationTodos({ program, campaign, items, now: new Date(2026, 11, 20) }).rows).toEqual([]);
    expect(vacationTodos({ program: null }).rows).toEqual([]);
  });

  it('activeCampaigns: выданные за неделю до каникул и до трёх недель после', () => {
    const list = [
      campaign,
      { ...campaign, id: 'draft', status: 'draft' },
      { ...campaign, id: 'old', template_config: { startDate: '2026-06-01', endDate: '2026-08-31' }, deadline: '2026-08-31' },
    ];
    expect(activeCampaigns(list, new Date(2026, 11, 23)).map((c) => c.id)).toEqual(['c1']);
    expect(activeCampaigns(list, new Date(2026, 11, 10)).map((c) => c.id)).toEqual([]);
    expect(activeCampaigns(list, new Date(2027, 0, 30)).map((c) => c.id)).toEqual(['c1']);
    expect(activeCampaigns(list, new Date(2027, 1, 10)).map((c) => c.id)).toEqual([]);
  });
});

describe('classSessionPatches', () => {
  const blocks = [
    { session_id: 'a', class_session: true }, { session_id: 'b' }, { class_session: true },
  ];
  it('выдача назначает классу, возврат в черновик снимает', () => {
    expect(classSessionPatches(blocks, { from: 'draft', to: 'issued', groupId: 'g' })).toEqual([{ id: 'a', groups: ['g'] }]);
    expect(classSessionPatches(blocks, { from: 'issued', to: 'draft', groupId: 'g' })).toEqual([{ id: 'a', groups: [] }]);
  });
  it('архив, прежний статус и кампания без класса — ничего', () => {
    expect(classSessionPatches(blocks, { from: 'issued', to: 'archived', groupId: 'g' })).toEqual([]);
    expect(classSessionPatches(blocks, { from: 'issued', to: 'issued', groupId: 'g' })).toEqual([]);
    expect(classSessionPatches(blocks, { from: 'draft', to: 'issued', groupId: null })).toEqual([]);
  });
});
