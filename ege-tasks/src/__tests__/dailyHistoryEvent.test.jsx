import { expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
const api = vi.hoisted(() => ({ getDailyHistoryEvent: vi.fn() }));
vi.mock('../shared/services/pocketbase', () => ({ api }));
import DailyHistoryEvent from '../components/workspace/daily-tests/DailyHistoryEvent';
it('показывает автора и прежний ответ без повторной проверки или записи', async () => {
  api.getDailyHistoryEvent.mockResolvedValue({ event: { actor_name: 'Учитель', reason: 'Опечатка', at: '2026-11-22T09:00:00Z' }, before: { state: 'submitted', grading_state: 'graded', score: 0, max_score: 21, responses: { 1: '17' }, results: [{ key: '1', score: 0 }] }, after: { state: 'submitted', grading_state: 'graded', score: 1, max_score: 21, responses: { 1: '12' }, results: [{ key: '1', score: 1 }] } });
  render(<DailyHistoryEvent id="e" tasks={[{ key: '1', number: 1 }]} onClose={vi.fn()} />);
  expect(await screen.findByText('17')).toBeInTheDocument();expect(screen.getByText('12')).toBeInTheDocument();expect(screen.getByText(/Учитель · Опечатка/)).toBeInTheDocument();
  expect(api.getDailyHistoryEvent).toHaveBeenCalledWith('e');expect(screen.queryByRole('button', { name: 'Сохранить' })).not.toBeInTheDocument();
});
