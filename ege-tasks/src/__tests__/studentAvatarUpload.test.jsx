import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { App } from 'antd';
import { avatarCrop, createStudentAvatar, isStudentAvatarSource } from '../utils/studentAvatarImage';
import { isStudentImage } from '../utils/studentAvatar';

const api = vi.hoisted(() => ({ updateOwnStudentAvatar: vi.fn() }));
vi.mock('../shared/services/pocketbase', () => ({ api }));
vi.mock('../student/pwa/useAppUpdate', () => ({ useBlockAppReload: vi.fn() }));
vi.mock('../components/students/StudentAvatar', () => ({ default: () => <span>Фото</span> }));
import StudentAvatarModal from '../components/student/StudentAvatarModal';

const student = { id: 'me', avatar: 'old.jpg' };
const file = (size = 5, type = 'image/jpeg') => new File([new Uint8Array(size)], 'photo.jpg', { type });
const callbacks = () => ({ onClose: vi.fn(), onSaved: vi.fn() });
const select = (photo) => fireEvent.change(document.querySelector('input[type=file]'), { target: { files: [photo] } });

describe('большое исходное фото и серверный лимит', () => {
  it('принимает до 10 МБ включительно только в разрешённых форматах', () => {
    for (const type of ['image/jpeg', 'image/png', 'image/webp']) {
      expect(isStudentAvatarSource({ type, size: 10 * 1024 * 1024 })).toBe(true);
      expect(isStudentAvatarSource({ type, size: 10 * 1024 * 1024 + 1 })).toBe(false);
    }
    expect(isStudentAvatarSource({ type: 'image/svg+xml', size: 100 })).toBe(false);
    expect(isStudentAvatarSource({ type: 'image/heic', size: 100 })).toBe(false);
    expect(isStudentImage({ type: 'image/jpeg', size: 3 * 1024 * 1024 })).toBe(false);
  });

  it('совмещает кадр с краями портретного и горизонтального фото без пустых полей', () => {
    expect(avatarCrop(4000, 3000)).toEqual({ sx: 500, sy: 0, side: 3000 });
    expect(avatarCrop(4000, 3000, 2, 100, 0)).toEqual({ sx: 2500, sy: 0, side: 1500 });
    expect(avatarCrop(3000, 4000, 1, 0, 100)).toEqual({ sx: 0, sy: 1000, side: 3000 });
  });
});

