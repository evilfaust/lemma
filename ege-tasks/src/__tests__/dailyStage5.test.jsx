import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from 'antd';
import { MemoryRouter } from 'react-router-dom';
import {
  DAILY_WORK_FOLDER, cardsCheckboxLabel, folderError, newWorkId, saveWorkSummary, workFolderOptions,
} from '../utils/dailySaveWork';
import {
  controlDefaults, controlPatch, controlRef, creditTargets, dailyPercent, planDailyCredit, targetState, valueFromPercent,
} from '../utils/dailyJournalActions';
import { buildGrid, indexMarks, summarizeRow } from '../utils/classJournal';
import { isDailyControlColumn, keepForDailyFilter } from '../utils/journalDailyFilter';

// Этап 5 DAILY_TESTS_REDESIGN.md: тест → работа, контрольный, зачёт за работу.

const api = vi.hoisted(() => ({ manageDailyTests: vi.fn(), getWorks: vi.fn() }));
const navigate = vi.hoisted(() => vi.fn());
vi.mock('../shared/services/pocketbase', () => ({ api }));
vi.mock('react-router-dom', async (orig) => ({ ...(await orig()), useNavigate: () => navigate }));
import DailySaveWorkModal from '../components/workspace/daily-tests/DailySaveWorkModal';
import JournalDailyActions, { dailyMenuItems } from '../components/workspace/journal/JournalDailyActions';

beforeEach(() => { vi.clearAllMocks(); });

describe('«Сохранить как работу»: правила окна', () => {
  it('id работы — 15 символов a-z0-9, папки — ЕДТ первой', () => {
    expect(newWorkId()).toMatch(/^[a-z0-9]{15}$/);
    expect(newWorkId(() => 0.9999)).toBe('9'.repeat(15));
    expect(workFolderOptions([{ folder: 'Б' }, { folder: ' А ' }, { folder: '' }, { folder: DAILY_WORK_FOLDER }, {}]))
      .toEqual([DAILY_WORK_FOLDER, 'А', 'Б']);
    expect(folderError('x'.repeat(101))).toMatch(/100/);
    expect(folderError('  папка  ')).toBe('');
  });

  it('сводка честно говорит, что войдёт в работу', () => {
    expect(saveWorkSummary({ tasks: 21, cards: 0 }, false)).toBe('Все задания из банка задач');
    expect(saveWorkSummary({ tasks: 21, cards: 3 }, false)).toBe('18 из 21 заданий: задания генераторов не войдут');
    expect(saveWorkSummary({ tasks: 21, cards: 1, variants: 2 }, true)).toBe('Задания банка и 1 нов. карточка банка · вариантов: 2');
    expect(saveWorkSummary({ tasks: 21, cards: 1, edited: 1 }, false)).toBe('20 из 21 заданий: изменённые в тесте задания не войдут');
    expect(saveWorkSummary({ tasks: 21, cards: 3, edited: 1 }, false)).toBe('18 из 21 заданий: задания генераторов и изменённые в тесте не войдут');
    expect(cardsCheckboxLabel({ cards: 3, edited: 1 })).toBe('Создать карточки банка для заданий генераторов (2) и изменённых в тесте заданий (1) в их темах');
    expect(cardsCheckboxLabel({ cards: 2, edited: 0 })).toBe('Создать карточки банка для заданий генераторов (2) в их темах');
  });
});

const renderModal = (test = { id: 't1', title: 'Понедельник' }) => render(
  <MemoryRouter><App><DailySaveWorkModal test={test} onClose={vi.fn()} /></App></MemoryRouter>,
);

