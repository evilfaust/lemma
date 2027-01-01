import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { App } from 'antd';
import { MemoryRouter } from 'react-router-dom';
import TrainerLab from '../components/lab/trainer/TrainerLab';
import { api } from '../shared/services/pocketbase';
import { emptyProgress } from '../utils/lab/trainerGame';
import { TRAINERS, TRAINER_TOPICS, TRAINER_TRACKS, trainerSections } from '../utils/lab/trainers';
import { FIGURE_KEYS } from '../components/lab/trainer/TrainerFigure';

vi.mock('../shared/services/pocketbase', () => ({ api: {
  getTeachingGroups: vi.fn(), getLabTrainerClasses: vi.fn(), setLabTrainerClass: vi.fn(),
  getStudentsByGroup: vi.fn(), getLabTrainerProgress: vi.fn(),
} }));
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ canEdit: true }) }));

const progress = {
  ...emptyProgress(), tasks: 6, clean: 4, failed: 0, updatedAt: '2026-12-18T10:00:00Z',
  best: { 1: { stars: 3, score: 600, passes: 1 } }, run: { 2: { taskNo: 1, score: 70, lvErr: 1, streak: 0 } },
  steps: { order: { tasks: 6, errors: 0, shown: 0 }, signs: { tasks: 6, errors: 3, shown: 1 } },
  log: [{ level: 2, taskNo: 0, tex: '(x-1)(x+2) \\geqslant 0', errors: 1, byStep: { signs: 1 }, shown: [], failed: false, points: 70, at: '2026-12-18T10:00:00Z' }],
};

beforeEach(() => {
  vi.clearAllMocks();
  api.getTeachingGroups.mockResolvedValue([{ id: 'g1', name: '9А' }, { id: 'c1', name: 'Курс', kind: 'course' }]);
  api.getLabTrainerClasses.mockResolvedValue({ classes: [
    { group: 'old', trainer: 'interval', name: '8А', year: '2025/2026' },
    { group: 'g1', trainer: 'extremum', name: '9А' },
  ] });
  api.setLabTrainerClass.mockResolvedValue({ group: 'g1', enabled: true });
  api.getStudentsByGroup.mockResolvedValue([{ id: 's1', name: 'Петя' }, { id: 's2', name: 'Вася' }, { id: 's3', name: 'Без аккаунта', external: true }]);
  api.getLabTrainerProgress.mockResolvedValue({ students: [{ id: 's1', progress }] });
});

const page = (url = '/app/lab/trainers?t=interval') => render(<MemoryRouter initialEntries={[url]}><App><TrainerLab /></App></MemoryRouter>);

const HOME = '/app/lab/trainers';
const card = (title) => screen.getByRole('link', { name: title }).closest('.th-card');

