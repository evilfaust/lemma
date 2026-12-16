// Сторис с заданием: интерфейс не должен закрывать само задание.
// Компактный низ, «Рассмотреть задание» (удержание / кнопка) и «Целиком» без перекрытия.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { App } from 'antd';

const api = vi.hoisted(() => ({ getStoryMedia: vi.fn(), submitStory: vi.fn(), saveStory: vi.fn() }));
vi.mock('../shared/services/pocketbase', () => ({ api }));
vi.mock('../services/pocketbase', () => ({ api }));
vi.mock('../student/pwa/useAppUpdate', () => ({ useBlockAppReload: vi.fn() }));
import StudentStoryViewer from '../components/stories/StudentStoryViewer';
import StoryEditor from '../components/workspace/stories/StoryEditor';

const story = { id: 'story0000000001', state: 'published', title: 'Найди x', caption: 'Задачи от китайца', teacher_name: 'Олег', media: 'task.png', media_kind: 'image',
  expires_at: '2099-01-01T00:00:00Z', answer_enabled: true, solution_enabled: true, points: 10, award_mode: 'either', submissions: [] };
const css = () => readFileSync('src/components/stories/studentStories.css', 'utf8');
const viewer = () => document.querySelector('.student-story-viewer');

beforeEach(() => {
  vi.resetAllMocks();
  api.getStoryMedia.mockResolvedValue(new Blob(['image'], { type: 'image/png' }));
  vi.stubGlobal('URL', class extends URL { static createObjectURL = vi.fn(() => 'blob:story'); static revokeObjectURL = vi.fn(); });
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('компактный низ сторис', () => {
  it('статус отправки стоит в одной строке с баллами, звук — в шапке', async () => {
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(); vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
    render(<StudentStoryViewer stories={[{ ...story, media_kind: 'video', media: 'task.mp4', sound_enabled: true, submissions: [{ kind: 'answer', status: 'correct', attempts: 1, revision: 1 }] }]} onClose={vi.fn()} onRefresh={vi.fn()} />);
    await waitFor(() => expect(document.querySelector('video')).toBeInTheDocument());
    const status = screen.getByText('Ответ: Верно');
    expect(status.closest('.ssv-meta')).toContainElement(document.querySelector('.ssv-reward'));
    expect(screen.getByRole('button', { name: 'Включить звук' }).closest('.ssv-header')).not.toBeNull();
    expect(document.querySelector('.ssv-extra-actions')).toBeNull();
  });
  it('подпись — одной строкой, кнопки ниже прежних, затемнение короче', () => {
    const style = css();
    expect(style).toMatch(/\.ssv-caption p \{[^}]*white-space:nowrap;/);
    expect(style).toMatch(/\.ssv-footer \{[^}]*max-height:45%;/);
    expect(style).toMatch(/\.ssv-answer-actions button \{[^}]*min-height:44px;/);
  });
});

describe('«Рассмотреть задание»', () => {
  it('удержание пальца прячет подписи, а отпущенный палец не листает', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const onClose = vi.fn();
    render(<StudentStoryViewer stories={[story]} onClose={onClose} onRefresh={vi.fn()} />);
    const next = screen.getByRole('button', { name: 'Следующая сторис' });
    fireEvent.pointerDown(next, { button: 0 });
    await act(async () => { vi.advanceTimersByTime(300); });
    expect(viewer()).toHaveClass('is-peek');
    fireEvent.pointerUp(next);
    expect(viewer()).not.toHaveClass('is-peek');
    fireEvent.click(next);
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(next);
    expect(onClose).toHaveBeenCalledOnce();
  });
  it('короткий тап по-прежнему листает', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const onClose = vi.fn();
    render(<StudentStoryViewer stories={[story]} onClose={onClose} onRefresh={vi.fn()} />);
    const next = screen.getByRole('button', { name: 'Следующая сторис' });
    fireEvent.pointerDown(next, { button: 0 });
    await act(async () => { vi.advanceTimersByTime(100); });
    fireEvent.pointerUp(next); fireEvent.click(next);
    expect(viewer()).not.toHaveClass('is-peek');
    expect(onClose).toHaveBeenCalledOnce();
  });
  it('видео замирает, пока палец на экране', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
    const pause = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
    render(<StudentStoryViewer stories={[{ ...story, media_kind: 'video', media: 'task.mp4' }]} onClose={vi.fn()} onRefresh={vi.fn()} />);
    await waitFor(() => expect(document.querySelector('video')).toBeInTheDocument());
    pause.mockClear();
    fireEvent.pointerDown(document.querySelector('.ssv-media'), { button: 0 });
    await act(async () => { vi.advanceTimersByTime(300); });
    expect(pause).toHaveBeenCalled();
  });
  it('кнопка с глазом прячет подписи до тапа по кадру, Escape не закрывает сторис', () => {
    const onClose = vi.fn();
    render(<StudentStoryViewer stories={[story]} onClose={onClose} onRefresh={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Рассмотреть задание' }));
    expect(viewer()).toHaveClass('is-peek');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(viewer()).not.toHaveClass('is-peek');
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Рассмотреть задание' }));
    fireEvent.click(screen.getByRole('button', { name: 'Следующая сторис' }));
    expect(viewer()).not.toHaveClass('is-peek');
    expect(onClose).not.toHaveBeenCalled();
  });
  it('скрытые шапка и низ уходят и из фокуса (visibility)', () => {
    expect(css()).toMatch(/\.is-peek \.ssv-header,[^{]*\{[^}]*visibility:hidden;/);
  });
});

describe('«Целиком» без перекрытия', () => {
  it('кадр в режиме contain стоит между шапкой и низом', async () => {
    render(<StudentStoryViewer stories={[{ ...story, media_layout: { fit: 'contain', scale: 1, x: 50, y: 50 } }]} onClose={vi.fn()} onRefresh={vi.fn()} />);
    await screen.findByRole('img', { name: 'Задачи от китайца' });
    expect(viewer()).toHaveClass('ssv--framed');
    const style = css();
    expect(style).toMatch(/\.ssv--framed \.ssv-media \{[^}]*flex:1;/);
    expect(style).toMatch(/\.ssv--framed \.ssv-header,\.ssv--framed \.ssv-footer \{[^}]*position:relative;/);
  });
  it('«Заполнить экран» остаётся полноэкранным с наложенными подписями', async () => {
    render(<StudentStoryViewer stories={[story]} onClose={vi.fn()} onRefresh={vi.fn()} />);
    await screen.findByRole('img', { name: 'Задачи от китайца' });
    expect(viewer()).not.toHaveClass('ssv--framed');
  });
  it('превью учителя показывает «Целиком» между полосами и подсказку про светлую часть', () => {
    const initial = { ...story, revision: 1, groups: [], media_layout: { fit: 'cover', scale: 1, x: 50, y: 50 } };
    render(<App><StoryEditor initial={initial} groups={[]} settings={{ enabled: false, groups: [] }} onClose={vi.fn()} onSaved={vi.fn()} /></App>);
    expect(screen.getByText(/Держите задание в светлой части/)).toBeInTheDocument();
    expect(document.querySelector('.stories-preview-media--framed')).toBeNull();
    fireEvent.click(screen.getByText('Целиком'));
    expect(document.querySelector('.stories-preview-media--framed')).not.toBeNull();
    expect(screen.getByText(/кадр целиком между шапкой и кнопками/)).toBeInTheDocument();
  });
});
