import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, fireEvent, waitFor, cleanup, within } from '@testing-library/react';
import { App as AntApp } from 'antd';

// Экран результатов: видимость баллов ученикам (по умолчанию видны, закрываются
// вручную в «Действиях»), таблица ответов, сбой связи и выгрузка в Excel.

const mockApi = vi.hoisted(() => ({
  getAttemptsBySession: vi.fn(),
  getAttemptsBySessionsFull: vi.fn(),
  getSession: vi.fn(),
  getMCTest: vi.fn(),
  getAchievements: vi.fn(),
  getSessionsByIds: vi.fn(),
  setSessionsResultsHidden: vi.fn(),
  getAttemptAnswersForExport: vi.fn(),
  getAnswersForHeatmap: vi.fn(),
  getLessonsByMaterialId: vi.fn(async () => []),
  getResultTasks: vi.fn(async () => []),
  getShownTaskImages: vi.fn(async () => []), getTaskImageUrl: vi.fn(() => null),
}));
vi.mock('../services/pocketbase', () => ({ api: mockApi, default: {} }));
vi.mock('../components/MathRenderer', () => ({ default: ({ text }) => <span>{text}</span> }));
vi.mock('../components/worksheet/ClassRemediationModal', () => ({ default: () => null }));

const download = vi.hoisted(() => vi.fn());
vi.mock('../utils/xlsxWriter', async (orig) => ({ ...(await orig()), downloadXlsx: download }));

// eslint-disable-next-line import/first
import TeacherResultsDashboard from '../components/worksheet/TeacherResultsDashboard';

const SESSION = { id: 's1', work: 'w1', expand: { work: { id: 'w1', title: 'Контрольная 2', class: 10 } } };
const VARIANT = { id: 'v1', number: 1, tasks: ['t1', 't2'], order: [] };
const ATTEMPTS = [
  { id: 'a1', session: 's1', student: 'st1', student_name: 'Белова Анна', status: 'submitted', score: 2, total: 2,
    submitted_at: '2026-10-07T09:00:00Z', created: '2026-10-07T09:00:00Z', expand: { variant: VARIANT } },
  { id: 'a2', session: 's1', student: 'st2', student_name: 'Волков Борис', status: 'started', score: 0, total: 2,
    created: '2026-10-07T09:00:00Z', expand: { variant: VARIANT } },
];

function setup() {
  return render(<AntApp><TeacherResultsDashboard sessionId="s1" /></AntApp>);
}

const openMenu = async () => fireEvent.click(await screen.findByRole('button', { name: 'Действия' }));
const HIDDEN = /Ученики пока видят только «работа сдана»/;

beforeEach(() => {
  mockApi.getAttemptsBySession.mockResolvedValue(ATTEMPTS);
  mockApi.getSession.mockResolvedValue(SESSION);
  mockApi.getAchievements.mockResolvedValue([]);
  mockApi.getSessionsByIds.mockResolvedValue([SESSION]);
  mockApi.getAttemptAnswersForExport.mockResolvedValue([
    { id: 'x1', attempt: 'a1', task: 't1', is_correct: true, answer_raw: '5' },
    { id: 'x2', attempt: 'a1', task: 't2', is_correct: true, answer_raw: '7' },
  ]);
  mockApi.getAnswersForHeatmap.mockResolvedValue([
    { id: 'x1', attempt: 'a1', task: 't1', is_correct: false, answer_raw: '17', expand: { task: { id: 't1', answer: '5' } } },
  ]);
  mockApi.getLessonsByMaterialId.mockResolvedValue([]);
  mockApi.getResultTasks.mockResolvedValue([{ id: 't1', statement_md: 'Найдите корень' }]);
  mockApi.getShownTaskImages.mockResolvedValue([]);
});

