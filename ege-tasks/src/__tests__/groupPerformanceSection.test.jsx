import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { App as AntApp } from 'antd';
import { MemoryRouter } from 'react-router-dom';

// «Успеваемость» в карточке класса (v3.9.582).

const api = vi.hoisted(() => ({ getAttemptsByStudents: vi.fn() }));
vi.mock('../shared/services/pocketbase', () => ({ api }));
const heatmapProps = vi.hoisted(() => ({ last: null }));
vi.mock('../components/ErrorHeatmap', () => ({
  default: (props) => { heatmapProps.last = props; return <div>карта ошибок</div>; },
}));

const { default: GroupPerformanceSection } = await import('../components/workspace/GroupPerformanceSection');

const work = (id, title) => ({ expand: { session: { work: id, expand: { work: { id, title } } } } });

describe('успеваемость класса', () => {
  it('грузит попытки состава за год класса, показывает таблицу и карту только по классу', async () => {
    api.getAttemptsByStudents.mockResolvedValue([
      { id: 'a1', student: 'ann', status: 'submitted', score: 9, total: 10, created: '2026-10-02 10:00:00Z', ...work('w1', 'Дроби') },
      { id: 'a2', student: 'bob', status: 'submitted', score: 5, total: 10, created: '2026-10-03 10:00:00Z', ...work('w2', 'Степени') },
    ]);
    render(
      <AntApp>
        <MemoryRouter>
          <GroupPerformanceSection
            group={{ id: 'g1', name: '11 А', year: '2026/2027' }}
            students={[{ id: 'ann', name: 'Анна' }, { id: 'bob', name: 'Борис' }, { id: 'kid', name: 'Кирилл', external: true }]}
          />
        </MemoryRouter>
      </AntApp>,
    );
    expect(await screen.findByText('Анна')).toBeInTheDocument();
    expect(api.getAttemptsByStudents).toHaveBeenCalledWith(['ann', 'bob', 'kid'], {
      since: '2026-08-01 00:00:00.000Z', until: '2027-08-01 00:00:00.000Z',
    });
    expect(screen.getByText(/2026\/2027 учебный год · средний 70% · сдано работ: 2/)).toBeInTheDocument();
    expect(screen.getByText('без аккаунта')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Тепловая карта ошибок/ }));
    expect(await screen.findByText('карта ошибок')).toBeInTheDocument();
    expect(heatmapProps.last).toMatchObject({
      embedded: true, autoBuild: true, initialWorkIds: ['w2', 'w1'], studentIds: ['ann', 'bob', 'kid'],
    });
  });
});
