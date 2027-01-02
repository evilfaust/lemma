/**
 * Тесты ученического каникулярного задания: видно ли, что уже сделано.
 *
 * Ученики жаловались, что список работ есть, а статуса выполнения нет —
 * проверяем, что факт сдачи доезжает до строки, счётчика недели и сводки.
 */
import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

const program = {
  id: 'prog1',
  campaign: '',
  config: { startDate: '2026-06-01', endDate: '2026-06-14' },
};

const items = [
  { id: 'i1', session: 'se1', title: 'Алгебра · неделя 1', block_type: 'algebra', params: { week: 1 } },
  { id: 'i2', session: 'se2', title: 'Геометрия · неделя 1', block_type: 'geometry', params: { week: 1, workId: 'w2' } },
  { id: 'i3', session: 'se3', title: 'Алгебра · неделя 2', block_type: 'algebra', params: { week: 2, workId: 'w3' } },
];

// se1 — сдана, se2 — начата и не сдана, se3 — ни одной попытки.
const attempts = [
  { id: 'a1', session: 'se1', status: 'submitted', score: 7, total: 10, submitted_at: '2026-06-03T10:00:00Z' },
  { id: 'a2', session: 'se2', status: 'started', score: 0, total: 5, draft: { v: 1, answers: { a: ['3', 1], b: ['', 2] } }, created: '2026-06-04T10:00:00Z' },
];

let current = { program, campaign: null };

vi.mock('../shared/services/pocketbase', () => ({
  api: {
    getCurrentStudyProgram: vi.fn(async () => current),
    getProgramItems: vi.fn(async () => items),
    getCampaign: vi.fn(async () => null),
    getAttemptsBySessions: vi.fn(async () => attempts),
    getVariantsByWorks: vi.fn(async () => [{ work: 'w2', tasks: ['a', 'b', 'c', 'd', 'e'] }, { work: 'w3', tasks: ['f'] }]),
  },
}));

vi.mock('../components/MathRenderer', () => ({ default: ({ text }) => <span>{text}</span> }));

const { api } = await import('../shared/services/pocketbase');
const { default: StudentSummerProgram } = await import('../components/student/StudentSummerProgram');

describe('StudentSummerProgram — статус выполнения', () => {
  it('показывает сделанное, начатое и нетронутое', async () => {
    render(<StudentSummerProgram student={{ id: 'st1', name: 'Ученик' }} />);

    // Сводка: из трёх выдач сдана одна.
    await waitFor(() => expect(screen.getByText('1 из 3')).toBeInTheDocument());

    // Метки по строкам.
    expect(screen.getByText(/сдано · верно 7 из 10/)).toBeInTheDocument();
    expect(screen.getByText(/начато, ответов 1 из 5 · не отправлено/)).toBeInTheDocument();
    expect(screen.getAllByText('ещё не начато').length).toBeGreaterThan(0);

    // Подписи кнопок зависят от состояния.
    // Попытка одна — «ещё раз» не обещаем.
    expect(screen.getByText('Результат')).toBeInTheDocument();
    expect(screen.queryByText(/ещё раз/i)).not.toBeInTheDocument();
    expect(screen.getAllByText('Продолжить').length).toBeGreaterThan(0);
    await waitFor(() => expect(screen.getByText('1 задача')).toBeInTheDocument());
    expect(screen.getAllByText('Решать').length).toBeGreaterThan(0);
  });

  it('считает сданные работы по неделям', async () => {
    render(<StudentSummerProgram student={{ id: 'st1', name: 'Ученик' }} />);
    // Неделя 1: две работы, сдана одна. Неделя 2: одна, не сдана.
    await waitFor(() => expect(screen.getByText('сдано 1 из 2')).toBeInTheDocument());
    expect(screen.getByText('сдано 0 из 1')).toBeInTheDocument();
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
    await waitFor(() => expect(screen.getByText('сдано 0 из 2')).toBeInTheDocument());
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

describe('StudentSummerProgram — что делать сейчас (v3.9.660)', () => {
  const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv'); };
  const stages = [
    { n: 1, title: 'Общая часть', startDate: day(-1), endDate: day(2) },
    { n: 2, title: 'Личная часть', startDate: day(3), endDate: day(6) },
  ];
  const show = (deadline = `${day(14)} 10:00:00.000Z`) => {
    current = { program: { ...program, campaign: 'c1' }, campaign: { id: 'c1', deadline, template_config: { stages, blocks: [
      { id: 'b1', title: 'Общая работа', session_id: 'shared1', work_id: 'w2', week: 1 },
    ] } } };
    return render(<StudentSummerProgram student={{ id: 'st1', name: 'Озеркина Анна' }} />);
  };

  it('один срок словами, чья работа, начало будущего этапа, без своей фамилии', async () => {
    api.getProgramItems.mockResolvedValueOnce([{ id: 'i9', session: 'se9', title: 'Индивидуальная часть · Озеркина', block_type: 'custom', params: { week: 2, workId: 'w3' } }]);
    show();
    await waitFor(() => expect(screen.getByText('Сейчас сделай')).toBeInTheDocument());
    expect(screen.getByText(/Каждую работу сдай до последнего дня её этапа\. Не успел — досдай до/)).toBeInTheDocument();
    expect(screen.getByText(/Сдать до .* включительно/)).toBeInTheDocument();
    expect(screen.getByText('Общая для класса')).toBeInTheDocument();
    expect(screen.getByText('Твоя личная')).toBeInTheDocument();
    expect(screen.getByText('Индивидуальная часть')).toBeInTheDocument();
    expect(screen.getByText(/^по плану с/)).toBeInTheDocument();
    expect(screen.queryByText(/Озеркина/)).not.toBeInTheDocument();
  });

  it('сданное не прочиталось — так и сказано, а не «ещё не начато»', async () => {
    api.getAttemptsBySessions.mockRejectedValueOnce(new Error('сеть'));
    show();
    await waitFor(() => expect(screen.getByText('Не удалось узнать, что уже сдано')).toBeInTheDocument());
    expect(screen.queryByText('ещё не начато')).not.toBeInTheDocument();
  });

  it('задание не загрузилось — не «пока нет», а «Повторить»', async () => {
    api.getCurrentStudyProgram.mockRejectedValueOnce(new Error('сеть'));
    show();
    await waitFor(() => expect(screen.getByText(/Задание не загрузилось/)).toBeInTheDocument());
    fireEvent.click(screen.getByText('Повторить'));
    await waitFor(() => expect(screen.getByText('Общая работа', { selector: '.student-summer-item-title' })).toBeInTheDocument());
  });
});
