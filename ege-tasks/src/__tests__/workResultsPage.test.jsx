import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from 'antd';

// Страница «Результаты» работы: выдачи, кто не сдал, переход назад.

const api = vi.hoisted(() => Object.fromEntries([
  'getWork', 'getMCTest', 'getSessionsByWork', 'getSessionsByMCTest', 'getSessionStudentMap', 'getSessionsByIds', 'getSession',
  'getAttemptsBySession', 'getAttemptsBySessionsFull', 'getAnswersForHeatmap', 'getResultTasks', 'getShownTaskImages', 'getTaskImageUrl',
  'getLessonsByMaterialId', 'getStudentsByGroup', 'getJournalAttendance',
].map((name) => [name, vi.fn()])));
vi.mock('../services/pocketbase', () => ({ api }));
vi.mock('../shared/services/pocketbase', () => ({ api }));
vi.mock('../components/MathRenderer', () => ({ default: ({ text }) => <span>{text}</span> }));
vi.mock('../components/worksheet/ClassRemediationModal', () => ({ default: () => null }));

// eslint-disable-next-line import/first
import WorkResultsPage from '../components/works/WorkResultsPage';

const variant = { id: 'v1', number: 1, tasks: ['t1'], order: [] };
const attempt = (id, session, name, o = {}) => ({
  id, session, student: `st-${id}`, student_name: name, status: 'submitted', score: 1, total: 1,
  created: '2026-12-11 09:00:00.000Z', expand: { variant }, ...o,
});
const S1 = { id: 's1', work: 'w1', created: '2026-12-11 08:00:00.000Z', is_open: false };
const S2 = { id: 's2', work: 'w1', created: '2026-12-12 08:00:00.000Z', is_open: true };

const setup = (props = {}) => render(<App><WorkResultsPage workId="w1" onBack={() => {}} {...props} /></App>);

beforeEach(() => {
  vi.resetAllMocks();
  api.getWork.mockResolvedValue({ id: 'w1', title: 'Контрольная по углам' });
  api.getSession.mockResolvedValue(S1);
  api.getSessionStudentMap.mockResolvedValue({});
  api.getSessionsByIds.mockImplementation(async (ids) => [S1, S2].filter((s) => ids.includes(s.id)));
  for (const name of ['getAnswersForHeatmap', 'getResultTasks', 'getShownTaskImages', 'getLessonsByMaterialId', 'getStudentsByGroup', 'getJournalAttendance']) {
    api[name].mockResolvedValue([]);
  }
});
afterEach(cleanup);

describe('страница «Результаты»', () => {
  it('одна выдача: название, класс урока и кто не сдал', async () => {
    api.getSessionsByWork.mockResolvedValue([S1]);
    api.getAttemptsBySession.mockResolvedValue([attempt('a', 's1', 'Белова Анна')]);
    api.getLessonsByMaterialId.mockResolvedValue([{
      id: 'l1', group: 'g1', status: 'done', date_plan: '2026-12-11 09:00:00.000Z',
      materials: [{ type: 'work', id: 'w1', deliver: 'paper' }], expand: { group: { id: 'g1', name: '10 БАЗА' } },
    }]);
    api.getStudentsByGroup.mockResolvedValue([
      { id: 'st-a', name: 'Белова Анна' }, { id: 'x', name: 'Волков Борис' }, { id: 'y', name: 'Громова Вера' },
    ]);
    api.getJournalAttendance.mockResolvedValue([
      { lesson: 'l1', student: 'x', status: 'absent' }, { lesson: 'l1', student: 'y', status: 'present' },
    ]);
    const onBack = vi.fn();
    setup({ onBack });
    expect(await screen.findByRole('heading', { name: 'Контрольная по углам' })).toBeVisible();
    expect(await screen.findByText('1 из 3')).toBeVisible();
    expect(screen.getByText('На уроке были, но не сдали:').parentElement).toHaveTextContent('Громова Вера');
    expect(screen.getByText(/Не были на уроке:/)).toHaveTextContent('Волков Борис');
    expect(screen.getByText('10 БАЗА')).toBeVisible();
    expect(screen.queryByRole('combobox', { name: 'Выдача' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '← Мои работы' }));
    expect(onBack).toHaveBeenCalled();
  });

  it('несколько выдач: сначала все вместе, можно выбрать одну', async () => {
    api.getSessionsByWork.mockResolvedValue([S2, S1]);
    api.getAttemptsBySessionsFull.mockResolvedValue([attempt('a', 's1', 'Белова Анна'), attempt('b', 's2', 'Волков Борис')]);
    api.getAttemptsBySession.mockResolvedValue([attempt('b', 's2', 'Волков Борис')]);
    setup();
    expect(await screen.findByRole('button', { name: 'Белова Анна' })).toBeVisible();
    expect(api.getAttemptsBySessionsFull.mock.calls[0][0]).toEqual(['s2', 's1']);
    fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Выдача' }));
    fireEvent.click(await screen.findByText(/Выдача 2 — .* · приём открыт/, { selector: '.ant-select-item-option-content' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Белова Анна' })).toBeNull());
    expect(await screen.findByRole('button', { name: 'Волков Борис' })).toBeVisible();
    expect(api.getAttemptsBySession.mock.calls[0][0]).toBe('s2');
  });

  it('сбой чтения выдач — ошибка с повтором, а не «работа не выдана»', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    api.getSessionsByWork.mockRejectedValueOnce(new Error('Нет связи')).mockResolvedValue([]);
    setup();
    expect(await screen.findByText(/Не удалось открыть результаты/)).toBeVisible();
    expect(screen.queryByText(/ещё не выдана/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));
    expect(await screen.findByText(/ещё не выдана/)).toBeVisible();
    log.mockRestore();
  });

  it('тест открывается по своему адресу', async () => {
    api.getMCTest.mockResolvedValue({ id: 'm1', title: 'Устный счёт', variants: [{ number: 1, tasks: [] }] });
    api.getSessionsByMCTest.mockResolvedValue([{ ...S1, work: '', mc_test: 'm1' }]);
    api.getSession.mockResolvedValue({ ...S1, work: '', mc_test: 'm1' });
    api.getAttemptsBySession.mockResolvedValue([]);
    setup({ workId: undefined, testId: 'm1' });
    expect(await screen.findByRole('heading', { name: 'Устный счёт' })).toBeVisible();
    expect(await screen.findByText('Пока никто не сдал')).toBeVisible();
    expect(api.getWork).not.toHaveBeenCalled();
  });
});
