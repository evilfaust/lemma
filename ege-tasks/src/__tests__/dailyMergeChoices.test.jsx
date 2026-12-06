import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import DailyMergeChoices from '../components/students/DailyMergeChoices';

describe('разрешение пересекающихся назначений', () => {
  const conflicts = [{ test: 'test', title: 'ЕДТ 1', from: { id: 'from', state: 'submitted', grading_state: 'graded', score: 0, max_score: 21 },
    to: { id: 'to', state: 'submitted', grading_state: 'awaiting_review' } }];
  it('требует явного выбора, различает проверенный ноль и ожидание проверки', async () => {
    const onChange = vi.fn();
    render(<DailyMergeChoices conflicts={conflicts} choices={{}} onChange={onChange} />);
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Зачётная попытка ЕДТ 1' }));
    expect(await screen.findByText('Удаляемый аккаунт: 0/21', { selector: '.ant-select-item-option-content' })).toBeInTheDocument();
    fireEvent.click(screen.getByText('Основной аккаунт: ожидает проверки', { selector: '.ant-select-item-option-content' }));
    expect(onChange).toHaveBeenCalledWith({ test: 'to' });
  });
});
