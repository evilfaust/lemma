import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../../../shared/services/pocketbase';
import { indexMarks, mergeColumns } from '../../../utils/classJournal';
import { classRating, mergeRatings, missingClasses, ratingOf } from '../../../utils/examRating';

const NONE = { keys: '', exams: [], failed: false, loading: false };

/** Состав класса так же, как его берёт журнал: у курса — свои участники. */
export async function rosterOf(group) {
  if (group?.kind !== 'course') return api.getStudentsByGroup(group.id);
  const members = await api.getCourseMembers(group.id, { strict: true });
  return members.filter((m) => m.active !== false && m.expand?.student).map((m) => m.expand.student);
}

/**
 * Рейтинги экзаменов открытого класса (v3.9.618): свой класс — из отметок
 * журнала (правка видна сразу), связанные классы — отдельной загрузкой.
 * → { ratings: Map<id блока, { block, rating, merged, linked, missing, failed, loading }>, reload }
 *   linked — экзамены других классов этого рейтинга: { block, group, columns, students, … }.
 */
export default function useExamRatings({ data, allColumns, marksIndex, attendance }) {
  const groupId = data?.groupId || '';
  const own = useMemo(() => (data?.blocks || []).filter(ratingOf), [data?.blocks]);
  const keys = [...new Set(own.map((b) => ratingOf(b).key).filter(Boolean))].sort().join('|');
  const scope = keys ? `${groupId}:${keys}` : '';
  const [state, setState] = useState(NONE);
  const seq = useRef(0);

  const reload = useCallback(async () => {
    const run = ++seq.current;
    if (!scope) { setState(NONE); return; }
    setState((s) => (s.keys === scope ? { ...s, loading: true } : { keys: scope, exams: [], failed: false, loading: true }));
    try {
      const raw = await api.getLinkedExams(keys.split('|'), groupId);
      const exams = await Promise.all(raw.map(async (exam) => ({
        ...exam,
        students: await rosterOf(exam.group),
        columns: mergeColumns(exam.columns, new Map(), { blocks: [exam.block] }),
        marksIndex: indexMarks(exam.marks),
      })));
      if (run === seq.current) setState({ keys: scope, exams, failed: false, loading: false });
    } catch (e) {
      console.error('linked exams load failed', e);
      if (run === seq.current) setState({ keys: scope, exams: [], failed: true, loading: false });
    }
  }, [scope, keys, groupId]);

  useEffect(() => { reload(); }, [reload]);

  const ratings = useMemo(() => {
    // Пока связанные классы не загрузились (или загружены для другого
    // журнала), их здесь нет — места тогда по одному классу, и это видно
    // по loading/failed/missing.
    const fresh = state.keys === scope;
    return new Map(own.map((block) => {
      const rating = ratingOf(block);
      const linked = fresh && rating.key
        ? state.exams.filter((e) => ratingOf(e.block)?.key === rating.key) : [];
      const group = { id: groupId, name: data?.group?.name || '' };
      const merged = mergeRatings([
        classRating({ block, group, columns: allColumns, students: data?.students || [], marksIndex, attendance }),
        ...linked.map((e) => classRating(e)),
      ]);
      const loading = !!rating.key && (!fresh || state.loading);
      const failed = fresh && !!rating.key && state.failed;
      return [block.id, {
        block, rating, merged, linked, loading, failed,
        missing: loading || failed ? [] : missingClasses(rating, [groupId, ...linked.map((e) => e.group.id)]),
      }];
    }));
  }, [own, state, scope, groupId, data?.group?.name, data?.students, allColumns, marksIndex, attendance]);

  return { ratings, reload };
}
