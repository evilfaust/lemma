import { useCallback, useEffect, useRef, useState } from 'react';
import { App } from 'antd';
import { api } from '../services/pocketbase';
import { checkUnlockedAchievements, getPreviouslyEarnedBadgeIds, getPreviouslyUnlockedIds, getRandomAchievement } from '../utils/achievementEngine';
import { isFilledValue } from '../utils/attemptDraft';
import { ownAttempts } from '../utils/ownAttempts';
import { SUBMIT_GRACE_MS, attemptElapsedSeconds, strictTimeLeft, submitClosedReason } from '../utils/sessionDeadline';
import { useBlockAppReload } from '../student/pwa/useAppUpdate';
import useAttemptDraft from './useAttemptDraft';

const AUTO_RETRY_MS = 5000;

async function awardsFor({ attempt, session, percentage, durationSeconds }) {
  if (!session.achievements_enabled) return { badge: null, unlocked: [] };
  const achievements = await api.getAchievements();
  // Все попытки ученика (из всех выдач), чтобы не выдавать уже полученные ачивки
  const student = api.getAuthStudent();
  const deviceId = localStorage.getItem('ege_device_id');
  const [byStudent, byDevice] = await Promise.all([
    student?.id ? api.getAttemptsByStudentAll(student.id) : [],
    deviceId ? api.getAttemptsByDeviceAll(deviceId) : [],
  ]);
  const byId = new Map([...byStudent, ...ownAttempts(byDevice, student?.id)].map(a => [a.id, a]));
  const all = [...byId.values()];
  return {
    // Случайный значок — один за попытку, условные достижения — по условиям
    badge: getRandomAchievement(achievements, percentage, getPreviouslyEarnedBadgeIds(all)),
    unlocked: checkUnlockedAchievements(
      achievements,
      { percentage, durationMinutes: durationSeconds / 60, submittedAt: new Date().toISOString() },
      byId.has(attempt.id) ? all : [...all, { id: attempt.id }],
      getPreviouslyUnlockedIds(all),
    ),
  };
}

async function saveAnswers(attemptId, records) {
  // strict: сбой чтения, принятый за «ответов нет», записал бы их второй раз
  const existing = new Map((await api.getAttemptAnswers(attemptId, { strict: true })).map(a => [a.task, a.id]));
  const toCreate = records.filter(r => !existing.has(r.task));
  const toUpdate = records.filter(r => existing.has(r.task)).map(r => ({ id: existing.get(r.task), ...r }));
  if (toCreate.length) await api.batchCreateAttemptAnswers(toCreate);
  if (toUpdate.length) await api.batchUpdateAttemptAnswers(toUpdate);
}

function failureText(err) {
  const text = err?.response?.message || (err?.status === undefined ? err?.message : '');
  return /[а-яё]/i.test(text || '') ? text : 'Не получилось отправить: нет связи. Ответы сохранены на этом устройстве — попробуй ещё раз.';
}

/**
 * Решение начатой попытки: ответы с автосохранением, сдача и строгий срок.
 * Общий для обычной работы и теста; отличается только проверка:
 * grade(answers) → { score, records } — ответы в attempt_answers
 *                | { score, drillAnswers } — тренировка, ответы в самой попытке.
 *
 * timeUp: '' | 'sending' — срок вышел, введённое отправляется | 'over' — приём закончен.
 */
export default function useAttemptSolving(studentSession, { storagePrefix, grade }) {
  const { attempt, setAttempt, tasks, session, deadlineExpired } = studentSession;
  const { message } = App.useApp();
  const { answers, setAnswer, saveState, pause, resume, forget } = useAttemptDraft(attempt, `${storagePrefix}${attempt?.id}`);
  const [submitting, setSubmitting] = useState(false);
  const [graceOver, setGraceOver] = useState(false);
  const busy = useRef(false);
  // Идёт тест — установленное приложение само не перезапускается (v3.9.369).
  useBlockAppReload(attempt?.status === 'started');

  const answered = tasks.filter(task => isFilledValue(answers[task.id])).length;

  const submit = useCallback(async ({ quiet = false } = {}) => {
    if (busy.current) return;
    busy.current = true;
    setSubmitting(true);
    try {
      await pause();
      const freshSession = await api.getSession(attempt.session || session.id, { strict: true });
      const closedReason = submitClosedReason(freshSession);
      if (closedReason) throw new Error(closedReason);

      const { score, records, drillAnswers } = grade(answers);
      const durationSeconds = attemptElapsedSeconds(attempt);
      const percentage = tasks.length > 0 ? (score / tasks.length) * 100 : 0;
      const { badge, unlocked } = await awardsFor({ attempt, session, percentage, durationSeconds });

      if (records) await saveAnswers(attempt.id, records);
      const updated = await api.updateAttempt(attempt.id, {
        ...(drillAnswers ? { drill_answers: drillAnswers } : {}),
        status: 'submitted',
        score,
        total: tasks.length,
        submitted_at: new Date().toISOString(),
        duration_seconds: durationSeconds,
        achievement: badge?.id || null,
        unlocked_achievements: unlocked.map(a => a.id),
        draft: null,
      }, { expand: 'unlocked_achievements' });

      forget();
      setAttempt({
        ...attempt,
        ...updated,
        expand: { achievement: badge, unlocked_achievements: updated?.expand?.unlocked_achievements ?? unlocked },
      });
      message.success('Ответы отправлены');
    } catch (err) {
      console.error('Ответы не отправлены:', err);
      resume();
      if (!quiet) message.error(failureText(err));
    }
    busy.current = false;
    setSubmitting(false);
  }, [answers, attempt, forget, grade, message, pause, resume, session, setAttempt, tasks.length]);

  // Строгий срок вышел при открытом экране: отправляем введённое сами и, пока
  // сервер принимает, повторяем. Пустую работу не сдаём.
  const latestSubmit = useRef(submit);
  latestSubmit.current = submit;
  const hasAnswers = answered > 0;
  const open = session?.is_open !== false;
  useEffect(() => {
    if (!deadlineExpired || !hasAnswers || !open) return undefined;
    const left = () => (strictTimeLeft(session) ?? 0) + SUBMIT_GRACE_MS;
    if (left() <= 0) { setGraceOver(true); return undefined; }
    setGraceOver(false);
    latestSubmit.current({ quiet: true });
    const timer = setInterval(() => {
      if (left() > 0) latestSubmit.current({ quiet: true });
      else { setGraceOver(true); clearInterval(timer); }
    }, AUTO_RETRY_MS);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deadlineExpired, hasAnswers, open, session?.deadline]);

  let timeUp = '';
  if (deadlineExpired) timeUp = hasAnswers && open && !graceOver ? 'sending' : 'over';

  return { answers, setAnswer, answered, saveState, submitting, submit, timeUp };
}
