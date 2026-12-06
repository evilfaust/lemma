import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from 'antd';
import {
  dailyHomeRows, dailyRemediationAnswer, dailyRemediationSummary, dailyRemediationTasks,
} from '../utils/dailyRemediation';

// Этап 3 DAILY_TESTS_REDESIGN.md: РНО в домашних тестах и карточки «Сделать».

const api = vi.hoisted(() => ({
  getMyDailyTests: vi.fn(), saveDailyTestAttempt: vi.fn(), getDailyTestNotifications: vi.fn(), readDailyTestNotifications: vi.fn(),
  uploadDailyTestFile: vi.fn(), removeDailyTestFile: vi.fn(), getMyDailyTestSummary: vi.fn(),
}));
vi.mock('../shared/services/pocketbase', () => ({ api }));
vi.mock('../components/MathRenderer', () => ({ default: ({ text }) => <div>{text}</div> }));
vi.mock('../student/pwa/useAppUpdate', () => ({ useBlockAppReload: vi.fn() }));
vi.mock('../components/workspace/daily-tests/DailyReviewTools', () => ({ default: () => null }));
vi.mock('../components/workspace/daily-tests/DailyCreditTools', () => ({ default: () => null }));
vi.mock('../components/workspace/daily-tests/DailyAttemptTools', () => ({ default: () => null }));
vi.mock('../components/workspace/daily-tests/DailyStatus', () => ({ default: () => null }));
import StudentDailyTests from '../components/student/StudentDailyTests';
import StudentDailyTodo, { useDailyHome } from '../components/student/StudentDailyTodo';
import DailySeriesMenu from '../components/workspace/daily-tests/DailySeriesMenu';
import DailyAssignmentModal from '../components/workspace/daily-tests/DailyAssignmentModal';

const NOW = Date.parse('2026-12-07T09:00:00Z'); // 12:00 МСК
const studentView = (extra = {}) => ({ enabled: true, available: true, keys: ['3', '5'], ...extra });
const done = {
  submitted_at: '2026-12-07T10:00:00Z', original_score: 19, score: 20, max_score: 21, fixed: 1, keys: ['3', '5'],
  answers: { 3: { answer: '7', correct: true }, 5: { answer: 'x', correct: false } }, original_responses: { 3: '0', 5: '' },
};

describe('чистая логика РНО', () => {
  it('в РНО только ошибочные задания с прежним ответом', () => {
    const item = { tasks: [{ key: '1' }, { key: '3' }, { key: '5' }], responses: { 1: '4', 3: '0' }, remediation: studentView() };
    expect(dailyRemediationTasks(item)).toEqual([{ key: '3', previous: '0' }, { key: '5', previous: '' }]);
    expect(dailyRemediationTasks({ tasks: [{ key: '1' }] })).toEqual([]);
  });

  it('итог «было → стало» — и у ученика, и в сыром снимке учителя', () => {
    const expected = { text: 'После работы над ошибками: 20 из 21 (было 19)', fixed: 'Исправлено 1 из 2' };
    expect(dailyRemediationSummary(studentView({ available: false, submitted: done }))).toMatchObject(expected);
    expect(dailyRemediationSummary(done)).toMatchObject(expected);
    expect(dailyRemediationSummary(studentView())).toBeNull();
    expect(dailyRemediationSummary(null)).toBeNull();
  });

  it('ответ по заданию: первый → исправленный, только для заданий РНО', () => {
    expect(dailyRemediationAnswer(done, '3', '7')).toEqual({ first: '0', retry: '7', correct: true });
    expect(dailyRemediationAnswer(done, '5', 'x')).toEqual({ first: 'пусто', retry: 'x', correct: false });
    expect(dailyRemediationAnswer(done, '1', '4')).toBeNull();
    expect(dailyRemediationAnswer(studentView(), '3')).toBeNull();
  });

  it('карточки главной: тесты по сроку, затем РНО; старый backend — пусто', () => {
    const rows = dailyHomeRows({
      due: [
        { id: 'later', title: 'ЕДТ №3', series_title: 'База', state: 'assigned', deadline: '2026-12-09T17:00:00Z', purpose: 'regular' },
        { id: 'today', title: 'ЕДТ №2', series_title: 'База', state: 'started', deadline: '2026-12-07T17:00:00Z' },
        { id: 'late', title: 'ЕДТ №1', state: 'assigned', deadline: '2026-12-06T17:00:00Z', purpose: 'retake' },
        { id: 'sent', state: 'submitted', deadline: '2026-12-06T17:00:00Z' },
      ],
      remediation: [{ id: 'fix', title: 'ЕДТ №0', errors: 2, score: 19, max_score: 21 }, { id: 'zero', errors: 0 }],
    }, NOW);
    expect(rows.map(r => r.id)).toEqual(['late', 'today', 'later', 'fix']);
    expect(rows[0]).toMatchObject({ kind: 'test', overdue: true, sub: 'Пересдача', due: 'Срок истёк · 06.12 20:00 МСК', action: 'Начать' });
    expect(rows[1]).toMatchObject({ overdue: false, due: 'Сегодня до 20:00 МСК', action: 'Продолжить' });
    expect(rows[2].due).toMatch(/^Сдать до .*09\.12 20:00 МСК$/);
    expect(rows[3]).toMatchObject({ kind: 'remediation', sub: 'Работа над ошибками · 2 задания', due: 'Результат 19 из 21', action: 'Исправить' });
    expect(dailyHomeRows({ has_tests: true }, NOW)).toEqual([]);
    expect(dailyHomeRows(null, NOW)).toEqual([]);
  });
});

