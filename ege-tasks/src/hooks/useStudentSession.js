import { useState, useEffect, useCallback } from 'react';
import { api } from '../services/pocketbase';
import { shuffleArray } from '../utils/shuffle';
import { shuffleOptionsWithSeed, hashStringToSeed } from '../utils/distractorGenerator';
import { isDrillTest, drillStudentTasks, answerModeOf } from '../utils/drillTest';
import { sessionSettingsChanged } from '../utils/attemptRetake';

import { deadlinePassed, intakeClosedReason } from '../utils/sessionDeadline';

const MC_VARIANT_MISSING = 'Не удалось открыть вариант теста. Скажи учителю — он выдаст попытку заново.';

// Загрузка задач варианта MC-теста: getTasksByIds + прикрепляем mc_options
async function loadMCVariantTasks(mcTest, variantNumber, attemptId, deviceId, authStudentId) {
  const variantData = mcTest.variants.find(v => String(v.number) === String(variantNumber));
  if (!variantData) return { variant: null, tasks: [] };

  const seedBase = mcTest.shuffle_mode === 'per_student'
    ? `${attemptId || authStudentId || deviceId || 'anon'}`
    : (mcTest.id || 'fixed');

  // Тренировка из генератора (v3.9.296): задания лежат в самом тесте, в банк не
  // ходим. Ответы такой попытки пишутся в attempts.drill_answers
  if (isDrillTest(mcTest)) {
    return {
      variant: {
        id: `mc-${variantNumber}`,
        number: variantNumber,
        isMC: true,
        drill: true,
        answerMode: answerModeOf(mcTest),
      },
      tasks: drillStudentTasks(variantData, {
        shuffleMode: mcTest.shuffle_mode, seedBase, variantNumber,
      }),
    };
  }

  const taskIds = variantData.tasks.map(t => t.task_id);
  const taskRecords = await api.getTasksByIds(taskIds);
  const recById = new Map(taskRecords.map(t => [t.id, t]));

  const tasks = variantData.tasks
    .map((t, ti) => {
      const rec = recById.get(t.task_id);
      if (!rec) return null;
      const seed = hashStringToSeed(`${seedBase}-${variantNumber}-${ti}-${t.task_id}`);
      const orderedOptions = mcTest.shuffle_mode === 'fixed'
        ? t.options
        : shuffleOptionsWithSeed(t.options, seed);
      return { ...rec, mc_options: orderedOptions };
    })
    .filter(Boolean);

  const syntheticVariant = {
    id: `mc-${variantNumber}`,
    number: variantNumber,
    isMC: true,
  };
  return { variant: syntheticVariant, tasks };
}

/**
 * Хук для управления сессией ученика.
 * Загружает сессию, проверяет существующую попытку, назначает вариант.
 */
