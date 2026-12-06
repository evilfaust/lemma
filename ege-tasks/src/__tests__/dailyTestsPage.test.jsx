import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { App } from 'antd';
const api = vi.hoisted(() => ({ getDailyTests: vi.fn(), getDailyTestPreview: vi.fn(), getDailyTestReview: vi.fn(),
  manageDailyTests: vi.fn(), getTeachingGroups: vi.fn(), getWorks: vi.fn(), getDailyTestCoverage: vi.fn(), getDailyTestTemplate: vi.fn(), getDailyTestAnalytics: vi.fn() }));
vi.mock('../shared/services/pocketbase', () => ({ api }));
const auth = vi.hoisted(() => ({ canEdit: true }));
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('../components/MathRenderer', () => ({ default: ({ text }) => <div>{text}</div> }));
vi.mock('../components/TaskSelectModal', () => ({ default: () => null }));
const reference = vi.hoisted(() => ({
  egeBaseTopics: Array.from({ length: 21 }, (_, i) => ({ id: `topic${i + 1}`, ege_number: i + 1, title: `Тема ${i + 1}` })), subtopics: [], topics: [],
}));
vi.mock('../contexts/ReferenceDataContext', () => ({ useReferenceData: () => reference }));
import DailyTestsPage from '../components/workspace/daily-tests/DailyTestsPage';

const series = { id: 'series', title: 'ЕДТ · база', group: 'group', group_name: '11 А', exam_type: 'base', state: 'active' };
const test = { id: 'test', series: 'series', title: 'Тест понедельника', state: 'published', sequence: 1, opens_at: '2026-01-01T08:00:00Z', deadline: '2026-01-02T22:00:00Z' };
const assignment = { id: 'assignment', test: 'test', student: 'student', student_name: 'Иванов Иван', state: 'assigned', variant: 1, max_score: 21 };
const students = [{ id: 'student', name: 'Иванов Иван' }, { id: 'second', name: 'Петров Пётр' }];
beforeEach(() => {
  vi.resetAllMocks();
  auth.canEdit = true;
  api.getDailyTests.mockResolvedValue({ series: [series], tests: [test], assignments: [assignment], students });
  api.getTeachingGroups.mockResolvedValue([{ id: 'group', name: '11 А' }]);
  api.getWorks.mockResolvedValue([{ id: 'work', title: 'Полная база' }]);
  api.getDailyTestAnalytics.mockRejectedValue(new Error('Аналитика в этом тесте не нужна'));
  api.getDailyTestCoverage.mockResolvedValue({ tests: 1, untagged: 0, items: [{ id: 'topic', title: 'Неохваченная подтема', tasks: 0, tests: 0, recipients: 0 }] });
});

