import { beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ attempts: vi.fn(), answers: vi.fn(), model: { id: 'student1', collectionName: 'students' }, device: 'device1' }));
vi.mock('../shared/services/pb/client.js', () => ({
  pb: { authStore: { get model() { return mocks.model; } }, collection: name => ({ getFullList: name === 'attempts' ? mocks.attempts : mocks.answers }) },
  studentDeviceId: () => mocks.device,
}));
import { remediationApi } from '../shared/services/pb/remediation';
import { canRemediateAttempt, remediationBlockReason } from '../utils/remediationAvailability';
const session = { id: 's1', work: 'w1', allow_remediation: true, is_open: true };
const attempt = (id = 'a1', extra = {}) => ({ id, session: 's1', status: 'submitted', total: 2, score: 2, created: '2025-01-01', expand: { session }, ...extra });
const answers = id => [{ id: `${id}-1`, attempt: id, task: 't1', is_correct: true }, { id: `${id}-2`, attempt: id, task: 't2', is_correct: false }];
beforeEach(() => {
  vi.clearAllMocks(); mocks.model = { id: 'student1', collectionName: 'students' }; mocks.device = 'device1';
  mocks.attempts.mockResolvedValue([attempt()]); mocks.answers.mockResolvedValue(answers('a1'));
});
describe('доступность РНО: полная история собственных сданных работ', () => {
  it('проверяет ответы, даже если ручной балл равен максимуму; не запрашивает условия и эталоны', async () => {
    expect(await remediationApi.getMyRemediationAttempts()).toEqual([{ ...attempt(), wrongCount: 1 }]);
    const options = mocks.attempts.mock.calls[0][0];
    expect(options.filter).toContain('student = "student1"');
    expect(options.filter).toContain('session.allow_remediation = true');
    expect(options).not.toHaveProperty('limit');
    expect(options.fields).not.toContain('answer_raw');
    expect(mocks.answers.mock.calls[0][0]).toMatchObject({ fields: 'id,attempt,task,is_correct' });
  });
  it('не теряет старые работы и обрабатывает более 40 попыток порциями ответов', async () => {
    const list = Array.from({ length: 65 }, (_, i) => attempt(`a${i}`));
    mocks.attempts.mockResolvedValue(list);
    mocks.answers.mockImplementation(async ({ filter }) => list.filter(a => filter.includes(`"${a.id}"`)).flatMap(a => answers(a.id)));
    expect(await remediationApi.getMyRemediationAttempts()).toHaveLength(65);
    expect(mocks.answers.mock.calls.length).toBeGreaterThan(1);
  });
  it.each([
    { allow_remediation: false }, { results_hidden: true }, { is_open: false },
    { strict_deadline: true, deadline: '2020-01-01' }, { mc_test: 'm1' }, { trig_mc_test: 'm1' }, { work: '' },
  ])('исключает недоступную выдачу: %j', async extra => {
    mocks.attempts.mockResolvedValue([attempt('a1', { expand: { session: { ...session, ...extra } } })]);
    expect(await remediationApi.getMyRemediationAttempts()).toEqual([]);
    expect(mocks.answers).not.toHaveBeenCalled();
  });
  it('исключает начатую и уже сданную РНО, даже при оставшихся ошибках', async () => {
    mocks.attempts.mockResolvedValue([attempt('a1', { status: 'started' }), attempt('a2', { remediation: { submitted_at: '2026-12-01' } })]);
    expect(await remediationApi.getMyRemediationAttempts()).toEqual([]);
  });
  it.each([
    [], answers('a1').slice(0, 1), answers('a1').map(a => ({ ...a, is_correct: true })),
    answers('a1').map(a => ({ ...a, task: 'same' })),
  ].map(rows => ({ rows })))('не обещает РНО без ошибок или при неполном/дублированном составе ответов', async ({ rows }) => {
    mocks.answers.mockResolvedValue(rows);
    expect(await remediationApi.getMyRemediationAttempts()).toEqual([]);
  });
  it('ошибка сети не маскируется под отсутствие РНО', async () => {
    mocks.answers.mockRejectedValue(new Error('offline'));
    await expect(remediationApi.getMyRemediationAttempts()).rejects.toThrow('offline');
  });
  it('гость видит только своё устройство; без входа и устройства запросов нет', async () => {
    mocks.model = null;
    await remediationApi.getMyRemediationAttempts();
    expect(mocks.attempts.mock.calls[0][0].filter).toContain('device_id = "device1"');
    mocks.attempts.mockClear(); mocks.device = '';
    expect(await remediationApi.getMyRemediationAttempts()).toEqual([]);
    expect(mocks.attempts).not.toHaveBeenCalled();
  });
  it('не выдаёт учительский список за ученический', async () => {
    mocks.model = { id: 'teacher', collectionName: 'teachers' };
    expect(await remediationApi.getMyRemediationAttempts()).toEqual([]);
    expect(mocks.attempts).not.toHaveBeenCalled();
  });
  it('обычный истёкший срок не запрещает РНО, строгий — запрещает', () => {
    const dated = { ...session, deadline: '2020-01-01' };
    expect(canRemediateAttempt(attempt(), dated)).toBe(true);
    expect(remediationBlockReason({ ...dated, strict_deadline: true })).toContain('строгий');
  });
});
