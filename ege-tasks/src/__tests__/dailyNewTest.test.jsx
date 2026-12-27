import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { App } from 'antd';
import { classes, day, overview, test } from './helpers/dailyDeskData';
import { mondayOf, nextWeek } from '../utils/dailyDesk';

const api = vi.hoisted(() => ({ manageDailyTests: vi.fn(), getWorks: vi.fn() }));
vi.mock('../shared/services/pocketbase', () => ({ api }));
const reference = vi.hoisted(() => {
  const topics = Array.from({ length: 21 }, (_, i) => ({ id: `topic${i + 1}`, ege_number: i + 1, title: `ЕГЭ-База. №${i + 1} Тема ${i + 1}` }));
  return { egeBaseTopics: topics, topics, subtopics: [{ id: 'sub7a', topic: 'topic7', name: 'Прогрессия' }, { id: 'sub7b', topic: 'topic7', name: 'Графики' }] };
});
vi.mock('../contexts/ReferenceDataContext', () => ({ useReferenceData: () => reference }));
// Генераторы есть у №2 (один тип) и №7 (три типа, один — у другой темы).
const generators = vi.hoisted(() => {
  const all = { 2: [{ id: 'g2', label: 'Единицы' }], 7: [{ id: 'g7a', label: 'Член прогрессии', subtopic: 'Прогрессия' }, { id: 'g7b', label: 'Сумма прогрессии', subtopic: 'Прогрессия' }, { id: 'g7c', label: 'Чтение графика', subtopic: 'Графики' }] };
  const names = { sub7a: 'Прогрессия', sub7b: 'Графики' };
  return {
    generatorsForTopic: (topic, _, selected = []) => (all[topic.ege_number] || []).filter(item => !selected.length || selected.some(id => names[id] === item.subtopic)),
    pickRandomGenerator: (pool, current) => (pool.find(item => item.id !== current) || pool[0])?.id ?? null,
    generateEgeBaseTask: vi.fn(),
  };
});
vi.mock('../utils/egeBaseGeneratedTasks', () => generators);
import NewTest, { forgetUnfinished } from '../components/workspace/daily-tests/NewTest';

const calendar = { events: [], failed: false };
const onBuilt = vi.fn();
const mount = (props = {}) => render(<App><NewTest overview={overview([])} calendar={calendar} now={Date.now()} first="b11" onBuilt={onBuilt} onBack={vi.fn()} {...props} /></App>);
const press = name => fireEvent.click(screen.getByRole('button', { name }));
const build = () => press('Подобрать задачи');
const sent = (n = 0) => api.manageDailyTests.mock.calls[n];
const pick = async (label, option) => {
  fireEvent.mouseDown(screen.getByRole('combobox', { name: label }));
  fireEvent.click(await screen.findByText(option, { selector: '.ant-select-item-option-content' }));
};
const single = () => press('Один тест');

beforeEach(() => {
  vi.clearAllMocks();
  forgetUnfinished();
  let made = 0;
  generators.generateEgeBaseTask.mockImplementation(async ({ generatorId }) => ({ statement_md: `Задача ${made += 1}`, answer: '5', generator: generatorId }));
  api.manageDailyTests.mockResolvedValue({ tests: [{ id: 'n1', pack: 'p1' }] });
});

