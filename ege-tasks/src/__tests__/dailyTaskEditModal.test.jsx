import { afterEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { App } from 'antd';
import TaskEditModal from '../components/TaskEditModal';
import { api } from '../services/pocketbase';
vi.mock('../contexts/AuthContext', async original => ({ ...await original(), useAuth: () => ({ canEdit: true, aiEnabled: false }) }));
afterEach(() => { vi.restoreAllMocks(); });

it('полный редактор локального снимка сохраняет формулу и ответ через callback и не предлагает банковские операции', async () => {
  const readImages = vi.spyOn(api, 'getTaskImages').mockResolvedValue({ condition: [], solution: [], criteria: [] });
  const bankSave = vi.spyOn(api, 'updateTask').mockResolvedValue({});
  const onSave = vi.fn().mockResolvedValue({}), onClose = vi.fn();
  render(<App><TaskEditModal visible localOnly task={{ id: 'task1', topic: 'topic1', subtopic: [], statement_md: 'Было', answer: '1', sdamgia_url: 'https://mathb-ege.sdamgia.ru/problem?id=1' }}
    allTopics={[{ id: 'topic1', title: 'Числа', exam_type: 'ege_base', ege_number: 1 }]} allTags={[]} allSubtopics={[]} allYears={[]} allSources={[]} onClose={onClose} onSave={onSave} /></App>);
  const dialog = await screen.findByRole('dialog'); const editor = within(dialog);
  expect(editor.getByText('Изменения сохранятся только в черновике домашнего теста.')).toBeVisible();
  expect(editor.queryByText('Изменения будут применены ко всем работам, где используется эта задача.')).not.toBeInTheDocument();
  expect(editor.queryByRole('button', { name: /В геометрию|Перепарсить с Решу ЕГЭ|Удалить$/ })).not.toBeInTheDocument();
  fireEvent.change(editor.getByPlaceholderText('Введите текст задания...'), { target: { value: 'Вычислите $\\frac{1}{2}$' } });
  fireEvent.change(editor.getByPlaceholderText('Введите ответ...'), { target: { value: '0,5' } });
  expect(dialog.querySelector('.katex')).toBeInTheDocument();
  fireEvent.click(editor.getByRole('button', { name: /Сохранить$/ }));
  await waitFor(() => expect(onSave).toHaveBeenCalledWith('task1', expect.objectContaining({ topic: 'topic1', statement_md: 'Вычислите $\\frac{1}{2}$', answer: '0,5' })));
  expect(bankSave).not.toHaveBeenCalled(); expect(onClose).toHaveBeenCalled(); expect(readImages).toHaveBeenCalled();
});
