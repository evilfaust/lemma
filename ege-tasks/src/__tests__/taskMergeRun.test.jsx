import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { parseMergePlan, chunkGroups, planStats, summarizeMerge, failureText } from '../utils/taskMergeRun';

const mergeTaskGroups = vi.fn();
vi.mock('../services/pocketbase', () => ({ api: { mergeTaskGroups: (...a) => mergeTaskGroups(...a) } }));

const id = (n) => `task${String(n).padStart(11, '0')}`;
const plan = (n) => Array.from({ length: n }, (_, i) => ({ winner: id(i * 2), losers: [id(i * 2 + 1)] }));

describe('план слияния', () => {
  it('разбирает и проверяет файл', () => {
    expect(parseMergePlan(JSON.stringify(plan(2)))).toEqual(plan(2));
    expect(parseMergePlan(JSON.stringify([{ winner: id(1), losers: [id(2)], force: true }, { winner: id(3), losers: [id(4)], force: 'yes' }])))
      .toEqual([{ winner: id(1), losers: [id(2)], force: true }, { winner: id(3), losers: [id(4)] }]);
    expect(() => parseMergePlan('{')).toThrow('JSON');
    expect(() => parseMergePlan('{}')).toThrow('список');
    expect(() => parseMergePlan(JSON.stringify([{ winner: id(1), losers: [] }]))).toThrow('Группа 1');
    expect(() => parseMergePlan(JSON.stringify([{ winner: 'x', losers: [id(2)] }]))).toThrow('Группа 1');
    expect(() => parseMergePlan(JSON.stringify([{ winner: id(1), losers: [id(2)] }, { winner: id(2), losers: [id(3)] }]))).toThrow('дважды');
  });
  it('партии и сводка', () => {
    expect(chunkGroups(plan(60), 25).map((b) => b.length)).toEqual([25, 25, 10]);
    expect(planStats([{ winner: id(1), losers: [id(2), id(3)] }])).toEqual({ groups: 1, losers: 2 });
    const s = summarizeMerge([
      { winner: id(1), losers: [id(2), id(3)], ok: true, moved: { 'variants.tasks': 2 }, filled: ['solution_md'] },
      { winner: id(4), losers: [id(5)], ok: true, moved: { 'variants.tasks': 1, 'attempt_answers.task': 3 }, filled: [] },
      { winner: id(6), losers: [id(7)], ok: false, code: 'conflict', details: { records: [{ collection: 'variants', id: 'v1' }] } },
    ]);
    expect(s.byCode).toEqual({ ok: 2, conflict: 1 });
    expect(s.losers).toBe(3);
    expect(s.filled).toBe(1);
    expect(s.moved).toEqual({ 'variants.tasks': 3, 'attempt_answers.task': 3 });
    expect(failureText(s.failed[0])).toBe('две копии в одной работе или попытке: variants v1');
  });
});

describe('окно слияния', () => {
  beforeEach(() => { mergeTaskGroups.mockReset(); });

  async function openWithPlan(n) {
    const { default: TaskMergeRunner } = await import('../components/bank/TaskMergeRunner');
    const onMerged = vi.fn();
    render(<TaskMergeRunner open onClose={() => {}} onMerged={onMerged} />);
    const input = document.querySelector('input[type="file"]');
    const file = new File([JSON.stringify(plan(n))], 'merge-groups-auto.json', { type: 'application/json' });
    fireEvent.change(input, { target: { files: [file] } });
    await screen.findByText(/Групп: 30/);
    return { onMerged };
  }

  it('проверка идёт партиями с dryRun и ничего не перезагружает', async () => {
    mergeTaskGroups.mockImplementation(async ({ groups }) => ({
      results: groups.map((g, i) => (i === 0
        ? { ...g, ok: false, code: 'image_ref', details: { refs: [{ collection: 'daily_test_library', field: 'snapshot' }] } }
        : { ...g, ok: true, dryRun: true, moved: { 'variants.tasks': 1 }, filled: [] })),
    }));
    const { onMerged } = await openWithPlan(30);
    fireEvent.click(screen.getByRole('button', { name: /Проверить без изменений/ }));
    await screen.findByText(/Проверка \(ничего не изменено\)/);
    expect(mergeTaskGroups).toHaveBeenCalledTimes(2);
    expect(mergeTaskGroups.mock.calls.map((c) => [c[0].groups.length, c[0].dryRun])).toEqual([[25, true], [5, true]]);
    expect(screen.getByText(/картинка копии нужна в другом месте: 2/)).toBeTruthy();
    expect(screen.getAllByText(/daily_test_library\.snapshot/)).toHaveLength(2);
    expect(onMerged).not.toHaveBeenCalled();
  });

  it('слияние — только после подтверждения, потом обновляет банк', async () => {
    mergeTaskGroups.mockImplementation(async ({ groups }) => ({ results: groups.map((g) => ({ ...g, ok: true, moved: {}, filled: [] })) }));
    const { onMerged } = await openWithPlan(30);
    fireEvent.click(screen.getByRole('button', { name: /^Слить$/ }));
    expect(mergeTaskGroups).not.toHaveBeenCalled();
    const confirm = await screen.findByRole('tooltip');
    fireEvent.click(within(confirm).getByRole('button', { name: /Слить/ }));
    await screen.findByText(/Готово:/);
    expect(mergeTaskGroups.mock.calls.every((c) => c[0].dryRun === false)).toBe(true);
    await waitFor(() => expect(onMerged).toHaveBeenCalledTimes(1));
  });

  it('ошибка запроса прерывает прогон', async () => {
    mergeTaskGroups.mockRejectedValueOnce(Object.assign(new Error('403'), { response: { error: 'Сливать задачи может только superadmin' } }));
    await openWithPlan(30);
    fireEvent.click(screen.getByRole('button', { name: /Проверить без изменений/ }));
    await screen.findByText(/Прогон прерван: Сливать задачи может только superadmin/);
    expect(mergeTaskGroups).toHaveBeenCalledTimes(1);
  });
});