describe('окно «Сохранить как работу»', () => {
  it('карточки банка — только по галочке; повтор с тем же id работы', async () => {
    api.manageDailyTests.mockImplementation(async (action) => (action === 'work_preview'
      ? { title: 'Понедельник', variants: 1, tasks: 21, cards: 2, saved: [{ id: 'w0', title: 'Раньше', folder: '' }] }
      : { work: { id: 'w1', title: 'Понедельник', folder: DAILY_WORK_FOLDER }, cards: 2, skipped: 0 }));
    api.getWorks.mockResolvedValue([{ folder: 'Контрольные' }]);
    renderModal();
    await screen.findByText('19 из 21 заданий: задания генераторов не войдут');
    expect(screen.getByText('Раньше')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('checkbox'));
    expect(screen.getByText('Задания банка и 2 нов. карточки банка')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить работу' }));
    await screen.findByText(/в «Моих работах», папка «Домашние тесты»/);
    const call = api.manageDailyTests.mock.calls.find(([action]) => action === 'save_work')[1];
    expect(call).toMatchObject({ id: 't1', title: 'Понедельник', folder: DAILY_WORK_FOLDER, with_cards: true });
    expect(call.work_id).toMatch(/^[a-z0-9]{15}$/);
    fireEvent.click(screen.getByRole('button', { name: 'Открыть работу' }));
    expect(navigate).toHaveBeenCalledWith('/app/works/w1/edit');
  });

  it('тест только из генераторов без галочки не сохраняется', async () => {
    api.manageDailyTests.mockResolvedValue({ title: 'Т', variants: 1, tasks: 21, cards: 21, saved: [] });
    api.getWorks.mockResolvedValue([]);
    renderModal();
    await screen.findByText('0 из 21 заданий: задания генераторов не войдут');
    expect(screen.getByRole('button', { name: 'Сохранить работу' })).toBeDisabled();
    fireEvent.click(screen.getByRole('checkbox'));
    expect(screen.getByRole('button', { name: 'Сохранить работу' })).toBeEnabled();
  });
});

const daily = { key: 'd:t1', id: 'c1', title: 'ЕДТ №1', dailyTestId: 't1', online: true, source: 'daily_test', scale: 'percent', ref: { type: 'daily_test', id: 't1' }, weight: 1 };
const virtualDaily = { key: 'd:t2', id: null, virtual: true, title: 'ЕДТ №2', dailyTestId: 't2', online: true, source: 'daily_test', ref: null, weight: 1 };

describe('«Отметить контрольным»', () => {
  it('ссылка сохраняет тест, по умолчанию вес ×2 и пороги колонки', () => {
    expect(controlRef(virtualDaily, true)).toEqual({ type: 'daily_test', id: 't2', control: true });
    expect(controlDefaults(daily)).toMatchObject({ control: true, weight: 2, t5: 85, t4: 65, t3: 45 });
    const patch = controlPatch(daily, { control: true, weight: 3, t5: 90, t4: 70, t3: 50 });
    expect(patch).toEqual({ ref: { type: 'daily_test', id: 't1', control: true }, weight: 3, thresholds: { 5: 90, 4: 70, 3: 50 }, no_avg: false, category: 'Контрольная' });
    const control = { ...daily, ...patch };
    expect(isDailyControlColumn(control)).toBe(true);
    expect(keepForDailyFilter(control, 'no_daily')).toBe(true);
    expect(controlDefaults(control).weight).toBe(3);
    expect(controlPatch(control, { control: false })).toEqual({ ref: { type: 'daily_test', id: 't1', control: false } });
  });

  it('контрольный идёт в средний с весом и порогами колонки', () => {
    const control = { ...daily, weight: 3, thresholds: { 5: 90, 4: 70, 3: 50 }, ref: { ...daily.ref, control: true } };
    const work = { key: 'm:w', id: 'cw', title: 'Работа', scale: 'grade', weight: 1 };
    const marks = indexMarks([{ col: 'c1', student: 's1', value: '80' }, { col: 'cw', student: 's1', value: '5' }]);
    const grid = buildGrid([{ id: 's1', name: 'Аня' }], [control, work], marks, new Map(), { views: false });
    expect(grid.rows[0].cells[0].grade).toBe(4); // 80 % при пороге «5» от 90
    expect(summarizeRow([control, work], grid.rows[0].cells).avg).toBeCloseTo((4 * 3 + 5) / 4);
  });

  it('пункты меню и окно контрольного', async () => {
    expect(dailyMenuItems({ title: 'Работа' }, { manage: true, writable: true })).toEqual([]);
    expect(dailyMenuItems(daily, { manage: false, writable: true }).map(i => i.key)).toEqual(['daily-credit']);
    expect(dailyMenuItems(daily, { manage: true, writable: true }).map(i => i.key)).toEqual(['daily-control', 'daily-credit']);
    const onSave = vi.fn().mockResolvedValue();
    const onClose = vi.fn();
    render(<App><JournalDailyActions action={{ key: 'daily-control', col: daily }} onSaveControl={onSave} onClose={onClose} /></App>);
    fireEvent.change(screen.getByLabelText('«5» от'), { target: { value: '90' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(onSave.mock.calls[0][1]).toMatchObject({ ref: { control: true }, weight: 2, thresholds: { 5: 90, 4: 65, 3: 45 } });
  });
});

describe('«Зачесть за работу»', () => {
  it('процент ЕДТ, состояние цели и перевод в шкалу работы', () => {
    expect(dailyPercent({ kind: 'online', status: { kind: 'passed', pct: 81 } })).toBe(81);
    expect(dailyPercent({ kind: 'override', value: 70 })).toBe(70);
    expect(dailyPercent({ kind: 'online', status: { kind: 'overdue', pct: null } })).toBeNull();
    expect(dailyPercent({ kind: 'absent', absent: true })).toBeNull();
    expect(targetState({ kind: 'manual', value: 4 })).toBe('own');
    expect(targetState({ kind: 'manual', stored: 'н', absent: true, value: null })).toBe('empty');
    expect(targetState({ kind: 'manual', skip: true })).toBe('skip');
    expect(targetState({ kind: 'online', status: { kind: 'failed', pct: 10 } })).toBe('own');
    expect(targetState({ kind: 'online', status: { kind: 'overdue' } })).toBe('empty');
    expect(valueFromPercent({ scale: 'grade' }, 81)).toBe('4');
    expect(valueFromPercent({ scale: 'points', max_score: 20 }, 81)).toBe('16');
    expect(valueFromPercent({ scale: 'points', max_score: 7 }, 50)).toBe('3.5');
    expect(valueFromPercent({ scale: 'pass' }, 44)).toBe('0');
    expect(valueFromPercent({ source: 'work' }, 80.6)).toBe('81');
  });

  it('цели — работы класса без ЕДТ, аттестаций и подсказок интенсива', () => {
    const cols = [daily, { key: 'w:1', title: 'Контрольная' }, { key: 'm:a', title: 'Четверть', period: '2026-09-01..2026-10-26' },
      { key: 'm:d', title: 'За день', blockId: 'b', role: 'day' }, { key: 'm:t', title: 'Итог', blockId: 'b', role: 'total' }];
    expect(creditTargets(cols).map(c => c.title)).toEqual(['Контрольная', 'Итог']);
  });

  it('зачитывает только тем, у кого нет своего результата, с комментарием-источником', () => {
    const target = { key: 'm:k', title: 'Контрольная', scale: 'grade' };
    const plan = planDailyCredit([
      { student: { id: 'a' }, daily: { kind: 'online', status: { kind: 'passed', pct: 90 } }, target: { kind: 'empty' } },
      { student: { id: 'b' }, daily: { kind: 'online', status: { kind: 'passed', pct: 60 } }, target: { kind: 'manual', value: 5 } },
      { student: { id: 'c' }, daily: { kind: 'online', status: { kind: 'overdue' } }, target: { kind: 'empty' } },
      { student: { id: 'd' }, daily: { kind: 'online', status: { kind: 'late', pct: 50 } }, target: { kind: 'manual', stored: 'н', absent: true, comment: 'болел' } },
    ], { dailyColumn: daily, targetColumn: target });
    expect(plan.map(r => [r.student.id, r.write, r.value || r.reason])).toEqual([
      ['a', true, '5'], ['b', false, 'есть свой результат'], ['c', false, 'нет результата ЕДТ'], ['d', true, '3'],
    ]);
    expect(plan[0].comment).toBe('Зачтено по ЕДТ «ЕДТ №1»: 90 %');
    expect(plan[3].comment).toBe('Зачтено по ЕДТ «ЕДТ №1»: 50 % · было: н · болел');
  });

  it('окно зачёта пишет отметки в колонку работы', async () => {
    const work = { key: 'm:k', id: 'ck', title: 'Контрольная', scale: 'grade', weight: 1 };
    const marks = indexMarks([{ col: 'c1', student: 's1', value: '90' }, { col: 'c1', student: 's2', value: '70' }, { col: 'ck', student: 's2', value: '5' }]);
    const onWrite = vi.fn().mockResolvedValue();
    render(<App><JournalDailyActions action={{ key: 'daily-credit', col: { ...daily, online: false } }} onClose={vi.fn()} onWrite={onWrite}
      columns={[daily, work]} students={[{ id: 's1', name: 'Аня' }, { id: 's2', name: 'Боря' }]} marksIndex={marks} onlineCells={new Map()} attendance={new Map()} /></App>);
    expect(screen.getByRole('button', { name: /Зачесть · 0/ })).toBeDisabled();
    fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Работа класса' }));
    fireEvent.click(await screen.findByTitle('Контрольная'));
    expect(await screen.findByText('есть свой результат')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Зачесть · 1/ }));
    await waitFor(() => expect(onWrite).toHaveBeenCalled());
    expect(onWrite.mock.calls[0][0]).toEqual([{ col: work, student: { id: 's1', name: 'Аня' }, value: '5', comment: 'Зачтено по ЕДТ «ЕДТ №1»: 90 %' }]);
  });
});
