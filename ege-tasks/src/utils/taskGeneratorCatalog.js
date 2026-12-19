export const TASK_GENERATOR_CATALOG = {
  path: '/app/task-generators',
  label: 'Генератор задач',
};

const entry = (path, label, section, menuLabel = label, examNumber) => ({ path, label, section, menuLabel, examNumber });

// section — существующий ключ allowed_sections, независимый от рубрики каталога.
export const TASK_GENERATORS = {
  ORAL_COUNTING: entry('/app/arith/oral-counting', 'Арифметика', 'arith'),
  EGE_BASE_ORAL: entry('/app/arith/ege-base', 'Действия с десятичными дробями', 'arith', 'Десятичные дроби'),
  FRACTIONS_ORAL: entry('/app/arith/fractions', 'Действия с обыкновенными дробями', 'arith', 'Обыкновенные дроби'),
  POWERS_ROOTS: entry('/app/arith/powers-roots', 'Степени и корни', 'arith'),
  LOGARITHMS: entry('/app/arith/logarithms', 'Вычисление логарифмов', 'arith', 'Логарифмы'),
  FSU: entry('/app/arith/fsu', 'Формулы сокращённого умножения', 'arith', 'ФСУ'),
  ORAL_MIXED: entry('/app/arith/mixed', 'Смешанная работа', 'arith'),

  LINEAR_EQUATIONS: entry('/app/equations/linear', 'Линейные уравнения', 'equations', 'Линейные'),
  QUADRATIC_EQUATIONS: entry('/app/equations/quadratic', 'Квадратные уравнения', 'equations', 'Квадратные'),
  IRRATIONAL_EQUATIONS: entry('/app/equations/irrational', 'Иррациональные уравнения', 'equations', 'Иррациональные'),
  LOG_EXP_EQUATIONS: entry('/app/arith/log-exp', 'Показательные и логарифмические уравнения', 'arith', 'Показат. и логарифм.'),
  LINEAR_INEQUALITIES: entry('/app/equations/inequalities', 'Линейные неравенства', 'equations', 'Линейные'),
  QUADRATIC_INEQUALITIES: entry('/app/equations/quadratic-inequalities', 'Квадратные неравенства', 'equations', 'Квадратные'),
  DOUBLE_INEQUALITIES: entry('/app/equations/double-inequalities', 'Двойные неравенства', 'equations', 'Двойные'),
  LINEAR_SYSTEMS: entry('/app/equations/linear-systems', 'Системы линейных неравенств', 'equations', 'Линейные системы'),
  QUADRATIC_SYSTEMS: entry('/app/equations/quadratic-systems', 'Системы квадратных неравенств', 'equations', 'Квадратные системы'),
  INTERVAL_METHOD: entry('/app/equations/interval-method', 'Метод интервалов', 'equations'),

  TRIG_BASICS: entry('/app/trig/basics', 'Основы тригонометрии', 'trig', 'Основы'),
  UNIT_CIRCLE: entry('/app/trig/unit-circle', 'Единичная окружность', 'trig'),
  TRIG_VALUES: entry('/app/trig/values', 'Значения тригонометрических функций', 'trig', 'Значения функций'),
  TRIG_EXPRESSIONS: entry('/app/trig/expressions', 'Вычисление тригонометрических выражений', 'trig', 'Вычисление выражений'),
  TRIG_BY_VALUE: entry('/app/trig/by-value', 'По значению и четверти', 'trig'),
  REDUCTION: entry('/app/trig/reduction', 'Формулы приведения', 'trig'),
  ADDITION: entry('/app/trig/addition', 'Формулы сложения', 'trig'),
  DOUBLE_ANGLE: entry('/app/trig/double-angle', 'Двойной аргумент', 'trig'),
  INVERSE_TRIG: entry('/app/trig/inverse', 'Обратные тригонометрические функции', 'trig', 'Обратные функции'),
  TRIG_EQUATIONS: entry('/app/trig/equations', 'Простейшие тригонометрические уравнения', 'trig', 'Простейшие триг. ур.'),
  TRIG_EQUATIONS_ADV: entry('/app/trig/equations-advanced', 'Тригонометрические уравнения f(kx+b)=a', 'trig', 'Уравнения f(kx+b)=a'),
  TRIG_EQUATIONS_EGE: entry('/app/trig/equations-ege', 'Тригонометрические уравнения ЕГЭ (часть 2)', 'trig', 'Уравнения ЕГЭ (ч. 2)'),
  TRIG_INEQUALITIES: entry('/app/trig/inequalities', 'Тригонометрические неравенства', 'trig', 'Триг. неравенства'),
  TRIG_CRYPTOGRAM: entry('/app/trig/cryptogram', 'Тригонометрические шифровки', 'trig', 'Шифровки'),
  TRIG_MIXED: entry('/app/trig/mixed', 'Смешанная работа по тригонометрии', 'trig', 'Смешанная работа'),

  DERIVATIVES: entry('/app/functions/derivatives', 'Вычисление производных', 'functions', 'Производные'),
  GRAPH_DERIVATIVE: entry('/app/functions/graph-derivative', 'Производная и график функции', 'functions', 'Производная и график'),
  CHART_READING: entry('/app/functions/charts', 'Чтение графиков и диаграмм', 'functions', 'Графики и диаграммы'),
  EVERYDAY_MATH: entry('/app/text-tasks/everyday-math', 'Бытовые расчёты', 'worksheets', 'Бытовые расчёты · Б1', 1),
  FORMULA_CALC: entry('/app/text-tasks/formulas', 'Расчёт по формулам', 'worksheets', 'Расчёт по формулам · Б4', 4),
  PERCENTS: entry('/app/text-tasks/percents', 'Проценты и доли', 'worksheets', 'Проценты и доли · Б15', 15),
  WORD_PROBLEMS: entry('/app/text-tasks/word-problems', 'Текстовые задачи', 'worksheets', 'Текстовые задачи · Б20', 20),
  GRID_AREA: entry('/app/text-tasks/grid-area', 'Площади на клетчатой бумаге', 'worksheets', 'Клетчатая бумага · Б9', 9),
  PLANIMETRY: entry('/app/text-tasks/planimetry', 'Планиметрия', 'worksheets', 'Планиметрия · Б12', 12),
  APPLIED_GEOMETRY: entry('/app/text-tasks/applied-geometry', 'Прикладная геометрия', 'worksheets', 'Прикладная геометрия · Б10', 10),
  UNITS_MATCH: entry('/app/text-tasks/units', 'Единицы измерения', 'worksheets', 'Единицы измерения · Б2', 2),
  TABLE_CHOICE: entry('/app/text-tasks/table-choice', 'Выбор по таблице', 'worksheets', 'Выбор по таблице · Б6', 6),
  PROBABILITY: entry('/app/text-tasks/probability', 'Вероятность', 'worksheets', 'Вероятность · Б5', 5),
  BASE18: entry('/app/text-tasks/inequalities-match', 'Неравенства и числа на прямой', 'worksheets', 'Неравенства и прямая · Б18', 18),
};

