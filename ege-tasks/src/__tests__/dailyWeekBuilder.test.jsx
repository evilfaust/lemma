import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { App } from 'antd';

const api = vi.hoisted(() => ({ manageDailyTests: vi.fn(), getDailyTestPreview: vi.fn() }));
vi.mock('../shared/services/pocketbase', () => ({ api }));
const reference = vi.hoisted(() => {
  const topics = Array.from({ length: 21 }, (_, i) => ({ id: `topic${i + 1}`, ege_number: i + 1, title: `Тема ${i + 1}` }));
  return { egeBaseTopics: topics, topics, subtopics: [
    { id: 'sub7a', topic: 'topic7', name: 'Арифметическая прогрессия' }, { id: 'sub7b', topic: 'topic7', name: 'Геометрическая прогрессия' },
  ] };
});
vi.mock('../contexts/ReferenceDataContext', () => ({ useReferenceData: () => reference }));
const auth = vi.hoisted(() => ({ value: null }));
vi.mock('../contexts/AuthContext', () => ({ useOptionalAuth: () => auth.value }));
const generators = vi.hoisted(() => ({
  defaultGenerators: topic => Number(topic.ege_number) === 7 ? [{ id: 'gen7', label: 'Прогрессии' }] : [],
  generatorsForTopic: vi.fn(),
  generateEgeBaseTask: vi.fn(),
  pickRandomGenerator: vi.fn((available, current) => (available.find(g => g.id !== current) || available[0])?.id ?? null),
}));
vi.mock('../utils/egeBaseGeneratedTasks', () => generators);
vi.mock('../components/MathRenderer', () => ({ default: ({ text }) => <div>{text}</div> }));
vi.mock('../components/TaskSelectModal', () => ({
  default: ({ visible, initialFilters, excludeIds, onSelect }) => visible
    ? <div data-testid="bank-picker" data-topic={initialFilters?.topic} data-exclude={excludeIds.join(',')}>
      <button onClick={() => onSelect({ id: 'bank-new' })}>Выбрать задачу банка</button></div> : null,
}));

import DailyWeekBuilder from '../components/workspace/daily-tests/DailyWeekBuilder';
import DailyWeekReview from '../components/workspace/daily-tests/DailyWeekReview';

const series = { id: 'series', title: 'ЕДТ · база', group_name: '11 А', exam_type: 'base' };
const students = [{ id: 'a', name: 'Иванов Иван' }, { id: 'b', name: 'Петров Пётр' }];
const pick = async (label, option) => {
  fireEvent.mouseDown(screen.getByRole('combobox', { name: label }));
  const dropdown = await waitFor(() => {
    const open = [...document.querySelectorAll('.ant-select-dropdown')].filter(item => !item.classList.contains('ant-select-dropdown-hidden'));
    if (!open.length) throw new Error('нет списка');
    return open.at(-1);
  });
  fireEvent.click(within(dropdown).getByText(option, { selector: '.ant-select-item-option-content' }));
};
beforeEach(() => { vi.clearAllMocks(); auth.value = null; generators.generatorsForTopic.mockImplementation(generators.defaultGenerators); });

