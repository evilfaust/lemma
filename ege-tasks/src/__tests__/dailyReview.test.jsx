import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { App } from 'antd';
import { overview, test } from './helpers/dailyDeskData';
import { deskRows } from '../utils/dailyDesk';

const api = vi.hoisted(() => ({ manageDailyTests: vi.fn(), getDailyTestPreview: vi.fn() }));
vi.mock('../shared/services/pocketbase', () => ({ api }));
const auth = vi.hoisted(() => ({ value: null }));
vi.mock('../contexts/AuthContext', () => ({ useOptionalAuth: () => auth.value }));
vi.mock('../contexts/ReferenceDataContext', () => {
  const topics = [1, 7].map(n => ({ id: `topic${n}`, ege_number: n, title: `ЕГЭ-База. №${n} Тема ${n}` }));
  return { useReferenceData: () => ({ egeBaseTopics: topics, topics, subtopics: [{ id: 'sub7a', topic: 'topic7', name: 'Прогрессия' }] }) };
});
const generators = vi.hoisted(() => ({
  generatorsForTopic: vi.fn(topic => (Number(topic.ege_number) === 7 ? [{ id: 'g7' }, { id: 'g7b' }] : [])),
  pickRandomGenerator: vi.fn((pool, current) => pool.find(item => item.id !== current)?.id),
  generateEgeBaseTask: vi.fn(),
}));
vi.mock('../utils/egeBaseGeneratedTasks', () => generators);
vi.mock('../components/MathRenderer', () => ({ default: ({ text }) => <div>{text}</div> }));
vi.mock('../components/TaskSelectModal', () => ({
  default: ({ visible, initialFilters, excludeIds, onSelect }) => (visible
    ? <div data-testid="bank" data-topic={initialFilters?.topic} data-exclude={excludeIds.join(',')}><button type="button" onClick={() => onSelect({ id: 'bank-new' })}>Выбрать задачу банка</button></div> : null),
}));
import TestReview from '../components/workspace/daily-tests/TestReview';

const task = (number, extra = {}) => ({ key: `k${number}`, number, topic: `topic${number}`, source_task: `bank${number}`, statement_md: `Условие ${number}`, answer: String(number), ...extra });
const preview = (id, more = {}) => ({ test: { id, state: 'draft' }, file_token: 'tok',
  snapshot: { content_revision: 2, generation: { request: { plan: { 7: { subtopics: ['sub7a'], generator: 'g7' } } } }, variants: [{ number: 1, tasks: [task(1), task(7, { source_task: '', generator: 'База · g7', answer: '0.5|1/2' })] }], ...more } });
const rowsOf = tests => deskRows(overview(tests), Date.now()).sort((a, b) => Date.parse(a.opens_at) - Date.parse(b.opens_at));
const drafts = () => rowsOf([test('d1', 'b11', 2, { pack: 'p1', state: 'draft' }), test('d2', 'b10', 2, { pack: 'p1', state: 'draft' }), test('e1', 'b11', 4, { state: 'draft' })]);
const act = vi.fn(), onPublish = vi.fn(), onLook = vi.fn();
const mount = (props = {}) => render(<App><TestReview rows={drafts()} look={false} onLook={onLook} now={Date.now()} canEdit busy={false} act={act} onPublish={onPublish} onBack={vi.fn()} {...props} /></App>);
const swap = async (number, item) => {
  fireEvent.click(await screen.findByRole('button', { name: `Заменить задание ${number}` }));
  if (item) fireEvent.click(await screen.findByRole('menuitem', { name: item }));
};
const last = () => api.manageDailyTests.mock.calls.at(-1);

beforeEach(() => {
  vi.clearAllMocks();
  auth.value = null;
  window.scrollTo = vi.fn();
  api.getDailyTestPreview.mockImplementation(async id => preview(id));
  api.manageDailyTests.mockImplementation(async (_, body) => ({ test: { id: body.id, state: 'draft' }, content_revision: body.expected_revision + 1, can_undo: body.mode !== 'undo',
    task: task(body.number, { statement_md: body.mode === 'undo' ? `Условие ${body.number}` : body.statement_md || `Новое: ${body.mode}`, answer: body.answer || '3' }) }));
});

