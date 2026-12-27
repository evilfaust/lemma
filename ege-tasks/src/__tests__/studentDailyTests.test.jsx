import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { App, ConfigProvider, theme } from 'antd';

const api = vi.hoisted(() => ({ getMyDailyTests: vi.fn(), saveDailyTestAttempt: vi.fn(), getDailyTestNotifications: vi.fn(), readDailyTestNotifications: vi.fn(), uploadDailyTestFile: vi.fn(), removeDailyTestFile: vi.fn() }));
vi.mock('../shared/services/pocketbase', () => ({ api }));
vi.mock('../components/MathRenderer', () => ({ default: ({ text }) => <div>{text}</div> }));
vi.mock('../student/pwa/useAppUpdate', () => ({ useBlockAppReload: vi.fn() }));
import StudentDailyTests from '../components/student/StudentDailyTests';

const future = ms => new Date(Date.now() + ms).toISOString();
const item = (extra = {}) => ({ id: 'assignment', test: 'test', title: 'ЕДТ №1', series_title: 'База · 11 А', sequence: 1,
  state: 'assigned', availability: 'open', opens_at: future(-3600000), deadline: future(3600000), revision: 0,
  variant: 1, grading_state: 'pending', score: 0, max_score: 21, ...extra });
const tasks = [{ key: '1', number: 1, statement_md: 'Условие задачи', max_score: 1, response_type: 'short' }];
const response = value => ({ item: value, server_now: new Date().toISOString() });
const show = () => render(<App><StudentDailyTests student={{ id: 'student' }} /></App>);

beforeEach(() => {
  vi.resetAllMocks(); localStorage.clear();
  api.getDailyTestNotifications.mockResolvedValue({ items: [], unread: 0 });
  window.history.replaceState({}, '', '/student/?v=daily-tests');
  window.scrollTo = vi.fn();
});