const tasks = [1, 2, 3, 4, 5].map(n => ({ key: String(n), number: n, statement_md: `Условие ${n}`, max_score: 1, response_type: 'short' }));
const submitted = (extra = {}) => ({
  id: 'assignment', test: 'test', title: 'ЕДТ №1', series_title: 'База · 11 А', sequence: 1, state: 'submitted', availability: 'open',
  opens_at: '2026-12-07T06:00:00Z', deadline: '2026-12-07T17:00:00Z', submitted_at: '2026-12-07T08:00:00Z', revision: 3, epoch: 2,
  variant: 1, grading_state: 'graded', score: 19, max_score: 21, tasks,
  responses: { 1: '1', 2: '2', 3: '0', 4: '4', 5: '' },
  results: tasks.map(t => ({ key: t.key, score: ['3', '5'].includes(t.key) ? 0 : 1 })), remediation: studentView(), ...extra,
});
const reply = value => ({ item: value, server_now: new Date().toISOString() });

describe('РНО у ученика', () => {
  beforeEach(() => {
    vi.resetAllMocks(); localStorage.clear();
    api.getDailyTestNotifications.mockResolvedValue({ items: [], unread: 0 });
    window.history.replaceState({}, '', '/student/?v=daily-tests&assignment=assignment');
    window.scrollTo = vi.fn();
  });

  it('исправляет только ошибочные задания одной сдачей и показывает итог без эталонов', async () => {
    api.getMyDailyTests.mockResolvedValue(reply(submitted()));
    const onSolvingChange = vi.fn();
    render(<App><StudentDailyTests student={{ id: 'student' }} onSolvingChange={onSolvingChange} /></App>);
    const startFix = await screen.findByRole('button', { name: 'Исправить ошибки' });
    expect(screen.getByText(/Заданий с ошибкой: 2/)).toBeInTheDocument();
    fireEvent.click(startFix);
    expect(screen.queryByText('Условие 1')).not.toBeInTheDocument();
    expect(screen.getByText('Условие 3')).toBeInTheDocument();
    expect(screen.getByText('Прежний ответ: 0')).toBeInTheDocument();
    expect(screen.getByText('Прежний ответ: пусто')).toBeInTheDocument();
    expect(onSolvingChange).toHaveBeenLastCalledWith(true);

    fireEvent.change(screen.getByRole('textbox', { name: 'Исправленный ответ на задание 3' }), { target: { value: '7' } });
    expect(JSON.parse(localStorage.getItem('lemma.edt.fix.student.assignment'))).toEqual({ submittedAt: '2026-12-07T08:00:00Z', answers: { 3: '7' } });

    const after = submitted({ score: 20, responses: { 1: '1', 2: '2', 3: '7', 4: '4', 5: '' },
      remediation: studentView({ available: false, keys: [], submitted: { ...done, answers: { 3: { answer: '7', correct: true }, 5: { answer: '', correct: false } } } }) });
    api.saveDailyTestAttempt.mockResolvedValue(reply(after));
    fireEvent.click(screen.getByRole('button', { name: 'Отправить исправления' }));
    expect(await screen.findByRole('dialog')).toHaveTextContent('Заполнено 1 из 2');
    fireEvent.click(screen.getByRole('button', { name: 'Отправить' }));
    await waitFor(() => expect(api.saveDailyTestAttempt).toHaveBeenCalledWith('remediate', { id: 'assignment', epoch: 2, responses: { 3: '7', 5: '' } }));
    expect(await screen.findByText('После работы над ошибками: 20 из 21 (было 19)')).toBeInTheDocument();
    expect(screen.getByText(/Первый ответ: 0 → после исправления: 7 ✓/)).toBeInTheDocument();
    expect(screen.getByText(/Первый ответ: пусто → после исправления: пусто ✗/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Исправить ошибки' })).not.toBeInTheDocument();
    expect(localStorage.getItem('lemma.edt.fix.student.assignment')).toBeNull();
  });

  it('выключенная РНО не предлагается; черновик чужой сдачи не подставляется', async () => {
    localStorage.setItem('lemma.edt.fix.student.assignment', JSON.stringify({ submittedAt: 'old', answers: { 3: '9' } }));
    api.getMyDailyTests.mockResolvedValue(reply(submitted({ remediation: studentView({ enabled: false, available: false, keys: [] }) })));
    const { unmount } = render(<App><StudentDailyTests student={{ id: 'student' }} /></App>);
    await screen.findByText('19 из 21');
    expect(screen.queryByRole('button', { name: 'Исправить ошибки' })).not.toBeInTheDocument();
    unmount();
    api.getMyDailyTests.mockResolvedValue(reply(submitted()));
    render(<App><StudentDailyTests student={{ id: 'student' }} /></App>);
    fireEvent.click(await screen.findByRole('button', { name: 'Исправить ошибки' }));
    expect(screen.getByRole('textbox', { name: 'Исправленный ответ на задание 3' })).toHaveValue('');
  });

  it('в списке отмечает тест, где можно исправить ошибки', async () => {
    window.history.replaceState({}, '', '/student/?v=daily-tests');
    api.getMyDailyTests.mockResolvedValue({ items: [submitted({ tasks: undefined })], server_now: new Date().toISOString() });
    render(<App><StudentDailyTests student={{ id: 'student' }} /></App>);
    fireEvent.click(await screen.findByText('Сданные'));
    expect(await screen.findByText('Можно исправить ошибки')).toBeInTheDocument();
  });
});

describe('карточки «Сделать» на главной', () => {
  beforeEach(() => { vi.resetAllMocks(); window.history.replaceState({}, '', '/student/'); });

  function Home({ go }) {
    const { rows } = useDailyHome('student');
    return <StudentDailyTodo rows={rows} go={go} />;
  }

  it('открытый тест и предложение РНО ведут в нужное назначение', async () => {
    api.getMyDailyTestSummary.mockResolvedValue({ has_tests: true,
      due: [{ id: 'a1', title: 'ЕДТ №4', series_title: 'База', state: 'assigned', deadline: new Date(Date.now() + 7200000).toISOString() }],
      remediation: [{ id: 'a0', title: 'ЕДТ №3', errors: 1, score: 20, max_score: 21 }] });
    const go = vi.fn();
    render(<Home go={go} />);
    expect(await screen.findByText('ЕДТ №4')).toBeInTheDocument();
    expect(screen.getByText('Работа над ошибками · 1 задание')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Начать' }));
    expect(go).toHaveBeenCalledWith('daily-tests');
    expect(window.location.search).toContain('assignment=a1');
    fireEvent.click(screen.getByRole('button', { name: 'Исправить' }));
    expect(window.location.search).toContain('assignment=a0');
  });

  it('сбой сводки не стирает прежние карточки', async () => {
    api.getMyDailyTestSummary.mockResolvedValueOnce({ due: [{ id: 'a1', title: 'ЕДТ №4', state: 'assigned', deadline: new Date(Date.now() + 7200000).toISOString() }] })
      .mockRejectedValue(new Error('Нет связи'));
    render(<Home go={vi.fn()} />);
    expect(await screen.findByText('ЕДТ №4')).toBeInTheDocument();
    await act(async () => { window.dispatchEvent(new Event('focus')); });
    expect(screen.getByText('ЕДТ №4')).toBeInTheDocument();
  });
});

describe('РНО у учителя', () => {
  it('меню серии переключает разрешение, по умолчанию РНО включена', async () => {
    const mutate = vi.fn();
    const { rerender } = render(<DailySeriesMenu series={{ id: 's1', state: 'active' }} canEdit busy={false} show={vi.fn()} mutate={mutate} />);
    fireEvent.click(screen.getByRole('button', { name: /Настройки серии/ }));
    fireEvent.click(await screen.findByText('Запретить работу над ошибками'));
    expect(mutate).toHaveBeenCalledWith('series_remediation', { id: 's1', enabled: false });
    rerender(<DailySeriesMenu series={{ id: 's1', state: 'active', remediation: false }} canEdit busy={false} show={vi.fn()} mutate={mutate} />);
    fireEvent.click(screen.getByRole('button', { name: /Настройки серии/ }));
    fireEvent.click(await screen.findByText('Разрешить работу над ошибками'));
    expect(mutate).toHaveBeenLastCalledWith('series_remediation', { id: 's1', enabled: true });
  });

  it('окно назначения показывает итог РНО и «первый → исправленный»', () => {
    const review = {
      test: { title: 'ЕДТ №1' }, file_token: '',
      tasks: [{ key: '1', number: 1, statement_md: 'У1', answer: '1' }, { key: '3', number: 3, statement_md: 'У3', answer: '7' }],
      assignment: { id: 'a', student_name: 'Алиса', variant: 1, responses: { 1: '1', 3: '7' }, results: [{ key: '1', score: 1 }, { key: '3', score: 1 }],
        remediation: { ...done, original_results: [] } },
    };
    render(<DailyAssignmentModal review={review} loading={false} now={NOW} canEdit={false} busy={false} mutate={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByText('После работы над ошибками: 20 из 21 (было 19)')).toBeInTheDocument();
    expect(screen.getByText('0 → 7 ✓')).toBeInTheDocument();
  });
});
