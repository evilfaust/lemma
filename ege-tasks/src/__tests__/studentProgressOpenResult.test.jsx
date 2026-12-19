import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import StudentProgressPage from '../components/student/StudentProgressPage';
import { resultPagePath } from '../utils/studentResultLink';

// «История» в «Прогрессе» открывает тот же экран результата, что и
// «Последние результаты» на главной: /student/<выдача>.
const api = vi.hoisted(() => ({ getAuthStudent: vi.fn(), getAttemptsByStudentAllWithWorks: vi.fn(),
  getAttemptAnswers: vi.fn(), getVariant: vi.fn() }));
vi.mock('../services/pocketbase', () => ({ api }));
vi.mock('../components/MathRenderer', () => ({ default: ({ text }) => <span>{text}</span> }));

const session = { id: 's1', work: 'w1', created: '2026-12-03T09:00:00Z', expand: { work: { id: 'w1', title: 'Логарифмы' } } };
const attempt = { id: 'a1', student: 'st1', variant: 'v1', session: 's1', created: '2026-12-03T09:00:00Z',
  submitted_at: '2026-12-03T09:05:00Z', status: 'submitted', score: 3, total: 11, expand: { session } };

let assign;
beforeEach(() => {
  vi.clearAllMocks(); localStorage.clear();
  api.getAuthStudent.mockReturnValue({ id: 'st1' });
  api.getAttemptsByStudentAllWithWorks.mockResolvedValue([attempt]);
  assign = vi.fn();
  vi.stubGlobal('location', { ...window.location, assign });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('История прогресса → экран результата', () => {
  it('клик по работе ведёт на страницу выдачи, а не в разбор на месте', async () => {
    render(<StudentProgressPage />);
    fireEvent.click(await screen.findByText('Логарифмы'));
    expect(assign).toHaveBeenCalledWith('/student/s1');
    expect(api.getAttemptAnswers).not.toHaveBeenCalled();
  });
  it('Enter на строке делает то же', async () => {
    render(<StudentProgressPage />);
    const row = (await screen.findByText('Логарифмы')).closest('.sp-history-item');
    fireEvent.keyDown(row, { key: 'Enter' });
    expect(assign).toHaveBeenCalledWith('/student/s1');
  });
});

describe('resultPagePath — адрес экрана результата', () => {
  it('выдача строкой, из expand или её нет', () => {
    expect(resultPagePath({ session: 's1' })).toBe('/student/s1');
    expect(resultPagePath({ session: '', expand: { session: { id: 's2' } } })).toBe('/student/s2');
    expect(resultPagePath({ id: 'a1' })).toBeNull();
    expect(resultPagePath(null)).toBeNull();
  });
});