describe('кабинет ЕДТ', () => {
  it('считает текст и письменный файл в прогрессе, переводит к пропущенному заданию без потери черновика', async () => {
    window.history.replaceState({}, '', '/student/?v=daily-tests&assignment=assignment');
    const mixed = [...tasks, { key: '14', number: 14, statement_md: 'Докажите', max_score: 2, response_type: 'written' },
      { key: '15', number: 15, statement_md: 'Решите', max_score: 2, response_type: 'written' }];
    api.getMyDailyTests.mockResolvedValue(response(item({ state: 'started', revision: 1, tasks: mixed, responses: {},
      files: [{ id: 'file', key: '14', name: 'Решение.pdf' }] })));
    show();
    const input = await screen.findByRole('textbox', { name: 'Ответ на задание 1' });
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '1');
    fireEvent.change(input, { target: { value: '0' } });
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '2');
    fireEvent.click(screen.getByRole('button', { name: 'К первому заданию без ответа' }));
    expect(document.activeElement).toHaveTextContent('Задача 15');
    fireEvent.click(screen.getByRole('button', { name: 'Задание 1: заполнено' }));
    expect(document.activeElement).toContainElement(input);
    expect(input).toHaveValue('0');
    expect(JSON.parse(localStorage.getItem('lemma.edt.student.assignment')).responses).toEqual({ 1: '0' });
    fireEvent.click(screen.getByRole('button', { name: 'Сдать тест' }));
    expect(await screen.findByRole('dialog')).toHaveTextContent('Заполнено 2 из 3 заданий.Без ответа: №15.');
    fireEvent.click(screen.getByRole('button', { name: 'Продолжить решать' }));
  });

  it('меняет цвета вместе с общей темой и не пишет «Откроется» у начатого теста', async () => {
    window.history.replaceState({}, '', '/student/?v=daily-tests&assignment=assignment');
    api.getMyDailyTests.mockResolvedValue(response(item({ state: 'started', tasks })));
    // Как в StudentApp: глобальный App находится выше локальной настройки темы.
    const page = dark => <App><ConfigProvider theme={{ algorithm: dark ? theme.darkAlgorithm : theme.defaultAlgorithm }}>
      <StudentDailyTests student={{ id: 'student' }} />
    </ConfigProvider></App>;
    const { rerender } = render(page(false));
    await screen.findByRole('textbox', { name: 'Ответ на задание 1' });
    const lightText = screen.getByRole('main').style.getPropertyValue('--edt-text');
    const lightSurface = screen.getByRole('main').style.getPropertyValue('--edt-surface');
    rerender(page(true));
    expect(screen.getByRole('main').style.getPropertyValue('--edt-text')).not.toBe(lightText);
    expect(screen.getByRole('main').style.getPropertyValue('--edt-surface')).not.toBe(lightSurface);
    expect(screen.queryByText(/Откроется/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Сдать тест' }));
    const darkDialog = await screen.findByRole('dialog');
    const darkClass = darkDialog.className;
    fireEvent.click(within(darkDialog).getByRole('button', { name: 'Продолжить решать' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    rerender(page(false));
    fireEvent.click(screen.getByRole('button', { name: 'Сдать тест' }));
    const lightDialog = await screen.findByRole('dialog');
    expect(lightDialog.className).not.toBe(darkClass);
    fireEvent.click(within(lightDialog).getByRole('button', { name: 'Продолжить решать' }));
    expect(api.getMyDailyTests).toHaveBeenCalledTimes(1);
  });

  it('показывает будущие и сданные отдельно, сохраняет закрытые несданные в делах', async () => {
    api.getMyDailyTests.mockResolvedValue({ items: [item(), item({ id: 'future', title: 'Будущий ЕДТ', opens_at: future(3600000), availability: 'scheduled' }),
      item({ id: 'done', title: 'Сданный ЕДТ', state: 'submitted', score: 0, grading_state: 'graded', submitted_at: future(-1000) }),
      item({ id: 'closed', title: 'Закрытый ЕДТ', availability: 'closed' })], server_now: new Date().toISOString() });
    show();
    expect(await screen.findByText('ЕДТ №1')).toBeInTheDocument();
    expect(screen.getByText('Закрытый ЕДТ')).toBeInTheDocument();
    expect(screen.queryByText('Будущий ЕДТ')).not.toBeInTheDocument();
    fireEvent.click(screen.getByText('Впереди'));
    expect(screen.getByText('Будущий ЕДТ')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Сданные'));
    expect(screen.getByText('Сданный ЕДТ')).toBeInTheDocument();
    expect(screen.getByText('0 из 21')).toBeInTheDocument();
  });

  it('при ошибке не показывает ложное пустое расписание', async () => {
    api.getMyDailyTests.mockRejectedValue(new Error('Нет связи с сервером'));
    show();
    expect(await screen.findByText('Нет связи с сервером')).toBeInTheDocument();
    expect(screen.queryByText('Здесь появятся тесты, которые назначит учитель')).not.toBeInTheDocument();
  });

  it('не начинает попытку при просмотре будущего теста', async () => {
    window.history.replaceState({}, '', '/student/?v=daily-tests&assignment=assignment');
    api.getMyDailyTests.mockResolvedValue(response(item({ availability: 'scheduled', opens_at: future(3600000) })));
    show();
    await screen.findByText('Запланирован');
    expect(screen.queryByRole('button', { name: 'Начать тест' })).not.toBeInTheDocument();
    expect(api.saveDailyTestAttempt).not.toHaveBeenCalled();
  });

  it('начинает по явному действию и сохраняет черновик на сервер', async () => {
    window.history.replaceState({}, '', '/student/?v=daily-tests&assignment=assignment');
    api.getMyDailyTests.mockResolvedValue(response(item()));
    api.saveDailyTestAttempt.mockImplementation((action, body) => Promise.resolve(response(item({ state: 'started', revision: action === 'start' ? 1 : 2, tasks, responses: body.responses || {} }))));
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Начать тест' }));
    const input = await screen.findByRole('textbox', { name: 'Ответ на задание 1' });
    fireEvent.change(input, { target: { value: '1,5' } });
    expect(JSON.parse(localStorage.getItem('lemma.edt.student.assignment')).responses).toEqual({ 1: '1,5' });
    await waitFor(() => expect(api.saveDailyTestAttempt).toHaveBeenCalledWith('save', { id: 'assignment', revision: 1, responses: { 1: '1,5' } }), { timeout: 3000 });
    await waitFor(() => expect(localStorage.getItem('lemma.edt.student.assignment')).toBeNull());
  });

  it('после конфликта версий сохраняет локальную копию и блокирует повторное затирание', async () => {
    window.history.replaceState({}, '', '/student/?v=daily-tests&assignment=assignment');
    api.getMyDailyTests.mockResolvedValue(response(item({ state: 'started', revision: 4, tasks, responses: { 1: '2' } })));
    api.saveDailyTestAttempt.mockRejectedValue(Object.assign(new Error('Ответы изменились на другом устройстве'), { status: 409 }));
    show();
    fireEvent.change(await screen.findByRole('textbox', { name: 'Ответ на задание 1' }), { target: { value: '3' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));
    expect(await screen.findByText('Ответы изменились на другом устройстве')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Ответ на задание 1' })).toBeDisabled();
    expect(JSON.parse(localStorage.getItem('lemma.edt.student.assignment')).responses[1]).toBe('3');
    expect(screen.getByRole('button', { name: 'Сдать тест' })).toBeDisabled();
  });

  it('сдаёт ответы, показывает серверный результат и не отправляет рассчитанный клиентом балл', async () => {
    window.history.replaceState({}, '', '/student/?v=daily-tests&assignment=assignment');
    api.getMyDailyTests.mockResolvedValue(response(item({ state: 'started', revision: 2, tasks, responses: { 1: '5' } })));
    api.saveDailyTestAttempt.mockResolvedValue(response(item({ state: 'submitted', revision: 3, tasks, responses: { 1: '5' }, results: [{ key: '1', score: 1 }],
      score: 1, max_score: 1, grading_state: 'graded', submitted_at: future(-1) })));
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Сдать тест' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Сдать тест' }));
    expect(await screen.findByText('1 из 1')).toBeInTheDocument();
    expect(api.saveDailyTestAttempt).toHaveBeenCalledWith('submit', { id: 'assignment', revision: 2, responses: { 1: '5' } });
    expect(screen.queryByRole('button', { name: 'Сдать тест' })).not.toBeInTheDocument();
  });
  it('принимает письменное решение и файл, сохраняя текст перед загрузкой', async () => {
    window.history.replaceState({}, '', '/student/?v=daily-tests&assignment=assignment');
    const written = [{ key: '14', number: 14, statement_md: 'Докажите', max_score: 2, response_type: 'written' }];
    api.getMyDailyTests.mockResolvedValue(response(item({ state: 'started', revision: 1, tasks: written, responses: {} })));
    api.saveDailyTestAttempt.mockResolvedValue(response(item({ state: 'started', revision: 2, tasks: written, responses: { 14: 'Доказательство' } })));
    api.uploadDailyTestFile.mockResolvedValue({ file: { id: 'file', key: '14', name: 'solution.pdf' } });
    show();
    const input = await screen.findByRole('textbox', { name: 'Ответ на задание 14' });
    expect(input.tagName).toBe('TEXTAREA');
    fireEvent.change(input, { target: { value: 'Доказательство' } });
    const file = new File(['%PDF-1.4'], 'solution.pdf', { type: 'application/pdf' });
    fireEvent.change(screen.getByLabelText('Файл решения задания 14'), { target: { files: [file] } });
    await waitFor(() => expect(api.uploadDailyTestFile).toHaveBeenCalledWith('assignment', '14', file));
    expect(api.saveDailyTestAttempt).toHaveBeenCalledWith('save', { id: 'assignment', revision: 1, responses: { 14: 'Доказательство' } });
  });
  it('показывает уведомления и отмечает их прочитанными на сервере', async () => {
    api.getMyDailyTests.mockResolvedValue({ items: [], server_now: future(0) });
    api.getDailyTestNotifications.mockResolvedValueOnce({ items: [{ key: 'open:test', assignment: 'assignment', text: 'Открыт новый тест', read: false }], unread: 1 })
      .mockResolvedValue({ items: [], unread: 0 });
    api.readDailyTestNotifications.mockResolvedValue({ ok: true });
    show();
    expect(await screen.findByRole('button', { name: 'Открыт новый тест' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Отметить прочитанными' }));
    await waitFor(() => expect(api.readDailyTestNotifications).toHaveBeenCalledWith(['open:test']));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Открыт новый тест' })).not.toBeInTheDocument());
  });
});

describe('ответ на соответствие — клетки А–Г', () => {
  const match = { key: '2', number: 2, max_score: 1, response_type: 'short',
    statement_md: 'Установите соответствие.\n\n| А | Б | В | Г |\n| --- | --- | --- | --- |\n|  |  |  |  |' };
  const open = async (responses = {}) => {
    window.history.replaceState({}, '', '/student/?v=daily-tests&assignment=assignment');
    api.getMyDailyTests.mockResolvedValue(response(item({ state: 'started', revision: 1, tasks: [match], responses })));
    api.saveDailyTestAttempt.mockImplementation((action, body) => Promise.resolve(response(item({ state: 'started', revision: 2, tasks: [match], responses: body.responses }))));
    show();
    const cells = [];
    for (const letter of 'АБВГ') cells.push(await screen.findByRole('textbox', { name: `Ответ на задание 2, ${letter}` }));
    return cells;
  };
  const draft = () => JSON.parse(localStorage.getItem('lemma.edt.student.assignment')).responses[2];

  it('цифра переводит в следующую клетку, пустая хранится и не считается заполненной', async () => {
    const [a, b, c, d] = await open();
    expect(screen.queryByText(/\| А \|/)).not.toBeInTheDocument();
    fireEvent.change(a, { target: { value: '2' } });
    expect(document.activeElement).toBe(b);
    fireEvent.change(c, { target: { value: '3' } });
    fireEvent.change(d, { target: { value: '1' } });
    expect(draft()).toBe('2_31');
    expect(screen.getByRole('button', { name: 'Задание 2: без ответа' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Сдать тест' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('Без ответа: №2.');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Продолжить решать' }));
    fireEvent.change(b, { target: { value: '4' } });
    expect(draft()).toBe('2431');
    expect(screen.getByRole('button', { name: 'Задание 2: заполнено' })).toBeInTheDocument();
  });

  it('вставка раскладывается по клеткам, новая цифра заменяет старую, Backspace идёт назад', async () => {
    const [a, b, c, d] = await open();
    fireEvent.paste(a, { clipboardData: { getData: () => '2, 4, 3, 1' } });
    expect([a, b, c, d].map(node => node.value).join('')).toBe('2431');
    fireEvent.change(b, { target: { value: '41' } }); // телефон дописал «1» к прежней «4»
    expect(draft()).toBe('2131');
    fireEvent.change(d, { target: { value: '' } });
    fireEvent.keyDown(d, { key: 'Backspace' });
    expect(draft()).toBe('21__');
    expect(document.activeElement).toBe(c);
    fireEvent.change(d, { target: { value: 'г' } });
    expect(draft()).toBe('21__');
  });

  it('прежний ответ строкой раскладывается по клеткам', async () => {
    const cells = await open({ 2: '2, 4, 3, 1' });
    expect(cells.map(node => node.value)).toEqual(['2', '4', '3', '1']);
  });
});

it('после сдачи у каждого номера видно, верно или нет, а не «заполнено»', async () => {
  window.history.replaceState({}, '', '/student/?v=daily-tests&assignment=assignment');
  const list = [1, 2, 3, 4, 5].map(n => ({ key: String(n), number: n, statement_md: 'Условие ' + n, max_score: n > 3 ? 2 : 1, response_type: n > 3 ? 'written' : 'short' }));
  api.getMyDailyTests.mockResolvedValue(response(item({ state: 'submitted', grading_state: 'awaiting_review', submitted_at: future(-1), tasks: list,
    responses: { 1: '1', 2: '7', 4: 'а', 5: 'б' }, results: [1, 0, 0, 1, null].map((score, i) => ({ key: String(i + 1), score })) })));
  show();
  expect(await screen.findByRole('button', { name: 'Задание 1: верно' })).toHaveTextContent('1 ✓');
  expect(screen.getByRole('button', { name: 'Задание 2: неверно' })).toHaveTextContent('2 ✗');
  expect(screen.getByRole('button', { name: 'Задание 3: нет ответа' })).toHaveTextContent('3 ✗');
  expect(screen.getByRole('button', { name: 'Задание 4: 1 из 2 баллов' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Задание 5: проверяет учитель' })).toBeInTheDocument();
  expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
});

it('после нового допуска не восстанавливает черновик старой попытки и передаёт поколение серверу', async () => {
  window.history.replaceState({}, '', '/student/?v=daily-tests&assignment=assignment');
  localStorage.setItem('lemma.edt.student.assignment', JSON.stringify({ revision: 1, responses: { 1: 'Прежний ответ' } }));
  api.getMyDailyTests.mockResolvedValue(response(item({ epoch: 2, state: 'started', revision: 8, tasks, responses: {} })));
  api.saveDailyTestAttempt.mockImplementation((action, body) => Promise.resolve(response(item({ epoch: 2, state: 'started', revision: 9, tasks, responses: body.responses }))));
  show(); const input = await screen.findByRole('textbox', { name: 'Ответ на задание 1' });
  expect(input).toHaveValue(''); expect(screen.queryByRole('button', { name: 'Восстановить копию' })).not.toBeInTheDocument();
  fireEvent.change(input, { target: { value: 'Новый ответ' } }); fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));
  await waitFor(() => expect(api.saveDailyTestAttempt).toHaveBeenCalledWith('save', { id: 'assignment', revision: 8, epoch: 2, responses: { 1: 'Новый ответ' } }));
  expect(JSON.parse(localStorage.getItem('lemma.edt.student.assignment')).responses[1]).toBe('Прежний ответ');
});

it('после удаления учителем показывает отдельный допуск и не предлагает начать новую попытку', async () => {
  window.history.replaceState({}, '', '/student/?v=daily-tests&assignment=assignment');
  api.getMyDailyTests.mockResolvedValue(response(item({ epoch: 1, attempt_blocked: true })));
  show(); expect(await screen.findByText('Попытка закрыта учителем. Новый допуск выдаётся отдельно.')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Начать тест' })).not.toBeInTheDocument(); expect(api.saveDailyTestAttempt).not.toHaveBeenCalled();
});


it('общий бумажный балл не показывает пустые ответы и ложный прогресс решения', async () => {
  window.history.replaceState({}, '', '/student/?v=daily-tests&assignment=assignment');
  api.getMyDailyTests.mockResolvedValue(response(item({ state: 'submitted', grading_state: 'graded', entry_mode: 'score', result_source: 'teacher', time_precision: 'unknown', timeliness: 'unknown', score: 0, tasks, responses: {}, results: [] })));
  show(); expect(await screen.findByText('0 из 21')).toBeInTheDocument();
  expect(screen.getByText('Ответ по этому заданию не записан')).toBeInTheDocument();
  expect(screen.queryByRole('textbox', { name: 'Ответ на задание 1' })).not.toBeInTheDocument();
  expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
});
