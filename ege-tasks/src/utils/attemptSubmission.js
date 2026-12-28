// Задания попытки, проверка и запись ответов — одни и те же, когда работу сдаёт
// ученик и когда несданную принимает учитель: балл не должен зависеть от того, кто нажал.
import { api } from '../services/pocketbase';
import { checkTaskAnswer } from './answerChecker';
import { shuffleOptionsWithSeed, hashStringToSeed } from './distractorGenerator';
import { answerModeOf, drillStudentTasks, gradeDrill, isDrillTest } from './drillTest';
import { orderedVariantTasks } from './workShowLink';

const MC_VARIANT_MISSING = 'Не удалось открыть вариант теста. Скажи учителю — он выдаст попытку заново.';
const VARIANT_MISSING = 'Вариант этой работы удалён. Скажи учителю — он выдаст попытку заново.';

// Загрузка задач варианта MC-теста: getTasksByIds + прикрепляем mc_options
export async function loadMCVariantTasks(mcTest, variantNumber, attemptId, deviceId, authStudentId) {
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
  const taskRecords = await api.getTasksByIds(taskIds, { strict: true });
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
 * Задания попытки. Сбой связи бросает — тогда попытку не открываем вовсе:
 * экран без заданий выглядел как вечная загрузка.
 */
export async function loadAttemptContent(session, attempt, deviceId, authStudentId) {
  if (session.mc_test) {
    const mcTest = await api.getMCTest(session.mc_test);
    const content = await loadMCVariantTasks(
      mcTest, attempt.mc_variant ?? attempt.variant, attempt.id, deviceId, authStudentId,
    );
    return { ...content, mcTest, variantError: content.variant ? null : MC_VARIANT_MISSING };
  }
  try {
    const variant = await api.getVariant(attempt.variant, { strict: true });
    if (variant) return { variant, tasks: orderedVariantTasks(variant), variantError: null };
  } catch (err) {
    if (err?.status !== 404) throw err;
  }
  // Сданную попытку без варианта показываем: балл и ответы у неё свои.
  if (attempt.status === 'started') throw new Error(VARIANT_MISSING);
  return { variant: null, tasks: [], variantError: null };
}

/**
 * Проверка введённых ответов: answers — { задание: текст | номер показанного варианта }.
 * → { score, records } — строки attempt_answers | { score, drillAnswers } — тренировка.
 */
export function gradeAttempt({ attemptId, variant, tasks, answers }) {
  if (variant?.drill) {
    const { score, drill_answers: drillAnswers } = gradeDrill(tasks, answers, variant.answerMode);
    return { score, drillAnswers };
  }
  const records = tasks.map((task) => {
    const given = answers[task.id];
    if (variant?.isMC) {
      const picked = typeof given === 'number';
      return {
        attempt: attemptId,
        task: task.id,
        answer_raw: picked ? String(given) : '',
        answer_normalized: picked ? given : 0,
        is_correct: picked && !!task.mc_options?.[given]?.is_correct,
      };
    }
    const raw = given || '';
    const { isCorrect, normalized } = checkTaskAnswer(raw, task);
    return {
      attempt: attemptId,
      task: task.id,
      answer_raw: raw,
      answer_normalized: isNaN(normalized) ? 0 : normalized,
      is_correct: isCorrect,
    };
  });
  return { score: records.filter(r => r.is_correct).length, records };
}

export async function saveAttemptAnswers(attemptId, records) {
  // strict: сбой чтения, принятый за «ответов нет», записал бы их второй раз
  const existing = new Map((await api.getAttemptAnswers(attemptId, { strict: true })).map(a => [a.task, a.id]));
  const toCreate = records.filter(r => !existing.has(r.task));
  const toUpdate = records.filter(r => existing.has(r.task)).map(r => ({ id: existing.get(r.task), ...r }));
  if (toCreate.length) await api.batchCreateAttemptAnswers(toCreate);
  if (toUpdate.length) await api.batchUpdateAttemptAnswers(toUpdate);
}