const trigEquations = ['TRIG_EQUATIONS', 'TRIG_EQUATIONS_ADV', 'TRIG_EQUATIONS_EGE'];
const oral = ['ORAL_COUNTING', 'FRACTIONS_ORAL', 'EGE_BASE_ORAL', 'POWERS_ROOTS'];

export const TASK_GENERATOR_TOPICS = [
  {
    key: 'numbers',
    label: 'Числа и выражения',
    entries: [...oral, 'LOGARITHMS', 'FSU'],
  },
  {
    key: 'equations',
    label: 'Уравнения и неравенства',
    tabs: [
      {
        key: 'equations',
        label: 'Уравнения',
        entries: ['LINEAR_EQUATIONS', 'QUADRATIC_EQUATIONS', 'IRRATIONAL_EQUATIONS', 'LOG_EXP_EQUATIONS', ...trigEquations],
      },
      {
        key: 'inequalities',
        label: 'Неравенства',
        entries: ['LINEAR_INEQUALITIES', 'QUADRATIC_INEQUALITIES', 'DOUBLE_INEQUALITIES', 'LINEAR_SYSTEMS',
          'QUADRATIC_SYSTEMS', 'INTERVAL_METHOD', 'TRIG_INEQUALITIES', 'BASE18'],
      },
    ],
  },
  {
    key: 'trig',
    label: 'Тригонометрия',
    entries: ['TRIG_BASICS', 'UNIT_CIRCLE', 'TRIG_VALUES', 'TRIG_EXPRESSIONS', 'TRIG_BY_VALUE', 'REDUCTION',
      'ADDITION', 'DOUBLE_ANGLE', 'INVERSE_TRIG', ...trigEquations, 'TRIG_INEQUALITIES', 'TRIG_CRYPTOGRAM', 'TRIG_MIXED'],
  },
  {
    key: 'functions',
    label: 'Функции и производные',
    menuLabel: 'Функции',
    entries: ['DERIVATIVES', 'GRAPH_DERIVATIVE'],
  },
  {
    key: 'practical',
    label: 'Прикладные задачи',
    entries: ['EVERYDAY_MATH', 'UNITS_MATCH', 'FORMULA_CALC', 'PERCENTS', 'WORD_PROBLEMS'],
  },
  {
    key: 'geometry',
    label: 'Геометрия',
    entries: ['GRID_AREA', 'APPLIED_GEOMETRY', 'PLANIMETRY'],
  },
  {
    key: 'data',
    label: 'Данные и вероятность',
    entries: ['CHART_READING', 'TABLE_CHOICE', 'PROBABILITY'],
  },
];

