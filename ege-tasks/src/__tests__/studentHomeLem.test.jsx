import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act, cleanup } from '@testing-library/react';
import dayjs from 'dayjs';

// Лем на главной ученика (v3.9.566): один персонаж, место — по ситуации.

const mockApi = vi.hoisted(() => ({
  getMyRemediationAttempts: vi.fn().mockResolvedValue([]),
  getMyLessons: vi.fn(),
  getRecentStudentAttempts: vi.fn(),
  getMyStereoFeed: vi.fn(),
  getMyDailyTestSummary: vi.fn(),
  getLessonClassmates: vi.fn(),
  getCurrentStudyProgram: vi.fn(),
  getProgramItems: vi.fn(),
  getAttemptsBySessions: vi.fn(),
}));
vi.mock('../shared/services/pocketbase', () => ({ api: mockApi, default: {} }));

// eslint-disable-next-line import/first
import StudentHome from '../components/student/StudentHome';

// среда, 7 октября 2026, 12:00
const NOW = dayjs('2026-10-07T12:00:00');
const at = (s) => dayjs(s).toISOString();
const lesson = (id, date, extra = {}) => ({ id, date_plan: at(date), group: 'g1', owner: 't1', items: [], ...extra });
const attempt = (id, session, status, extra = {}) => ({ id, session, status, created: at('2026-10-06T10:00:00'), ...extra });
const GROUPS = [{ id: 'g1', name: '10 А' }];
const lems = () => document.querySelectorAll('.lem-mascot');
const poseOf = (el) => el?.getAttribute('data-pose');