describe('TeacherResultsDashboard — таблица ответов', () => {
  it('читает ответы только сданных попыток; клетка открывает условие, верный ответ и ученика', async () => {
    setup();
    const cell = await screen.findByRole('button', { name: 'Белова Анна, задание 1: ответ 17' });
    expect(mockApi.getAnswersForHeatmap).toHaveBeenCalledTimes(1);
    expect(mockApi.getAnswersForHeatmap.mock.calls[0][0]).toEqual(['a1']);
    expect(cell).toHaveTextContent('17');
    expect(screen.getByText('Начали, но не сдали:').parentElement).toHaveTextContent('Волков Борис');

    fireEvent.click(cell);
    const panel = await screen.findByRole('dialog');
    expect(within(panel).getByRole('heading', { name: 'Задание 1' })).toBeVisible();
    expect(await within(panel).findByText('Найдите корень')).toBeVisible();
    expect(within(panel).getByText('Верный ответ:')).toHaveTextContent('Верный ответ: 5');
    expect(within(panel).getAllByText('17').length).toBeGreaterThan(0);
  });

  it('сбой загрузки не выглядит пустой работой', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    mockApi.getAttemptsBySession.mockRejectedValueOnce(new Error('Нет связи'));
    setup();
    expect(await screen.findByText(/Не удалось загрузить результаты/)).toBeVisible();
    expect(screen.queryByText(/Пока никто не сдал/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));
    expect(await screen.findByRole('button', { name: 'Белова Анна' })).toBeVisible();
    log.mockRestore();
  });

  it('связь пропала позже — прежние строки остаются, рядом предупреждение', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    try {
      setup();
      await screen.findByRole('button', { name: 'Белова Анна, задание 1: ответ 17' });
      mockApi.getAttemptsBySession.mockRejectedValueOnce(new Error('Нет связи'));
      act(() => { vi.advanceTimersByTime(15000); });
      expect(await screen.findByText(/Нет связи: показаны результаты на/)).toBeVisible();
      expect(screen.getByRole('button', { name: 'Белова Анна' })).toBeVisible();
      act(() => { vi.advanceTimersByTime(15000); });
      await waitFor(() => expect(screen.queryByText(/Нет связи/)).toBeNull());
      // Ничего не изменилось — ответы заново не читаем.
      expect(mockApi.getAnswersForHeatmap).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
      log.mockRestore();
    }
  });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  localStorage.clear();
});

describe('TeacherResultsDashboard — видимость результатов', () => {
  it('по умолчанию результаты видны; пункт меню закрывает их', async () => {
    mockApi.setSessionsResultsHidden.mockResolvedValue([{ id: 's1', results_hidden: true }]);
    setup();
    await openMenu();
    const hide = await screen.findByRole('button', { name: 'Скрыть результаты ученикам' });
    expect(screen.queryByText(HIDDEN)).toBeNull();

    fireEvent.click(hide);
    await waitFor(() => expect(mockApi.setSessionsResultsHidden).toHaveBeenCalledWith(['s1'], true));
    expect(await screen.findByText(HIDDEN)).toBeVisible();
    await openMenu();
    expect(await screen.findByRole('button', { name: 'Показать результаты ученикам' })).toBeTruthy();
  });

  it('закрытые результаты — полоса с кнопкой «Показать результаты»', async () => {
    mockApi.getSessionsByIds.mockResolvedValue([{ ...SESSION, results_hidden: true }]);
    mockApi.setSessionsResultsHidden.mockResolvedValue([{ id: 's1', results_hidden: false }]);
    setup();
    fireEvent.click(await screen.findByRole('button', { name: 'Показать результаты' }));
    await waitFor(() => expect(mockApi.setSessionsResultsHidden).toHaveBeenCalledWith(['s1'], false));
    await waitFor(() => expect(screen.queryByText(HIDDEN)).toBeNull());
  });

  it('без миграции на сервере — честная ошибка, меню не врёт', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const err = new Error('no field');
    err.code = 'NO_FIELD';
    mockApi.setSessionsResultsHidden.mockRejectedValue(err);
    setup();
    await openMenu();
    fireEvent.click(await screen.findByRole('button', { name: 'Скрыть результаты ученикам' }));
    await screen.findByText(/нужна миграция базы/);
    expect(screen.queryByText(HIDDEN)).toBeNull();
    log.mockRestore();
  });
});

describe('TeacherResultsDashboard — выгрузка в Excel', () => {
  it('кнопка Excel → окно → файл с названием работы, только сданные', async () => {
    setup();
    fireEvent.click(await screen.findByRole('button', { name: 'Excel' }));
    fireEvent.click(await screen.findByText('Скачать .xlsx'));
    await waitFor(() => expect(download).toHaveBeenCalled());
    expect(mockApi.getAttemptAnswersForExport).toHaveBeenCalledWith(['a1']);
    const [sheets, fileName] = download.mock.calls[0];
    expect(fileName).toBe('Контрольная 2 — 10 класс — 07.10.2026');
    expect(sheets[0].rows[0][0].v).toBe('Контрольная 2');
    const names = sheets[0].rows.map((r) => r[1]?.v);
    expect(names).toContain('Белова Анна');
    expect(names).not.toContain('Волков Борис');
  });
});