describe('новый тест: кому и когда', () => {
  it('подставляет привычные дни класса и собирает неделю черновиков всем ученикам', async () => {
    const list = classes();
    list[0].series[0].schedule = { weekdays: [2, 4], opens_time: '09:00', deadline_time: '21:00', deadline_days: 2 };
    mount({ overview: overview([], { classes: list }) });
    press(/10 БАЗА/);
    expect(screen.getByText(/2 теста для 3 учеников/)).toBeInTheDocument();
    build();
    await waitFor(() => expect(onBuilt).toHaveBeenCalledWith([{ id: 'n1', pack: 'p1' }], { editor: false }));
    const [action, body] = sent(), monday = nextWeek(Date.now());
    expect(action).toBe('generate_week');
    expect(body).toMatchObject({ groups: [{ id: 'b11', recipients: null }, { id: 'b10', recipients: null }], plan: {}, variants_count: 1, avoid_days: 28, avoid_models: true });
    expect(body.items).toHaveLength(2);
    expect(mondayOf(body.items[0].opens_at.slice(0, 10))).toBe(monday);
    expect(body.items[0].opens_at).toMatch(/T09:00:00\+03:00$/);
    expect(body.items[0].deadline).toMatch(/T21:00:00\+03:00$/);
    expect(new Set(body.items.map(item => item.id)).size).toBe(2);
  });

  it('каникулы пропускаются, о занятом дне предупреждает', () => {
    const monday = nextWeek(Date.now()), next = new Date(`${monday}T12:00:00+03:00`);
    const away = Math.round((next - new Date(`${day(0)}T12:00:00+03:00`)) / 86400000);
    mount({ overview: overview([test('t', 'b11', away)]), calendar: { failed: false, events: [{ kind: 'holiday', title: 'Каникулы', date_start: day(away + 1), date_end: day(away + 1) }] } });
    expect(screen.getByText(/Каникулы, пропускаем/)).toBeInTheDocument();
    expect(screen.getByText(/у 11 БАЗА уже есть тест/)).toBeInTheDocument();
    expect(screen.getByText(/6 тестов для 2 учеников/)).toBeInTheDocument();
  });

  it('не собирает без класса, без учеников и с прошедшей датой', () => {
    mount();
    press(/11 БАЗА/); build();
    expect(screen.getByRole('alert')).toHaveTextContent('Выберите хотя бы один класс');
    press(/11 БАЗА/); press('Не всему классу'); press('Снять всех'); build();
    expect(screen.getByRole('alert')).toHaveTextContent('11 БАЗА: не выбран ни один ученик');
    press('Отметить всех'); single();
    fireEvent.change(screen.getByLabelText('Открыть'), { target: { value: day(-3) } });
    build();
    expect(screen.getByRole('alert')).toHaveTextContent('Дата уже прошла');
    expect(api.manageDailyTests).not.toHaveBeenCalled();
  });

  it('можно выдать не всему классу', async () => {
    mount();
    single(); press('Не всему классу');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Белова Анна' }));
    build();
    await waitFor(() => expect(api.manageDailyTests).toHaveBeenCalled());
    expect(sent()[1].groups).toEqual([{ id: 'b11', recipients: ['a2'] }]);
    expect(sent()[1].items).toHaveLength(1);
    expect(sent()[1]).not.toHaveProperty('avoid_models');
  });
});

