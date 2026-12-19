/**
 * Тренировка из генератора, выданная онлайн (v3.9.296).
 *
 * Задание генератора («(−9)·7/9») несамостоятельно — у него нет темы, кода,
 * решаемости, вектора. Поэтому тренировка НЕ пишет задачи в банк `tasks`:
 * задания живут в снимке теста (`mc_tests.variants[].tasks[]` с ключом
 * `v2-q7`), ответы ученика — в самой попытке (`attempts.drill_answers`), а не в
 * `attempt_answers`. Так тренировки не попадают ни в каталог, ни в векторный
 * индекс, ни в решаемость задач и профиль слабостей.
 *
 * Старые тесты (до v3.9.296) несут `task_id` — они идут прежним путём.
 */
import { canCheckByValue, checkDrillAnswer } from './drillAnswer';
import { shuffleOptionsWithSeed, hashStringToSeed } from './distractorGenerator';

/** Генераторы, чьи ответы — числа: им доступен режим «Вписать ответ». */
export const INPUT_GENERATORS = new Set([
  'oral_counting',
  'oral_ege_base',
  'oral_fractions',
  'oral_powers_roots',
  'oral_logarithms',
  'log_exp_equations',
  'linear_equations',
  'irrational_equations', // только для листов, где у каждого задания один числовой ответ
  'trig_by_value',        // ответ — число в бланк (ЕГЭ, первая часть)
  'trig_expressions',     // ответы с корнями — точное сравнение (utils/exactValue)
  'inverse_trig',         // углы: π/6, 5π/6, 30°
  // ЕГЭ база: задания текстом с чертежом, ответ «как в бланке» (v3.9.598)
  'everyday_math', 'units_match', 'formula_calc', 'probability', 'table_choice', 'grid_area',
  'applied_geometry', 'planimetry', 'percent_calc', 'base18_matching', 'word_problems',
  'chart_reading', 'graph_derivative', 'stereo_part1',
]);

export const ANSWER_MODES = { choice: 'choice', input: 'input' };

export const answerModeOf = (mcTest) => (mcTest?.answer_mode === 'input' ? 'input' : 'choice');

// Как `sheetMarkdown.statementLatexOf`: вопрос «с вопросом» дописывается к
// условию. Не импортом — sheetMarkdown тянет реестр всех генераторов, а этот
// модуль грузит ученическое приложение.
function questionOf(task) {
  const expr = String(task?.exprLatex ?? '');
  if (!task?.askInStatement || !expr.trim()) return expr;
  return `${expr},\\; ${task.varLatex || 'x'} = \\,?`;
}

export const drillKey = (variantIdx, taskIdx) => `v${variantIdx + 1}-q${taskIdx + 1}`;

/** Ответ «как в бланке» строкой LaTeX: десятичная запятая без пробела (0{,}96). */
export const plainAnswerLatex = (answer) => String(answer ?? '').trim().replace(/(\d),(?=\d)/g, '$1{,}');

/**
 * Задание генератора бывает формулой (`exprLatex` → `resultLatex`) или текстом
 * с чертежом (`statement_md` → `answer`: задачи ЕГЭ базы, v3.9.598). Ответ — LaTeX.
 */
export const drillAnswerOf = (task) => (task?.statement_md != null
  ? plainAnswerLatex(task.answer ?? task.resultLatex)
  : task?.resultLatex);

/**
 * Условие задания тренировки разметкой Markdown: текстовое (`statement`, с
 * чертежами ```planim/```chart…) — как есть, формула — блоком под строкой задания.
 */
export function drillStatementMd(item) {
  if (item?.statement) return item.statement;
  const question = String(item?.question ?? '').trim();
  return `${item?.instruction || ''}${question ? `\n\n$$${question}$$` : ''}`.trim();
}

