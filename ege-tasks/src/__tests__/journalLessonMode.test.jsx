import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from 'antd';
import JournalColumnModal from '../components/workspace/journal/JournalColumnModal';

describe('ручной и автоматический режим связи колонки с уроком', () => {
  it.each([false, true])('сохранение настроек: ручное снятие связи = %s', async clear => {
    const onSave = vi.fn();
    const { baseElement } = render(<App><JournalColumnModal open column={{
      key: 'w:w1', title: 'Устный счёт', source: 'work', online: true, virtual: true,
      lessonId: 'L1', lessonMode: 'auto', day: '2026-11-23',
    }} lessons={[{ id: 'L1', title: 'Урок математики', date_plan: '2026-11-23T16:00:00', status: 'done' }]}
      onSave={onSave} /></App>);
    await screen.findByDisplayValue('Устный счёт');
    if (clear) fireEvent.mouseDown(baseElement.querySelector('.ant-select-clear'));
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0]).toMatchObject({
      lesson: clear ? '' : 'L1', ref: { journalLessonMode: clear ? 'manual' : 'auto' },
    });
  });
});