export const ORAL_GENERATOR_TOPIC = { key: 'oral', label: 'Устный счёт', entries: oral };

// Стереометрия первой части живёт в разделе «Геометрия»; `?exam=` открывает её
// сразу в режиме «Первая часть ЕГЭ» с типами нужного номера.
const stereoPart1 = (exam, label) => ({ path: `/app/geometry/sections?exam=${exam}`, label, section: 'geometry' });

/**
 * ЕГЭ база: номер задания → генераторы, которые дают задания этого номера.
 * Названия номеров — как у тем банка («ЕГЭ-База. №N …»). Номера сверяет тест
 * с `EGE_BASE_GENERATORS` (utils/egeBaseGeneratedTasks.js): номер, который
 * собирается в полный вариант, обязан быть и здесь.
 */
export const EGE_BASE_EXAM = {
  key: 'ege-base',
  label: 'ЕГЭ база',
  title: 'ЕГЭ базового уровня: задания по номерам',
  variantPath: '/app/worksheets/ege-variant',
  tasks: [
    { number: 1, title: 'Простейшие текстовые задачи', entries: ['EVERYDAY_MATH'] },
    { number: 2, title: 'Размеры и единицы измерения', entries: ['UNITS_MATCH'] },
    { number: 3, title: 'Чтение графиков и диаграмм', entries: ['CHART_READING'] },
    { number: 4, title: 'Преобразования выражений', entries: ['FORMULA_CALC'] },
    { number: 5, title: 'Начала теории вероятностей', entries: ['PROBABILITY'] },
    { number: 6, title: 'Выбор оптимального варианта', entries: ['TABLE_CHOICE'] },
    { number: 7, title: 'Анализ графиков и диаграмм', entries: ['GRAPH_DERIVATIVE', 'CHART_READING'] },
    { number: 8, title: 'Анализ утверждений', entries: [] },
    { number: 9, title: 'Задачи на квадратной решётке', entries: ['GRID_AREA'] },
    { number: 10, title: 'Прикладная геометрия', entries: ['APPLIED_GEOMETRY'] },
    { number: 11, title: 'Прикладная стереометрия', entries: [stereoPart1('b11', 'Стереометрия: сосуды, аквариумы, детали')] },
    { number: 12, title: 'Планиметрия', entries: ['PLANIMETRY'] },
    { number: 13, title: 'Задачи по стереометрии', entries: [stereoPart1('b13', 'Стереометрия: многогранники и тела вращения')] },
    { number: 14, title: 'Вычисления', entries: ['EGE_BASE_ORAL', 'FRACTIONS_ORAL'] },
    { number: 15, title: 'Простейшие текстовые задачи', entries: ['PERCENTS'] },
    { number: 16, title: 'Вычисления и преобразования', entries: ['POWERS_ROOTS', 'LOGARITHMS', 'TRIG_BY_VALUE', 'TRIG_EXPRESSIONS'] },
    { number: 17, title: 'Простейшие уравнения', entries: ['LOG_EXP_EQUATIONS', 'IRRATIONAL_EQUATIONS', 'LINEAR_EQUATIONS'] },
    { number: 18, title: 'Неравенства', entries: ['BASE18'] },
    { number: 19, title: 'Числа и их свойства', entries: [] },
    { number: 20, title: 'Текстовые задачи', entries: ['WORD_PROBLEMS'] },
    { number: 21, title: 'Задачи на смекалку', entries: [] },
  ],
};

