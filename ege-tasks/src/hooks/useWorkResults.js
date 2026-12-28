import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../services/pocketbase';
import { regradeAnswer } from '../utils/answerChecker';
import { draftAnswers, readDraft } from '../utils/attemptDraft';
import { gradeAttempt, saveAttemptAnswers } from '../utils/attemptSubmission';
import { getAttemptTiming } from '../utils/attemptTiming';
import { editDrillAnswer, setDrillAnswerCorrect } from '../utils/drillTest';
import { isFinishedAttempt } from '../utils/resultsExport';
import { buildResults } from '../utils/workResults';

const POLL_MS = 15000;
const SETTLE_MS = 5 * 60 * 1000;
const NO_ANSWERS = new Map();

const stampOf = attempt => attempt.updated || '';
const isDrill = attempt => Array.isArray(attempt.drill_answers);
const signature = list => list.map(a => `${a.id}:${stampOf(a)}:${a.status}:${a.score}`).join('|');

/**
 * Данные экрана результатов: попытки, ответы, снимок теста, записи выдач —
 * и правка ответов. Попытки перечитываются раз в 15 секунд, ответы — только у
 * тех, что изменились.
 *
 * failed — последняя загрузка не удалась; прежние строки при этом остаются.
 * 🚨 Ответ сервера, запрошенный до правки, в состояние не кладём: он вернул бы
 * на экран прежний балл.
 */
