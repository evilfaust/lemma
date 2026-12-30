import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ marks: {}, or: vi.fn() }));
vi.mock('../shared/services/pb/client', () => ({
  pb: { collection: () => h.marks, authStore: { model: { id: 't1' }, record: { id: 't1' } }, filter: (x) => x },
  withOwner: (d) => d, _logAudit: vi.fn(), aiHeaders: () => ({}),
}));
vi.mock('../shared/services/pb/chunked', async (orig) => ({ ...await orig(), getFullListByOr: h.or }));

import { journalApi } from '../shared/services/pb/journal';

const gone = Object.assign(new Error('нет'), { status: 404 });
const mark = { colId: 'c', studentId: 's', value: '5', comment: '' };

describe('журнал: запись отметки и сроки', () => {
  beforeEach(() => {
    h.or.mockReset();
    Object.assign(h.marks, {
      create: vi.fn(async (d) => ({ id: 'n', ...d })), update: vi.fn(), delete: vi.fn(),
      getOne: vi.fn().mockRejectedValue(gone), getFirstListItem: vi.fn().mockRejectedValue(gone),
    });
  });
  it('запись уже удалена — создаём заново, очистка — успех', async () => {
    h.marks.update.mockRejectedValue(gone);
    expect((await journalApi.saveJournalMark(mark, 'old')).id).toBe('n');
    h.marks.delete.mockRejectedValue(gone);
    expect(await journalApi.saveJournalMark({ ...mark, value: '' }, 'old')).toBeNull();
  });
  it('очистку без прав за успех не выдаём', async () => {
    h.marks.delete.mockRejectedValue(gone);
    h.marks.getOne.mockResolvedValue({ id: 'old' });
    await expect(journalApi.saveJournalMark({ ...mark, value: '' }, 'old')).rejects.toBe(gone);
  });
  it('срок работы — только если у всех её выдач он один', async () => {
    h.or.mockResolvedValue([
      { id: '1', work: 'a', deadline: 'x' }, { id: '2', work: 'a', deadline: 'x' },
      { id: '3', work: 'b', deadline: 'x' }, { id: '4', work: 'b', deadline: '' },
    ]);
    expect([...await journalApi.getJournalWorkDeadlines(['a', 'b'])]).toEqual([['w:a', 'x']]);
  });
});
