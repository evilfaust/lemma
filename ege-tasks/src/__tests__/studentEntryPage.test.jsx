import { beforeEach, describe, it, expect, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import StudentEntryPage from '../components/student/StudentEntryPage';

const { api } = vi.hoisted(() => ({ api: { getAuthStudent: vi.fn(), getStudentImageToken: vi.fn() } }));
vi.mock('../shared/services/pocketbase', () => ({ api }));
vi.mock('../services/pocketbase', () => ({ api }));

const state = (session, extra = {}) => ({ session, loading: false, error: null, startAttempt: vi.fn(async () => {}), ...extra });

describe('экран «Начать работу»', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.getAuthStudent.mockReturnValue({ id: 's1', name: 'Мила Иванова' });
    api.getStudentImageToken.mockResolvedValue('');
  });

  it('показывает название, ученика и срок; кнопка начинает попытку', async () => {
    const deadline = new Date(Date.now() + 3 * 86400000).toISOString();
    const s = state({ id: 'x', is_open: true, student_title: 'Каникулярное ДЗ', deadline, expand: { work: { title: '11 БАЗА. Каникулы' } } });
    render(<StudentEntryPage studentSession={s} />);
    expect(screen.getByRole('heading', { name: 'Каникулярное ДЗ' })).toBeInTheDocument();
    expect(screen.getByText('11 БАЗА. Каникулы')).toBeInTheDocument();
    expect(screen.getByText('Мила Иванова')).toBeInTheDocument();
    expect(screen.getByText('Сдать до')).toBeInTheDocument();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Начать работу/ })); });
    expect(s.startAttempt).toHaveBeenCalledWith('Мила Иванова');
  });

  it('не повторяет название работы и без срока не показывает строку срока; у теста — «Начать тест»', () => {
    const s = state({ id: 'x', mc_test: 'm1', student_title: 'Тест', expand: { work: { title: 'Тест' } } });
    render(<StudentEntryPage studentSession={s} />);
    expect(screen.getAllByText('Тест')).toHaveLength(1);
    expect(screen.queryByText('Сдать до')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Начать тест/ })).toBeInTheDocument();
  });

  it('при закрытом приёме кнопки нет', () => {
    render(<StudentEntryPage studentSession={state({ id: 'x', is_open: false })} />);
    expect(screen.getByText('Приём ответов закрыт')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Начать/ })).not.toBeInTheDocument();
  });
});
