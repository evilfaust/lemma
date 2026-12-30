import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { App, Modal } from 'antd';
import TaskEditModal from '../components/TaskEditModal';
import { api } from '../services/pocketbase';

vi.mock('../contexts/AuthContext', async original => ({ ...await original(), useAuth: () => ({ canEdit: true, canDelete: true, aiEnabled: true }) }));
vi.mock('../components/SimilarTasksPanel', () => ({ default: () => null }));
vi.mock('../components/task-basket/TaskBasketButton', () => ({ default: () => null }));

const STANDING = { works: [], hidden: 0, own: { c: 0, n: 0 }, reshu: { c: 0, n: 0 } };
const EMPTY = { condition: [], solution: [], criteria: [] };
const task = {
  id: 'task1', code: 'Б1-001', topic: 'topic1', subtopic: ['sub1'], difficulty: '1', statement_md: 'Было', answer: '5', solution_md: '',
  source: 'Старый', tags: [], image: '', image_url: '', has_image: false, collectionId: 'tasks', collectionName: 'tasks',
};
const topics = [{ id: 'topic1', title: 'Числа', exam_type: 'ege_base', ege_number: 1 }];
const subtopics = [{ id: 'sub1', topic: 'topic1', name: 'Дроби' }];
const statement = () => screen.getByPlaceholderText('Введите текст задания...');
const type = (text) => fireEvent.change(statement(), { target: { value: text } });
const press = (key, target = document.body, more = {}) => fireEvent.keyDown(target, { key, code: key, keyCode: key === 'Escape' ? 27 : 0, ...more });
const saveKey = (more = {}) => press('ы', document.body, { code: 'KeyS', ctrlKey: true, ...more });
const saveButton = () => screen.getByRole('button', { name: /Сохранить$/ });
const question = () => screen.findByText('Сохранить правки в задаче?');
const repair = async (name) => {
  fireEvent.click(screen.getByRole('button', { name: 'Починить' }));
  fireEvent.click(await screen.findByRole('menuitem', { name }));
};

let onClose; let onSave;
const element = (props) => (
  <App><TaskEditModal visible task={task} allTopics={topics} allSubtopics={subtopics} allTags={[]} allYears={[]}
    allSources={['Старый', 'Новый']} onClose={onClose} onSave={onSave} {...props} /></App>
);
const open = async (props) => {
  const view = render(element(props));
  await screen.findByRole('dialog');
  return { ...view, again: (next) => view.rerender(element({ ...props, ...next })) };
};
const sent = () => onSave.mock.calls.at(-1)[1];

