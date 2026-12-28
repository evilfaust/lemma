import { afterEach, describe, expect, it, vi } from 'vitest';
import { draftAnswers, draftProgress, editDraft, hasUnsaved, mergeDrafts, packDraft, readDraft } from '../utils/attemptDraft';
import { ownAttempts } from '../utils/ownAttempts';
import { deadlinePassed, formatTimeLeft, intakeClosedReason, noteServerTime, serverNow, submitClosedReason } from '../utils/sessionDeadline';

describe('черновик ответов', () => {
  it('читает своё, прежний вид на устройстве и мусор', () => {
    const map = { t1: ['4', 10], t2: [0, 20] };
    expect(readDraft(JSON.parse(JSON.stringify(packDraft(map))))).toEqual(map);
    expect(readDraft({ t1: '4', t2: 2 })).toEqual({ t1: ['4', 1], t2: [2, 1] });
    for (const junk of [null, '', 'x', [1], { v: 1, answers: { a: null, b: [{}, 1] } }]) expect(readDraft(junk)).toEqual({});
  });

  it('два устройства: по каждому заданию остаётся введённое позже, стёртое не возвращается', () => {
    const phone = { t1: ['1', 10], t2: ['2', 30] };
    const laptop = { t1: ['5', 20], t2: ['', 40], t3: ['3', 5] };
    const merged = { t1: ['5', 20], t2: ['', 40], t3: ['3', 5] };
    expect(mergeDrafts(phone, laptop)).toEqual(merged);
    expect(mergeDrafts(laptop, phone)).toEqual(merged);
    expect(hasUnsaved(phone, laptop)).toBe(false);
    expect(hasUnsaved(laptop, phone)).toBe(true);
    expect(draftAnswers(merged)).toEqual({ t1: '5', t2: '', t3: '3' });
  });

  it('правка новее прежней, даже если часы устройства отстают', () => {
    expect(editDraft({ t1: ['1', 500] }, 't1', '2', 100)).toEqual({ t1: ['2', 501] });
  });

  it('учителю — сколько заполнено; у сданной и без черновика ничего', () => {
    const draft = packDraft({ t1: ['4', 1], t2: ['  ', 1], t3: [0, 1] });
    expect(draftProgress({ status: 'started', total: 10, draft })).toEqual({ filled: 2, total: 10 });
    expect(draftProgress({ status: 'submitted', total: 10, draft })).toBeNull();
    expect(draftProgress({ status: 'started', total: 10, draft: null })).toBeNull();
    expect(draftProgress(undefined)).toBeNull();
  });

  it('на общем устройстве — только свои попытки и ничьи', () => {
    const list = [{ id: 1, student: 'A' }, { id: 2, student: 'B' }, { id: 3, student: '' }];
    expect(ownAttempts(list, 'B').map(a => a.id)).toEqual([2, 3]);
    expect(ownAttempts(list, null).map(a => a.id)).toEqual([3]);
  });
});

describe('время сервера и строгий срок', () => {
  afterEach(() => { noteServerTime(new Date().toISOString()); vi.useRealTimers(); });

  it('отстающие часы компьютера поправляются по времени записи', () => {
    vi.useFakeTimers({ now: Date.parse('2027-01-10T09:55:00Z') });
    const session = { strict_deadline: true, deadline: '2027-01-10 10:00:00.000Z' };
    expect(deadlinePassed(session)).toBe(false);
    noteServerTime('2027-01-10 10:00:10.000Z');
    expect(serverNow()).toBe(Date.parse('2027-01-10T10:00:10Z'));
    expect(deadlinePassed(session)).toBe(true);
    noteServerTime('2020-01-01 00:00:00.000Z'); // явная чепуха не принимается
    expect(deadlinePassed(session)).toBe(true);
  });

  it('после срока на отправку начатого есть минута, у закрытого приёма — нет', () => {
    const deadline = Date.parse('2027-01-10T10:00:00Z');
    const session = { strict_deadline: true, deadline: '2027-01-10 10:00:00.000Z' };
    expect(intakeClosedReason(session, deadline + 1000)).toMatch('Срок сдачи истёк');
    expect(submitClosedReason(session, deadline + 59000)).toBe('');
    expect(submitClosedReason(session, deadline + 60000)).toMatch('Срок сдачи истёк');
    expect(submitClosedReason({ ...session, is_open: false }, deadline - 1000)).toMatch('закрыл приём');
  });

  it('счётчик', () => {
    expect([formatTimeLeft(3909000), formatTimeLeft(247000), formatTimeLeft(400), formatTimeLeft(-5)]).toEqual(['1:05:09', '4:07', '0:01', '0:00']);
  });
});
