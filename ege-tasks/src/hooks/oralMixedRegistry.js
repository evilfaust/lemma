// Реестр всех типов разделов для смешанной работы устного счёта.
// Каждый тип ссылается на:
//   - чистую функцию генерации (без хуков)
//   - метаданные категорий
//   - дефолтные настройки

import {
  generateOralCountingVariants,
  CATEGORY_LABELS as CL_ORAL,
  DEFAULT_SETTINGS as DS_ORAL,
} from './useOralCounting';

import {
  generateLogExpVariants,
  CATEGORY_LABELS_LOGEXP,
  DEFAULT_SETTINGS_LOGEXP,
} from './useLogExpEquations';

import {
  generatePowersRootsVariants,
  CATEGORY_LABELS_PR,
  DEFAULT_SETTINGS_PR,
} from './useOralPowersRoots';

import {
  generateFsuVariants,
  CATEGORY_LABELS_FSU,
  DEFAULT_SETTINGS_FSU,
} from './useOralFsu';
import { fsuInstruction } from '../utils/oral/fsu';

import {
  generateLogarithmsVariants,
  CATEGORY_LABELS_LOG,
  DEFAULT_SETTINGS_LOG,
} from './useOralLogarithms';

import {
  generateEgeBaseVariants,
  CATEGORY_LABELS_EGE,
  DEFAULT_SETTINGS_EGE,
} from './useOralEgeBase';

import {
  generateFractionsVariants,
  CATEGORY_LABELS_FR,
  DEFAULT_SETTINGS_FR,
} from './useOralFractions';

import {
  generateLinearEquationVariants,
  CATEGORY_LABELS_LINEQ,
  DEFAULT_SETTINGS_LINEQ,
} from './useLinearEquations';

import {
  generateQuadraticVariants,
  CATEGORY_LABELS_QUAD,
  DEFAULT_SETTINGS_QUAD,
} from './useQuadraticEquations';
import {
  DEFAULT_IRRATIONAL_SETTINGS, generateIrrationalVariants, IRRATIONAL_GENERATOR, IRRATIONAL_TITLE,
} from './useIrrationalEquations';
import { IRRATIONAL_INSTRUCTION, IRRATIONAL_LABELS } from '../utils/oral/irrationalEquations';

import {
  generateQuadraticInequalityVariants,
  CATEGORY_LABELS_QINEQ,
  DEFAULT_SETTINGS_QINEQ,
} from './useQuadraticInequalities';

import {
  generateLinearInequalityVariants,
  CATEGORY_LABELS_INEQ,
  DEFAULT_SETTINGS_INEQ,
} from './useLinearInequalities';

import {
  generateIntervalMethodVariants,
  CATEGORY_LABELS_INTERVAL,
  DEFAULT_SETTINGS_INTERVAL,
} from './useIntervalMethod';

import {
  generateDerivativeVariants,
  CATEGORY_LABELS_DERIV,
  DEFAULT_SETTINGS_DERIV,
} from './useDerivatives';

import {
  generateDoubleInequalityVariants,
  CATEGORY_LABELS_DBL,
  DEFAULT_SETTINGS_DBL,
} from './useDoubleInequalities';

import { CATEGORY_GROUPS_LINSYS, DEFAULT_SETTINGS_LINSYS, linsysInstruction } from './useLinearSystems';
import { CATEGORY_GROUPS_QSYS, DEFAULT_SETTINGS_QSYS, qsysInstruction } from './useQuadraticSystems';
import { CATEGORY_GROUPS_TRIG_BASICS, DEFAULT_SETTINGS_TRIG_BASICS, BASICS_INSTRUCTION } from './useTrigBasics';
import { CATEGORY_GROUPS_BY_VALUE, DEFAULT_SETTINGS_BY_VALUE, BY_VALUE_INSTRUCTION } from './useTrigByValue';
import {
  CATEGORY_GROUPS_TRIG_ADV, DEFAULT_SETTINGS as DEFAULT_SETTINGS_TRIG_ADV, trigAdvInstruction,
} from './useTrigEquationsAdvanced';
import { CATEGORY_GROUPS_TRIG_EGE, DEFAULT_SETTINGS_TRIG_EGE, trigEgeInstruction } from './useTrigEquationsEge';
import { CATEGORY_GROUPS_TRIG_INEQ, DEFAULT_SETTINGS_TRIG_INEQ } from './useTrigInequalities';
import { CATEGORY_GROUPS_GRAPH, DEFAULT_SETTINGS_GRAPH } from '../utils/derivativeGraphTasks';
import { CATEGORY_GROUPS_CHART, DEFAULT_SETTINGS_CHART } from '../utils/chartReadingTasks';
import { getSheetGenerator } from '../utils/sheetRegistry';

