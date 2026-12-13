/**
 * Удаление кампании с главной «Каникулярных заданий»: программы учеников
 * уходят вместе с кампанией (relation без каскада), работы программ — по
 * галочке, работы общего задания не трогаются.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { App as AntApp } from 'antd';
import { campaignDeletePlan } from '../components/workspace/summer/campaignDelete';

const campaigns = [
  { id: 'c1', title: 'Тест 1', year: 2026, status: 'draft', template_config: { blocks: [{ id: 'b1', work_id: 'shared' }] } },
  { id: 'c2', title: 'Зимнее задание', year: 2026, status: 'issued' },
];

const api = {
  getCampaigns: vi.fn(async () => campaigns),
  getTeachingGroups: vi.fn(async () => []),
  getCampaignPrograms: vi.fn(async () => ({
    s1: { id: 'p1', student: 's1' },
    s2: { id: 'p2', student: 's2' },
  })),
  getCampaignProgramItems: vi.fn(async () => [
    { id: 'i1', program: 'p1', params: { workId: 'w1', genTaskIds: ['t1'] } },
    { id: 'i2', program: 'p2', params: { workId: 'w2' } },
    { id: 'i3', program: 'p2', params: { url: 'https://example.com' } },
  ]),
  deleteWork: vi.fn(async () => true),
  deleteTask: vi.fn(async () => true),
  deleteStudyProgram: vi.fn(async () => true),
  deleteCampaign: vi.fn(async () => true),
};

let canDelete = true;
vi.mock('../shared/services/pocketbase', () => ({ api }));
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ canDelete }) }));

const { default: VacationCampaignList } = await import('../components/workspace/summer/VacationCampaignList');

function renderPage() {
  return render(
    <MemoryRouter>
      <AntApp><VacationCampaignList /></AntApp>
    </MemoryRouter>,
  );
}

describe('campaignDeletePlan', () => {
  it('собирает программы, работы и задачи без повторов', () => {
    const plan = campaignDeletePlan(
      [{ id: 'p1' }, { id: 'p2' }],
      [
        { program: 'p1', params: { workId: 'w1', genTaskIds: ['t1', 't2'] } },
        { program: 'p2', params: { workId: 'w1' } },
        { program: 'pX', params: { workId: 'чужая' } },
        { program: 'p2', params: {} },
      ],
    );
    expect(plan).toEqual({ programIds: ['p1', 'p2'], workIds: ['w1'], taskIds: ['t1', 't2'] });
  });
});

describe('VacationCampaignList — удаление', () => {
  beforeEach(() => { vi.clearAllMocks(); canDelete = true; });

  it('удаляет кампанию с программами и работами программ', async () => {
    renderPage();
    await waitFor(() => expect(screen.getByText('Тест 1')).toBeInTheDocument());
    fireEvent.click(screen.getAllByLabelText('Удалить кампанию')[0]);
    await waitFor(() => expect(screen.getByText(/программы учеников: 2/)).toBeInTheDocument());
    expect(api.getCampaignPrograms).toHaveBeenCalledWith('c1');
    expect(screen.getByText(/работы программ \(2\)/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Удалить' }));
    await waitFor(() => expect(api.deleteCampaign).toHaveBeenCalledWith('c1'));
    expect(api.deleteWork.mock.calls.map((c) => c[0])).toEqual(['w1', 'w2']);
    expect(api.deleteWork).not.toHaveBeenCalledWith('shared');
    expect(api.deleteTask).toHaveBeenCalledWith('t1');
    expect(api.deleteStudyProgram.mock.calls.map((c) => c[0])).toEqual(['p1', 'p2']);
    await waitFor(() => expect(screen.queryByText('Тест 1')).not.toBeInTheDocument());
    expect(screen.getByText('Зимнее задание')).toBeInTheDocument();
  });

  it('без галочки работы остаются, программы — удаляются', async () => {
    renderPage();
    await waitFor(() => expect(screen.getByText('Тест 1')).toBeInTheDocument());
    fireEvent.click(screen.getAllByLabelText('Удалить кампанию')[0]);
    const box = await screen.findByRole('checkbox');
    fireEvent.click(box);
    fireEvent.click(screen.getByRole('button', { name: 'Удалить' }));
    await waitFor(() => expect(api.deleteCampaign).toHaveBeenCalledWith('c1'));
    expect(api.deleteWork).not.toHaveBeenCalled();
    expect(api.deleteTask).not.toHaveBeenCalled();
    expect(api.deleteStudyProgram).toHaveBeenCalledTimes(2);
  });

  it('без прав на удаление корзины нет', async () => {
    canDelete = false;
    renderPage();
    await waitFor(() => expect(screen.getByText('Тест 1')).toBeInTheDocument());
    expect(screen.queryByLabelText('Удалить кампанию')).not.toBeInTheDocument();
  });
});
