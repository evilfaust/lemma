import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { App as AntApp } from 'antd';
import { summarizeGroupPerformance } from '../utils/groupPerformance';

// Итог класса и тепловая карта в карточке класса (v3.9.582, 3.9.617).

const heatmapProps = vi.hoisted(() => ({ last: null }));
vi.mock('../components/ErrorHeatmap', () => ({
  default: (props) => { heatmapProps.last = props; return <div>карта ошибок</div>; },
}));

const { default: GroupPerformanceSection } = await import('../components/workspace/GroupPerformanceSection');

const work = (id, title) => ({ expand: { session: { work: id, expand: { work: { id, title } } } } });
const students = [{ id: 'ann', name: 'Анна' }, { id: 'bob', name: 'Борис' }, { id: 'kid', name: 'Кирилл', external: true }];
const show = (attempts) => render(
  <AntApp>
    <GroupPerformanceSection group={{ id: 'g1', year: '2026/2027' }} students={students} attempts={attempts}
      summary={summarizeGroupPerformance(students, attempts)} />
  </AntApp>,
);

describe('успеваемость класса', () => {
  it('итог класса и карта только по его ученикам', async () => {
    show([
      { id: 'a1', student: 'ann', status: 'submitted', score: 9, total: 10, created: '2026-10-02 10:00:00Z', ...work('w1', 'Дроби') },
      { id: 'a2', student: 'bob', status: 'submitted', score: 5, total: 10, created: '2026-10-03 10:00:00Z', ...work('w2', 'Степени') },
    ]);
    expect(screen.getByText(/2026\/2027 учебный год · средний 70% · сдано работ: 2/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Тепловая карта ошибок/ }));
    expect(await screen.findByText('карта ошибок')).toBeInTheDocument();
    expect(heatmapProps.last).toMatchObject({
      embedded: true, autoBuild: true, initialWorkIds: ['w2', 'w1'], studentIds: ['ann', 'bob', 'kid'],
    });
  });

  it('никто не сдавал — раздела нет', () => {
    show([]);
    expect(screen.queryByText('Ошибки по темам')).toBeNull();
  });
});
