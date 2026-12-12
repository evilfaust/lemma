/**
 * «Каникулярные задания» на «Сегодня» (v3.9.551): только идущие кампании,
 * сводка «сдано из», «отстают», «не приступили»; без доступа к разделу — пусто.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const navigate = vi.fn();
vi.mock('react-router-dom', async (orig) => ({ ...(await orig()), useNavigate: () => navigate }));

const auth = { summer: true };
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ hasSection: () => auth.summer }) }));

const campaign = {
  id: 'c1', title: 'Зимнее задание', status: 'issued', group: 'g1', deadline: '2027-01-11',
  expand: { group: { id: 'g1', name: '11 Б' } },
  template_config: { startDate: '2026-12-29', endDate: '2027-01-11', blocks: [] },
};
const api = {
  getCampaigns: vi.fn(async () => [
    campaign,
    { ...campaign, id: 'old', title: 'Летнее', template_config: { startDate: '2026-07-01', endDate: '2026-08-31' }, deadline: '2026-08-31' },
  ]),
  getStudentsByGroup: vi.fn(async () => [{ id: 's1', name: 'Аня' }, { id: 's2', name: 'Боря' }, { id: 's3', name: 'Вася', external: true }]),
  getCampaignPrograms: vi.fn(async () => ({
    s1: { id: 'p1', student: 's1', config: { startDate: '2026-12-29', endDate: '2027-01-11' } },
    s2: { id: 'p2', student: 's2', config: { startDate: '2026-12-29', endDate: '2027-01-11' } },
  })),
  getCampaignProgramItems: vi.fn(async () => [
    { id: 'i1', program: 'p1', session: 'a1', params: { week: 1 } },
    { id: 'i2', program: 'p1', session: 'a2', params: { week: 1 } },
    { id: 'i3', program: 'p2', session: 'b1', params: { week: 1 } },
  ]),
  getAttemptsBySessions: vi.fn(async () => [
    { id: 'x', session: 'a1', status: 'submitted', score: 4, total: 5, student: 's1', submitted_at: '2027-01-02T10:00:00Z' },
  ]),
};
vi.mock('../shared/services/pocketbase', () => ({ api }));

const { default: VacationCampaignsCard } = await import('../components/workspace/today/VacationCampaignsCard');

const renderCard = (now) => render(<MemoryRouter><VacationCampaignsCard now={now} /></MemoryRouter>);

describe('VacationCampaignsCard', () => {
  beforeEach(() => { vi.clearAllMocks(); auth.summer = true; vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(2027, 0, 5)); });

  it('идущая кампания: сдано из, отстаёт, не приступил; летняя прошлого года — нет', async () => {
    renderCard(new Date(2027, 0, 5));
    await waitFor(() => expect(screen.getByText('Зимнее задание')).toBeInTheDocument());
    expect(screen.queryByText('Летнее')).not.toBeInTheDocument();
    expect(screen.getByText('33%')).toBeInTheDocument();
    expect(screen.getByText(/сдано 1 из 3/)).toBeInTheDocument();
    expect(screen.getByText('отстают 1')).toBeInTheDocument();
    expect(screen.getByText('не приступили 1')).toBeInTheDocument();
    // Ученик без аккаунта в сводку не попал.
    expect(screen.queryByText(/без программы/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByText('Зимнее задание'));
    expect(navigate).toHaveBeenCalledWith('/app/summer/campaign/c1');
    vi.useRealTimers();
  });

  it('без раздела «Каникулы» блока нет и запросов нет', async () => {
    auth.summer = false;
    const { container } = renderCard(new Date(2027, 0, 5));
    await Promise.resolve();
    expect(container).toBeEmptyDOMElement();
    expect(api.getCampaigns).not.toHaveBeenCalled();
    vi.useRealTimers();
  });
});
