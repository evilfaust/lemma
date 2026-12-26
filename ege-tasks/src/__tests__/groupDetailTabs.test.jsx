import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App as AntApp } from 'antd';
import dayjs from 'dayjs';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';

// Карточка класса: четыре вкладки (v3.9.617).

const canEdit = vi.hoisted(() => ({ value: true }));
vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({ canEdit: canEdit.value, teacher: { id: 't' }, hasSection: () => true }),
}));
vi.mock('../components/workspace/CoTeachersSection', () => ({ default: () => <div>второй учитель</div>, teacherLabel: () => '' }));
vi.mock('../components/workspace/GroupTestsSection', () => ({ default: () => null }));
vi.mock('../components/workspace/summer/GroupCampaignsSection', () => ({ default: () => null }));
vi.mock('../components/workspace/course/CourseMembersSection', () => ({ default: () => null }));
vi.mock('../components/students/StudentLoginsModal', () => ({ default: () => null }));
vi.mock('../components/students/StudentEditModal', () => ({ default: () => null }));
vi.mock('../components/workspace/group/GroupLessonDialogs', () => ({
  default: ({ dialog }) => <div data-testid="dialog">{dialog ? `${dialog.kind}:${dialog.lesson?.id || ''}` : ''}</div>,
}));

const api = vi.hoisted(() => new Proxy({}, { get: (t, k) => (t[k] ||= vi.fn(async () => [])) }));
vi.mock('../shared/services/pocketbase', () => ({ api }));

const { default: GroupDetail } = await import('../components/workspace/GroupDetail');

const Where = () => { const l = useLocation(); return <div data-testid="url">{l.pathname + l.search}</div>; };
const open = (search = '') => render(
  <AntApp>
    <MemoryRouter initialEntries={[`/app/groups/g${search}`]}>
      <Where />
      <Routes>
        <Route path="/app/groups/:groupId" element={<GroupDetail />} />
        <Route path="*" element={null} />
      </Routes>
    </MemoryRouter>
  </AntApp>,
);
const day = (n) => dayjs().add(n, 'day').hour(12).minute(0).second(0).toISOString();
const lesson = (id, title, n, x = {}) => ({ id, title, group: 'g', owner: 't', status: 'planned', date_plan: day(n), materials: [], ...x });

beforeEach(() => {
  vi.clearAllMocks();
  canEdit.value = true;
  api.getTeachingGroup.mockResolvedValue({ id: 'g', name: '10 А', kind: 'class', subject: 'Математика' });
  api.getStudentsByGroup.mockResolvedValue([{ id: 'a', name: 'Анна' }, { id: 'b', name: 'Борис' }]);
  api.getLessons.mockResolvedValue([
    lesson('p', 'Степени', -2, { materials: [{ type: 'text', text: '§ 12', role: 'homework', due: 'next' }] }),
    lesson('n', 'Логарифмы', 2),
  ]);
  api.getJournalAttendance.mockResolvedValue([
    { lesson: 'p', student: 'a', status: 'present' }, { lesson: 'p', student: 'b', status: 'absent' },
  ]);
  api.getJournalColumns.mockResolvedValue([{ id: 'c' }]);
  api.getJournalMarks.mockResolvedValue([{ col: 'c', student: 'b', value: 'w' }]);
  api.getAttemptsByStudents.mockResolvedValue([]);
});

describe('карточка класса', () => {
  it('«Сейчас»: следующий и прошлый урок, ДЗ, кого не было, кто ждёт в журнале', async () => {
    open();
    expect(await screen.findByText('Логарифмы')).toBeInTheDocument();
    expect(screen.getByText('Степени')).toBeInTheDocument();
    expect(screen.getAllByText('§ 12')).toHaveLength(2); // «задано к уроку» и «задано к следующему»
    expect(screen.getByText('Борис', { selector: 'b' })).toBeInTheDocument();
    expect(screen.getByText('ждёт в журнале: 1')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Закрыть урок' }));
    expect(screen.getByTestId('dialog')).toHaveTextContent('close:p');
  });

  it('упавший журнал назван, а не выдан за «всё спокойно»', async () => {
    api.getJournalMarks.mockRejectedValue(new Error('нет сети'));
    open();
    expect(await screen.findByText(/Не удалось проверить: журнал/)).toBeInTheDocument();
    expect(screen.queryByText(/долгов в журнале нет/)).toBeNull();
    expect(screen.getByText('Логарифмы')).toBeInTheDocument();
  });

  it('упали уроки — это ошибка, а не «уроков нет»', async () => {
    api.getLessons.mockRejectedValue(new Error('нет сети'));
    open();
    expect(await screen.findByText('Не удалось загрузить уроки класса.')).toBeInTheDocument();
    expect(screen.queryByText('Ближайших уроков в календаре нет.')).toBeNull();
  });

  it('вкладка живёт в адресе; «Уроки» ищут по теме и открывают урок', async () => {
    open('?tab=lessons');
    expect(await screen.findByText('Впереди')).toBeInTheDocument();
    expect(screen.getByText('не было: 1')).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText('Тема или материал'), { target: { value: 'степ' } });
    expect(screen.queryByText('Логарифмы')).toBeNull();
    fireEvent.click(screen.getByText('Степени'));
    expect(screen.getByTestId('dialog')).toHaveTextContent('sheet:p');
    fireEvent.click(screen.getByRole('tab', { name: 'Настройки' }));
    expect(screen.getByTestId('url')).toHaveTextContent('/app/groups/g?tab=settings');
    expect(await screen.findByText('второй учитель')).toBeInTheDocument();
  });

  it('«Ученики»: посещаемость и результаты в одной строке', async () => {
    api.getAttemptsByStudents.mockResolvedValue([
      { id: 'x', student: 'a', status: 'submitted', score: 8, total: 10, submitted_at: '2026-10-02 10:00:00Z', created: '2026-10-02 10:00:00Z' },
    ]);
    open('?tab=students');
    await waitFor(() => expect(screen.getByText('Анна').closest('tr')).toHaveTextContent(/1 из 1.*1.*80%/));
    expect(screen.getByText('Борис').closest('tr')).toHaveTextContent('0 из 1');
  });

  it('«Журнал» открывает журнал этого класса; наблюдателю правка не предлагается', async () => {
    canEdit.value = false;
    open();
    await screen.findByText('Логарифмы');
    expect(screen.queryByRole('button', { name: 'Закрыть урок' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Журнал/ }));
    expect(screen.getByTestId('url')).toHaveTextContent('/app/journal?group=g');
  });
});