describe('подготовка и сохранение аватара', () => {
  let drawImage, toBlob, decodeError;
  beforeEach(() => {
    decodeError = false;
    api.updateOwnStudentAvatar.mockReset().mockResolvedValue({ ...student, avatar: 'new.jpg' });
    vi.stubGlobal('URL', class extends URL {
      static createObjectURL = vi.fn(() => 'blob:source');
      static revokeObjectURL = vi.fn();
    });
    vi.stubGlobal('Image', class {
      naturalWidth = 4000;
      naturalHeight = 3000;
      set src(value) { queueMicrotask(() => decodeError ? this.onerror() : this.onload()); }
    });
    drawImage = vi.fn();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage, fillRect: vi.fn() });
    toBlob = vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (callback) {
      expect(this.width).toBeLessThanOrEqual(1024);
      expect(this.height).toBe(this.width);
      callback(new Blob(['encoded'], { type: 'image/jpeg' }));
    });
  });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it('отправляет обработанный JPEG вместо исходника больше 2 МБ', async () => {
    const cb = callbacks();
    render(<App><StudentAvatarModal student={student} {...cb} /></App>);
    const original = file(5 * 1024 * 1024);
    select(original);
    const dialog = (await screen.findByText('Выбери кадр')).closest('[role="dialog"]');
    const apply = within(dialog).getByRole('button', { name: 'Применить' });
    await waitFor(() => expect(apply).toBeEnabled());
    expect(screen.getByRole('button', { name: 'Сохранить' })).toBeDisabled();
    fireEvent.click(apply);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Сохранить' })).toBeEnabled());
    expect(api.updateOwnStudentAvatar).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));
    await waitFor(() => expect(cb.onSaved).toHaveBeenCalledWith({ ...student, avatar: 'new.jpg' }));
    const uploaded = api.updateOwnStudentAvatar.mock.calls[0][0];
    expect(uploaded).not.toBe(original);
    expect(uploaded.name).toBe('avatar.jpg');
    expect(uploaded.type).toBe('image/jpeg');
    expect(isStudentImage(uploaded)).toBe(true);
    expect(drawImage.mock.calls[0].slice(1)).toEqual([500, 0, 3000, 3000, 0, 0, 1024, 1024]);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:source');
    expect(cb.onClose).toHaveBeenCalledOnce();
  });

  it('отмена кадрирования сохраняет выбор удаления прежнего фото', async () => {
    render(<App><StudentAvatarModal student={student} {...callbacks()} /></App>);
    fireEvent.click(screen.getByRole('button', { name: 'Убрать фото' }));
    select(file());
    const dialog = (await screen.findByText('Выбери кадр')).closest('[role="dialog"]');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Отмена' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Сохранить' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));
    await waitFor(() => expect(api.updateOwnStudentAvatar).toHaveBeenCalledWith(''));
    expect(toBlob).not.toHaveBeenCalled();
  });

  it('сохраняет выбранное приближение и смещение, после ошибки API позволяет повторить', async () => {
    api.updateOwnStudentAvatar.mockRejectedValueOnce(new Error('offline'));
    const cb = callbacks();
    render(<App><StudentAvatarModal student={student} {...cb} /></App>);
    select(file());
    const zoom = await screen.findByRole('slider', { name: 'Приближение' });
    fireEvent.keyDown(zoom, { key: 'End', keyCode: 35 });
    fireEvent.keyDown(screen.getByRole('slider', { name: 'По горизонтали' }), { key: 'End', keyCode: 35 });
    fireEvent.keyDown(screen.getByRole('slider', { name: 'По вертикали' }), { key: 'Home', keyCode: 36 });
    fireEvent.click(screen.getByRole('button', { name: 'Применить' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Сохранить' })).toBeEnabled());
    expect(drawImage.mock.calls[0].slice(1)).toEqual([3000, 0, 1000, 1000, 0, 0, 1000, 1000]);
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));
    await screen.findByText('Не удалось сохранить аватар. Попробуй ещё раз.');
    expect(cb.onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));
    await waitFor(() => expect(cb.onSaved).toHaveBeenCalledOnce());
    expect(api.updateOwnStudentAvatar).toHaveBeenCalledTimes(2);
  });

  it('отклоняет слишком большой исходник до декодирования', async () => {
    render(<App><StudentAvatarModal student={student} {...callbacks()} /></App>);
    select(file(10 * 1024 * 1024 + 1));
    await screen.findByText('Выбери изображение: JPG, PNG или WebP до 10 МБ');
    expect(URL.createObjectURL).not.toHaveBeenCalled();
    expect(api.updateOwnStudentAvatar).not.toHaveBeenCalled();
  });

  it('не даёт сохранить повреждённое изображение', async () => {
    decodeError = true;
    render(<App><StudentAvatarModal student={student} {...callbacks()} /></App>);
    select(file());
    await screen.findByText('Не удалось открыть фото. Выбери другое изображение.');
    expect(screen.getByRole('button', { name: 'Применить' })).toBeDisabled();
    expect(api.updateOwnStudentAvatar).not.toHaveBeenCalled();
  });

  it('не отправляет файл при ошибке кодирования', async () => {
    toBlob.mockImplementation(callback => callback(null));
    render(<App><StudentAvatarModal student={student} {...callbacks()} /></App>);
    select(file());
    const apply = await screen.findByRole('button', { name: 'Применить' });
    await waitFor(() => expect(apply).toBeEnabled());
    fireEvent.click(apply);
    await screen.findByText('Не удалось обработать фото. Попробуй другое изображение.');
    expect(api.updateOwnStudentAvatar).not.toHaveBeenCalled();
  });

  it('проверяет итоговый размер и не увеличивает маленькое фото', async () => {
    const image = { naturalWidth: 80, naturalHeight: 60 };
    await createStudentAvatar(image, { zoom: 1, x: 50, y: 50 });
    expect(drawImage.mock.calls[0].slice(-2)).toEqual([60, 60]);
    toBlob.mockImplementation(callback => callback(new Blob([new Uint8Array(2 * 1024 * 1024 + 1)])));
    await expect(createStudentAvatar(image, { zoom: 1, x: 50, y: 50 })).rejects.toThrow('Не удалось уменьшить фото');
  });
});
