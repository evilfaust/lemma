import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ConfigProvider, theme } from 'antd';
import AchievementGallery from '../components/student/AchievementGallery';
import AchievementBadge from '../components/student/AchievementBadge';

const { api } = vi.hoisted(() => ({ api: {
  getAchievements: vi.fn(), getAuthStudent: vi.fn(),
  getAttemptsByStudentAll: vi.fn(), getAttemptsByDeviceAll: vi.fn(),
} }));
vi.mock('../services/pocketbase', () => ({ api }));

const achievements = [
  { id: 'start', title: 'Старт дан', description: 'Первый шаг к знаниям', icon: 'start.png', type: 'random', rarity: 'common' },
  { id: 'novice', title: 'Новичок', description: 'Начинающий математик', icon: 'novice.png', type: 'random', rarity: 'rare' },
  { id: 'student', title: 'Ученик', description: 'Продолжаешь учиться', icon: 'student.png', type: 'condition', rarity: 'common' },
  { id: 'explorer', title: 'Следопыт', description: 'Исследуешь математику', type: 'random', rarity: 'legendary' },
];
const history = [{ id: 'a1', achievement: 'start', unlocked_achievements: ['student', 'deleted'] }];
const renderGallery = (attempt = null, dark = false) => render(
  <ConfigProvider theme={{ algorithm: dark ? theme.darkAlgorithm : theme.defaultAlgorithm }}>
    <AchievementGallery studentSession={{ attempt }} />
  </ConfigProvider>
);
const card = title => screen.getByRole('button', { name: `Рассмотреть достижение «${title}»` }).closest('article');
async function loaded() { await screen.findByRole('heading', { name: 'Достижения' }); }
async function selectOption(label, text) {
  fireEvent.mouseDown(screen.getByRole('combobox', { name: label }));
  fireEvent.click(await screen.findByText(text, { selector: '.ant-select-item-option-content' }));
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  localStorage.setItem('ege_device_id', 'device');
  api.getAchievements.mockResolvedValue(achievements);
  api.getAuthStudent.mockReturnValue({ id: 'owner' });
  api.getAttemptsByStudentAll.mockResolvedValue(history);
  api.getAttemptsByDeviceAll.mockResolvedValue(history);
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('AchievementGallery', () => {
  it('считает коллекцию без дублей и удалённых значков; текущая награда учитывается сразу', async () => {
    renderGallery({ achievement: 'novice' }); await loaded();
    expect(screen.getByLabelText('Прогресс коллекции')).toHaveTextContent('3 из 4');
    expect(card('Новичок')).toHaveTextContent('За последний тест');
    expect(card('Старт дан')).toHaveTextContent('Получено');
    expect(card('Следопыт')).toHaveTextContent('Не получено');
    expect(api.getAttemptsByStudentAll).toHaveBeenCalledWith('owner');
    expect(api.getAttemptsByDeviceAll).toHaveBeenCalledWith('device');
    expect(screen.queryByText('Lemma')).not.toBeInTheDocument();
  });

  it('фильтрует статус и тип; редкость выбирает случайные, переход к условиям её сбрасывает', async () => {
    renderGallery(); await loaded();
    fireEvent.click(screen.getByRole('button', { name: 'Получено 2' }));
    expect(screen.queryByRole('button', { name: 'Рассмотреть достижение «Новичок»' })).not.toBeInTheDocument();
    expect(card('Ученик')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Все' }));
    await selectOption('Редкость достижений', 'Редкие');
    expect(card('Новичок')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Рассмотреть достижение «Ученик»' })).not.toBeInTheDocument();
    await selectOption('Тип достижений', 'За условия');
    expect(card('Ученик')).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Редкость достижений' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Не получено 2' }));
    expect(screen.getByText('Нет достижений по выбранным фильтрам')).toBeInTheDocument();
  });

  it('увеличивает даже закрытый значок, закрывается Escape и возвращает фокус', async () => {
    renderGallery(null, true); await loaded();
    const opener = within(card('Новичок')).getByRole('button');
    opener.focus(); fireEvent.click(opener);
    const dialog = await screen.findByRole('dialog', { name: 'Достижение · Новичок' });
    expect(within(dialog).getByRole('img', { name: 'Новичок' })).toHaveAttribute('src', '/achievements/novice.png');
    expect(dialog).toHaveTextContent('Не получено');
    fireEvent.keyDown(dialog.closest('.ant-modal-wrap'), { key: 'Escape', keyCode: 27 });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(opener).toHaveFocus());
    expect(card('Новичок')).toHaveTextContent('Не получено');
  });

  it('показывает последнюю условную награду и открывает её из сводки', async () => {
    renderGallery({ unlocked_achievements: ['student'] }); await loaded();
    const latest = screen.getByText('За последний тест', { selector: 'strong' }).parentElement.parentElement;
    expect(latest).toHaveTextContent('Ученик');
    fireEvent.click(within(latest).getByRole('button'));
    expect(await screen.findByRole('dialog', { name: 'Достижение · Ученик' })).toHaveTextContent('За последний тест');
  });

  it('показывает запасное изображение и сбрасывает ошибку при следующем открытии', async () => {
    renderGallery(); await loaded();
    fireEvent.click(within(card('Новичок')).getByRole('button'));
    const dialog = await screen.findByRole('dialog');
    fireEvent.error(within(dialog).getByRole('img', { name: 'Новичок' }));
    expect(within(dialog).getByLabelText('Изображение достижения недоступно')).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    fireEvent.click(within(card('Старт дан')).getByRole('button'));
    expect(within(await screen.findByRole('dialog')).getByRole('img', { name: 'Старт дан' })).toHaveAttribute('src', '/achievements/start.png');
  });

  it('пустая коллекция не даёт NaN и не запрашивает историю без ученика и устройства', async () => {
    api.getAuthStudent.mockReturnValue(null); localStorage.clear();
    api.getAchievements.mockResolvedValue([]);
    renderGallery(); await loaded();
    expect(screen.getByLabelText('Прогресс коллекции')).toHaveTextContent('0 из 0');
    expect(screen.getByText('Нет новых достижений')).toBeInTheDocument();
    expect(api.getAttemptsByStudentAll).not.toHaveBeenCalled();
    expect(api.getAttemptsByDeviceAll).not.toHaveBeenCalled();
    expect(screen.queryByText(/NaN/)).not.toBeInTheDocument();
  });
});

describe('Сохранность анимации выдачи AchievementBadge', () => {
  it('после задержки раскрывает редкую награду и убирает конфетти через две секунды', () => {
    vi.useFakeTimers();
    const { container } = render(<AchievementBadge achievement={achievements[1]} animated animationDelay={500} />);
    expect(container.querySelector('.achievement-badge')).not.toHaveClass('visible');
    act(() => vi.advanceTimersByTime(499));
    expect(container.querySelector('.confetti-container')).toBeNull();
    act(() => vi.advanceTimersByTime(1));
    expect(container.querySelector('.achievement-badge')).toHaveClass('visible');
    expect(container.querySelectorAll('.confetti-piece')).toHaveLength(30);
    act(() => vi.advanceTimersByTime(2000));
    expect(container.querySelector('.confetti-container')).toBeNull();
  });
});