export function useStudentSession(sessionId, deviceId, authStudentId = null, remediationAttemptId = null) {
  const [now, setNow] = useState(Date.now);
  const [session, setSession] = useState(null);
  useEffect(() => {
    if (!session?.strict_deadline || !session.deadline) return;
    const remaining = Date.parse(session.deadline) - Date.now();
    if (!Number.isFinite(remaining) || remaining <= 0) return;
    const timer = setTimeout(() => setNow(Date.now()), Math.min(remaining, 2147483647));
    return () => clearTimeout(timer);
  }, [session?.strict_deadline, session?.deadline, now]);
  const [attempt, setAttempt] = useState(null);
  const [variant, setVariant] = useState(null);
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  // Все попытки текущего ученика/устройства в этой сессии — для подсчёта
  // оставшихся попыток и лучшей попытки (проходной балл).
  const [myAttempts, setMyAttempts] = useState([]);
  // Вариант попытки теста не найден в самом тесте (попытка выдана с чужим
  // вариантом) — ученику сообщение вместо вечной загрузки.
  const [variantError, setVariantError] = useState(null);

  const getIssueNumber = useCallback((attemptRecord, attempts = []) => {
    if (!attemptRecord?.id) return 1;

    const sameDeviceAttempts = attempts
      .filter(a => a.device_id === attemptRecord.device_id)
      .sort((a, b) => new Date(a.created) - new Date(b.created));

    const index = sameDeviceAttempts.findIndex(a => a.id === attemptRecord.id);
    return index >= 0 ? index + 1 : sameDeviceAttempts.length + 1;
  }, []);

  const getAccessibleAttempts = useCallback(async () => {
    if (!sessionId) return [];

    if (authStudentId) {
      const [studentAttempts, deviceAttempts] = await Promise.all([
        api.getAttemptsByStudent(sessionId, authStudentId),
        api.getAttemptsByDevice(sessionId, deviceId),
      ]);

      const byId = new Map();
      [...studentAttempts, ...deviceAttempts].forEach((a) => byId.set(a.id, a));
      return Array.from(byId.values()).sort((a, b) => new Date(b.created) - new Date(a.created));
    }

    return await api.getAttemptsByDevice(sessionId, deviceId);
  }, [sessionId, deviceId, authStudentId]);

  // Загрузка сессии и проверка существующей попытки
  useEffect(() => {
    if (!sessionId || !deviceId) return;

    const init = async () => {
      setLoading(true);
      setError(null);
      try {
        // Загрузить сессию
        const sessionData = await api.getSession(sessionId);
        if (!sessionData) {
          setError('Сессия не найдена');
          setLoading(false);
          return;
        }
        setSession(sessionData);

        // Сбросить состояние перед переопределением попытки (например, после логина)
        setAttempt(null);
        setVariant(null);
        setTasks([]);
        setVariantError(null);

        // Проверить существующую попытку для ЭТОЙ сессии.
        // Для авторизованного студента учитываем и student_id, и device_id
        // (чтобы подхватывать попытки, созданные до логина на этом устройстве).
        const existingAttempts = await getAccessibleAttempts();
        setMyAttempts(existingAttempts);
        let existingAttempt = remediationAttemptId
          ? existingAttempts.find(a => a.id === remediationAttemptId && ['submitted', 'corrected'].includes(a.status))
          : existingAttempts[0] || null;
        if (remediationAttemptId && !existingAttempt) {
          setError('Не удалось открыть сданную попытку для работы над ошибками. Вернитесь на главную.');
          setLoading(false);
          return;
        }

        // Если попытка была создана как гостевая, привязываем ее к студенту.
        if (existingAttempt && authStudentId && !existingAttempt.student) {
          try {
            existingAttempt = await api.updateAttempt(existingAttempt.id, {
              student: authStudentId,
              student_name: existingAttempt.student_name,
            });
          } catch (linkErr) {
            // Если привязка не удалась, продолжаем с текущей попыткой без блокировки UX.
          }
        }

        if (existingAttempt?.status === 'started' && existingAttempt.started_at === '' && !intakeClosedReason(sessionData)) {
          // Попытка могла быть заранее выдана учителем. Отсчёт — с открытия учеником.
          existingAttempt = await api.updateAttempt(existingAttempt.id, { started_at: new Date().toISOString() });
        }
        if (existingAttempt) {
          // Номер попытки считается по попыткам этого устройства — они все
          // среди своих (чужие попытки ученику не видны, аудит 25.10.2026).
          setAttempt({
            ...existingAttempt,
            issueNumber: getIssueNumber(existingAttempt, existingAttempts),
          });

          if (sessionData.mc_test) {
            // MC-тест: загрузить mc_test и собрать задачи с опциями
            const mcTest = await api.getMCTest(sessionData.mc_test);
            const { variant: mcVariant, tasks: mcTasks } = await loadMCVariantTasks(
              mcTest,
              existingAttempt.mc_variant ?? existingAttempt.variant,
              existingAttempt.id,
              deviceId,
              authStudentId
            );
            if (mcVariant) {
              setVariant(mcVariant);
              setTasks(mcTasks);
            } else {
              setVariantError(MC_VARIANT_MISSING);
            }
          } else {
            // Обычная работа
            const variantData = await api.getVariant(existingAttempt.variant);
            if (variantData) {
              setVariant(variantData);
              await loadVariantTasks(variantData);
            }
          }
        }
      } catch (err) {
        console.error('Error initializing student session:', err);
        setError('Ошибка загрузки сессии');
      }
      setLoading(false);
    };

    init();
  }, [sessionId, deviceId, authStudentId, getIssueNumber, getAccessibleAttempts, remediationAttemptId]);

  // Загрузка задач варианта в правильном порядке
  const loadVariantTasks = async (variantData) => {
    if (!variantData) return;
    const expand = variantData.expand || {};
    let taskList = expand.tasks || [];

    // Если есть order, сортируем задачи по нему
    if (variantData.order && Array.isArray(variantData.order)) {
      const orderMap = {};
      variantData.order.forEach((taskId, idx) => { orderMap[taskId] = idx; });
      taskList = [...taskList].sort((a, b) => {
        const idxA = orderMap[a.id] !== undefined ? orderMap[a.id] : 999;
        const idxB = orderMap[b.id] !== undefined ? orderMap[b.id] : 999;
        return idxA - idxB;
      });
    }

    setTasks(taskList);
  };

  // Начать новую попытку: назначить вариант и создать attempt.
  // forceNew=true — всегда создавать новую попытку (повторная попытка),
  // не продолжая ранее начатую/завершённую.
  const startAttempt = useCallback(async (studentName, { forceNew = false } = {}) => {
    if (!session) return null;

    try {
      const freshSession = await api.getSession(sessionId);
      if (!freshSession) throw new Error('Не удалось проверить срок сдачи');
      setSession(freshSession);
      const closedReason = intakeClosedReason(freshSession);
      if (closedReason) throw new Error(closedReason);
      // Если попытка уже есть (включая гостевую на текущем устройстве), продолжаем её.
      // При forceNew пропускаем этот шаг и создаём свежую попытку.
      const existingAttempts = await getAccessibleAttempts();
      const existingAttempt = forceNew ? null : (existingAttempts[0] || null);
      if (existingAttempt) {
        let resolvedAttempt = existingAttempt;
        if (authStudentId && !existingAttempt.student) {
          try {
            resolvedAttempt = await api.updateAttempt(existingAttempt.id, {
              student: authStudentId,
              student_name: studentName,
            });
          } catch (linkErr) {
            // Не блокируем старт, если не удалось привязать гостевую попытку.
          }
        }

        if (resolvedAttempt.status === 'started' && resolvedAttempt.started_at === '') {
          resolvedAttempt = await api.updateAttempt(resolvedAttempt.id, { started_at: new Date().toISOString() });
        }
        setAttempt({
          ...resolvedAttempt,
          issueNumber: getIssueNumber(resolvedAttempt, existingAttempts),
        });
        if (session.mc_test) {
          const mcTest = await api.getMCTest(session.mc_test);
          const { variant: mcVariant, tasks: mcTasks } = await loadMCVariantTasks(
            mcTest, resolvedAttempt.mc_variant ?? resolvedAttempt.variant, resolvedAttempt.id, deviceId, authStudentId
          );
          if (mcVariant) { setVariant(mcVariant); setTasks(mcTasks); setVariantError(null); }
          else setVariantError(MC_VARIANT_MISSING);
        } else {
          const existingVariant = await api.getVariant(resolvedAttempt.variant);
          if (existingVariant) {
            setVariant(existingVariant);
            await loadVariantTasks(existingVariant);
          }
        }
        return resolvedAttempt;
      }

      // === MC-тест: round-robin по mc_test.variants ===
      if (session.mc_test) {
        const mcTest = await api.getMCTest(session.mc_test);
        const mcVariants = mcTest.variants || [];
        if (!mcVariants.length) {
          setError('В тесте нет вариантов');
          return null;
        }
        // Раскладка вариантов по выдаче — без попыток одноклассников.
        const variantLoad = await api.getSessionVariantLoad(sessionId);
        const counts = {};
        mcVariants.forEach(v => { counts[String(v.number)] = 0; });
        variantLoad.forEach(a => {
          const key = String(a.mc_variant ?? a.variant ?? '');
          if (counts[key] !== undefined) counts[key]++;
        });
        const min = Math.min(...Object.values(counts));
        const candidates = Object.keys(counts).filter(k => counts[k] === min);
        const chosenNumber = shuffleArray([...candidates])[0];
        const chosenVariant = mcVariants.find(v => String(v.number) === chosenNumber);

        const newAttempt = await api.createAttempt({
          session: sessionId,
          student_name: studentName,
          device_id: deviceId,
          ...(authStudentId ? { student: authStudentId } : {}),
          mc_variant: Number(chosenNumber),
          status: 'started',
          score: 0,
          total: chosenVariant.tasks.length,
        });
        const { variant: mcVariant, tasks: mcTasks } = await loadMCVariantTasks(
          mcTest, chosenNumber, newAttempt.id, deviceId, authStudentId
        );
        setAttempt({
          ...newAttempt,
          issueNumber: getIssueNumber(newAttempt, [...existingAttempts, newAttempt]),
        });
        if (mcVariant) { setVariant(mcVariant); setTasks(mcTasks); setVariantError(null); }
        return newAttempt;
      }

      // Получить все варианты работы
      const allVariants = await api.getVariantsByWork(session.work);
      if (allVariants.length === 0) {
        setError('В работе нет вариантов');
        return null;
      }

      // Сколько раз каждый вариант уже выдан — раскладка по выдаче без
      // попыток одноклассников (хук attempts_load.pb.js)
      const variantLoad = await api.getSessionVariantLoad(sessionId);

      // Подсчитать, сколько раз каждый вариант назначен
      const assignmentCount = {};
      allVariants.forEach(v => { assignmentCount[v.id] = 0; });
      variantLoad.forEach(a => {
        if (assignmentCount[a.variant] !== undefined) {
          assignmentCount[a.variant]++;
        }
      });

      // Выбрать варианты с минимальным количеством назначений
      const minCount = Math.min(...Object.values(assignmentCount));
      const candidateIds = Object.keys(assignmentCount).filter(
        id => assignmentCount[id] === minCount
      );

      // Случайный из кандидатов
      const shuffled = shuffleArray([...candidateIds]);
      const chosenVariantId = shuffled[0];
      const chosenVariant = allVariants.find(v => v.id === chosenVariantId);

      // Создать attempt
      const taskList = chosenVariant.expand?.tasks || [];
      const newAttempt = await api.createAttempt({
        session: sessionId,
        student_name: studentName,
        device_id: deviceId,
        ...(authStudentId ? { student: authStudentId } : {}),
        variant: chosenVariantId,
        status: 'started',
        score: 0,
        total: taskList.length,
      });

      setAttempt({
        ...newAttempt,
        issueNumber: getIssueNumber(newAttempt, [...existingAttempts, newAttempt]),
      });
      setVariant(chosenVariant);
      await loadVariantTasks(chosenVariant);

      return newAttempt;
    } catch (err) {
      console.error('Error starting attempt:', err);
      setError(err?.response?.message || err.message || 'Ошибка при начале теста');
      return null;
    }
  }, [session, sessionId, deviceId, authStudentId, getIssueNumber, getAccessibleAttempts]);

  // Во время работы и на экране результата раз в 10 с (и при возврате на вкладку)
  // перечитываем: попытку — ачивки, выданные учителем вручную; выдачу —
  // учитель мог включить «Несколько попыток» или закрыть приём уже после
  // сдачи (до v3.9.380 кнопка «Пройти ещё раз» появлялась только после
  // перезагрузки страницы); список попыток — учитель мог выдать новую.
  useEffect(() => {
    if (!sessionId) return;

    const refresh = async () => {
      try {
        const [attempts, freshSession] = await Promise.all([
          getAccessibleAttempts(),
          sessionId ? api.getSession(sessionId).catch(() => null) : null,
        ]);
        setMyAttempts((prev) => (
          prev.length === attempts.length
            && prev.every((a, i) => a.id === attempts[i]?.id && a.status === attempts[i]?.status)
            ? prev : attempts
        ));
        if (freshSession) {
          setSession((prev) => (sessionSettingsChanged(prev, freshSession) ? { ...prev, ...freshSession } : prev));
        }
        const fresh = attempts.find(a => a.id === attempt?.id) || null;
        if (fresh) {
          // Обновляем только если изменились поля ачивок или статус
          const achChanged = fresh.achievement !== attempt.achievement
            || JSON.stringify(fresh.unlocked_achievements) !== JSON.stringify(attempt.unlocked_achievements)
            || fresh.status !== attempt.status
            || fresh.score !== attempt.score
            || JSON.stringify(fresh.remediation) !== JSON.stringify(attempt.remediation);
          if (achChanged) {
            setAttempt(prev => ({ ...prev, ...fresh, issueNumber: prev?.issueNumber }));
          }
        }
      } catch (err) {
        // Игнорируем ошибки polling
      }
    };

    const interval = setInterval(refresh, 10000); // каждые 10 секунд
    const onVisible = () => { if (document.visibilityState === 'visible') refresh(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [attempt?.id, attempt?.status, attempt?.achievement, attempt?.unlocked_achievements, getAccessibleAttempts, sessionId]);

  // Держим список попыток ученика актуальным: при смене попытки или её статуса
  // (старт новой / отправка) перечитываем — нужно для подсчёта оставшихся
  // попыток и лучшего результата (проходной балл).
  useEffect(() => {
    if (!attempt?.id) return;
    let cancelled = false;
    getAccessibleAttempts().then((list) => {
      if (!cancelled) setMyAttempts(list);
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [attempt?.id, attempt?.status, attempt?.score, getAccessibleAttempts]);

  // Попытка, которую выдал учитель («Другой вариант» / «Ещё попытка тем,
  // кто ниже порога»): начатая и новее той, что сейчас на экране.
  const expired = deadlinePassed(session, Math.max(now, Date.now()));
  const issuedAttempt = !expired && attempt && attempt.status !== 'started'
    ? myAttempts.find((a) => a.status === 'started' && a.id !== attempt.id
      && new Date(a.created) > new Date(attempt.created)) || null
    : null;

  // Повторная попытка: выданная учителем — открываем её, иначе создаём
  // свежую (новый вариант по round-robin).
  const startRetry = useCallback(async () => {
    const name = attempt?.student_name || 'Студент';
    return startAttempt(name, { forceNew: !issuedAttempt });
  }, [attempt?.student_name, startAttempt, issuedAttempt]);

  // ── Производные значения для попыток и проходного балла ──
  const maxAttempts = Number(session?.max_attempts) || 0;
  const passingScore = Number(session?.passing_score) || 0;
  // Повторы включены только при maxAttempts >= 2 (1 = обычная одна попытка).
  const retryEnabled = maxAttempts >= 2;
  const attemptsUsed = myAttempts.length;
  const attemptsLeft = retryEnabled ? Math.max(0, maxAttempts - attemptsUsed) : 0;

  // Лучшая (по баллу) завершённая попытка — итоговая для зачёта.
  // Сдача РНО обновляет текущую попытку сразу, список опрашивается позже.
  // Зачёт должен обновиться в том же рендере, что и основной результат.
  const finishedAttempts = myAttempts.map(a => a.id === attempt?.id ? { ...a, ...attempt } : a)
    .filter(a => a.status && a.status !== 'started');
  const bestAttempt = finishedAttempts.length
    ? finishedAttempts.reduce((best, a) => {
        if (!best) return a;
        if ((a.score || 0) > (best.score || 0)) return a;
        if ((a.score || 0) === (best.score || 0)
          && new Date(a.created) > new Date(best.created)) return a;
        return best;
      }, null)
    : null;

  // Можно начать ещё одну попытку: повторы включены, лимит не исчерпан,
  // приём открыт и нет незавершённой попытки.
  const hasStartedAttempt = myAttempts.some(a => a.status === 'started');
  const canRetry = retryEnabled
    && attemptsLeft > 0
    && (session?.is_open !== false)
    && !expired
    && !hasStartedAttempt;

  return {
    session,
    deadlineExpired: expired,
    attempt,
    setAttempt,
    variant,
    tasks,
    loading,
    error,
    variantError,
    startAttempt,
    startRetry,
    // Попытки и проходной балл
    maxAttempts,
    passingScore,
    retryEnabled,
    attemptsUsed,
    attemptsLeft,
    bestAttempt,
    canRetry,
    issuedAttempt,
  };
}
