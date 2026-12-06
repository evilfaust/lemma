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

// Дефолтный набор включённых категорий (все true) — для разделов, у которых
// своих дефолтов по категориям нет. Там, где раздел сам решает, что включено
// (новые блоки вроде ФСУ выключены), берём `DEFAULT_SETTINGS_*.categories`:
// иначе смешанная работа включала бы то, чего в самом разделе нет по умолчанию.
const allTrue = (labels) => Object.fromEntries(Object.keys(labels).map(k => [k, true]));

// `levels: true` — раздел понимает уровень (Разминка / Как на экзамене / Сложнее)
// `examAnswer: true` — у раздела есть ответ «как в бланке» (`decimalOnly`:
// целое или конечная десятичная дробь, utils/oralAnswerFilter.examAnswerLatex)
export const ORAL_TYPES = [
  {
    type:         'oral_counting',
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
    label:        'Двойные неравенства',
    instruction:  'Решите двойные неравенства:',
    equationMode: true,
    promptMode:   'answer',
    generator:    generateDoubleInequalityVariants,
    categoryLabels: CATEGORY_LABELS_DBL,
    defaultCategories: DEFAULT_SETTINGS_DBL.categories,
    defaultSettings: DEFAULT_SETTINGS_DBL,
  },
];

export function getOralType(type) {
  return ORAL_TYPES.find(t => t.type === type);
}
