// Загрузка и сохранение работы (v3.9.625): недогруженную работу не показываем и
// не сохраняем, состав с попытками не трогаем, лишнее убираем последним.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { App as AntApp } from 'antd';
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';

const api = vi.hoisted(() => Object.fromEntries([
  'getWork', 'getVariantsByWork', 'getVariantsByWorks', 'getAttemptsCountByWork', 'getSessionsByWork', 'getTasksByIds',
  'updateWork', 'updateVariant', 'createVariant', 'deleteVariant', 'createWork', 'deleteWork',
].map(name => [name, vi.fn()])));

vi.mock('../services/pocketbase', () => ({ api }));
vi.mock('../contexts/ReferenceDataContext', () => ({ useReferenceData: () => ({ topics: [], tags: [], subtopics: [], years: [], sources: [] }) }));
vi.mock('../contexts/AuthContext', () => ({ useOptionalAuth: () => ({ teacher: { id: 'me' } }) }));
vi.mock('../components/WorkEditor', () => ({
  default: ({ work, meta, onMeta, variants, setVariants, patchTasks, onSave, onCopy, onUndo, compositionDirty, hasAttempts, dirty, lost }) => (
    <>
      <h1>{work.id}: {meta.title}</h1>
      <p>{variants.map(v => `${v.number}(${v.tasks.map(t => t.id)})`).join(' ')}</p>
      <span>{compositionDirty ? 'Состав изменён' : 'Состав сохранён'}</span>
      <span>{hasAttempts ? 'Есть попытки' : 'Нет попыток'}</span>
      <span>{dirty ? 'Есть правки' : 'Правок нет'}</span>
      {lost.map(l => <span key={l.number}>Потеряно в {l.number}: {l.count}</span>)}
      <button onClick={() => setVariants(prev => [...prev, { number: 3, tasks: [{ id: 'new' }] }])}>Добавить вариант</button>
      <button onClick={() => setVariants(prev => prev.slice(0, 1))}>Оставить первый</button>
      <button onClick={() => patchTasks(prev => prev.map(v => ({ ...v, tasks: v.tasks.filter(t => t.id !== 'a') })))}>Удалить задачу из банка</button>
      <button onClick={onUndo}>Отменить</button>
      <button onClick={() => onMeta({ title: '  Новое имя ' })}>Переименовать</button>
      <button onClick={() => onMeta({ title: ' ' })}>Стереть название</button>
      <button onClick={() => onMeta({ workClass: { groupId: 'group10', label: '10 БАЗА', grade: 10, color: 'violet' } })}>Группа</button>
      <button onClick={() => onMeta({ workClass: { label: '7 класс · интенсив', color: 'rose' } })}>Метка</button>
      <button onClick={onSave}>Сохранить</button>
      <button onClick={onCopy}>Копия</button>
    </>
  ),
}));

import WorkEditorPage from '../components/WorkEditorPage';

const WORK = { id: 'work1', title: 'Контрольная', class: 11, exam_level: 'base', folder: 'Зима', folder_path: ['Зима', '10 БАЗА'], owner: 'me' };
const record = (id, number, tasks, loaded = tasks) => ({
  id, number, tasks, order: tasks.map((taskId, position) => ({ taskId, position })), expand: { tasks: loaded.map(t => ({ id: t })) },
});
const click = name => fireEvent.click(screen.getByRole('button', { name }));

function open() {
  window.history.pushState({}, '', '/app/works/work1/edit');
  render(
    <AntApp><BrowserRouter>
      <Link to="/app/today">Сегодня</Link>
      <Routes>
        <Route path="/app/works/work1/edit" element={<WorkEditorPage initialWorkId="work1" />} />
        <Route path="/app/works/copy/edit" element={<p>Открыта копия</p>} />
        <Route path="/app/today" element={<p>Рабочий стол</p>} />
      </Routes>
    </BrowserRouter></AntApp>,
  );
  return screen.findByRole('heading', { level: 1 });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  api.getWork.mockResolvedValue(WORK);
  api.getVariantsByWork.mockResolvedValue([record('v1', 1, ['a']), record('v2', 2, ['b'])]);
  api.getVariantsByWorks.mockResolvedValue([{ id: 'v1', number: 1 }, { id: 'v2', number: 2 }]);
  api.getAttemptsCountByWork.mockResolvedValue(0);
  api.getSessionsByWork.mockResolvedValue([]);
  api.getTasksByIds.mockResolvedValue([]);
  api.updateWork.mockImplementation(async (id, patch) => ({ id, ...patch }));
  api.createWork.mockResolvedValue({ id: 'copy' });
  api.deleteWork.mockResolvedValue({});
});

