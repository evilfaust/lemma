import { describe, it, expect } from 'vitest';
import { studentsToBuild, runBulkBuild } from '../components/workspace/summer/campaignBulk';

const students = [{ id: 's1' }, { id: 's2' }, { id: 's3' }];

describe('studentsToBuild', () => {
  it('собираем тем, у кого программы нет или она пустая; с пунктами — не трогаем', () => {
    const programs = { s2: { id: 'p2' }, s3: { id: 'p3' } };
    const counts = new Map([['p3', 4]]);
    expect(studentsToBuild(students, programs, counts).map((s) => s.id)).toEqual(['s1', 's2']);
  });
});

describe('runBulkBuild', () => {
  it('идёт по одному, считает собранные и пустые, ошибка не останавливает', async () => {
    const order = [];
    const progress = [];
    const res = await runBulkBuild({
      students,
      build: async (s) => {
        order.push(s.id);
        if (s.id === 's2') throw new Error('сбой');
        return { items: s.id === 's1' ? 3 : 0 };
      },
      onProgress: (p) => progress.push(p.done),
    });
    expect(order).toEqual(['s1', 's2', 's3']);
    expect(res.built).toBe(1);
    expect(res.empty).toBe(1);
    expect(res.failed.map((f) => f.student.id)).toEqual(['s2']);
    expect(progress).toEqual([1, 2, 3]);
  });

  it('останавливается по кнопке', async () => {
    let n = 0;
    const res = await runBulkBuild({
      students,
      build: async () => { n += 1; return { items: 1 }; },
      shouldStop: () => n >= 1,
    });
    expect(n).toBe(1);
    expect(res.stopped).toBe(true);
  });
});
