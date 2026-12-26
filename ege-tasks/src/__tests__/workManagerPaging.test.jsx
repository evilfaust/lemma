// «Мои работы» (v3.9.555): карточки рисуются порциями по 40, следующая
// порция — при подходе к концу списка (IntersectionObserver) или кнопкой.
import { act, fireEvent, render, screen } from '@testing-library/react';
import { App } from 'antd';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

const { api, topics } = vi.hoisted(() => ({
  api: {
    getWorks: vi.fn(),
    getWorkFolders: vi.fn(),
    getWorkStats: vi.fn().mockResolvedValue({}),
    getSessionsByWork: vi.fn().mockResolvedValue([]),
    getMCTests: vi.fn().mockResolvedValue([]),
    getSessionsByMCTests: vi.fn().mockResolvedValue([]),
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

const { default: WorkManager } = await import('../components/WorkManager');

const pad = (n) => String(n).padStart(3, '0');
const makeWorks = (count, extra = () => ({})) => Array.from({ length: count }, (_, i) => ({
  id: `w${pad(i)}`,
  title: `Работа ${pad(i)}`,
  // убывающие даты — порядок «сначала новые» совпадает с номером
  created: new Date(Date.UTC(2026, 11, 1) - i * 60000).toISOString(),
  ...extra(i),
}));

const cardTitles = () => screen.queryAllByText(/^Работа \d{3}$/);

function renderPage() {
  return render(<MemoryRouter><App><WorkManager /></App></MemoryRouter>);
}

afterEach(() => {
  sessionStorage.clear();
  vi.unstubAllGlobals();
});

describe('WorkManager: подгрузка карточек', () => {
  it('рисует первые 40, «Показать ещё» добавляет по 40 до конца списка', async () => {
    api.getWorks.mockResolvedValue(makeWorks(100));
    api.getWorkFolders.mockResolvedValue([]);
    renderPage();

    expect(await screen.findByText('Работа 000')).toBeTruthy();
    expect(cardTitles()).toHaveLength(40);
    expect(screen.queryByText('Работа 040')).toBeNull();
    expect(screen.getByText('100 работ')).toBeTruthy(); // счётчик — по всем работам

    fireEvent.click(screen.getByRole('button', { name: 'Показать ещё' }));
    expect(cardTitles()).toHaveLength(80);
    fireEvent.click(screen.getByRole('button', { name: 'Показать ещё' }));
    expect(cardTitles()).toHaveLength(100);
    expect(screen.queryByRole('button', { name: 'Показать ещё' })).toBeNull();
  }, 20000);

  it('догружает сама, когда маркер конца списка виден', async () => {
    const observers = [];
    vi.stubGlobal('IntersectionObserver', class {
      constructor(callback) { this.callback = callback; observers.push(this); }
      observe() {}
      disconnect() { this.off = true; }
    });
    api.getWorks.mockResolvedValue(makeWorks(70));
    api.getWorkFolders.mockResolvedValue([]);
    renderPage();

    expect(await screen.findByText('Работа 000')).toBeTruthy();
    expect(cardTitles()).toHaveLength(40);
    const live = observers.filter(o => !o.off);
    expect(live).toHaveLength(1);
    act(() => live[0].callback([{ isIntersecting: true }]));
    expect(cardTitles()).toHaveLength(70);
  });

  it('поиск начинает с первой порции и ищет по всем работам', async () => {
    api.getWorks.mockResolvedValue(makeWorks(100));
    api.getWorkFolders.mockResolvedValue([]);
    renderPage();
    expect(await screen.findByText('Работа 000')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Показать ещё' }));
    expect(cardTitles()).toHaveLength(80);

    fireEvent.change(screen.getByLabelText('Поиск по своим работам'), { target: { value: 'Работа 095' } });
    expect(await screen.findByText('Работа 095')).toBeTruthy(); // за пределами первой порции
    expect(cardTitles()).toHaveLength(1);

    fireEvent.change(screen.getByLabelText('Поиск по своим работам'), { target: { value: 'Работа' } });
    await screen.findByText('Работа 000');
    expect(cardTitles()).toHaveLength(40); // снова первая порция
  }, 20000);

  it('в папке — свой счёт: переход начинает с первой порции', async () => {
    api.getWorks.mockResolvedValue(makeWorks(130, (i) => ({ folder: i < 60 ? 'Алгебра' : 'Геометрия' })));
    api.getWorkFolders.mockResolvedValue([['Алгебра'], ['Геометрия']]);
    renderPage();
    expect(await screen.findByText('Работа 000')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Показать ещё' }));
    expect(cardTitles()).toHaveLength(80);

    fireEvent.click(screen.getByRole('button', { name: 'Геометрия, работ: 70' }));
    expect(cardTitles()).toHaveLength(40);
    expect(screen.getByText('Работа 060')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Показать ещё' }));
    expect(cardTitles()).toHaveLength(70);
    expect(screen.queryByRole('button', { name: 'Показать ещё' })).toBeNull();
  }, 20000);
});
