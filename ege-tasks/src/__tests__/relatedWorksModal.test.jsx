import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import RelatedWorksModal from '../components/worksheet/RelatedWorksModal';

const api = vi.hoisted(() => ({
  getWorks: vi.fn(),
  getVariantsByWorks: vi.fn(),
  findRelatedWorks: vi.fn(),
}));
vi.mock('../services/pocketbase', () => ({ api }));
vi.mock('../components/task-basket/TaskBasketButton', () => ({ default: () => null }));

it('применяет фильтры источника и архива до загрузки вариантов кандидатов', async () => {
  api.getWorks.mockResolvedValue([
    { id: 'current', title: 'Текущая', class: 8, topic: 'a' },
    { id: 'archived', title: 'Из архива', class: 9, topic: 'a', archived: true },
  ]);
  api.getVariantsByWorks.mockImplementation(async ([id]) => id === 'base'
    ? [{ number: 1, tasks: ['one'] }, { number: 2, tasks: ['two', 'three'] }]
    : [{ work: id, number: 1, tasks: ['two'] }]);
  api.findRelatedWorks.mockResolvedValue([]);

  render(<RelatedWorksModal work={{ id: 'base', class: 8, topic: 'a' }} />);
  await screen.findByRole('button', { name: 'Сравнить · 1' });
  fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Вариант для сравнения' }));
  fireEvent.click(await screen.findByText('Вариант 2', { selector: '.ant-select-item-option-content' }));
  fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Архив' }));
  fireEvent.click(await screen.findByText('Только архив', { selector: '.ant-select-item-option-content' }));
  fireEvent.click(screen.getByRole('button', { name: 'Сравнить · 1' }));

  expect(await screen.findByText('Совпадений при выбранных фильтрах не найдено')).toBeInTheDocument();
  expect(api.getVariantsByWorks).toHaveBeenLastCalledWith(['archived'], expect.objectContaining({ strict: true }));
  expect(api.findRelatedWorks).toHaveBeenCalledWith(
    [{ number: 2, tasks: ['two', 'three'] }],
    [{ id: 'archived', variants: [{ number: 1, tasks: ['two'] }] }],
    expect.any(AbortSignal),
  );
});
