import { useEffect, useMemo, useState } from 'react';
import { api } from '../../shared/services/pocketbase';
import { programRange, vacationTodos } from '../../shared/utils/vacationProgram';
import { campaignStages } from '../../shared/utils/vacationStages';

const NO_SESSIONS = new Set();

/**
 * Каникулы в ленте «Сделать» на главной (v3.9.551): работы начавшихся
 * этапов или недель программы, которые ещё не сданы. Грузится, только когда у ученика
 * есть текущая программа (`enabled` — тот же признак, что у кнопки «Каникулы»).
 * → { rows, due, done, range, blockSessions, loading }; `range` — даты каникул
 *   ({ startDate, endDate }) для Лема на главной (v3.9.566), иначе null;
 *   `blockSessions` — выдачи общих работ кампании.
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
    if (!data) return { rows: [], due: 0, done: 0, range: null, blockSessions: NO_SESSIONS, loading: !!enabled };
    // Даты — как у периодов программы (`programRange`: этапы, программа, кампания).
    // Только явные даты: у старой кампании без дат `campaignRange` считал бы
    // каникулы «с сегодняшнего дня», и Лем праздновал бы их вечно.
    const tc = data.campaign?.template_config || {};
    const dated = campaignStages(data.campaign).length || (tc.startDate && tc.endDate);
    const range = data.program ? programRange(data.program, dated ? data.campaign : null) : null;
    // Общие работы кампании: класс видит их и в «Тестах от учителя», но место и
    // срок у них — в каникулах (главная убирает повтор).
    const blockSessions = new Set((data.program ? tc.blocks || [] : []).map((b) => b?.session_id).filter(Boolean));
    return { ...vacationTodos({ ...data, studentId: student?.id, studentName: student?.name, now: new Date() }), range, blockSessions, loading: false };
  }, [data, enabled, student?.id, student?.name]);
}
