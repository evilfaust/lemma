import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../shared/services/pocketbase';
import { useReferenceData } from '../contexts/ReferenceDataContext';
import { buildWeaknessProfile } from '../shared/utils/weaknessProfile';
import { answerHistory } from '../components/workspace/summer/practicePick';

// Профиль слабостей одного ученика: сводит внутренние прохождения Lemma и внешние
// результаты решу.ЕГЭ в тематическую модель (см. shared/utils/weaknessProfile.js).
//
// external (опц.) — { taskResults, exams } можно прокинуть снаружи, чтобы не грузить
// классные ext_journal-данные на каждого ученика (редактор грузит один раз и раздаёт).
export function useStudentWeaknessProfile(student, { external } = {}) {
  const { egeBaseTopics } = useReferenceData();
  const [internalAnswers, setInternalAnswers] = useState([]);
  const [attemptDateById, setAttemptDateById] = useState(() => new Map());
  const [extData, setExtData] = useState(external || null);
  const [loading, setLoading] = useState(false);
  const [loadedFor, setLoadedFor] = useState(null); // чьи ответы в состоянии
  const [error, setError] = useState(null);

  // ege_number → тема ege_base (мост «решу→тема», как в ExternalThematic).
  const topicByNum = useMemo(() => {
    const m = new Map();
    for (const t of egeBaseTopics || []) if (t.ege_number) m.set(t.ege_number, t);
    return m;
  }, [egeBaseTopics]);

  const load = useCallback(async () => {
    if (!student?.id) { setInternalAnswers([]); setAttemptDateById(new Map()); return; }
    setLoading(true);
    setError(null);
    setLoadedFor(null);
    try {
      // Внутренние: попытки ученика → их даты → ответы по задачам (expand task.topic).
      const attempts = await api.getAttemptsByStudentAll(student.id, { strict: true });
      const dateMap = new Map(attempts.map((a) => [a.id, a.created]));
      const answers = attempts.length
        ? await api.getAttemptAnswersByAttempts(attempts.map((a) => a.id), { strict: true })
        : [];
      setAttemptDateById(dateMap);
      setInternalAnswers(answers);
      setLoadedFor(student.id);

      // Внешние: грузим один раз, если не переданы снаружи.
      if (!extData) {
        const [taskResults, exams] = await Promise.all([
          api.getExtTaskResultsAll(),
          api.getExtExams(),
        ]);
        setExtData({ taskResults, exams });
      }
    } catch (e) {
      console.error('useStudentWeaknessProfile load error:', e);
      setError(e);
    } finally {
      setLoading(false);
    }
  }, [student?.id, extData]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (external) setExtData(external); }, [external]);

  const profile = useMemo(() => {
    const examDateById = new Map((extData?.exams || []).map((e) => [e.exam_id, e.date]));
    return buildWeaknessProfile({
      student,
      internalAnswers,
      attemptDateById,
      externalTaskResults: extData?.taskResults || [],
      topicByNum,
      examDateById,
    });
  }, [student, internalAnswers, attemptDateById, extData, topicByNum]);

  // Что ученик решал — для подбора задач; null — не прочитано: подбирать нельзя.
  const history = useMemo(
    () => (student?.id && loadedFor === student.id ? answerHistory(internalAnswers, attemptDateById) : null),
    [student?.id, loadedFor, internalAnswers, attemptDateById],
  );

  return { profile, history, loading, error, reload: load };
}

// Тот же профиль без хука — для массовой сборки программ класса (v3.9.550).
// external — { taskResults, exams } классных ext_journal-данных: грузить один
// раз на класс (loadExternalWeaknessData) и раздавать всем ученикам.
export async function loadExternalWeaknessData() {
  const [taskResults, exams] = await Promise.all([api.getExtTaskResultsAll(), api.getExtExams()]);
  return { taskResults, exams };
}

/** → { profile, history } */
export async function loadStudentPractice({ student, external, egeBaseTopics = [] }) {
  const attempts = await api.getAttemptsByStudentAll(student.id, { strict: true });
  const attemptDateById = new Map(attempts.map((a) => [a.id, a.created]));
  const internalAnswers = attempts.length
    ? await api.getAttemptAnswersByAttempts(attempts.map((a) => a.id), { strict: true })
    : [];
  const topicByNum = new Map();
  for (const t of egeBaseTopics || []) if (t.ege_number) topicByNum.set(t.ege_number, t);
  const ext = external || await loadExternalWeaknessData();
  const profile = buildWeaknessProfile({
    student,
    internalAnswers,
    attemptDateById,
    externalTaskResults: ext?.taskResults || [],
    topicByNum,
    examDateById: new Map((ext?.exams || []).map((e) => [e.exam_id, e.date])),
  });
  return { profile, history: answerHistory(internalAnswers, attemptDateById) };
}
