import { beforeEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from 'antd';
const api = vi.hoisted(() => ({ getDailyLibrary: vi.fn(), getDailyTests: vi.fn(), manageDailyTests: vi.fn() }));
vi.mock('../shared/services/pocketbase', () => ({ api }));
vi.mock('../components/MathRenderer', () => ({ default: ({ text }) => <div>{text}</div> }));
vi.mock('../components/worksheet/WorkPrintPreview', () => ({ default: ({ variants, loadStatementImages }) => <div>Печать {variants[0].tasks[0].statement_md} · {String(loadStatementImages)}</div> }));
import DailyLibraryTab from '../components/worksheet/DailyLibraryTab';
const work = { id: 'saved', title: 'Домашняя 1', folder: '11 А', exam_type: 'base', edition: 1, variants_count: 1 };
beforeEach(() => { vi.resetAllMocks(); api.getDailyLibrary.mockImplementation(id => Promise.resolve(id ? { work, file_token: 'token', snapshot: { variants: [{ number: 1, tasks: [{ key: '1', number: 1, statement_md: 'Условие из снимка', answer: '7' }] }] }, assignments: [], tests: [] } : { items: [work] })); });
it('открывает защищённый снимок и печатает через прежний движок без загрузки картинок банка', async () => {
  render(<App><DailyLibraryTab canEdit /></App>); fireEvent.click(await screen.findByRole('button', { name: 'Состав и результаты' }));
  expect(await screen.findByText('Условие из снимка')).toBeInTheDocument(); expect(screen.getByText('Эталон: 7')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Печать / PDF' })); expect(await screen.findByText('Печать Условие из снимка · false')).toBeInTheDocument();
});
it('поздний ответ не открывает заново закрытую карточку', async () => {
  let resolve; api.getDailyLibrary.mockImplementation(id => id ? new Promise(r => { resolve = r; }) : Promise.resolve({ items: [work] }));
  render(<App><DailyLibraryTab canEdit /></App>); fireEvent.click(await screen.findByRole('button', { name: 'Состав и результаты' }));
  fireEvent.click(screen.getByRole('button', { name: 'Закрыть', exact: true }));
  resolve({ work, snapshot: { variants: [] } }); await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
});