describe('учительский учёт ЕДТ', () => {
  it('база: «Собрать неделю» открывает подбор по номерам, «Из сохранённой работы» — окно без переключателя режимов', async () => {
    render(<App><DailyTestsPage /></App>);
    fireEvent.click(await screen.findByRole('button', { name: 'Собрать неделю' }));
    expect(await screen.findByText('2. Что отрабатываем')).toBeInTheDocument();
    expect(screen.getAllByRole('textbox', { name: 'Название теста' })).toHaveLength(3);
    expect(screen.getByRole('combobox', { name: 'Подтемы задания 21' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Отмена' }));
    await waitFor(() => expect(screen.queryByText('2. Что отрабатываем')).not.toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'Из сохранённой работы' }));
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
    expect(screen.queryByRole('spinbutton', { name: 'Вариантов на тест' })).not.toBeInTheDocument();
    expect(screen.getAllByRole('combobox', { name: 'Сохранённая работа' }).length).toBeGreaterThan(0);
    expect(api.manageDailyTests).not.toHaveBeenCalled();
  });
  it('пустой вариант виден в расписании и недоступен для публикации', async () => {
    api.getDailyTests.mockResolvedValue({ series: [series], tests: [{ ...test, state: 'draft', variants_count: 0 }], assignments: [], students });
    render(<App><DailyTestsPage /></App>);
    expect(await screen.findByRole('button', { name: 'Собрать вариант' })).toBeInTheDocument();
    expect(screen.getByText(/Вариант ещё не собран/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Опубликовать' })).toBeDisabled();
  });

  it('собирает неделю без публикации и при повторе после ошибки сохраняет ID пакета', async () => {
    api.manageDailyTests.mockRejectedValueOnce(new Error('Временно нет связи')).mockResolvedValue({ tests: [] });
    render(<App><DailyTestsPage /></App>);
    fireEvent.click(await screen.findByRole('button', { name: 'Собрать неделю' }));
    fireEvent.click(await screen.findByRole('button', { name: /Подобрать задачи/ }));
    await screen.findByText('Временно нет связи');
    const first = api.manageDailyTests.mock.calls[0];
    expect(first[0]).toBe('generate_week');
    expect(first[1]).toMatchObject({ series: 'series', plan: {}, avoid_days: 28 });
    expect(first[1]).not.toHaveProperty('template');
    expect(first[1].items).toHaveLength(3);
    expect(new Set(first[1].items.map(item => item.id)).size).toBe(3);
    fireEvent.click(screen.getByRole('button', { name: /Подобрать задачи/ }));
    await waitFor(() => expect(api.manageDailyTests).toHaveBeenCalledTimes(2));
    expect(api.manageDailyTests.mock.calls[1]).toEqual(first);
  });
  it('сохраняет даты черновика из редактора без требования исходной работы', async () => {
    api.getDailyTests.mockResolvedValue({ series: [series], tests: [{ ...test, state: 'draft', source_work: '', variants_count: 0 }], assignments: [], students });
    api.manageDailyTests.mockResolvedValue({});
    render(<App><DailyTestsPage /></App>);
    fireEvent.click(await screen.findByRole('button', { name: 'Даты и получатели' }));
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить черновики' }));
    await waitFor(() => expect(api.manageDailyTests).toHaveBeenCalledWith('edit_draft', expect.objectContaining({ id: 'test', work: '' })));
  });
  it('ошибка чтения не изображается как пустой класс или нулевая сдача', async () => {
    api.getDailyTests.mockRejectedValue(new Error('Нет связи с сервером'));
    render(<App><DailyTestsPage /></App>);
    expect(await screen.findByText('Нет связи с сервером')).toBeInTheDocument();
    expect(screen.queryByText('Создайте серию для класса')).not.toBeInTheDocument();
    expect(screen.queryByText('0/0')).not.toBeInTheDocument();
  });
  it('показывает учеников без попыток и открывает персональное назначение', async () => {
    api.getDailyTestReview.mockResolvedValue({ test, assignment: { ...assignment, responses: {}, results: [] }, tasks: [] });
    render(<App><DailyTestsPage /></App>);
    await screen.findByRole('button', { name: 'Тест понедельника' });
    fireEvent.click(screen.getByRole('tab', { name: 'Выполнение' }));
    expect(await screen.findByText('Иванов Иван')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Просрочен' }));
    const dialog = (await screen.findByText('вариант 1')).closest('.ant-modal');
    expect(within(dialog).getAllByRole('tab').map(tab => tab.textContent)).toEqual(['Ответы', 'Срок и освобождение', 'Попытки и зачёт']);
    expect(screen.queryByText('Причина изменения')).not.toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('tab', { name: 'Срок и освобождение' }));
    expect(await screen.findByText('Причина изменения')).toBeInTheDocument();
    expect(api.getDailyTestReview).toHaveBeenCalledWith('assignment');
  });
  it('предпросмотр показывает сохранённый вариант до публикации', async () => {
    api.getDailyTestPreview.mockResolvedValue({ test, snapshot: { variants: [{ number: 1, tasks: [{ key: '1', number: 1, statement_md: 'Снимок условия', answer: '42' }] }] } });
    render(<App><DailyTestsPage /></App>);
    fireEvent.click(await screen.findByRole('button', { name: 'Тест понедельника' }));
    expect(await screen.findByText('Снимок условия')).toBeInTheDocument();
    expect(screen.getByText('Ответ: 42')).toBeInTheDocument();
    expect(api.manageDailyTests).not.toHaveBeenCalled();
  });
  it('удаляет отменённый тест только после подтверждения', async () => {
    api.getDailyTests.mockResolvedValue({ series: [series], tests: [{ ...test, state: 'cancelled', can_delete: true }], assignments: [], students });
    api.manageDailyTests.mockResolvedValue({ deleted: ['test'] });
    render(<App><DailyTestsPage /></App>);
    fireEvent.click(await screen.findByRole('button', { name: 'Удалить' }));
    expect(api.manageDailyTests).not.toHaveBeenCalled();
    const confirmation = await screen.findByRole('tooltip');
    expect(within(confirmation).getByText(/все назначения, ответы, результаты, история попыток, файлы и колонка журнала с отметками/)).toBeInTheDocument();
    fireEvent.click(within(confirmation).getByRole('button', { name: 'Удалить' }));
    await waitFor(() => expect(api.manageDailyTests).toHaveBeenCalledWith('delete', { ids: ['test'], confirmed: true }));
  });
  it('пакетное удаление выбирает черновики, отменённые с результатами и опубликованные', async () => {
    api.getDailyTests.mockResolvedValue({ series: [series], tests: [
      { ...test, id: 'draft', state: 'draft', can_delete: true },
      { ...test, id: 'cancelled', state: 'cancelled', can_delete: true },
      { ...test, id: 'history', state: 'cancelled', can_delete: true },
      { ...test, id: 'published', state: 'published', can_delete: true },
    ], assignments: [], students });
    api.manageDailyTests.mockResolvedValue({ deleted: ['published', 'history', 'cancelled', 'draft'] });
    render(<App><DailyTestsPage /></App>);
    await screen.findAllByRole('button', { name: 'Тест понедельника' });
    const [selectAll] = within(screen.getByRole('table')).getAllByRole('checkbox');
    fireEvent.click(selectAll);
    fireEvent.click(await screen.findByRole('button', { name: 'Удалить выбранные · 4' }));
    fireEvent.click(within(await screen.findByRole('tooltip')).getByRole('button', { name: 'Удалить' }));
    await waitFor(() => expect(api.manageDailyTests).toHaveBeenCalledWith('delete', { ids: ['published', 'history', 'cancelled', 'draft'], confirmed: true }));
  });
  it('сохраняет выбор получателей черновика и запрещает пустой список', async () => {
    api.getDailyTests.mockResolvedValue({ series: [series], tests: [{ ...test, state: 'draft', source_work: 'work', recipients: ['student'] }], assignments: [], students });
    api.manageDailyTests.mockResolvedValue({});
    render(<App><DailyTestsPage /></App>);
    fireEvent.click(await screen.findByRole('button', { name: 'Даты и получатели' }));
    const recipients = screen.getByRole('combobox', { name: 'Получатели теста' });
    fireEvent.mouseDown(recipients);
    fireEvent.click(await screen.findByText('Петров Пётр', { selector: '.ant-select-item-option-content' }));
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить черновики' }));
    await waitFor(() => expect(api.manageDailyTests).toHaveBeenCalledWith('edit_draft', expect.objectContaining({ recipients: ['student', 'second'] })));
    fireEvent.click(await screen.findByRole('button', { name: 'Даты и получатели' }));
    const dialog = screen.getByRole('dialog');
    const remove = dialog.querySelector('.ant-select-selection-item-remove');
    fireEvent.click(remove);
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить черновики' }));
    expect(await screen.findByText('Выберите хотя бы одного получателя для каждого теста')).toBeInTheDocument();
    expect(api.manageDailyTests).toHaveBeenCalledTimes(1);
  });
  it('позволяет добавить дополнительный тест и убрать лишний из недели', async () => {
    render(<App><DailyTestsPage /></App>);
    fireEvent.click(await screen.findByRole('button', { name: 'Из сохранённой работы' }));
    document.querySelectorAll('.dw-days [role="button"][aria-expanded="false"]').forEach(header => fireEvent.click(header));
    fireEvent.click(screen.getByRole('button', { name: /Нагрузка учеников/ }));
    expect(screen.getAllByRole('textbox', { name: 'Название теста' })).toHaveLength(3);
    expect(screen.getByText('Петров Пётр: 3')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Добавить тест/ }));
    expect(screen.getAllByRole('textbox', { name: 'Название теста' })).toHaveLength(4);
    expect(screen.getByText('Петров Пётр: 4')).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('button', { name: 'Убрать из недели' })[1]);
    expect(screen.getAllByRole('textbox', { name: 'Название теста' })).toHaveLength(3);
    fireEvent.click(screen.getAllByRole('button', { name: 'Убрать из недели' })[1]);
    expect(screen.getByText('Петров Пётр: 2')).toBeInTheDocument();
  });
  it('показывает ученика без назначений и даёт добавить его в опубликованный тест', async () => {
    api.manageDailyTests.mockResolvedValue({});
    render(<App><DailyTestsPage /></App>);
    fireEvent.click(await screen.findByRole('tab', { name: 'Выполнение' }));
    const row = (await screen.findByText('Петров Пётр')).closest('tr');
    expect(within(row).getByText('0')).toBeInTheDocument();
    expect(within(row).getByText('Не назначен')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Неделя' }));
    fireEvent.click(screen.getByRole('button', { name: 'Добавить учеников' }));
    fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Добавляемые ученики' }));
    expect(screen.queryByText('Иванов Иван', { selector: '.ant-select-item-option-content' })).not.toBeInTheDocument();
    fireEvent.click(await screen.findByText('Петров Пётр', { selector: '.ant-select-item-option-content' }));
    fireEvent.click(screen.getByRole('button', { name: 'Назначить тест' }));
    await waitFor(() => expect(api.manageDailyTests).toHaveBeenCalledWith('add_participants', { id: 'test', students: ['second'], deadline: '' }));
  });
  it('viewer не получает кнопки мутаций', async () => {
    auth.canEdit = false;
    api.getDailyTests.mockResolvedValue({ series: [series], tests: [{ ...test, state: 'draft', can_delete: true }], assignments: [], students });
    render(<App><DailyTestsPage /></App>);
    await screen.findByRole('button', { name: 'Тест понедельника' });
    for (const name of ['Удалить', 'Изменить', 'Опубликовать', 'Добавить учеников', 'Собрать неделю', 'Из сохранённой работы']) expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
  });
  it('viewer: окно назначения без вкладки срока, аналитика открывается с результатов', async () => {
    auth.canEdit = false;
    api.getDailyTestReview.mockResolvedValue({ test, assignment: { ...assignment, responses: { 1: '7' }, results: [{ key: '1', score: 1 }] },
      tasks: [{ key: '1', number: 1, statement_md: 'Условие первого', answer: '7' }] });
    render(<App><DailyTestsPage /></App>);
    await screen.findByRole('button', { name: 'Тест понедельника' });
    fireEvent.click(screen.getByRole('tab', { name: 'Выполнение' }));
    fireEvent.click(screen.getByRole('button', { name: 'Просрочен' }));
    const dialog = (await screen.findByText('вариант 1')).closest('.ant-modal');
    expect(within(dialog).getAllByRole('tab').map(tab => tab.textContent)).toEqual(['Ответы', 'Попытки и зачёт']);
    expect(within(dialog).getByText('Условие первого')).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Сохранить назначение' })).not.toBeInTheDocument();
    fireEvent.click(dialog.querySelector('.ant-modal-close'));
    fireEvent.click(screen.getByRole('tab', { name: 'Аналитика' }));
    await waitFor(() => expect(api.getDailyTestAnalytics).toHaveBeenCalled());
    expect(api.getDailyTestCoverage).not.toHaveBeenCalled();
  });
  it('архивирует серию с сохранением истории', async () => {
    api.manageDailyTests.mockResolvedValue({ ok: true });
    render(<App><DailyTestsPage /></App>);
    fireEvent.click(await screen.findByRole('button', { name: 'Настройки серии' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Архивировать серию' }));
    expect(api.manageDailyTests).not.toHaveBeenCalled();
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Архивировать серию?' })).getByRole('button', { name: 'Архивировать' }));
    await waitFor(() => expect(api.manageDailyTests).toHaveBeenCalledWith('series_state', { id: 'series', state: 'archived' }));
    expect(screen.getByRole('button', { name: 'Тест понедельника' })).toBeInTheDocument();
  });
  it('отчёт покрытия показывает и ещё не включённые подтемы', async () => {
    render(<App><DailyTestsPage /></App>);
    fireEvent.click(await screen.findByRole('tab', { name: 'Аналитика' }));
    fireEvent.click(await screen.findByText('Покрытие подтем'));
    expect(await screen.findByText('Неохваченная подтема')).toBeInTheDocument();
    expect(screen.getByText('Ещё не включена')).toBeInTheDocument();
    expect(api.getDailyTestCoverage).toHaveBeenCalledWith('series', { from: '', to: '' });
  });
  it('открывает очередь письменных работ и сохраняет баллы с ревизией', async () => {
    const pending = { ...assignment, state: 'submitted', grading_state: 'awaiting_review', revision: 2 };
    const task = { key: '14', number: 14, max_score: 2, statement_md: 'Докажите', solution_md: 'Закрытое решение', criteria_md: 'Критерии', grading_mode: 'manual', response_type: 'written' };
    api.getDailyTests.mockResolvedValue({ series: [series], tests: [test], assignments: [pending], students });
    api.getDailyTestReview.mockResolvedValue({ test, assignment: { ...pending, responses: { 14: 'Моё доказательство' }, results: [{ key: '14', score: null }] }, tasks: [task], files: [] });
    api.manageDailyTests.mockResolvedValue({});
    render(<App><DailyTestsPage /></App>);
    fireEvent.click(await screen.findByRole('tab', { name: 'Выполнение на проверку: 1' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Проверить' }));
    expect(await screen.findByText('Закрытое решение')).toBeInTheDocument();
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Балл за задание 14' }), { target: { value: '1' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Комментарий к заданию 14' }), { target: { value: 'Не обоснован переход' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить проверку' }));
    await waitFor(() => expect(api.manageDailyTests).toHaveBeenCalledWith('grade', { id: 'assignment', revision: 2, marks: [{ key: '14', score: 1, comment: 'Не обоснован переход' }] }));
  });
  it('подготавливает отдельную пересдачу без перезаписи первого результата', async () => {
    const graded = { ...assignment, state: 'submitted', grading_state: 'graded', score: 5 };
    api.getDailyTestReview.mockResolvedValue({ test, assignment: { ...graded, responses: {}, results: [] }, tasks: [] });
    api.manageDailyTests.mockResolvedValue({});
    render(<App><DailyTestsPage /></App>);
    await screen.findByRole('button', { name: 'Тест понедельника' });
    fireEvent.click(screen.getByRole('tab', { name: 'Выполнение' }));
    fireEvent.click(screen.getByRole('button', { name: 'Просрочен' }));
    fireEvent.click(await screen.findByRole('tab', { name: 'Попытки и зачёт' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Подготовить пересдачу' }));
    fireEvent.click(screen.getByRole('button', { name: 'Создать черновик' }));
    await waitFor(() => expect(api.manageDailyTests).toHaveBeenCalledWith('retake', expect.objectContaining({ assignment: 'assignment', id: expect.stringMatching(/^[a-f0-9]{15}$/) })));
  });
});

it('подготовка из сохранённых работ сохраняет выбор в каждой раскрываемой карточке', async () => {
  api.manageDailyTests.mockResolvedValue({ tests: [] });
  render(<App><DailyTestsPage /></App>);
  fireEvent.click(await screen.findByRole('button', { name: 'Из сохранённой работы' }));
  const headers = [...document.querySelectorAll('.dw-days .ant-collapse-header')];
  for (let i = 0; i < headers.length; i++) {
    if (headers[i].getAttribute('aria-expanded') !== 'true') fireEvent.click(headers[i]);
    const panel = headers[i].closest('.ant-collapse-item');
    fireEvent.mouseDown(within(panel).getByRole('combobox', { name: 'Сохранённая работа' }));
    const dropdown = document.querySelector('.ant-select-dropdown:not(.ant-select-dropdown-hidden)');
    fireEvent.click(within(dropdown).getByText('Полная база', { selector: '.ant-select-item-option-content' }));
    fireEvent.click(headers[i]);
  }
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить черновики' }));
  await waitFor(() => expect(api.manageDailyTests).toHaveBeenCalledTimes(1));
  const [action, body] = api.manageDailyTests.mock.calls[0];
  expect(action).toBe('prepare'); expect(body.items).toHaveLength(3);
  expect(body.items.every(item => item.work === 'work')).toBe(true);
});

it('смена понедельника сдвигает все даты с сохранением ID и индивидуальных получателей', async () => {
  api.manageDailyTests.mockRejectedValue(new Error('Проверка без записи'));
  render(<App><DailyTestsPage /></App>);
  fireEvent.click(await screen.findByRole('button', { name: 'Собрать неделю' }));
  fireEvent.click(await screen.findByRole('checkbox', { name: 'Весь класс' }));
  fireEvent.click(screen.getByRole('button', { name: /Подобрать задачи/ }));
  await waitFor(() => expect(api.manageDailyTests).toHaveBeenCalledTimes(1));
  const first = api.manageDailyTests.mock.calls[0][1];
  const monday = screen.getByRole('textbox', { name: 'Понедельник недели' });
  const before = new Date(first.items[0].opens_at); before.setUTCDate(before.getUTCDate() + 7);
  const iso = before.toISOString().slice(0, 10);
  fireEvent.click(monday);
  let cell = document.querySelector(`[title="${iso}"]`);
  if (!cell) {
    fireEvent.click(document.querySelector('.ant-picker-header-next-btn'));
    cell = await screen.findByTitle(iso);
  }
  fireEvent.click(cell);
  fireEvent.click(screen.getByRole('button', { name: /Подобрать задачи/ }));
  await waitFor(() => expect(api.manageDailyTests).toHaveBeenCalledTimes(2));
  const second = api.manageDailyTests.mock.calls[1][1];
  expect(second.items.map(item => item.id)).toEqual(first.items.map(item => item.id));
  second.items.forEach((item, i) => {
    expect(Date.parse(item.opens_at) - Date.parse(first.items[i].opens_at)).toBe(7 * 86400000);
    expect(Date.parse(item.deadline) - Date.parse(first.items[i].deadline)).toBe(7 * 86400000);
  });
  expect(second.items[0].recipients).toEqual(['student', 'second']);
});
