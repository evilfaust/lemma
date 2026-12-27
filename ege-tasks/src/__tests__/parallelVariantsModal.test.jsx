import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from 'antd';
import { afterEach, expect, it, vi } from 'vitest';
import ParallelVariantsModal from '../components/worksheet/ParallelVariantsModal';

const api = vi.hoisted(() => ({
  getVariantFamiliesByTasks: vi.fn(),
  getRejectedParallels: vi.fn(),
  createWork: vi.fn(),
  getTask: vi.fn(),
  createVariant: vi.fn(),
  markVariantFamily: vi.fn(),
  markRejectedParallel: vi.fn(),
}));

vi.mock('../services/pocketbase', () => ({ api }));
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ canEdit: true }) }));
vi.mock('../contexts/ReferenceDataContext', () => ({ useReferenceData: () => ({}) }));
vi.mock('../components/TaskEditModal', () => ({ default: () => <input aria-label="Правка задачи" /> }));
vi.mock('../components/TaskSelectModal', () => ({ default: () => null }));
vi.mock('../components/worksheet/VectorIndexNote', () => ({ default: () => null }));
vi.mock('../components/MathRenderer', () => ({ default: ({ text }) => text }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

it('показывает кандидатов позиции и сохраняет выбранную задачу при повторном подборе', async () => {
  api.getRejectedParallels.mockResolvedValue({});
  api.getVariantFamiliesByTasks.mockResolvedValue([]);
  const base = [{ task_id: 'base-task', statement: 'Образец' }];
  const original = { task_id: 'old', statement: 'Предложенная задача' };
  const other = { task_id: 'other', statement: 'Другая параллель' };
  const chosen = { task_id: 'chosen', code: 'TEST-1', statement: 'Кандидат с полным условием', match: 'subtopic' };
  const next = { task_id: 'next', code: 'TEST-2', statement: 'Вторая замена', match: 'topic' };
  api.markRejectedParallel.mockResolvedValue({ id: 'family' });
  const fetch = vi.fn()
    .mockResolvedValueOnce({ ok: true, json: async () => ({ base, variants: [[original], [other]], locks_dropped: 0 }) })
    .mockResolvedValueOnce({ ok: true, json: async () => ({ source: base[0], candidates: [chosen] }) })
    .mockResolvedValueOnce({ ok: true, json: async () => ({
      base, variants: [[{ ...chosen, locked: true }], [{ ...other, statement: 'Новая параллель' }]], locks_dropped: 0,
    }) })
    .mockResolvedValueOnce({ ok: true, json: async () => ({ source: base[0], candidates: [next] }) });
  vi.stubGlobal('fetch', fetch);

  render(<App><ParallelVariantsModal open baseTasks={[{ id: 'base-task' }]} /></App>);

  const buttons = await screen.findAllByRole('button', { name: 'Подобрать замену' });
  fireEvent.click(buttons[0]);
  await screen.findByText('Кандидат с полным условием');
  expect(JSON.parse(fetch.mock.calls[1][1].body)).toMatchObject({
    candidate_position: 0, exclude_task_ids: ['base-task', 'old', 'other'],
  });
  fireEvent.click(screen.getByRole('button', { name: 'Выбрать и закрепить' }));
  expect(api.markRejectedParallel).not.toHaveBeenCalled();
  expect(await screen.findByRole('button', { name: 'Открепить задачу' })).toBeInTheDocument();

  fireEvent.click(screen.getByRole('radio', { name: 'Другой сюжет' }));
  fireEvent.click(screen.getByRole('button', { name: 'Подобрать комплект' }));
  await screen.findByText('Новая параллель');
  expect(JSON.parse(fetch.mock.calls[2][1].body)).toMatchObject({
    mode: 'different',
    locked_cells: [{ task_id: 'chosen', variant: 0, position: 0 }],
  });
  expect(screen.getByRole('button', { name: 'Открепить задачу' })).toBeInTheDocument();

  fireEvent.click(screen.getAllByRole('button', { name: 'Подобрать замену' })[1]);
  await screen.findByText('Вторая замена');
  fireEvent.click(screen.getByRole('checkbox', { name: /Запомнить текущую пару/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Выбрать и закрепить' }));
  expect(api.markRejectedParallel).toHaveBeenCalledWith('base-task', 'other');
});

it('учитывает историю в первом запросе и сохраняет только полный комплект с применёнными настройками', async () => {
  let finishHistory;
  api.getRejectedParallels.mockReturnValue(new Promise(resolve => { finishHistory = resolve; }));
  api.getVariantFamiliesByTasks.mockResolvedValue([{ label: 'Прошлый комплект', taskIds: ['previous'] }]);
  const base = [{ task_id: 'base-task', statement: 'Образец из банка' }];
  const complete = {
    base,
    variants: [[{ task_id: 'a', statement: 'Задание А' }], [{ task_id: 'b', statement: 'Задание Б' }]],
  };
  const fetch = vi.fn()
    .mockResolvedValueOnce({ ok: true, json: async () => ({ base, variants: [complete.variants[0], [{ missing: true }]] }) })
    .mockResolvedValue({ ok: true, json: async () => complete });
  vi.stubGlobal('fetch', fetch);
  api.createWork.mockResolvedValueOnce({ id: 'wa' }).mockResolvedValueOnce({ id: 'wb' });

  render(<App>
    <ParallelVariantsModal open baseTasks={[{ id: 'base-task' }]} excludeTaskIds={['other-variant']}
      baseWorkId="existing" baseTitle="Контрольная" />
  </App>);

  expect(fetch).not.toHaveBeenCalled();
  await act(async () => finishHistory({ 'base-task': ['rejected'] }));
  expect(JSON.parse(fetch.mock.calls[0][1].body)).toMatchObject({
    task_ids: ['base-task'],
    reject_pairs: { 'base-task': ['rejected'] },
    exclude_task_ids: ['other-variant', 'previous'],
  });

  const save = screen.getByRole('button', { name: /Создать работы/ });
  expect(save).toBeDisabled();
  expect(screen.getByText(/Пустых ячеек: 1/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Подобрать комплект' }));
  await screen.findByText('Задание Б');
  expect(save).toBeEnabled();

  fireEvent.click(screen.getByRole('checkbox', { name: 'Только совместимая структура' }));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Исключить совпадающие ответы с образцом' }));
  expect(save).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Подобрать комплект' }));
  await waitFor(() => expect(save).toBeEnabled());
  expect(JSON.parse(fetch.mock.calls[2][1].body)).toMatchObject({
    strict_structure: true, exclude_same_answer: true,
  });

  fireEvent.click(save);
  await screen.findByText(/Создано работ: 2\. Они доступны/);
  expect(api.createWork).toHaveBeenCalledTimes(2);
  expect(api.createVariant).toHaveBeenCalledWith({
    work: 'wb', number: 1, tasks: ['b'], order: [{ taskId: 'b', position: 0 }],
  });
  expect(api.markVariantFamily).toHaveBeenCalledWith(base, complete.variants, 'Контрольная');
});


it('возвращает полные параллели в ЕДТ и сохраняет исправленный первый вариант без записи работ', async () => {
  api.getRejectedParallels.mockResolvedValue({}); api.getVariantFamiliesByTasks.mockResolvedValue([]);
  const source = { id: 'base', topic: 'topic', statement_md: 'Исправленный учителем образец', answer: '7' };
  api.getTask.mockResolvedValue({ id: 'next', topic: 'topic', statement_md: 'Полное условие с таблицей |a|b|', answer: '9' });
  const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ base: [{ task_id: 'base', statement: 'Старое условие из банка' }], variants: [[{ task_id: 'next', statement: 'Краткий текст' }]] }) });
  vi.stubGlobal('fetch', fetch);
  const onApply = vi.fn();
  render(<App><ParallelVariantsModal open baseTasks={[source]} onApply={onApply} /></App>);
  await waitFor(() => expect(fetch).toHaveBeenCalled());
  const apply = await screen.findByRole('button', { name: /Применить варианты к ЕДТ/ });
  await waitFor(() => expect(apply).not.toBeDisabled());
  fireEvent.click(apply);
  await waitFor(() => expect(onApply).toHaveBeenCalledTimes(1));
  expect(onApply.mock.calls[0][0]).toEqual([{ number: 1, tasks: [source] }, { number: 2, tasks: [{ id: 'next', topic: 'topic', statement_md: 'Полное условие с таблицей |a|b|', answer: '9' }] }]);
  expect(api.createWork).not.toHaveBeenCalled(); expect(api.markVariantFamily).not.toHaveBeenCalled();
});

it('Esc в редакторе задачи не закрывает варианты под ним', async () => {
  api.getRejectedParallels.mockResolvedValue({});
  api.getVariantFamiliesByTasks.mockResolvedValue([]);
  api.getTask.mockResolvedValue({ id: 'base-task' });
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({
    base: [{ task_id: 'base-task', statement: 'Образец' }], variants: [[{ task_id: 'one', statement: 'Параллель' }]], locks_dropped: 0,
  }) }));
  const onClose = vi.fn();
  render(<App><ParallelVariantsModal open baseTasks={[{ id: 'base-task' }]} onClose={onClose} /></App>);
  await screen.findByText('Параллель');
  const escape = (target) => fireEvent.keyDown(target, { key: 'Escape', keyCode: 27 });
  fireEvent.click(document.querySelector('.anticon-edit').closest('button'));
  escape(await screen.findByLabelText('Правка задачи'));
  expect(onClose).not.toHaveBeenCalled();
});
