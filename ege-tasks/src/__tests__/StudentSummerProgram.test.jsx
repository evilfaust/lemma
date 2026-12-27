/**
 * Тесты ученического каникулярного задания: видно ли, что уже сделано.
 *
 * Ученики жаловались, что список работ есть, а статуса выполнения нет —
 * проверяем, что факт сдачи доезжает до строки, счётчика недели и сводки.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';

const program = {
  id: 'prog1',
  campaign: '',
  config: { startDate: '2026-06-01', endDate: '2026-06-14' },
};

const items = [
  { id: 'i1', session: 'se1', title: 'Алгебра · неделя 1', block_type: 'algebra', params: { week: 1 } },
  { id: 'i2', session: 'se2', title: 'Геометрия · неделя 1', block_type: 'geometry', params: { week: 1 } },
  { id: 'i3', session: 'se3', title: 'Алгебра · неделя 2', block_type: 'algebra', params: { week: 2 } },
];

// se1 — сдана, se2 — начата и не сдана, se3 — ни одной попытки.
const attempts = [
  { id: 'a1', session: 'se1', status: 'submitted', score: 7, total: 10, submitted_at: '2026-06-03T10:00:00Z' },
  { id: 'a2', session: 'se2', status: 'started', score: 0, total: 0, created: '2026-06-04T10:00:00Z' },
];

let current = { program, campaign: null };

vi.mock('../shared/services/pocketbase', () => ({
  api: {
    getCurrentStudyProgram: vi.fn(async () => current),
    getProgramItems: vi.fn(async () => items),
    getCampaign: vi.fn(async () => null),
    getAttemptsBySessions: vi.fn(async () => attempts),
  },
}));

vi.mock('../components/MathRenderer', () => ({ default: ({ text }) => <span>{text}</span> }));

const { default: StudentSummerProgram } = await import('../components/student/StudentSummerProgram');

describe('StudentSummerProgram — статус выполнения', () => {
  it('показывает сделанное, начатое и нетронутое', async () => {
    render(<StudentSummerProgram student={{ id: 'st1', name: 'Ученик' }} />);

    // Сводка: из трёх выдач сдана одна.
    await waitFor(() => expect(screen.getByText('1 из 3')).toBeInTheDocument());

    // Метки по строкам.
    expect(screen.getByText(/сделано · 7\/10/)).toBeInTheDocument();
    expect(screen.getByText('начато')).toBeInTheDocument();
    expect(screen.getAllByText('ещё не начато').length).toBeGreaterThan(0);

    // Подписи кнопок зависят от состояния.
    expect(screen.getByText('Ещё раз')).toBeInTheDocument();
    expect(screen.getByText('Продолжить')).toBeInTheDocument();
    expect(screen.getAllByText('Решать').length).toBeGreaterThan(0);
  });

  it('считает сданные работы по неделям', async () => {
    render(<StudentSummerProgram student={{ id: 'st1', name: 'Ученик' }} />);
    // Неделя 1: две работы, сдана одна. Неделя 2: одна, не сдана.
    await waitFor(() => expect(screen.getByText('1 из 2')).toBeInTheDocument());
    expect(screen.getByText('0 из 1')).toBeInTheDocument();
  });
});

describe('StudentSummerProgram — кампания', () => {
  it('показывает срок и инструкцию кампании', async () => {
    current = {
      program: { ...program, campaign: 'c1' },
      campaign: { id: 'c1', deadline: '2027-01-11', instructions: 'Решайте по одной работе в день', template_config: { blocks: [] } },
    };
    render(<StudentSummerProgram student={{ id: 'st1', name: 'Ученик' }} />);
    await waitFor(() => expect(screen.getByText(/Сдать всё до/)).toBeInTheDocument());
    expect(screen.getByText(/11 января/)).toBeInTheDocument();
    expect(screen.getByText('Решайте по одной работе в день')).toBeInTheDocument();
    current = { program, campaign: null };
  });

  it('нет текущей программы — пустое состояние', async () => {
    current = null;
    render(<StudentSummerProgram student={{ id: 'st1', name: 'Ученик' }} />);
    await waitFor(() => expect(screen.getByText(/Каникулярного задания пока нет/)).toBeInTheDocument());
    current = { program, campaign: null };
  });
});

describe('StudentSummerProgram — общее задание по неделям (v3.9.550)', () => {
  it('блок с неделей стоит внутри недели и входит в её счёт', async () => {
    current = {
      program: { ...program, campaign: 'c1' },
      campaign: {
        id: 'c1',
        template_config: {
          blocks: [
            { id: 'b1', title: 'Устный счёт для всех', session_id: 'shared1', work_title: 'Устный счёт', week: 2 },
            { id: 'b2', title: 'Прочитать статью', url: 'https://example.com', url_label: 'Статья' },
          ],
        },
      },
    };
    render(<StudentSummerProgram student={{ id: 'st1', name: 'Ученик' }} />);
    // Неделя 2: своя работа + общий блок, ничего не сдано.
    await waitFor(() => expect(screen.getByText('0 из 2')).toBeInTheDocument());
    expect(screen.getByText('Устный счёт для всех')).toBeInTheDocument();
    // Блок без недели — сверху отдельной карточкой.
    expect(screen.getByText(/Прочитать статью/)).toBeInTheDocument();
    current = { program, campaign: null };
  });
});

describe('StudentSummerProgram — этапы кампании (v3.9.632)', () => {
  it('работы стоят в этапах, а работа убранного этапа не пропадает', async () => {
    current = {
      program: { ...program, campaign: 'c1' },
      campaign: { id: 'c1', template_config: { blocks: [], stages: [
        { n: 1, title: 'Общая часть', startDate: '2026-06-03', endDate: '2026-06-07' },
      ] } },
    };
    render(<StudentSummerProgram student={{ id: 'st1', name: 'Ученик' }} />);
    await waitFor(() => expect(screen.getByText(/Общая часть/)).toBeInTheDocument());
    expect(screen.getByText(/3–7 июня/)).toBeInTheDocument();
    expect(screen.getByText(/срок прошёл/)).toBeInTheDocument();
    expect(screen.getByText('Ещё работы')).toBeInTheDocument();
    expect(screen.getByText('Алгебра · неделя 2')).toBeInTheDocument();
    expect(screen.queryByText(/по желанию|необязательно/i)).not.toBeInTheDocument();
    current = { program, campaign: null };
  });
});