/** Тест-тренировка: задания без ссылок на банк. */
export function isDrillTest(mcTest) {
  const items = (mcTest?.variants || []).flatMap(v => v.tasks || []);
  return items.length > 0 && items.every(t => t.key && !t.task_id);
}

/**
 * Снимок листа генератора → варианты теста без вариантов ответа (их достраивает
 * окно сохранения: дистракторы бывают асинхронными).
 */
export function drillVariants(tasksData, defaultInstruction = 'Вычислите:') {
  return (tasksData || []).map((variantTasks, vi) => ({
    number: vi + 1,
    tasks: (variantTasks || []).map((task, ti) => (task.statement_md != null
      ? { key: drillKey(vi, ti), statement: task.statement_md, answer: drillAnswerOf(task) }
      : {
        key: drillKey(vi, ti),
        instruction: task.instruction || defaultInstruction,
        question: questionOf(task),
        answer: task.resultLatex,
      })),
  }));
}

/** Задания, ответ на которые нельзя проверить по значению (для режима ввода). */
export function uncheckableItems(tasksData) {
  const bad = [];
  (tasksData || []).forEach((variantTasks, vi) => {
    (variantTasks || []).forEach((task, ti) => {
      const answer = drillAnswerOf(task);
      if (!canCheckByValue(answer)) {
        bad.push({ variant: vi + 1, position: ti + 1, answer });
      }
    });
  });
  return bad;
}

/**
 * Задания варианта для страницы ученика. `id` = ключ задания (на нём держатся
 * черновик ответов и проверка). У варианта ответа — `orig`, его место в
 * исходном списке: в попытку пишется он, а не место после перемешивания.
 */
export function drillStudentTasks(variantData, { shuffleMode = 'fixed', seedBase = 'fixed', variantNumber } = {}) {
  return (variantData?.tasks || []).map((t, ti) => {
    const opts = (t.options || []).map((o, i) => ({ ...o, orig: i }));
    const seed = hashStringToSeed(`${seedBase}-${variantNumber}-${ti}-${t.key}`);
    return {
      id: t.key,
      key: t.key,
      statement_md: drillStatementMd(t),
      answer: t.answer,
      mc_options: shuffleMode === 'per_student' ? shuffleOptionsWithSeed(opts, seed) : opts,
    };
  });
}

/**
 * Проверка попытки. `answers` — { [key]: индекс показанного варианта | текст }.
 * → { score, drill_answers: [{ key, given, correct }] }
 */
export function gradeDrill(tasks, answers, mode) {
  let score = 0;
  const drill_answers = (tasks || []).map((task) => {
    const raw = answers?.[task.id];
    let given = null;
    let correct = false;
    if (mode === 'input') {
      const text = typeof raw === 'string' ? raw.trim() : '';
      given = text || null;
      correct = !!text && checkDrillAnswer(text, task.answer);
    } else if (Number.isInteger(raw)) {
      const opt = task.mc_options?.[raw];
      given = opt ? opt.orig ?? raw : null;
      correct = !!opt?.is_correct;
    }
    if (correct) score++;
    return { key: task.key, given, correct };
  });
  return { score, drill_answers };
}

/**
 * Ответы тренировки строками вида attempt_answers — для экрана результата
 * ученика: `task` = ключ задания (он же `id` задания у ученика), `given` —
 * исходный индекс варианта (`orig`) или вписанный текст.
 */
export function drillResultAnswers(drillAnswers) {
  return (drillAnswers || []).map(a => ({
    id: a.key,
    task: a.key,
    is_correct: !!a.correct,
    given: a.given ?? null,
    answer_raw: a.given == null ? '' : String(a.given),
  }));
}

/** Выбранный учеником вариант ответа тренировки: варианты могли быть перемешаны. */
export function drillGivenOption(task, given) {
  if (!Number.isInteger(given)) return null;
  return (task?.mc_options || []).find(o => (o.orig ?? null) === given) || null;
}

