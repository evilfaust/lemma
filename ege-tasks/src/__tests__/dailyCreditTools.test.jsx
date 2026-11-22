import { beforeEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { App } from 'antd';
const api = vi.hoisted(() => ({ getDailyCreditSources: vi.fn() }));
vi.mock('../shared/services/pocketbase', () => ({ api }));
import DailyCreditTools from '../components/workspace/daily-tests/DailyCreditTools';
beforeEach(() => { vi.resetAllMocks(); api.getDailyCreditSources.mockResolvedValue({ items: [{ kind: 'ordinary', id: 'source', title: 'Бумажная контрольная', score: 0, max_score: 21, exact: false }] }); });
it('требует явное подтверждение, сохраняет ноль и ссылку вместо копий ответов', async () => {
  const mutate = vi.fn(); render(<App><DailyCreditTools review={{ tools_enabled: true, assignment: { id: 'target', revision: 7, state: 'assigned', max_score: 21 } }} canEdit mutate={mutate} /></App>);
  fireEvent.click(screen.getByRole('button', { name: 'Зачесть другую работу' }));
  fireEvent.mouseDown(await screen.findByRole('combobox', { name: 'Выполнение для зачёта' }));
  fireEvent.click(await screen.findByText(/Бумажная контрольная · 0\/21/, { selector: '.ant-select-item-option-content' }));
  fireEvent.change(screen.getByRole('textbox', { name: 'Основание зачёта' }), { target: { value: 'Та же программа' } });
  const save = within(screen.getByRole('dialog')).getByRole('button', { name: 'Сохранить' }); expect(save).toBeDisabled();
  fireEvent.click(screen.getByRole('checkbox')); fireEvent.click(save);
  expect(mutate).toHaveBeenCalledWith('credit_attempt', expect.objectContaining({ id: 'target', revision: 7, source_kind: 'ordinary', source_id: 'source', score: 0, mode: 'score', confirmed: true, reason: 'Та же программа' }), expect.any(Function));
  expect(mutate.mock.calls[0][1]).not.toHaveProperty('responses');
});
it('для изменённого источника показывает необходимость пересмотра и отдельный отзыв', () => {
  render(<App><DailyCreditTools review={{ tools_enabled: true, assignment: { id: 'a', credit_kind: 'daily', needs_review: true, state: 'submitted' } }} canEdit mutate={vi.fn()} /></App>);
  expect(screen.getByText(/Источник зачёта изменился/)).toBeInTheDocument(); expect(screen.getByRole('button', { name: 'Отозвать зачёт' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Зачесть другую работу' })).not.toBeInTheDocument();
});
