import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { App, Modal } from 'antd';
import TaskEditModal from '../components/TaskEditModal';
import TaskCard from '../components/TaskCard';
import { api } from '../services/pocketbase';

vi.mock('../contexts/AuthContext', async original => ({ ...await original(), useAuth: () => ({ canEdit: true, canDelete: true, aiEnabled: true }) }));
vi.mock('../components/SimilarTasksPanel', () => ({ default: () => null }));
vi.mock('../components/task-basket/TaskBasketButton', () => ({ default: () => null }));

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

describe('карточка в «Все задачи»', () => {
  const openCard = async () => {
    const onUpdate = vi.fn();
    render(<App><TaskCard task={task} allTopics={topics} allSubtopics={subtopics} onUpdate={onUpdate} /></App>);
    fireEvent.click(screen.getByTitle('Редактировать задачу'));
    await screen.findByRole('dialog');
    return onUpdate;
  };

  it('сбой сохранения виден один раз, окно открыто', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(api, 'updateTask').mockRejectedValue(Object.assign(new Error('x'), { status: 0 }));
    await openCard();
    type('Стало');
    fireEvent.click(saveButton());
    expect(await screen.findAllByText(/Нет связи с сервером/)).toHaveLength(1);
    expect(statement()).toHaveValue('Стало');
  });

  it('удаление сначала смотрит, где задача стоит', async () => {
    vi.spyOn(api, 'getTasksUsage').mockResolvedValue(new Map([['task1', ['работы']]]));
    const remove = vi.spyOn(api, 'deleteTask').mockResolvedValue(true);
    const force = vi.spyOn(api, 'forceDeleteTask').mockResolvedValue(true);
    const onUpdate = await openCard();
    fireEvent.click(within(document.querySelector('.task-editor-footer')).getByRole('button', { name: /Удалить/ }));
    const confirm = await waitFor(() => document.querySelector('.ant-popconfirm .ant-btn-dangerous') || Promise.reject(new Error('нет')));
    fireEvent.click(confirm);
    await screen.findByRole('button', { name: 'Удалить отовсюду' });
    expect(document.querySelectorAll('.ant-modal-confirm')).toHaveLength(1); // вопрос один
    expect(remove).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Удалить отовсюду' }));
    await waitFor(() => expect(onUpdate).toHaveBeenCalled());
    expect(force.mock.calls).toEqual([['task1']]);
  });
});
