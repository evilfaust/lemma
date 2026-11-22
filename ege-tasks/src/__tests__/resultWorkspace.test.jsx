import { beforeEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
const api = vi.hoisted(() => ({ getRelatedResults: vi.fn() }));
vi.mock('../shared/services/pocketbase', () => ({ api }));
vi.mock('../components/worksheet/TeacherResultsDashboard', () => ({ default: () => <div>Исходный экран проверки</div> }));
vi.mock('../components/results/RelatedResultsTable', () => ({ default: ({ rows }) => <div>Строк: {rows.length}</div> }));
import ResultWorkspace from '../components/results/ResultWorkspace';
beforeEach(() => { vi.resetAllMocks(); });
it('сохраняет прежний экран и загружает общий просмотр только по действию', async () => {
  api.getRelatedResults.mockResolvedValue({ source: { title: 'Работа' }, results: [{ id: 'a' }] });
  render(<ResultWorkspace sessionId="s" />);expect(screen.getByText('Исходный экран проверки')).toBeInTheDocument();expect(api.getRelatedResults).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Все связанные выдачи и домашние тесты' }));expect(await screen.findByText('Строк: 1')).toBeInTheDocument();expect(api.getRelatedResults).toHaveBeenCalledWith('session', 's');
});
it('ошибка адаптера не выглядит отсутствием результатов', async () => {
  api.getRelatedResults.mockRejectedValue(new Error('Нет связи'));
  render(<ResultWorkspace sessionId="s" />);fireEvent.click(screen.getByRole('button', { name: 'Все связанные выдачи и домашние тесты' }));
  expect(await screen.findByText('Нет связи')).toBeInTheDocument();expect(screen.queryByText('Строк: 0')).not.toBeInTheDocument();
});
