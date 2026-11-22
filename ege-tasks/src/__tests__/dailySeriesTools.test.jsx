import { beforeEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { App } from 'antd';
const api = vi.hoisted(() => ({ getDailyHistoryPlan: vi.fn(), getRelatedResults: vi.fn() }));
vi.mock('../shared/services/pocketbase', () => ({ api }));
vi.mock('../components/results/RelatedResultsTable', () => ({ default: () => <div>Общие результаты</div> }));
import DailySeriesTools from '../components/workspace/daily-tests/DailySeriesTools';
const series = { id: 's', title: 'Серия', tool_settings: { manual: true, attempts: true, credits: true } };
beforeEach(() => { vi.resetAllMocks();api.getDailyHistoryPlan.mockResolvedValue({ summary: { ready: 1, captured: 0, none: 0, conflict: 1 }, items: [{ id: 'a', student_name: 'Готовая запись', state: 'submitted', score: 0, max_score: 21, files: 0, decision: 'ready', reason: 'Можно перенести', fingerprint: 'a'.repeat(64) }, { id: 'b', student_name: 'Неоднозначная запись', state: 'assigned', decision: 'conflict', reason: 'Нужна проверка', fingerprint: 'b'.repeat(64) }] }); });
it('переносит только выбранные однозначные записи после просмотра и подтверждения', async () => {
  const mutate = vi.fn();render(<App><DailySeriesTools series={series} canEdit mutate={mutate} /></App>);
  expect(api.getDailyHistoryPlan).not.toHaveBeenCalled();fireEvent.click(screen.getByRole('button', { name: 'Проверить историю прежних попыток' }));
  await screen.findByText('Неоднозначная запись');const save = screen.getByRole('button', { name: 'Сохранить историю выбранных записей' });expect(save).toBeDisabled();
  fireEvent.change(screen.getByRole('textbox', { name: 'Основание переноса истории' }), { target: { value: 'Проверено' } });
  fireEvent.click(screen.getByRole('checkbox', { name: 'Подтверждаю перенос выбранных однозначных записей по этому предварительному отчёту' }));fireEvent.click(save);fireEvent.click(save);
  expect(mutate.mock.calls[0][1]).toMatchObject({ series: 's', confirmed: true, items: [{ id: 'a', fingerprint: 'a'.repeat(64) }] });
  expect(mutate.mock.calls[0][1].request_id).toBe(mutate.mock.calls[1][1].request_id);
});
it('настройки операций независимы и содержат прочитанную версию для защиты от затирания', async () => {
  const mutate = vi.fn();render(<App><DailySeriesTools series={series} canEdit mutate={mutate} /></App>);
  fireEvent.click(screen.getByRole('button', { name: 'Настроить инструменты результатов' }));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Зачёт другой работы' }));
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Сохранить настройки' }));
  expect(mutate).toHaveBeenCalledWith('series_tool_settings', { id: 's', settings: { manual: true, attempts: true, credits: false }, expected_settings: series.tool_settings }, expect.any(Function));
});
it('viewer читает отчёт без команды переноса', async () => {
  render(<App><DailySeriesTools series={series} canEdit={false} mutate={vi.fn()} /></App>);
  fireEvent.click(screen.getByRole('button', { name: 'Проверить историю прежних попыток' }));await screen.findByText('Готовая запись');
  expect(screen.queryByRole('button', { name: 'Сохранить историю выбранных записей' })).not.toBeInTheDocument();
});
