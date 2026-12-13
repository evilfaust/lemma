import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from 'antd';

const api = vi.hoisted(() => ({ saveStory: vi.fn(), manageStory: vi.fn(), getStoryMedia: vi.fn() }));
vi.mock('../shared/services/pocketbase', () => ({ api }));
vi.mock('../utils/stories', async importOriginal => ({
  ...(await importOriginal()),
  prepareStoryMedia: vi.fn(async file => ({ file, poster: new Blob(['p'], { type: 'image/jpeg' }), media_kind: 'image', duration: 0 })),
}));
import StoryEditor from '../components/workspace/stories/StoryEditor';

afterEach(() => { cleanup(); vi.clearAllMocks(); });

// Регрессия: после сохранения prepared = null, а preview ещё держал старый
// blob-адрес один рендер → «Cannot read properties of null (reading 'media_kind')».
describe('сохранение новой сторис с медиа', () => {
  it('после сохранения черновика редактор не падает и показывает сохранённое медиа', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:preview');
    URL.revokeObjectURL = vi.fn();
    api.getStoryMedia.mockResolvedValue('blob:saved');
    api.saveStory.mockResolvedValue({ id: 'new', revision: 1, state: 'draft', title: 'Круг', media: 'm.png', media_kind: 'image', expires_at: '2099-01-01T00:00:00Z', groups: [] });
    const onSaved = vi.fn();
    render(<App><StoryEditor initial={null} groups={[]} settings={{ enabled: false, groups: [] }} onClose={vi.fn()} onSaved={onSaved} /></App>);
    fireEvent.change(document.querySelector('input[maxlength="200"]'), { target: { value: 'Круг' } });
    const file = new File(['x'], 'circle.png', { type: 'image/png' });
    fireEvent.change(screen.getByLabelText('Фото или видео сторис'), { target: { files: [file] } });
    expect(await screen.findByAltText('Новая сторис')).toBeInTheDocument();
    fireEvent.change(document.querySelector('input[type="datetime-local"]'), { target: { value: '2099-01-01T12:00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить черновик' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(await screen.findByAltText('Предпросмотр сторис')).toBeInTheDocument();
    expect(screen.queryByAltText('Новая сторис')).not.toBeInTheDocument();
  });
});