// Дефолтный набор включённых категорий (все true) — для разделов, у которых
// своих дефолтов по категориям нет. Там, где раздел сам решает, что включено
// (новые блоки вроде ФСУ выключены), берём `DEFAULT_SETTINGS_*.categories`:
// иначе смешанная работа включала бы то, чего в самом разделе нет по умолчанию.
const allTrue = (labels) => Object.fromEntries(Object.keys(labels).map(k => [k, true]));

// Группы меню «Добавить раздел» — по рубрикам каталога генераторов
export const ORAL_TYPE_GROUPS = [
  { key: 'numbers', label: 'Числа и выражения' },
  { key: 'equations', label: 'Уравнения' },
  { key: 'inequalities', label: 'Неравенства' },
  { key: 'trig', label: 'Тригонометрия' },
  { key: 'functions', label: 'Функции и графики' },
  { key: 'ege_base', label: 'ЕГЭ база: текстовые задачи' },
];

/**
 * Раздел из реестра листов: генерация — та же чистая функция, что в листе,
 * поверх умолчаний генератора (иначе раздел получил бы свои «пустые» флаги).
 *
 * `kind` — вид задания на листе: 'formula' (exprLatex → resultLatex),
 * 'text' (условие statement_md + answer), 'graph' (question + чертёж).
 * `answerFilter: false` — переключателя «Только целые/дес.» у раздела нет.
 */
function fromSheet(sheetType, extra = {}) {
  const meta = getSheetGenerator(sheetType);
  const { defaultSettings = {}, ...rest } = extra;
  const categoryLabels = meta.categoryLabels || null;
  return {
    type:          sheetType,
    sheetType,
    kind:          'formula',
    answerFilter:  false,
    label:         meta.label,
    instruction:   meta.instruction || null,
    equationMode:  false,
    categoryLabels,
    categoryGroups: meta.categoryGroups || null,
    defaultCategories: defaultSettings.categories
      || (categoryLabels ? allTrue(categoryLabels) : {}),
    defaultSettings,
    // Количество: у части генераторов ключ `tasksPerVariant`, передаём оба.
    // Пустые категории не передаём — у старой тригонометрии их нет вовсе;
    // уровень — только разделам с переключателем, «как в бланке» — никому.
    generator: ({ variantsCount, categories, questionsCount, level }) => meta.generate({
      ...defaultSettings,
      variantsCount,
      questionsCount,
      tasksPerVariant: questionsCount,
      categoryCounts: {},
      ...(categoryLabels ? { categories } : {}),
      ...(rest.levels && level ? { level } : {}),
    }),
    ...rest,
  };
}

