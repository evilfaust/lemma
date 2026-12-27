// Экран редактора работы (v3.9.625): убрать и вернуть, добавить, заменить,
// новый вариант, отбор по проверкам.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { App } from 'antd';
import { MemoryRouter } from 'react-router-dom';
import WorkEditorPage from '../components/WorkEditorPage';
import { api } from '../services/pocketbase';

const { referenceData, similar } = vi.hoisted(() => ({
  referenceData: {
    topics: [{ id: 't1', title: 'Проценты', exam_type: 'ege_base', ege_number: 15 }, { id: 't2', title: 'Планиметрия', exam_type: 'ege_base', ege_number: 12 }],
    tags: [], subtopics: [], years: [], sources: [],
  },
  similar: { postSimilar: vi.fn(), similarVariant: vi.fn() },
}));

vi.mock('../contexts/ReferenceDataContext', () => ({ useReferenceData: () => referenceData }));
vi.mock('../contexts/AuthContext', async (importOriginal) => ({
  ...await importOriginal(),
  useAuth: () => ({ aiEnabled: false, canEdit: true }),
}));
vi.mock('../utils/similarService', () => similar);

const task = (n, more = {}) => ({ id: `task${n}`, code: `Б15-00${n}`, topic: 't1', statement_md: `Условие номер ${n}`, answer: String(n), ...more });
const record = (number, tasks) => ({
  id: `v${number}`, number, tasks: tasks.map(t => t.id), order: tasks.map((t, position) => ({ taskId: t.id, position })), expand: { tasks },
});
const BANK = [task(1), task(7), task(8)];

const region = (n = 1) => within(screen.getByRole('region', { name: `Вариант ${n}` }));
const shown = n => region(n).queryAllByText(/^Условие номер/).map(el => Number(el.textContent.match(/\d+/)[0]));
const button = name => screen.getByRole('button', { name });
const press = name => fireEvent.click(button(name));

async function open(variants = [record(1, [task(1), task(2), task(3)]), record(2, [task(4)])]) {
  api.getVariantsByWork.mockResolvedValue(variants);
  render(<App><MemoryRouter><WorkEditorPage initialWorkId="work1" /></MemoryRouter></App>);
  await screen.findByRole('region', { name: 'Вариант 1' });
}

beforeEach(() => {
  similar.postSimilar.mockReset().mockResolvedValue({ pairs: [], items: [] });
  similar.similarVariant.mockReset();
  vi.spyOn(api, 'getWork').mockResolvedValue({ id: 'work1', title: 'Контрольная' });
  vi.spyOn(api, 'getVariantsByWork').mockResolvedValue([]);
  vi.spyOn(api, 'getAttemptsCountByWork').mockResolvedValue(0);
  vi.spyOn(api, 'getSessionsByWork').mockResolvedValue([]);
  vi.spyOn(api, 'getLessonsByMaterialId').mockResolvedValue([]);
  vi.spyOn(api, 'getTeachingGroups').mockResolvedValue([]);
  vi.spyOn(api, 'getVariantsContainingTasks').mockResolvedValue([]);
  vi.spyOn(api, 'getTasksPage').mockResolvedValue({ items: BANK, totalItems: BANK.length });
  vi.spyOn(api, 'getTasksByIds').mockImplementation(async ids => ids.map(id => BANK.find(t => t.id === id)).filter(Boolean));
});
afterEach(() => vi.restoreAllMocks());

describe('правки состава', () => {
  it('убранную задачу возвращают и «Вернуть», и «Отменить», и Ctrl+Z', async () => {
    await open();
    for (const back of [() => press('Вернуть'), () => press('Отменить'), () => fireEvent.keyDown(document.body, { code: 'KeyZ', key: 'я', ctrlKey: true })]) {
      press('Убрать задачу 2');
      expect(shown()).toEqual([1, 3]);
      expect(screen.getByRole('status')).toHaveTextContent('Задача 2 убрана');
      back();
      expect(shown()).toEqual([1, 2, 3]);
      expect(screen.queryByRole('status')).toBeNull();
    }
    expect(button('Отменить')).toBeDisabled();
    expect(screen.getAllByRole('button', { name: 'Сохранено' })[0]).toBeDisabled();
  });

  it('Ctrl+Z в поле ввода правит текст, а не состав', async () => {
    await open();
    press('Убрать задачу 2');
    fireEvent.keyDown(screen.getByLabelText('Название работы'), { code: 'KeyZ', key: 'z', ctrlKey: true });
    expect(shown()).toEqual([1, 3]);
  });

  it('меню задачи переставляет и переносит в другой вариант', async () => {
    await open();
    press('Ещё действия с задачей 1');
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Ниже' }));
    expect(shown()).toEqual([2, 1, 3]);
    press('Ещё действия с задачей 3');
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Перенести в вариант 2' }));
    expect(shown()).toEqual([2, 1]);
    press(/^Вариант 2/);
    expect(shown(2)).toEqual([4, 3]);
  });

  it('работа со сдачами: предупреждает и предлагает сохранить новой', async () => {
    api.getAttemptsCountByWork.mockResolvedValue(8);
    vi.spyOn(api, 'getWorkStats').mockResolvedValue({});
    await open();
    expect(screen.getByText(/Работу уже сдавали/)).toBeVisible();
    press('Убрать задачу 1');
    expect(screen.getAllByRole('button', { name: 'Сохранить как новую' })[0]).toBeEnabled();
  });
});

