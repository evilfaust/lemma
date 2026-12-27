import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../services/pocketbase';
import { lessonsGiven, whoIsMissing } from '../utils/workResults';

const EMPTY = { given: [], rosters: new Map(), attendance: [] };

/**
 * Кто должен был сдать: уроки, где работу решали, состав их классов и
 * посещаемость. У выдач классы не заполнены — узнать их можно только так.
 */
export default function useExpectedStudents({ sessions, attempts, enabled }) {
  const [state, setState] = useState({ data: EMPTY, failed: false });
  const [turn, setTurn] = useState(0);
  const first = sessions[0];
  const sourceId = first?.work || first?.mc_test || null;
  const type = first?.work ? 'work' : 'mc_test';
  const sessionKey = sessions.map(s => s.id).join(',');

  useEffect(() => {
    if (!enabled || !sourceId) return undefined;
    let on = true;
    (async () => {
      try {
        const lessons = await api.getLessonsByMaterialId(sourceId, type, { strict: true });
        const given = lessonsGiven(lessons, { sourceId, sessionIds: sessionKey.split(',') })
          .filter(({ lesson }) => lesson.group);
        const groups = [...new Map(given.map(({ lesson }) => [lesson.group, lesson.expand?.group])).entries()];
        const [lists, attendance] = await Promise.all([
          Promise.all(groups.map(([id, group]) => (group?.kind === 'course'
            ? api.getCourseStudents(id, { strict: true }) : api.getStudentsByGroup(id, { strict: true })))),
          given.length ? api.getJournalAttendance(given.map(({ lesson }) => lesson.id)) : [],
        ]);
        if (on) setState({ failed: false, data: { given, attendance, rosters: new Map(groups.map(([id], i) => [id, lists[i]])) } });
      } catch (err) {
        console.error('Error loading expected students:', err);
        if (on) setState(prev => ({ ...prev, failed: true }));
      }
    })();
    return () => { on = false; };
  }, [enabled, sourceId, type, sessionKey, turn]);

  const missing = useMemo(() => whoIsMissing({ ...state.data, attempts }), [state.data, attempts]);
  return { missing, lessons: state.data.given, failed: state.failed, reload: useCallback(() => setTurn(n => n + 1), []) };
}