export default function useWorkResults(sessionIds, sessionsVersion) {
  const [attempts, setAttemptsState] = useState([]);
  const [answers, setAnswers] = useState(NO_ANSWERS);
  const [answersFailed, setAnswersFailed] = useState(false);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [loadedAt, setLoadedAt] = useState(null);
  const [sessions, setSessions] = useState([]);
  const [test, setTest] = useState({ state: 'loading', data: null }); // loading | none | ready | failed
  const [testReload, setTestReload] = useState(0);
  const [saving, setSaving] = useState(false);

  const latest = useRef([]);        // попытки без ожидания перерисовки
  const stamps = useRef(new Map()); // попытка → её updated, когда прочитали ответы
  const loads = useRef(0);
  const busy = useRef(false);
  const writes = useRef(0);
  const lock = useRef(false);
  const alive = useRef(true);

  const setAttempts = useCallback((update) => {
    latest.current = typeof update === 'function' ? update(latest.current) : update;
    setAttemptsState(latest.current);
  }, []);

  const load = useCallback(async () => {
    const turn = ++loads.current;
    const written = writes.current;
    const current = () => alive.current && turn === loads.current && written === writes.current;
    busy.current = true;
    try {
      const list = sessionIds.length > 1
        ? await api.getAttemptsBySessionsFull(sessionIds, { strict: true })
        : await api.getAttemptsBySession(sessionIds[0], { strict: true });
      if (!current()) return;
      if (signature(list) !== signature(latest.current)) setAttempts(list);
      setReady(true);
      setFailed(false);
      setLoadedAt(new Date());

      // Бланк вносят в три захода: попытка, ответы, фото. Свежую попытку, где
      // ответов меньше, чем заданий, перечитываем, пока не наберутся.
      const need = list.filter((a) => {
        if (!isFinishedAttempt(a) || isDrill(a)) return false;
        const known = stamps.current.get(a.id);
        if (!known || known.stamp !== stampOf(a)) return true;
        return known.count < a.total && Date.now() - new Date(stampOf(a).replace(' ', 'T')).getTime() < SETTLE_MS;
      });
      if (!need.length) { setAnswersFailed(false); return; }
      try {
        const rows = await api.getAnswersForHeatmap(need.map(a => a.id), { byTopic: true, statements: true });
        if (!current()) return;
        const grouped = new Map(need.map(a => [a.id, []]));
        for (const row of rows) grouped.get(row.attempt)?.push(row);
        for (const a of need) stamps.current.set(a.id, { stamp: stampOf(a), count: grouped.get(a.id).length });
        setAnswers(prev => new Map([...prev, ...grouped]));
        setAnswersFailed(false);
      } catch (err) {
        console.error('Error loading answers:', err);
        if (current()) setAnswersFailed(true);
      }
    } catch (err) {
      console.error('Error loading attempts:', err);
      if (alive.current && turn === loads.current) setFailed(true);
    } finally {
      if (turn === loads.current) busy.current = false;
    }
  }, [sessionIds, setAttempts]);

  useEffect(() => {
    alive.current = true;
    load();
    const timer = setInterval(() => { if (!busy.current) load(); }, POLL_MS);
    return () => { alive.current = false; clearInterval(timer); };
  }, [load]);

  // Снимок вариантов теста: номера заданий, формулы, варианты ответа.
  useEffect(() => {
    let on = true;
    setTest({ state: 'loading', data: null });
    (async () => {
      try {
        const session = await api.getSession(sessionIds[0]);
        const id = session?.mc_test || session?.trig_mc_test;
        if (!id) { if (on) setTest({ state: 'none', data: null }); return; }
        const data = session.trig_mc_test ? await api.getResultTestData('trig', id) : await api.getMCTest(id);
        if (!Array.isArray(data?.variants)) throw new Error('Снимок вариантов недоступен');
        if (on) setTest({ state: 'ready', data });
      } catch (err) {
        console.error('Error loading test snapshot:', err);
        if (on) setTest({ state: 'failed', data: null });
      }
    })();
    return () => { on = false; };
  }, [sessionIds, testReload]);

  useEffect(() => {
    let on = true;
    Promise.resolve(api.getSessionsByIds(sessionIds)).then((list) => { if (on) setSessions(list || []); });
    return () => { on = false; };
  }, [sessionIds, sessionsVersion]);

  const patchSessions = useCallback((updated) => {
    const byId = new Map((updated || []).map(s => [s.id, s]));
    setSessions(prev => prev.map(s => (byId.has(s.id) ? { ...s, ...byId.get(s.id), expand: s.expand } : s)));
  }, []);

  // Пока не знаем, тест ли это, клетки не показываем: номера заданий и буквы
  // ответов берутся из его снимка.
  const shownAnswers = test.state === 'none' || test.state === 'ready' ? answers : NO_ANSWERS;
  const results = useMemo(
    () => buildResults({ attempts, answers: shownAnswers, mcTest: test.data }),
    [attempts, shownAnswers, test.data],
  );

  const patchAttempt = useCallback((id, patch, saved) => {
    const updated = saved?.updated;
    if (updated && stamps.current.has(id)) stamps.current.set(id, { ...stamps.current.get(id), stamp: updated });
    setAttempts(prev => prev.map(a => (a.id === id ? { ...a, ...patch, ...(updated ? { updated } : {}) } : a)));
  }, [setAttempts]);

  const removeAttempt = useCallback((id) => {
    writes.current += 1;
    setAttempts(prev => prev.filter(a => a.id !== id));
  }, [setAttempts]);

  // Одна правка за раз. Возвращает undefined, если другая ещё идёт.
  const write = useCallback(async (action) => {
    if (lock.current) return undefined;
    lock.current = true;
    writes.current += 1;
    setSaving(true);
    try {
      return await action();
    } finally {
      writes.current += 1;
      lock.current = false;
      setSaving(false);
    }
  }, []);

  /**
   * Правка одного ответа. change: { value } — исправить сам ответ (проверяется
   * заново) или { correct } — засчитать / отменить. Балл попытки сдвигается на
   * разницу. Вызывать внутри write. → { correct } | null, если менять нечего.
   */
  const saveCell = useCallback(async (attemptId, item, change) => {
    const attempt = latest.current.find(a => a.id === attemptId);
    if (!attempt) throw new Error('Попытка не найдена');
    const editing = 'value' in change;

    if (!item.answer) { // тренировка из генератора: ответы лежат в самой попытке
      if (editing && change.value === item.raw) return null;
      const patch = editing
        ? editDrillAnswer(attempt, test.data, item.key, change.value)
        : setDrillAnswerCorrect(attempt.drill_answers, item.key, change.correct);
      const saved = await api.updateAttempt(attemptId, patch);
      patchAttempt(attemptId, patch, saved);
      return { correct: !!patch.drill_answers.find(a => a.key === item.key)?.correct };
    }

    const { answer, options } = item;
    let patch = { is_correct: change.correct };
    if (editing && options) {
      const raw = String(change.value ?? '');
      patch = { answer_raw: raw, answer_normalized: Number(raw) || 0, is_correct: raw !== '' && !!options[Number(raw)]?.is_correct };
    } else if (editing) {
      patch = regradeAnswer(change.value, answer.expand?.task);
    }
    if (editing && patch.answer_raw === String(answer.answer_raw || '').trim()) return null;

    await api.updateAttemptAnswer(answer.id, patch);
    const delta = Number(patch.is_correct) - Number(!!answer.is_correct);
    if (delta) {
      const score = Math.max(0, (attempt.score || 0) + delta);
      try {
        patchAttempt(attemptId, { score }, await api.updateAttempt(attemptId, { score }));
      } catch (err) {
        // Балл не записался — возвращаем и ответ, иначе они разойдутся.
        await Promise.resolve(api.updateAttemptAnswer(answer.id, {
          answer_raw: answer.answer_raw, is_correct: !!answer.is_correct,
          ...(answer.answer_normalized === undefined ? {} : { answer_normalized: answer.answer_normalized }),
        })).catch(() => {});
        throw err;
      }
    }
    setAnswers(prev => new Map(prev).set(
      attemptId, (prev.get(attemptId) || []).map(a => (a.id === answer.id ? { ...a, ...patch } : a)),
    ));
    return { correct: patch.is_correct };
  }, [patchAttempt, test.data]);

  /**
   * Принять несданную попытку: введённое учеником становится ответами работы.
   * content — задания из loadAttemptContent. Вызывать внутри write.
   * → { score, total } | null — её уже сдали, пока панель была открыта.
   * 🚨 Сначала ответы, потом статус: оборвётся посередине — работа останется
   * несданной, и повтор запишет те же ответы, а не вторые.
   */
  const submitDraft = useCallback(async (attemptId, { variant, tasks }) => {
    const fresh = await api.getAttempt(attemptId);
    if (fresh.status !== 'started') return null;
    const { score, records, drillAnswers } = gradeAttempt({
      attemptId, variant, tasks, answers: draftAnswers(readDraft(fresh.draft)),
    });
    if (records) await saveAttemptAnswers(attemptId, records);
    const sent = { status: 'submitted', submitted_at: fresh.updated };
    const patch = {
      ...sent, score, total: tasks.length, draft: null,
      duration_seconds: getAttemptTiming({ ...fresh, ...sent }).seconds ?? 0,
      ...(drillAnswers ? { drill_answers: drillAnswers } : {}),
    };
    const saved = await api.updateAttempt(attemptId, patch);
    if (records) {
      try { // вместе с баллом: иначе на миг показалась бы сданная работа без ответов
        const rows = await api.getAnswersForHeatmap([attemptId], { byTopic: true, statements: true });
        stamps.current.set(attemptId, { stamp: stampOf(saved), count: rows.length });
        setAnswers(prev => new Map(prev).set(attemptId, rows));
      } catch (err) { console.error('Error loading answers:', err); } // дочитает опрос
    }
    patchAttempt(attemptId, { ...patch, unlocked_achievements: saved.unlocked_achievements || [] }, saved);
    return { score, total: tasks.length };
  }, [patchAttempt]);

  return {
    attempts, answers: shownAnswers, results, ready, failed, loadedAt, answersFailed, sessions, test, saving,
    reload: load, reloadTest: useCallback(() => setTestReload(n => n + 1), []),
    patchSessions, patchAttempt, removeAttempt, write, saveCell, submitDraft,
  };
}
