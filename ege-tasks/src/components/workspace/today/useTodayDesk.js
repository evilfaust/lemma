import { useCallback, useEffect, useRef, useState } from 'react';
import dayjs from 'dayjs';
import { api } from '../../../shared/services/pocketbase';
import { freshSubmissions, FRESH_DAYS_BACK, hardestTask, journalGaps, JOURNAL_DAYS_BACK } from '../../../utils/todayDesk';

const FRESH_SHOWN = 6;
const STALE_MS = 2 * 60 * 1000;

/**
 * Данные «За мной» и «Новое у учеников». Источники независимы: упал один —
 * остальные работают, а упавший назван в `failed` (иначе страница сказала бы
 * «всё закрыто», не зная этого). Перечитывается при возврате на вкладку.
 */
export default function useTodayDesk({ canEdit }) {
  const [todos, setTodos] = useState([]);
  const [stories, setStories] = useState(0);
  const [journal, setJournal] = useState({ gaps: [], groups: new Map() });
  const [fresh, setFresh] = useState({ rows: [], loading: true, error: false });
  const [failed, setFailed] = useState([]);
  const [loading, setLoading] = useState(true);
  const run = useRef(0);
  const loadedAt = useRef(0);

  const reload = useCallback(async () => {
    const id = ++run.current;
    const alive = () => id === run.current;
    loadedAt.current = Date.now();

    const loadFresh = async () => {
      try {
        const attempts = await api.getFreshAttempts(dayjs().subtract(FRESH_DAYS_BACK, 'day').startOf('day').toISOString());
        const rows = freshSubmissions(attempts).slice(0, FRESH_SHOWN);
        if (alive()) setFresh({ rows, loading: false, error: false });
        // Трудное задание — дополнение: без него строка всё равно полезна.
        const answers = await api.getFreshAnswers(rows.flatMap((r) => r.attempts
          .filter((a) => !Array.isArray(a.drill_answers)).map((a) => a.id))).catch(() => []);
        if (alive()) setFresh({ rows: rows.map((r) => ({ ...r, hardest: hardestTask(r, answers) })), loading: false, error: false });
      } catch {
        if (alive()) setFresh((p) => ({ ...p, loading: false, error: true }));
      }
    };

    const loadQueue = async () => {
      const today = dayjs().format('YYYY-MM-DD');
      const jobs = [
        ['дела', async () => { const v = await api.getTodos({ strict: true }); if (alive()) setTodos(v); }],
        ['журнал', async () => {
          const data = await api.getDeskJournal(dayjs().subtract(JOURNAL_DAYS_BACK, 'day').format('YYYY-MM-DD'));
          if (alive()) setJournal({ gaps: journalGaps({ ...data, today }), groups: data.groups });
        }],
        // Сторис проверяет тот, кто может править; у остальных раздела нет.
        ...(canEdit ? [['сторис', async () => {
          const data = await api.getStoryManagement();
          if (alive()) setStories((data.submissions || []).filter((s) => s.status === 'pending').length);
        }]] : []),
      ];
      const results = await Promise.allSettled(jobs.map(([, job]) => job()));
      if (!alive()) return;
      setFailed(jobs.filter((_, i) => results[i].status === 'rejected').map(([name]) => name));
      setLoading(false);
    };

    await Promise.all([loadFresh(), loadQueue()]);
  }, [canEdit]);

  useEffect(() => {
    reload();
    const onVisible = () => {
      if (document.visibilityState === 'visible' && Date.now() - loadedAt.current > STALE_MS) reload();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => { run.current += 1; document.removeEventListener('visibilitychange', onVisible); };
  }, [reload]);

  return { todos, setTodos, stories, journal, fresh, failed, loading, reload };
}