describe('главная раздела', () => {
  it('все тренажёры карточками по темам; видно, каким классам открыты', async () => {
    page(HOME);
    for (const t of TRAINERS) expect(card(t.title)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Логарифмы' })).toBeInTheDocument();
    expect(await within(card('Исследование функции')).findByText('Открыт: 9А')).toBeInTheDocument();
    expect(within(card('Метод интервалов')).getByText('Открыт: 8А (2025/2026)')).toBeInTheDocument();
    expect(within(card('Логарифм числа')).getByText('Классам не открыт')).toBeInTheDocument();
  });
  it('отбор по части экзамена', async () => {
    page(HOME);
    fireEvent.click(screen.getByText('База'));
    expect(screen.queryByRole('link', { name: 'Исследование функции' })).toBeNull();
    expect(card('График функции и производная')).toBeInTheDocument();
    expect(card('Числа и неравенства')).toBeInTheDocument();
  });
  it('с выбранным классом тренажёр открывается и закрывается прямо на карточке', async () => {
    page(`${HOME}?g=g1`);
    const sw = await within(card('Логарифм числа')).findByRole('switch');
    expect(sw).not.toBeChecked();
    expect(within(card('Исследование функции')).getByRole('switch')).toBeChecked();
    fireEvent.click(sw);
    await waitFor(() => expect(api.setLabTrainerClass).toHaveBeenCalledWith('lognum', 'g1', true));
    expect(await within(card('Логарифм числа')).findByText('Открыт: 9А')).toBeInTheDocument();
  });
  it('карточка ведёт в тренажёр с тем же классом, обратно — на главную', async () => {
    page(`${HOME}?g=g1`);
    await within(card('Исследование функции')).findByRole('switch');
    fireEvent.click(screen.getByRole('link', { name: 'Исследование функции' }));
    expect(await screen.findByText('9А — Исследование функции')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('link', { name: /Все тренажёры/ }));
    expect(await within(card('Исследование функции')).findByRole('switch')).toBeChecked();
  });
  it('классы не загрузились — карточки на месте, про классы ничего не утверждается', async () => {
    api.getLabTrainerClasses.mockRejectedValue(new Error('Нет связи'));
    page(HOME);
    expect(await screen.findByText('Нет связи')).toBeInTheDocument();
    expect(card('Логарифм числа')).toBeInTheDocument();
    expect(screen.queryByText('Классам не открыт')).toBeNull();
  });
  it('у каждого тренажёра есть тема, часть экзамена и рисунок', () => {
    const topics = TRAINER_TOPICS.map(t => t.key), tracks = TRAINER_TRACKS.map(t => t.key);
    for (const t of TRAINERS) {
      expect(topics).toContain(t.topic);
      expect(t.marks.length).toBeGreaterThan(0);
      for (const m of t.marks) expect(tracks).toContain(m.track);
      expect(FIGURE_KEYS).toContain(t.key);
    }
    expect(trainerSections().flatMap(s => s.trainers)).toHaveLength(TRAINERS.length);
    expect(trainerSections('part2').find(s => s.key === 'logs').trainers.map(t => t.n)).toEqual([4, 5, 6]);
  });
});

describe('учитель: классы и прогресс', () => {
  it('включает тренажёр классу; курсы не предлагаются; прошлогодний класс виден', async () => {
    page();
    const row = (await screen.findByText('9А', { selector: '.ws-tile__name' })).closest('.ws-tile');
    expect(screen.queryByText('Курс')).toBeNull();
    expect(screen.getByText('2025/2026')).toBeInTheDocument();
    fireEvent.click(within(row).getByRole('switch'));
    expect(within(row).getByText('ещё включены: Исследование функции')).toBeInTheDocument();
    await waitFor(() => expect(api.setLabTrainerClass).toHaveBeenCalledWith('interval', 'g1', true));
    await waitFor(() => expect(within(row).getByRole('switch')).toBeChecked());
  });
  it('показывает прогресс, трудные шаги и подробности ученика', async () => {
    page();
    const row = (await screen.findByText('9А', { selector: '.ws-tile__name' })).closest('.ws-tile');
    fireEvent.click(within(row).getByRole('button', { name: /Прогресс/ }));
    expect(await screen.findByText('Петя')).toBeInTheDocument();
    expect(api.getLabTrainerProgress).toHaveBeenCalledWith('interval', 'g1');
    expect(screen.queryByText('Без аккаунта')).toBeNull();
    expect(screen.getByText('не начинал')).toBeInTheDocument();
    expect(screen.getByText('6 · 67% чисто')).toBeInTheDocument();
    expect(screen.getAllByText('Поставь знаки на промежутках').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: 'Подробнее' }));
    expect(await screen.findByText('Последние задания')).toBeInTheDocument();
    expect(screen.getByText('задание 2 из 5, ошибок 1')).toBeInTheDocument();
  });
  it('пробный режим открывает тренажёр без сервера', async () => {
    page();
    fireEvent.click(screen.getByText('Попробовать тренажёр'));
    expect(await screen.findByText(/Пробный режим/)).toBeInTheDocument();
    fireEvent.click(screen.getByText('Всё вместе').closest('button'));
    expect(await screen.findByText('Уровень 10 · Всё вместе')).toBeInTheDocument();
    expect(screen.getByText('Добавить корень')).toBeInTheDocument();
  });
  it('переключатель тренажёров: «Исследование функции» включается своим ключом', async () => {
    page('/app/lab/trainers?t=extremum');
    const row = (await screen.findByText('9А', { selector: '.ws-tile__name' })).closest('.ws-tile');
    expect(within(row).getByRole('switch')).toBeChecked();
    expect(screen.queryByText('8А')).toBeNull();
    fireEvent.click(within(row).getByRole('switch'));
    await waitFor(() => expect(api.setLabTrainerClass).toHaveBeenCalledWith('extremum', 'g1', false));
  });
  it('пробный режим «Исследования функции»', async () => {
    page('/app/lab/trainers?t=extremum&tab=try');
    expect(await screen.findByText(/Пробный режим/)).toBeInTheDocument();
    fireEvent.click(screen.getByText('Всё вместе').closest('button'));
    expect(await screen.findByText('Уровень 9 · Всё вместе')).toBeInTheDocument();
  });
});