describe('новый тест: что внутри', () => {
  it('темы и источник номера уходят на сервер вместе с задачами генератора', async () => {
    mount();
    single();
    expect(screen.getByText(/Все номера из банка/)).toBeInTheDocument();
    press(/^7/);
    await pick('Темы номера', 'Прогрессия');
    press('Генератор');
    await pick('Тип задачи', 'Сумма прогрессии');
    fireEvent.change(screen.getByRole('combobox', { name: 'Вариантов' }), { target: { value: '2' } });
    build();
    await waitFor(() => expect(api.manageDailyTests).toHaveBeenCalled());
    const [, body] = sent();
    expect(body.plan).toEqual({ 7: { subtopics: ['sub7a'], generator: 'g7b' } });
    expect(body.variants_count).toBe(2);
    expect(body.generated[7].map(item => item.generator)).toEqual(['g7b', 'g7b']);
  });

  it('тема, к которой прежний тип не относится, сбрасывает его на «любой»', async () => {
    mount();
    press(/^7/);
    press('Генератор');
    await pick('Тип задачи', 'Чтение графика');
    await pick('Темы номера', 'Прогрессия');
    single(); build();
    await waitFor(() => expect(api.manageDailyTests).toHaveBeenCalled());
    expect(sent()[1].plan[7]).toEqual({ subtopics: ['sub7a'], generator: 'any' });
    expect(sent()[1].generated[7][0].generator).toBe('g7a');
  });

  it('«Как в прошлый раз» берёт прежний состав без исчезнувших тем и типов', async () => {
    const list = classes();
    list[0].last = { days: 60, plan: { 2: { generator: 'снятый' }, 7: { subtopics: ['sub7a', 'нет'], generator: 'g7a' }, 9: { subtopics: ['чужая'] } } };
    mount({ overview: overview([], { classes: list }) });
    expect(screen.getByRole('button', { name: 'Как в прошлый раз' })).toHaveAttribute('aria-pressed', 'true');
    single(); build();
    await waitFor(() => expect(api.manageDailyTests).toHaveBeenCalled());
    expect(sent()[1]).toMatchObject({ avoid_days: 60, plan: { 2: { generator: 'any' }, 7: { subtopics: ['sub7a'], generator: 'g7a' } } });
    expect(sent()[1].plan).not.toHaveProperty('9');
  });

  it('готовая работа: без выбора не создаётся; сбой списка работ — не пустой список', async () => {
    api.getWorks.mockRejectedValueOnce(new Error('Нет связи')).mockResolvedValue([{ id: 'w1', title: 'Полная база' }]);
    mount();
    single(); press('Готовая работа');
    expect(await screen.findByText('Нет связи')).toBeInTheDocument();
    press('Закрыть'); press('Готовая работа');
    await waitFor(() => expect(api.getWorks).toHaveBeenCalledTimes(2));
    press('Создать черновик');
    expect(screen.getByRole('alert')).toHaveTextContent('Выберите работу');
    await pick('Работа', 'Полная база');
    press('Создать черновик');
    await waitFor(() => expect(api.manageDailyTests).toHaveBeenCalledWith('pack_create', expect.objectContaining({ source: 'work', items: [expect.objectContaining({ work: 'w1' })] })));
  });

  it('«Собрать самому» сразу ведёт в редактор', async () => {
    mount();
    single(); press('Собрать самому'); press('Создать черновик');
    await waitFor(() => expect(onBuilt).toHaveBeenCalledWith(expect.any(Array), { editor: true }));
    expect(sent()[0]).toBe('pack_create');
    expect(sent()[1].source).toBe('blank');
  });
});

describe('новый тест: сбои', () => {
  it('после обрыва связи повтор шлёт тот же набор и те же задачи', async () => {
    api.manageDailyTests.mockRejectedValueOnce(new Error('Временно нет связи'));
    mount();
    press('Из генераторов, где они есть'); single(); build();
    expect(await screen.findByText('Временно нет связи')).toBeInTheDocument();
    expect(onBuilt).not.toHaveBeenCalled();
    build();
    await waitFor(() => expect(onBuilt).toHaveBeenCalled());
    expect(sent(1)).toEqual(sent(0));
  });

  it('генератор повторил недавнюю задачу — собирает заново сам', async () => {
    api.manageDailyTests.mockRejectedValueOnce(Object.assign(new Error('№7: генератор повторил задачу прошлого теста'), { status: 400 }));
    mount();
    press('Из генераторов, где они есть'); single(); build();
    await waitFor(() => expect(onBuilt).toHaveBeenCalled());
    expect(api.manageDailyTests).toHaveBeenCalledTimes(2);
    expect(sent(1)[1].generated[7][0].statement_md).not.toBe(sent(0)[1].generated[7][0].statement_md);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('отказ сервера виден в форме, и она остаётся заполненной даже после ухода с экрана', async () => {
    api.manageDailyTests.mockRejectedValue(Object.assign(new Error('№19: в выбранных темах мало новых задач'), { status: 400 }));
    const view = mount();
    single(); press(/10 БАЗА/); build();
    expect(await screen.findByText(/мало новых задач/)).toBeInTheDocument();
    expect(api.manageDailyTests).toHaveBeenCalledTimes(1);
    view.unmount();
    mount({ first: '' });
    const groups = within(screen.getByRole('group', { name: 'Классы' }));
    expect(groups.getAllByRole('button', { pressed: true })).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Один тест' })).toHaveAttribute('aria-pressed', 'true');
  });
});