describe('DailyWeekBuilder', () => {
  it('план с подтемами и генератором: задачи генератора по одной на тест, сервер получает план', async () => {
    generators.generateEgeBaseTask.mockImplementation(async () => ({ statement_md: `Задача ${generators.generateEgeBaseTask.mock.calls.length}`, answer: '5' }));
    api.manageDailyTests.mockResolvedValue({ tests: [{ id: 'd1' }, { id: 'd2' }, { id: 'd3' }] });
    const onBuilt = vi.fn();
    render(<App><DailyWeekBuilder series={series} students={students} onBuilt={onBuilt} onCancel={vi.fn()} /></App>);
    expect(screen.getByText(/весь номер — 21/, { selector: '.dwb-footer span' })).toBeInTheDocument();
    await pick('Подтемы задания 7', 'Арифметическая прогрессия');
    await pick('Источник задания 7', 'Прогрессии');
    expect(screen.getByRole('combobox', { name: 'Источник задания 1' }).closest('.ant-select')).toHaveClass('ant-select-disabled');
    expect(screen.getByText(/весь номер — 20, генератор — 1/, { selector: '.dwb-footer span' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Закрыть приём по сроку' }));
    fireEvent.click(screen.getByRole('button', { name: /Подобрать задачи/ }));
    await waitFor(() => expect(onBuilt).toHaveBeenCalledWith([{ id: 'd1' }, { id: 'd2' }, { id: 'd3' }]));
    expect(generators.generateEgeBaseTask).toHaveBeenCalledTimes(3);
    const call = generators.generateEgeBaseTask.mock.calls[0][0];
    expect(call).toMatchObject({ generatorId: 'gen7', selectedSubtopics: ['sub7a'], topic: { id: 'topic7', exam_type: 'ege_base' } });
    expect(generators.generateEgeBaseTask.mock.calls[2][0].used).toBe(call.used); // общий набор — без повторов между тестами
    const [action, body] = api.manageDailyTests.mock.calls[0];
    expect(action).toBe('generate_week');
    expect(body.plan).toEqual({ 7: { subtopics: ['sub7a'], generator: 'gen7' } });
    expect(body.generated[7]).toHaveLength(3);
    expect(body.items).toHaveLength(3);
    expect(body.items.every(item => item.strict_deadline && item.recipients === null)).toBe(true);
  });

  it('смена подтем сбрасывает генератор; «Весь номер у всех» очищает план', async () => {
    render(<App><DailyWeekBuilder series={series} students={students} onBuilt={vi.fn()} onCancel={vi.fn()} /></App>);
    await pick('Источник задания 7', 'Прогрессии');
    expect(screen.getByText(/генератор — 1/, { selector: '.dwb-footer span' })).toBeInTheDocument();
    await pick('Подтемы задания 7', 'Геометрическая прогрессия');
    expect(screen.getByText(/весь номер — 20, подтемы — 1\./, { selector: '.dwb-footer span' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Весь номер у всех' }));
    expect(screen.getByText(/весь номер — 21\./, { selector: '.dwb-footer span' })).toBeInTheDocument();
  });

  it('🎲 у номера и «Случайно всем» выбирают генератор; полное название видно под строкой', async () => {
    generators.generatorsForTopic.mockImplementation(topic => Number(topic.ege_number) === 7
      ? [{ id: 'gen7', label: 'Прогрессии: найти член по формуле', subtopic: 'Арифметическая прогрессия' }, { id: 'gen7b', label: 'Сумма членов', subtopic: 'Арифметическая прогрессия' }] : []);
    render(<App><DailyWeekBuilder series={series} students={students} onBuilt={vi.fn()} onCancel={vi.fn()} /></App>);
    expect(screen.getByRole('button', { name: 'Случайный сюжет задания 1' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Случайный сюжет задания 7' }));
    expect(screen.getByText(/Новая задача: Прогрессии: найти член по формуле/, { selector: '.dwb-number-gen' })).toBeInTheDocument();
    expect(screen.getByText(/генератор — 1/, { selector: '.dwb-footer span' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Случайно всем/ }));
    expect(screen.getByText(/Новая задача: Сумма членов/, { selector: '.dwb-number-gen' })).toBeInTheDocument();
    expect(screen.getByText(/весь номер — 20, генератор — 1/, { selector: '.dwb-footer span' })).toBeInTheDocument();
  });

  it('пустой список учеников и сервер с ошибкой не закрывают окно', async () => {
    api.manageDailyTests.mockRejectedValue(new Error('Мало задач в №7: добавьте подтемы'));
    const onBuilt = vi.fn();
    render(<App><DailyWeekBuilder series={series} students={students} onBuilt={onBuilt} onCancel={vi.fn()} /></App>);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Весь класс' }));
    expect(screen.getByRole('combobox', { name: 'Получатели недели' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Подобрать задачи/ }));
    await waitFor(() => expect(api.manageDailyTests).toHaveBeenCalledTimes(1));
    expect(api.manageDailyTests.mock.calls[0][1].items[0].recipients).toEqual(['a', 'b']);
    expect(await screen.findByText('Мало задач в №7: добавьте подтемы')).toBeInTheDocument();
    expect(onBuilt).not.toHaveBeenCalled();
    document.querySelectorAll('.dwb-recipients .ant-select-selection-item-remove').forEach(item => fireEvent.click(item));
    expect(screen.getByText('Выберите хотя бы одного ученика')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Подобрать задачи/ })).toBeDisabled();
  });

  it('без всех тем базы собрать нельзя', () => {
    const saved = reference.egeBaseTopics;
    reference.egeBaseTopics = saved.filter(topic => topic.ege_number !== 21);
    try {
      render(<App><DailyWeekBuilder series={series} students={students} onBuilt={vi.fn()} onCancel={vi.fn()} /></App>);
      expect(screen.getByText('В банке есть не все темы базы с 1 по 21')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Подобрать задачи/ })).toBeDisabled();
    } finally { reference.egeBaseTopics = saved; }
  });
});

const task = (number, extra = {}) => ({ key: `k${number}`, number, topic: `topic${number}`, source_task: `bank${number}`,
  statement_md: `Условие ${number}`, answer: String(number), ...extra });
const preview = (id, state = 'draft', plan = {}) => ({
  test: { id, title: `Тест ${id}`, state, opens_at: '2026-12-07T05:00:00Z', deadline: '2026-12-08T19:00:00Z', recipients: null },
  snapshot: { content_revision: 2, generation: { request: { plan } }, variants: [{ number: 1, tasks: [task(1), task(7, { generator: 'gen7' })] }] },
  file_token: 'tok',
});

describe('DailyWeekReview', () => {
  const mount = props => render(<App><DailyWeekReview testIds={['d1', 'd2']} canEdit onOpenEditor={vi.fn()} onPublished={vi.fn()} onClose={vi.fn()} {...props} /></App>);
  beforeEach(() => {
    api.getDailyTestPreview.mockImplementation(async id => preview(id, 'draft', { 7: { subtopics: ['sub7a'], generator: 'gen7' } }));
  });

  it('«Другая» без генератора — замена банком с ревизией; с генератором — новая задача генератора', async () => {
    api.manageDailyTests.mockImplementation(async (action, body) => ({ test: preview(body.id).test, content_revision: 3,
      task: task(body.number, { statement_md: body.mode === 'generated' ? 'Новая генерация' : 'Новая из банка' }) }));
    generators.generateEgeBaseTask.mockResolvedValue({ statement_md: 'Из генератора', answer: '9' });
    mount();
    expect(await screen.findByText('Условие 1')).toBeInTheDocument();
    const rows = () => [...document.querySelectorAll('.ant-tabs-tabpane-active .dwr-task')];
    fireEvent.click(within(rows()[0]).getByRole('button', { name: /Другая/ }));
    expect(await screen.findByText('Новая из банка')).toBeInTheDocument();
    expect(api.manageDailyTests).toHaveBeenLastCalledWith('replace_task', { id: 'd1', number: 1, mode: 'another', expected_revision: 2 });
    fireEvent.click(within(rows()[1]).getByRole('button', { name: /Другая/ }));
    expect(await screen.findByText('Новая генерация')).toBeInTheDocument();
    expect(generators.generateEgeBaseTask.mock.calls[0][0]).toMatchObject({ generatorId: 'gen7', selectedSubtopics: ['sub7a'] });
    expect([...generators.generateEgeBaseTask.mock.calls[0][0].used]).toContain('Условие 7');
    // ревизия взята из ответа сервера — следующая замена не получит «тест изменился»
    expect(api.manageDailyTests).toHaveBeenLastCalledWith('replace_task', { id: 'd1', number: 7, mode: 'generated', expected_revision: 3,
      task: { statement_md: 'Из генератора', answer: '9' } });
  });

  it('«Из банка» ищет в теме номера без задач теста, «Править» меняет только тест', async () => {
    api.manageDailyTests.mockImplementation(async (action, body) => ({ test: preview(body.id).test, content_revision: 3,
      task: task(body.number, body.mode === 'edit' ? { statement_md: body.statement_md, answer: body.answer, edited: true } : { statement_md: 'Выбрана в банке' }) }));
    mount();
    await screen.findByText('Условие 1');
    const rows = () => [...document.querySelectorAll('.ant-tabs-tabpane-active .dwr-task')];
    fireEvent.click(within(rows()[0]).getByRole('button', { name: /Из банка/ }));
    const picker = screen.getByTestId('bank-picker');
    expect(picker).toHaveAttribute('data-topic', 'topic1');
    expect(picker).toHaveAttribute('data-exclude', 'bank1,bank7');
    fireEvent.click(within(picker).getByRole('button'));
    expect(await screen.findByText('Выбрана в банке')).toBeInTheDocument();
    expect(api.manageDailyTests).toHaveBeenLastCalledWith('replace_task', { id: 'd1', number: 1, mode: 'task', expected_revision: 2, task_id: 'bank-new' });

    fireEvent.click(within(rows()[1]).getByRole('button', { name: /Править/ }));
    // в тестовой среде у окон общий aria-labelledby — ищем окно по заголовку
    const dialog = (await screen.findByText('Править задание №7')).closest('.ant-modal');
    fireEvent.change(within(dialog).getByRole('textbox', { name: 'Ответ задания' }), { target: { value: '' } });
    expect(within(dialog).getByRole('button', { name: /Сохранить в тесте/ })).toBeDisabled();
    fireEvent.change(within(dialog).getByRole('textbox', { name: 'Условие задания' }), { target: { value: 'Исправленное условие' } });
    fireEvent.change(within(dialog).getByRole('textbox', { name: 'Ответ задания' }), { target: { value: '12' } });
    fireEvent.click(within(dialog).getByRole('button', { name: /Сохранить в тесте/ }));
    await waitFor(() => expect(api.manageDailyTests).toHaveBeenLastCalledWith('replace_task', { id: 'd1', number: 7, mode: 'edit', expected_revision: 3,
      statement_md: 'Исправленное условие', answer: '12' }));
    expect(await screen.findByText('изменено в тесте')).toBeInTheDocument();
  });

  it('редактор банка: «Править» по умолчанию исправляет и карточку банка, галочку можно снять', async () => {
    auth.value = { canEdit: true };
    api.manageDailyTests.mockImplementation(async (action, body) => ({ test: preview(body.id).test, content_revision: 3,
      task: task(body.number, { statement_md: body.statement_md, answer: body.answer, edited: true, bank_fixed: !!body.fix_bank }) }));
    mount();
    await screen.findByText('Условие 1');
    const rows = () => [...document.querySelectorAll('.ant-tabs-tabpane-active .dwr-task')];
    fireEvent.click(within(rows()[1]).getByRole('button', { name: /Править/ }));
    let dialog = (await screen.findByText('Править задание №7')).closest('.ant-modal');
    const box = within(dialog).getByRole('checkbox', { name: /Исправить и в банке задач/ });
    expect(box).toBeChecked();
    fireEvent.change(within(dialog).getByRole('textbox', { name: 'Ответ задания' }), { target: { value: '13' } });
    fireEvent.click(within(dialog).getByRole('button', { name: /Исправить/ }));
    await waitFor(() => expect(api.manageDailyTests).toHaveBeenLastCalledWith('replace_task', expect.objectContaining({ number: 7, mode: 'edit', answer: '13', fix_bank: true })));
    expect(await screen.findByText('исправлено в банке')).toBeInTheDocument();

    fireEvent.click(within(rows()[0]).getByRole('button', { name: /Править/ }));
    dialog = (await screen.findByText('Править задание №1')).closest('.ant-modal');
    fireEvent.click(within(dialog).getByRole('checkbox', { name: /Исправить и в банке задач/ }));
    expect(within(dialog).getByText(/станет новой карточкой банка/)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: /Сохранить в тесте/ }));
    await waitFor(() => expect(api.manageDailyTests).toHaveBeenLastCalledWith('replace_task', expect.objectContaining({ number: 1, mode: 'edit' })));
    expect(api.manageDailyTests.mock.calls.at(-1)[1]).not.toHaveProperty('fix_bank');
  });

  it('публикует всю неделю одним пакетом черновиков', async () => {
    api.manageDailyTests.mockResolvedValue({});
    const onPublished = vi.fn();
    mount({ onPublished });
    await screen.findByText('Условие 1');
    fireEvent.click(screen.getByRole('button', { name: 'Опубликовать неделю' }));
    fireEvent.click(await screen.findByRole('button', { name: 'OK' }));
    await waitFor(() => expect(onPublished).toHaveBeenCalled());
    expect(api.manageDailyTests).toHaveBeenCalledExactlyOnceWith('publish', { ids: ['d1', 'd2'] });
  });

  it('опубликованные тесты только для чтения, ошибка замены не теряет задачу', async () => {
    api.getDailyTestPreview.mockImplementation(async id => preview(id, id === 'd1' ? 'published' : 'draft'));
    api.manageDailyTests.mockRejectedValue(new Error('Тест изменился — обновите проверку'));
    mount();
    await screen.findByText('Условие 1');
    expect(screen.getByText('Опубликован')).toBeInTheDocument();
    expect(document.querySelector('.ant-tabs-tabpane-active .dwr-task-actions')).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: /Тест d2/ }));
    const row = await waitFor(() => document.querySelector('.ant-tabs-tabpane-active .dwr-task'));
    fireEvent.click(within(row).getByRole('button', { name: /Другая/ }));
    expect(await screen.findByText('Тест изменился — обновите проверку')).toBeInTheDocument();
    expect(within(document.querySelector('.ant-tabs-tabpane-active')).getByText('Условие 1')).toBeInTheDocument();
  });

  it('viewer видит неделю без кнопок замены и публикации', async () => {
    mount({ canEdit: false });
    await screen.findByText('Условие 1');
    expect(screen.queryByRole('button', { name: /Другая/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Опубликовать неделю' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Открыть в редакторе' })).not.toBeInTheDocument();
  });
});
