import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App as AntApp } from 'antd';
import { MemoryRouter } from 'react-router-dom';

const api = vi.hoisted(() => ({
  getWork: vi.fn(),
  getVariantsByWork: vi.fn(),
  getVariantsByWorks: vi.fn(),
  getAttemptsCountByWork: vi.fn(),
  getSessionsByWork: vi.fn(),
  updateWork: vi.fn(),
  updateVariant: vi.fn(),
  createVariant: vi.fn(),
  deleteVariant: vi.fn(),
  createWork: vi.fn(),
}));

vi.mock('../services/pocketbase', () => ({ api }));
vi.mock('../contexts/ReferenceDataContext', () => ({ useReferenceData: () => ({ topics: [] }) }));
vi.mock('../components/WorkEditor', () => ({
  default: ({ work, onSave, setVariants, compositionDirty, hasAttempts }) => work && (
    <>
      <span>{compositionDirty ? 'Состав изменён' : 'Состав сохранён'}</span>
      <span>{hasAttempts ? 'Есть попытки' : 'Нет попыток'}</span>
      <button onClick={() => setVariants(prev => [...prev, { number: 2, tasks: [] }])}>Добавить вариант</button>
      <button onClick={() => setVariants(prev => prev.slice(0, 1))}>Отменить правку состава</button>
      <button onClick={() => onSave({ title: work.title, workClass: {
        groupId: 'group10', label: '10 БАЗА', grade: 10, color: 'violet',
      } })}>Сохранить группу</button>
      <button onClick={() => onSave({ title: work.title, workClass: {
        label: '7 класс · интенсив', color: 'rose',
      } })}>Сохранить метку</button>
    </>
  ),
}));

import WorkEditorPage from '../components/WorkEditorPage';

function renderEditor() {
  render(<AntApp><MemoryRouter><WorkEditorPage initialWorkId="work1" /></MemoryRouter></AntApp>);
}

describe('сохранение существующей работы', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.getWork.mockResolvedValue({ id: 'work1', title: 'Контрольная', class: 11, exam_level: 'base' });
    api.getVariantsByWork.mockResolvedValue([{ id: 'variant1', number: 1, tasks: [], expand: { tasks: [] } }]);
    api.getAttemptsCountByWork.mockResolvedValue(11);
    api.getSessionsByWork.mockResolvedValue([]);
    api.updateWork.mockImplementation(async (id, patch) => ({ id, title: 'Контрольная', ...patch }));
  });

  it('сохраняет группу и ручную метку в исходной работе с попытками без записи вариантов', async () => {
    renderEditor();
    await screen.findByText('Есть попытки');
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить группу' }));
    await waitFor(() => expect(api.updateWork).toHaveBeenCalledWith('work1', {
      class: 10,
      exam_level: 'school',
      class_marker: { groupId: 'group10', label: '10 БАЗА', grade: 10, color: 'violet' },
    }));

    fireEvent.click(screen.getByRole('button', { name: 'Сохранить метку' }));
    await waitFor(() => expect(api.updateWork).toHaveBeenLastCalledWith('work1', {
      class: 7,
      exam_level: 'school',
      class_marker: { label: '7 класс · интенсив', grade: 7, color: 'rose' },
    }));
    for (const call of [api.getVariantsByWorks, api.updateVariant, api.createVariant, api.deleteVariant, api.createWork]) {
      expect(call).not.toHaveBeenCalled();
    }
  });

  it('блокирует запись, если попытка появилась после открытия, и разрешает сохранить параметры после отмены правки состава', async () => {
    api.getAttemptsCountByWork.mockResolvedValueOnce(0);
    renderEditor();
    await screen.findByText('Нет попыток');
    fireEvent.click(screen.getByRole('button', { name: 'Добавить вариант' }));
    expect(screen.getByText('Состав изменён')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить группу' }));
    await screen.findByText('Есть попытки');
    expect(api.updateWork).not.toHaveBeenCalled();
    expect(api.getVariantsByWorks).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Отменить правку состава' }));
    expect(screen.getByText('Состав сохранён')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить группу' }));
    await waitFor(() => expect(api.updateWork).toHaveBeenCalledOnce());
    expect(api.getVariantsByWorks).not.toHaveBeenCalled();
  });
});