describe('панель «Добавить задачи»', () => {
  it('начинает с темы последней задачи, добавляет подряд и не закрывается', async () => {
    await open();
    fireEvent.click(screen.getAllByRole('button', { name: 'Добавить задачи' })[0]);
    const panel = within(await screen.findByRole('complementary', { name: 'Добавить задачи' }));
    expect(await panel.findByText('Нашлось: 3')).toBeVisible();
    expect(api.getTasksPage.mock.lastCall[0]).toMatchObject({ filters: { topic: 't1' }, strict: true });
    expect(panel.getByText('✓ № 1')).toBeVisible();

    fireEvent.click(panel.getAllByRole('button', { name: 'Добавить' })[0]);
    fireEvent.click(panel.getAllByRole('button', { name: 'Добавить' })[0]);
    expect(shown()).toEqual([1, 2, 3, 7, 8]);
    expect(panel.queryByRole('button', { name: 'Добавить' })).toBeNull();
  });

  it('«Вставить сюда» ставит задачи по порядку в выбранное место', async () => {
    await open();
    press('Вставить после задачи 1');
    const panel = within(await screen.findByRole('complementary', { name: 'Добавить задачи' }));
    expect(panel.getByText(/после № 1/)).toBeVisible();
    fireEvent.click((await panel.findAllByRole('button', { name: 'Добавить' }))[0]);
    fireEvent.click(panel.getAllByRole('button', { name: 'Добавить' })[0]);
    expect(shown()).toEqual([1, 7, 8, 2, 3]);
  });

  it('сбой поиска — не «ничего не нашлось»', async () => {
    api.getTasksPage.mockRejectedValueOnce(new Error('нет сети'));
    await open();
    fireEvent.click(screen.getAllByRole('button', { name: 'Добавить задачи' })[0]);
    fireEvent.click(await screen.findByRole('button', { name: 'Повторить' }));
    expect(await screen.findByText('Нашлось: 3')).toBeVisible();
  });
});

describe('замена и новый вариант', () => {
  it('не предлагает копии той же задачи; замену можно передумать', async () => {
    const copy = task(9, { statement_md: 'Условие номер 2', answer: '2' });
    api.getTasksByIds.mockResolvedValue([copy, task(7)]);
    similar.postSimilar.mockImplementation(async path => (path === '/similar' ? { items: [{ task_id: 'task9' }, { task_id: 'task7' }] } : { pairs: [] }));
    await open();
    press('Заменить задачу 2');
    const panel = within(await screen.findByRole('complementary', { name: 'Заменить № 2' }));
    const put = await panel.findAllByRole('button', { name: 'Поставить' });
    expect(put).toHaveLength(1);
    expect(panel.getByText(/Не показываю 1 копию/)).toBeVisible();
    fireEvent.click(put[0]);
    expect(shown()).toEqual([1, 7, 3]);
    fireEvent.click(panel.getByRole('button', { name: 'вернуть прежнюю' }));
    expect(shown()).toEqual([1, 2, 3]);
  });

  it('похожий вариант добавляется и открывается, а сбой ничего не меняет', async () => {
    similar.similarVariant.mockRejectedValueOnce(new Error('нет связи')).mockResolvedValueOnce({ tasks: [task(7), task(8)], repeated: [] });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await open();
    const build = async () => {
      press('Новый вариант');
      fireEvent.click(await screen.findByRole('menuitem', { name: /Похожий на вариант 1/ }));
    };
    await build();
    expect(await screen.findByText(/Не удалось подобрать похожие/)).toBeVisible();
    expect(screen.queryByRole('button', { name: /^Вариант 3/ })).toBeNull();
    await build();
    expect(await screen.findByRole('region', { name: 'Вариант 3' })).toBeVisible();
    expect(shown(3)).toEqual([7, 8]);
  });
});

describe('проверка варианта', () => {
  it('замечание отбирает свои задачи и снимается', async () => {
    await open([record(1, [task(1), task(2, { answer: '' }), task(3)])]);
    press('№ 2 без ответа');
    expect(shown()).toEqual([2]);
    press('Показать все');
    expect(shown()).toEqual([1, 2, 3]);
  });

  it('сервис похожих молчит — так и сказано, а не «повторов нет»', async () => {
    similar.postSimilar.mockRejectedValue(new Error('нет связи'));
    await open();
    expect(await screen.findByText(/сейчас не проверить/)).toBeVisible();
    expect(screen.queryByText(/Повторов нет/)).toBeNull();
  });
});

describe('выдача', () => {
  it('при несохранённых правках сначала предлагает сохранить', async () => {
    vi.spyOn(api, 'updateWork').mockImplementation(async (id, patch) => ({ id, ...patch }));
    const createSession = vi.spyOn(api, 'createSession').mockResolvedValue({ id: 's1', work: 'work1', is_open: true, groups: [] });
    vi.spyOn(api, 'getSessionByWork').mockResolvedValue({ id: 's1', work: 'work1', is_open: true, groups: [] });
    await open();
    fireEvent.change(screen.getByLabelText('Название работы'), { target: { value: 'Зачёт' } });
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'Сохранить' })[0]).toBeEnabled());
    press('Выдать');
    fireEvent.click(await screen.findByRole('menuitem', { name: /Ссылкой ученикам/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Сохранить и выдать' }));
    await waitFor(() => expect(createSession).toHaveBeenCalledWith(expect.objectContaining({ student_title: 'Зачёт' })));
    expect(api.updateWork).toHaveBeenCalledWith('work1', { title: 'Зачёт' });
  });
});
