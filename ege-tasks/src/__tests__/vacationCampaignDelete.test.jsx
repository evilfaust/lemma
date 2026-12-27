/**
 * Удаление кампании с главной «Каникулярных заданий»: программы учеников
 * уходят вместе с кампанией (relation без каскада), выдачи и собранные работы —
 * по галочке, общие работы учителя остаются (v3.9.631).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { App as AntApp } from 'antd';
import { loadCampaignDeletePlan } from '../components/workspace/summer/campaignDelete';

const campaigns = [
  { id: 'c1', title: 'Тест 1', year: 2026, status: 'draft', template_config: { startDate: '2099-01-01', endDate: '2099-01-10', blocks: [{ id: 'b1', work_id: 'shared' }] } },
  { id: 'c2', title: 'Зимнее задание', year: 2026, status: 'issued', template_config: { startDate: '2099-01-01', endDate: '2099-01-10' } },
];

const api = {
  getCampaigns: vi.fn(async () => campaigns),
  getStudentsByGroup: vi.fn(async () => []),
  getAttemptsBySessions: vi.fn(async () => []),
  getTeachingGroups: vi.fn(async () => []),
  getCampaignPrograms: vi.fn(async () => [
    { id: 'p1', student: 's1' },
    { id: 'p2', student: 's2' },
  ]),
  getCampaignProgramItems: vi.fn(async () => [
    { id: 'i1', program: 'p1', session: 'se1', params: { workId: 'w1', genTaskIds: ['t1'] } },
    { id: 'i2', program: 'p2', session: 'se2', params: { workId: 'shared' } },
    { id: 'i3', program: 'p2', params: { url: 'https://example.com' } },
  ]),
  getProgramRemovalContext: vi.fn(async () => ({
    sessions: [{ id: 'se1', work: 'w1' }, { id: 'se2', work: 'shared' }, { id: 'se9', work: 'shared' }],
    linked: [{ id: 'i1', session: 'se1' }, { id: 'i2', session: 'se2' }],
  })),
  deleteSession: vi.fn(async () => true),
  deleteWork: vi.fn(async () => true),
  deleteTask: vi.fn(async () => true),
  deleteStudyProgram: vi.fn(async () => true),
  deleteCampaign: vi.fn(async () => true),
};

let canDelete = true;
vi.mock('../shared/services/pocketbase', () => ({ api }));
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ canDelete }) }));

const { default: VacationCampaignList } = await import('../components/workspace/summer/VacationCampaignList');

// «Удалить» — в меню карточки «Тест 1».
async function openDelete() {
  const card = await screen.findByRole('article', { name: 'Тест 1' });
  fireEvent.click(within(card).getByLabelText('Ещё действия'));
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Удалить' }));
}

function renderPage() {
  return render(
    <MemoryRouter>
      <AntApp><VacationCampaignList /></AntApp>
    </MemoryRouter>,
  );
}

describe('loadCampaignDeletePlan', () => {
  it('собирает программы, свою работу и выдачу общей', async () => {
    expect(await loadCampaignDeletePlan(api, 'c1')).toEqual({
      programIds: ['p1', 'p2'], workIds: ['w1'], sessionIds: ['se2'], taskIds: ['t1'], keptWorkIds: ['shared'],
    });
  });
  it('сбой чтения программ пробрасывается', async () => {
    api.getCampaignPrograms.mockRejectedValueOnce(new Error('сеть'));
    await expect(loadCampaignDeletePlan(api, 'c1')).rejects.toThrow('сеть');
  });
});

describe('VacationCampaignList — удаление', () => {
  beforeEach(() => { vi.clearAllMocks(); canDelete = true; });

  it('удаляет кампанию с программами и работами программ', async () => {
    renderPage();
    await openDelete();
    await waitFor(() => expect(screen.getByText(/программы учеников: 2/)).toBeInTheDocument());
    expect(api.getCampaignPrograms).toHaveBeenCalledWith('c1', { strict: true, all: true });
    expect(screen.getByText(/собранные для них работы: 1, выдачи остальных работ: 1/)).toBeInTheDocument();
    expect(screen.getByText(/останутся в «Моих работах»: 1/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Удалить' }));
    await waitFor(() => expect(api.deleteCampaign).toHaveBeenCalledWith('c1'));
    expect(api.deleteWork.mock.calls.map((c) => c[0])).toEqual(['w1']);
    expect(api.deleteSession.mock.calls.map((c) => c[0])).toEqual(['se2']);
    expect(api.deleteTask).toHaveBeenCalledWith('t1');
    expect(api.deleteStudyProgram.mock.calls.map((c) => c[0])).toEqual(['p1', 'p2']);
    await waitFor(() => expect(screen.queryByText('Тест 1')).not.toBeInTheDocument());
    expect(screen.getByText('Зимнее задание')).toBeInTheDocument();
  });

  it('без галочки работы остаются, программы — удаляются', async () => {
    renderPage();
    await openDelete();
    const box = await screen.findByRole('checkbox');
    fireEvent.click(box);
    fireEvent.click(screen.getByRole('button', { name: 'Удалить' }));
    await waitFor(() => expect(api.deleteCampaign).toHaveBeenCalledWith('c1'));
    expect(api.deleteWork).not.toHaveBeenCalled();
    expect(api.deleteSession).not.toHaveBeenCalled();
    expect(api.deleteTask).not.toHaveBeenCalled();
    expect(api.deleteStudyProgram).toHaveBeenCalledTimes(2);
  });

  it('не прочитали выдачи — удалить нельзя', async () => {
    api.getProgramRemovalContext.mockRejectedValueOnce(new Error('сеть'));
    renderPage();
    await openDelete();
    await waitFor(() => expect(screen.getByText(/удаление недоступно/)).toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'Удалить' })).toBeDisabled();
  });

  it('без прав на удаление пункта в меню нет', async () => {
    canDelete = false;
    renderPage();
    await waitFor(() => expect(screen.getByText('Тест 1')).toBeInTheDocument());
    fireEvent.click(within(screen.getByRole('article', { name: 'Тест 1' })).getByLabelText('Ещё действия'));
    expect(await screen.findByRole('menuitem', { name: 'Убрать в архив' })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'Удалить' })).not.toBeInTheDocument();
  });
});