describe('загрузка', () => {
  it.each(['getWork', 'getVariantsByWork', 'getAttemptsCountByWork', 'getSessionsByWork'])('сбой %s — не пустая работа, а «Повторить»', async (method) => {
    api[method].mockRejectedValueOnce(new Error('нет сети'));
    open().catch(() => {});
    expect(await screen.findByText('Работа не загрузилась')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Сохранить' })).toBeNull();
    click('Повторить');
    expect(await screen.findByText('work1: Контрольная')).toBeVisible();
    expect(screen.getByText('1(a) 2(b)')).toBeVisible();
  });

  it('работы нет в базе — так и сказано', async () => {
    api.getWork.mockResolvedValue(null);
    open().catch(() => {});
    expect(await screen.findByText(/Работа не найдена/)).toBeVisible();
  });

  it('недостающие в ответе задачи дочитываются; нет ответа — это сбой', async () => {
    api.getVariantsByWork.mockResolvedValue([record('v1', 1, ['a', 'x'], ['a'])]);
    api.getTasksByIds.mockRejectedValueOnce(new Error('нет сети')).mockResolvedValue([{ id: 'x' }]);
    open().catch(() => {});
    await screen.findByText('Работа не загрузилась');
    click('Повторить');
    expect(await screen.findByText('1(a,x)')).toBeVisible();
    expect(screen.getByText('Правок нет')).toBeVisible();
  });

  it('удалённую из банка задачу называем, а правкой не считаем', async () => {
    api.getVariantsByWork.mockResolvedValue([record('v1', 1, ['a', 'x'], ['a'])]);
    await open();
    expect(screen.getByText('Потеряно в 1: 1')).toBeVisible();
    expect(screen.getByText('Правок нет')).toBeVisible();
  });
});

describe('сохранение', () => {
  it('параметры пишутся только изменённые, состав не трогается', async () => {
    api.getAttemptsCountByWork.mockResolvedValue(11);
    await open();
    click('Группа');
    click('Сохранить');
    await waitFor(() => expect(api.updateWork).toHaveBeenCalledWith('work1', {
      class: 10, exam_level: 'school', class_marker: { groupId: 'group10', label: '10 БАЗА', grade: 10, color: 'violet' },
    }));
    await screen.findByText('Правок нет');
    click('Метка');
    click('Сохранить');
    await waitFor(() => expect(api.updateWork).toHaveBeenLastCalledWith('work1', {
      class: 7, exam_level: 'school', class_marker: { label: '7 класс · интенсив', grade: 7, color: 'rose' },
    }));
    await screen.findByText('Правок нет');
    click('Переименовать');
    click('Сохранить');
    await waitFor(() => expect(api.updateWork).toHaveBeenLastCalledWith('work1', { title: 'Новое имя' }));
    for (const call of ['getVariantsByWorks', 'updateVariant', 'createVariant', 'deleteVariant', 'createWork']) {
      expect(api[call]).not.toHaveBeenCalled();
    }
  });

  it('без названия не сохраняет', async () => {
    await open();
    click('Стереть название');
    click('Сохранить');
    expect(await screen.findByText('Введите название работы')).toBeVisible();
    expect(api.updateWork).not.toHaveBeenCalled();
  });

  it('сначала записывает все варианты и только потом убирает лишний', async () => {
    await open();
    click('Оставить первый');
    click('Добавить вариант');
    click('Сохранить');
    await screen.findByText('Состав сохранён');
    expect(api.updateVariant).toHaveBeenCalledWith('v1', { work: 'work1', number: 1, tasks: ['a'], order: [{ taskId: 'a', position: 0 }] });
    expect(api.createVariant).toHaveBeenCalledWith(expect.objectContaining({ work: 'work1', number: 3, tasks: ['new'] }));
    expect(api.deleteVariant).toHaveBeenCalledExactlyOnceWith('v2');
    expect(api.deleteVariant.mock.invocationCallOrder[0]).toBeGreaterThan(api.createVariant.mock.invocationCallOrder[0]);
  });

  it('не записалось — ничего не удаляет, правки остаются', async () => {
    api.createVariant.mockRejectedValue(new Error('нет сети'));
    await open();
    click('Оставить первый');
    click('Добавить вариант');
    click('Сохранить');
    expect(await screen.findByText(/Не удалось сохранить/)).toBeVisible();
    expect(api.deleteVariant).not.toHaveBeenCalled();
    expect(screen.getByText('Состав изменён')).toBeVisible();
  });

  it('попытка появилась после открытия — состав не пишется, следующее нажатие сохраняет новой работой', async () => {
    api.getAttemptsCountByWork.mockResolvedValueOnce(0).mockResolvedValue(3);
    await open();
    click('Добавить вариант');
    click('Сохранить');
    await screen.findByText('Есть попытки');
    expect(api.updateWork).not.toHaveBeenCalled();
    expect(api.getVariantsByWorks).not.toHaveBeenCalled();
    click('Сохранить');
    expect(await screen.findByText('Открыта копия')).toBeVisible();
    expect(api.createWork).toHaveBeenCalledWith(expect.objectContaining({ title: 'Контрольная', folder: 'Зима', folder_path: ['Зима', '10 БАЗА'] }));
    expect(api.createVariant).toHaveBeenCalledTimes(3);
    expect(api.updateVariant).not.toHaveBeenCalled();
  });

  it('отменённая правка состава не мешает сохранить параметры работы с попытками', async () => {
    api.getAttemptsCountByWork.mockResolvedValue(3);
    await open();
    click('Добавить вариант');
    click('Отменить');
    expect(screen.getByText('Состав сохранён')).toBeVisible();
    click('Переименовать');
    click('Сохранить');
    await waitFor(() => expect(api.updateWork).toHaveBeenCalledOnce());
    expect(api.createWork).not.toHaveBeenCalled();
  });

  it('задача удалена из самого банка — это не правка состава', async () => {
    await open();
    click('Удалить задачу из банка');
    expect(screen.getByText('1() 2(b)')).toBeVisible();
    expect(screen.getByText('Правок нет')).toBeVisible();
  });
});

describe('копия', () => {
  it('встаёт в ту же папку и открывается', async () => {
    await open();
    click('Копия');
    expect(await screen.findByText('Открыта копия')).toBeVisible();
    expect(api.createWork).toHaveBeenCalledWith(expect.objectContaining({
      title: 'Контрольная (копия)', archived: false, folder: 'Зима', folder_path: ['Зима', '10 БАЗА'],
    }));
  });

  it('чужая работа копируется без папки', async () => {
    api.getWork.mockResolvedValue({ ...WORK, owner: 'colleague' });
    await open();
    click('Копия');
    await screen.findByText('Открыта копия');
    expect(api.createWork.mock.calls[0][0]).not.toHaveProperty('folder');
  });

  it('вариант не записался — недоделанной копии не остаётся', async () => {
    api.createVariant.mockRejectedValue(new Error('нет сети'));
    await open();
    click('Копия');
    expect(await screen.findByText(/Не удалось сохранить/)).toBeVisible();
    expect(api.deleteWork).toHaveBeenCalledWith('copy');
  });
});

describe('уход со страницы', () => {
  const leave = () => fireEvent.click(screen.getByRole('link', { name: 'Сегодня' }));
  const dialog = () => screen.findByRole('dialog', { name: 'Сохранить правки в работе?' });

  it('без правок уходит сразу', async () => {
    await open();
    leave();
    expect(await screen.findByText('Рабочий стол')).toBeVisible();
  });

  it('с правками спрашивает; «Остаться» ничего не теряет', async () => {
    await open();
    click('Переименовать');
    leave();
    fireEvent.click(within(await dialog()).getByRole('button', { name: 'Остаться' }));
    expect(screen.queryByText('Рабочий стол')).toBeNull();
    expect(screen.getByText('Есть правки')).toBeVisible();
  });

  it('«Не сохранять» уходит без записи', async () => {
    await open();
    click('Переименовать');
    leave();
    fireEvent.click(within(await dialog()).getByRole('button', { name: 'Не сохранять' }));
    expect(await screen.findByText('Рабочий стол')).toBeVisible();
    expect(api.updateWork).not.toHaveBeenCalled();
  });

  it('«Сохранить» записывает и уходит туда, куда шли', async () => {
    await open();
    click('Переименовать');
    leave();
    fireEvent.click(within(await dialog()).getByRole('button', { name: 'Сохранить' }));
    expect(await screen.findByText('Рабочий стол')).toBeVisible();
    expect(api.updateWork).toHaveBeenCalledWith('work1', { title: 'Новое имя' });
  });

  it('работа со сдачами: состав уходит в новую работу, а мы — куда шли', async () => {
    api.getAttemptsCountByWork.mockResolvedValue(3);
    await open();
    click('Добавить вариант');
    leave();
    fireEvent.click(within(await dialog()).getByRole('button', { name: 'Сохранить как новую' }));
    expect(await screen.findByText('Рабочий стол')).toBeVisible();
    expect(api.createWork).toHaveBeenCalledOnce();
    expect(api.updateVariant).not.toHaveBeenCalled();
  });
});
