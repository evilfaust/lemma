/**
 * Страница кампании (v3.9.550): недели общего задания, прогресс с общими
 * блоками, «Собрать всем» только тем, у кого пусто, и выдача классу при
 * прикреплении работы к блоку.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { App as AntApp } from 'antd';

const campaign = {
  id: 'c1', title: 'Зимнее задание', season: 'Зима', year: 2026, group: 'g1', status: 'issued',
  deadline: '2027-01-11 21:00:00.000Z', created: '2026-12-10 10:00:00.000Z',
  template_config: {
    startDate: '2026-12-29', endDate: '2027-01-11',
    blocks: [
      { id: 'b1', title: 'Устный счёт', session_id: 'shared1', work_id: 'w1', work_title: 'Устный счёт', week: 2 },
      { id: 'b2', title: 'Повторить формулы', url: 'https://example.com' },
    ],
  },
};

const api = {
  getCampaign: vi.fn(async () => campaign),
  getTeachingGroups: vi.fn(async () => [{ id: 'g1', name: '11 Б', grade: 11 }]),
  getStudentsByGroup: vi.fn(async () => [{ id: 's1', name: 'Аня' }, { id: 's2', name: 'Боря' }]),
  getCampaignPrograms: vi.fn(async () => ({ s1: { id: 'p1', student: 's1', status: 'issued', config: {} } })),
  getCampaignProgramItems: vi.fn(async () => [{ id: 'i1', program: 'p1', session: 'se1', params: { week: 1 } }]),
  getAttemptsBySessions: vi.fn(async () => [
    { id: 'a1', session: 'shared1', status: 'submitted', score: 5, total: 5, student: 's2', submitted_at: '2027-01-03T10:00:00Z' },
  ]),
  updateCampaign: vi.fn(async (id, data) => ({ ...campaign, ...data })),
  getWorks: vi.fn(async () => [{ id: 'w2', title: 'Тригонометрия' }]),
  getMCTestsLight: vi.fn(async () => []),
  getSessionsByWork: vi.fn(async () => []),
  getSessionsByMCTest: vi.fn(async () => []),
  createSession: vi.fn(async (data) => ({ id: 'newSession', ...data })),
  createMCTestSession: vi.fn(),
  updateSession: vi.fn(async () => ({})),
};

vi.mock('../shared/services/pocketbase', () => ({ api }));
vi.mock('../contexts/ReferenceDataContext', () => ({ useReferenceData: () => ({ topics: [], egeBaseTopics: [] }) }));
vi.mock('../components/workspace/MaterialPickerModal', () => ({ default: () => null }));

const { default: VacationCampaignDetail } = await import('../components/workspace/summer/VacationCampaignDetail');

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/app/summer/campaign/c1']}>
      <AntApp>
        <Routes>
          <Route path="/app/summer/campaign/:campaignId" element={<VacationCampaignDetail />} />
        </Routes>
      </AntApp>
    </MemoryRouter>,
  );
}

describe('VacationCampaignDetail', () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it('блоки по неделям, прогресс считает общий блок, «Собрать всем» — только пустым', async () => {
    renderPage();
    await waitFor(() => expect(screen.getByText('Зимнее задание')).toBeInTheDocument());
    expect(screen.getByText(/Неделя 2 · /)).toBeInTheDocument();
    expect(screen.getByText('На всё время каникул')).toBeInTheDocument();
    // Выдачи общего блока попали в запрос попыток вместе с личными.
    await waitFor(() => expect(api.getAttemptsBySessions).toHaveBeenCalled());
    const sessions = api.getAttemptsBySessions.mock.calls[0][0];
    expect(sessions).toEqual(expect.arrayContaining(['se1', 'shared1']));
    // У Ани программа с пунктом — собирать некому, кроме Бори.
    await waitFor(() => expect(screen.getByText(/Собрать всем по слабым темам \(1\)/)).toBeInTheDocument());
    // Работ 3: у Ани личная + общий блок, у Бори общий блок; сдал Боря — 1 из 3.
    await waitFor(() => expect(screen.getByText('1 из 3')).toBeInTheDocument());
  });

  it('прикреплённая к блоку работа получает выдачу классу', async () => {
    renderPage();
    await waitFor(() => expect(screen.getByText('Добавить блок')).toBeInTheDocument());
    fireEvent.click(screen.getByText('Добавить блок'));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByPlaceholderText('Вычислительные навыки'), { target: { value: 'Тригонометрия на неделю' } });
    await waitFor(() => expect(api.getWorks).toHaveBeenCalled());
    // Работа: открыть селект и выбрать.
    const selects = within(dialog).getAllByRole('combobox');
    fireEvent.mouseDown(selects[1]);
    fireEvent.click(await screen.findByTitle('Тригонометрия'));
    fireEvent.click(within(dialog).getByText('Сохранить'));
    await waitFor(() => expect(api.createSession).toHaveBeenCalled());
    expect(api.createSession.mock.calls[0][0]).toMatchObject({ work: 'w2', is_open: true, groups: ['g1'] });
    await waitFor(() => expect(api.updateCampaign).toHaveBeenCalled(), { timeout: 2000 });
    const saved = api.updateCampaign.mock.calls.at(-1)[1].template_config;
    // Даты каникул не стёрлись при сохранении блоков.
    expect(saved.startDate).toBe('2026-12-29');
    expect(saved.blocks.at(-1)).toMatchObject({ title: 'Тригонометрия на неделю', session_id: 'newSession', work_id: 'w2' });
  });

  it('программы не прочитались — «Собрать всем» нет, есть «Повторить»', async () => {
    api.getCampaignPrograms.mockRejectedValueOnce(new Error('сеть'));
    renderPage();
    await waitFor(() => expect(screen.getByText('Не удалось прочитать программы учеников')).toBeInTheDocument());
    expect(screen.queryByText(/Собрать всем/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByText('Повторить'));
    await waitFor(() => expect(screen.getByText(/Собрать всем по слабым темам \(1\)/)).toBeInTheDocument());
  });

  it('пункты не прочитались — кнопка сборки недоступна', async () => {
    api.getCampaignProgramItems.mockRejectedValueOnce(new Error('сеть'));
    renderPage();
    await waitFor(() => expect(screen.getByText(/Не удалось прочитать работы/)).toBeInTheDocument());
    expect(screen.getByText(/Собрать всем/).closest('button')).toBeDisabled();
  });

  it('черновик: подпись, «Выдать классу» и назначение общих выдач', async () => {
    api.getCampaign.mockResolvedValueOnce({
      ...campaign, status: 'draft',
      template_config: { ...campaign.template_config, blocks: [{ id: 'b1', title: 'Устный счёт', session_id: 'shared1', work_id: 'w1', class_session: true }] },
    });
    renderPage();
    await waitFor(() => expect(screen.getByText(/ученики этого задания пока не видят/)).toBeInTheDocument());
    fireEvent.click(screen.getByText('Выдать классу'));
    await waitFor(() => expect(screen.getByText(/Без программы пока 1/)).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'Выдать' }));
    await waitFor(() => expect(api.updateSession).toHaveBeenCalledWith('shared1', { groups: ['g1'] }));
    expect(api.updateCampaign.mock.calls[0][1]).toMatchObject({ status: 'issued' });
    await waitFor(() => expect(screen.queryByText(/пока не видят/)).not.toBeInTheDocument());
  });
});
