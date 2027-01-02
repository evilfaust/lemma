/**
 * Редактор программы ученика (v3.9.631): вопрос перед пересборкой, удаление
 * без чужих результатов, сбой чтения ≠ «программы нет», подпись о черновике.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { App as AntApp } from 'antd';

const program = { id: 'p1', status: 'draft', config: { startDate: '2026-12-29', endDate: '2027-01-11', blocks: { algebra: { enabled: true }, geometry: { enabled: true } } } };
const items = [
  { id: 'auto', title: 'Дроби', block_type: 'algebra', session: 'sa', params: { week: 1, perTopic: 4, workId: 'wa' } },
  { id: 'manual', title: 'Общий тест', block_type: 'custom', session: 'sm', params: { week: 1, workId: 'shared' } },
];
let campaign;
const api = {
  getStudent: vi.fn(async () => ({ id: 's1', name: 'Аня', telegram_id: '1' })),
  getCampaign: vi.fn(async () => campaign),
  getStudyProgramForCampaign: vi.fn(async () => program),
  getProgramItems: vi.fn(async () => items),
  getAttemptsBySessions: vi.fn(async () => [{ id: 'a', session: 'sa', status: 'submitted', score: 1, total: 2, submitted_at: '2027-01-01T10:00:00Z' }]),
  getProgramRemovalContext: vi.fn(async () => ({ sessions: [{ id: 'sm', work: 'shared' }, { id: 'sx', work: 'shared' }], linked: [] })),
  deleteProgramItem: vi.fn(async () => true),
  deleteWork: vi.fn(async () => true),
  deleteSession: vi.fn(async () => true),
  deleteTask: vi.fn(async () => true),
};
const assemble = vi.fn(async () => ({ program, items: [{}], kept: null }));

vi.mock('../shared/services/pocketbase', () => ({ api }));
vi.mock('../contexts/ReferenceDataContext', () => ({ useReferenceData: () => ({ topics: [], subtopics: [] }) }));
vi.mock('../hooks/useStudentWeaknessProfile', () => ({ useStudentWeaknessProfile: () => ({ profile: [], history: { seen: new Set(), mistakes: new Map() }, loading: false, error: null, reload: () => {} }) }));
vi.mock('../components/workspace/MaterialPickerModal', () => ({ default: () => null }));
vi.mock('../components/workspace/summer/buildProgram', () => ({
  assembleSummerProgram: assemble, addExistingWorkItem: vi.fn(), generateWorkItem: vi.fn(),
  isAutoItem: (it) => it.params?.perTopic != null,
}));

const { default: StudentProgramEditor } = await import('../components/workspace/summer/StudentProgramEditor');

const renderPage = () => render(
  <MemoryRouter initialEntries={['/app/summer/s1?campaign=c1']}>
    <AntApp><Routes><Route path="/app/summer/:studentId" element={<StudentProgramEditor />} /></Routes></AntApp>
  </MemoryRouter>,
);

describe('StudentProgramEditor', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    campaign = { id: 'c1', status: 'issued', template_config: {} };
  });

  it('пересборка спрашивает и называет сданное', async () => {
    renderPage();
    fireEvent.click(await screen.findByText('Пересобрать по слабым темам'));
    expect(await screen.findByText(/Сдано работ из них: 1/)).toBeInTheDocument();
    expect(assemble).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Пересобрать' }));
    await waitFor(() => expect(assemble).toHaveBeenCalledTimes(1));
  });

  it('не удалось проверить сданное — пересборки нет', async () => {
    renderPage();
    const btn = await screen.findByText('Пересобрать по слабым темам');
    api.getAttemptsBySessions.mockRejectedValueOnce(new Error('сеть'));
    fireEvent.click(btn);
    expect(await screen.findByText(/Не удалось проверить, что ученик уже сдал/)).toBeInTheDocument();
    expect(assemble).not.toHaveBeenCalled();
  });

  it('удаление общей работы убирает только выдачу ученика', async () => {
    renderPage();
    const row = (await screen.findByText('Общий тест')).closest('tr');
    fireEvent.click(row.querySelector('.ant-btn-dangerous'));
    expect(await screen.findByText(/Сама работа останется в «Моих работах»/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Удалить' }));
    await waitFor(() => expect(api.deleteSession).toHaveBeenCalledWith('sm'));
    expect(api.deleteProgramItem).toHaveBeenCalledWith('manual');
    expect(api.deleteWork).not.toHaveBeenCalled();
  });

  it('программа не прочиталась — экран ошибки, а не пустой план', async () => {
    api.getStudyProgramForCampaign.mockRejectedValueOnce(new Error('сеть'));
    renderPage();
    expect(await screen.findByText('Не удалось загрузить программу')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Повторить'));
    expect(await screen.findByText('Общий тест')).toBeInTheDocument();
  });

  it('подпись о черновике — по статусу кампании', async () => {
    campaign = { ...campaign, status: 'draft' };
    renderPage();
    expect(await screen.findByText(/Задание в черновике/)).toBeInTheDocument();
  });
});