describe('Лем на главной', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW.toDate());
    localStorage.clear();
    Object.values(mockApi).forEach((f) => f.mockReset());
    mockApi.getMyRemediationAttempts.mockResolvedValue([]);
    mockApi.getMyDailyTestSummary.mockResolvedValue({ has_tests: false });
    mockApi.getLessonClassmates.mockResolvedValue({ attendance_started: false, students: [] });
    mockApi.getMyStereoFeed.mockResolvedValue(null);
  });
  afterEach(() => {
    vi.useRealTimers();
    cleanup();
  });

  const renderHome = async (props = {}) => {
    render(
      <StudentHome
        student={{ id: 'st1', name: 'Иванов Пётр', username: 'ivanov.p' }}
        isDark={false} onToggleTheme={() => {}} onLogout={() => {}} onChangePassword={() => {}}
        go={() => {}} hasSummer={false} {...props}
      />,
    );
    await act(async () => {});
  };

  it('спокойный день — приветствует в шапке, и он на экране один', async () => {
    mockApi.getMyLessons.mockResolvedValue({ groups: GROUPS, lessons: [lesson('l', '2026-10-09T10:15:00')] });
    mockApi.getRecentStudentAttempts.mockResolvedValue([]);
    await renderHome();
    expect(lems()).toHaveLength(1);
    expect(document.querySelector('.sh-head .lem-mascot')).toBeTruthy();
    expect(document.querySelector('.sh-hello').textContent).toBe('Привет, Пётр!');
    // v3.9.568: Лем — в карточке приветствия, кнопки — отдельной строкой над ней.
    expect(document.querySelector('.sh-hero.sh-hero--lem .lem-mascot')).toBeTruthy();
    expect(document.querySelector('.sh-top .sh-head-actions')).toBeTruthy();
    expect(document.querySelector('.sh-top .lem-mascot')).toBeNull();
  });

  it('пока лента грузится — Лема нет', async () => {
    mockApi.getMyLessons.mockReturnValue(new Promise(() => {}));
    mockApi.getRecentStudentAttempts.mockResolvedValue([]);
    await renderHome();
    expect(lems()).toHaveLength(0);
  });

  it('урок через 20 минут — Лем в карточке урока с «!»', async () => {
    mockApi.getMyLessons.mockResolvedValue({ groups: GROUPS, lessons: [lesson('soon', '2026-10-07T12:20:00', { title: 'Векторы' })] });
    mockApi.getRecentStudentAttempts.mockResolvedValue([]);
    await renderHome();
    expect(lems()).toHaveLength(1);
    expect(poseOf(document.querySelector('.sh-lesson .sh-lesson-lem'))).toBe('discovery');
    expect(screen.getByText('через 20 мин')).toBeTruthy();
  });

  it('ДЗ к уроку завтра — спешка в «Сделать»', async () => {
    mockApi.getMyLessons.mockResolvedValue({
      groups: GROUPS,
      lessons: [
        lesson('l1', '2026-10-06T10:15:00', { items: [{ role: 'homework', due: 'next', kind: 'work', title: 'Производная', session_id: 's1' }] }),
        lesson('l2', '2026-10-08T10:15:00'),
      ],
    });
    mockApi.getRecentStudentAttempts.mockResolvedValue([]);
    await renderHome();
    expect(lems()).toHaveLength(1);
    const hint = document.querySelector('.sh-lem-hint');
    expect(poseOf(hint.querySelector('.lem-mascot'))).toBe('hurry');
    expect(hint.textContent).toContain('«Производная» — к уроку завтра.');
  });

  it('всё сдано — отдыхает вместо пустого «Сделать»', async () => {
    mockApi.getMyLessons.mockResolvedValue({
      groups: GROUPS,
      lessons: [
        lesson('l1', '2026-10-06T10:15:00', { items: [{ role: 'homework', due: 'next', kind: 'work', title: 'Производная', session_id: 's1' }] }),
        lesson('l2', '2026-10-09T10:15:00'),
      ],
    });
    mockApi.getRecentStudentAttempts.mockResolvedValue([
      attempt('a1', 's1', 'submitted', { submitted_at: at('2026-10-06T18:00:00'), score: 5, total: 10 }),
    ]);
    await renderHome();
    expect(screen.getByText('Всё сдано!')).toBeTruthy();
    expect(poseOf(document.querySelector('.sh-lem-hint .lem-mascot'))).toBe('tired');
    expect(lems()).toHaveLength(1);
  });

  it('свежие 10/10 — торжество в шапке один день, назавтра — обычное приветствие', async () => {
    mockApi.getMyLessons.mockResolvedValue({ groups: GROUPS, lessons: [] });
    mockApi.getRecentStudentAttempts.mockResolvedValue([
      attempt('a2', 's8', 'submitted', {
        expand: { session: { student_title: 'Степени' } }, score: 10, total: 10, submitted_at: at('2026-10-07T09:00:00'),
      }),
    ]);
    await renderHome();
    expect(poseOf(document.querySelector('.sh-head .lem-mascot'))).toBe('perfect');
    expect(screen.getByText('10/10 за «Степени» — без единой ошибки!')).toBeTruthy();
    expect(JSON.parse(localStorage.getItem('lemma-lem-cheer:st1'))).toEqual({ session: 's8', day: '2026-10-07' });

    cleanup();
    vi.setSystemTime(NOW.add(1, 'day').toDate());
    await renderHome();
    expect(poseOf(document.querySelector('.sh-head .lem-mascot'))).not.toBe('perfect');
    expect(screen.queryByText(/без единой ошибки/)).toBeNull();
  });

  it('каникулы по датам программы — особая поза в шапке', async () => {
    vi.setSystemTime(dayjs('2026-12-30T12:00:00').toDate());
    mockApi.getMyLessons.mockResolvedValue({ groups: GROUPS, lessons: [] });
    mockApi.getRecentStudentAttempts.mockResolvedValue([]);
    mockApi.getCurrentStudyProgram.mockResolvedValue({
      program: { id: 'p1', config: { startDate: '2026-12-29', endDate: '2027-01-11' } },
      campaign: { id: 'c1', template_config: { blocks: [] } },
    });
    mockApi.getProgramItems.mockResolvedValue([]);
    mockApi.getAttemptsBySessions.mockResolvedValue([]);
    await renderHome({ hasSummer: true });
    await act(async () => {});
    expect(poseOf(document.querySelector('.sh-head .lem-mascot'))).toBe('winter');
    expect(screen.getByText('Каникулы! Отдыхай и набирайся сил.')).toBeTruthy();
  });

  it('кампания без дат — каникулами не считается', async () => {
    mockApi.getMyLessons.mockResolvedValue({ groups: GROUPS, lessons: [] });
    mockApi.getRecentStudentAttempts.mockResolvedValue([]);
    mockApi.getCurrentStudyProgram.mockResolvedValue({
      program: { id: 'p1', config: {} }, campaign: { id: 'c1', template_config: { blocks: [] } },
    });
    mockApi.getProgramItems.mockResolvedValue([]);
    mockApi.getAttemptsBySessions.mockResolvedValue([]);
    await renderHome({ hasSummer: true });
    await act(async () => {});
    expect(poseOf(document.querySelector('.sh-head .lem-mascot'))).not.toBe('winter');
  });
});
