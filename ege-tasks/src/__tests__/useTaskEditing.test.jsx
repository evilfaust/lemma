import { afterEach, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useState } from 'react';
import { App } from 'antd';
import { useTaskEditing } from '../hooks/useTaskEditing';
import { api } from '../services/pocketbase';

const variants = [{ number: 1, tasks: [{ id: 'a' }, { id: 'b', size: 'L' }] }, { number: 2, tasks: [{ id: 'g', isDraft: true }, { id: 'c' }] }];
const setup = () => {
  const patch = vi.fn();
  const { result } = renderHook(() => {
    const [list, setList] = useState(variants);
    return { list, patch, ...useTaskEditing(list, setList, patch) };
  }, { wrapper: App });
  return result;
};
afterEach(() => vi.restoreAllMocks());

it('сосед — следующая задача, хотя бы и в другом варианте; задачи генератора пропускает', () => {
  const hook = setup();
  expect(hook.current.editNav()).toBeUndefined();
  act(() => hook.current.handleEditTask(variants[0].tasks[1]));
  expect(hook.current.editNav()).toMatchObject({ label: 'Вариант 1 · 2 из 2' });
  act(() => hook.current.editNav().next());
  expect(hook.current.taskToEdit.id).toBe('c');
  expect(hook.current.editNav().next).toBeNull();
  expect(hook.current.editNav(undefined, { drafts: true }).label).toBe('Вариант 2 · 2 из 2');
});

it('сохранение окно не закрывает: за ним может идти следующая задача', async () => {
  vi.spyOn(api, 'updateTask').mockResolvedValue({ id: 'a', answer: '5' });
  const hook = setup();
  act(() => hook.current.handleEditTask(variants[0].tasks[0]));
  await act(() => hook.current.handleSaveEdit('a', { answer: '5' }));
  expect(hook.current.editModalVisible).toBe(true);
  expect(hook.current.patch.mock.calls[0][0](variants)[0].tasks[0]).toEqual({ id: 'a', answer: '5' });
});

it('копия встаёт на место исходной правкой состава, оформление места остаётся', () => {
  const hook = setup();
  act(() => hook.current.handleEditTask(variants[0].tasks[1]));
  act(() => hook.current.handleCopied({ id: 'b2', code: 'Б1-002' }));
  expect(hook.current.list[0].tasks).toEqual([{ id: 'a' }, { id: 'b2', code: 'Б1-002', size: 'L' }]);
  expect(hook.current.patch).not.toHaveBeenCalled();
});
