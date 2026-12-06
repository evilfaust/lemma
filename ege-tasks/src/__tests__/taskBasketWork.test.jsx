import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { App } from 'antd';
import { afterEach, describe, expect, it, vi } from 'vitest';
import SimilarTasksPanel from '../components/SimilarTasksPanel';
import TaskBasketBar from '../components/task-basket/TaskBasketBar';
import TaskBasketButton from '../components/task-basket/TaskBasketButton';
import useTaskBasket from '../hooks/useTaskBasket';
import { basketWorkVariants, groupBasketTasks, setBasketCell, suggestBasketRows } from '../utils/taskBasketWork';
import { api } from '../services/pocketbase';

const auth = vi.hoisted(() => ({ teacher: { id: 'basket-teacher' }, canEdit: true }));
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('../components/MathRenderer', () => ({ default: ({ text }) => <span>{text}</span> }));
vi.mock('../services/pocketbase', () => ({ api: { createWorkFromBasket: vi.fn() } }));

const source = { id: 'source', code: 'A-1' };
const similar = { id: 'similar', code: 'A-2', sourceId: source.id };
const spare = { id: 'spare', code: 'A-3', sourceId: source.id };

afterEach(() => vi.unstubAllGlobals());

describe('работа из подборки обычных задач', () => {
  it('сохраняет порядок групп, даёт поменять задачи местами и собирает плотный порядок', () => {
    const other = { id: 'other', code: 'B-1' };
    const groups = groupBasketTasks([source, other, similar, spare]);
    expect(groups).toEqual([[source, similar, spare], [other]]);
    const rows = suggestBasketRows(groups, 2);
    expect(rows).toEqual([['source', 'similar'], ['other', null]]);
    const swapped = setBasketCell(rows, 0, 0, 'similar');
    const moved = setBasketCell(swapped, 1, 1, 'source');
    expect(basketWorkVariants(moved, 2)).toEqual([
      { number: 1, tasks: [{ id: 'similar' }, { id: 'other' }] },
      { number: 2, tasks: [{ id: 'source' }] },
    ]);
  });

  it('собирает аналоги из панели, сохраняет черновик между переходами и убирает только использованные задачи', async () => {
    auth.teacher = { id: 'basket-flow' };
    localStorage.setItem('tasks.basket.v1.basket-flow', JSON.stringify([source, similar, spare]));
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ items: [{ task_id: 'new', code: 'A-4', pct: 82, statement: 'Условие' }] }),
    }));
    const opened = vi.fn();
    const { unmount } = render(
      <App>
        <TaskBasketButton task={source} />
        <SimilarTasksPanel taskId={source.id} allowBasket />
      </App>,
    );
    expect(screen.getByRole('button', { name: 'В подборке' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(await screen.findByRole('button', { name: 'В подборку: A-4' }));
    expect(screen.getByRole('button', { name: 'В подборке: A-4' })).toBeInTheDocument();
    const stored = () => JSON.parse(localStorage.getItem('tasks.basket.v1.basket-flow'));
    expect(stored().at(-1)).toEqual({ id: 'new', code: 'A-4', sourceId: source.id });
    unmount();

    api.createWorkFromBasket.mockRejectedValueOnce(new Error('Сеть')).mockResolvedValueOnce({ id: 'saved' });
    render(<App><TaskBasketBar topics={[]} onOpenWorkEditor={opened} /></App>);
    expect(screen.getByRole('button', { name: 'Подборка (4)' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Создать работу' }));
    const modal = await screen.findByRole('dialog', { name: 'Создать работу из подборки' });
    expect(within(modal).getByRole('columnheader', { name: 'Вариант 4' })).toBeInTheDocument();
    const count = within(modal).getByLabelText('Число вариантов');
    fireEvent.mouseDown(count);
    fireEvent.click(await screen.findByText('2', { selector: '.ant-select-item-option-content' }));
    expect(within(modal).getByText('В работе 2 из 4 задач')).toBeInTheDocument();
    fireEvent.change(within(modal).getByLabelText('Название работы'), { target: { value: 'Самостоятельная' } });
    const save = within(modal).getByRole('button', { name: 'Создать работу' });
    fireEvent.click(save);
    await screen.findByText('Не удалось создать работу');
    expect(stored()).toHaveLength(4);
    fireEvent.click(save);
    await waitFor(() => expect(opened).toHaveBeenCalledWith('saved'));
    expect(api.createWorkFromBasket.mock.calls[0]).toEqual(api.createWorkFromBasket.mock.calls[1]);
    expect(api.createWorkFromBasket.mock.calls[1][2]).toEqual([
      { number: 1, tasks: [{ id: source.id }] },
      { number: 2, tasks: [{ id: similar.id }] },
    ]);
    expect(stored()).toEqual([{ id: 'spare', code: 'A-3' }, { id: 'new', code: 'A-4' }]);
  });

  it('изолирует подборки двух учителей', () => {
    function Basket() {
      const basket = useTaskBasket();
      return <button onClick={() => basket.add([source])}>{basket.items.length}</button>;
    }
    auth.teacher = { id: 'basket-first' };
    const { rerender } = render(<Basket />);
    fireEvent.click(screen.getByRole('button', { name: '0' }));
    expect(screen.getByRole('button', { name: '1' })).toBeInTheDocument();
    act(() => { auth.teacher = { id: 'basket-second' }; rerender(<Basket />); });
    expect(screen.getByRole('button', { name: '0' })).toBeInTheDocument();
  });
});
