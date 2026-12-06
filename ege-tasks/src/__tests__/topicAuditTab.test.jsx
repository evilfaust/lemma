import { fireEvent, render, screen } from '@testing-library/react';
import { App } from 'antd';
import { expect, it, vi } from 'vitest';
import TopicAuditTab from '../components/bank/TopicAuditTab';

const api = vi.hoisted(() => ({ getTopicAudit: vi.fn() }));
vi.mock('../services/pocketbase', () => ({ api }));
vi.mock('../components/TaskEditModal', () => ({ default: () => null }));

async function pick(field, label) {
  fireEvent.mouseDown(screen.getByRole('combobox', { name: field }));
  fireEvent.click(await screen.findByText(label, { selector: '.ant-select-item-option-content' }));
}

it('начинает с контекста, фильтрует темы и сбрасывает проверку при смене контекста', async () => {
  api.getTopicAudit.mockResolvedValue({ checked: 1, items: [] });
  const topics = [
    { id: 'base', exam_type: 'ege_base', title: 'Вероятность' },
    { id: 'oge', exam_type: 'oge', title: 'Вероятность' },
    { id: 'none', title: 'Летнее ДЗ' },
    { id: 'archive', exam_type: 'ege_base', title: 'Архивная тема', archived: true },
  ];

  render(<App><TopicAuditTab topics={topics} subtopics={[{ id: 's', topic: 'base', name: 'Кости' }]} /></App>);
  const topic = screen.getByRole('combobox', { name: 'Тема для проверки' });
  const subtopic = screen.getByRole('combobox', { name: 'Подтема для проверки' });
  const scan = screen.getByRole('button', { name: 'Проверить разметку' });
  expect(topic).toBeDisabled();
  expect(scan).toBeDisabled();

  await pick('Контекст', 'ЕГЭ база');
  expect(topic).toBeEnabled();
  fireEvent.mouseDown(topic);
  expect(await screen.findAllByRole('option', { name: 'Вероятность' })).toHaveLength(1);
  expect(screen.queryByRole('option', { name: 'Летнее ДЗ' })).not.toBeInTheDocument();
  expect(screen.queryByRole('option', { name: 'Архивная тема' })).not.toBeInTheDocument();
  fireEvent.click(await screen.findByText('Вероятность', { selector: '.ant-select-item-option-content' }));
  await pick('Подтема для проверки', 'Кости');
  fireEvent.click(scan);
  expect(await screen.findByText('На этой странице подсказок нет')).toBeInTheDocument();
  expect(api.getTopicAudit).toHaveBeenCalledWith('base', 0, expect.objectContaining({ subtopicId: 's' }));

  await pick('Контекст', 'Без контекста');
  expect(scan).toBeDisabled();
  expect(subtopic).toBeDisabled();
  expect(screen.queryByText('На этой странице подсказок нет')).not.toBeInTheDocument();
  await pick('Тема для проверки', 'Летнее ДЗ');
  expect(scan).toBeEnabled();
});