describe('проверка собранного теста', () => {
  it('показывает ответы так, как их пишет ученик, и публикует все даты разом', async () => {
    mount();
    expect(await screen.findByText('0,5 или 1/2')).toBeInTheDocument();
    expect(screen.getByText(/Увидят 3 ученика: 11 БАЗА и 10 БАЗА\. Оба теста/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Опубликовать оба' }));
    expect(onPublish.mock.calls[0][0].flatMap(row => row.ids)).toEqual(['d1', 'd2', 'e1']);
  });

  it('замена из банка идёт с ревизией, следующая — уже с новой; прежнюю можно вернуть', async () => {
    mount();
    await swap(1, /Другая из банка/);
    expect(await screen.findByText('Новое: another')).toBeInTheDocument();
    expect(last()).toEqual(['replace_task', { id: 'd1', number: 1, variant: 1, mode: 'another', expected_revision: 2 }]);
    await swap(1, 'Вернуть прежнюю');
    expect(await screen.findByText('Условие 1')).toBeInTheDocument();
    expect(last()[1]).toMatchObject({ mode: 'undo', expected_revision: 3 });
    await swap(1);
    expect(screen.queryByRole('menuitem', { name: 'Вернуть прежнюю' })).not.toBeInTheDocument();
  });

  it('генератор: такая же с другими числами или другой тип, в темах плана', async () => {
    generators.generateEgeBaseTask.mockResolvedValue({ statement_md: 'Из генератора', answer: '9' });
    mount();
    await swap(7, 'Такая же с другими числами');
    await waitFor(() => expect(api.manageDailyTests).toHaveBeenCalledTimes(1));
    expect(generators.generateEgeBaseTask.mock.calls[0][0]).toMatchObject({ generatorId: 'g7', selectedSubtopics: ['sub7a'], topic: { id: 'topic7', exam_type: 'ege_base' } });
    expect([...generators.generateEgeBaseTask.mock.calls[0][0].used]).toEqual(['Условие 1', 'Условие 7']);
    expect(last()[1]).toMatchObject({ number: 7, mode: 'generated', task: { statement_md: 'Из генератора', answer: '9' } });
  });

  it('у номера без генератора его и не предлагают', async () => {
    mount();
    await swap(1);
    expect((await screen.findAllByRole('menuitem')).map(item => item.textContent)).toEqual(['Другая из банкаБез повторов прошлых тестов', 'Выбрать в банке…', 'Исправить условие или ответ…']);
  });

  it('выбор в банке — в теме номера и без задач этого теста', async () => {
    mount();
    await swap(1, 'Выбрать в банке…');
    const bank = await screen.findByTestId('bank');
    expect(bank).toHaveAttribute('data-topic', 'topic1');
    expect(bank).toHaveAttribute('data-exclude', 'bank1');
    fireEvent.click(within(bank).getByRole('button'));
    await waitFor(() => expect(last()[1]).toMatchObject({ number: 1, mode: 'task', task_id: 'bank-new' }));
  });

  it('правка: без права на банк меняет только тест, с правом — галочкой и банк', async () => {
    const view = mount();
    await swap(1, 'Исправить условие или ответ…');
    fireEvent.change(await screen.findByRole('textbox', { name: 'Ответ' }), { target: { value: '' } });
    expect(screen.getByRole('button', { name: 'Сохранить в тесте' })).toBeDisabled();
    fireEvent.change(screen.getByRole('textbox', { name: 'Ответ' }), { target: { value: '12' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить в тесте' }));
    await waitFor(() => expect(last()[1]).toEqual({ id: 'd1', number: 1, variant: 1, mode: 'edit', expected_revision: 2, statement_md: 'Условие 1', answer: '12' }));
    view.unmount();
    auth.value = { canEdit: true };
    mount();
    await swap(1, 'Исправить условие или ответ…');
    fireEvent.click(await screen.findByRole('button', { name: 'Исправить везде' }));
    await waitFor(() => expect(last()[1]).toMatchObject({ mode: 'edit', fix_bank: true }));
  });

  it('тест поменяли в другом окне — ошибка и свежие задачи', async () => {
    api.manageDailyTests.mockRejectedValue(Object.assign(new Error('Тест изменился. Обновите проверку'), { status: 409 }));
    mount();
    await swap(1, /Другая из банка/);
    expect(await screen.findByText('Тест изменился. Обновите проверку')).toBeInTheDocument();
    await waitFor(() => expect(api.getDailyTestPreview).toHaveBeenCalledTimes(2));
    expect(screen.getByText('Условие 1')).toBeInTheDocument();
  });

  it('пустой тест и прошедшая дата не публикуются', async () => {
    const view = mount({ rows: rowsOf([test('d1', 'b11', 2, { state: 'draft', tasks: 0 })]) });
    expect(await screen.findByRole('button', { name: 'Опубликовать' })).toBeDisabled();
    view.unmount();
    mount({ rows: rowsOf([test('d1', 'b11', -5, { state: 'draft' })]) });
    fireEvent.click(await screen.findByRole('button', { name: 'Выбрать новую дату' }));
    expect(act).toHaveBeenCalledWith('dates', expect.objectContaining({ ids: ['d1'] }));
    expect(screen.queryByRole('button', { name: 'Опубликовать' })).not.toBeInTheDocument();
  });

  it('опубликованный и чужой тест — только чтение', async () => {
    const view = mount({ rows: rowsOf([test('d1', 'b11', 2)]) });
    await screen.findByText('Условие 1');
    expect(screen.queryByRole('button', { name: /Заменить/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Опубликовать/ })).not.toBeInTheDocument();
    view.unmount();
    mount({ canEdit: false });
    await screen.findByText('Условие 1');
    expect(screen.queryByRole('button', { name: /Заменить|Опубликовать/ })).not.toBeInTheDocument();
  });

  it('вид ученика — без ответов; введённое считается, но никуда не уходит', async () => {
    mount({ look: true });
    const screenOf = await screen.findByRole('region', { name: 'Экран ученика' });
    expect(within(screenOf).getByText('Условие 7')).toBeInTheDocument();
    expect(screenOf).not.toHaveTextContent('1/2');
    fireEvent.change(within(screenOf).getByLabelText('Ответ ученика на задание 7'), { target: { value: '5' } });
    expect(within(screenOf).getByText('Отвечено: 1 из 2')).toBeInTheDocument();
    expect(api.manageDailyTests).not.toHaveBeenCalled();
  });
});
