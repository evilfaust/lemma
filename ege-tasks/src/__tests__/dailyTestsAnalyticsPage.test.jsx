import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from 'antd';
import dayjs from 'dayjs';
const api = vi.hoisted(() => ({ getDailyTestAnalytics: vi.fn() }));
vi.mock('../shared/services/pocketbase', () => ({ api }));
import DailyTestsAnalytics, { DailyTrendChart } from '../components/workspace/daily-tests/DailyTestsAnalytics';

const summary = { required: 2, submitted: 1, graded: 1, average_percent: 0, awaiting_review: 0, overdue: 1,
  on_time_due: 1, due: 2, scheduled: 0, exempt: 0, cancelled: 0, incomplete_results: 0, invalid_result_rows: 0, invalid_scores: 0 };
const comparison = { delta_pp: null, available_tests: 1, required_tests: 6 };
const report = {
  summary, comparison, students: [
    { id: 'alice', name: 'Анна', required: 1, submitted: 1, graded: 1, average_percent: 0, scheduled: 0, overdue: 0, comparison },
    { id: 'bob', name: 'Борис', required: 1, submitted: 0, graded: 0, average_percent: null, scheduled: 0, overdue: 1, comparison },
  ],
  timeline: [{ test: 't1', title: 'Понедельник', opens_at: '2026-11-16T05:00:00Z', average_percent: 0, graded: 1, required: 2, submitted: 1 }],
  questions: [{ number: 1, title: 'Уравнения', checked: 1, correct: 0, partial: 0, score: 0, max_score: 1, percent: 0 }],
  subtopics: [], repeated: [],
};
beforeEach(() => { api.getDailyTestAnalytics.mockReset(); });
const show = props => render(<App><DailyTestsAnalytics seriesId="series" {...props} /></App>);

describe('аналитика ЕДТ в интерфейсе', () => {
  it('показывает проверенный ноль и размер выборки, отправляет период и личный фильтр', async () => {
    api.getDailyTestAnalytics.mockResolvedValue(report);
    show({ period: [dayjs('2026-11-01'), dayjs('2026-11-30')] });
    await screen.findByText('Динамика результатов');
    expect(screen.getAllByText('0%').length).toBeGreaterThan(0);
    expect(screen.getByText(/средний результат · выборка: 1/)).toBeInTheDocument();
    expect(api.getDailyTestAnalytics).toHaveBeenCalledWith('series', { from: '2026-11-01', to: '2026-11-30', student: '' });
    fireEvent.click(screen.getByRole('button', { name: 'Анна' }));
    await waitFor(() => expect(api.getDailyTestAnalytics).toHaveBeenLastCalledWith('series', { from: '2026-11-01', to: '2026-11-30', student: 'alice' }));
  });
  it('не изображает сбой API как нулевые результаты или пустой класс', async () => {
    api.getDailyTestAnalytics.mockRejectedValue(new Error('Нет связи с сервером'));
    const { container } = show();
    await screen.findByText('Нет связи с сервером');
    expect(screen.queryByText('Нет проверенных результатов в этом периоде')).not.toBeInTheDocument();
    expect(container.querySelector('.edt-metrics')).toBeNull();
    expect(container.querySelector('svg[role="img"]')).toBeNull();
  });
  it('открывает исходное назначение из личной динамики', async () => {
    api.getDailyTestAnalytics.mockResolvedValue({ ...report, timeline: [{ ...report.timeline[0], assignment: 'assignment1' }] });
    const onOpenAssignment = vi.fn();
    show({ onOpenAssignment });
    fireEvent.click(await screen.findByRole('button', { name: 'Понедельник' }));
    expect(onOpenAssignment).toHaveBeenCalledWith('assignment1');
  });
  it('не показывает запоздавший ответ предыдущей серии после переключения', async () => {
    let oldResolve;
    api.getDailyTestAnalytics.mockImplementation(series => series === 'old' ? new Promise(resolve => { oldResolve = resolve; })
      : Promise.resolve({ ...report, students: [{ ...report.students[0], name: 'Ученица новой серии' }] }));
    const { rerender } = show({ seriesId: 'old' });
    rerender(<App><DailyTestsAnalytics seriesId="new" /></App>);
    await screen.findByRole('button', { name: 'Ученица новой серии' });
    await act(async () => { oldResolve({ ...report, students: [{ ...report.students[0], name: 'Ученик старой серии' }] }); });
    expect(screen.queryByRole('button', { name: 'Ученик старой серии' })).not.toBeInTheDocument();
  });
});

describe('график ЕДТ', () => {
  it('рисует ноль как точку, а отсутствие результата оставляет разрывом', () => {
    const { container } = render(<DailyTrendChart points={[
      { test: 'a', title: 'Ноль', opens_at: '2026-11-16T05:00:00Z', average_percent: 0, graded: 1 },
      { test: 'b', title: 'Не сдано', opens_at: '2026-11-18T05:00:00Z', average_percent: null, graded: 0 },
      { test: 'c', title: 'Сто', opens_at: '2026-11-20T05:00:00Z', average_percent: 100, graded: 1 },
    ]} />);
    expect(screen.getByRole('img', { name: 'Динамика результата по датам домашних тестов' })).toBeInTheDocument();
    expect(container.querySelectorAll('circle')).toHaveLength(2);
    expect(container.querySelector('path').getAttribute('d')).not.toContain('L');
    expect(container.querySelectorAll('circle')[0].getAttribute('cy')).toBe('174');
  });
});
