import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import StudentIntervalLab from '../components/lab/interval/StudentIntervalLab';
import StudentIntervalFeed, { FEED_LEVEL_COUNT, FEED_TASKS_PER_LEVEL } from '../components/lab/interval/StudentIntervalFeed';
import { LEVEL_COUNT, TASKS_PER_LEVEL } from '../utils/lab/intervalTrainer';
import { emptyProgress } from '../utils/lab/intervalGame';
import { api } from '../shared/services/pocketbase';

vi.mock('../shared/services/pocketbase', () => ({ api: { getMyLabInterval: vi.fn(), saveLabIntervalTask: vi.fn(), restartLabIntervalLevel: vi.fn() } }));
vi.mock('../student/pwa/useAppUpdate', () => ({ useBlockAppReload: vi.fn() }));
vi.mock('../student/pwa/InstallApp', () => ({ CabinetLink: () => <a href="/student/">Главная</a> }));

beforeEach(() => { vi.clearAllMocks(); });

describe('тренажёр у ученика', () => {
  it('закрыт, пока учитель не включил его классу', async () => {
    api.getMyLabInterval.mockResolvedValue({ enabled: false, progress: null });
    render(<StudentIntervalLab />);
    expect(await screen.findByText('Тренажёр пока закрыт')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Главная' })).toHaveAttribute('href', '/student/');
  });
  it('показывает уровни с прогрессом и открывает задание', async () => {
    const progress = { ...emptyProgress(), best: { 1: { stars: 3, score: 600, passes: 1 } }, run: { 2: { taskNo: 2, score: 210, lvErr: 1, streak: 0 } } };
    api.getMyLabInterval.mockResolvedValue({ enabled: true, progress });
    render(<StudentIntervalLab />);
    expect(await screen.findByRole('heading', { name: 'Метод интервалов' })).toBeInTheDocument();
    expect(screen.getByText('Продолжить: задание 3 из 5 · 210 очк.')).toBeInTheDocument();
    expect(screen.getByText('Рекорд: 600 очк.')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Нестрогие знаки').closest('button'));
    expect(await screen.findByText('Уровень 2 · Нестрогие знаки')).toBeInTheDocument();
    expect(screen.getByText('Задание 3 из 5 · рейтинг 600')).toBeInTheDocument();
    expect(screen.getByLabelText('Жизни: 3 из 3')).toBeInTheDocument();
    // Неверная проверка без расстановки — подсказка, жизнь не теряется
    fireEvent.click(screen.getByRole('button', { name: 'Проверить' }));
    expect(screen.getByRole('status')).toHaveTextContent('Отметь на прямой все корни');
    expect(screen.getByLabelText('Жизни: 3 из 3')).toBeInTheDocument();
  });
  it('решённое задание уходит на сервер с номером и ошибками', async () => {
    api.getMyLabInterval.mockResolvedValue({ enabled: true, progress: emptyProgress() });
    api.saveLabIntervalTask.mockImplementation(async (payload) => ({ progress: { ...emptyProgress(), run: { 1: { taskNo: 1, score: 100, lvErr: 0, streak: 1 } } }, outcome: { points: 100, streak: 1, failed: false, levelDone: null }, payload }));
    render(<StudentIntervalLab />);
    fireEvent.click((await screen.findByText('Два множителя')).closest('button'));
    // Уровень 1: расставить корни по порядку и поставить знаки.
    const tray = () => screen.queryAllByRole('button').filter(b => b.className.includes('ivt-chip'));
    const values = tray().map(b => [b, parseFloat(b.getAttribute('aria-label').replace('минус ', '-'))]).sort((a, b) => a[1] - b[1]);
    for (const [b] of values) fireEvent.click(b);
    fireEvent.click(screen.getByRole('button', { name: 'Проверить' }));
    expect(screen.getByRole('status')).toHaveTextContent('Порядок верный');
    // Знаки: перебор, пока шаг не примется (каждая ошибка — жизнь).
    const gaps = screen.getAllByRole('button', { name: /Знак на промежутке/ });
    gaps.forEach(g => fireEvent.click(g));
    fireEvent.click(screen.getByRole('button', { name: 'Проверить' }));
    for (let i = 0; i < 3 && !screen.queryByRole('button', { name: /Следующее задание|Сохраняю|Дальше/ }); i++) {
      // ошибка — пробуем дальше с показом
      fireEvent.click(screen.getByRole('button', { name: 'Проверить' }));
    }
    const nextBtn = screen.queryByRole('button', { name: 'Дальше' });
    if (nextBtn) fireEvent.click(nextBtn);
    await waitFor(() => expect(api.saveLabIntervalTask).toHaveBeenCalledOnce());
    const sent = api.saveLabIntervalTask.mock.calls[0][0];
    expect(sent).toMatchObject({ level: 1, taskNo: 0, steps: ['order', 'signs'] });
    expect(typeof sent.tex).toBe('string');
    expect(await screen.findByRole('button', { name: 'Следующее задание' })).toBeEnabled();
  });
});

describe('карточка в кабинете', () => {
  it('числа карточки совпадают с тренажёром', () => {
    expect(FEED_LEVEL_COUNT).toBe(LEVEL_COUNT);
    expect(FEED_TASKS_PER_LEVEL).toBe(TASKS_PER_LEVEL);
  });
  it('нет блока, пока тренажёр не включён; есть — с текущим уровнем', async () => {
    api.getMyLabInterval.mockResolvedValueOnce({ enabled: false, progress: null });
    const { container, unmount } = render(<StudentIntervalFeed studentId="s1" />);
    await waitFor(() => expect(api.getMyLabInterval).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
    unmount();
    api.getMyLabInterval.mockResolvedValueOnce({ enabled: true, progress: { ...emptyProgress(), tasks: 3, run: { 4: { taskNo: 1 } } } });
    const onPresence = vi.fn();
    render(<StudentIntervalFeed studentId="s1" onPresence={onPresence} />);
    const section = await screen.findByRole('region', { name: 'Тренажёр' });
    expect(within(section).getByText('Уровень 4: задание 2 из 5')).toBeInTheDocument();
    expect(within(section).getByRole('link', { name: 'Продолжить' })).toHaveAttribute('href', '/student/lab-interval');
    expect(onPresence).toHaveBeenCalledWith(true);
  });
  it('без хука на сервере (404) кабинет работает как раньше', async () => {
    api.getMyLabInterval.mockRejectedValueOnce(Object.assign(new Error('nf'), { status: 404 }));
    const { container } = render(<StudentIntervalFeed studentId="s1" />);
    await waitFor(() => expect(api.getMyLabInterval).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });
});
