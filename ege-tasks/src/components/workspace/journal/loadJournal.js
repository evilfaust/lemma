import { api } from '../../../shared/services/pocketbase';
import { collectOnline, journalStudents, mergeColumns, yearWindow } from '../../../utils/classJournal';
import { journalLessonSessionIds } from '../../../utils/journalLessonLinks';

/**
 * Журнал класса целиком: состав, колонки, отметки, попытки, уроки, посещаемость.
 * Один загрузчик у журнала и у вкладки «Журнал» на странице ученика — иначе
 * средний и долги на них разошлись бы. group — запись класса. Без отметок,
 * колонок или состава журнала нет — ошибка уходит наружу; чего не хватило из
 * остального, названо в `problems`.
 */
export default async function loadJournal(group) {
  const gid = group.id;
  // Что не загрузилось: журнал откроется и без этого, но «н», долги и средний
  // будут неполными — учитель должен об этом знать.
  const problems = [];
  const soft = (what, fallback) => (e) => {
    console.error(`journal: ${what}`, e);
    if (e?.status !== 404) problems.push(what);
    return fallback;
  };
  let missing = false;
  const soft404 = (e) => {
    if (e?.status === 404) { missing = true; return []; }
    throw e;
  };
  const rosterPromise = group?.kind === 'course'
    ? api.getCourseMembers(gid, { strict: true }).then((ms) => ms
      .filter((m) => m.active !== false && m.expand?.student)
      .map((m) => m.expand.student)
      .sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'ru')))
    : api.getStudentsByGroup(gid);
  const window = yearWindow(group?.year);
  // Интенсивы — своя миграция (1786600000): без неё журнал работает, но
  // заводить интенсивы негде.
  let blocksMissing = false;
  const [roster, stored, marks, lessons, blocks, daily] = await Promise.all([
    rosterPromise,
    api.getJournalColumns(gid).catch(soft404),
    api.getJournalMarks(gid).catch(soft404),
    api.getJournalLessons(gid, window).catch(soft('уроки', [])),
    api.getJournalBlocks(gid).catch((e) => {
      if (e?.status === 404) { blocksMissing = true; return []; }
      throw e;
    }),
    api.getDailyTestJournal ? api.getDailyTestJournal(gid).catch(e => {
      if (e?.status === 404) return { tests: [], assignments: [], missing: true };
      throw e;
    }) : Promise.resolve({ tests: [], assignments: [] }),
  ]);
  // Каникулы (v3.9.551): без них журнал работает как раньше.
  const vacation = await Promise.resolve()
    .then(() => api.getGroupVacationJournal?.(gid))
    .catch(soft('каникулярные задания', null)) || null;

  // Выбывшие из класса с отметками в журнале остаются строкой «выбыл».
  const inRoster = new Set(roster.map((s) => s.id));
  const formerIds = [...new Set([...marks.map((m) => m.student), ...daily.assignments.map(a => a.student)])].filter((id) => !inRoster.has(id));
  const former = formerIds.length ? await api.getJournalStudentsByIds(formerIds).catch(soft('выбывшие ученики', [])) : [];
  for (const id of formerIds) if (!former.some(s => s.id === id)) {
    const assigned = daily.assignments.find(a => a.student === id);
    if (assigned) former.push({ id, name: assigned.student_name, status: 'left' });
  }
  const students = journalStudents(roster, former);

  const withAccount = students.filter((s) => !s.external).map((s) => s.id);
  const assignedWorks = stored.filter((c) => c.source === 'work' && c.work).map((c) => c.work);
  const assignedSessions = stored.filter((c) => c.source === 'session' && c.session).map((c) => c.session);
  const [attempts, deadlines] = await Promise.all([
    api.getJournalAttempts(withAccount, window)
      .catch(soft('онлайн-результаты', [])),
    api.getJournalWorkDeadlines(assignedWorks, assignedSessions, window).catch(soft('сроки сдачи', new Map())),
  ]);
  const sessions = new Map(attempts.map(a => a.expand?.session).filter(Boolean).map(s => [s.id, s]));
  const missingSessions = journalLessonSessionIds(stored, lessons).filter(id => !sessions.has(id));
  if (missingSessions.length) {
    const rows = await api.getSessionsByIds(missingSessions, { strict: true }).catch(soft('выдачи работ', []));
    for (const session of rows) sessions.set(session.id, session);
  }
  const linkedColumns = mergeColumns(stored, collectOnline(attempts).columns, { lessons, groupId: gid, sessions });
  const lessonIds = [...new Set(linkedColumns.map(c => c.lessonId).filter(Boolean))];
  const attendance = await api.getJournalAttendance(lessonIds).catch(soft('посещаемость', []));

  return {
    groupId: gid, group, students, columns: stored, marks, attempts, deadlines, lessons, sessions, attendance,
    blocks, blocksMissing: blocksMissing || missing, missing, daily, vacation, problems,
  };
}