// `levels: true` — раздел понимает уровень (Разминка / Как на экзамене / Сложнее)
// `examAnswer: true` — у раздела есть ответ «как в бланке» (`decimalOnly`:
// целое или конечная десятичная дробь, utils/oralAnswerFilter.examAnswerLatex)
export const ORAL_TYPES = [
  {
    type:         'oral_counting',
    group:        'numbers',
    sheetType:    'oral_counting',
    examAnswer:   true,
    label:        'Арифметика',
    instruction:  'Вычислите:',
    equationMode: false,
    generator:    generateOralCountingVariants,
    categoryLabels: CL_ORAL,
    defaultCategories: DS_ORAL.categories,
    defaultSettings: DS_ORAL,
  },
  {
    type:         'ege_base',
    group:        'numbers',
    sheetType:    'oral_ege_base',
    examAnswer:   true,
    levels:       true,   // переключатель уровня (utils/oral/levels)
    label:        'Действия с десятичными',
    instruction:  'Вычислите:',
    equationMode: false,
    generator:    generateEgeBaseVariants,
    categoryLabels: CATEGORY_LABELS_EGE,
    defaultCategories: DEFAULT_SETTINGS_EGE.categories,
    defaultSettings: DEFAULT_SETTINGS_EGE,
  },
  {
    type:         'fractions',
    group:        'numbers',
    sheetType:    'oral_fractions',
    examAnswer:   true,
    levels:       true,   // переключатель уровня (utils/oral/levels)
    label:        'Действия с обыкновенными дробями',
    instruction:  'Вычислите:',
    equationMode: false,
    generator:    generateFractionsVariants,
    categoryLabels: CATEGORY_LABELS_FR,
    defaultCategories: DEFAULT_SETTINGS_FR.categories,
    defaultSettings: DEFAULT_SETTINGS_FR,
  },
  {
    type:         'powers_roots',
    group:        'numbers',
    sheetType:    'oral_powers_roots',
    examAnswer:   true,
    levels:       true,   // переключатель уровня (utils/oral/levels)
    label:        'Степени и корни',
    instruction:  'Вычислите:',
    equationMode: false,
    generator:    generatePowersRootsVariants,
    categoryLabels: CATEGORY_LABELS_PR,
    defaultCategories: DEFAULT_SETTINGS_PR.categories,
    defaultSettings: DEFAULT_SETTINGS_PR,
  },
  {
    type:         'fsu',
    group:        'numbers',
    sheetType:    'oral_fsu',
    levels:       true,   // переключатель уровня (utils/oral/levels)
    label:        'Формулы сокращённого умножения',
    instruction:  'Выполните преобразования:',
    instructionFor: fsuInstruction,
    equationMode: false,
    generator:    generateFsuVariants,
    categoryLabels: CATEGORY_LABELS_FSU,
    defaultCategories: DEFAULT_SETTINGS_FSU.categories,
    defaultSettings: DEFAULT_SETTINGS_FSU,
  },
  {
    type:         'logarithms',
    group:        'numbers',
    sheetType:    'oral_logarithms',
    examAnswer:   true,
    levels:       true,   // переключатель уровня (utils/oral/levels)
    label:        'Логарифмы',
    instruction:  'Вычислите:',
    equationMode: false,
    generator:    generateLogarithmsVariants,
    categoryLabels: CATEGORY_LABELS_LOG,
    defaultCategories: allTrue(CATEGORY_LABELS_LOG),
    defaultSettings: DEFAULT_SETTINGS_LOG,
  },
  {
    type:         'log_exp',
    group:        'equations',
    sheetType:    'log_exp_equations',
    examAnswer:   true,
    levels:       true,   // переключатель уровня (utils/oral/levels)
    label:        'Показательные и логарифмические уравнения',
    instruction:  'Решите уравнения:',
    equationMode: true,
    generator:    generateLogExpVariants,
    categoryLabels: CATEGORY_LABELS_LOGEXP,
    defaultCategories: allTrue(CATEGORY_LABELS_LOGEXP),
    defaultSettings: DEFAULT_SETTINGS_LOGEXP,
  },
  {
    type:         'linear_equations',
    group:        'equations',
    sheetType:    'linear_equations',
    label:        'Линейные уравнения',
    instruction:  'Решите уравнения:',
    equationMode: true,
    generator:    generateLinearEquationVariants,
    categoryLabels: CATEGORY_LABELS_LINEQ,
    defaultCategories: DEFAULT_SETTINGS_LINEQ.categories,
    defaultSettings: DEFAULT_SETTINGS_LINEQ,
  },
  {
    type:         'quadratic_equations',
    group:        'equations',
    sheetType:    'quadratic_equations',
    label:        'Квадратные уравнения',
    instruction:  'Решите уравнения:',
    equationMode: true,
    promptMode:   'answer',   // корней два — подсказка «x =» не подходит
    generator:    generateQuadraticVariants,
    categoryLabels: CATEGORY_LABELS_QUAD,
    defaultCategories: DEFAULT_SETTINGS_QUAD.categories,
    defaultSettings: DEFAULT_SETTINGS_QUAD,
  },
  {
    type:         'quadratic_inequalities',
    group:        'inequalities',
    sheetType:    'quadratic_inequalities',
    label:        'Квадратные неравенства',
    instruction:  'Решите неравенства:',
    equationMode: true,
    promptMode:   'answer',   // ответ — промежуток, подсказка «x =» не подходит
    generator:    generateQuadraticInequalityVariants,
    categoryLabels: CATEGORY_LABELS_QINEQ,
    defaultCategories: DEFAULT_SETTINGS_QINEQ.categories,
    defaultSettings: DEFAULT_SETTINGS_QINEQ,
  },
  {
    type:         IRRATIONAL_GENERATOR,
    group:        'equations',
    sheetType:    IRRATIONAL_GENERATOR,
    label:        IRRATIONAL_TITLE,
    instruction:  IRRATIONAL_INSTRUCTION,
    equationMode: true,
    promptMode:   'answer',
    generator:    generateIrrationalVariants,
    categoryLabels: IRRATIONAL_LABELS,
    defaultCategories: DEFAULT_IRRATIONAL_SETTINGS.categories,
    defaultSettings: DEFAULT_IRRATIONAL_SETTINGS,
  },
  {
    type:         'linear_inequalities',
    group:        'inequalities',
    sheetType:    'linear_inequalities',
    label:        'Линейные неравенства',
    instruction:  'Решите неравенства:',
    equationMode: true,
    promptMode:   'answer',   // ответ — «x > 5», подсказка «x =» не подходит
    generator:    generateLinearInequalityVariants,
    categoryLabels: CATEGORY_LABELS_INEQ,
    defaultCategories: DEFAULT_SETTINGS_INEQ.categories,
    defaultSettings: DEFAULT_SETTINGS_INEQ,
  },
  {
    type:         'interval_method',
    group:        'inequalities',
    sheetType:    'interval_method',
    label:        'Метод интервалов',
    instruction:  'Решите неравенства методом интервалов:',
    equationMode: true,
    promptMode:   'answer',   // ответ — объединение промежутков
    generator:    generateIntervalMethodVariants,
    categoryLabels: CATEGORY_LABELS_INTERVAL,
    defaultCategories: DEFAULT_SETTINGS_INTERVAL.categories,
    defaultSettings: DEFAULT_SETTINGS_INTERVAL,
  },
  {
    type:         'derivatives',
    group:        'functions',
    sheetType:    'derivatives',
    label:        'Вычисление производных',
    instruction:  'Найдите производные функций:',
    equationMode: true,
    promptMode:   'var',      // «y′ =», «f′(2) =» — буква берётся из задания
    generator:    generateDerivativeVariants,
    categoryLabels: CATEGORY_LABELS_DERIV,
    defaultCategories: DEFAULT_SETTINGS_DERIV.categories,
    defaultSettings: DEFAULT_SETTINGS_DERIV,
  },
  {
    type:         'double_inequalities',
    group:        'inequalities',
    sheetType:    'double_inequalities',
    label:        'Двойные неравенства',
    instruction:  'Решите двойные неравенства:',
    equationMode: true,
    promptMode:   'answer',
    generator:    generateDoubleInequalityVariants,
    categoryLabels: CATEGORY_LABELS_DBL,
    defaultCategories: DEFAULT_SETTINGS_DBL.categories,
    defaultSettings: DEFAULT_SETTINGS_DBL,
  },

  // ── Разделы из остальных генераторов (v3.9.600) ──────────────────────────
  // Берутся из реестра листов (utils/sheetRegistry) — той же чистой функцией,
  // что и в самом генераторе. Свои умолчания раздела подмешиваются в
  // `fromSheet`, поэтому смешанная работа даёт те же задания, что и лист.
  fromSheet('linear_systems', {
    group: 'inequalities', levels: true,
    instructionFor: linsysInstruction, equationMode: true, promptMode: 'answer',
    categoryGroups: CATEGORY_GROUPS_LINSYS, defaultSettings: DEFAULT_SETTINGS_LINSYS,
  }),
  fromSheet('quadratic_systems', {
    group: 'inequalities', levels: true,
    instructionFor: qsysInstruction, equationMode: true, promptMode: 'answer',
    categoryGroups: CATEGORY_GROUPS_QSYS, defaultSettings: DEFAULT_SETTINGS_QSYS,
  }),

  // Тригонометрия на ядре utils/trig/ — с типами заданий
  fromSheet('trig_basics', {
    group: 'trig', label: 'Основы тригонометрии', instruction: BASICS_INSTRUCTION,
    equationMode: true, promptMode: 'answer',
    categoryGroups: CATEGORY_GROUPS_TRIG_BASICS, defaultSettings: DEFAULT_SETTINGS_TRIG_BASICS,
  }),
  fromSheet('trig_by_value', {
    group: 'trig', instruction: BY_VALUE_INSTRUCTION, equationMode: true, promptMode: 'answer',
    categoryGroups: CATEGORY_GROUPS_BY_VALUE, defaultSettings: DEFAULT_SETTINGS_BY_VALUE,
  }),
  // Старые тригонометрические генераторы: типов-категорий у них нет (своих
  // переключателей sin/cos/tg и т. п.), берутся их умолчания.
  fromSheet('trig_expressions', { group: 'trig', label: 'Тригонометрические выражения' }),
  fromSheet('reduction_formulas', { group: 'trig' }),
  fromSheet('addition_formulas', { group: 'trig' }),
  fromSheet('double_angle', { group: 'trig', label: 'Формулы двойного аргумента' }),
  fromSheet('inverse_trig', { group: 'trig', label: 'Обратные тригонометрические функции' }),
  fromSheet('trig_equations', {
    group: 'trig', label: 'Простейшие тригонометрические уравнения',
    equationMode: true, promptMode: 'answer',
  }),
  fromSheet('trig_equations_advanced', {
    group: 'trig', label: 'Тригонометрические уравнения f(kx + b) = a',
    instructionFor: trigAdvInstruction, equationMode: true, promptMode: 'answer',
    categoryGroups: CATEGORY_GROUPS_TRIG_ADV, defaultSettings: DEFAULT_SETTINGS_TRIG_ADV,
  }),
  fromSheet('trig_equations_ege', {
    group: 'trig', label: 'Тригонометрические уравнения ЕГЭ (часть 2)',
    instruction: trigEgeInstruction(true), equationMode: true, promptMode: 'answer', defaultCount: 2,
    categoryGroups: CATEGORY_GROUPS_TRIG_EGE, defaultSettings: DEFAULT_SETTINGS_TRIG_EGE,
  }),
  fromSheet('trig_inequalities', {
    group: 'trig', equationMode: true, promptMode: 'answer',
    categoryGroups: CATEGORY_GROUPS_TRIG_INEQ, defaultSettings: DEFAULT_SETTINGS_TRIG_INEQ,
  }),

  // Задания по чертежу: условие словами + график / диаграмма
  fromSheet('graph_derivative', {
    group: 'functions', kind: 'graph', label: 'Производная и график функции', defaultCount: 2,
    categoryGroups: CATEGORY_GROUPS_GRAPH, defaultSettings: DEFAULT_SETTINGS_GRAPH,
  }),
  fromSheet('chart_reading', {
    group: 'functions', kind: 'graph', label: 'Чтение графиков и диаграмм', defaultCount: 2,
    categoryGroups: CATEGORY_GROUPS_CHART, defaultSettings: DEFAULT_SETTINGS_CHART,
  }),

  // ЕГЭ база: текстовые задачи (условие — markdown, бывает с чертежом/таблицей)
  ...['everyday_math', 'units_match', 'formula_calc', 'probability', 'table_choice', 'grid_area',
    'applied_geometry', 'planimetry', 'percent_calc', 'base18_matching', 'word_problems']
    .map(sheetType => fromSheet(sheetType, { group: 'ege_base', kind: 'text', defaultCount: 2 })),
];

export function getOralType(type) {
  return ORAL_TYPES.find(t => t.type === type);
}
