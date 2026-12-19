// Реестр листовых генераторов — единый справочник «тип листа → генератор».
//
// Нужен сохранённым листам (коллекция `generator_sheets`): по типу из записи
// надо знать, как лист называется, на какой странице открывается, как
// подписаны категории заданий и какой чистой функцией догенерировать одно
// задание взамен неудачного.
//
// Ключи типов совпадают с `generator_type` тестов A/B/C/D (TrigMCSaveModal) —
// один лист может дать и печатный вариант, и тест, и метка у них общая.

import { EGE_BASE_6_TYPES, generateTableChoiceVariants, TABLE_CHOICE_GROUPS, TABLE_CHOICE_LABELS } from './egeBase6Tasks';
import { EGE_BASE_1_TYPES, EVERYDAY_MATH_GROUPS, EVERYDAY_MATH_LABELS, generateEverydayMathVariants } from './egeBase1Tasks';
import { EGE_BASE_4_TYPES, FORMULA_CALC_GROUPS, FORMULA_CALC_LABELS, generateFormulaCalcVariants } from './egeBase4Tasks';
import { EGE_BASE_15_TYPES, PERCENT_GROUPS, PERCENT_LABELS, generatePercentVariants } from './egeBase15Tasks';
import { EGE_BASE_20_TYPES, WORD_PROBLEM_GROUPS, WORD_PROBLEM_LABELS, generateWordProblemVariants } from './egeBase20Tasks';
import { EGE_BASE_9_TYPES, GRID_AREA_GROUPS, GRID_AREA_LABELS, generateGridAreaVariants } from './egeBase9Tasks';
import { EGE_BASE_12_TYPES, PLANIMETRY_GROUPS, PLANIMETRY_LABELS, generatePlanimetryVariants } from './egeBase12Tasks';
import { EGE_BASE_10_TYPES, APPLIED_GEOMETRY_GROUPS, APPLIED_GEOMETRY_LABELS, generateAppliedGeometryVariants } from './egeBase10Tasks';
import { EGE_BASE_2_TYPES, UNITS_MATCH_GROUPS, UNITS_MATCH_LABELS, generateUnitsMatchVariants } from './egeBase2Tasks';
import { EGE_BASE_5_TYPES, PROBABILITY_GROUPS, PROBABILITY_LABELS, generateProbabilityVariants } from './egeBase5Tasks';
import { BASE18_GROUPS, BASE18_LABELS, EGE_BASE_18_TYPES, generateBase18Variants } from './base18Tasks';
import {
  generateOralCountingVariants,
  CATEGORY_LABELS as CL_ORAL,
} from '../hooks/useOralCounting';
import {
  generateEgeBaseVariants,
  CATEGORY_LABELS_EGE,
} from '../hooks/useOralEgeBase';
import {
  generateFractionsVariants,
  CATEGORY_LABELS_FR,
} from '../hooks/useOralFractions';
import {
  generateFsuVariants,
  CATEGORY_LABELS_FSU,
} from '../hooks/useOralFsu';
import {
  generateLogarithmsVariants,
  CATEGORY_LABELS_LOG,
} from '../hooks/useOralLogarithms';
import {
  generatePowersRootsVariants,
  CATEGORY_LABELS_PR,
} from '../hooks/useOralPowersRoots';
import {
  generateLogExpVariants,
  CATEGORY_LABELS_LOGEXP,
} from '../hooks/useLogExpEquations';
import {
  generateLinearEquationVariants,
  CATEGORY_LABELS_LINEQ,
} from '../hooks/useLinearEquations';
import {
  generateQuadraticVariants,
  CATEGORY_LABELS_QUAD,
} from '../hooks/useQuadraticEquations';
import {
  generateIrrationalVariants, IRRATIONAL_GENERATOR, IRRATIONAL_ROUTE, IRRATIONAL_TITLE,
} from '../hooks/useIrrationalEquations';
import { IRRATIONAL_LABELS } from './oral/irrationalEquations';
import {
  generateQuadraticInequalityVariants,
  CATEGORY_LABELS_QINEQ,
} from '../hooks/useQuadraticInequalities';
import {
  generateLinearInequalityVariants,
  CATEGORY_LABELS_INEQ,
} from '../hooks/useLinearInequalities';
import {
  generateLinearSystemVariants,
  CATEGORY_LABELS_LINSYS,
} from '../hooks/useLinearSystems';
import {
  generateQuadraticSystemVariants,
  CATEGORY_LABELS_QSYS,
} from '../hooks/useQuadraticSystems';
import {
  generateDoubleInequalityVariants,
  CATEGORY_LABELS_DBL,
} from '../hooks/useDoubleInequalities';
import {
  generateIntervalMethodVariants,
  CATEGORY_LABELS_INTERVAL,
} from '../hooks/useIntervalMethod';
import {
  generateDerivativeVariants,
  CATEGORY_LABELS_DERIV,
} from '../hooks/useDerivatives';
import {
  generateGraphVariants,
  CATEGORY_LABELS_GRAPH,
} from './derivativeGraphTasks';
import { CATEGORY_LABELS_CHART, generateChartVariants } from './chartReadingTasks';
import { generateTrigExpressionsVariants }      from '../hooks/useTrigExpressions';
import { generateInverseTrigVariants }          from '../hooks/useInverseTrig';
import { generateReductionFormulasVariants }    from '../hooks/useReductionFormulas';
import { generateAdditionFormulasVariants }     from '../hooks/useAdditionFormulas';
import { generateTrigEquationsVariants }        from '../hooks/useTrigEquations';
import { generateDoubleAngleVariants }          from '../hooks/useDoubleAngle';
import {
  generateTrigBasicsVariants,
  CATEGORY_LABELS_TRIG_BASICS,
} from '../hooks/useTrigBasics';
import {
  generateTrigInequalitiesVariants,
  CATEGORY_LABELS_TRIG_INEQ,
} from '../hooks/useTrigInequalities';
import {
  generateTrigEquationsEgeVariants,
  CATEGORY_LABELS_TRIG_EGE,
} from '../hooks/useTrigEquationsEge';
import {
  generateTrigByValueVariants,
  CATEGORY_LABELS_BY_VALUE,
} from '../hooks/useTrigByValue';
import {
  generateTrigEquationsAdvancedVariants,
  CATEGORY_LABELS_TRIG_ADV,
} from '../hooks/useTrigEquationsAdvanced';

