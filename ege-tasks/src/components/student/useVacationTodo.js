import { useEffect, useMemo, useState } from 'react';
import { api } from '../../shared/services/pocketbase';
import { vacationTodos } from '../../shared/utils/vacationProgram';

/**
 * Каникулы в ленте «Сделать» на главной (v3.9.551): работы текущей и прошлых
 * недель программы, которые ещё не сданы. Грузится, только когда у ученика
 * есть текущая программа (`enabled` — тот же признак, что у кнопки «Каникулы»).
 * → { rows, due, done, range, loading }; `range` — даты каникул кампании
 *   ({ startDate, endDate }) для Лема на главной (v3.9.566), иначе null.
 */
export default function useVacationTodo(student, enabled) {
  const [data, setData] = useState(null);

  useEffect(() => {
    if (!enabled || !student?.id) { setData(null); return undefined; }
    let cancelled = false;
    (async () => {
      try {
        const cur = await api.getCurrentStudyProgram(student.id);
        if (!cur?.program) { if (!cancelled) setData({ program: null }); return; }
        const items = await api.getProgramItems(cur.program.id);
        const blocks = cur.campaign?.template_config?.blocks || [];
        const sessions = [...new Set([
          ...items.map((i) => i.session),
          ...blocks.map((b) => b.session_id),
        ].filter(Boolean))];
        const attempts = sessions.length
          ? await api.getAttemptsBySessions(sessions, { fields: 'id,session,status,student' })
          : [];
        if (!cancelled) setData({ program: cur.program, campaign: cur.campaign, items, attempts: attempts || [] });
      } catch {
        if (!cancelled) setData({ program: null });
      }
    })();
    return () => { cancelled = true; };
  }, [student?.id, enabled]);

  return useMemo(() => {
    if (!data) return { rows: [], due: 0, done: 0, range: null, loading: !!enabled };
    // Даты — как у недель программы (`programWeeks`: программа, потом кампания).
    // Только явные даты: у старой кампании без дат `campaignRange` считал бы
    // каникулы «с сегодняшнего дня», и Лем праздновал бы их вечно.
    const tc = data.campaign?.template_config || {};
    const pc = data.program?.config || {};
    const range = !data.program ? null
      : pc.startDate && pc.endDate ? { startDate: pc.startDate, endDate: pc.endDate }
        : tc.startDate && tc.endDate ? { startDate: tc.startDate, endDate: tc.endDate } : null;
    return { ...vacationTodos({ ...data, studentId: student?.id, now: new Date() }), range, loading: false };
  }, [data, enabled, student?.id]);
}