/**
 * Ответы тренировки для «Прогресса» ученика (v3.9.319): строка = задание
 * (условие из снимка теста) + ответ ученика. Выбранный вариант — текстом
 * формулы (`givenLatex`). Верный ответ сюда не кладётся: разбор ведёт учитель.
 */
export function drillAttemptRows(attempt, mcTest) {
  const vnum = attempt?.mc_variant ?? attempt?.variant;
  const variant = (mcTest?.variants || []).find(v => String(v.number) === String(vnum));
  const tasks = new Map(drillStudentTasks(variant, { variantNumber: vnum }).map(t => [t.key, t]));
  return drillResultAnswers(attempt?.drill_answers).map((a) => {
    const task = tasks.get(a.task);
    const opt = task ? drillGivenOption(task, a.given) : null;
    return {
      ...a,
      expand: { task: task ? { id: task.id, statement_md: task.statement_md } : null },
      givenLatex: opt ? opt.text : null,
    };
  });
}

/** Зачесть / снять зачёт ответу тренировки → новые drill_answers и балл. */
export function setDrillAnswerCorrect(drillAnswers, key, correct) {
  const next = (drillAnswers || []).map(a => (a.key === key ? { ...a, correct, manual: true } : a));
  return { drill_answers: next, score: next.filter(a => a.correct).length };
}

/** Строки ответов попытки для учительской таблицы: задание + ответ ученика. */
export function drillAnswerRows(attempt, mcTest) {
  const variant = (mcTest?.variants || []).find(
    v => String(v.number) === String(attempt?.mc_variant ?? attempt?.variant),
  );
  const items = new Map((variant?.tasks || []).map((t, i) => [t.key, { ...t, position: i + 1 }]));
  return (attempt?.drill_answers || []).map((a) => {
    const item = items.get(a.key) || {};
    const opt = Number.isInteger(a.given) ? item.options?.[a.given] : null;
    return {
      id: a.key,
      key: a.key,
      position: item.position,
      question: item.question || '',
      instruction: item.instruction || '',
      statement: item.statement || '',
      answer: item.answer || '',
      given: opt ? opt.text : a.given,
      givenIsLatex: !!opt,
      is_correct: !!a.correct,
      manual: !!a.manual,
    };
  });
}

/** Статистика по заданиям теста из попыток: { [key]: { choices, correctCount, total } }. */
export function drillAnswerStats(attempts) {
  const stats = {};
  for (const att of attempts || []) {
    for (const a of att.drill_answers || []) {
      const s = stats[a.key] || (stats[a.key] = { choices: {}, correctCount: 0, total: 0 });
      const choice = a.given == null ? '' : String(a.given);
      s.choices[choice] = (s.choices[choice] || 0) + 1;
      s.total++;
      if (a.correct) s.correctCount++;
    }
  }
  return stats;
}


/** Правка ответа учителем: используем ту же проверку, что при сдаче тренировки. */
export function editDrillAnswer(attempt, mcTest, key, raw) {
  const number = attempt.mc_variant ?? attempt.variant;
  const variant = (mcTest?.variants || []).find(v => String(v.number) === String(number));
  const task = drillStudentTasks(variant, { variantNumber: number }).find(t => t.key === key);
  if (!task || !(attempt.drill_answers || []).some(a => a.key === key)) throw new Error('Задание тренировки не найдено в снимке');
  const mode = answerModeOf(mcTest);
  const value = mode === 'choice' ? raw === '' ? null : Number(raw) : String(raw ?? '');
  if (mode === 'choice' && value !== null && (!Number.isInteger(value) || !task.mc_options?.[value])) throw new Error('Выберите существующий вариант ответа');
  const answer = gradeDrill([task], { [task.id]: value }, mode).drill_answers[0];
  const next = attempt.drill_answers.map(a => a.key === key ? { ...answer, edited_by_teacher: true } : a);
  return { drill_answers: next, score: next.filter(a => a.correct).length };
}
