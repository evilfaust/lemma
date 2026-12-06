import { createRequire } from 'node:module';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { selectRosterMemberships, withPointerMembers } from '../utils/yearRollover';
import { academicYearOf } from '../utils/academicYear';

const require = createRequire(import.meta.url);
const lib = require('../../../pocketbase/pb_hooks/lesson_classmates_lib.js');
const mockApi = vi.hoisted(() => ({ getLessonClassmates: vi.fn(), getLessonClassmateImage: vi.fn() }));
vi.mock('../shared/services/pocketbase', () => ({ api: mockApi }));
import LessonClassmates from '../components/student/LessonClassmates';

const students = [
  { id: 'me', name: 'Петров Иван', avatar: '', avatar_badge: '', avatar_badge_image: '', present: true },
  { id: 'peer', name: 'Иванова Анна', avatar: '', avatar_badge: 'crown', avatar_badge_image: '', present: false },
  { id: 'late', name: 'Сидоров Иван', avatar: '', avatar_badge: '', avatar_badge_image: '', present: true },
];
const data = (extra = {}) => ({ students, attendance_started: true, ...extra });
const toggle = () => screen.getByRole('button', { name: /Кто сегодня с нами/ });
const open = () => fireEvent.click(toggle());
const all = () => fireEvent.click(screen.getByRole('button', { name: /Вся группа/ }));

describe('ростер одноклассников совпадает с учительским составом', () => {
  it('сохраняет историю, смешанные классы, указатели без членства и закрытые членства', () => {
    const now = new Date('2026-11-20T12:00:00Z');
    const year = academicYearOf(now);
    const pointed = [{ id: 'pointer' }, { id: 'left', status: 'left' }, { id: 'closed' }, { id: 'active' }];
    const cases = [[], [{ student: 'closed', status: 'left', year }],
      [{ student: 'old', status: 'transferred', year: '2025/2026' }],
      [{ student: 'active', status: 'active', year }, { student: 'old', status: 'transferred', year: '2025/2026' },
        { student: 'closed', status: 'left', year }],
      [{ student: 'empty', status: '', year }, { student: 'noYear', status: 'left', year: '' }]];
    for (const memberships of cases) {
      for (const pointers of [[], pointed]) {
        const expected = selectRosterMemberships(withPointerMembers(memberships, pointers, 'g'), { currentYear: year }).map(row => row.student);
        expect(lib.selectMembers(memberships, pointers, now.valueOf()).sort()).toEqual([...new Set(expected)].sort());
      }
    }
  });
  it('меняет учебный год с августа по МСК', () => {
    const rows = [{ student: 'a', status: 'active' }, { student: 'b', status: 'transferred', year: '2025/2026' }];
    expect(lib.selectMembers(rows, [], Date.parse('2026-07-31T20:59:00Z'))).toEqual(['a']);
    expect(lib.selectMembers(rows, [], Date.parse('2026-07-31T21:00:00Z'))).toEqual(['a', 'b']);
  });
});