// Пути дублируются строками намеренно: реестр лежит в utils/ и не может
// импортировать R из App.jsx (циклическая зависимость). Синхронность
// сторожит юнит-тест sheetRegistry.test.js — он сверяет пути с App.jsx.
export const SHEET_GENERATORS = {
  // ── Арифметика (устный счёт) ──
  oral_counting: {
    label: 'Устный счёт: арифметика',
    route: '/app/arith/oral-counting',
    instruction: 'Вычислите:',
    categoryLabels: CL_ORAL,
    generate: generateOralCountingVariants,
  },
  oral_ege_base: {
    label: 'Устный счёт: действия с десятичными',
    route: '/app/arith/ege-base',
    instruction: 'Вычислите:',
    categoryLabels: CATEGORY_LABELS_EGE,
    generate: generateEgeBaseVariants,
  },
  oral_fractions: {
    label: 'Устный счёт: дроби',
    route: '/app/arith/fractions',
    instruction: 'Вычислите:',
    categoryLabels: CATEGORY_LABELS_FR,
    generate: generateFractionsVariants,
  },
  oral_powers_roots: {
    label: 'Устный счёт: степени и корни',
    route: '/app/arith/powers-roots',
    instruction: 'Вычислите:',
    categoryLabels: CATEGORY_LABELS_PR,
    generate: generatePowersRootsVariants,
  },
  oral_fsu: {
    label: 'Формулы сокращённого умножения',
    route: '/app/arith/fsu',
    instruction: 'Выполните преобразования:',
    categoryLabels: CATEGORY_LABELS_FSU,
    generate: generateFsuVariants,
  },
  oral_logarithms: {
    label: 'Устный счёт: логарифмы',
    route: '/app/arith/logarithms',
    instruction: 'Вычислите:',
    categoryLabels: CATEGORY_LABELS_LOG,
    generate: generateLogarithmsVariants,
  },
  log_exp_equations: {
    label: 'Показательные и логарифмические уравнения',
    route: '/app/arith/log-exp',
    instruction: 'Решите уравнение:',
    categoryLabels: CATEGORY_LABELS_LOGEXP,
    generate: generateLogExpVariants,
  },

  // ── Уравнения и неравенства ──
  linear_equations: {
    label: 'Линейные уравнения',
    route: '/app/equations/linear',
    instruction: 'Решите уравнение:',
    categoryLabels: CATEGORY_LABELS_LINEQ,
    generate: generateLinearEquationVariants,
  },
  quadratic_equations: {
    label: 'Квадратные уравнения',
    route: '/app/equations/quadratic',
    instruction: 'Решите уравнение:',
    categoryLabels: CATEGORY_LABELS_QUAD,
    generate: generateQuadraticVariants,
  },
  [IRRATIONAL_GENERATOR]: {
    label: IRRATIONAL_TITLE,
    route: IRRATIONAL_ROUTE,
    instruction: 'Решите уравнение:',
    categoryLabels: IRRATIONAL_LABELS,
    generate: generateIrrationalVariants,
  },
  quadratic_inequalities: {
    label: 'Квадратные неравенства',
    route: '/app/equations/quadratic-inequalities',
    instruction: 'Решите неравенство:',
    categoryLabels: CATEGORY_LABELS_QINEQ,
    generate: generateQuadraticInequalityVariants,
  },
  linear_inequalities: {
    label: 'Линейные неравенства',
    route: '/app/equations/inequalities',
    instruction: 'Решите неравенство:',
    categoryLabels: CATEGORY_LABELS_INEQ,
    generate: generateLinearInequalityVariants,
  },
  linear_systems: {
    label: 'Системы линейных неравенств',
    route: '/app/equations/linear-systems',
    instruction: 'Решите систему:',
    categoryLabels: CATEGORY_LABELS_LINSYS,
    generate: generateLinearSystemVariants,
  },
  quadratic_systems: {
    label: 'Системы квадратных неравенств',
    route: '/app/equations/quadratic-systems',
    instruction: 'Решите систему:',
    categoryLabels: CATEGORY_LABELS_QSYS,
    generate: generateQuadraticSystemVariants,
  },
  double_inequalities: {
    label: 'Двойные неравенства',
    route: '/app/equations/double-inequalities',
    instruction: 'Решите двойное неравенство:',
    categoryLabels: CATEGORY_LABELS_DBL,
    generate: generateDoubleInequalityVariants,
  },
  interval_method: {
    label: 'Метод интервалов',
    route: '/app/equations/interval-method',
    instruction: 'Решите неравенство методом интервалов:',
    categoryLabels: CATEGORY_LABELS_INTERVAL,
    generate: generateIntervalMethodVariants,
  },

  // ── Функции ──
  derivatives: {
    label: 'Вычисление производных',
    route: '/app/functions/derivatives',
    instruction: 'Найдите производную функции:',
    categoryLabels: CATEGORY_LABELS_DERIV,
    generate: generateDerivativeVariants,
  },

  // Задание — чертёж: правка «по месту» и экспорт .md этому листу не подходят
  // (общая модалка умеет только формулу), зато перегенерация даёт новый график.
  graph_derivative: {
    label: 'Производная и график',
    route: '/app/functions/graph-derivative',
    instruction: 'Рассмотрите рисунок и ответьте на вопрос:',
    categoryLabels: CATEGORY_LABELS_GRAPH,
    generate: generateGraphVariants,
  },
  // «Графики и диаграммы» (база №3/№7): задание — чертёж «из жизни», экспорта
  // .md нет (столбики и шкалы markdown не выражает), правки «по месту» — тоже.
  chart_reading: {
    label: 'Графики и диаграммы',
    route: '/app/functions/charts',
    instruction: 'Рассмотрите рисунок и ответьте на вопрос:',
    categoryLabels: CATEGORY_LABELS_CHART,
    generate: generateChartVariants,
  },
  table_choice: {
    label: 'Выбор по таблице · ЕГЭ база №6',
    route: '/app/text-tasks/table-choice',
    categoryLabels: TABLE_CHOICE_LABELS,
    categoryGroups: TABLE_CHOICE_GROUPS,
    generate: generateTableChoiceVariants,
    workTopic: 'ЕГЭ-База. №6 Выбор оптимального варианта',
    workSubtopic: cat => EGE_BASE_6_TYPES[cat]?.subtopic,
  },
  everyday_math: {
    label: 'Бытовые расчёты · ЕГЭ база №1',
    route: '/app/text-tasks/everyday-math',
    categoryLabels: EVERYDAY_MATH_LABELS,
    categoryGroups: EVERYDAY_MATH_GROUPS,
    generate: generateEverydayMathVariants,
    workTopic: 'ЕГЭ-База. №1 Простейшие текстовые задачи',
    workSubtopic: cat => EGE_BASE_1_TYPES[cat]?.subtopic,
  },
  formula_calc: {
    label: 'Расчёт по формулам · ЕГЭ база №4',
    route: '/app/text-tasks/formulas',
    categoryLabels: FORMULA_CALC_LABELS,
    categoryGroups: FORMULA_CALC_GROUPS,
    generate: generateFormulaCalcVariants,
    workTopic: 'ЕГЭ-База. №4 Преобразования выражений',
    workSubtopic: cat => EGE_BASE_4_TYPES[cat]?.subtopic,
  },
  percent_calc: {
    label: 'Проценты и доли · ЕГЭ база №15',
    route: '/app/text-tasks/percents',
    categoryLabels: PERCENT_LABELS,
    categoryGroups: PERCENT_GROUPS,
    generate: generatePercentVariants,
    workTopic: 'ЕГЭ-База. №15 Простейшие текстовые задачи',
    workSubtopic: cat => EGE_BASE_15_TYPES[cat]?.subtopic,
  },
  word_problems: {
    label: 'Текстовые задачи · ЕГЭ база №20',
    route: '/app/text-tasks/word-problems',
    categoryLabels: WORD_PROBLEM_LABELS,
    categoryGroups: WORD_PROBLEM_GROUPS,
    generate: generateWordProblemVariants,
    workTopic: 'ЕГЭ-База. №20 Текстовые задачи',
    workSubtopic: cat => EGE_BASE_20_TYPES[cat]?.subtopic,
  },
  grid_area: {
    label: 'Площади на клетчатой бумаге · ЕГЭ база №9',
    route: '/app/text-tasks/grid-area',
    categoryLabels: GRID_AREA_LABELS,
    categoryGroups: GRID_AREA_GROUPS,
    generate: generateGridAreaVariants,
    workTopic: 'ЕГЭ-База. №9 Задачи на квадратной решетке',
    workSubtopic: cat => EGE_BASE_9_TYPES[cat]?.subtopic,
  },
  planimetry: {
    label: 'Планиметрия · ЕГЭ база №12',
    route: '/app/text-tasks/planimetry',
    categoryLabels: PLANIMETRY_LABELS,
    categoryGroups: PLANIMETRY_GROUPS,
    generate: generatePlanimetryVariants,
    workTopic: 'ЕГЭ-База. №12 Планиметрия',
    workSubtopic: cat => EGE_BASE_12_TYPES[cat]?.subtopic,
  },
  applied_geometry: {
    label: 'Прикладная геометрия · ЕГЭ база №10',
    route: '/app/text-tasks/applied-geometry',
    categoryLabels: APPLIED_GEOMETRY_LABELS,
    categoryGroups: APPLIED_GEOMETRY_GROUPS,
    generate: generateAppliedGeometryVariants,
    workTopic: 'ЕГЭ-База. №10 Прикладная геометрия',
    workSubtopic: cat => EGE_BASE_10_TYPES[cat]?.subtopic,
  },
  units_match: {
    label: 'Единицы измерения · ЕГЭ база №2',
    route: '/app/text-tasks/units',
    categoryLabels: UNITS_MATCH_LABELS,
    categoryGroups: UNITS_MATCH_GROUPS,
    generate: generateUnitsMatchVariants,
    workTopic: 'ЕГЭ-База. №2 Размеры и единицы измерения',
    workSubtopic: cat => EGE_BASE_2_TYPES[cat]?.subtopic,
  },
  probability: {
    label: 'Вероятность · ЕГЭ база №5',
    route: '/app/text-tasks/probability',
    categoryLabels: PROBABILITY_LABELS,
    categoryGroups: PROBABILITY_GROUPS,
    generate: generateProbabilityVariants,
    workTopic: 'ЕГЭ-База. №5 Начала теории вероятностей',
    workSubtopic: cat => EGE_BASE_5_TYPES[cat]?.subtopic,
  },
  // Задания на соответствие А–Г ↔ 1–4 (числа и отрезки, точки на прямой,
  // неравенства и решения) — общее ядро с тренажёром «Числа и неравенства».
  base18_matching: {
    label: 'Неравенства и числа на прямой · ЕГЭ база №18',
    route: '/app/text-tasks/inequalities-match',
    categoryLabels: BASE18_LABELS,
    categoryGroups: BASE18_GROUPS,
    generate: generateBase18Variants,
    workTopic: 'ЕГЭ-База. №18 Неравенства',
    workSubtopic: cat => EGE_BASE_18_TYPES[cat]?.subtopic,
  },

  // ── Тригонометрия ──
  trig_expressions: {
    label: 'Вычисление выражений',
    route: '/app/trig/expressions',
    instruction: 'Вычислите:',
    generate: generateTrigExpressionsVariants,
  },
  inverse_trig: {
    label: 'Обратные функции',
    route: '/app/trig/inverse',
    instruction: 'Вычислите:',
    generate: generateInverseTrigVariants,
  },
  trig_equations: {
    label: 'Простейшие уравнения',
    route: '/app/trig/equations',
    instruction: 'Решите уравнение:',
    generate: generateTrigEquationsVariants,
  },
  trig_equations_advanced: {
    label: 'Уравнения f(kx+b)=a',
    route: '/app/trig/equations-advanced',
    instruction: 'Решите уравнение:',
    categoryLabels: CATEGORY_LABELS_TRIG_ADV,
    generate: generateTrigEquationsAdvancedVariants,
  },
  reduction_formulas: {
    label: 'Формулы приведения',
    route: '/app/trig/reduction',
    instruction: 'Упростите выражение:',
    generate: generateReductionFormulasVariants,
  },
  addition_formulas: {
    label: 'Формулы сложения',
    route: '/app/trig/addition',
    instruction: 'Вычислите или упростите:',
    generate: generateAdditionFormulasVariants,
  },
  double_angle: {
    label: 'Двойной аргумент',
    route: '/app/trig/double-angle',
    instruction: 'Вычислите или упростите:',
    generate: generateDoubleAngleVariants,
  },
  trig_equations_ege: {
    label: 'Уравнения ЕГЭ (часть 2)',
    route: '/app/trig/equations-ege',
    instruction: 'а) Решите уравнение. б) Найдите все корни этого уравнения, принадлежащие отрезку.',
    categoryLabels: CATEGORY_LABELS_TRIG_EGE,
    generate: generateTrigEquationsEgeVariants,
  },
  trig_basics: {
    label: 'Основы тригонометрии',
    route: '/app/trig/basics',
    instruction: 'Выполните задания:',
    categoryLabels: CATEGORY_LABELS_TRIG_BASICS,
    generate: generateTrigBasicsVariants,
  },
  trig_inequalities: {
    label: 'Тригонометрические неравенства',
    route: '/app/trig/inequalities',
    instruction: 'Решите неравенство:',
    categoryLabels: CATEGORY_LABELS_TRIG_INEQ,
    generate: generateTrigInequalitiesVariants,
  },
  trig_by_value: {
    label: 'По значению и четверти',
    route: '/app/trig/by-value',
    instruction: 'Найдите значение выражения:',
    categoryLabels: CATEGORY_LABELS_BY_VALUE,
    generate: generateTrigByValueVariants,
  },

  // ── Смешанные работы (несколько разделов на листе) ──
  // Снимок другой формы: kind='sections', перегенерация одного задания
  // недоступна (задание принадлежит разделу, а не плоскому списку).
  oral_mixed: {
    label: 'Смешанная работа: устный счёт',
    route: '/app/arith/mixed',
    kind: 'sections',
  },
  trig_mixed: {
    label: 'Смешанная работа: тригонометрия',
    route: '/app/trig/mixed',
    kind: 'sections',
  },

  // ── Классификация (лист-«сортировщик») ──
  // Третья форма снимка: не «варианты × задания», а `{ buckets, items }` —
  // карманы-типы и банк уравнений с разметкой учителя. Уравнения пишет
  // учитель, поэтому чистой функции генерации у листа нет.
  classify_equations: {
    label: 'Сортировщик: типы уравнений',
    route: '/app/gamification/classify',
    instruction: 'Определите тип уравнения:',
    kind: 'classify',
  },

  // ── Японский кроссворд (нонограмма) ──
  // Четвёртая форма снимка: `{ matrix, givens, variants: [{rows, cols}] }` —
  // картинка, готовые клетки и подсказки-примеры по вариантам
  // (`utils/nonogram/sheet.js`). Примеры случайны — снимок хранится целиком.
  nonogram: {
    label: 'Японский кроссворд',
    route: '/app/gamification/nonogram',
    instruction: 'Вычислите примеры и закрасьте клетки:',
    kind: 'nonogram',
  },

  // ── Экзаменационные билеты (лаборатория) ──
  // Пятая форма снимка: `{ tickets: [{id, text}], logoData }`, шапка и печать —
  // в settings (`utils/examTickets.js`). Генерации нет — билеты пишет учитель.
  exam_tickets: {
    label: 'Экзаменационные билеты',
    route: '/app/lab/tickets',
    instruction: '',
    kind: 'tickets',
  },
};

