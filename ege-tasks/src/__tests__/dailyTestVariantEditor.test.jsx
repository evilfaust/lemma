import { beforeEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from 'antd';
const api = vi.hoisted(() => ({ manageDailyTests: vi.fn(), getTaskImageUrl: vi.fn() }));
vi.mock('../shared/services/pocketbase', () => ({ api }));
vi.mock('../components/EgeVariantGenerator', () => ({ default: ({ draftSession }) => <button disabled={draftSession.saving} onClick={() => draftSession.onSave(draftSession.variants)}>Сохранить редактор</button> }));
import DailyTestVariantEditor from '../components/workspace/daily-tests/DailyTestVariantEditor';

beforeEach(() => { vi.resetAllMocks(); });
const data = { test: { id: 'test' }, snapshot: { content_revision: 3, variants: [{ number: 1, tasks: [{ key: '1', source_task: 'source', topic: 'topic', answer: '42', statement_md: 'Исправленное условие' }] }] } };
it('сохраняет состав с версией снимка и завершает редактирование только после ответа сервера', async () => {
  const onSaved = vi.fn(); let finish;
  api.manageDailyTests.mockReturnValue(new Promise(resolve => { finish = resolve; }));
  render(<App><DailyTestVariantEditor data={data} onSaved={onSaved} /></App>);
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить редактор' }));
  expect(api.manageDailyTests.mock.calls[0]).toMatchObject(['save_draft_content', { id: 'test', expected_revision: 3, variants: [{ number: 1, tasks: [{ source_task: 'source', statement_md: 'Исправленное условие' }] }] }]);
  expect(onSaved).not.toHaveBeenCalled();
  finish({}); await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
});
it('при конфликте или ошибке оставляет редактор и показывает причину', async () => {
  api.manageDailyTests.mockRejectedValue(new Error('Вариант уже изменён в другом окне'));
  const onSaved = vi.fn(); render(<App><DailyTestVariantEditor data={data} onSaved={onSaved} /></App>);
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить редактор' }));
  expect(await screen.findByText('Вариант уже изменён в другом окне')).toBeInTheDocument();
  expect(onSaved).not.toHaveBeenCalled(); expect(screen.getByRole('button', { name: 'Сохранить редактор' })).toBeEnabled();
});