describe('Кто сегодня с нами', () => {
  beforeEach(() => {
    mockApi.getLessonClassmates.mockReset().mockResolvedValue(data());
    mockApi.getLessonClassmateImage.mockReset().mockResolvedValue(new Blob(['image'], { type: 'image/png' }));
    vi.stubGlobal('URL', class extends URL {
      static createObjectURL = vi.fn(() => 'blob:classmate');
      static revokeObjectURL = vi.fn();
    });
  });
  afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('свёрнут по умолчанию, показывает присутствующих и опоздавших, затем всю группу', async () => {
    render(<LessonClassmates lessonId="lesson" studentId="me" />);
    await screen.findByText('Кто сегодня с нами · 2');
    expect(toggle()).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
    open();
    const list = await screen.findByRole('list', { name: 'На уроке' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
    expect(within(list).getByText('Это ты')).toBeInTheDocument();
    expect(within(list).getByText('Иван Петров')).toBeInTheDocument();
    expect(within(list).getByText('Иван Сидоров')).toBeInTheDocument();
    expect(screen.queryByText(/опоздал|уважительная|отсутствует/i)).not.toBeInTheDocument();
    all();
    expect(within(screen.getByRole('list', { name: 'Вся группа' })).getAllByRole('listitem')).toHaveLength(3);
    expect(screen.getByText('Анна')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Корона' })).toBeInTheDocument();
  });

  it('до первых отметок открывает всю группу и не выдаёт отсутствие отметок за ноль присутствующих', async () => {
    mockApi.getLessonClassmates.mockResolvedValue(data({ attendance_started: false, students: students.map(student => ({ ...student, present: false })) }));
    render(<LessonClassmates lessonId="lesson" studentId="me" />);
    await screen.findByText('Учитель ещё отмечает присутствующих');
    expect(screen.queryByText('Кто сегодня с нами · 0')).not.toBeInTheDocument();
    open();
    expect(await screen.findByRole('list', { name: 'Вся группа' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Вся группа/ })).toHaveAttribute('aria-pressed', 'true');
  });

  it('показывает честный ноль, когда отметки уже поставлены, и позволяет открыть всю группу', async () => {
    mockApi.getLessonClassmates.mockResolvedValue(data({ students: students.map(student => ({ ...student, present: false })) }));
    render(<LessonClassmates lessonId="lesson" studentId="me" />);
    await screen.findByText('Кто сегодня с нами · 0');
    open();
    expect(screen.getByText('Присутствующих пока нет.')).toBeInTheDocument();
    all();
    expect(screen.getByRole('list', { name: 'Вся группа' })).toBeInTheDocument();
  });

  it('обновляет открытый блок каждые 30 секунд и при возврате, сохраняет выбранную вкладку', async () => {
    vi.useFakeTimers();
    render(<LessonClassmates lessonId="lesson" studentId="me" />);
    await act(async () => {});
    expect(mockApi.getLessonClassmates).toHaveBeenCalledTimes(1);
    await act(async () => { vi.advanceTimersByTime(60000); });
    expect(mockApi.getLessonClassmates).toHaveBeenCalledTimes(1);
    await act(async () => { open(); });
    all();
    mockApi.getLessonClassmates.mockResolvedValue(data({ students: students.map(student => ({ ...student, present: true })) }));
    await act(async () => { vi.advanceTimersByTime(30000); });
    expect(screen.getByText('Кто сегодня с нами · 3')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Вся группа/ })).toHaveAttribute('aria-pressed', 'true');
    await act(async () => { window.dispatchEvent(new Event('focus')); });
    expect(mockApi.getLessonClassmates).toHaveBeenCalledTimes(4);
    await act(async () => { open(); }); // свернуть
    await act(async () => { vi.advanceTimersByTime(60000); window.dispatchEvent(new Event('focus')); });
    expect(mockApi.getLessonClassmates).toHaveBeenCalledTimes(4);
  });

  it('после ошибки загрузки даёт повторить; ошибка обновления сохраняет список, отзыв доступа очищает', async () => {
    mockApi.getLessonClassmates.mockRejectedValue(new Error('offline'));
    render(<LessonClassmates lessonId="lesson" studentId="me" />);
    await screen.findByText('Список сейчас недоступен');
    open();
    await screen.findByText('Не удалось загрузить список группы.');
    mockApi.getLessonClassmates.mockResolvedValue(data());
    fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));
    await screen.findByText('Иван Петров');
    mockApi.getLessonClassmates.mockRejectedValue(new Error('offline'));
    fireEvent(window, new Event('focus'));
    await screen.findByText('Не удалось обновить список. Показаны последние данные.');
    expect(screen.getByText('Иван Петров')).toBeInTheDocument();
    mockApi.getLessonClassmates.mockRejectedValue({ status: 403 });
    fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));
    await waitFor(() => expect(screen.queryByText('Иван Петров')).not.toBeInTheDocument());
  });

  it('при смене урока не показывает старый состав и игнорирует поздний ответ', async () => {
    let finishOld;
    mockApi.getLessonClassmates.mockImplementationOnce(() => new Promise(resolve => { finishOld = resolve; }));
    const { rerender } = render(<LessonClassmates lessonId="old" studentId="me" />);
    const signal = mockApi.getLessonClassmates.mock.calls[0][1].signal;
    mockApi.getLessonClassmates.mockResolvedValue(data({ students: [{ ...students[0], name: 'Новый ученик' }] }));
    rerender(<LessonClassmates lessonId="new" studentId="me" />);
    expect(signal.aborted).toBe(true);
    await screen.findByText('Кто сегодня с нами · 1');
    open();
    await act(async () => { finishOld(data()); });
    expect(screen.queryByText('Иван Петров')).not.toBeInTheDocument();
    expect(await screen.findByText('ученик')).toBeInTheDocument();
  });

  it('загружает миниатюру через специальный API, повторно использует её и освобождает object URL', async () => {
    const create = vi.fn(() => 'blob:avatar');
    const revoke = vi.fn();
    vi.stubGlobal('URL', class extends URL { static createObjectURL = create; static revokeObjectURL = revoke; });
    mockApi.getLessonClassmates.mockResolvedValue(data({ students: [{ ...students[0], avatar: 'photo.png' }] }));
    const { unmount } = render(<LessonClassmates lessonId="lesson" studentId="me" />);
    await waitFor(() => expect(create).toHaveBeenCalled());
    expect(mockApi.getLessonClassmateImage).toHaveBeenCalledWith('lesson', 'me', 'avatar', 'photo.png', { signal: expect.any(AbortSignal) });
    open();
    await screen.findByRole('list');
    expect(mockApi.getLessonClassmateImage).toHaveBeenCalledTimes(1);
    unmount();
    expect(revoke).toHaveBeenCalledWith('blob:avatar');
  });

  it('открывает фото по нажатию на аватарку и закрывает по Escape', async () => {
    mockApi.getLessonClassmates.mockResolvedValue(data({ students: [{ ...students[0], avatar: 'photo.png' }] }));
    render(<LessonClassmates lessonId="lesson" studentId="me" />);
    await screen.findByText('Кто сегодня с нами · 1');
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Увеличить аватарку: Иван' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Аватарка · Петров Иван')).toBeInTheDocument();
    await screen.findByAltText('Аватарка: Петров Иван');
    expect(mockApi.getLessonClassmateImage).toHaveBeenCalledWith('lesson', 'me', 'avatar', 'photo.png', { signal: expect.any(AbortSignal), original: true });
    fireEvent.keyDown(dialog, { key: 'Escape', keyCode: 27, which: 27 });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('инициалы без фотографии не предлагают увеличение', async () => {
    render(<LessonClassmates lessonId="lesson" studentId="me" />);
    await screen.findByText('Кто сегодня с нами · 2');
    open();
    expect(screen.queryByRole('button', { name: /Увеличить аватарку/ })).not.toBeInTheDocument();
  });

  it('при отзыве доступа не оставляет миниатюру в окне просмотра', async () => {
    mockApi.getLessonClassmates.mockResolvedValue(data({ students: [{ ...students[0], avatar: 'photo.png' }] }));
    mockApi.getLessonClassmateImage.mockImplementation((lesson, student, field, file, opts) => opts.original
      ? Promise.reject({ status: 403 }) : Promise.resolve(new Blob(['thumb'])));
    render(<LessonClassmates lessonId="lesson" studentId="me" />);
    await screen.findByText('Кто сегодня с нами · 1'); open();
    fireEvent.click(await screen.findByRole('button', { name: 'Увеличить аватарку: Иван' }));
    await screen.findByText('Эта аватарка больше недоступна.');
    expect(screen.queryByAltText('Аватарка: Петров Иван')).not.toBeInTheDocument();
  });

  it('при замене фотографии закрывает просмотр и отменяет запрос старого оригинала', async () => {
    mockApi.getLessonClassmates.mockResolvedValue(data({ students: [{ ...students[0], avatar: 'old.png' }] }));
    mockApi.getLessonClassmateImage.mockImplementation((lesson, student, field, file, opts) => opts.original
      ? new Promise(() => {}) : Promise.resolve(new Blob(['thumb'])));
    render(<LessonClassmates lessonId="lesson" studentId="me" />);
    await screen.findByText('Кто сегодня с нами · 1'); open();
    fireEvent.click(await screen.findByRole('button', { name: 'Увеличить аватарку: Иван' }));
    await screen.findByRole('dialog');
    await waitFor(() => expect(mockApi.getLessonClassmateImage.mock.calls.some(call => call[4].original)).toBe(true));
    const call = mockApi.getLessonClassmateImage.mock.calls.find(call => call[4].original);
    mockApi.getLessonClassmates.mockResolvedValue(data({ students: [{ ...students[0], avatar: 'new.png' }] }));
    fireEvent(window, new Event('focus'));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(call[4].signal.aborted).toBe(true);
  });
});
