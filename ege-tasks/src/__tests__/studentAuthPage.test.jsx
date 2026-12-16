import { beforeEach, describe, it, expect, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { App } from 'antd';
import StudentAuthPage from '../components/student/StudentAuthPage';

const { api } = vi.hoisted(() => ({ api: { loginStudent: vi.fn(), registerStudent: vi.fn() } }));
vi.mock('../shared/services/pocketbase', () => ({ api }));
vi.mock('../services/pocketbase', () => ({ api }));
vi.mock('../student/pwa/useAppUpdate', () => ({ useBlockAppReload: () => {} }));

const renderPage = (props) => render(<App><StudentAuthPage onAuthSuccess={vi.fn()} {...props} /></App>);
const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const submit = async (name) => { await act(async () => { fireEvent.click(screen.getByRole('button', { name })); }); };

describe('экран входа ученика по ссылке', () => {
  beforeEach(() => { vi.resetAllMocks(); });

  it('показывает вид работы, название и срок выдачи', () => {
    const deadline = new Date(Date.now() + 3 * 86400000).toISOString();
    renderPage({ session: { id: 's', student_title: 'Каникулярное ДЗ', deadline }, sessionTitle: 'Каникулярное ДЗ' });
    expect(screen.getByRole('heading', { name: 'Каникулярное ДЗ' })).toBeInTheDocument();
    expect(screen.getByText('Работа от учителя')).toBeInTheDocument();
    expect(screen.getByText('Сдать до')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Вход' })).toHaveAttribute('aria-selected', 'true');
  });

  it('у теста — свой чип, без срока строки срока нет; в кабинете чипа нет', () => {
    const { unmount } = renderPage({ session: { id: 's', mc_test: 'm1' } });
    expect(screen.getByText('Тест с вариантами ответа')).toBeInTheDocument();
    expect(screen.queryByText('Сдать до')).not.toBeInTheDocument();
    unmount();
    renderPage({ cabinet: true });
    expect(screen.getByRole('heading', { name: 'Кабинет ученика' })).toBeInTheDocument();
    expect(screen.queryByText('Работа от учителя')).not.toBeInTheDocument();
  });

  it('вход обрезает пробелы в логине; ошибка видна в карточке', async () => {
    const onAuthSuccess = vi.fn();
    api.loginStudent.mockRejectedValueOnce(new Error('400'));
    render(<App><StudentAuthPage onAuthSuccess={onAuthSuccess} session={{ id: 's' }} /></App>);
    type('Логин', ' ivanov.p ');
    type('Пароль', '1234');
    await submit(/Войти/);
    expect(api.loginStudent).toHaveBeenCalledWith('ivanov.p', '1234');
    expect(screen.getByRole('alert')).toHaveTextContent('Неверный логин или пароль');
    expect(onAuthSuccess).not.toHaveBeenCalled();

    api.loginStudent.mockResolvedValueOnce({ record: { id: 'st', name: 'Пётр Иванов' } });
    await submit(/Войти/);
    expect(onAuthSuccess).toHaveBeenCalledWith({ id: 'st', name: 'Пётр Иванов' });
  });

  it('регистрация: переключатель, создание аккаунта и вход', async () => {
    const onAuthSuccess = vi.fn();
    api.registerStudent.mockResolvedValue({});
    api.loginStudent.mockResolvedValue({ record: { id: 'n', name: 'Иванов Иван' } });
    render(<App><StudentAuthPage onAuthSuccess={onAuthSuccess} /></App>);
    fireEvent.click(screen.getByRole('tab', { name: 'Регистрация' }));
    type('Фамилия и имя', 'Иванов Иван');
    type('Логин', 'ivan123');
    type('Пароль', 'qwer');
    await submit(/Зарегистрироваться/);
    expect(api.registerStudent).toHaveBeenCalledWith({ username: 'ivan123', password: 'qwer', passwordConfirm: 'qwer', name: 'Иванов Иван' });
    expect(onAuthSuccess).toHaveBeenCalled();
  });
});