export const SHEET_GENERATOR_TYPES = Object.keys(SHEET_GENERATORS);

export function getSheetGenerator(type) {
  return SHEET_GENERATORS[type] || null;
}

// Метка листа для списков; неизвестный тип показываем как есть, а не «—»,
// чтобы старая запись после переименования генератора не выглядела пустой.
export function sheetGeneratorLabel(type) {
  return SHEET_GENERATORS[type]?.label || type || 'Лист';
}

export function sheetGeneratorRoute(type) {
  return SHEET_GENERATORS[type]?.route || null;
}

// Форма снимка заданий: 'flat' (Variant[][]), 'sections', 'classify', 'nonogram' или 'tickets'
export function sheetKind(type) {
  return SHEET_GENERATORS[type]?.kind || 'flat';
}

/**
 * Догенерировать одно задание — замена неудачного прямо на листе.
 *
 * Общий приём для всех генераторов: просим у чистой функции лист «1 вариант ×
 * 1 задание», сузив категории до нужной. Ключ количества у генераторов разный
 * (`questionsCount` / `tasksPerVariant`) — передаём оба, лишний игнорируется.
 *
 * Возвращает задание `{ exprLatex, resultLatex, ... }` или null, если генератор
 * не смог собрать задание с такими настройками (бывает при узких ограничениях —
 * например «только целые корни» на категории с дробями).
 */
export function regenerateOneTask(type, settings = {}, cat = null) {
  const meta = SHEET_GENERATORS[type];
  if (!meta?.generate) return null;

  const narrowed = {
    ...settings,
    variantsCount: 1,
    questionsCount: 1,
    tasksPerVariant: 1,
    // Квоты категорий рассчитаны на полный лист — на одном задании они
    // дали бы лист длиннее одной строки.
    categoryCounts: undefined,
  };
  if (cat && settings.categories && cat in settings.categories) {
    narrowed.categories = { [cat]: true };
  }

  try {
    const variants = meta.generate(narrowed);
    const task = variants?.[0]?.[0];
    return task || null;
  } catch (error) {
    console.error('regenerateOneTask failed:', type, error);
    return null;
  }
}
