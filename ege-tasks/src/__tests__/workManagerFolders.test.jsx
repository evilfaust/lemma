import { fireEvent, render, screen, within } from '@testing-library/react';
import { App } from 'antd';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import WorkManager from '../components/WorkManager';

const { api, topics } = vi.hoisted(() => ({
  api: {
    getWorks: vi.fn(),
    getWorkFolders: vi.fn().mockResolvedValue([]),
    getSessionsByWorks: vi.fn(),
    getWorkStats: vi.fn().mockResolvedValue({}),
    getSessionsByWork: vi.fn().mockResolvedValue([]),
    updateWork: vi.fn(),
    manageWorkFolder: vi.fn(),
  },
  topics: [],
}));

vi.mock('../services/pocketbase', () => ({ api }));
vi.mock('../contexts/ReferenceDataContext', () => ({ useReferenceData: () => ({ topics }) }));
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ canEdit: true }) }));
vi.mock('../hooks/useWorkClassGroups', () => ({ default: () => [] }));
vi.mock('../components/worksheet/GeneratorSheetsTab', () => ({ default: () => null }));
vi.mock('../components/worksheet/RelatedWorksModal', () => ({ default: () => null }));
vi.mock('../components/worksheet/RepeatedErrorsModal', () => ({ default: () => null }));

afterEach(() => {
  localStorage.removeItem('wm.collapsedFolders');
  localStorage.removeItem('wm.collapsedWorkFolders');
});

it('создаёт пустую папку и удаляет её через меню ветки', async () => {
  const folder = ['Черновики'];
  api.getWorks.mockResolvedValue([]);
  api.getWorkFolders.mockResolvedValueOnce([]);
  api.manageWorkFolder.mockResolvedValueOnce({ path: folder, created: true, paths: [folder] });
  api.manageWorkFolder.mockResolvedValueOnce({ from: folder, to: [], works: [], paths: [] });

  render(<App><MemoryRouter><WorkManager /></MemoryRouter></App>);
  fireEvent.click(await screen.findByRole('button', { name: /Новая папка/ }));
  const create = await screen.findByRole('dialog', { name: 'Создать папку' });
  fireEvent.change(within(create).getByLabelText('Название папки'), { target: { value: folder[0] } });
  fireEvent.click(within(create).getByRole('button', { name: 'Создать' }));

  expect(await screen.findByRole('button', { name: 'Черновики, работ: 0' })).toBeInTheDocument();
  expect(api.manageWorkFolder).toHaveBeenCalledWith('create', { from: undefined, path: folder });
  fireEvent.click(screen.getByRole('button', { name: 'Действия с папкой «Черновики»' }));
  fireEvent.click(await screen.findByRole('menuitem', { name: /Удалить папку/ }));
  const warning = await screen.findByText(/Все работы этой ветки переместятся/);
  const confirm = warning.closest('[role="dialog"]');
  fireEvent.click(within(confirm).getByRole('button', { name: 'Удалить папку' }));
  expect(await screen.findByText('Нет работ')).toBeInTheDocument();
  expect(api.manageWorkFolder).toHaveBeenCalledWith('delete', { from: folder, path: undefined });
});

it('раскрывает ветки в общем списке, запоминает их состояние и сохраняет новую подпапку', async () => {
  const works = [
    { id: 'legacy', title: 'Старая работа', folder: '10 класс / Сечения' },
    { id: 'root', title: 'Вводная работа', folder: '10 класс' },
    { id: 'nested', title: 'Практика', folder: '10 класс', folder_path: ['10 класс', 'Стереометрия'] },
  ];
  api.getWorks.mockResolvedValue(works);
  api.getSessionsByWorks.mockResolvedValue([]);
  api.updateWork.mockImplementation(async (id, { folder, folderPath }) => {
    const work = works.find(item => item.id === id);
    Object.assign(work, { folder, folder_path: folderPath });
    return work;
  });

  localStorage.setItem('wm.collapsedFolders', JSON.stringify(['10 класс']));
  const renderManager = () => render(<App><MemoryRouter><WorkManager /></MemoryRouter></App>);
  const { unmount } = renderManager();
  const root = await screen.findByRole('button', { name: '10 класс, работ: 2', expanded: false });
  expect(screen.getByRole('button', { name: '10 класс / Сечения, работ: 1' })).toBeInTheDocument();
  expect(screen.queryByText('Вводная работа')).toBeNull();

  fireEvent.click(root);
  const nested = screen.getByRole('button', { name: 'Стереометрия, работ: 1', expanded: true });
  expect(screen.getByText('Практика')).toBeInTheDocument();
  fireEvent.click(nested);
  expect(screen.getByText('Вводная работа')).toBeInTheDocument();
  expect(screen.queryByText('Практика')).toBeNull();
  fireEvent.click(root);
  expect(screen.queryByRole('button', { name: 'Стереометрия, работ: 1' })).toBeNull();
  fireEvent.click(root);
  fireEvent.click(screen.getByRole('button', { name: 'Стереометрия, работ: 1', expanded: false }));
  expect(screen.getByText('Практика')).toBeInTheDocument();

  const workCard = screen.getByText('Практика').closest('.wm-work-card');
  fireEvent.click(within(workCard).getByRole('button', { name: 'Изменить папку работы' }));
  const dialog = await screen.findByRole('dialog', { name: 'Папка работы' });
  fireEvent.change(within(dialog).getByLabelText('Новая подпапка'), { target: { value: 'Сечения' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Сохранить' }));

  const child = await screen.findByRole('button', { name: 'Сечения, работ: 1', expanded: true });
  expect(api.updateWork).toHaveBeenCalledWith('nested', {
    folder: '10 класс',
    folderPath: ['10 класс', 'Стереометрия', 'Сечения'],
  });
  expect(screen.getByText('Практика')).toBeInTheDocument();
  fireEvent.click(child);
  unmount();
  renderManager();
  expect(await screen.findByRole('button', { name: 'Сечения, работ: 1', expanded: false })).toBeInTheDocument();
  expect(screen.queryByText('Практика')).toBeNull();
  expect(screen.getByText('Вводная работа')).toBeInTheDocument();
});

it('показывает сохранённые папки и подпапки, даже пока нет работ', async () => {
  const parent = '11 БАЗА 26/27 подготовка';
  api.getWorks.mockResolvedValue([]);
  api.getWorkFolders.mockResolvedValueOnce([[parent, 'Планиметрия']]);
  render(<App><MemoryRouter><WorkManager /></MemoryRouter></App>);
  const folder = await screen.findByRole('button', { name: `${parent}, работ: 0`, expanded: true });
  expect(screen.getByRole('button', { name: 'Планиметрия, работ: 0', expanded: true })).toBeInTheDocument();
  fireEvent.click(folder);
  expect(screen.queryByRole('button', { name: 'Планиметрия, работ: 0' })).toBeNull();
});