beforeEach(() => {
  onClose = vi.fn();
  onSave = vi.fn().mockResolvedValue({});
  vi.spyOn(api, 'getTaskImages').mockResolvedValue(EMPTY);
  vi.spyOn(api, 'getTaskStanding').mockResolvedValue(STANDING);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('закрытие', () => {
  it('без правок закрывается сразу: Esc, крестик, «Отмена»', async () => {
    await open();
    press('Escape', statement());
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    fireEvent.click(screen.getByRole('button', { name: 'Отмена' }));
    expect(onClose).toHaveBeenCalledTimes(3);
  });

  it('с правками спрашивает; «Продолжить правку» оставляет набранное', async () => {
    await open();
    expect(screen.queryByText('Есть несохранённые правки')).toBeNull();
    type('Стало');
    expect(screen.getByText('Есть несохранённые правки')).toBeVisible();
    press('Escape', statement());
    await question();
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Продолжить правку' }));
    expect(statement()).toHaveValue('Стало');
    fireEvent.click(screen.getByRole('button', { name: 'Отмена' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Не сохранять' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onSave).not.toHaveBeenCalled();
  });

  it('вернул как было — спрашивать не о чем', async () => {
    await open();
    type('Стало');
    type('Было');
    press('Escape');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('из вопроса можно сохранить; сбой возвращает в окно с набранным', async () => {
    onSave.mockRejectedValueOnce(Object.assign(new Error('x'), { status: 0 }));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await open();
    type('Стало');
    press('Escape');
    const box = (await question()).closest('[role="dialog"]');
    fireEvent.click(within(box).getByRole('button', { name: 'Сохранить' }));
    expect(await screen.findByText(/Нет связи с сервером\. Правки остались в окне/)).toBeVisible();
    expect(onClose).not.toHaveBeenCalled();
    expect(statement()).toHaveValue('Стало');
    fireEvent.click(saveButton());
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it('закрытие вкладки и «Назад» браузера с правками — под вопросом', async () => {
    const back = vi.spyOn(window.history, 'go').mockImplementation(() => {});
    await open();
    const unload = () => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; };
    expect(unload()).toBe(false);
    type('Стало');
    expect(unload()).toBe(true);
    act(() => { window.dispatchEvent(new PopStateEvent('popstate', { state: {} })); });
    await question();
    expect(back).toHaveBeenCalledWith(1);
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('Esc закрывает только верхнее', () => {
  it('окно поверх редактора', async () => {
    const above = (shown) => <App>{element().props.children}<Modal open={shown} keyboard={false} title="Чертёж">x</Modal></App>;
    const view = render(above(false));
    await screen.findByRole('dialog');
    view.rerender(above(true));
    await screen.findByText('Чертёж');
    press('Escape');
    saveKey();
    expect(onClose).not.toHaveBeenCalled();
    expect(onSave).not.toHaveBeenCalled();
  });

  it('окно, из которого открыли редактор, не мешает и не закрывается', async () => {
    const closeParent = vi.fn();
    render(<App><Modal open keyboard={false} title="Снизу" onCancel={closeParent}>{element().props.children}</Modal></App>);
    await screen.findByPlaceholderText('Введите текст задания...');
    press('Escape', statement());
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(closeParent).not.toHaveBeenCalled();
  });

  it('Esc, который уже обработали, и открытый список редактор не закрывают', async () => {
    await open();
    const search = document.createElement('div');
    search.addEventListener('keydown', (e) => e.preventDefault());
    document.body.append(search);
    press('Escape', search);
    search.className = 'ant-dropdown';
    press('Escape');
    expect(onClose).not.toHaveBeenCalled();
    search.className = 'ant-dropdown ant-dropdown-hidden';
    press('Escape');
    expect(onClose).toHaveBeenCalledTimes(1);
    search.remove();
  });
});

describe('форма не сбрасывается сама', () => {
  it('обновились справочники или сама запись — правки на месте', async () => {
    const { again } = await open();
    type('Стало');
    again({ allTopics: [...topics], allSubtopics: [...subtopics] });
    expect(statement()).toHaveValue('Стало');
    again({ task: { ...task, answer: '6' } });
    expect(statement()).toHaveValue('Стало');
  });

  it('правок нет — показывает свежую запись; другая задача — её данные', async () => {
    const { again } = await open();
    again({ task: { ...task, statement_md: 'Поправили в другом месте' } });
    expect(statement()).toHaveValue('Поправили в другом месте');
    type('Стало');
    again({ task: { ...task, id: 'task2', code: 'Б1-002', statement_md: 'Вторая' } });
    expect(statement()).toHaveValue('Вторая');
    expect(screen.queryByText('Есть несохранённые правки')).toBeNull();
  });

  it('справочники пришли позже — тема и подтема подписаны', async () => {
    const { again } = await open({ allTopics: [], allSubtopics: [] });
    const props = screen.getByRole('group', { name: 'Свойства задачи' });
    expect(props).not.toHaveTextContent('Числа');
    again({ allTopics: topics, allSubtopics: subtopics });
    expect(props).toHaveTextContent('ЕГЭ базовый');
    expect(props).toHaveTextContent('Числа');
    expect(props).toHaveTextContent('Дроби');
    expect(props).toHaveTextContent('1 · базовый');
    expect(screen.queryByText('Есть несохранённые правки')).toBeNull();
  });

  it('ответ ИИ не затирает набранное, пока он думал, и не попадает в другую задачу', async () => {
    let answer;
    vi.stubGlobal('fetch', vi.fn(() => new Promise((resolve) => { answer = (text) => resolve({ ok: true, json: async () => ({ text }) }); })));
    const { again } = await open();
    await repair(/Исправить LaTeX с ИИ/);
    await waitFor(() => expect(answer).toBeTruthy());
    type('Стало');
    await act(async () => { answer('От ИИ'); });
    expect(statement()).toHaveValue('Стало');
    expect(await screen.findByText(/ваши правки оставлены/)).toBeVisible();

    answer = null;
    await waitFor(() => expect(document.querySelector('.task-editor-toolbar .ant-btn-loading')).toBeNull());
    await repair(/Исправить LaTeX с ИИ/);
    await waitFor(() => expect(answer).toBeTruthy());
    again({ task: { ...task, id: 'task2', statement_md: 'Стало' } });
    await act(async () => { answer('От ИИ'); });
    expect(statement()).toHaveValue('Стало');
  });

  it('картинки прошлой задачи не подменяют картинки этой', async () => {
    const waiting = {};
    api.getTaskImages.mockImplementation((id) => new Promise((resolve) => { waiting[id] = resolve; }));
    const image = (id) => ({ ...EMPTY, condition: [{ id, task: id, role: 'condition', file: `${id}.png`, original_url: 'https://reshu/a.png', collectionId: 'task_images', collectionName: 'task_images' }] });
    const md = 'Рисунок ![image](https://reshu/a.png)';
    const { again } = await open({ task: { ...task, statement_md: md } });
    again({ task: { ...task, id: 'task2', statement_md: md } });
    await act(async () => { waiting.task2(image('task2')); });
    await act(async () => { waiting.task1(image('task1')); });
    const shown = document.querySelector('.task-editor-preview img').getAttribute('src');
    expect(shown).toContain('task2.png');
  });
});

describe('сохранение', () => {
  it('Ctrl+S на русской раскладке; повтор и второе нажатие не дублируют', async () => {
    let done;
    onSave.mockReturnValue(new Promise((resolve) => { done = resolve; }));
    await open();
    type('Стало');
    saveKey();
    saveKey();
    saveKey({ repeat: true });
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    press('Escape'); // пока сохраняется, окно не закрыть
    expect(onClose).not.toHaveBeenCalled();
    await act(async () => { done({}); });
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('новый источник заменяет старый и уходит строкой', async () => {
    await open();
    fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Источник' }));
    fireEvent.click(await screen.findByText('Новый', { selector: '.ant-select-item-option-content' }));
    fireEvent.click(saveButton());
    await waitFor(() => expect(sent().source).toBe('Новый'));
  });

  it('новая задача без темы — говорит, что заполнить', async () => {
    await open({ task: null });
    type('Найдите x');
    fireEvent.click(screen.getByRole('button', { name: /Создать$/ }));
    expect(await screen.findByText('Заполните отмеченные поля.')).toBeVisible();
    expect(await screen.findByText('Выберите тему')).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
  });
});

describe('рисунок', () => {
  const tool = (name) => fireEvent.click(screen.getByRole('button', { name }));
  const save = async () => {
    fireEvent.click(saveButton());
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    return sent();
  };

  it.each([
    ['файл', { image: 'a.png', has_image: true }],
    ['ссылка', { image_url: 'https://x/a.png', has_image: true }],
    ['только признак', { has_image: true }],
  ])('%s: открыли инструмент — рисунок не изменился', async (_, fields) => {
    await open({ task: { ...task, ...fields } });
    tool(/По ссылке/);
    expect(screen.getByLabelText('Ссылка на рисунок')).toBeVisible();
    tool(/По ссылке/);
    expect(screen.queryByText('Есть несохранённые правки')).toBeNull();
    const patch = await save();
    expect(Object.keys(patch).filter((key) => key.includes('image'))).toEqual([]);
  });

  it('загруженный файл не теряется, если открыть другой инструмент', async () => {
    await open({ task: { ...task, image_url: 'https://x/a.png', has_image: true } });
    const file = new File(['x'], 'new.png', { type: 'image/png' });
    fireEvent.change(document.querySelector('input[type="file"]'), { target: { files: [file] } });
    await screen.findAllByText('new.png');
    tool(/По ссылке/);
    expect(await save()).toMatchObject({ image: expect.any(File), image_url: '', has_image: true });
  });

  it('удалить, вернуть, удалить и сохранить', async () => {
    await open({ task: { ...task, image: 'a.png', has_image: true } });
    const remove = () => tool(/Убрать/);
    remove();
    expect(screen.getByText('будет убран при сохранении')).toBeVisible();
    tool(/Вернуть прежний/);
    expect(screen.queryByText('Есть несохранённые правки')).toBeNull();
    remove();
    expect(await save()).toMatchObject({ image: null, image_url: '', has_image: false });
  });
});

describe('предпросмотр', () => {
  const preview = () => screen.getByRole('complementary', { name: 'Предпросмотр задачи' });

  it('вторая часть: ответ, решение, критерии и балл', async () => {
    await open({ task: { ...task, exam_part: 2, solution_md: 'Разложим на множители', criteria_md: 'Обоснованно получен ответ', max_score: 2 } });
    expect(preview()).toHaveTextContent('Ответ5');
    expect(preview()).toHaveTextContent('Разложим на множители');
    expect(preview()).toHaveTextContent('Критерии · максимум 2 балла');
    expect(preview()).toHaveTextContent('Обоснованно получен ответ');
  });

  it('первая часть: ответ и решение на месте, про критерии ни слова', async () => {
    await open({ task: { ...task, solution_md: 'Сложим' } });
    expect(preview()).toHaveTextContent('Ответ5');
    expect(preview()).toHaveTextContent('Сложим');
    expect(preview()).not.toHaveTextContent('Критерии');
  });
});

describe('одна панель инструментов', () => {
  const target = (name) => within(screen.getByRole('toolbar')).getByRole('radio', { name });
  // В тестах antd даёт всем переключателям одно имя, и checked врёт — смотрим на вид.
  const chosen = () => screen.getByRole('radiogroup', { name: 'Куда вставлять' }).querySelector('.ant-segmented-item-selected').textContent;
  const solution = () => screen.getByPlaceholderText('Введите решение задачи...');
  const insertTable = async () => {
    fireEvent.click(within(screen.getByRole('toolbar')).getByRole('button', { name: 'Таблица' }));
    fireEvent.click((await screen.findAllByRole('menuitem'))[0]);
  };

  it('вставляет в то поле, где стоял курсор', async () => {
    await open();
    expect(chosen()).toBe('Условие');
    fireEvent.focus(solution());
    expect(chosen()).toBe('Решение');
    await insertTable();
    await waitFor(() => expect(solution().value).toContain('|'));
    expect(statement()).toHaveValue('Было');
  });

  it('справочник LaTeX: находит по-русски, вставляет в поле с курсором, отменяется', async () => {
    await open();
    const solution = screen.getByPlaceholderText('Введите решение задачи...');
    fireEvent.focus(solution);
    fireEvent.click(screen.getByRole('button', { name: 'LaTeX' }));
    const panel = screen.getByRole('region', { name: 'Справочник LaTeX' });
    const search = within(panel).getByRole('textbox', { name: 'Найти команду LaTeX' });
    fireEvent.change(search, { target: { value: 'корень' } });
    fireEvent.click(within(panel).getByRole('button', { name: 'Вставить: квадратный корень' }));
    expect(solution).toHaveValue('$\\sqrt{x}$');
    await waitFor(() => expect(solution).toHaveFocus());
    expect([solution.selectionStart, solution.selectionEnd]).toEqual([7, 8]);

    // Образец выделен: следующая команда встаёт вокруг него.
    fireEvent.change(search, { target: { value: 'параллельные прямые' } });
    fireEvent.change(search, { target: { value: 'дробь' } });
    fireEvent.keyDown(search, { key: 'Enter', keyCode: 13 });
    expect(solution).toHaveValue('$\\sqrt{\\frac{x}{b}}$');
    expect(statement()).toHaveValue('Было');

    // Esc в справочнике закрывает его, а не задачу с правками.
    press('Escape', search);
    expect(screen.queryByRole('region', { name: 'Справочник LaTeX' })).toBeNull();
    expect(screen.queryByText('Сохранить правки в задаче?')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Отменить правку инструмента' }));
    fireEvent.click(screen.getByRole('button', { name: 'Отменить правку инструмента' }));
    expect(solution).toHaveValue('');
  });

  it('поле можно выбрать и на самой панели; у другой задачи — снова условие', async () => {
    const { again } = await open();
    fireEvent.click(target('Решение'));
    await insertTable();
    await waitFor(() => expect(solution().value).toContain('|'));
    again({ task: { ...task, id: 'task2' } });
    expect(chosen()).toBe('Условие');
  });

  it('«Битые корни» чинит условие, ответ и решение разом', async () => {
    const broken = '\\sqrt: начало аргумента: 5 конец аргумента';
    await open({ task: { ...task, statement_md: broken, answer: broken, solution_md: broken } });
    await repair(/Битые корни/);
    await waitFor(() => expect(statement()).toHaveValue('\\sqrt{5}'));
    expect(solution()).toHaveValue('\\sqrt{5}');
    expect(screen.getByPlaceholderText('Введите ответ...')).toHaveValue('\\sqrt{5}');
  });
});

describe('свойства', () => {
  const pick = async (name, option) => {
    fireEvent.mouseDown(screen.getByRole('combobox', { name }));
    fireEvent.click(await screen.findByText(option, { selector: '.ant-select-item-option-content' }));
  };

  it('меняются щелчком и уходят в сохранение', async () => {
    await open({ allTags: [{ id: 'tag1', title: 'Повторить' }], allYears: [2026] });
    await pick('Сложность', '3 · повышенный');
    await pick('Год', '2026');
    await pick('Теги', 'Повторить');
    fireEvent.click(saveButton());
    await waitFor(() => expect(sent()).toMatchObject({ difficulty: '3', year: 2026, tags: ['tag1'], topic: 'topic1', subtopic: ['sub1'] }));
  });

  it('другой экзамен сбрасывает тему — без неё не сохранить', async () => {
    await open();
    await pick('Экзамен', 'ЕГЭ профильный');
    fireEvent.click(saveButton());
    expect(await screen.findByText('Выберите тему')).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
  });

  it('новый тег создаётся и ставится вместо набранного текста', async () => {
    vi.spyOn(api, 'createTag').mockResolvedValue({ id: 'tag9', title: 'Свой' });
    await open();
    const input = screen.getByRole('combobox', { name: 'Теги' });
    fireEvent.change(input, { target: { value: 'Свой' } });
    fireEvent.keyDown(input, { key: 'Enter', keyCode: 13 });
    await waitFor(() => expect(api.createTag).toHaveBeenCalledTimes(1));
    await waitFor(() => { fireEvent.click(saveButton()); expect(sent().tags).toEqual(['tag9']); });
  });

  it('тема с тем же номером другого экзамена новой не мешает', async () => {
    vi.spyOn(api, 'createTopic').mockResolvedValue({ id: 'topic9', title: 'Планиметрия', exam_type: 'ege_profile', ege_number: 1 });
    await open();
    await pick('Экзамен', 'ЕГЭ профильный');
    fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Тема' }));
    fireEvent.change(await screen.findByPlaceholderText('№'), { target: { value: '1' } });
    fireEvent.change(screen.getByPlaceholderText('Новая тема'), { target: { value: 'Планиметрия' } });
    fireEvent.click(screen.getByRole('button', { name: /Добавить/ }));
    await waitFor(() => expect(api.createTopic).toHaveBeenCalledWith({ title: 'Планиметрия', ege_number: 1, order: 1, exam_type: 'ege_profile' }));
  });
});

describe('критерии и балл', () => {
  const criteria = () => screen.queryByPlaceholderText('За что сколько баллов...');
  const score = () => screen.queryByPlaceholderText('Не указан');

  it('правятся руками, видны в предпросмотре и уходят в сохранение', async () => {
    await open({ task: { ...task, exam_part: 2 } });
    expect(screen.getByRole('complementary')).toHaveTextContent('Пока не написаны');
    fireEvent.change(criteria(), { target: { value: 'Верно обоснован ответ' } });
    fireEvent.change(score(), { target: { value: '3' } });
    expect(screen.getByRole('complementary')).toHaveTextContent('Критерии · максимум 3 баллаВерно обоснован ответ');
    fireEvent.click(saveButton());
    await waitFor(() => expect(sent()).toMatchObject({ criteria_md: 'Верно обоснован ответ', max_score: 3 }));
  });

  it('в первой части их нет, а тема второй части открывает и у новой задачи', async () => {
    const { again } = await open();
    expect(criteria()).toBeNull();
    again({ allTopics: [{ ...topics[0], exam_part: 2 }] });
    expect(criteria()).toBeVisible();
    fireEvent.focus(criteria());
    expect(screen.getByRole('radiogroup', { name: 'Куда вставлять' }).querySelector('.ant-segmented-item-selected')).toHaveTextContent('Критерии');
  });

  it('в черновике домашнего теста балла нет: его там негде хранить', async () => {
    await open({ localOnly: true, task: { ...task, criteria_md: 'К' } });
    expect(criteria()).toHaveValue('К');
    expect(score()).toBeNull();
  });
});

describe('«Отменить» для инструментов и ИИ', () => {
  const broken = '\\sqrt: начало аргумента: 5 конец аргумента';
  const undo = () => screen.getByRole('button', { name: 'Отменить правку инструмента' });
  const redo = () => screen.getByRole('button', { name: 'Вернуть правку инструмента' });
  const answer = () => screen.getByPlaceholderText('Введите ответ...');

  it('снимает и возвращает правку сразу во всех полях', async () => {
    await open({ task: { ...task, statement_md: broken, answer: broken } });
    expect(undo()).toBeDisabled();
    await repair(/Битые корни/);
    await waitFor(() => expect(statement()).toHaveValue('\\sqrt{5}'));
    expect(undo()).toHaveAttribute('title', 'Отменить: битые корни');
    fireEvent.click(undo());
    expect([statement().value, answer().value]).toEqual([broken, broken]);
    expect(screen.queryByText('Есть несохранённые правки')).toBeNull();
    fireEvent.click(redo());
    expect([statement().value, answer().value]).toEqual(['\\sqrt{5}', '\\sqrt{5}']);
    expect(redo()).toBeDisabled();
  });

  it('набранное после правки не пропадает: его возвращает «Вернуть»', async () => {
    await open({ task: { ...task, statement_md: broken } });
    await repair(/Битые корни/);
    await waitFor(() => expect(undo()).toBeEnabled());
    type('\\sqrt{5} и ещё');
    fireEvent.click(undo());
    expect(statement()).toHaveValue(broken);
    expect(await screen.findByText(/«Вернуть» восстановит всё/)).toBeVisible();
    fireEvent.click(redo());
    expect(statement()).toHaveValue('\\sqrt{5} и ещё');
    fireEvent.click(undo());
    type('Набрал заново');
    expect(redo()).toBeDisabled(); // иначе затёрло бы набранное
  });

  it('Ctrl+Z в поле снимает правку инструмента, но не мешает отменять набранное', async () => {
    await open({ task: { ...task, statement_md: broken } });
    await repair(/Битые корни/);
    await waitFor(() => expect(undo()).toBeEnabled());
    const key = (target, more) => press('я', target, { code: 'KeyZ', ctrlKey: true, ...more });
    expect(key(screen.getByPlaceholderText('Введите решение задачи...'))).toBe(true); // не его поле
    type('\\sqrt{5} и ещё');
    expect(key(statement())).toBe(true); // отменяет сам браузер
    type('\\sqrt{5}');
    expect(key(statement())).toBe(false);
    expect(statement()).toHaveValue(broken);
    expect(key(statement(), { shiftKey: true })).toBe(false);
    expect(statement()).toHaveValue('\\sqrt{5}');
  });

  it('ИИ: исправленные поля — одна отмена, сбой на полпути не трогает ничего', async () => {
    const reply = vi.fn(async (_, { body }) => ({ ok: true, json: async () => ({ text: `${JSON.parse(body).text}!` }) }));
    vi.stubGlobal('fetch', reply);
    await open({ task: { ...task, exam_part: 2, solution_md: 'Р', criteria_md: 'К' } });
    await repair(/Исправить LaTeX с ИИ/);
    await waitFor(() => expect(screen.getByPlaceholderText('За что сколько баллов...')).toHaveValue('К!'));
    expect(statement()).toHaveValue('Было!');
    fireEvent.click(undo());
    expect(statement()).toHaveValue('Было');
    expect(screen.getByPlaceholderText('За что сколько баллов...')).toHaveValue('К');

    reply.mockImplementationOnce(async () => ({ ok: true, json: async () => ({ text: 'Первое' }) }));
    reply.mockImplementationOnce(async () => ({ ok: false, status: 500, json: async () => ({}) }));
    await repair(/Исправить LaTeX с ИИ/);
    expect(await screen.findByText(/текст прежний/)).toBeVisible();
    expect(statement()).toHaveValue('Было');
  });

  it('у другой задачи история своя', async () => {
    const { again } = await open({ task: { ...task, statement_md: broken } });
    await repair(/Битые корни/);
    await waitFor(() => expect(undo()).toBeEnabled());
    again({ task: { ...task, id: 'task2' } });
    expect(undo()).toBeDisabled();
  });
});

describe('ответ', () => {
  it('говорит, проверится ли он сам, и исправляет запись номеров', async () => {
    await open({ task: { ...task, statement_md: 'Запишите номера верных утверждений.', answer: '1, 3' } });
    expect(screen.getByText(/такой ответ не совпадёт/)).toHaveClass('is-warn');
    fireEvent.click(screen.getByRole('button', { name: 'Исправить' }));
    expect(screen.getByPlaceholderText('Введите ответ...')).toHaveValue('13');
    expect(screen.getByText(/в любом порядке/)).not.toHaveClass('is-warn');
    fireEvent.click(screen.getByRole('button', { name: 'Отменить правку инструмента' }));
    expect(screen.getByPlaceholderText('Введите ответ...')).toHaveValue('1, 3');
  });
});

describe('где стоит и как решают', () => {
  it('строка в шапке, подробности по щелчку', async () => {
    api.getTaskStanding.mockResolvedValue({
      works: [{ id: 'w1', title: 'Зачёт', variants: [1, 2], archived: false }], hidden: 2, own: { c: 6, n: 10 }, reshu: { c: 10, n: 15 },
    });
    vi.spyOn(api, 'getTasksUsage').mockResolvedValue(new Map([['task1', ['работы', 'карточки']]]));
    await open({ task: { ...task, sdamgia_id: '77' } });
    fireEvent.click(await screen.findByRole('button', { name: /В 3 работах · верно 64 % из 25/ }));
    expect(await screen.findByRole('link', { name: 'Зачёт' })).toHaveAttribute('href', '/app/works/w1/edit');
    expect(screen.getByText('варианты 1, 2')).toBeVisible();
    expect(screen.getByText('и у других учителей: 2')).toBeVisible();
    expect(await screen.findByText('А ещё: карточки')).toBeVisible();
    expect(screen.getByText('Ученики в Lemma: верно 6 из 10, это 60 %')).toBeVisible();
    expect(screen.getByText('Журнал «Решу»: верно 10 из 15, это 67 %')).toBeVisible();
  });

  it('не прочиталось — не выдаёт это за «нигде», даёт повторить', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    api.getTaskStanding.mockRejectedValueOnce(new Error('x'));
    await open();
    const again = await screen.findByRole('button', { name: /Не узнали, где стоит задача/ });
    fireEvent.click(again);
    expect(await screen.findByRole('button', { name: /Ни в одной работе · ещё не решали/ })).toBeVisible();
  });

  it('новой задаче и черновику домашнего теста не нужно', async () => {
    const { again } = await open({ task: null });
    again({ task, localOnly: true });
    expect(api.getTaskStanding).not.toHaveBeenCalled();
  });
});

describe('«Сохранить копией»', () => {
  const button = () => screen.queryByRole('button', { name: /Сохранить копией/ });

  it('правки уходят в новую задачу, прежнюю не трогает', async () => {
    const copy = { id: 'task9', code: 'Б1-009' };
    const make = vi.spyOn(api, 'copyTask').mockResolvedValue({ task: copy, lost: 0 });
    const onCopied = vi.fn();
    await open({ onCopied });
    expect(button()).toBeDisabled();
    type('Стало');
    fireEvent.click(button());
    await waitFor(() => expect(onCopied).toHaveBeenCalledWith(copy));
    expect(make).toHaveBeenCalledWith(task, expect.objectContaining({ statement_md: 'Стало' }));
    expect(onSave).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('сбой — в окне, правки на месте; без onCopied кнопки нет', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(api, 'copyTask').mockRejectedValue(Object.assign(new Error('x'), { userText: 'Не удалось скачать рисунки задачи, копия не создана.' }));
    const { again } = await open({ onCopied: vi.fn() });
    type('Стало');
    fireEvent.click(button());
    expect(await screen.findByText(/копия не создана\. Правки остались в окне/)).toBeVisible();
    expect(onClose).not.toHaveBeenCalled();
    again({ onCopied: undefined });
    expect(button()).toBeNull();
  });
});

describe('соседняя задача', () => {
  const arrow = (name) => screen.getByRole('button', { name });
  const further = () => screen.getByRole('button', { name: 'Сохранить и дальше' });
  let nav;
  beforeEach(() => { nav = { label: '2 из 3', prev: vi.fn(), next: vi.fn() }; });

  it('без правок листает сразу и ничего не сохраняет', async () => {
    await open({ nav });
    expect(screen.getByText('2 из 3')).toBeVisible();
    fireEvent.click(arrow('Предыдущая задача'));
    fireEvent.click(arrow('Следующая задача'));
    fireEvent.click(further());
    expect(nav.prev).toHaveBeenCalledTimes(1);
    expect(nav.next).toHaveBeenCalledTimes(2);
    expect(onSave).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('«Сохранить и дальше» и Ctrl+Enter: сохранили — открыли следующую, окно не закрылось', async () => {
    await open({ nav });
    type('Стало');
    press('Enter', statement(), { ctrlKey: true });
    await waitFor(() => expect(nav.next).toHaveBeenCalledTimes(1));
    expect(sent().statement_md).toBe('Стало');
    expect(onClose).not.toHaveBeenCalled();
  });

  it('не сохранилось — остаётся на задаче', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    onSave.mockRejectedValue(Object.assign(new Error('x'), { status: 0 }));
    await open({ nav });
    type('Стало');
    fireEvent.click(further());
    expect(await screen.findByText(/Нет связи с сервером/)).toBeVisible();
    expect(nav.next).not.toHaveBeenCalled();
    expect(statement()).toHaveValue('Стало');
  });

  it('стрелка с правками спрашивает и после ответа ведёт туда, куда шли', async () => {
    await open({ nav });
    type('Стало');
    fireEvent.click(arrow('Предыдущая задача'));
    await question();
    expect(nav.prev).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Не сохранять' }));
    expect(nav.prev).toHaveBeenCalledTimes(1);
    fireEvent.click(arrow('Следующая задача'));
    fireEvent.click(within((await question()).closest('[role="dialog"]')).getByRole('button', { name: 'Сохранить' }));
    await waitFor(() => expect(nav.next).toHaveBeenCalledTimes(1));
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('пока соседняя грузится, поля и кнопки закрыты', async () => {
    let done;
    nav.next.mockReturnValue(new Promise((resolve) => { done = resolve; }));
    await open({ nav });
    fireEvent.click(arrow('Следующая задача'));
    expect(document.querySelector('.task-editor-form')).toHaveAttribute('inert');
    expect(arrow('Следующая задача')).toBeDisabled();
    saveKey();
    expect(onSave).not.toHaveBeenCalled();
    await act(async () => { done(); });
    expect(document.querySelector('.task-editor-form')).not.toHaveAttribute('inert');
  });

  it('последняя задача: дальше некуда', async () => {
    await open({ nav: { ...nav, next: null } });
    type('Стало');
    expect(further()).toBeDisabled();
    press('Enter', statement(), { ctrlKey: true });
    expect(onSave).not.toHaveBeenCalled();
  });
});
