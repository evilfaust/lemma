import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dayjs from 'dayjs';
import { api } from '../../../shared/services/pocketbase';
import { performanceWindow, summarizeGroupPerformance } from '../../../utils/groupPerformance';
import { attendanceStats, journalWaits } from '../../../utils/groupDesk';
import { FRESH_DAYS_BACK, freshSubmissions, hardestTask } from '../../../utils/todayDesk';

const FRESH_SHOWN = 6;
const EMPTY = { lessons: [], attendance: [], attempts: [], columns: [], marks: [] };
const FINISHED = new Set(['submitted', 'corrected']);

/**
 * Данные карточки класса за его учебный год. Источники независимы: упавший
 * назван в `failed`, остальное работает — пустой блок не выдаёт себя за «всё
 * хорошо». Сдачи берутся по составу класса: в самих выдачах класс не указан.
 * roster — null, пока состав не загружен.
 */
export default function useGroupDesk(group, roster) {
  const [data, setData] = useState(EMPTY);
  const [failed, setFailed] = useState([]);
  const [loading, setLoading] = useState(true);
  const [answers, setAnswers] = useState([]);
  const run = useRef(0);

  const groupId = group?.id;
  const year = group?.year;
  const idsKey = roster ? roster.map((s) => s.id).join(',') : null;

  const reload = useCallback(async () => {
    if (!groupId || idsKey === null) return;
    const id = ++run.current;
    const range = performanceWindow(year) || {};
    const ids = idsKey ? idsKey.split(',') : [];
    const jobs = [
      ['уроки', async () => {
        const lessons = await api.getLessons({ groupId, from: range.since, to: range.until, strict: true });
        return { lessons };
      }],
      ['сдачи', async () => ({ attempts: await api.getAttemptsByStudents(ids, range) })],
      ['журнал', async () => {
        const [columns, marks] = await Promise.all([api.getJournalColumns(groupId), api.getJournalMarks(groupId)]);
        return { columns, marks };
      }],
    ];
    const results = await Promise.allSettled(jobs.map(([, job]) => job()));
    const next = Object.assign({}, EMPTY, ...results.map((r) => (r.status === 'fulfilled' ? r.value : {})));
    const bad = jobs.filter((_, i) => results[i].status === 'rejected').map(([name]) => name);
    try {
      next.attendance = await api.getJournalAttendance(next.lessons.map((l) => l.id));
    } catch {
      bad.push('посещаемость');
    }
    if (id !== run.current) return;
    setData(next);
    setFailed(bad);
    setLoading(false);
  }, [groupId, year, idsKey]);

  useEffect(() => {
    setLoading(true);
    setData(EMPTY);
    setFailed([]);
    reload();
    return () => { run.current += 1; };
  }, [reload]);

  const freshRows = useMemo(() => {
    const since = dayjs().subtract(FRESH_DAYS_BACK, 'day').startOf('day').toISOString().replace('T', ' ');
    return freshSubmissions(data.attempts.filter((a) => FINISHED.has(a.status) && a.submitted_at >= since))
      .slice(0, FRESH_SHOWN);
  }, [data.attempts]);

  // Трудное задание — дополнение: без него строка всё равно полезна.
  useEffect(() => {
    let alive = true;
    const ids = freshRows.flatMap((r) => r.attempts.filter((a) => !Array.isArray(a.drill_answers)).map((a) => a.id));
    if (!ids.length) { setAnswers([]); return undefined; }
    api.getFreshAnswers(ids).then((v) => { if (alive) setAnswers(v); }).catch(() => {});
    return () => { alive = false; };
  }, [freshRows]);

  const patchLesson = useCallback((updated) => {
    setData((p) => ({ ...p, lessons: p.lessons.map((l) => (l.id === updated.id ? { ...l, ...updated } : l)) }));
  }, []);

  const attendance = useMemo(() => attendanceStats(data.lessons, data.attendance), [data.lessons, data.attendance]);
  const summary = useMemo(() => summarizeGroupPerformance(roster || [], data.attempts), [roster, data.attempts]);
  const performance = useMemo(() => new Map(summary.rows.map((r) => [r.id, r])), [summary]);
  const waits = useMemo(() => journalWaits(data.columns, data.marks), [data.columns, data.marks]);
  const fresh = useMemo(
    () => freshRows.map((r) => ({ ...r, hardest: hardestTask(r, answers) })),
    [freshRows, answers],
  );

  return {
    lessons: data.lessons, attempts: data.attempts, attendance, summary, performance, waits, fresh,
    failed, loading, reload, patchLesson,
  };
}