/** Номера базы с доступными генераторами + номера, которые пока только из банка. */
export function getVisibleEgeBaseTasks(hasSection) {
  const resolve = item => (typeof item === 'string' ? TASK_GENERATORS[item] : item);
  const tasks = EGE_BASE_EXAM.tasks.map(task => ({
    ...task,
    entries: task.entries.map(resolve).filter(entry => hasSection(entry.section)),
  }));
  const covered = tasks.filter(task => task.entries.length > 0);
  if (!covered.length) return { tasks: [], uncovered: [] };
  const uncovered = EGE_BASE_EXAM.tasks.filter(task => task.entries.length === 0).map(task => task.number);
  return { tasks: covered, uncovered };
}

export function getVisibleTaskGeneratorTopics(hasSection) {
  const visibleEntries = (keys) => keys.map(key => TASK_GENERATORS[key])
    .filter(entry => hasSection(entry.section));

  return [...TASK_GENERATOR_TOPICS, ORAL_GENERATOR_TOPIC].map(topic => ({
    ...topic,
    entries: visibleEntries(topic.entries ?? []),
    tabs: topic.tabs?.map(tab => ({ ...tab, entries: visibleEntries(tab.entries) }))
      .filter(tab => tab.entries.length > 0),
  })).filter(topic => topic.entries.length > 0 || topic.tabs?.length > 0);
}

export const TASK_GENERATOR_MENU_GROUP = 'task-generators';

export function buildTaskGeneratorMenu(hasSection) {
  const topics = getVisibleTaskGeneratorTopics(hasSection);
  const links = new Map();
  if (!topics.length) return { items: [], links };

  const root = TASK_GENERATOR_MENU_GROUP;
  const leaf = (key, entry, parents) => {
    links.set(key, { key, path: entry.path, parents });
    const title = entry.examNumber ? `${entry.label} · ЕГЭ база №${entry.examNumber}` : entry.label;
    return { key, label: entry.menuLabel ?? entry.label, title };
  };
  const items = [
    leaf('task-generator-catalog', { path: TASK_GENERATOR_CATALOG.path, label: 'Каталог' }, [root]),
    ...topics.flatMap(topic => topic.tabs ?? [topic]).map(branch => {
      const key = `${root}:${branch.key}`;
      return {
        key,
        label: branch.menuLabel ?? branch.label,
        title: branch.label,
        children: branch.entries.map(entry => leaf(`${key}:${entry.path}`, entry, [root, key])),
      };
    }),
  ];
  const mixed = TASK_GENERATORS.ORAL_MIXED;
  if (hasSection(mixed.section)) items.push(leaf(`${root}:mixed`, mixed, [root]));

  return { items, links };
}
