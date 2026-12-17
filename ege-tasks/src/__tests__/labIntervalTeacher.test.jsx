import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { App } from 'antd';
import IntervalLab from '../components/lab/interval/IntervalLab';
import { api } from '../shared/services/pocketbase';
import { emptyProgress } from '../utils/lab/intervalGame';

vi.mock('../shared/services/pocketbase', () => ({ api: {
  getTeachingGroups: vi.fn(), getLabIntervalClasses: vi.fn(), setLabIntervalClass: vi.fn(),
  getStudentsByGroup: vi.fn(), getLabIntervalProgress: vi.fn(),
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
  api.getLabIntervalClasses.mockResolvedValue({ classes: [{ group: 'old', name: '8А', year: '2025/2026' }] });
  api.setLabIntervalClass.mockResolvedValue({ group: 'g1', enabled: true });
  api.getStudentsByGroup.mockResolvedValue([{ id: 's1', name: 'Петя' }, { id: 's2', name: 'Вася' }, { id: 's3', name: 'Без аккаунта', external: true }]);
  api.getLabIntervalProgress.mockResolvedValue({ students: [{ id: 's1', progress }] });
});

describe('учитель: классы и прогресс', () => {
  it('включает тренажёр классу; курсы не предлагаются; прошлогодний класс виден', async () => {
    render(<App><IntervalLab /></App>);
    const row = (await screen.findByText('9А', { selector: '.ws-tile__name' })).closest('.ws-tile');
    expect(screen.queryByText('Курс')).toBeNull();
    expect(screen.getByText('2025/2026')).toBeInTheDocument();
    fireEvent.click(within(row).getByRole('switch'));
    await waitFor(() => expect(api.setLabIntervalClass).toHaveBeenCalledWith('g1', true));
    await waitFor(() => expect(within(row).getByRole('switch')).toBeChecked());
  });
  it('показывает прогресс, трудные шаги и подробности ученика', async () => {
    render(<App><IntervalLab /></App>);
    const row = (await screen.findByText('9А', { selector: '.ws-tile__name' })).closest('.ws-tile');
    fireEvent.click(within(row).getByRole('button', { name: /Прогресс/ }));
    expect(await screen.findByText('Петя')).toBeInTheDocument();
    expect(screen.queryByText('Без аккаунта')).toBeNull();
    expect(screen.getByText('не начинал')).toBeInTheDocument();
    expect(screen.getByText('6 · 67% чисто')).toBeInTheDocument();
    expect(screen.getAllByText('Поставь знаки на промежутках').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: 'Подробнее' }));
    expect(await screen.findByText('Последние задания')).toBeInTheDocument();
    expect(screen.getByText('задание 2 из 5, ошибок 1')).toBeInTheDocument();
  });
  it('пробный режим открывает тренажёр без сервера', async () => {
    render(<App><IntervalLab /></App>);
    fireEvent.click(screen.getByText('Попробовать тренажёр'));
    expect(await screen.findByText(/Пробный режим/)).toBeInTheDocument();
    fireEvent.click(screen.getByText('Всё вместе').closest('button'));
    expect(await screen.findByText('Уровень 10 · Всё вместе')).toBeInTheDocument();
    expect(screen.getByText('Добавить корень')).toBeInTheDocument();
  });
});
